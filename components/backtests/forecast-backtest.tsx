'use client';

import { useEffect, useState } from 'react';
import { scoreVintages, type ForecastBand } from '../../lib/backtest.js';
import { money, type Run } from '../../lib/domain';
import { demoScale } from '../../lib/hiring-demo.js';
import type { Detail } from '../decisions/types';
import { download, request } from '../kepler/common';

const soraOpeningBand = {month: 1, p10: 1467253.1455604625, p50: 1469987.4577991862, p90: 1472742.7487701827};
const timingLabels = {
  prospective: 'Forward-looking',
  'in-period': 'In-period',
  historical: 'Historical reconstruction',
  unverified: 'Unverified timing',
  'early-close': 'Close entered before month-end',
} as const;
type Groups = ReturnType<typeof scoreVintages>['groups'];

function utcTimestamp(value:string|null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable';
  return new Date(value).toISOString().replace('T',' ').replace('Z','');
}

function MetricsTable({caption,groups,format}:{caption:string;groups:Groups;format:(v:number)=>string}) {
  return <div className="decision-scroll"><table><caption>{caption}</caption>
    <thead><tr><th scope="col">Forecast</th><th scope="col">Model lead (months)</th><th scope="col">Closes inside range</th>
      <th scope="col">Mean absolute error</th><th scope="col">Mean overestimate</th><th scope="col">Average range width</th></tr></thead>
    <tbody>{groups.map(g=><tr key={g.model+g.lead}><th scope="row">{g.model}</th><td>{g.lead}</td>
      <td>{g.hits} of {g.n} ({(g.hitRate*100).toFixed(0)}%)</td><td>{format(g.meanAbsoluteError)}</td>
      <td>{format(-g.meanError)}</td><td>{format(g.meanWidth)}</td></tr>)}</tbody>
  </table></div>;
}

function TrendTable({caption,groups,format}:{caption:string;groups:Groups;format:(v:number)=>string}) {
  const paired = groups.filter(g=>g.pairedCount>0);
  if (!paired.length) return null;
  return <div className="decision-scroll"><table><caption>{caption}</caption>
    <thead><tr><th scope="col">Forecast</th><th scope="col">Model lead (months)</th><th scope="col">Paired closes</th><th scope="col">KEPLER mean absolute error</th><th scope="col">Baseline mean absolute error</th></tr></thead>
    <tbody>{paired.map(g=><tr key={g.model+g.lead}><th scope="row">{g.model}</th><td>{g.lead}</td><td>{g.pairedCount}</td>
      <td>{format(g.pairedModelError!)}</td><td>{format(g.pairedBaselineError!)}</td></tr>)}</tbody>
  </table></div>;
}

