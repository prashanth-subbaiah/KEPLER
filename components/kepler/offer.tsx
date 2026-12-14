'use client';
import { useEffect, useRef, useState } from 'react';
import type { Params } from '../../lib/engine';
import { money, pct, type Currency } from '../../lib/domain';

type Option = { month: number; covered: number };

export default function Offer({ params, currency }: { params: Params; currency: Currency }) {
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ cost: number; options: Option[] }>();
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  function compare() {
    const amount = Number(cost);
    if (!cost.trim() || !Number.isSafeInteger(amount) || amount < 0) return;
    setBusy(true);
    setError('');
    setResult(undefined);
    function finish() {
      worker.current?.terminate();
      worker.current = null;
      setBusy(false);
    }
    function failed() {
      finish();
      setError('The comparison could not finish. Please try again.');
    }
    try {
      const task = new Worker(new URL('./offer.worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      task.onmessage = ({ data }: MessageEvent<Option[]>) => {
        setResult({ cost: amount, options: data });
        finish();
      };
      task.onerror = failed;
      task.postMessage({ params, cost: amount });
    } catch { failed(); }
  }
  const earliest = result?.options.find(option => option.covered >= Math.ceil(params.trials * .9));
  return <section>
    <h3>Test a hiring offer</h3>
    <form onSubmit={event => { event.preventDefault(); compare(); }}>
      <label className="field">Monthly cost including benefits ({currency})
        <input required type="number" min="0" max="1000000000" step="1" value={cost} disabled={busy}
          onChange={event => { setCost(event.target.value); setResult(undefined); setError(''); }}/>
      </label>
      <button className="btn" disabled={busy}>{busy ? 'Comparing start dates…' : 'Compare start dates'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div aria-live="polite">
      <p>{earliest ? 'Month ' + earliest.month + ' is the earliest tested start that reaches 90% coverage.' :
        'All three start dates fall below 90% coverage.'} Monthly cost: {money(result.cost,currency)}.</p>
      <table><thead><tr><th>First payment</th><th>Outcomes preserving the reserve</th></tr></thead>
        <tbody>{result.options.map(option => <tr key={option.month}><th scope="row">Month {option.month}</th>
          <td>{option.covered.toLocaleString()} / {params.trials.toLocaleString()} ({pct(option.covered / params.trials)})</td></tr>)}</tbody></table>
    </div>}
  </section>;
}
