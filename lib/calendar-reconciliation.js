import { addDays, convertedCents } from './cash-projection.js';

function monthIndex(date) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

function monthStart(index) {
  const year = Math.floor(index / 12);
  return `${year}-${String(index % 12 + 1).padStart(2, '0')}-01`;
}

const cents = value => Math.round(value * 100);

// Compare the operating budget before simulation shocks, financing and the new hire.
// Gross collections and the associated cost of sales are shown separately here.
function operatingBudget(source, period) {
  const gross = source.revenue * (1 + (source.growth - source.churn) / 100) ** period;
  const spending = source.cost * (1 + source.costGrowth / 100) ** period;
  return {
    expectedReceipts: cents(gross),
    expectedPayments: cents(spending + gross * (100 - source.margin) / 100),
  };
}

export function reconcileCalendar(plan, source) {
  if (!source) return {
    rows: [],
    blockers: ['Open a saved hiring decision to reconcile its monthly operating plan.'],
    matched: false,
  };

  const blockers = [];
  if (plan.source?.decisionId !== source.decisionId || plan.source?.version !== source.version) {
    blockers.push('Apply the latest hiring decision figures and review the schedule again.');
  }
  if (plan.start !== source.start || cents(plan.opening) !== cents(source.opening) ||
      cents(plan.reserve) !== cents(source.reserve) || cents(plan.hire.monthly) !== cents(source.monthlyHire)) {
    blockers.push('Match the starting date, opening cash, reserve and monthly hire cost to the decision.');
  }

  const end = addDays(plan.start, 90);
  const firstMonth = monthIndex(plan.start);
  const lastMonth = monthIndex(end);
  const anchor = monthIndex(source.start);
  const rows = [];
  for (let index = firstMonth; index <= lastMonth; index++) {
    const firstDay = monthStart(index);
    const lastDay = addDays(monthStart(index + 1), -1);
    const month = firstDay.slice(0, 7);
    const period = index - anchor + 1;
    const inForecast = period >= 1 && period <= source.months;
    const budget = inForecast ? operatingBudget(source, period) : { expectedReceipts: 0, expectedPayments: 0 };
    const row = { month, full: firstDay >= plan.start && lastDay <= end, inForecast, ...budget,
      scheduledReceipts: 0, scheduledPayments: 0 };
    // Partial edge months reconcile against the full monthly budget. Settlement dates
    // outside the 91-day window remain excluded from the cash projection itself.
    for (const event of plan.events) {
      if (event.date.slice(0, 7) !== month) continue;
      if (event.kind === 'collection') row.scheduledReceipts += convertedCents(event);
      else if (event.kind === 'payroll' || event.kind === 'expense') row.scheduledPayments += convertedCents(event);
    }
    rows.push(row);
  }
  if (rows.some(row => !row.inForecast)) {
    blockers.push('The monthly forecast must cover every month touched by the 13-week window.');
  }
  if (rows.some(row => row.inForecast &&
      (row.scheduledReceipts !== row.expectedReceipts || row.scheduledPayments !== row.expectedPayments))) {
    blockers.push('Reconcile the dated collections and operating payments in each month below.');
  }
  if (plan.reviewed?.collection !== true) blockers.push('Review customer collection dates.');
  if (plan.reviewed?.payroll !== true) blockers.push('Review existing payroll dates.');
  if (plan.reviewed?.expense !== true) blockers.push('Review rent and other bill dates.');

  return { rows, blockers, matched: blockers.length === 0 };
}
