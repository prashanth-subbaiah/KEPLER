export const defaults={cash:2400000,revenue:85000,cost:225000,growth:5,volatility:9,costGrowth:1,churn:1.5,margin:82,threshold:300000,months:24,trials:5000,seed:42,raise:0,raiseMonth:9,raiseChance:70};
export const fundingDelayMonths = 3;
export function validate(p){for(const k of Object.keys(defaults))if(!Number.isFinite(p[k]))throw Error(`Invalid ${k}`);if(p.cash<0||p.revenue<0||p.cost<0||p.threshold<0||p.raise<0)throw Error('Cash, revenue, costs and funding must be nonnegative.');if(![12,24,36].includes(p.months)||p.trials<1000||p.trials>20000||!Number.isInteger(p.trials))throw Error('Select 12–36 months and 1,000–20,000 trials.');if(p.volatility<0||p.volatility>50||p.growth< -20||p.growth>30||p.costGrowth< -10||p.costGrowth>10||p.churn<0||p.churn>30||p.margin<0||p.margin>100||p.raiseChance<0||p.raiseChance>100)throw Error('Assumptions are outside supported ranges.');if(!Number.isSafeInteger(p.raiseMonth)||p.raiseMonth<1)throw Error('Funding month must be a positive whole number.');return p;}
// The forecast and the offer solver share exactly the same random stream and
// monthly cash ledger. Continue a ledger after failure for counterfactuals.
export function cashPathSampler(p) {
  let seed = p.seed >>> 0;
  function random() {
    seed += 0x6D2B79F5;
    let t = Math.imul(seed ^ seed >>> 15, seed | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  const normal = () => Math.sqrt(-2 * Math.log(Math.max(random(), 1e-12))) * Math.cos(2 * Math.PI * random());
  const balances = new Float64Array(p.months + 1);
  return function sample() {
    let balance = p.cash, revenue = p.revenue, cost = p.cost, firstContribution = 0;
    const market = normal() * .025, funded = random() < p.raiseChance / 100;
    balances[0] = balance;
    for (let month = 1; month <= p.months; month++) {
      const shock = normal(), costShock = normal();
      revenue *= Math.max(.05, 1 + (p.growth - p.churn) / 100 + market + shock * p.volatility / 100);
      cost *= Math.max(.1, 1 + p.costGrowth / 100 + costShock * .018 + shock * .008);
      const contribution = revenue * p.margin / 100;
      if (month === 1) firstContribution = contribution;
      balance += contribution - cost;
      if (month === p.raiseMonth && funded) balance += p.raise;
      balances[month] = balance;
    }
    return { balances, firstContribution, funded, profitable: revenue * p.margin / 100 >= cost };
  };
}

export function simulate(input, onHiringLimits) {
  const p = validate({ ...defaults, ...input });
  const sample = cashPathSampler(p);
  const byMonth = Array.from({ length: p.months + 1 }, () => []);
  const failures = [], paths = [], buffers = [];
  // Each trial supplies an upper bound on a new flat monthly commitment.
  const hiringWindows = [1, 4, 7].map(startMonth => ({ startMonth, limits: [] }));
  let breached = 0, profitable = 0;
  for (let i = 0; i < p.trials; i++) {
    let balance = p.cash, lowest = balance;
    let failure = balance <= 0 ? 0 : p.months + 1;
    let crossedReserve = balance < p.threshold;
    const limits = hiringWindows.map(() => balance > 0 && balance >= p.threshold ? Infinity : -1);
    const path = i < 75 ? [balance] : null;
    byMonth[0].push(balance);
    const ledger = sample();
    for (let month = 1; month <= p.months; month++) {
      balance = ledger.balances[month];
      // Continue the ledger after failure to measure how much cash at inception would have prevented it.
      lowest = Math.min(lowest, balance);
      hiringWindows.forEach(({ startMonth }, index) => {
        const payments = month - startMonth + 1;
        if (payments <= 0) {
          if (balance <= 0 || balance < p.threshold) limits[index] = -1;
          return;
        }
        // Reserve equality is allowed. Zero cash is insolvency.
        limits[index] = Math.min(limits[index], Math.floor((balance - p.threshold) / payments),
          Math.ceil(balance / payments) - 1);
      });
      if (failure > p.months && balance < p.threshold) crossedReserve = true;
      if (balance <= 0 && failure > p.months) failure = month;
      const observed = failure <= month ? 0 : balance;
      byMonth[month].push(observed);
      path?.push(observed);
    }
    hiringWindows.forEach((window, index) => window.limits.push(limits[index]));
    if (path) paths.push(path);
    failures.push(failure);
    if (crossedReserve) breached++;
    if (failure > p.months && ledger.profitable) profitable++;
    // Whole currency units. The balance must stay strictly positive even with a zero reserve.
    buffers.push(Math.max(0, Math.floor(-lowest) + 1, Math.ceil(p.threshold - lowest)));
  }
  const ascending = (a, b) => a - b;
  const q = (sorted, fraction) => sorted[Math.floor((sorted.length - 1) * fraction)];
  const bands = byMonth.map((values, month) => {
    values.sort(ascending);
    return { month, p10:q(values,.1), p25:q(values,.25), p50:q(values,.5), p75:q(values,.75),
      p90:q(values,.9), survival:failures.filter(failure => failure > month).length / p.trials };
  });
  failures.sort(ascending);
  buffers.sort(ascending);
  const capitalTargets = [80, 90, 95].map(percent => ({
    percent, extraCash: buffers[Math.ceil(p.trials * percent / 100) - 1]
  }));
  const hiringCapacity = hiringWindows.map(({ startMonth, limits }) => {
    limits.sort(ascending);
    onHiringLimits?.(startMonth, limits);
    const limit = limits[p.trials - Math.ceil(p.trials * 0.9)];
    return { startMonth, monthlyLimit: limit < 0 ? null : limit };
  });
  return { params:p, bands, paths, hiringCapacity, survival:bands.at(-1).survival, breach:breached/p.trials,
    runway:q(failures,.5), cashAtRisk:Math.max(0,p.cash-bands.at(-1).p10), profitable:profitable/p.trials, capitalTargets };
}
