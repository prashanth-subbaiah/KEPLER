import {money} from '../../lib/domain';
import {demoScale, fictionalStartMonth, hiringDemo} from '../../lib/hiring-demo.js';
import type {Detail, Revision} from './types';
import {calculate} from './worker';

export async function demoDecision(signal:AbortSignal,currency:'USD'|'INR'='USD'):Promise<Detail> {
  const {params,offer,close:month,reviewed:reviewParams}=hiringDemo(currency);
  const original=await calculate({params,offer},signal);
  const reviewedOffer = {...offer, selectedMonth: Math.max(1, original.selectedMonth - 1)};
  const reviewed=await calculate({params:reviewParams,offer:reviewedOffer},signal);
  const created='2026-01-01T12:00:00Z';
  const initial:Revision={version:1,modelVersion:'decision-1',runId:'fictional-baseline',createdAt:created,offer:{...offer,selectedMonth:original.selectedMonth},
    analysis:original,params,forecastStartMonth:fictionalStartMonth,actualThrough:0,expectedClosing:null,variance:null,reason:`Keep a ${money(offer.reserve,currency)} reserve while bringing the first engineer onto payroll.`};
  const expectedClosing=1469987.4577991862 * demoScale[currency];
  return {decision:{id:'demo-hire',projectId:'demo',name:'First engineering hire',currency,createdAt:created,forecastStartMonth:fictionalStartMonth,runId:initial.runId},
    versions:[{...initial,version:2,createdAt:'2026-02-01T12:00:00Z',params:reviewParams,offer:reviewedOffer,analysis:reviewed,
      actualThrough:1,expectedClosing,variance:month.closing-expectedClosing,reason:'An annual equipment payment took closing cash below plan. Recheck the start date with the remaining 23 months.'},initial],actuals:[month]};
}
