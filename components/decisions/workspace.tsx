'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {Currency,PageData,Run,RunSummary} from '../../lib/domain';
import {money} from '../../lib/domain';
import {calendarMonth} from '../../lib/decision.js';
import {request, Loading, download} from '../kepler/common';
import type {Detail,DecisionSummary} from './types';
import {demoDecision} from './demo';
import DecisionEditor,{type SavedInput} from './editor';
import {Actuals,type MonthSubmission} from './actuals';
import type {CorrectionInput} from './correction';
import ForecastBacktest from '../backtests/forecast-backtest';
import './workspace.css';

type Props = {demo?:boolean;projectId?:string;decisionId?:string;runId?:string|null;currency?:Currency};
const query=(projectId?:string)=>'?project='+encodeURIComponent(projectId||'');

export default function DecisionWorkspace(props:Props){
  return <Workspace key={[props.demo,props.projectId,props.decisionId,props.runId].join('/')} {...props}/>;
}

function Workspace({demo=false,projectId,decisionId,runId,currency='USD'}:Props){
  const router=useRouter();
  const [demoCurrency,setDemoCurrency]=useState<'USD'|'INR'>('USD');
  const [detail,setDetail]=useState<Detail|null>(null),[revision,setRevision]=useState(0);
  const [saved,setSaved]=useState<DecisionSummary[]>([]),[runs,setRuns]=useState<RunSummary[]>([]),[next,setNext]=useState<string|null>(null);
  const [selectedRun,setSelectedRun]=useState(runId||''),[loadedRun,setSource]=useState<Run|null>(null);
  const source=loadedRun?.id===selectedRun ? loadedRun : null;
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [attempt,setAttempt]=useState(0);
  const retry=useRef({signature:'',id:''});
  useEffect(()=>{
    const control=new AbortController();
    async function load(){
      setError('');setLoading(true);
      if(demo || decisionId){
        const data=demo ? await demoDecision(control.signal,demoCurrency) : await request<Detail>('decisions/'+encodeURIComponent(decisionId!));
        if(control.signal.aborted)return;
        if(!demo && projectId!==data.decision.projectId){
          router.replace('/decisions/'+encodeURIComponent(data.decision.id)+query(data.decision.projectId));
          return;
        }
        setDetail(data);setRevision(data.versions[0].version);
      }else if(projectId){
        const [list,forecasts]=await Promise.all([
          request<{items:DecisionSummary[]}>('decisions'+query(projectId)),
          request<PageData<RunSummary>>('runs'+query(projectId)+'&limit=50')
        ]);
        if(control.signal.aborted)return;
        setSaved(list.items);setRuns(forecasts.items);setNext(forecasts.next);
        setSelectedRun(runId||forecasts.items[0]?.id||'');
      }
    }
    load().catch(e=>{if(!control.signal.aborted)setError((e as Error).message);}).finally(()=>{if(!control.signal.aborted)setLoading(false);});
    return ()=>control.abort();
  },[attempt,decisionId,demo,demoCurrency,projectId,runId,router]);
  useEffect(()=>{
    if(!selectedRun || demo || decisionId)return;
    let active=true;
    request<{run:Run}>('runs/'+encodeURIComponent(selectedRun)).then(({run})=>{
      if(!active)return;
      if(run.projectId!==projectId && run.id===runId && !run.archived){
        router.replace('/decisions'+query(run.projectId)+'&run='+encodeURIComponent(run.id));
        return;
      }
      if(run.projectId!==projectId || run.archived)throw Error('Choose an active forecast for this company.');
      setSource(run);
    }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[selectedRun,projectId,decisionId,demo,attempt,runId,router]);

  async function mutate(path:string,body:object){
    const signature=JSON.stringify([path,body]);
    if(signature!==retry.current.signature)retry.current={signature,id:crypto.randomUUID()};
    setBusy(true);setError('');setNotice('');
    try{
      const updated=await request<Detail>(path,'POST',{...body,requestId:retry.current.id});
      retry.current={signature:'',id:''};
      if(!decisionId){
        router.push('/decisions/'+updated.decision.id+query(updated.decision.projectId));
      }else{
        setDetail(updated);setRevision(updated.versions[0].version);
        setNotice('Revision '+updated.versions[0].version+' saved.');
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  function save(input:SavedInput){
    if(detail)return mutate('decisions/'+detail.decision.id+'/revisions',{version:detail.versions[0].version,offer:input.offer,reason:input.reason});
    return mutate('decisions',{runId:selectedRun,...input});
  }
  function record(input:MonthSubmission){
    return mutate('decisions/'+detail!.decision.id+'/actuals',{version:detail!.versions[0].version,...input});
  }
  function correct(input:CorrectionInput){
    return mutate('decisions/'+detail!.decision.id+'/corrections',{version:detail!.versions[0].version,...input});
  }
  function adoptLedger(reason:string){
    return mutate('decisions/'+detail!.decision.id+'/adopt-ledger',{reason});
  }
  async function more(){
    setBusy(true);
    try{
      const data=await request<PageData<RunSummary>>('runs'+query(projectId)+'&limit=50&after='+encodeURIComponent(next!));
      setRuns(old=>[...old,...data.items]);setNext(data.next);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  if(loading)return <Loading/>;
  const active=detail?.versions.find(item=>item.version===revision);
  const savedRows=active?.actuals ?? detail?.actuals.filter(row => row.month <= (active?.actualThrough ?? 0)) ?? [];
  const prior=detail?.versions.find(item=>item.version===revision-1);
  const editable=!detail || revision===detail.versions[0].version;
  const cur=detail?.decision.currency||currency;
  const effectiveProject=detail?.decision.projectId||projectId;
  const linkQuery=query(effectiveProject);
  const change=prior?.analysis && active?.analysis
    ? [prior.analysis.earliestMonth===null?null:prior.actualThrough+prior.analysis.earliestMonth,active.analysis.earliestMonth===null?null:active.actualThrough+active.analysis.earliestMonth] : null;
  const forecastStartMonth=active?.forecastStartMonth || detail?.decision.forecastStartMonth || detail?.decision.createdAt.slice(0,7) || '';
  const monthLabel=(month:number|null)=>month===null?'no qualifying month':calendarMonth(forecastStartMonth,month)+' · Month '+month;
  return <div className="decision-workspace">
    <header className="decision-heading">
      {demo&&<p className="decision-muted">Fictional company · Sora Instruments</p>}
      {demo&&<label className="field">Scenario currency<select value={demoCurrency} onChange={e=>setDemoCurrency(e.target.value as 'USD'|'INR')}>
        <option value="USD">USD · US dollar</option><option value="INR">INR · Indian rupee</option>
      </select><small>The fictional INR scenario uses ₹80 per $1.</small></label>}
      <h1>{detail?.decision.name||'Test a hire'}</h1>
      <p>{demo?'Change the offer and compare start dates. You can inspect both saved revisions and the first month of cash activity.':
        detail?'Review the offer, its assumptions and the cash figures used to choose a start date.':
        'Find the earliest month a new hire fits your cash plan.'}</p>
      {demo?<a className="text-link" href="/login">Sign in to plan for your company</a>:
        detail&&<a className="text-link" href={'/decisions'+linkQuery}>All hiring decisions</a>}
    </header>
    {error&&<div className="decision-error" role="alert">{error} <button className="text-link" onClick={()=>setAttempt(n=>n+1)}>Reload data</button></div>}
    {notice&&<p role="status">{notice}</p>}
    {detail&&active&&<>
      <section className="decision-baseline">
        <label className="field">Revision to display<select value={revision} disabled={busy} onChange={e=>{setRevision(+e.target.value);setNotice('');}}>
          {detail.versions.map(v=><option key={v.version} value={v.version}>Revision {v.version} · {v.actualThrough?'After month '+v.actualThrough:'Original cash position'}</option>)}
        </select></label>
        <div><p><strong>{active.reason}</strong></p>
          <p>Starting cash {money(active.params.cash,cur)} · {active.params.months} months remaining</p>
          {active.variance!==null && active.expectedClosing!==null&&<p>Month {active.actualThrough} closed {money(Math.abs(active.variance),cur)} {active.variance>=0?'above':'below'} the original forecast median of {money(active.expectedClosing,cur)} before adding this hire.</p>}
          {change&&<p>Revision {revision-1} yielded {monthLabel(change[0])}. Revision {revision} yields {monthLabel(change[1])}.</p>}
          {!demo&&<a href={'/reports/'+active.runId+linkQuery} className="text-link">Source forecast</a>}
        </div>
      </section>
      <details className="decision-disclosure"><summary>Offer and calculation record</summary>
        <p>The saved offer adds {money(active.offer.monthlyCost,cur)} each month for the remaining payments, with a {money(active.offer.reserve,cur)} reserve and a {active.offer.coverage}% target.</p>
        <p>The operating baseline starts with {money(active.params.revenue,cur)} monthly income, {active.params.margin}% gross margin and {money(active.params.cost,cur)} monthly spending before the hire. Each review uses its recorded opening balance and remaining forecast period.</p>
        <p>{active.params.trials.toLocaleString()} trials · Seed {active.params.seed} · {active.modelVersion || 'decision-1'}</p>
        <button className="text-link" onClick={()=>download('kepler-decision-v'+active.version+'.json', JSON.stringify({
          decision:detail.decision, revision:active, actuals:savedRows,
          forecastStartMonth, minimumPayrollPayments:active.offer.minPayrollMonths ?? 1,
          starts:active.analysis?.months.map(row=>({
            month:active.actualThrough+row.month, calendarMonth:calendarMonth(forecastStartMonth,active.actualThrough+row.month),
            payrollPayments:active.params.months-row.month+1, covered:row.covered,
          })) ?? []
        },null,2))}>Download this revision</button>
      </details>
      <DecisionEditor key={cur+'-'+active.version} baseline={active} params={active.params} currency={cur} startMonth={forecastStartMonth} name={detail.decision.name} editable={editable} demo={demo} busy={busy} onSave={save}/>
      {!demo && editable && active.analysis && <p><a className="text-link" href={'/calendar'+linkQuery+'&decision='+encodeURIComponent(detail.decision.id)}>Check this saved hire in the 13-week cash calendar</a> to see the projected balance on each payroll date.</p>}
      <Actuals key={active.version} detail={detail} revision={active} rows={savedRows} currency={cur} demo={demo} busy={busy} onRecord={record} onCorrect={correct} onAdopt={adoptLedger}/>
      {editable && <ForecastBacktest detail={detail} fictional={demo}/>}
    </>}
    {!detail&&!demo&&!decisionId&&(!error||source||runs.length>0||saved.length>0)&&<>
      {saved.length>0&&<details className="decision-disclosure" open><summary>Saved hiring decisions ({saved.length})</summary><ul className="decision-list">
        {saved.map(item=><li key={item.id}><a href={'/decisions/'+item.id+linkQuery}>{item.name}</a></li>)}</ul></details>}
      {runs.length||source ? <>
        <div className="decision-block"><label className="field">Source forecast<select value={selectedRun} onChange={e=>{setError('');setSelectedRun(e.target.value);}}>
          {source&&!runs.some(r=>r.id===source.id)&&<option value={source.id}>{source.name}</option>}
          {runs.map(r=><option key={r.id} value={r.id}>{r.name} · {r.horizon} months</option>)}</select></label>
          {next&&<button className="text-link" disabled={busy} onClick={more}>Load older forecasts</button>}</div>
        {source?<DecisionEditor key={source.id} params={source.params} currency={source.currency} startMonth={source.createdAt.slice(0,7)} demo={false} editable busy={busy} onSave={save}/>:<Loading/>}
      </>:<section className="decision-block"><h2>Start with a cash forecast</h2><p>Enter cash, monthly income and spending. Use the resulting forecast to test your first hire.</p><a href={'/forecast'+linkQuery} className="btn primary">Create forecast</a></section>}
    </>}
  </div>;
}
