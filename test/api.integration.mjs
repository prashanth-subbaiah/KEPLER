import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAccount, readCode, testEmail, postAccount, loginCookie} from './support/account.mjs';
import {defaults} from '../lib/engine.js';
import {analyzeHiring} from '../lib/decision.js';
const base=process.env.KEPLER_TEST_URL||'http://127.0.0.1:8791';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Integration tests only run against a local built Worker.');
const owner='qa-'+randomUUID();
const accounts=new Map();
async function identity(who=owner) {
  if(!accounts.has(who))accounts.set(who,createAccount(base));
  return {cookie:(await accounts.get(who)).cookie};
}
async function call(path,method='GET',payload,who=owner,extra={}){return fetch(base+'/api/v3/'+path,{method,headers:{...await identity(who),'Content-Type':'application/json',...extra},body:payload?JSON.stringify(payload):undefined});}
async function ok(response,status=200){assert.equal(response.status,status,await response.clone().text());return response.json();}

test('verification requires a fresh code, and resetting the password revokes old sessions',async()=>{
  const email=testEmail(), password=randomUUID(), replacement=randomUUID();
  const registered=await postAccount(base,'register',{email});
  assert.equal(registered.status,303);
  const code=await readCode(base,email);
  assert.equal((await postAccount(base,'login',{email,password})).headers.getSetCookie().some(v=>v.startsWith('kepler_session=')),false);
  await postAccount(base,'verify',{email,code,password});
  const cookie=await loginCookie(base,email,password);
  const replay=await postAccount(base,'verify',{email,code,password:replacement});
  assert.ok(!replay.headers.getSetCookie().some(v=>v.startsWith('kepler_session=')));
  await postAccount(base,'recover',{email});
  await postAccount(base,'reset',{email,code:await readCode(base,email),password:replacement});
  assert.equal((await fetch(base+'/api/v3/workspace',{headers:{cookie}})).status,401);
  assert.ok(!(await postAccount(base,'login',{email,password})).headers.getSetCookie().some(v=>v.startsWith('kepler_session=')));
  const newCookie=await loginCookie(base,email,replacement);
  assert.equal((await fetch(base+'/api/v3/workspace',{headers:{cookie:newCookie}})).status,200);
});

test('cash calendars retain original FX data, isolate projects and reject stale edits',async()=>{
 const {project}=await ok(await call('projects','POST',{name:'Calendar company',currency:'USD'}),201);
 const path='calendar/'+project.id;
 assert.equal((await ok(await call(path))).version,0);
 const plan={start:'2028-02-01',currency:'USD',opening:900,reserve:50,hire:{monthly:1000,first:'2028-02-15',alternative:'2028-02-28'},events:[
   {id:randomUUID(),label:'Foreign collection',date:'2028-02-28',kind:'collection',amount:160000,currency:'INR',rate:.0125,rateDate:'2028-02-01'}]};
 const saved=await ok(await call(path,'POST',{version:0,plan}));
 assert.deepEqual(saved,{version:1,plan,source:null,reconciled:false});
 assert.deepEqual(await ok(await call(path,'POST',{version:0,plan})),saved);
 assert.equal((await call(path,'GET',undefined,'different-owner')).status,404);
 assert.equal((await call(path,'POST',{version:1,plan:{...plan,currency:'INR',events:[]}})).status,409);
 assert.equal((await call(path,'POST',{version:1,plan:{...plan,events:[{...plan.events[0],currency:'USD'}]}})).status,400);
 assert.equal((await call(path,'POST',{version:1,plan:{...plan,start:'2028-02-30'}})).status,400);
 const edits=await Promise.all([400,500].map(opening=>call(path,'POST',{version:1,plan:{...plan,opening}})));
 assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
 assert.equal((await ok(await call(path))).version,2);
 const exported=await ok(await call('export'));
 assert.deepEqual(exported.cashCalendars.find(row=>row.projectId===project.id).plan.events,plan.events);
});

