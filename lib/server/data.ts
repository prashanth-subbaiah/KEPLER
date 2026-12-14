import { and,eq,desc,lt,or,sql,count,isNull } from 'drizzle-orm';
import { getDb } from '../../db';
import { projects,profiles,runs,scenarios,activities } from '../../db/schema';
import { fundingDelayMonths,simulate,type Params } from '../engine.js';
import { parseParams as parseInputParams } from '../contracts.mjs';
import { nameSchema,projectSchema,profileSchema,requestKeySchema } from '../domain';
import type { KeplerUser } from '../../app/auth';
export class HttpError extends Error{constructor(public status:number,message:string){super(message);}}
export const fail=(status:number,message:string):never=>{throw new HttpError(status,message);};
export function isCurrencyConflict(error: unknown) {
  let current = error;
  while (current instanceof Error) {
    if (/KEPLER project currency mismatch|Project currency is fixed after saving financial records/i.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}
const now=()=>new Date().toISOString();
function parseParams(input:unknown):Params{try{return parseInputParams(input);}catch(e){throw new HttpError(400,e instanceof Error?e.message:'Invalid model.');}}
type RunRow=typeof runs.$inferSelect;type PlanRow=typeof scenarios.$inferSelect;
export const runData=(r:RunRow)=>{const{owner,requestKey,...rest}=r;return{...rest,params:JSON.parse(r.params),result:JSON.parse(r.result)};};
export const planData=(r:PlanRow)=>{const{owner,...rest}=r;return{...rest,params:JSON.parse(r.params)};};
const runColumns={id:runs.id,projectId:runs.projectId,name:runs.name,currency:runs.currency,createdAt:runs.createdAt,survival:runs.survival,runway:runs.runway,horizon:runs.horizon,trials:runs.trials,durationMs:runs.durationMs,archived:runs.archived,engineVersion:runs.engineVersion};
export async function defaultId(owner:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner));return 'prj_'+Array.from(new Uint8Array(bytes)).map(v=>v.toString(16).padStart(2,'0')).join('').slice(0,32);}
export async function initialize(user:KeplerUser){
 const db=getDb(),id=await defaultId(user.userId),time=now();
 await db.batch([
  db.insert(profiles).values({owner:user.userId,displayName:user.displayName.slice(0,80),updatedAt:time}).onConflictDoNothing(),
  db.insert(projects).values({id,owner:user.userId,name:'My company',currency:'USD',createdAt:time,updatedAt:time}).onConflictDoNothing(),
  db.update(runs).set({projectId:id}).where(and(eq(runs.owner,user.userId),isNull(runs.projectId))),
  db.update(scenarios).set({projectId:id}).where(and(eq(scenarios.owner,user.userId),isNull(scenarios.projectId))),
 ]);return id;
}
export async function ownedProject(owner:string,id:string,active=false){const [p]=await getDb().select().from(projects).where(and(eq(projects.owner,owner),eq(projects.id,id))).limit(1);if(!p)fail(404,'Project not found.');if(active&&p.archived)fail(409,'Restore this project before changing its plans.');return p;}
export async function ownedRun(owner:string,id:string){const[r]=await getDb().select().from(runs).where(and(eq(runs.owner,owner),eq(runs.id,id))).limit(1);if(!r)fail(404,'Forecast not found.');return r;}
export async function ownedPlan(owner:string,id:string){const[p]=await getDb().select().from(scenarios).where(and(eq(scenarios.owner,owner),eq(scenarios.id,id))).limit(1);if(!p)fail(404,'Plan not found.');return p;}
function event(owner:string,action:string,entityId:string,summary:string,projectId:string|null=null){return{id:crypto.randomUUID(),owner,action,entityId,summary,projectId,createdAt:now()};}
async function log(owner:string,action:string,entityId:string,summary:string,projectId:string|null=null){await getDb().insert(activities).values(event(owner,action,entityId,summary,projectId));}
function cursor(value:string|null){if(!value)return null;try{const p=JSON.parse(atob(value));if(typeof p.id!=='string'||typeof p.at!=='string'||p.id.length>200||p.at.length>40)throw Error();return p as {id:string;at:string};}catch{fail(400,'Invalid page cursor.');}}
const nextCursor=(items:{id:string;createdAt:string}[],more:boolean)=>more&&items.length?btoa(JSON.stringify({id:items.at(-1)!.id,at:items.at(-1)!.createdAt})):null;
export async function workspace(user:KeplerUser,selected:string|null){const db=getDb(),id=await initialize(user);const project=await ownedProject(user.userId,selected||id);const [profile]=await db.select().from(profiles).where(eq(profiles.owner,user.userId));const all=await db.select().from(projects).where(eq(projects.owner,user.userId)).orderBy(desc(projects.createdAt));const [last]=await db.select().from(runs).where(and(eq(runs.owner,user.userId),eq(runs.projectId,project.id),eq(runs.archived,0))).orderBy(desc(runs.createdAt),desc(runs.id)).limit(1);const [pc]=await db.select({n:count()}).from(scenarios).where(and(eq(scenarios.owner,user.userId),eq(scenarios.projectId,project.id),eq(scenarios.archived,0)));const [rc]=await db.select({n:count()}).from(runs).where(and(eq(runs.owner,user.userId),eq(runs.projectId,project.id),eq(runs.archived,0)));return{user:{name:user.displayName,email:user.email},profile:{...profile,owner:undefined},defaultProjectId:id,project:{...project,owner:undefined},projects:all.map(({owner,...p})=>p),latest:last?runData(last):null,counts:{plans:pc.n,runs:rc.n}};}
export async function listRecords(owner:string,kind:'plans'|'runs'|'activity',url:URL){
 const db=getDb(),projectId=url.searchParams.get('project'),q=(url.searchParams.get('q')||'').trim().slice(0,100),archived=url.searchParams.get('archived')==='1'?1:0,limit=Math.min(50,Math.max(1,Math.floor(Number(url.searchParams.get('limit')))||20)),after=cursor(url.searchParams.get('after'));
 if(projectId)await ownedProject(owner,projectId);
 if(kind==='activity'){const filters=[eq(activities.owner,owner)];if(projectId)filters.push(eq(activities.projectId,projectId));const [total]=await db.select({n:count()}).from(activities).where(and(...filters));if(after)filters.push(or(lt(activities.createdAt,after.at),and(eq(activities.createdAt,after.at),lt(activities.id,after.id)))!);const rows=await db.select().from(activities).where(and(...filters)).orderBy(desc(activities.createdAt),desc(activities.id)).limit(limit+1);const more=rows.length>limit,items=rows.slice(0,limit).map(({owner,...e})=>e);return{items,total:total.n,next:nextCursor(items,more)};}
 if(kind==='plans'){const filters=[eq(scenarios.owner,owner),eq(scenarios.archived,archived)];if(projectId)filters.push(eq(scenarios.projectId,projectId));if(q)filters.push(sql`instr(lower(${scenarios.name}), ${q.toLowerCase()}) > 0`);const[total]=await db.select({n:count()}).from(scenarios).where(and(...filters));if(after)filters.push(or(lt(scenarios.createdAt,after.at),and(eq(scenarios.createdAt,after.at),lt(scenarios.id,after.id)))!);const rows=await db.select().from(scenarios).where(and(...filters)).orderBy(desc(scenarios.createdAt),desc(scenarios.id)).limit(limit+1);const items=rows.slice(0,limit).map(planData);return{items,total:total.n,next:nextCursor(items,rows.length>limit)};}
 const filters=[eq(runs.owner,owner),eq(runs.archived,archived)];if(projectId)filters.push(eq(runs.projectId,projectId));if(q)filters.push(sql`instr(lower(${runs.name}), ${q.toLowerCase()}) > 0`);const[total]=await db.select({n:count()}).from(runs).where(and(...filters));if(after)filters.push(or(lt(runs.createdAt,after.at),and(eq(runs.createdAt,after.at),lt(runs.id,after.id)))!);const rows=await db.select(runColumns).from(runs).where(and(...filters)).orderBy(desc(runs.createdAt),desc(runs.id)).limit(limit+1);const items=rows.slice(0,limit);return{items,total:total.n,next:nextCursor(items,rows.length>limit)};
}
export async function createProject(owner:string,input:unknown){const data=projectSchema.parse(input),db=getDb();const[n]=await db.select({n:count()}).from(projects).where(eq(projects.owner,owner));if(n.n>=100)fail(409,'This account has reached the limit of 100 projects.');const time=now(),record={...data,id:crypto.randomUUID(),owner,createdAt:time,updatedAt:time};await db.batch([db.insert(projects).values(record),db.insert(activities).values(event(owner,'project.created',record.id,`Created project: ${record.name}`,record.id))]);return{...record,owner:undefined,archived:0};}
export async function updateProject(owner:string,id:string,input:unknown) {
  const data=projectSchema.parse(input), db=getDb();
  await ownedProject(owner,id);
  // Make deciding whether the currency is still editable part of the write.
  // A simultaneous first financial record and a currency change serialize in D1.
  const editableCurrency=sql`(${projects.currency} = ${data.currency} OR (
    NOT EXISTS (SELECT 1 FROM simulation_runs WHERE project_id = ${id})
    AND NOT EXISTS (SELECT 1 FROM scenarios WHERE project_id = ${id})
    AND NOT EXISTS (SELECT 1 FROM cash_calendars WHERE project_id = ${id})
  ))`;
  const [updated]=await db.update(projects).set({...data,updatedAt:now()})
    .where(and(eq(projects.id,id),eq(projects.owner,owner),editableCurrency)).returning();
  if(!updated) return fail(409,'Currency is fixed after saving financial records. Create a separate project for another currency.');
  await log(owner,'project.updated',id,`Updated project: ${data.name}`,id);
  return {...updated,owner:undefined};
}
export async function archive(owner:string,kind:'projects'|'plans'|'runs',id:string,value:number){const db=getDb();if(kind==='projects'){const p=await ownedProject(owner,id);if(value&&id===await defaultId(owner))fail(400,'The default project cannot be archived.');await db.batch([db.update(projects).set({archived:value,updatedAt:now()}).where(and(eq(projects.owner,owner),eq(projects.id,id))),db.insert(activities).values(event(owner,value?'project.archived':'project.restored',id,`${value?'Archived':'Restored'} project: ${p.name}`,id))]);}
 else if(kind==='plans'){const p=await ownedPlan(owner,id);await db.batch([db.update(scenarios).set({archived:value,version:sql`${scenarios.version} + 1`,updatedAt:now()}).where(and(eq(scenarios.owner,owner),eq(scenarios.id,id))),db.insert(activities).values(event(owner,value?'plan.archived':'plan.restored',id,`${value?'Archived':'Restored'} plan: ${p.name}`,p.projectId))]);}
 else{const r=await ownedRun(owner,id);await db.batch([db.update(runs).set({archived:value}).where(and(eq(runs.owner,owner),eq(runs.id,id))),db.insert(activities).values(event(owner,value?'forecast.archived':'forecast.restored',id,`${value?'Archived':'Restored'} forecast: ${r.name}`,r.projectId))]);}return{ok:true};}
