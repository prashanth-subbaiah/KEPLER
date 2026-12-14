import type { Params } from '../../lib/engine.js';
import type { analyzeHiring } from '../../lib/decision.js';
import type { Currency } from '../../lib/domain';

export type Offer = Parameters<typeof analyzeHiring>[1];
export type Analysis = ReturnType<typeof analyzeHiring>;
export type Actual = { month: number; opening: number; received: number; paid: number; closing: number };
export type DecisionSummary = { forecastStartMonth?:string; id: string; runId: string; projectId: string; currency: Currency; name: string; createdAt: string };
export type Revision = { knownMonthsAtIssue?:number[]; forecastStartMonth?:string; version: number; modelVersion?: string; runId: string; createdAt: string; reason: string; offer: Offer; analysis: Analysis|null; params: Params; actualThrough: number; expectedClosing: number|null; variance: number|null; actuals?: Actual[]; correction?: {month:number; before:Actual; after:Actual}; forecastBands?: {month:number;p10:number;p50:number;p90:number}[] };
export type Detail = { ledgerConflict?:string; closeRecordedAt?:Record<number,string>; decision: DecisionSummary; versions: Revision[]; actuals: Actual[] };
export type AnalysisInput = { params: Params; offer: Offer };
