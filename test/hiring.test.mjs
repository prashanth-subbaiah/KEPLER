import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../lib/engine.js';

const flat = { cash: 1200, cost: 0, revenue: 0, threshold: 0, trials: 1000, months: 12 };

test('maximum recurring payments preserve positive cash at every start date', () => {
  assert.deepEqual(simulate(flat).hiringCapacity.map(row => row.monthlyLimit), [99, 133, 199]);
  assert.deepEqual(simulate({ ...flat, threshold: 300 }).hiringCapacity.map(row => row.monthlyLimit), [75, 100, 150]);
});

test('late start cannot repair an earlier reserve breach', () => {
  const result = simulate({ ...flat, threshold: 1201, raise: 5000, raiseChance: 100, raiseMonth: 1 });
  assert.ok(result.hiringCapacity.every(row => row.monthlyLimit === null));
});

test('90% cutoff uses scenario counts when funding is uncertain', () => {
  const input = { ...flat, raiseMonth: 1, raise: 1200, raiseChance: 90 };
  const result = simulate(input);
  // With a tiny expense and a reserve equal to opening cash, only unfunded paths breach.
  const probe = simulate({ ...input, threshold: input.cash, cost: 0.01 });
  assert.equal(result.hiringCapacity[0].monthlyLimit, probe.breach <= 0.1 ? 199 : 99);
});
