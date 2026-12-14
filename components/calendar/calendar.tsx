'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {currencies,money,type Currency} from '../../lib/domain';
import {addDays,eventSchema,calendarSchema,convertedCents,emptyCalendar,projectCash,type CashCalendar,type CashEvent} from '../../lib/cash-calendar';
import {Loading,PageHeading,request} from '../kepler/common';
import type {Detail} from '../decisions/types';
import {makeCalendarSource} from '../../lib/calendar-source';
import {reconcileCalendar,type CalendarSource} from '../../lib/calendar-reconciliation.js';
import './calendar.css';

type Snapshot = {plan:CashCalendar|null;version:number;source:CalendarSource|null;reconciled:boolean;commitments?:{decisionId:string;name:string;first:string;monthlyCents:number}[]};
const labels = {collection:'Collection',payroll:'Existing payroll',expense:'Operating bill or other payment'};
const unreviewed = {collection:false,payroll:false,expense:false};
const categories = [
  ['collection','Customer collections reviewed'], ['payroll','Existing payroll reviewed'], ['expense','Rent and other bills reviewed'],
] as const;
function dateLabel(value:string) {
  return new Date(value+'T12:00:00Z').toLocaleDateString(undefined,{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
}
function today(){
  const date = new Date();
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function MoneyField({label,value,onChange}:{label:string;value:number;onChange:(v:number)=>void}){
  return <label className="field">{label}<input required type="number" min="0" max="1000000000" step=".01"
    value={Number.isFinite(value)?value:''} onChange={e=>onChange(e.currentTarget.valueAsNumber)}/></label>;
}
function EventForm({plan,initial,onApply,onCancel}:{plan:CashCalendar;initial:CashEvent|null;onApply:(e:CashEvent)=>void;onCancel:()=>void}) {
  const [currency,setCurrency]=useState<Currency>(initial?.currency || plan.currency);
  const [error,setError]=useState('');
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const date=String(data.get('date'));
    const event:CashEvent={id:initial?.id || crypto.randomUUID(),date,label:String(data.get('label')).trim(),
      kind:data.get('kind') as CashEvent['kind'],currency,amount:Number(data.get('amount')),
      rate:currency===plan.currency?1:Number(data.get('rate')),rateDate:currency===plan.currency?date:String(data.get('rateDate'))};
    const check=eventSchema.safeParse(event);
    if(!check.success){setError(check.error.issues[0].message);return;}
    onApply(check.data);
  }
  return <form className="calendar-entry" onSubmit={submit}><h3>{initial?'Edit cash movement':'Add cash movement'}</h3>
    <div className="calendar-fields">
      <label className="field">Description<input name="label" required maxLength={80} defaultValue={initial?.label} placeholder="e.g. June payroll"/></label>
      <label className="field">Type<select name="kind" defaultValue={initial?.kind || 'collection'}>{Object.entries(labels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label className="field">Settlement date<input name="date" required type="date" defaultValue={initial?.date || plan.start}/></label>
      <label className="field">Original amount<input name="amount" required type="number" step=".01" min=".01" max="1000000000" defaultValue={initial?.amount}/></label>
      <label className="field">Payment currency<select value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
      {currency!==plan.currency && <><label className="field">{plan.currency} per 1 {currency}<input name="rate" required type="number" min=".000001" max="100000" step=".000001" defaultValue={initial?.currency===currency?initial.rate:undefined}/></label>
      <label className="field">Exchange rate date<input name="rateDate" required type="date" defaultValue={initial?.rateDate || plan.start}/></label></>}
    </div>{error&&<p className="error-box" role="alert">{error}</p>}
    <div className="calendar-actions"><button className="btn primary">Apply to preview</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function Outlook({plan,isNew,verified,minimum}:{plan:CashCalendar;isNew:boolean;verified:boolean;minimum:number}){
  const [requestedPayments,setRequestedPayments]=useState(2);
  const minPayments=Math.max(minimum,requestedPayments);
  if(isNew && plan.opening===0 && plan.reserve===0 && plan.hire.monthly===0 && plan.events.length===0){
    return <section className="panel calendar-panel" aria-label="Cash outlook">
      <h2>13-week cash outlook</h2>
      <p>Enter opening cash or add a scheduled payment or collection to see the projected balance.</p>
    </section>;
  }
  const proposed=projectCash(plan,plan.hire.first);
  const baseline=projectCash(plan,null);
  const alternative=projectCash(plan,plan.hire.alternative);
  const fmt=(cents:number)=>money(cents/100,plan.currency,false,2);
  let earliest:string|null=null;
  if(verified && plan.hire.monthly>0){
    for(let i=0;i<91;i++){
      const date=addDays(plan.start,i), result=projectCash(plan,date);
      if(result.payments>=minPayments && !result.breach && !result.shortfall){earliest=date;break;}
    }
  }
  return <section className="panel calendar-panel" aria-label="Cash outlook"><h2>13-week cash outlook</h2>
    {plan.hire.monthly>0 && !verified && <div className="calendar-pending"><strong>Provisional payday</strong>
      <p>These scenarios use the entries dated so far. Reconcile and save the operating schedule to see the earliest qualifying payday.</p></div>}
    {plan.hire.monthly>0 && verified && <div className="calendar-verdict"><div><small>Earliest first payroll preserving the reserve</small>
      <strong>{earliest?dateLabel(earliest):'No qualifying date in this window'}</strong></div>
      <label className="field">Minimum paychecks covered<select value={minPayments} onChange={e=>setRequestedPayments(Number(e.target.value))}>{Array.from(new Set([minimum,2,3,4])).filter(n=>n>=minimum).sort((a,b)=>a-b).map(n=><option key={n}>{n}</option>)}</select></label></div>}
    <div className="table-wrap"><table><caption>{verified?'Impact of the hire':'Draft cash scenarios'} through {dateLabel(proposed.end)}</caption><thead><tr><th>Scenario</th><th>Lowest cash</th><th>First below reserve</th><th>First cash shortfall</th><th>Hire payments</th></tr></thead>
    <tbody>{[['Before hire',baseline],['First pay '+dateLabel(plan.hire.first),proposed],['Alternative '+dateLabel(plan.hire.alternative),alternative]].map(([name,data])=>{
      const result=data as typeof proposed;return <tr key={String(name)}><th scope="row">{String(name)}</th><td>{fmt(result.lowest.balance)}<small>{dateLabel(result.lowest.date)} · {result.lowest.label}</small></td>
      <td>{result.breach?dateLabel(result.breach.date):verified?'Reserve held':'None in draft'}</td><td>{result.shortfall?<>{dateLabel(result.shortfall.date)}<small>{result.shortfall.label}</small></>:verified?'None':'None in draft'}</td><td>{result.payments}</td></tr>;
    })}</tbody></table></div>
    <details><summary>Weekly balances for the proposed hire</summary><div className="table-wrap"><table><thead><tr><th>Week starting</th><th>Receipts</th><th>Payments</th><th>Lowest cash</th><th>Closing cash</th></tr></thead><tbody>{proposed.weeks.map(w=><tr key={w.start}><th scope="row">{dateLabel(w.start)}</th><td>{fmt(w.receipts)}</td><td>{fmt(w.payments)}</td><td>{fmt(w.low)}</td><td>{fmt(w.closing)}</td></tr>)}</tbody></table></div></details>
    <p>Payments settle before collections on the same day. Hire payroll repeats monthly on the first pay date’s day of month, or the last day of a shorter month.</p></section>;
}

type DecisionInputs = Pick<CashCalendar,'start'|'opening'|'reserve'|'hire'|'source'>;
function decisionInputs(model:CalendarSource,selectedMonth:number):DecisionInputs {
  const [year,month]=model.start.split('-').map(Number);
  const first=new Date(Date.UTC(year,month-1+selectedMonth-1,1)).toISOString().slice(0,10);
  return {source:{decisionId:model.decisionId,version:model.version},start:model.start,opening:model.opening,reserve:model.reserve,
    hire:{monthly:model.monthlyHire,first,alternative:addDays(first,7)}};
}
export default function Calendar({projectId,currency,archived,decisionId}:{projectId:string;currency:Currency;archived:boolean;decisionId?:string}){
  const [saved,setSaved]=useState<Snapshot|null>(null),[plan,setPlan]=useState<CashCalendar|null>(null);
  const [entry,setEntry]=useState<'add'|CashEvent|null>(null),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
  const [decision,setDecision]=useState<{name:string;model:CalendarSource;inputs:DecisionInputs}|null>(null);
  useEffect(()=>{
    let alive=true;
    Promise.all([request<Snapshot>('calendar/'+encodeURIComponent(projectId)),decisionId?request<Detail>('decisions/'+encodeURIComponent(decisionId)):null]).then(([snapshot,detail])=>{
      if(!alive)return;
      if(detail && (detail.decision.projectId!==projectId || detail.decision.currency!==currency))throw Error('Open the calendar from a hiring decision in this project.');
      if(detail?.ledgerConflict)throw Error(detail.ledgerConflict);
      const model=detail?makeCalendarSource(detail):null;
      const revision=detail?.versions[0];
      const source=detail && model?{name:detail.decision.name,model,inputs:decisionInputs(model,revision?.offer.selectedMonth??revision?.analysis?.selectedMonth??1)}:null;
      const draft=snapshot.plan || emptyCalendar(currency,today());
      setDecision(source);setSaved({...snapshot,plan:draft});setPlan(!snapshot.plan&&source&&reload===0?{...draft,...source.inputs}:draft);
      setEntry(null);setError('');
    }).catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;};
  },[currency,projectId,decisionId,reload]);
  const changed=JSON.stringify(plan)!==JSON.stringify(saved?.plan);
  useEffect(()=>{
    if(!changed || !plan)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn);
  },[changed,plan]);
  if(!plan || !saved)return error?<div role="alert" className="error-box">{error}<button onClick={()=>setReload(n=>n+1)}>Retry</button></div>:<Loading/>;
  const current=plan;
  const checked=calendarSchema.safeParse(plan);
  const latest=saved.source;
  const linked=decision?.model;
  const model=latest && (!linked || (latest.decisionId===linked.decisionId && latest.version>=linked.version))?latest:linked??null;
  const reconciliation=checked.success?reconcileCalendar(checked.data,model):null;
  const verified=Boolean(saved.reconciled && reconciliation?.matched && !changed && !entry && !busy);
  function update(next:CashCalendar){
    if(next.start!==current.start || next.source!==current.source)next={...next,reviewed:{...unreviewed}};
    else if(next.events!==current.events){
      const reviewed={...unreviewed,...current.reviewed};
      for(const kind of Object.keys(reviewed) as (keyof typeof reviewed)[]){
        if(JSON.stringify(current.events.filter(e=>e.kind===kind))!==JSON.stringify(next.events.filter(e=>e.kind===kind)))reviewed[kind]=false;
      }
      next={...next,reviewed};
    }
    setPlan(next);setNotice('');setError('');
  }
  async function save(){
    if(!saved || !checked.success)return;
    setBusy(true);setError('');
    try{const snapshot=await request<Snapshot>('calendar/'+encodeURIComponent(projectId),'POST',{version:saved.version,plan:checked.data});
      setSaved(snapshot);setPlan(snapshot.plan);setNotice('Calendar saved.');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const committed=saved.commitments??[];
  const alreadyCommitted=committed.some(item=>item.decisionId===current.source?.decisionId);
  async function commit(){
    if(!saved || !current.source || !verified || alreadyCommitted)return;
    setBusy(true);setError('');
    try {
      const result=await request<Snapshot>('calendar/'+encodeURIComponent(projectId),'POST',{
        action:'commit',version:saved.version,decisionId:current.source.decisionId,
        decisionVersion:current.source.version,commitmentCount:committed.length,
      });
      setSaved(result);setNotice('Hire committed to this project.');
    } catch(e){setError((e as Error).message);} finally {setBusy(false);}
  }
  return <div className="cash-calendar"><PageHeading title="Cash calendar" description="Test payroll and collection dates over the next 13 weeks."/>
    {decision&&<section className="panel calendar-panel"><h2>{decision.name} · Revision {decision.model.version}</h2>
      <p>Use the latest decision’s opening cash, reserve and monthly hire cost. Confirm the first payday with payroll and enter the expected settlement dates for operating cash flows.</p>
      <button disabled={archived||busy||!!entry} className="btn" onClick={()=>update({...current,...decision.inputs})}>Use decision figures</button>
    </section>}
    <fieldset disabled={busy||archived} className="calendar-body"><section className="panel calendar-panel"><h2>Opening position</h2><div className="calendar-fields">
      <label className="field">Window starts<input type="date" required value={plan.start} onChange={e=>update({...plan,start:e.target.value})}/></label>
      <MoneyField label={'Opening cash · '+currency} value={plan.opening} onChange={opening=>update({...plan,opening})}/>
      <MoneyField label={'Minimum reserve · '+currency} value={plan.reserve} onChange={reserve=>update({...plan,reserve})}/></div>
      <h3>Proposed hire</h3><div className="calendar-fields">
      <MoneyField label={'Monthly payroll · '+currency} value={plan.hire.monthly} onChange={monthly=>update({...plan,hire:{...plan.hire,monthly}})}/>
      <label className="field">First pay date<input required type="date" value={plan.hire.first} onChange={e=>update({...plan,hire:{...plan.hire,first:e.target.value}})}/></label>
      <label className="field">Alternative first pay date<input required type="date" value={plan.hire.alternative} onChange={e=>update({...plan,hire:{...plan.hire,alternative:e.target.value}})}/></label></div>
    </section></fieldset>
    {checked.success?<Outlook plan={checked.data} isNew={saved.version===0} verified={verified} minimum={model?.minPayments??1}/>:<p role="alert" className="error-box">{checked.error.issues[0].message}</p>}
    <section className="panel calendar-panel"><div className="calendar-title"><h2>Scheduled cash movements</h2><button className="btn" disabled={busy||archived||entry!==null||plan.events.length>=250} onClick={()=>setEntry('add')}>Add movement</button></div>
      {!plan.events.length && <p>Enter expected collections, existing payroll, and one-off payments. The proposed hire is counted separately.</p>}
      {!!plan.events.length && <div className="table-wrap"><table><thead><tr><th>Settlement</th><th>Movement</th><th>Original amount</th><th>Value in {currency}</th><th>Actions</th></tr></thead><tbody>{[...plan.events].sort((a,b)=>a.date.localeCompare(b.date)).map(item=>
        <tr key={item.id}><td>{dateLabel(item.date)}</td><th scope="row">{item.label}<small>{labels[item.kind]}</small></th><td>{money(item.amount,item.currency,false,2)} {item.currency}</td>
        <td>{money(convertedCents(item)/100,currency,false,2)}{item.currency!==currency && <small>1 {item.currency} = {item.rate} {currency} · {dateLabel(item.rateDate)}</small>}</td>
        <td><div className="calendar-actions"><button disabled={busy||archived||!!entry} className="btn small" aria-label={'Edit '+item.label} onClick={()=>setEntry(item)}>Edit</button>
        <button disabled={busy||archived||!!entry} className="btn small" aria-label={'Remove '+item.label} onClick={()=>update({...plan,events:plan.events.filter(row=>row.id!==item.id)})}>Remove</button></div></td></tr>)}</tbody></table></div>}
      {entry && <EventForm key={entry==='add'?'add':entry.id} plan={plan} initial={entry==='add'?null:entry} onCancel={()=>setEntry(null)} onApply={e=>{
        const exists=current.events.some(item=>item.id===e.id);
        update({...current,events:exists?current.events.map(item=>item.id===e.id?e:item):[...current.events,e]});setEntry(null);
      }}/>}
    </section>
    {checked.success && (plan.hire.monthly>0 || plan.source) && reconciliation && <section className="panel calendar-panel" aria-label="Reconcile operating cash">
      <h2>Reconcile operating cash</h2>
      {model ? <>
        <p>Compare each full month’s dated collections and payments with the operating budget in hiring decision revision {model.version}. Payments include existing payroll, bills and cost of sales. Enter the proposed hire only in the payroll field above.</p>
        {reconciliation.rows.some(row=>!row.full) && <p>For a month partly inside the 13 weeks, enter dates for the whole month. Only movements inside the 13 weeks affect the payday calculation.</p>}
        <div className="table-wrap"><table><caption>Monthly operating budget and dated amounts · {currency}</caption><thead><tr><th scope="col">Month</th><th scope="col">Collections</th><th scope="col">Operating payments</th></tr></thead>
        <tbody>{reconciliation.rows.map(row=><tr key={row.month}><th scope="row">{row.month}</th>{(['Receipts','Payments'] as const).map(kind=>{
          const expected=row[`expected${kind}`], scheduled=row[`scheduled${kind}`], gap=expected-scheduled;
          const fmt=(cents:number)=>money(cents/100,currency,false,2);
          return <td key={kind}>{fmt(scheduled)} dated{row.inForecast?<><small>Plan {fmt(expected)}</small><small className={gap?'calendar-gap':''}>{gap===0?'Matched':gap>0?fmt(gap)+' still to date':fmt(-gap)+' above plan'}</small></>:<small>Outside forecast</small>}</td>;
        })}</tr>)}</tbody></table></div>
        <fieldset className="calendar-review" disabled={busy||archived||!!entry}>
          <legend>Confirm schedule coverage</legend><p>Check each category after dating every expected movement, including months when nothing is due.</p>
          {categories.map(([kind,label])=><label key={kind}><input type="checkbox" checked={plan.reviewed?.[kind]??false} onChange={e=>update({...plan,reviewed:{...unreviewed,...plan.reviewed,[kind]:e.target.checked}})}/>{label}</label>)}
        </fieldset>
        {reconciliation.blockers.length>0 && <ul>{reconciliation.blockers.map(reason=><li key={reason}>{reason}</li>)}</ul>}
        {reconciliation.matched && <p>{verified?'Saved operating schedule reconciled.':'Save the calendar to verify the matched figures against the current decision.'}</p>}
      </>:<p>Open a saved hiring decision and choose its cash calendar to compare your dated movements with the monthly plan. <a href={'/decisions?project='+encodeURIComponent(projectId)}>View hiring decisions</a></p>}
      {plan.source && !verified && (!decision || (latest && linked && latest.decisionId===linked.decisionId && latest.version>linked.version)) &&
        <p><a href={'/calendar?project='+encodeURIComponent(projectId)+'&decision='+encodeURIComponent(plan.source.decisionId)}>Load the latest decision figures</a></p>}
    </section>}
    {error&&<p role="alert" className="error-box">{error}</p>}
    {(plan.source || committed.length>0)&&<section className="panel calendar-panel"><h2>Committed payroll</h2>
      {committed.length>0&&<ul>{committed.map(item=><li key={item.decisionId}>{item.name} · {money(item.monthlyCents/100,currency)} per month from {dateLabel(item.first)}</li>)}</ul>}
      {plan.source&&!alreadyCommitted&&<><p>Committing checks this offer together with existing commitments against the monthly forecast and dated cash schedule.</p>
      <button type="button" className="btn" disabled={!verified||archived} onClick={commit}>Commit this hire</button></>}
    </section>}
    <div className="calendar-actions"><button className="btn primary" disabled={!changed || !checked.success || busy || archived || !!entry} onClick={save}>{busy?'Saving…':'Save calendar'}</button>
      {changed && <button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Discard the calendar changes and reload the last saved version?'))setReload(n=>n+1);}}>Discard changes</button>}
      <span role="status">{notice || (entry?'Editing movement':changed?'Unsaved preview':saved.version?'Saved':'New calendar')}</span></div></div>;
}