test('payday reconciliation uses the owned current decision and can be invalidated by a revision',async()=>{
 const {project}=await ok(await call('projects','POST',{name:'Payday approval',currency:'USD'}),201);
 const {project:other}=await ok(await call('projects','POST',{name:'Separate company',currency:'USD'}),201);
 const params={...defaults,cash:9000,revenue:0,cost:0,growth:0,costGrowth:0,churn:0,margin:100,months:12,trials:1000};
 const {run}=await ok(await call('runs','POST',{projectId:project.id,name:'Operating budget',params,requestId:randomUUID()}),201);
 const offer={monthlyCost:50,reserve:100,coverage:90,selectedMonth:1};
 const {decision}=await ok(await call('decisions','POST',{runId:run.id,name:'Offer',reason:'Pilot',forecastStartMonth:'2027-04',offer,requestId:randomUUID()}),201);
 const plan={start:'2027-04-01',currency:'USD',opening:9000,reserve:100,hire:{monthly:50,first:'2027-04-15',alternative:'2027-04-20'},
   events:[],source:{decisionId:decision.id,version:1}};
 const path='calendar/'+project.id;
 const draft=await ok(await call(path,'POST',{version:0,plan:{...plan,reconciled:true},reconciled:true}));
 assert.equal(draft.reconciled,false);
 assert.equal((await call('calendar/'+other.id,'POST',{version:0,plan})).status,404);
 assert.equal((await call(path,'POST',{version:1,plan:{...plan,source:{decisionId:decision.id,version:99}}})).status,404);
 const reviewed={...plan,reviewed:{collection:true,payroll:true,expense:true}};
 assert.equal((await ok(await call(path,'POST',{version:1,plan:reviewed}))).reconciled,true);
 assert.equal((await ok(await call(path))).reconciled,true);
 await ok(await call('decisions/'+decision.id+'/revisions','POST',{version:1,requestId:randomUUID(),reason:'Changed offer',offer:{...offer,monthlyCost:75}}),201);
 const stale=await ok(await call(path));
 assert.equal(stale.plan.source.version,1);
 assert.equal(stale.source.version,2);
 assert.equal(stale.reconciled,false);
});

