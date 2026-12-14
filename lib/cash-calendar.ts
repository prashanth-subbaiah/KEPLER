import { z } from 'zod';
import type { Currency } from './domain';

import {addDays} from './cash-projection.js';
export {addDays,convertedCents,projectCash} from './cash-projection.js';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a calendar date.').refine(value => {
  const timestamp = Date.parse(value + 'T00:00:00Z');
  return value >= '1900-01-01' && value <= '2200-12-31' && Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0,10) === value;
}, 'Enter a valid date between 1900 and 2200.');
const amount = z.number().finite().min(0).max(1e9).refine(value => Number(value.toFixed(2)) === value, 'Use at most two decimal places.');
const currency = z.enum(['USD','INR','EUR','GBP','CAD','AUD']);
export const eventSchema = z.object({
  id: z.string().uuid(), label: z.string().trim().min(1).max(80), date: day,
  kind: z.enum(['collection','payroll','expense']), currency, amount: amount.refine(v => v > 0),
  rate: z.number().positive().max(1e5).refine(v => Number(v.toFixed(6)) === v, 'Use up to six decimal places for the rate.'),
  rateDate: day,
}).refine(e => e.amount * e.rate <= 1e10, 'The converted amount exceeds the supported range.')
  .refine(e => e.rateDate <= e.date, 'The rate date must be on or before the payment date.');

export const calendarSchema = z.object({
  start: day, currency, opening: amount, reserve: amount,
  hire: z.object({monthly: amount, first: day, alternative: day}),
  events: z.array(eventSchema).max(250, 'Keep up to 250 entries per calendar.'),
  source: z.object({decisionId:z.string().min(1).max(200),version:z.number().int().positive()}).optional(),
  reviewed: z.object({collection:z.boolean(),payroll:z.boolean(),expense:z.boolean()}).optional(),
}).superRefine((plan, ctx) => {
  if (new Set(plan.events.map(e => e.id)).size !== plan.events.length) {
    ctx.addIssue({code:'custom',message:'Each entry needs its own ID.'});
  }
  if (plan.events.some(e => e.currency === plan.currency && e.rate !== 1)) {
    ctx.addIssue({code:'custom',message:'Use a rate of 1 for payments in the project currency.'});
  }
});

export type CashCalendar = z.infer<typeof calendarSchema>;
export type CashEvent = CashCalendar['events'][number];
export function emptyCalendar(currency: Currency, start: string): CashCalendar {
  return {start,currency,opening:0,reserve:0,events:[],hire:{monthly:0,first:start,alternative:addDays(start,7)}};
}

