import test from 'node:test';
import assert from 'node:assert/strict';
import { convertedCents, projectCash } from '../lib/cash-projection.js';

const plan = {start:'2028-02-01',opening:900,reserve:50,currency:'USD',hire:{monthly:1000},events:[]};
const collection = {id:'a',label:'Customer remittance',date:'2028-02-28',kind:'collection',amount:160000,currency:'INR',rate:.0125,rateDate:'2028-02-01'};

test('a late collection cannot cover an earlier payroll even when week-end cash is positive',()=>{
  const items={...plan,events:[collection]};
  const proposed=projectCash(items,'2028-02-27');
  assert.equal(proposed.lowest.date,'2028-02-27');
  assert.equal(proposed.shortfall.date,'2028-02-27');
  assert.equal(proposed.shortfall.balance,-10000);
  assert.equal(proposed.weeks[3].closing,190000);
  assert.equal(proposed.weeks.length,13);
  assert.equal(proposed.end,'2028-05-01');
  const moved = projectCash({...items,events:[{...collection,date:'2028-02-20'}]},'2028-02-27');
  assert.equal(moved.shortfall.date,'2028-04-27');
  const baseline=projectCash(items,null);
  assert.equal(baseline.payments,0);
  assert.equal(baseline.shortfall,null);
});
test('monthly payroll clamps day 31 to February and restores the original day in March',()=>{
  const monthly=projectCash({...plan,opening:2050},'2028-01-31');
  assert.equal(monthly.payments,3);
  assert.equal(monthly.breach.date,'2028-04-30');
  const second=projectCash({...plan,opening:1050},'2028-01-31');
  assert.equal(second.breach.date,'2028-03-31');
  const first=projectCash(plan,'2028-01-31');
  assert.equal(first.shortfall.date,'2028-02-29');
});
test('conversion rounds half of one minor unit once and same-day expenses settle before collections',()=>{
  assert.equal(convertedCents({amount:.01,rate:.5}),1);
  assert.equal(convertedCents({amount:1.03,rate:.5}),52);
  const sameDay=projectCash({...plan,events:[{...collection,date:'2028-02-15'}]},'2028-02-15');
  assert.equal(sameDay.shortfall.date,'2028-02-15');
  assert.equal(sameDay.shortfall.label,'Proposed hire payroll');
});

