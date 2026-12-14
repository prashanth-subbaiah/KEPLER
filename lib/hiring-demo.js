import { defaults } from './engine.js';

export const fictionalStartMonth = '2026-01';
export const demoScale = { USD: 1, INR: 80 };

export function hiringDemo(currency = 'USD') {
  const scale = demoScale[currency];
  const params = { ...defaults, cash: 1500000 * scale, revenue: 25000 * scale,
    cost: 55000 * scale, threshold: 100000 * scale, churn: 0, growth: 0, margin: 100, costGrowth: 0 };
  const offer = { monthlyCost: 20000 * scale, reserve: params.threshold, coverage: 90 };
  const close = { month: 1, opening: params.cash, received: params.revenue, paid: 125000 * scale, closing: 1400000 * scale };
  const reviewed = { ...params, cash: close.closing, months: params.months - 1, raiseMonth: params.raiseMonth - 1 };
  return { params, offer, close, reviewed };
}
