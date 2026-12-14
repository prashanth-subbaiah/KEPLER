import { cashPathSampler } from './engine.js';
import { projectCash } from './cash-projection.js';

function monthIndex(day) {
  return Number(day.slice(0,4))*12+Number(day.slice(5,7))-1;
}

// The source cash already reflects closed months. Only deduct payroll due
// during the remaining forecast, including contracts that began earlier.
export function checkCommitment(plan, revision, committed) {
  const {params,offer}=revision;
  const start=monthIndex(plan.start);
  const selected=monthIndex(plan.hire.first)-start+1;
  const dated=projectCash(plan,plan.hire.first,committed);
  if(plan.hire.first<plan.start || plan.hire.first>dated.end || !dated.payments)
    return {error:'Choose a first payday inside the saved 13-week calendar.'};
  if(selected!==offer.selectedMonth || params.months-selected+1<(offer.minPayrollMonths??1))
    return {error:'Match the start month and minimum payroll duration in the saved decision.'};
  if(dated.lowest.balance<=0 || dated.breach)
    return {error:'Combined payroll falls below the reserve or reaches zero on a dated payment. Review the cash calendar.'};
  const all=[...committed,{first:plan.hire.first,monthlyCents:Math.round(plan.hire.monthly*100)}];
  const cumulative=new Float64Array(params.months+1);
  for(let month=1;month<=params.months;month++){
    let due=0;
    for(const hire of all) if(monthIndex(hire.first)<=start+month-1) due+=hire.monthlyCents;
    cumulative[month]=cumulative[month-1]+due;
  }
  const sample=cashPathSampler(params);
  let covered=0;
  for(let trial=0;trial<params.trials;trial++){
    const {balances}=sample();
    let qualifies=true;
    for(let month=0;month<=params.months;month++){
      const cash=balances[month]-cumulative[month]/100;
      if(cash<=0 || cash<offer.reserve){qualifies=false;break;}
    }
    if(qualifies) covered++;
  }
  const required=Math.ceil(params.trials*offer.coverage/100);
  if(covered<required)return {error:'Combined payroll meets the full forecast target in '+covered+' of '+params.trials+' paths; '+required+' are required.'};
  return {covered,trials:params.trials};
}
