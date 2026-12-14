import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, cashPathSampler } from '../lib/engine.js';
import { analyzeHiring, calendarMonth, needsLongerForecast } from '../lib/decision.js';

// Deliberately brute-force each start date, including every month before hiring.
// The reference and optimized implementations share only the raw operating ledger.
function replayAllStarts(params, offer, kind) {
  const sample = cashPathSampler(params);
  const counts = Array(params.months).fill(0);
  const capital = [];
  for (let i = 0; i < params.trials; i++) {
    const path = sample();
    for (let start = 1; start <= params.months; start++) {
      let minimum = params.cash;
      for (let month = 1; month <= params.months; month++) {
        const cost = offer.monthlyCost * (kind === 'higherCost' ? 1.2 : 1);
        let cash = path.balances[month];
        if (kind === 'fundingDelay' && path.funded && month >= params.raiseMonth && month < params.raiseMonth + 3) {
          cash -= params.raise;
        }
        if (kind === 'receiptDelay' && month === 1) cash -= path.firstContribution;
        for (let payment = start; payment <= month; payment++) cash -= cost;
        minimum = Math.min(cash, minimum);
      }
      if (minimum > 0 && minimum >= offer.reserve) counts[start - 1]++;
      if (start === offer.selectedMonth) {
        const target = Math.max(0, Math.ceil(offer.reserve - minimum));
        capital.push(minimum + target > 0 ? target : target + 1);
      }
    }
  }
  const required = Math.ceil(offer.coverage * params.trials / 100);
  const first = counts.findIndex(count => count >= required);
  return { counts, earliestMonth: first === -1 ? null : first + 1,
    extraCash: capital.sort((a, b) => a - b)[required - 1] };
}

test('all-month optimizer and sensitivity capital requirements match exhaustive payroll replay', () => {
  const params = { ...defaults, cash: 900000, raise: 800000, raiseMonth: 4, cost: 110000, trials: 1003, months: 12 };
  const offer = { monthlyCost: 45000, coverage: 93, reserve: 300000, selectedMonth: 3 };
  const result = analyzeHiring(params, offer);
  for (const row of result.sensitivities) {
    const oracle = replayAllStarts(params, offer, row.kind);
    if (row.kind === 'base') assert.deepEqual(result.months.map(m => m.covered), oracle.counts);
    assert.equal(row.earliestMonth, oracle.earliestMonth);
    assert.equal(row.covered, oracle.counts[offer.selectedMonth - 1]);
    assert.equal(row.extraCash, oracle.extraCash);
  }
});

test('finds a feasible start inside a previous three-month gap, with strict solvency and inclusive reserve', () => {
  const params = { ...defaults, cash: 100, cost: 0, revenue: 0, months: 4, trials: 1000 };
  const offer = { monthlyCost: 25, coverage: 100, reserve: 0 };
  assert.equal(analyzeHiring(params, offer).earliestMonth, 2);
  assert.equal(analyzeHiring(params, { ...offer, reserve: 25 }).earliestMonth, 2);
  assert.equal(analyzeHiring(params, { ...offer, reserve: 25.01 }).earliestMonth, 3);
});

test('a pre-hire breach, a zero-cost offer, and funding landing outside the horizon', () => {
  const params = { ...defaults, cash: 9, revenue: 0, cost: 0, raise: 1000, raiseChance: 100, raiseMonth: 1, months: 1, trials: 1000 };
  const offer = { monthlyCost: 0, reserve: 10, coverage: 90 };
  assert.equal(analyzeHiring(params, offer).earliestMonth, null);
  assert.equal(analyzeHiring(params, { ...offer, reserve: 9 }).earliestMonth, 1);
  const funded = analyzeHiring(params, { ...offer, monthlyCost: 100, reserve: 0 });
  assert.equal(funded.earliestMonth, 1);
  const delayed = funded.sensitivities.find(row => row.kind === 'fundingDelay');
  assert.equal(delayed.earliestMonth, null);
  assert.equal(delayed.extraCash, 92);
});

test('rejects invalid targets, dates and unbounded inputs', () => {
  const offer = { monthlyCost: 0, reserve: 0, coverage: 90 };
  for (const invalid of [{ coverage: 0 }, { coverage: 100.1 }, { monthlyCost: Infinity }, { reserve: -1 }, { selectedMonth: 25 }]) {
    assert.throws(() => analyzeHiring(defaults, { ...offer, ...invalid }));
  }
  assert.throws(() => analyzeHiring({ ...defaults, months: 0 }, offer));
});

test('the funding-delay hiring case counts only rounds received by the last payday', () => {
  const params = {...defaults, cash:100, revenue:0, cost:0, months:36, trials:1000, raise:1000, raiseChance:100};
  const offer = {monthlyCost:101, reserve:0, coverage:100, selectedMonth:36};
  for (const month of [33,34,35,36]) {
    const result = analyzeHiring({...params,raiseMonth:month},offer);
    const delayed = result.sensitivities.find(row => row.kind === 'fundingDelay');
    assert.equal(result.months[35].covered,params.trials);
    assert.equal(delayed.covered,month === 33 ? params.trials : 0);
  }
});

test('only recommends starts with enough tested payroll payments', () => {
  const params = { ...defaults, cash: 100, cost: 0, revenue: 0, months: 4, trials: 1000 };
  const offer = { monthlyCost: 25, coverage: 100, reserve: 25.01 };
  const compatible = analyzeHiring(params, offer);
  assert.equal(compatible.earliestMonth, 3);
  assert.deepEqual(compatible.months.map(row => row.payments), [4,3,2,1]);
  assert.equal(analyzeHiring(params, {...offer,minPayrollMonths:2}).earliestMonth, 3);
  const strict = {...offer,minPayrollMonths:3};
  const result = analyzeHiring(params, strict);
  assert.equal(result.earliestMonth, null);
  assert.equal(result.sensitivities.find(row => row.kind === 'higherCost').earliestMonth, null);
  assert.equal(needsLongerForecast(result, strict), true);
  for (const invalid of [0,1.1,37]) assert.throws(()=>analyzeHiring(params,{...offer,minPayrollMonths:invalid}));
  assert.equal(calendarMonth('2026-12',2), 'January 2027');
});
