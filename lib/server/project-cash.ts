import type { Params } from '../engine.js';
import { fail } from './data';

export type CashRow = { month:number; opening:number; received:number; paid:number; closing:number };
export type DatedCash = Omit<CashRow, 'month'> & { period:string; firstRecordedAt?:string };
export type Ledger = { version:number; periods:Map<string,DatedCash> };

export function periodAt(start: string, offset: number) {
  const [year, month] = start.split('-').map(Number);
  const index = year * 12 + month - 1 + offset;
  return String(Math.floor(index / 12)).padStart(4, '0') + '-' + String(index % 12 + 1).padStart(2, '0');
}

export function dated(start:string, {month,...values}:CashRow): DatedCash {
  return {period:periodAt(start,month-1),...values};
}

export function sameCash(a:Omit<CashRow,'month'>, b:Omit<CashRow,'month'>) {
  return a.opening===b.opening && a.received===b.received && a.paid===b.paid && a.closing===b.closing;
}

export function decisionCash(ledger:Ledger, start:string, horizon:number):CashRow[] {
  const rows:CashRow[] = [];
  for(let month=1;month<=horizon;month++){
    const entry = ledger.periods.get(periodAt(start,month-1));
    if(!entry) break;
    rows.push({month,opening:entry.opening,received:entry.received,paid:entry.paid,closing:entry.closing});
  }
  return rows;
}

export function appendCash(ledger:Ledger, start:string, rows:CashRow[]) {
  const changes:DatedCash[] = [];
  for(const row of rows){
    const entry=dated(start,row);
    const existing=ledger.periods.get(entry.period);
    if(existing && !sameCash(existing,entry)) fail(409,'This month is already closed in the project ledger. Review the recorded close or submit a correction.');
    if(!existing) changes.push(entry);
    const previous=ledger.periods.get(periodAt(entry.period,-1));
    const next=ledger.periods.get(periodAt(entry.period,1));
    if(previous && previous.closing!==entry.opening || next && next.opening!==entry.closing)
      fail(409,'Opening and closing balances must agree with adjacent calendar months in the project ledger.');
  }
  return changes;
}

export function correctedPeriods(ledger:Ledger, period:string, received:number, paid:number) {
  const changes:DatedCash[]=[];
  let entry=ledger.periods.get(period);
  if(!entry) return fail(409,'Reload the shared cash ledger before correcting it.');
  let opening=entry.opening;
  while(entry){
    const receipts=entry.period===period?received:entry.received;
    const payments=entry.period===period?paid:entry.paid;
    const closing=(Math.round(opening*100)+Math.round(receipts*100)-Math.round(payments*100))/100;
    if(closing<0 || closing>1e9) fail(400,'Correction puts closing cash outside the supported range in '+entry.period+'.');
    changes.push({period:entry.period,opening,received:receipts,paid:payments,closing});
    opening=closing;
    entry=ledger.periods.get(periodAt(entry.period,1));
  }
  return changes;
}

export function rollOperations(p:Params, elapsed:number, baseline?:{revenue:number;cost:number}) {
  const revenue=baseline?.revenue ?? p.revenue * (1+(p.growth-p.churn)/100) ** elapsed;
  const cost=baseline?.cost ?? p.cost * (1+p.costGrowth/100) ** elapsed;
  if(revenue>1e9 || cost>1e9) fail(400,'The carried operating baseline exceeds the supported amount. Enter reviewed receipts and spending for the next forecast.');
  return {revenue,cost};
}
