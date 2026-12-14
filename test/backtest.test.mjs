import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../lib/engine.js';
import { forecastVintage, scoreVintages } from '../lib/backtest.js';

const band = (month, p50) => ({month, p10:p50-10, p50, p90:p50+10});
const timing = {
  forecastStartMonth:'2024-01', sourceIssuedAt:'2023-12-01T09:00:00Z',
  closeRecordedAt:{1:'2024-02-01T09:00:00Z',2:'2024-03-01T09:00:00Z',3:'2024-04-01T09:00:00Z'},
};

test('issued hiring forecast deducts each payment and never revives a failed path', () => {
  const params = { ...defaults, months:4, trials:1000, cash:100, revenue:0, cost:0, raise:500, raiseChance:100, raiseMonth:4 };
  const result = forecastVintage(params, {monthlyCost:60, selectedMonth:2});
  assert.deepEqual(result.map(row=>row.p50), [100,40,0,0]);
  assert.deepEqual(result.map(row=>row.p10), result.map(row=>row.p90));
});

test('backtest preserves pre-close forecasts when actuals are corrected and deduplicates a revised origin', () => {
  const revisions = [
    {version:1, actualThrough:0, forecastBands:[band(1,130),band(2,99)]},
    {version:2, actualThrough:0, forecastBands:[band(1,100),band(2,200)]},
    {version:3, actualThrough:1, forecastBands:[band(1,180)]},
    {version:4, actualThrough:2, forecastBands:[band(1,999)]},
    {version:5, actualThrough:2, forecastBands:[band(1,888)]}
  ];
  const rows = [{month:1, closing:90},{month:2, closing:220}];
  const stamps = ['2023-12-05','2023-12-15','2024-02-01','2024-03-01','2024-03-02'];
  revisions.forEach((v,i)=>{v.createdAt=stamps[i]+'T12:00:00Z';});
  const before = structuredClone(revisions);
  const score = scoreVintages(revisions.toReversed(), rows, [], timing);
  assert.deepEqual(score.groups.map(g=>[g.lead,g.hits,g.n,g.meanAbsoluteError]), [[1,1,1,10],[2,0,1,20]]);
  assert.deepEqual(score.comparisonGroups.map(g=>[g.timing,g.lead,g.n,g.meanAbsoluteError]),[['in-period',1,1,40]]);
  assert.deepEqual(score.rows.map(r=>r.version), [2,2,3]);
  const corrected = scoreVintages(revisions, [{...rows[0],closing:105}, rows[1]], [], timing);
  assert.deepEqual(corrected.rows.map(r=>r.p50), score.rows.map(r=>r.p50));
  assert.deepEqual(revisions,before);
});

test('recent cash baseline uses only each issued revision’s known closing balances', () => {
  const ledger = [{month:1,opening:100,closing:80}];
  const versions = [
    {version:1,createdAt:'2023-12-20T12:00:00Z',actualThrough:0,forecastBands:[band(2,75)]},
    {version:2,createdAt:'2024-02-01T12:00:00Z',actualThrough:1,forecastBands:[band(1,70)],actuals:ledger},
    {version:3,actualThrough:2,forecastBands:[]}
  ];
  const score = scoreVintages(versions,[{month:1,closing:95},{month:2,closing:65}],[],timing);
  const group=score.comparisonGroups.find(g=>g.lead===1);
  assert.equal(score.rows.find(r=>r.lead===1).baseline,60);
  assert.deepEqual([group.meanWidth,group.meanError,group.pairedCount,group.pairedModelError,group.pairedBaselineError],[20,-5,1,5,5]);
  assert.equal(score.groups.find(g=>g.lead===2).pairedCount,0);
});

test('bulk closes skip missing vintages and legacy source bands stay distinguishable', () => {
  const score = scoreVintages([
    {version:1,actualThrough:0}, {version:2,actualThrough:2,forecastBands:[band(1,100)]},
    {version:3,actualThrough:3,forecastBands:[]}
  ], [{month:1,closing:100},{month:2,closing:100},{month:3,closing:100}], [band(1,100),band(2,100),band(3,100)]);
  assert.deepEqual(score.rows.map(({month, lead, model}) => [month,lead,model]), [
    [1,1,'Source forecast before hire'], [2,2,'Source forecast before hire'],
    [3,3,'Source forecast before hire'], [3,1,'Saved hiring plan']
  ]);
  assert.deepEqual(scoreVintages([],[]),{rows:[],groups:[],comparisonGroups:[]});
});