test('decisions preserve the model and reconcile cash atomically across reviews',async()=>{
 const {defaultProjectId:projectId}=await ok(await call('workspace'));
 const params={...defaults,cash:400000,trials:1000,months:12,raise:70000,raiseMonth:1};
 const {run}=await ok(await call('runs','POST',{projectId,name:'Decision baseline',params,requestId:randomUUID()}),201);
 const offer={monthlyCost:6000,reserve:20000,coverage:90,selectedMonth:4};
 const create={runId:run.id,name:'Engineer offer',offer,reason:'Funding is still pending.',requestId:randomUUID()};
 const first=await ok(await call('decisions','POST',create),201),id=first.decision.id;
 const peer=await ok(await call('decisions','POST',{...create,name:'Second hire',requestId:randomUUID()}),201);
 assert.deepEqual(first.versions[0].analysis,analyzeHiring(params,offer));
 assert.equal((await ok(await call('decisions','POST',create),201)).decision.id,id);
 assert.equal((await call('decisions','POST',{...create,name:'Changed'})).status,409);
 assert.equal((await call('decisions/'+id,'GET',undefined,'another-owner')).status,404);
 assert.equal((await call('decisions?project='+projectId,'GET',undefined,'another-owner')).status,404);
 const revise={version:1,requestId:randomUUID(),reason:'Agreed lower salary',offer:{...offer,monthlyCost:5000}};
 const v2=await ok(await call('decisions/'+id+'/revisions','POST',revise),201);
 assert.deepEqual(v2.versions[1],first.versions[0]);
 assert.equal((await call('decisions/'+id+'/revisions','POST',{...revise,requestId:randomUUID()})).status,409);
 const csv='month,opening,received,paid,closing\n1,400000,5000,7500,397500\n2,397500,5500,9000,394000';
 const actual={version:2,requestId:randomUUID(),csv};
 assert.equal((await call('decisions/'+id+'/actuals','POST',{...actual,csv:csv.replace('394000','394001')})).status,400);
 assert.equal((await ok(await call('decisions/'+id))).actuals.length,0);
 assert.equal((await call('decisions/'+id+'/actuals','POST',actual,'another-owner')).status,404);
 const reviewed=await ok(await call('decisions/'+id+'/actuals','POST',actual),201);
 assert.equal(reviewed.actuals.length,2);assert.equal(reviewed.versions.length,3);
 const v3=reviewed.versions[0];assert.equal(v3.params.cash,394000);assert.equal(v3.params.months,10);
 assert.equal(v3.params.revenue,params.revenue*(1+(params.growth-params.churn)/100)**2);
 assert.equal(v3.params.cost,params.cost*(1+params.costGrowth/100)**2);
 const shared=await ok(await call('decisions/'+peer.decision.id));
 assert.deepEqual(shared.actuals,reviewed.actuals);assert.equal(shared.versions[0].ledgerVersion,v3.ledgerVersion);
 assert.equal(shared.versions.at(-1).actuals.length,0);
 assert.equal(v3.params.raise,0);assert.equal(v3.offer.selectedMonth,2);assert.equal(v3.expectedClosing,run.result.bands[2].p50);
 assert.deepEqual(reviewed.versions.slice(1),v2.versions);
 assert.equal((await ok(await call('decisions/'+id+'/actuals','POST',actual),201)).versions.length,3);
 const remaining=Array.from({length:10},(_,i)=>({month:i+3,opening:394000,received:0,paid:0,closing:394000}));
 const final=await ok(await call('decisions/'+id+'/actuals','POST',{requestId:randomUUID(),version:3,rows:remaining}),201);
 assert.equal(final.versions[0].analysis,null);assert.equal(final.actuals.length,12);
 assert.equal((await call('decisions/'+id+'/revisions','POST',{...revise,version:4,requestId:randomUUID()})).status,409);
 const reopened=await ok(await call('decisions/'+id));assert.deepEqual(final,reopened);
 const listed=await ok(await call('decisions?project='+projectId));assert.ok(listed.items.some(d=>d.id===id));
 const exported=await ok(await call('export'));assert.equal(exported.decisionVersions.filter(v=>v.decisionId===id).length,4);
 assert.equal(exported.monthlyActuals.filter(row=>row.decisionId===id).length,12);
 const foreignExport=await ok(await call('export','GET',undefined,'another-owner'));
 assert.ok(!foreignExport.decisions.some(row=>row.id===id));
 assert.ok(!foreignExport.monthlyActuals.some(row=>row.decisionId===id));
 assert.ok(!foreignExport.decisionVersions.some(row=>row.decisionId===id));

 // Two tabs closing the same month must produce exactly one new revision and one bank entry.
 const second=await ok(await call('decisions','POST',{...create,forecastStartMonth:'2070-01',requestId:randomUUID()}),201);
 const closePath='decisions/'+second.decision.id+'/actuals';
 const close={version:1,rows:[{month:1,opening:400000,received:3000,paid:5200,closing:397800}]};
 const simultaneous=await Promise.all([1,2].map(()=>call(closePath,'POST',{...close,requestId:randomUUID()})));
 assert.deepEqual(simultaneous.map(r=>r.status).sort(),[201,409]);
 const saved=await ok(await call('decisions/'+second.decision.id));
 assert.deepEqual(saved.actuals,close.rows);
 assert.equal(saved.versions.length,2);
});

