import type { Params } from './engine';
export type HiringOffer = { monthlyCost: number; reserve: number; coverage: number; selectedMonth?: number; minPayrollMonths?: number };
export type SensitivityKind = 'base' | 'receiptDelay' | 'fundingDelay' | 'higherCost';
export type HiringAnalysis = {
  trials: number;
  horizon: number;
  requiredPaths: number;
  earliestMonth: number | null;
  months: { month: number; covered: number; payments?: number }[];
  selectedMonth: number;
  sensitivities: { kind: SensitivityKind; earliestMonth: number | null; covered: number; extraCash: number }[];
};
export function analyzeHiring(params: Params, offer: HiringOffer): HiringAnalysis;
export function needsLongerForecast(analysis: HiringAnalysis, offer: HiringOffer): boolean;
export function calendarMonth(start: string, month: number, locale?: string): string;
