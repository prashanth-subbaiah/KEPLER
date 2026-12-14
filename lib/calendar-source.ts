import type { CalendarSource } from './calendar-reconciliation.js';
import type { Params } from './engine.js';
import type { HiringOffer } from './decision.js';

type DecisionForCalendar = {
  decision: { id: string; forecastStartMonth?: string | null; createdAt: string };
  versions: {
    version: number;
    forecastStartMonth?: string;
    params: Params;
    offer: HiringOffer;
    actualThrough: number;
  }[];
};

export function makeCalendarSource({decision, versions}: DecisionForCalendar): CalendarSource {
  const {params, offer, actualThrough, forecastStartMonth, version} = versions[0];
  const anchor = forecastStartMonth ?? decision.forecastStartMonth ?? decision.createdAt.slice(0,7);
  const [year, month] = anchor.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1 + actualThrough, 1)).toISOString().slice(0,10);
  return {
    decisionId: decision.id, version, start, opening: params.cash, reserve: offer.reserve,
    monthlyHire: offer.monthlyCost, minPayments: offer.minPayrollMonths ?? 1,
    months: params.months, revenue: params.revenue, cost: params.cost, growth: params.growth,
    churn: params.churn, margin: params.margin, costGrowth: params.costGrowth,
  };
}