test('cash amendments carry forward, preserve vintage ledgers and guard concurrent changes',async()=>{
 const {project:{id:projectId}}=await ok(await call('projects','POST',{name:'Corrections project',currency:'USD'}),201);
 const params={...defaults,cash:10000,months:12,trials:1000};
 const {run}=await ok(await call('runs','POST',{projectId,name:'Bookkeeping baseline',params,requestId:randomUUID()}),201);
 const offer={monthlyCost:100,reserve:500,coverage:90,selectedMonth:2};
 const decision=await ok(await call('decisions','POST',{runId:run.id,name:'Finance hire',offer,reason:'Opening scenario.',requestId:randomUUID()}),201);
 const prefix='decisions/'+decision.decision.id;
 assert.equal(decision.versions[0].forecastBands.length,12);
 const initial=[
   {month:1,opening:10000,received:500,paid:100,closing:10400},
   {month:2,opening:10400,received:300,paid:600,closing:10100},
 ];
 const peer=await ok(await call('decisions','POST',{runId:run.id,name:'Second role',offer,reason:'Separate offer',requestId:randomUUID()}),201);
 const prior=await ok(await call(prefix+'/actuals','POST',{version:1,requestId:randomUUID(),rows:initial,operatingBaseline:{revenue:76543,cost:87654},reason:'Reviewed payroll and collections.'}),201);
 assert.equal(prior.versions[0].params.revenue,76543);
 const peerBefore=await ok(await call('decisions/'+peer.decision.id));
 assert.deepEqual(Object.keys(prior.closeRecordedAt),['1','2']);
 for (const timestamp of Object.values(prior.closeRecordedAt)) assert.ok(Number.isFinite(Date.parse(timestamp)));
 // Both closes were recorded together. A second decision inherits the original
 // recording dates even though its ledger review is created later.
 assert.equal(prior.closeRecordedAt[1],prior.closeRecordedAt[2]);
 assert.deepEqual(peerBefore.closeRecordedAt,prior.closeRecordedAt);
 const change={version:2,requestId:randomUUID(),month:1,received:550.25,paid:200.44,reason:'Bank statement correction.'};
 const endpoint=prefix+'/corrections';
 const submit=(payload,who)=>call(endpoint,'POST',payload,who);
 assert.equal((await submit(change,'foreign-user')).status,404);
 for(const invalid of [{month:3},{received:500,paid:100},{reason:''},{paid:100000},{paid:100.555}])
   assert.equal((await submit({...change,...invalid,requestId:randomUUID()})).status,400);
 const next=await ok(await submit(change),201);
 assert.deepEqual(next.actuals,[
   {month:1,opening:10000,received:550.25,paid:200.44,closing:10349.81},
   {month:2,opening:10349.81,received:300,paid:600,closing:10049.81},
 ]);
 const peerAfter=await ok(await call('decisions/'+peer.decision.id));
 const firstRecordedAt=prior.versions[0].createdAt;
 assert.deepEqual(prior.closeRecordedAt,{1:firstRecordedAt,2:firstRecordedAt});
 assert.deepEqual(next.closeRecordedAt,prior.closeRecordedAt);
 assert.deepEqual(peerBefore.closeRecordedAt,prior.closeRecordedAt);
 assert.deepEqual(peerAfter.closeRecordedAt,prior.closeRecordedAt);
 assert.deepEqual(peerAfter.actuals,next.actuals);
 assert.deepEqual(peerAfter.versions.slice(1),peerBefore.versions);
 assert.equal(peerAfter.versions[0].ledgerVersion,next.versions[0].ledgerVersion);
 assert.deepEqual(next.versions.slice(1),prior.versions);
 assert.deepEqual(next.closeRecordedAt,prior.closeRecordedAt);
 assert.deepEqual(next.versions[0].actuals,next.actuals);
 assert.deepEqual(next.versions[0].correction,{month:1,before:initial[0],after:next.actuals[0]});
 assert.deepEqual(next.versions[0].analysis,analyzeHiring({...prior.versions[0].params,cash:10049.81},prior.versions[0].offer));
 assert.deepEqual(await ok(await submit(change),201),next);
 assert.equal((await submit({...change,paid:123})).status,409);
 assert.equal((await submit({...change,requestId:randomUUID()})).status,409);
 const subsequent=Array.from({length:10},(_,i)=>({month:i+3,opening:10049.81,received:0,paid:0,closing:10049.81}));
 const final=await ok(await call(prefix+'/actuals','POST',{version:3,requestId:randomUUID(),rows:subsequent}),201);
 assert.deepEqual(final.versions.slice(1),next.versions);
 const competing=await Promise.all([100,200].map(paid=>submit({...change,month:12,version:4,requestId:randomUUID(),received:0,paid})));
 assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);
 const correctedFinal=await ok(await call(prefix));
 assert.equal(correctedFinal.versions[0].analysis,null);
 assert.deepEqual(correctedFinal.versions.slice(1),final.versions);
 assert.equal(correctedFinal.versions[0].params.cash,correctedFinal.actuals.at(-1).closing);
 const exported=await ok(await call('export'));
 assert.deepEqual(exported.monthlyActuals.filter(row=>row.decisionId===decision.decision.id).map(({decisionId,...row})=>row),correctedFinal.actuals);
});

test('authentication, real page routes and request validation',async()=>{
 assert.equal((await fetch(base+'/api/v3/workspace')).status,401);
 const redirect=await fetch(base+'/overview',{redirect:'manual'});assert.ok([303,307,308].includes(redirect.status));assert.ok(redirect.headers.get('location').includes('/login'));
 for(const path of ['/login','/help','/privacy','/licenses'])assert.equal((await fetch(base+path)).status,200,path);
 assert.equal((await fetch(base+'/does-not-exist')).status,404);
 for(const path of ['/overview','/forecast','/projects','/plans','/history','/compare','/stress','/activity','/settings','/onboarding'])assert.equal((await fetch(base+path,{headers:await identity()})).status,200,path);
 assert.equal((await call('projects','POST',{name:'x',currency:'USD'},owner,{Origin:'https://untrusted.invalid'})).status,403);
 assert.equal((await call('projects','POST',{name:'x',currency:'BAD'})).status,400);
 assert.equal((await call('plans','POST',{notes:'x'.repeat(17000)})).status,413);
 const bad=await fetch(base+'/api/v3/plans',{method:'POST',headers:{...await identity(),'Content-Type':'application/json'},body:'{broken'});assert.equal(bad.status,400);
 assert.equal((await call('unknown')).status,404);
 assert.equal((await fetch(base+'/api/workspace',{headers:await identity()})).status,410);
});

