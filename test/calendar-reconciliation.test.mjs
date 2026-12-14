import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileCalendar } from '../lib/calendar-reconciliation.js';
import { projectCash } from '../lib/cash-projection.js';

const source = {
  decisionId: 'decision-1', version: 3, start: '2027-04-01', opening: 12000, reserve: 400,
  monthlyHire: 100, months: 12, revenue: 1000, cost: 500, growth: 0, churn: 0,
  margin: 80, costGrowth: 0, minPayments: 2,
};
const reviewed = { collection: true, payroll: true, expense: true };

function calendar(model = source) {
  return { source: { decisionId: model.decisionId, version: model.version }, currency: 'USD',
    start: model.start, opening: model.opening, reserve: model.reserve, reviewed,
    hire: { monthly: model.monthlyHire, first: model.start, alternative: model.start },
    events: [] };
}

function event(date, kind, amount, rate = 1) {
  return { date, kind, amount, rate, label: kind };
}

function flatSchedule() {
  return ['04', '05', '06'].flatMap(month => [
    event(`2027-${month}-03`, 'collection', 80000, 0.0125),
    event(`2027-${month}-07`, 'payroll', 300),
    event(`2027-${month}-20`, 'expense', 400),
  ]);
}

test('reconciliation requires dated operating flows for each month independently of the proposed hire', () => {
  const plan = calendar();
  assert.equal(reconcileCalendar(plan, source).matched, false);
  plan.events = flatSchedule();
  const result = reconcileCalendar(plan, source);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.matched, true);
  assert.equal(result.rows.length, 3);
  for (const row of result.rows) {
    assert.equal(row.expectedReceipts, 100000);
    assert.equal(row.scheduledReceipts, 100000);
    assert.equal(row.expectedPayments, 70000);
    assert.equal(row.scheduledPayments, 70000);
    assert.ok(row.full);
  }
  // Same total for the quarter, but different monthly settlement timing.
  plan.events[0].date = '2027-05-01';
  assert.equal(reconcileCalendar(plan, source).matched, false);
});

test('zero-flow months require explicit review of collections, payroll and bills', () => {
  const zero = { ...source, revenue: 0, cost: 0 };
  const plan = calendar(zero);
  for (const kind of ['collection', 'payroll', 'expense']) {
    assert.equal(reconcileCalendar({ ...plan, reviewed: { ...reviewed, [kind]: false } }, zero).matched, false);
  }
  assert.equal(reconcileCalendar({ ...plan, reviewed: undefined }, zero).matched, false);
  assert.equal(reconcileCalendar(plan, zero).matched, true);
});

test('only the current matching decision and its available months can reconcile a calendar', () => {
  const zero = { ...source, revenue: 0, cost: 0 };
  const plan = calendar(zero);
  for (const changed of [
    { source: undefined }, { source: { decisionId: source.decisionId, version: 1 } },
    { source: { decisionId: 'different', version: source.version } }, { opening: plan.opening + 0.01 },
    { reserve: plan.reserve + 0.01 }, { hire: { ...plan.hire, monthly: 0 } }, { start: '2027-04-02' },
  ]) assert.equal(reconcileCalendar({ ...plan, ...changed }, zero).matched, false);
  assert.equal(reconcileCalendar(plan, null).matched, false);
  const result = reconcileCalendar(plan, { ...zero, months: 2 });
  assert.equal(result.matched, false);
  assert.equal(result.rows.at(-1).inForecast, false);
});

test('partial leap-year months use whole-month scheduled amounts but leave the daily projection intact', () => {
  const model = { ...source, start: '2028-02-01', cost: 10, revenue: 0 };
  const plan = calendar(model);
  plan.events = ['02', '03', '04', '05'].map(month => event(`2028-${month}-20`, 'expense', 10));
  const result = reconcileCalendar(plan, model);
  assert.equal(result.matched, true);
  assert.deepEqual(result.rows.map(row => row.full), [true, true, true, false]);
  assert.equal(result.rows.at(-1).scheduledPayments, 1000);
  assert.equal(projectCash(plan, null).weeks.reduce((sum, week) => sum + week.payments, 0), 3000);
  plan.events.pop();
  assert.equal(reconcileCalendar(plan, model).matched, false);
});

test('operating targets apply first-month growth, churn, direct costs and cent-level gaps', () => {
  const model = { ...source, growth: 15, churn: 5, costGrowth: 4 };
  const plan = calendar(model);
  const initial = reconcileCalendar(plan, model);
  assert.deepEqual(initial.rows.map(row => [row.expectedReceipts, row.expectedPayments]),
    [[110000, 74000], [121000, 78280], [133100, 82863]]);
  for (const row of initial.rows) {
    plan.events.push(event(row.month + '-15', 'collection', row.expectedReceipts / 100));
    plan.events.push(event(row.month + '-15', 'expense', row.expectedPayments / 100));
  }
  assert.equal(reconcileCalendar(plan, model).matched, true);
  plan.events[1].amount -= 0.01;
  assert.equal(reconcileCalendar(plan, model).matched, false);
});
