export type Params={cash:number;revenue:number;cost:number;growth:number;volatility:number;costGrowth:number;churn:number;margin:number;threshold:number;months:number;trials:number;seed:number;raise:number;raiseMonth:number;raiseChance:number};
export type Band={month:number;p10:number;p25:number;p50:number;p75:number;p90:number;survival:number};
export type Result={params:Params;bands:Band[];paths:number[][];survival:number;breach:number;runway:number;cashAtRisk:number;profitable:number;hiringCapacity?:{startMonth:number;monthlyLimit:number|null}[];capitalTargets?:{percent:number;extraCash:number}[]};
export const defaults:Params;
export const fundingDelayMonths: number;
export function validate(p:Params):Params;
export function simulate(input:Partial<Params>, onHiringLimits?:(startMonth:number,limits:readonly number[])=>void):Result;
