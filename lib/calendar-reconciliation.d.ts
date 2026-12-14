import type { CashCalendar } from './cash-calendar';

export type CalendarSource = {
  decisionId: string;
  version: number;
  start: string;
  opening: number;
  reserve: number;
  monthlyHire: number;
  months: number;
  revenue: number;
  cost: number;
  growth: number;
  churn: number;
  margin: number;
  costGrowth: number;
  minPayments: number;
};

export type ReconciliationRow = {
  month: string;
  full: boolean;
  inForecast: boolean;
  expectedReceipts: number;
  expectedPayments: number;
  scheduledReceipts: number;
  scheduledPayments: number;
};

export function reconcileCalendar(plan: CashCalendar, source: CalendarSource | null): {
  rows: ReconciliationRow[];
  blockers: string[];
  matched: boolean;
};
