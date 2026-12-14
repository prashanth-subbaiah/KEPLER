import { cashPathSampler, fundingDelayMonths } from './engine.js';
import { parseParams } from './contracts.mjs';

const cases = ['base', 'receiptDelay', 'fundingDelay', 'higherCost'];
const ascending = (a, b) => a - b;

function validateInputs(params, offer) {
  // An in-progress review can have a shorter horizon than a newly created forecast.
  if (!Number.isInteger(params?.months) || params.months < 1 || params.months > 36) {
    throw new RangeError('Choose a remaining period from 1 to 36 months.');
  }
  parseParams({ ...params, months: 12 });
  for (const amount of [offer?.monthlyCost, offer?.reserve]) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e9) {
      throw new RangeError('Cost and reserve must each be between zero and one billion.');
    }
  }
  if (!Number.isInteger(offer.coverage) || offer.coverage < 1 || offer.coverage > 100) {
    throw new RangeError('Choose a whole-number coverage from 1 to 100 percent.');
  }
  if (offer.minPayrollMonths !== undefined &&
      (!Number.isInteger(offer.minPayrollMonths) || offer.minPayrollMonths < 1 || offer.minPayrollMonths > 36)) {
    throw new RangeError('Choose a minimum of 1 to 36 payroll payments.');
  }
  if (offer.selectedMonth !== undefined &&
      (!Number.isInteger(offer.selectedMonth) || offer.selectedMonth < 1 || offer.selectedMonth > params.months)) {
    throw new RangeError('The first payment must fall within the remaining forecast.');
  }
}

function balanceInCase(path, params, month, kind) {
  const balance = path.balances[month];
  if (kind === 'receiptDelay' && month === 1) return balance - path.firstContribution;
  if (kind === 'fundingDelay' && path.funded && month >= params.raiseMonth && month < params.raiseMonth + fundingDelayMonths) {
    return balance - params.raise;
  }
  return balance;
}

function startBound(balance, reserve, monthlyCost, month) {
  // At month m, hiring in s consumes max(0, m - s + 1) payments.
  // Reserve equality passes; a zero balance fails. Correct the floored
  // estimate using the original cash inequality for fractional currency.
  if (monthlyCost === 0) return 1;
  let payments = Math.min(month, Math.floor((balance - reserve) / monthlyCost));
  const available = balance - payments * monthlyCost;
  if (available <= 0 || available < reserve) payments--;
  else if (payments < month) {
    const next = balance - (payments + 1) * monthlyCost;
    if (next > 0 && next >= reserve) payments++;
  }
  return month - payments + 1;
}

export function analyzeHiring(params, offer) {
  validateInputs(params, offer);
  const { trials, months: horizon } = params;
  const requiredPaths = Math.ceil(trials * offer.coverage / 100);
  const metrics = cases.map(kind => ({
    kind, cost: kind === 'higherCost' ? offer.monthlyCost * 1.2 : offer.monthlyCost,
    firstCounts: new Uint32Array(horizon + 2), topUps: new Float64Array(trials)
  }));
  let sample = cashPathSampler(params);
  for (let trial = 0; trial < trials; trial++) {
    const path = sample();
    for (const metric of metrics) {
      let first = params.cash > 0 && params.cash >= offer.reserve ? 1 : horizon + 1;
      for (let month = 1; first <= horizon && month <= horizon; month++) {
        const balance = balanceInCase(path, params, month, metric.kind);
        if (balance <= 0 || balance < offer.reserve) first = horizon + 1;
        else first = Math.max(first, startBound(balance, offer.reserve, metric.cost, month));
      }
      metric.firstCounts[first]++;
    }
  }
  // Every later start also succeeds if an earlier start succeeds on a given path.
  const outcomes = metrics.map(metric => {
    let covered = 0;
    return Array.from({ length: horizon }, (_, index) => ({
      month: index + 1, payments: horizon - index, covered: covered += metric.firstCounts[index + 1]
    }));
  });
  const minimum = offer.minPayrollMonths ?? 1;
  const earliest = outcomes.map(rows => rows.find(row => row.payments >= minimum && row.covered >= requiredPaths)?.month ?? null);
  const selectedMonth = offer.selectedMonth ?? earliest[0] ?? 1;
  // Replay common shocks to measure additional initial cash at the chosen start.
  // This bounds memory by trials + months rather than retaining every trial ledger.
  sample = cashPathSampler(params);
  for (let trial = 0; trial < trials; trial++) {
    const path = sample();
    for (const metric of metrics) {
      let minimum = params.cash;
      for (let month = 1; month <= horizon; month++) {
        const extraSpend = Math.max(0, month - selectedMonth + 1) * metric.cost;
        minimum = Math.min(minimum, balanceInCase(path, params, month, metric.kind) - extraSpend);
      }
      metric.topUps[trial] = Math.max(0, Math.floor(-minimum) + 1, Math.ceil(offer.reserve - minimum));
    }
  }
  return {
    trials, horizon, requiredPaths, months: outcomes[0], earliestMonth: earliest[0], selectedMonth,
    sensitivities: metrics.map((metric, index) => ({
      kind: metric.kind, earliestMonth: earliest[index], covered: outcomes[index][selectedMonth - 1].covered,
      extraCash: metric.topUps.sort(ascending)[requiredPaths - 1]
    }))
  };
}

export function needsLongerForecast(analysis, offer) {
  return analysis.earliestMonth === null && (
    analysis.horizon < (offer.minPayrollMonths ?? 1) ||
    analysis.months.some(row => row.covered >= analysis.requiredPaths)
  );
}

export function calendarMonth(start, month, locale = 'en') {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(start) || !Number.isInteger(month) || month < 1) return '';
  const date = new Date(start + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + month - 1);
  return date.toLocaleDateString(locale, {month:'long', year:'numeric', timeZone:'UTC'});
}