test('simultaneous first saves and currency changes cannot commit incompatible records',async()=>{
  for (const resource of ['plans','runs']) {
    const {project}=await ok(await call('projects','POST',{name:'Currency race '+resource,currency:'USD'}),201);
    const payload={name:'Currency race',projectId:project.id,params:{...defaults,trials:1000},currency:'USD',requestId:randomUUID()};
    const [save,change]=await Promise.all([call(resource,'POST',payload),call('projects/'+project.id,'PATCH',{name:'Currency race',currency:'INR'})]);
    for (const response of [save, change]) {
      if (response.status >= 500) assert.fail(`${resource} currency race returned ${response.status}: ${await response.text()}`);
    }
    assert.deepEqual([save.status,change.status].sort(),save.status===201?[201,409]:[200,409]);
    const state=await ok(await call('workspace?project='+project.id));
    assert.equal(state.project.currency,save.status===201?'USD':'INR');
  }
});

test('projects, versioned plans, pagination, forecasts and cross-account isolation',async()=>{
 const workspace=await ok(await call('workspace'));const projectId=workspace.defaultProjectId;
 const project=await ok(await call('projects','POST',{name:'Integration company',currency:'USD',description:'Local test data'}),201);const id=project.project.id;
 const params={...defaults,trials:1000};
 const inr = await ok(await call('projects','POST',{name:'India operations',currency:'INR'}),201);
 const rupeeInputs = {name:'INR baseline',projectId:inr.project.id,params:{...params,cash:12500000},currency:'INR'};
 assert.equal((await call('plans','POST',{...rupeeInputs,currency:'USD'})).status,409);
 assert.equal((await call('runs','POST',{...rupeeInputs,currency:'USD',requestId:randomUUID()})).status,409);
 const rupeePlan = await ok(await call('plans','POST',rupeeInputs),201);
 const rupeeRun = await ok(await call('runs','POST',{...rupeeInputs,requestId:randomUUID()}),201);
 assert.equal(rupeePlan.plan.currency,'INR');
 assert.equal(rupeeRun.run.currency,'INR');
 assert.equal(rupeeRun.run.params.cash,12500000);
 const saved=await ok(await call('plans','POST',{name:'Operating plan',projectId:id,params,notes:'Initial assumptions'}),201);let plan=saved.plan;
 assert.equal(plan.version,1);assert.equal(plan.params.cash,defaults.cash);
 assert.equal((await call('plans/'+plan.id,'GET',undefined,'other-owner')).status,404);
 assert.equal((await call('projects/'+id,'PATCH',{name:'Wrong owner',currency:'USD'},'other-owner')).status,404);
 const updated=await ok(await call('plans/'+plan.id,'PATCH',{name:'Revised plan',projectId:id,params:{...params,cost:200000},notes:'Changed costs',version:1}));plan=updated.plan;assert.equal(plan.version,2);
 assert.equal((await call('plans/'+plan.id,'PATCH',{name:'Stale',projectId:id,params,version:1})).status,409);
 const copy=await ok(await call('plans/'+plan.id+'/duplicate','POST',{}),201);assert.notEqual(copy.plan.id,plan.id);assert.equal(copy.plan.params.cost,200000);
 await ok(await call('plans','POST',{name:'Third plan',projectId:id,params}),201);
 const first=await ok(await call('plans?project='+id+'&limit=2'));assert.equal(first.items.length,2);assert.ok(first.next);const second=await ok(await call('plans?project='+id+'&limit=2&after='+encodeURIComponent(first.next)));assert.equal(second.items.length,1);assert.equal(new Set([...first.items,...second.items].map(p=>p.id)).size,3);
 const search=await ok(await call('plans?project='+id+'&q='+encodeURIComponent('Revised plan')));assert.equal(search.items.length,2);
 assert.equal((await call('plans?after=invalid')).status,400);
 await ok(await call('plans/'+plan.id+'/archive','POST',{}));let hidden=await ok(await call('plans?project='+id+'&archived=1'));assert.ok(hidden.items.some(p=>p.id===plan.id));await ok(await call('plans/'+plan.id+'/restore','POST',{}));
 assert.equal((await call('projects/'+id,'PATCH',{name:'Integration company',currency:'INR'})).status,409);
 const key=randomUUID(),payload={name:'Base run',params,projectId:id,requestId:key};const firstRun=await ok(await call('runs','POST',payload),201);const repeat=await ok(await call('runs','POST',payload),201);assert.equal(firstRun.run.id,repeat.run.id);
 assert.equal((await call('runs','POST',{...payload,name:'Changed request'})).status,409);
 const report=await ok(await call('runs/'+firstRun.run.id));assert.deepEqual(report.run.result,firstRun.run.result);
 assert.equal((await call('runs/'+firstRun.run.id,'GET',undefined,'other-owner')).status,404);
 assert.equal((await call('runs/'+firstRun.run.id+'/archive','POST',{},'other-owner')).status,404);
 assert.equal((await call('runs','POST',{...payload,requestId:randomUUID(),params:{...params,trials:500000}})).status,400);
 const stressKey=randomUUID();const stress=await ok(await call('stress','POST',{runId:firstRun.run.id,requestId:stressKey}),201);assert.equal(stress.items.length,3);const stressAgain=await ok(await call('stress','POST',{runId:firstRun.run.id,requestId:stressKey}),201);assert.deepEqual(stress.items.map(r=>r.id),stressAgain.items.map(r=>r.id));
 const comparison=await ok(await call('compare?ids='+[firstRun.run.id,stress.items[1].id].join(',')));assert.equal(comparison.items.length,2);
 const otherHorizon=await ok(await call('runs','POST',{name:'Shorter',projectId:id,params:{...params,months:12},requestId:randomUUID()}),201);assert.equal((await call('compare?ids='+firstRun.run.id+','+otherHorizon.run.id)).status,400);
 await ok(await call('profile','PATCH',{displayName:'Test founder',currency:'INR',horizon:36}));const settings=await ok(await call('workspace?project='+id));assert.equal(settings.profile.horizon,36);assert.equal(settings.profile.displayName,'Test founder');
 const audit=await ok(await call('activity'));assert.ok(audit.items.some(e=>e.action==='account.updated'));const exported=await ok(await call('export'));assert.ok(exported.projects.some(p=>p.id===id));assert.ok(exported.forecasts.some(r=>r.id===firstRun.run.id));
 await ok(await call('projects/'+id+'/archive','POST',{}));assert.equal((await call('runs','POST',{...payload,requestId:randomUUID()})).status,409);await ok(await call('projects/'+id+'/restore','POST',{}));assert.equal((await call('projects/'+projectId+'/archive','POST',{})).status,400);
});

