'use client';
import {useEffect,useRef,useState} from 'react';
import {money, type Currency} from '../../lib/domain';
import type {Params} from '../../lib/engine.js';
import {calendarMonth} from '../../lib/decision.js';
import type {Offer, Analysis, Revision} from './types';
import {calculate} from './worker';
import DecisionResult from './result';

export type SavedInput = {name:string;reason:string;offer:Offer;forecastStartMonth:string};
type TestedOffer = {offer: Offer; analysis: Analysis};

function OfferComparison({reference, current, currency, elapsed, forecastStartMonth}: {
  reference: TestedOffer; current: TestedOffer; currency: Currency; elapsed: number; forecastStartMonth:string;
}) {
  return <section className="decision-block"><h2>Offers side by side</h2>
    <div className="decision-scroll"><table><thead><tr>
      {['Offer','Monthly cost','Reserve / target','Minimum payments','Earliest start','Chosen start','Outcomes at chosen start'].map(label=><th scope="col" key={label}>{label}</th>)}
    </tr></thead><tbody>{[reference,current].map(({offer,analysis},index)=><tr key={index}>
      <th scope="row">{index===0?'Reference':'Current'}</th>
      <td>{money(offer.monthlyCost,currency)}</td><td>{money(offer.reserve,currency)} / {offer.coverage}%</td>
      <td>{offer.minPayrollMonths ?? 1}</td>
      <td>{analysis.earliestMonth===null?'None':calendarMonth(forecastStartMonth, elapsed+analysis.earliestMonth)}</td>
      <td>{calendarMonth(forecastStartMonth, elapsed+analysis.selectedMonth)}</td>
      <td>{analysis.months[analysis.selectedMonth-1].covered.toLocaleString()} / {analysis.trials.toLocaleString()}</td>
    </tr>)}</tbody></table></div>
  </section>;
}