test('a forecast issued after another decision closed the target cannot score that month',()=>{
 const band={month:2,p10:90,p50:100,p90:110};
 const revisions=[
   {version:1,actualThrough:0,knownMonthsAtIssue:[2],forecastBands:[band]},
   {version:2,actualThrough:2,forecastBands:[]},
 ];
 const rows=[{month:2,opening:95,closing:105}];
 assert.deepEqual(scoreVintages(revisions,rows).rows,[]);
 revisions.unshift({version:0,actualThrough:0,forecastBands:[band]});
 assert.deepEqual(scoreVintages(revisions,rows).rows.map(row=>row.version),[0]);
});

test('issuing after month-end cannot improve forward-looking accuracy, even before the actual is entered', () => {
  const stamps = [
    '2024-01-20T12:00:00Z', '2024-01-31T23:59:59.999Z',
    '2024-02-01T00:00:00Z', '2024-02-29T23:59:59.999Z',
    '2024-03-01T00:00:00Z', '2024-03-02T12:00:00Z',
  ];
  const revisions = stamps.map((createdAt,i)=>({version:i+1,createdAt,actualThrough:0,forecastBands:[band(1, i===5 ? 100 : 200)]}));
  revisions.push({version:7,createdAt:'2024-03-08T00:00:00Z',actualThrough:1,forecastBands:[]});
  const options = {forecastStartMonth:'2024-02', closeRecordedAt:{1:revisions.at(-1).createdAt}};
  const score=scoreVintages(revisions,[{month:1,closing:100}],[],options);
  assert.deepEqual(score.rows.map(r=>[r.version,r.timing,r.targetPeriod]),[
    [2,'prospective','2024-02'],[4,'in-period','2024-02'],[6,'historical','2024-02'],
  ]);
  assert.deepEqual(score.groups.map(g=>[g.n,g.hits,g.meanAbsoluteError]),[[1,0,100]]);
  assert.deepEqual(score.comparisonGroups.map(g=>[g.timing,g.n,g.hits]),[['in-period',1,0],['historical',1,1]]);
  const retroOnly=scoreVintages(revisions.slice(4),[{month:1,closing:100}],[],options);
  assert.equal(retroOnly.groups.length,0);
  assert.equal(retroOnly.comparisonGroups[0].timing,'historical');
});

test('shared ledger first-close time, early closes and unknown timing fail closed', () => {
  const vintages=[
    {version:1,actualThrough:0,createdAt:'2024-01-15T00:00:00Z',forecastBands:[band(1,100)]},
    {version:2,actualThrough:1,createdAt:'2024-03-10T00:00:00Z'},
  ];
  const actual=[{month:1,closing:100}];
  function score(recordedAt,forecastStartMonth='2024-02',createdAt=vintages[0].createdAt){
    return scoreVintages([{...vintages[0],createdAt},vintages[1]],actual,[],{forecastStartMonth,closeRecordedAt:{1:recordedAt}});
  }
  for(const [res,kind] of [
    [score('2024-02-25T00:00:00Z'),'early-close'],
    [score(undefined),'unverified'],[score('2024-02-31T00:00:00Z'),'unverified'],
    [score('2024-03-02T00:00:00Z','bad'),'unverified'],
    [score('2024-03-02T00:00:00Z','2024-02','2024-01-15'),'unverified'],
  ]){
    assert.equal(res.rows[0].timing,kind);
    assert.deepEqual([res.groups,res.comparisonGroups],[[],[]]);
  }
  assert.deepEqual(score('2024-01-15T00:00:00Z').rows,[]);
  assert.deepEqual(score('2024-01-10T00:00:00Z').rows,[]);
  assert.equal(score('2024-03-01T00:00:00Z','2024-02','2024-02-01T01:00:00+02:00').groups[0].n,1);
});

test('legacy source forecast requires a verified issue and period assignment before counting', () => {
  const first={version:1,actualThrough:0,createdAt:'2024-04-03T12:00:00Z'};
  const close={version:2,actualThrough:1,createdAt:'2024-04-10T12:00:00Z'};
  const options={forecastStartMonth:'2024-03', sourceIssuedAt:'2024-02-15T09:00:00Z',closeRecordedAt:{1:close.createdAt}};
  function score(v,opts){return scoreVintages([v,close],[{month:1,closing:100}],[band(1,100)],opts);}
  const reconstructed=score(first,options);
  assert.equal(reconstructed.groups.length,0);
  assert.equal(reconstructed.rows[0].timing,'historical');
  assert.equal(reconstructed.rows[0].issuedAt,options.sourceIssuedAt);
  assert.equal(score({...first,createdAt:'2024-02-22T00:00:00Z'},options).groups[0].model,'Source forecast before hire');
  assert.equal(score(first,{...options,sourceIssuedAt:undefined}).rows[0].timing,'unverified');
});