test('a three-month funding delay crosses the forecast horizon on the correct month', async t => {
  const user = 'funding-boundary-' + randomUUID();
  const {project} = await ok(await call('projects','POST',{name:'Funding timing',currency:'USD'},user),201);
  const common = {...defaults, cash:100, revenue:0, cost:0, threshold:0, months:36, trials:1000,
    raise:1000, raiseChance:100};

  function assertCashBands(run, fundingMonth) {
    const expected = Array.from({length:37}, (_, month) => {
      const cash = month < fundingMonth ? 100 : 1100;
      return [month,cash,cash,cash,cash,cash];
    });
    assert.deepEqual(run.result.bands.map(b => [b.month,b.p10,b.p25,b.p50,b.p75,b.p90]),expected);
  }

  for (const raiseMonth of [33,34,35,36]) {
    await t.test(`round in month ${raiseMonth} moves to month ${raiseMonth+3}`,async () => {
      const {run} = await ok(await call('runs','POST',{
        projectId:project.id, name:'Round in month '+raiseMonth,
        params:{...common,raiseMonth}, requestId:randomUUID(),
      },user),201);
      const stress = await ok(await call('stress','POST',{runId:run.id,requestId:randomUUID()},user),201);
      const baseCase = stress.items.find(item => item.name==='Base case');
      const delayed = stress.items.find(item => item.name.startsWith('Funding delayed'));
      assert.equal(stress.baseRunId,run.id);
      assert.ok(baseCase && delayed);
      assert.equal(new Set([run.id,...stress.items.map(item => item.id)]).size,5);
      assert.equal(delayed.params.raiseMonth,raiseMonth+3);
      assert.equal(delayed.params.raise,common.raise);
      assert.equal(delayed.params.raiseChance,common.raiseChance);
      assertCashBands(run,raiseMonth);
      assertCashBands(baseCase,raiseMonth);
      assertCashBands(delayed,raiseMonth+3);
      const {run:saved} = await ok(await call('runs/'+delayed.id,'GET',undefined,user));
      assert.equal(saved.id,delayed.id);
      assert.deepEqual(saved.params,delayed.params);
      assert.deepEqual(saved.result.bands,delayed.result.bands);
      const {run:original} = await ok(await call('runs/'+run.id,'GET',undefined,user));
      assert.equal(original.params.raiseMonth,raiseMonth);
      assertCashBands(original,raiseMonth);
    });
  }
});