export default function DecisionEditor({params,currency,baseline,name,editable,demo,busy,onSave,startMonth}: {
  params:Params; currency:Currency; baseline?:Revision; name?:string; editable:boolean; demo:boolean;busy:boolean;startMonth:string;
  onSave:(input:SavedInput)=>Promise<void>;
}) {
  const [cost,setCost]=useState(baseline ? String(baseline.offer.monthlyCost) : '');
  const [reserve,setReserve]=useState(String(baseline?.offer.reserve ?? params.threshold));
  const [coverage,setCoverage]=useState(String(baseline?.offer.coverage ?? 90));
  const [minimum,setMinimum]=useState(String(baseline?.offer.minPayrollMonths ?? 1));
  const [forecastStartMonth,setForecastStartMonth]=useState(startMonth);
  const [selected,setSelected]=useState(String(baseline?.offer.selectedMonth ?? ''));
  const [decisionName,setName]=useState(name||'');
  const [reason,setReason]=useState('');
  const [checked,setChecked]=useState<TestedOffer|null>(
    baseline?.analysis ? {offer:baseline.offer,analysis:baseline.analysis}:null);
  const [reference,setReference]=useState<TestedOffer|null>(baseline?.analysis ? {offer:baseline.offer,analysis:baseline.analysis} : null);
  const [error,setError]=useState(''),[running,setRunning]=useState(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function testOffer(){
    const offer:Offer={monthlyCost:Number(cost),reserve:Number(reserve),coverage:Number(coverage),minPayrollMonths:Number(minimum),...(selected?{selectedMonth:Number(selected)}:{})};
    controller.current?.abort();
    const task=new AbortController();
    controller.current=task;setRunning(true);setError('');
    try{ const analysis=await calculate({params,offer},task.signal);setChecked({offer,analysis});}
    catch(e){if(!task.signal.aborted)setError((e as Error).message);}
    finally{if(!task.signal.aborted)setRunning(false);}
  }
  const elapsed=baseline?.actualThrough??0;
  const different = checked && reference && (
    checked.offer.monthlyCost!==reference.offer.monthlyCost || checked.offer.reserve!==reference.offer.reserve ||
    checked.offer.coverage!==reference.offer.coverage || checked.analysis.selectedMonth!==reference.analysis.selectedMonth ||
    (checked.offer.minPayrollMonths ?? 1) !== (reference.offer.minPayrollMonths ?? 1)
  );
  if(params.months===0) return <p>The original forecast period has ended.</p>;
  return <>
    {editable && <form className="decision-block" onSubmit={e=>{e.preventDefault();void testOffer();}}>
      <h2>Test the offer</h2>
      <fieldset disabled={running||busy}><div className="decision-grid">
        {!baseline && <label className="field">First forecast month<input type="month" required value={forecastStartMonth} onChange={e=>{setForecastStartMonth(e.target.value);setReference(null);setChecked(null);}}/></label>}
        <label className="field">Monthly hiring cost<input type="number" required min="0" max="1000000000" step=".01" value={cost}
          onChange={e=>{setCost(e.target.value);setChecked(null);}}/><small>Salary, taxes and benefits in {currency}.</small></label>
        <label className="field">Cash reserve<input type="number" required min="0" max="1000000000" step=".01" value={reserve}
          onChange={e=>{setReserve(e.target.value);setChecked(null);}}/><small>Minimum cash to keep through month {elapsed+params.months}.</small></label>
        <label className="field">Target share of outcomes (%)<input type="number" required min="1" max="100" step="1" value={coverage}
          onChange={e=>{setCoverage(e.target.value);setChecked(null);}}/></label>
        <label className="field">Minimum payroll payments<input type="number" required min="1" max="36" step="1" value={minimum}
          onChange={e=>{setMinimum(e.target.value);setChecked(null);}}/><small>Payments the forecast must cover from the proposed start.</small></label>
        <label className="field">Proposed first payment<select value={selected} onChange={e=>{setSelected(e.target.value);setChecked(null);}}>
          <option value="">Earliest qualifying month</option>
          {Array.from({length:params.months},(_,i)=><option value={i+1} key={i}>{calendarMonth(forecastStartMonth,elapsed+i+1)} · Month {elapsed+i+1}</option>)}
        </select></label>
      </div><button className="btn primary">{running?'Testing start dates…':'Test offer'}</button></fieldset>
    </form>}
    {error&&<p className="decision-error" role="alert">{error}</p>}
    {checked&&<DecisionResult analysis={checked.analysis} offer={checked.offer} currency={currency} elapsed={elapsed} hasFunding={params.raise>0} forecastStartMonth={forecastStartMonth}/>}
    {editable && checked && different && reference && <OfferComparison reference={reference} current={checked} currency={currency} elapsed={elapsed} forecastStartMonth={forecastStartMonth}/>}
    {editable && checked && !reference && <button type="button" className="btn" onClick={()=>setReference(checked)}>Keep this offer for comparison</button>}
    {editable && reference && !different && <p className="decision-muted">Test a different cost or start date to compare it with the reference offer.</p>}
    {editable && !demo && checked && <form className="decision-block" onSubmit={e=>{e.preventDefault();void onSave({
      name:decisionName.trim(),reason:reason.trim(),forecastStartMonth,offer:{...checked.offer,selectedMonth:checked.analysis.selectedMonth}});}}>
      <h2>{baseline?'Save a new revision':'Keep this decision'}</h2>
      <p>Record the {elapsed ? 'first remaining' : 'first'} payment in {calendarMonth(forecastStartMonth,elapsed+checked.analysis.selectedMonth)}{checked.analysis.months[checked.analysis.selectedMonth-1].covered<checked.analysis.requiredPaths || checked.analysis.horizon-checked.analysis.selectedMonth+1<(checked.offer.minPayrollMonths??1)?' even though this start misses the target':''} and the reason for your choice.</p>
      <fieldset disabled={busy||running}>
        {!baseline&&<label className="field">Decision name<input required maxLength={80} value={decisionName} onChange={e=>setName(e.target.value)} placeholder="First engineering hire"/></label>}
        <label className="field">Reason for this decision<textarea required maxLength={500} rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Why this start date?"/></label>
        <button className="btn" disabled={!reason.trim()||!decisionName.trim()}>{baseline?'Save revision':'Save decision'}</button>
      </fieldset>
    </form>}
  </>;
}
