'use client';
import { useState } from 'react';
import type { Actual } from './types';
import { money, type Currency } from '../../lib/domain';

export type CorrectionInput = { month:number; received:number; paid:number; reason:string };
const cents = (amount:number) => Math.round(amount * 100);
const valid = (value:string) => /^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= 1_000_000_000;
export function cashAmount(value:number, currency:Currency) {
  return money(value, currency, false, 2);
}

export function Correction({ rows, currency, busy, onSave }: {
  rows:Actual[]; currency:Currency; busy:boolean; onSave:(input:CorrectionInput)=>Promise<void>;
}) {
  const [month,setMonth] = useState(rows[rows.length - 1].month);
  return <details className="decision-disclosure">
    <summary>Correct a closed month</summary>
    <p>Use your bank records to correct receipts or payments. Each later month keeps its recorded transactions and carries the corrected balance forward.</p>
    <label className="field">Month to correct
      <select value={month} disabled={busy} onChange={event=>setMonth(Number(event.target.value))}>
        {rows.map(row => <option key={row.month} value={row.month}>Month {row.month}</option>)}
      </select>
    </label>
    <CorrectionForm key={month} row={rows.find(item=>item.month === month)!} rows={rows}
      currency={currency} busy={busy} onSave={onSave}/>
  </details>;
}

function CorrectionForm({ row, rows, currency, busy, onSave }: {
  row:Actual; rows:Actual[]; currency:Currency; busy:boolean; onSave:(input:CorrectionInput)=>Promise<void>;
}) {
  const [received,setReceived] = useState(String(row.received));
  const [paid,setPaid] = useState(String(row.paid));
  const [reason,setReason] = useState('');
  const amountsValid = valid(received) && valid(paid);
  const delta = cents(Number(received)) - cents(row.received) - cents(Number(paid)) + cents(row.paid);
  const changed = cents(Number(received)) !== cents(row.received) || cents(Number(paid)) !== cents(row.paid);
  const affected = rows.filter(item=>item.month >= row.month);
  const allowed = amountsValid && changed && affected.every(item => {
    const closing = cents(item.closing) + delta;
    return closing >= 0 && closing <= 100_000_000_000;
  });
  return <form onSubmit={event=>{
    event.preventDefault();
    if (allowed && reason.trim()) void onSave({month:row.month, received:Number(received), paid:Number(paid), reason:reason.trim()});
  }}>
    <fieldset disabled={busy}>
      <div className="decision-grid">
        <label className="field">Corrected cash received<input required type="number" min="0" max="1000000000" step=".01" value={received} onChange={event=>setReceived(event.target.value)}/></label>
        <label className="field">Corrected cash paid<input required type="number" min="0" max="1000000000" step=".01" value={paid} onChange={event=>setPaid(event.target.value)}/></label>
      </div>
      {changed && amountsValid && <div className="decision-scroll"><table aria-label="Correction preview">
        <thead><tr><th scope="col">Month</th><th scope="col">Previous close</th><th scope="col">Corrected close</th></tr></thead>
        <tbody>{affected.map(item=><tr key={item.month}><th scope="row">{item.month}</th><td>{cashAmount(item.closing,currency)}</td><td>{cashAmount((cents(item.closing)+delta)/100,currency)}</td></tr>)}</tbody>
      </table></div>}
      {changed && amountsValid && !allowed && <p role="alert">Check these amounts. Each closing balance must be between zero and one billion.</p>}
      <label className="field">Reason for correction<textarea required maxLength={500} rows={2} value={reason} onChange={event=>setReason(event.target.value)}/></label>
      <button className="btn primary" disabled={!allowed || !reason.trim()}>Save correction</button>
    </fieldset>
  </form>;
}
