import type { Params } from './engine.js';

export type ForecastBand = { month: number; p10: number; p50: number; p90: number };
type Vintage = { createdAt?:string; knownMonthsAtIssue?:number[]; version: number; actualThrough: number; forecastBands?: ForecastBand[]; actuals?: {month:number; opening:number; closing:number}[] };
type ObservedClose = { month: number; closing: number };
export type Timing = 'prospective'|'in-period'|'historical'|'unverified'|'early-close';
export type Matched = Omit<ForecastBand, 'month'> & { timing:Timing; issuedAt:string|null; targetPeriod:string|null; recordedAt:string|null; month: number; lead: number; version: number; model: string; actual: number; inside: boolean; error: number; baseline:number|null };
export type Group = { timing:'prospective'|'in-period'|'historical'; lead: number; model: string; n: number; hits: number; hitRate: number; meanError: number; meanAbsoluteError: number; meanWidth:number; pairedCount:number; pairedModelError:number|null; pairedBaselineError:number|null };
export function forecastVintage(params: Params, offer: {monthlyCost:number; selectedMonth?:number}): ForecastBand[];
export function scoreVintages(versions: Vintage[], actuals: ObservedClose[], originalBands?: ForecastBand[], options?: {forecastStartMonth?:string; sourceIssuedAt?:string; closeRecordedAt?:Record<number,string>}): {rows:Matched[]; groups:Group[]; comparisonGroups:Group[]};