test('complete export and erasure isolate two accounts',async()=>{
  const a='export-'+randomUUID(), b='keep-'+randomUUID();
  for(const who of [a,b]) {
    await ok(await call('workspace','GET',undefined,who));
    for(let i=0;i<6;i++) await ok(await call('projects','POST',{name:'Project '+i,currency:'USD'},who),201);
  }
  async function readProjects(who) {
    let cursor={section:8,after:0};const rows=[];
    while(cursor?.section===8){
      const page=await ok(await call('export-page?'+new URLSearchParams(cursor),'GET',undefined,who));
      assert.equal(page.table,'projects');rows.push(...page.rows);cursor=page.next;
    }
    return rows;
  }
  assert.equal((await readProjects(a)).length,7);
  assert.equal((await call('erase-workspace','POST',{confirmation:'cancel'},a)).status,400);
  await ok(await call('erase-workspace','POST',{confirmation:'DELETE MY WORKSPACE'},a));
  assert.equal((await call('export-page?section=8&after=0','GET',undefined,a)).status,401);
  const erasedAccount=await accounts.get(a);
  erasedAccount.cookie=await loginCookie(base,erasedAccount.email,erasedAccount.password);
  assert.equal((await readProjects(a)).length,0);
  assert.equal((await readProjects(b)).length,7);
});

test('permanent deletion requires reauthentication and allows a fresh registration',async()=>{
  const account=await createAccount(base);
  const session={cookie:account.cookie};
  const initial=await ok(await fetch(base+'/api/v3/workspace',{headers:session}));
  const other=await createAccount(base);
  const otherInitial=await ok(await fetch(base+'/api/v3/workspace',{headers:{cookie:other.cookie}}));
  const remove=(password,confirmation)=>fetch(base+'/api/account?action=delete',{
    method:'POST',redirect:'manual',headers:{origin:new URL(base).origin,...session},
    body:new URLSearchParams({password,confirmation}),
  });
  for(const [password,phrase] of [[randomUUID(),'DELETE MY ACCOUNT'],[account.password,'']]){
    assert.match((await remove(password,phrase)).headers.get('location'),/deletion=failed/);
    assert.equal((await fetch(base+'/api/v3/workspace',{headers:session})).status,200);
  }
  await postAccount(base,'recover',{email:account.email});
  const outstanding=await readCode(base,account.email);
  assert.match((await remove(account.password,'DELETE MY ACCOUNT')).headers.get('location'),/deleted=1/);
  assert.equal((await fetch(base+'/api/v3/workspace',{headers:session})).status,401);
  assert.match((await postAccount(base,'reset',{email:account.email,password:account.password,code:outstanding})).headers.get('location'),/error=code/);
  const denied=await postAccount(base,'login',{email:account.email,password:account.password});
  assert.match(denied.headers.get('location'),/error=credentials/);
  await postAccount(base,'register',{email:account.email});
  const replacement=randomUUID();
  await postAccount(base,'verify',{email:account.email,password:replacement,code:await readCode(base,account.email)});
  const cookie=await loginCookie(base,account.email,replacement);
  const fresh=await ok(await fetch(base+'/api/v3/workspace',{headers:{cookie}}));
  assert.notEqual(fresh.defaultProjectId,initial.defaultProjectId);
  assert.equal((await ok(await fetch(base+'/api/v3/workspace',{headers:{cookie:other.cookie}}))).defaultProjectId,otherInitial.defaultProjectId);
});
