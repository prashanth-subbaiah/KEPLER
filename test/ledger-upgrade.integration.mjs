// Local migration regression. Run against a built Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { getPlatformProxy, unstable_dev, unstable_splitSqlQuery } from 'wrangler';
import { chromium, expect } from '@playwright/test';
import '../scripts/sites-env.mjs';
import { defaults, simulate } from '../lib/engine.js';
import { scoreVintages } from '../lib/backtest.js';
import { randomUUID, pbkdf2Sync } from 'node:crypto';
import { loginCookie } from './support/account.mjs';
import { analyzeHiring } from '../lib/decision.js';

test('legacy migration requires owner resolution and retains the original closing figures',async()=>{
  const config=resolve('dist/server/wrangler.json'), root=resolve('.sites-runtime/ledger-upgrade');
  mkdirSync(root,{recursive:true});
  const state=mkdtempSync(join(root,'test-'));
  const proxy=await getPlatformProxy({configPath:config,persist:{path:join(state,'v3')}});
  const db=proxy.env.DB;
  const migrations=readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort();
  async function migrate(file){
    const statements=unstable_splitSqlQuery(readFileSync(join('drizzle',file),'utf8'));
    await db.batch(statements.map(s=>db.prepare(s)));
  }
  const owner='ledger-upgrade-test', project='test-company', run='baseline';
  const params={...defaults,cash:10000,months:12,trials:1000}, result=simulate(params);
  const offer={monthlyCost:250,reserve:1000,coverage:90,selectedMonth:2};
  const password=randomUUID();
  const created='2025-10-01T00:00:00.000Z';
  const octoberClose='2025-11-01T00:00:00.000Z';
  try{
    for(const name of migrations.filter(f=>f<'0003')) await migrate(name);
    await db.prepare('INSERT INTO projects(id,owner,name,currency,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(project,owner,'Migration fixture','USD',created,created).run();
    await db.prepare('INSERT INTO simulation_runs(id,owner,name,project_id,created_at,params,result,survival,runway,horizon,trials,duration_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(run,owner,'October baseline',project,created,JSON.stringify(params),JSON.stringify(result),'1',12,12,1000,1).run();
    for(const [id,paid] of [['hire-a',100],['hire-b',200]]){
      await db.prepare('INSERT INTO hiring_decisions VALUES(?,?,?,?,?,?,?)').bind(id,owner,project,run,id,'USD',created).run();
      await db.prepare('INSERT INTO decision_actuals VALUES(?,?,?,?,?,?)').bind(id,1,1000000,0,paid*100,(10000-paid)*100).run();
      for(const version of [1,2]){
        const time=version===1?created:octoberClose;
        const p=version===1?params:{...params,cash:10000-paid,months:11};
        const snapshot={runId:run,params:p,actualThrough:version-1,offer,analysis:analyzeHiring(p,offer),variance:null,expectedClosing:null,
          createdAt:'2020-01-01T00:00:00.000Z'}; // A stale duplicate in a legacy snapshot cannot override the server column.
        await db.prepare('INSERT INTO decision_revisions VALUES(?,?,?,?,?,?,?,?)').bind(id,version,owner,id+version,'seed',time,'Original decision record',JSON.stringify(snapshot)).run();
      }
    }
    for(const name of migrations.filter(f=>f>='0003')) await migrate(name);
    // Retain the historical record owner's ID when seeding the migrated verified account.
    for(const id of [owner,'other-owner']) {
      const salt=randomUUID();
      const verifier=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
      await db.prepare('INSERT INTO kepler_accounts(id,email,salt,verifier,verified) VALUES(?,?,?,?,1)')
        .bind(id,id+'@example.test',salt,verifier).run();
    }
    assert.deepEqual((await db.prepare('SELECT DISTINCT forecast_start_month FROM hiring_decisions').all()).results,[{forecast_start_month:'2025-10'}]);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM decision_actuals').first()).n,2);
  }finally{await proxy.dispose();}
  const worker=await unstable_dev(resolve('dist/server/index.js'),{config,bundle:false,local:true,ip:'127.0.0.1',port:0,inspectorPort:0,persist:true,persistTo:state,logLevel:'error',experimental:{disableExperimentalWarning:true,watch:false}});
  const base='http://127.0.0.1:'+worker.port;
  let browser;
  try{
    const cookie=await loginCookie(base,owner+'@example.test',password);
    const headers={cookie};
    const foreign=await loginCookie(base,'other-owner@example.test',password);
    const get=id=>fetch(base+'/api/v3/decisions/'+id,{headers}).then(async r=>{assert.equal(r.status,200,await r.clone().text());return r.json();});
    const disputed=await get('hire-b');
    assert.match(disputed.ledgerConflict,/different bank figures/);
    assert.deepEqual(disputed.closeRecordedAt,{});
    assert.equal(disputed.versions.find(v=>v.version===1).createdAt,created);
    assert.equal(disputed.versions.find(v=>v.version===2).createdAt,octoberClose);
    const forbidden=await fetch(base+'/api/v3/decisions/hire-a/adopt-ledger',{method:'POST',headers:{cookie:foreign,'Content-Type':'application/json'},body:JSON.stringify({reason:'wrong account'})});
    assert.equal(forbidden.status,404);
    browser=await chromium.launch({executablePath:process.env.KEPLER_CHROME_PATH||undefined});
    const page=await browser.newPage();
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:base,httpOnly:true,sameSite:'Lax'}]);
    await page.goto(base+'/decisions/hire-a?project='+project);
    const adopt=page.getByRole('button',{name:'Adopt these project balances'});
    await expect(adopt).toBeDisabled();
    await page.getByLabel('Reason for choosing these bank figures').fill('October bank statement agrees with the first offer.');
    await adopt.click();
    await expect(adopt).toHaveCount(0);
    const peer=await get('hire-b');
    assert.equal(peer.actuals[0].closing,9900);
    assert.equal(peer.versions.find(v=>v.version===2).actuals[0].closing,9800);
    assert.equal(peer.versions[0].ledgerVersion,1);
    assert.deepEqual(peer.closeRecordedAt,{1:octoberClose});
    const migratedScore=scoreVintages(peer.versions,peer.actuals,result.bands,{
      forecastStartMonth:peer.decision.forecastStartMonth,sourceIssuedAt:created,closeRecordedAt:peer.closeRecordedAt,
    });
    assert.deepEqual(migratedScore.groups,[]);
    assert.deepEqual(migratedScore.rows.map(row=>[row.targetPeriod,row.timing,row.recordedAt]),[['2025-10','in-period',octoberClose]]);
    async function post(path,body){
      const response=await fetch(base+'/api/v3/'+path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({...body,requestId:randomUUID()})});
      assert.equal(response.status,201,await response.clone().text());
      return response.json();
    }
    const earlier=await post('decisions',{runId:run,forecastStartMonth:'2025-09',name:'September plan',offer,reason:'Overlapping calendar.'});
    assert.deepEqual(earlier.versions[0].knownMonthsAtIssue,[2]);
    await post('decisions/'+earlier.decision.id+'/actuals',{version:1,rows:[{month:1,opening:10000,received:0,paid:0,closing:10000}]});
    const synced=await get(earlier.decision.id);
    assert.equal(synced.versions[0].actualThrough,2);
    assert.equal(synced.closeRecordedAt[2],octoberClose);
    const overlappingScore=scoreVintages(synced.versions,synced.actuals,result.bands,{
      forecastStartMonth:synced.decision.forecastStartMonth,sourceIssuedAt:created,closeRecordedAt:synced.closeRecordedAt,
    });
    assert.deepEqual(overlappingScore.groups,[]);
    assert.deepEqual(overlappingScore.rows.map(row=>[row.month,row.timing]),[[1,'historical']]);
  }finally{await browser?.close();await worker.stop();}
});
