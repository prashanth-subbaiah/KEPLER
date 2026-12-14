import { z } from 'zod';
import type { Params, Result } from './engine.js';
export const currencies=['USD','INR','EUR','GBP','CAD','AUD'] as const;
export type Currency=typeof currencies[number];
export const basicDefaults:Params={cash:0,revenue:0,cost:0,growth:0,volatility:9,costGrowth:0,churn:0,margin:100,threshold:0,months:24,trials:5000,seed:42,raise:0,raiseMonth:9,raiseChance:70};
export const sampleParams:Params={...basicDefaults,cash:500000,revenue:25000,cost:55000};
export const nameSchema=z.string().trim().min(1,'Enter a name.').max(80,'Use 80 characters or fewer.');
export const projectSchema=z.object({name:nameSchema,currency:z.enum(currencies),description:z.string().trim().max(1000).default('')});
export const profileSchema=z.object({displayName:nameSchema,currency:z.enum(currencies),horizon:z.union([z.literal(12),z.literal(24),z.literal(36)])});
export const idSchema=z.string().min(1).max(200);
export const requestKeySchema=z.string().uuid();
export type Project={id:string;name:string;currency:Currency;description:string;archived:number;createdAt:string;updatedAt:string};
export type Profile={displayName:string;currency:Currency;horizon:number;onboardingComplete:number};
export type Plan={id:string;projectId:string;name:string;currency:Currency;notes:string;params:Params;version:number;createdAt:string;updatedAt:string;archived:number};
export type RunSummary={id:string;projectId:string;name:string;currency:Currency;createdAt:string;survival:string;runway:number;horizon:number;trials:number;durationMs:number;archived:number;engineVersion:string};
export type Run=RunSummary&{result:Result;params:Params};
export type Activity={id:string;action:string;summary:string;createdAt:string;entityId:string;projectId:string|null};
export type Workspace={user:{name:string;email:string};profile:Profile;projects:Project[];defaultProjectId:string;project:Project;latest:Run|null;counts:{plans:number;runs:number}};
export type PageData<T>={items:T[];next:string|null;total:number};
export function money(value:number,currency:Currency='USD',compact=false,maximumFractionDigits=compact?1:0){
  return new Intl.NumberFormat(currency==='INR'?'en-IN':'en-US',{
    style:'currency',currency,notation:compact?'compact':'standard',minimumFractionDigits:0,maximumFractionDigits,
  }).format(value);
}
export function pct(value:number){return `${(value*100).toFixed(1)}%`;}
export function runway(value:{runway:number;horizon?:number;params?:Params}){const horizon=value.horizon??value.params!.months;return value.runway>horizon?`${horizon}+`:String(value.runway);}