export default function ForecastBacktest({detail, fictional = false}: {detail: Detail; fictional?: boolean}) {
  const runId = detail.decision.runId;
  const needsSource = detail.actuals.length > 0 && detail.versions.some(v => v.version === 1 && !v.forecastBands);
  const [source, setSource] = useState<{id:string; bands:ForecastBand[]; issuedAt?:string; failed?:boolean}>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!needsSource || fictional) return;
    let active = true;
    request<{run:Run}>('runs/' + encodeURIComponent(runId))
      .then(({run}) => { if (active) setSource({id:runId,bands:run.result.bands,issuedAt:run.createdAt}); })
      .catch(() => { if (active) setSource({id:runId,bands:[],failed:true}); });
    return () => { active = false; };
  }, [attempt, fictional, needsSource, runId]);

  const current = source?.id === runId ? source : undefined;
  const loadingSource = needsSource && !fictional && !current;
  const first = detail.versions.find(v=>v.version===1);
  const scale = detail.decision.currency === 'INR' ? demoScale.INR : 1;
  const demoBand = {...soraOpeningBand,p10:soraOpeningBand.p10*scale,p50:soraOpeningBand.p50*scale,p90:soraOpeningBand.p90*scale};
  const demoClose = fictional ? detail.versions.find(v=>v.version===2)?.createdAt : undefined;
  const {rows,groups,comparisonGroups} = scoreVintages(detail.versions,detail.actuals,fictional?[demoBand]:current?.bands,{
    forecastStartMonth:detail.decision.forecastStartMonth,
    sourceIssuedAt:fictional?first?.createdAt:current?.issuedAt,
    closeRecordedAt:demoClose?{1:demoClose}:detail.closeRecordedAt,
  });
  const inPeriod = comparisonGroups.filter(g=>g.timing==='in-period');
  const historical = comparisonGroups.filter(g=>g.timing==='historical');
  const excludedCounts = {
    unverified:rows.filter(r=>r.timing==='unverified').length,
    earlyClose:rows.filter(r=>r.timing==='early-close').length,
  };
  const format = (value:number) => money(value, detail.decision.currency);
  function exportMetrics() {
    const summary = {format:'kepler-pilot-v2',currency:detail.decision.currency,timeZone:'UTC',groups,comparisonGroups,excludedCounts};
    download('kepler-pilot-summary.json',JSON.stringify(summary,null,2));
  }

  return <section className="decision-block" aria-label="Forecast accuracy">
    <h2>Forecast accuracy</h2>
    {fictional && <p><strong>Fictional example.</strong> Sora’s cash balances illustrate how a forecast compares with a recorded close.</p>}
    <h3>Forward-looking accuracy</h3>
    <p>Only forecasts issued before the target month began count toward predictive accuracy. Month boundaries use UTC. Closing cash must first be recorded after the month has ended.</p>
    {loadingSource && <p role="status">Loading the original forecast…</p>}
    {current?.failed && <p role="alert">The original forecast could not be loaded. <button type="button" className="text-link" onClick={()=>{setSource(undefined);setAttempt(n=>n+1);}}>Retry</button></p>}
    {groups.length>0 ? <MetricsTable caption="Forward-looking accuracy by model lead" groups={groups} format={format}/> :
      !loadingSource && !current?.failed && <p>{detail.actuals.length===0?'Record the first monthly close to evaluate a forecast.':'No forward-looking observations are available for this decision.'}</p>}
    {Boolean(groups.length || comparisonGroups.length) && <p>Model lead counts months from the revision’s last recorded close to the target month. The range covers the middle 80% of simulated balances. Mean absolute error measures the size of the median forecast’s miss. Positive mean overestimate means the forecast was too high.</p>}
    {groups.length>0 && <>
      <h3>Recent cash trend comparison</h3>
      <p>The baseline extends the average cash change across up to three closes known at issue. Both errors use the same forward-looking observations.</p>
      {groups.some(g=>g.pairedCount>0) ? <TrendTable caption="Forward-looking forecasts with a trend baseline" groups={groups} format={format}/>
        : <p>No forward-looking observation has a prior cash trend for comparison yet.</p>}
    </>}
    {inPeriod.length>0 && <><h3>In-period forecasts</h3>
      <p>These forecasts were issued during the target month, when part of its cash activity could already be known.</p>
      <MetricsTable caption="In-period forecasts" groups={inPeriod} format={format}/>
      <TrendTable caption="In-period forecasts with a trend baseline" groups={inPeriod} format={format}/></>}
    {historical.length>0 && <><h3>Historical reconstructions</h3>
      <p>These forecasts were saved after the target month ended and before its close was entered. They are reported separately from predictive accuracy.</p>
      <MetricsTable caption="Historical reconstructions" groups={historical} format={format}/>
      <TrendTable caption="Historical reconstructions with a trend baseline" groups={historical} format={format}/></>}
    {excludedCounts.unverified>0 && <><h3>Unverified timing</h3>
      <p>Missing timing information excludes {excludedCounts.unverified} {excludedCounts.unverified===1?'observation':'observations'} from accuracy metrics.</p></>}
    {excludedCounts.earlyClose>0 && <><h3>Closes entered before month-end</h3>
      <p>Early close entries exclude {excludedCounts.earlyClose} {excludedCounts.earlyClose===1?'observation':'observations'} from accuracy metrics.</p></>}
    {rows.length>0 && <>
      {!fictional && !loadingSource && !current?.failed && <button className="btn" type="button" onClick={exportMetrics}>Download pilot metrics</button>}
      <details className="decision-disclosure"><summary>Inspect the forecast and close behind each score</summary>
        <p>Compare the issue time with the target calendar month. A close can contribute at different model leads. A correction updates observed cash and preserves the original timing.</p>
        <div className="decision-scroll"><table><thead><tr><th scope="col">Target month</th><th scope="col">Timing</th><th scope="col">Issued (UTC)</th><th scope="col">Close first recorded (UTC)</th><th scope="col">Model lead (months)</th><th scope="col">Revision</th><th scope="col">Expected range</th><th scope="col">Median</th><th scope="col">Recent cash trend</th><th scope="col">Observed</th><th scope="col">Result</th></tr></thead>
          <tbody>{rows.map(r=><tr key={[r.month,r.lead,r.version,r.timing].join('-')}><th scope="row">{r.targetPeriod??'Period unavailable'}</th>
            <td>{timingLabels[r.timing]}</td><td>{utcTimestamp(r.issuedAt)}{r.model==='Source forecast before hire' && first?.createdAt &&
              <small>Period assigned {utcTimestamp(first.createdAt)} UTC</small>}</td><td>{utcTimestamp(r.recordedAt)}</td>
            <td>{r.lead}</td><td>{r.version}</td><td>{format(r.p10)} – {format(r.p90)}</td><td>{format(r.p50)}</td>
            <td>{r.baseline===null?'No prior close':format(r.baseline)}</td><td>{format(r.actual)}</td>
            <td>{r.timing==='unverified'||r.timing==='early-close'?'Excluded':r.inside?'Inside range':r.actual<r.p10?'Below range':'Above range'}</td></tr>)}</tbody>
        </table></div>
      </details>
    </>}
  </section>;
}