function checkInputCurrency(expected: unknown, actual: string) {
  if (expected !== undefined && expected !== actual) {
    fail(409, `These inputs use a different currency. Reopen the project to enter amounts in ${actual}.`);
  }
}
export async function savePlan(owner:string,input:Record<string,unknown>,id?:string){const name=nameSchema.parse(input.name),params=parseParams(input.params),projectId=String(input.projectId||''),project=await ownedProject(owner,projectId,true),notes=typeof input.notes==='string'?input.notes.trim():'';checkInputCurrency(input.currency,project.currency);if(notes.length>2000)fail(400,'Notes must be 2,000 characters or fewer.');const db=getDb(),time=now();
 if(id){const old=await ownedPlan(owner,id);if(old.archived)fail(409,'Restore this plan before editing it.');if(old.projectId!==projectId)fail(400,'A plan cannot be moved between projects. Duplicate it in the destination project.');if(input.version!==old.version)fail(409,'This plan changed after you opened it. Reload it before saving.');const rows=await db.update(scenarios).set({name,params:JSON.stringify(params),notes,currency:project.currency,version:old.version+1,updatedAt:time}).where(and(eq(scenarios.owner,owner),eq(scenarios.id,id),eq(scenarios.version,old.version))).returning();if(!rows.length)fail(409,'Another update was saved first. Reload this plan.');await log(owner,'plan.updated',id,`Updated plan: ${name}`,projectId);return planData(rows[0]);}
 const record={id:crypto.randomUUID(),owner,projectId,name,params:JSON.stringify(params),notes,currency:project.currency,createdAt:time,updatedAt:time,version:1,archived:0};await db.batch([db.insert(scenarios).values(record),db.insert(activities).values(event(owner,'plan.created',record.id,`Saved plan: ${name}`,projectId))]);return planData(record);
}
export async function createRun(owner:string,input:Record<string,unknown>,keyOverride?:string){const name=nameSchema.parse(input.name),params=parseParams(input.params),projectId=String(input.projectId||''),key=keyOverride||requestKeySchema.parse(input.requestId),db=getDb();const project=await ownedProject(owner,projectId,true);
 checkInputCurrency(input.currency,project.currency);
 const[old]=await db.select().from(runs).where(and(eq(runs.owner,owner),eq(runs.requestKey,key))).limit(1);if(old){if(old.params!==JSON.stringify(params)||old.name!==name||old.projectId!==projectId)fail(409,'This request ID was already used with different inputs.');return runData(old);}
 const [usage]=await db.select({n:count()}).from(runs).where(and(eq(runs.owner,owner),sql`${runs.createdAt} > ${new Date(Date.now()-60000).toISOString()}`));if(usage.n>=30)fail(429,'You have run 30 forecasts in the last minute. Wait a minute and try again.');
 const start=performance.now(),result=simulate(params),durationMs=Math.round(performance.now()-start),record={id:crypto.randomUUID(),owner,projectId,name,createdAt:now(),params:JSON.stringify(params),result:JSON.stringify(result),survival:String(result.survival),runway:result.runway,horizon:params.months,trials:params.trials,durationMs,currency:project.currency,engineVersion:'3.2',requestKey:key,archived:0};
 try{await db.batch([db.insert(runs).values(record),db.insert(activities).values(event(owner,'forecast.created',record.id,`Ran forecast: ${name}`,projectId))]);}catch(error){const[existing]=await db.select().from(runs).where(and(eq(runs.owner,owner),eq(runs.requestKey,key))).limit(1);if(existing&&existing.params===record.params&&existing.name===name&&existing.projectId===projectId)return runData(existing);throw error;}return runData(record);
}
export async function stressTest(owner:string,input:Record<string,unknown>) {
  const base = await ownedRun(owner,String(input.runId || ''));
  const params = parseParams(JSON.parse(base.params));
  const key = requestKeySchema.parse(input.requestId);
  const cases: [string,Params][] = [
    ['Base case',params],
    ['Income down 30%',{...params,revenue:params.revenue * .7}],
    ['Spending up 20%',{...params,cost:params.cost * 1.2}],
  ];
  if (params.raise > 0) {
    const raiseMonth = params.raiseMonth + fundingDelayMonths;
    if (!Number.isSafeInteger(raiseMonth)) fail(400,'The delayed funding month exceeds the supported range.');
    cases.push(['Funding delayed 3 months',{...params,raiseMonth}]);
  }
  const items = [];
  for (const [index,[name,scenario]] of cases.entries()) {
    items.push(await createRun(owner,{name,projectId:base.projectId,params:scenario,currency:base.currency},key+':'+index));
  }
  return {items,baseRunId:base.id};
}
export async function updateProfile(user:KeplerUser,input:unknown){await initialize(user);const data=profileSchema.parse(input);await getDb().update(profiles).set({...data,onboardingComplete:1,updatedAt:now()}).where(eq(profiles.owner,user.userId));await log(user.userId,'account.updated',user.userId,'Updated account preferences');return data;}
export async function exportAccount(owner:string){const db=getDb();const [profile]=await db.select().from(profiles).where(eq(profiles.owner,owner));const ps=await db.select().from(projects).where(eq(projects.owner,owner));const plans=await db.select().from(scenarios).where(eq(scenarios.owner,owner));const history=await db.select({...runColumns,params:runs.params}).from(runs).where(eq(runs.owner,owner)).orderBy(desc(runs.createdAt)).limit(5001);return{version:3,exportedAt:now(),profile:profile?{...profile,owner:undefined}:null,projects:ps.map(({owner,...p})=>p),plans:plans.map(planData),forecasts:history.slice(0,5000).map(r=>({...r,params:JSON.parse(r.params)})),forecastExportLimit:5000,moreForecasts:history.length>5000};}
