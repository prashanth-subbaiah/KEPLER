'use client';
import {useState} from 'react';
import {download} from '../kepler/common';
import type {Currency} from '../../lib/domain';
import type {Actual, Detail, Revision} from './types';
import { Correction, cashAmount, type CorrectionInput } from './correction';

export type MonthSubmission = ({rows: Actual[]} | {csv: string}) & {operatingBaseline?:{revenue:number;cost:number};reason?:string};
export function Actuals({detail, revision, rows, currency, demo, busy, onRecord, onCorrect, onAdopt}: {
  detail: Detail; revision: Revision; rows: Actual[]; currency: Currency; demo: boolean; busy: boolean;
  onRecord:(rows: MonthSubmission)=>Promise<void>; onCorrect:(input:CorrectionInput)=>Promise<void>; onAdopt:(reason:string)=>Promise<void>;
}) {
  const last = detail.versions[0];
  const original = detail.versions.at(-1)!;
  const nextMonth = detail.actuals.length + 1;
  const nextOpening = detail.actuals.at(-1)?.closing ?? original.params.cash;
  const [mode, setMode] = useState<'manual'|'csv'>('manual');
  const [received,setReceived] = useState(''), [paid,setPaid] = useState(''), [closing,setClosing] = useState('');
  const [csv,setCsv] = useState(''),[fileError,setFileError] = useState('');
  const [reviseBase,setReviseBase]=useState(false), [reason,setReason]=useState(''), [resolution,setResolution]=useState('');
  const [newRevenue,setNewRevenue]=useState(''),[newCost,setNewCost]=useState('');
  const elapsed=mode==='manual'?1:Math.max(1,csv.trim().split(/\r?\n/).length-1);
  const carryRevenue=last.params.revenue*(1+(last.params.growth-last.params.churn)/100)**elapsed;
  const carryCost=last.params.cost*(1+last.params.costGrowth/100)**elapsed;
  const remaining=last.params.months>elapsed;
  const overrides=reviseBase&&remaining ? {operatingBaseline:{revenue:Number(newRevenue),cost:Number(newCost)},reason:reason.trim()} : {};
  const baselineReady=!reviseBase || !remaining || (reason.trim().length>0 && [newRevenue,newCost].every(v=>v.trim()!=='' && Number.isFinite(+v) && +v>=0 && +v<=1e9 && Math.abs(Math.round(+v*100)/100-(+v))<1e-8));
  const ready = received !== '' && paid !== '' && closing !== '';
  const delta = Math.round(Number(closing)*100) - Math.round(nextOpening*100) - Math.round(Number(received)*100) + Math.round(Number(paid)*100);
  const end = last.params.months === 0;
  return <section className="decision-block">
    <h2>Monthly cash review</h2>
    {rows.length > 0 && <div className="decision-scroll"><table aria-label="Recorded monthly cash"><thead><tr>{['Month','Opening cash','Received','Paid','Closing cash'].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.month}><th scope="row">{row.month}</th>{[row.opening,row.received,row.paid,row.closing].map((v,i) => <td key={i}>{cashAmount(v,currency)}</td>)}</tr>)}</tbody></table></div>}
    {revision.correction && <p>Month {revision.correction.month} receipts changed from {cashAmount(revision.correction.before.received,currency)} to {cashAmount(revision.correction.after.received,currency)} and payments from {cashAmount(revision.correction.before.paid,currency)} to {cashAmount(revision.correction.after.paid,currency)}.</p>}
    {detail.ledgerConflict && <section className="decision-error"><p>{detail.ledgerConflict}</p><p>To use this decision’s reconciled bank figures for disputed months, record why they match your bank statement. Its earlier decision revisions remain available.</p><label className="field">Reason for choosing these bank figures<input value={resolution} maxLength={1000} onChange={e=>setResolution(e.target.value)}/></label><button className="btn" disabled={busy||!resolution.trim()} onClick={()=>void onAdopt(resolution.trim())}>Adopt these project balances</button></section>}
    {revision.version === last.version && !detail.ledgerConflict && !demo && rows.length > 0 &&
      <Correction rows={rows} currency={currency} busy={busy} onSave={onCorrect}/>}
    {revision.version !== last.version ? <p>Cash records as saved in revision {revision.version}.</p> : detail.ledgerConflict ? null : end ? <p>The last forecast month is closed.</p> : demo ? <p>This fictional company has closed month {last.actualThrough}. Choose a revision to inspect the recorded change.</p> :
    <details className="decision-disclosure"><summary>Record a month</summary>
      <p>Use the cash that entered and left the bank in month {nextMonth}. Saving a close updates the project cash ledger for every hiring decision covering this month.</p>
      <div className="decision-tabs"><button type="button" className="btn" aria-pressed={mode==='manual'} onClick={()=>setMode('manual')}>Enter amounts</button>
      <button type="button" className="btn" aria-pressed={mode==='csv'} onClick={()=>setMode('csv')}>Import CSV</button></div>
      {remaining && <fieldset className="decision-disclosure"><legend>Operating baseline after close</legend><p>Carried monthly receipts {cashAmount(carryRevenue,currency)} · spending {cashAmount(carryCost,currency)}. The next forecast applies growth to this base.</p><label><input type="checkbox" checked={reviseBase} onChange={e=>{setReviseBase(e.target.checked);setNewRevenue(carryRevenue.toFixed(2));setNewCost(carryCost.toFixed(2));}}/> Use reviewed operating amounts</label>{reviseBase && <div className="decision-grid"><label className="field">Reviewed monthly receipts<input type="number" min="0" max="1000000000" step=".01" value={newRevenue} onChange={e=>setNewRevenue(e.target.value)}/></label><label className="field">Reviewed monthly spending<input type="number" min="0" max="1000000000" step=".01" value={newCost} onChange={e=>setNewCost(e.target.value)}/></label><label className="field">Reason for changing the baseline<input maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label></div>}</fieldset>}
      {mode==='manual' ? <form onSubmit={e=>{e.preventDefault(); if(ready && delta===0 && baselineReady) void onRecord({...overrides,rows:[{month:nextMonth,opening:nextOpening,received:+received,paid:+paid,closing:+closing}]});}}>
        <div className="decision-grid">
          <label className="field">Opening cash<input readOnly value={nextOpening}/></label>
          <label className="field">Cash received<input required type="number" step=".01" min="0" max="1000000000" value={received} onChange={e=>setReceived(e.target.value)}/></label>
          <label className="field">Cash paid<input required type="number" step=".01" min="0" max="1000000000" value={paid} onChange={e=>setPaid(e.target.value)}/></label>
          <label className="field">Closing cash<input required type="number" step=".01" min="0" max="1000000000" value={closing} onChange={e=>setClosing(e.target.value)}/></label>
        </div>
        {ready && <p role="status">{delta===0?'Cash reconciles.':'Closing cash must equal opening cash plus receipts minus payments.'}</p>}
        <button className="btn primary" disabled={busy || !baselineReady || !ready || delta!==0}>Save month and review</button>
      </form> : <form onSubmit={e=>{e.preventDefault();if(baselineReady)void onRecord({csv,...overrides});}}>
        <p>Include consecutive months beginning with month {nextMonth}. Use plain amounts without currency symbols.</p>
        <button type="button" className="text-link" onClick={()=>download('kepler-actuals-template.csv','month,opening,received,paid,closing\n'+nextMonth+','+nextOpening+',0,0,'+nextOpening+'\n','text/csv')}>Download CSV template</button>
        <label className="field">Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={async e=>{
          const file=e.target.files?.[0]; if(!file)return;
          setCsv('');setFileError('');
          if(file.size>12000){setFileError('Use a CSV under 12 KB.');return;}
          try {setCsv((await file.text()).replace(/^\uFEFF/,''));} catch {setFileError('The file could not be read.');}
        }}/></label>
        <label className="field">CSV to import<textarea rows={4} value={csv} maxLength={12000} onChange={e=>setCsv(e.target.value)} required/></label>
        {fileError && <p role="alert">{fileError}</p>}
        <button className="btn primary" disabled={busy || !baselineReady || !csv.trim()}>Import and review</button>
      </form>}
    </details>}
  </section>;
}
