import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, defaults } from '../lib/engine.js';

test('each funding target is the smallest whole-unit top-up meeting its coverage', () => {
  const params = { ...defaults, cash: 10, threshold: 500, trials: 1000 };
  for (const { percent, extraCash } of simulate(params).capitalTargets) {
    const coverage = cash => 1 - simulate({ ...params, cash }).breach;
    assert.ok(coverage(params.cash + extraCash) >= percent / 100);
    assert.ok(coverage(params.cash + extraCash - 1) < percent / 100);
  }
});

test('zero cash needs one unit to survive even when operating cash flow is zero', () => {
  const params = { cash: 0, revenue: 0, cost: 0, threshold: 0, trials: 1000 };
  assert.deepEqual(simulate(params).capitalTargets.map(t => t.extraCash), [1, 1, 1]);
  assert.deepEqual(simulate({ ...params, cash: 1 }).capitalTargets.map(t => t.extraCash), [0, 0, 0]);
});
