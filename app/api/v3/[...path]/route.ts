import { exportPage, eraseWorkspace } from '../../../../lib/server/account';
import { NextRequest,NextResponse } from 'next/server';
import { getCalendar,saveCalendar,exportCalendars } from '../../../../lib/server/cash-calendar';
import { ZodError } from 'zod';
import { currentUser } from '../../../auth';
import * as data from '../../../../lib/server/data';
import { adoptLegacyLedger, correctActual, createDecision, exportDecisions, getDecision, listDecisions, reviewActuals, reviseDecision } from '../../../../lib/server/decisions';
export const dynamic='force-dynamic';
type Context={params:Promise<{path:string[]}>};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function body(req:NextRequest,limit=16384){
 if(req.headers.get('origin')&&req.headers.get('origin')!==req.nextUrl.origin)data.fail(403,'This request came from a different site.');
 if(req.headers.get('sec-fetch-site')==='cross-site')data.fail(403,'Cross-site writes are not allowed.');
 if(!req.headers.get('content-type')?.includes('application/json'))data.fail(415,'Use application/json.');
 const reader=req.body?.getReader();
 if(!reader)return data.fail(400,'Request body required.');
 const decoder=new TextDecoder();
 let total=0,raw='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   total+=value.byteLength;
   if(total>limit){
    // Discard the oversized chunk before decoding. If the entire declared body
    // was received, allow the transport to complete normally.
    if(total!==Number(req.headers.get('content-length'))) await reader.cancel();
    return data.fail(413,'The request is too large.');
   }
   raw+=decoder.decode(value,{stream:true});
  }
 }finally{reader.releaseLock();}
 raw+=decoder.decode();
 try{const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();return parsed as Record<string,unknown>;}catch{return data.fail(400,'Enter a valid JSON object.');}
}
async function handle(req:NextRequest,ctx:Context){
 const user=await currentUser();if(!user)return json({error:'Sign in to continue.'},401);
 const trace=crypto.randomUUID();
 try{const{path}=await ctx.params;const[resource,id,action]=path;const method=req.method;
  if(method==='GET'){
   if(resource==='export-page' && path.length===1) return json(await exportPage(user.userId,Number(req.nextUrl.searchParams.get('section')),Number(req.nextUrl.searchParams.get('after'))));
   if(resource==='calendar'&&path.length===2)return json(await getCalendar(user.userId,id));
   if(resource==='decisions'&&path.length===1)return json(await listDecisions(user.userId, req.nextUrl.searchParams.get('project') || ''));
   if(resource==='decisions'&&id&&path.length===2)return json(await getDecision(user.userId, id));
   if(resource==='workspace'&&path.length===1)return json(await data.workspace(user,req.nextUrl.searchParams.get('project')));
   if(['plans','runs','activity'].includes(resource)&&path.length===1)return json(await data.listRecords(user.userId,resource as 'plans'|'runs'|'activity',req.nextUrl));
   if(resource==='plans'&&id&&path.length===2)return json({plan:data.planData(await data.ownedPlan(user.userId,id))});
   if(resource==='runs'&&id&&path.length===2)return json({run:data.runData(await data.ownedRun(user.userId,id))});
   if(resource==='compare'&&path.length===1){const ids=[...new Set((req.nextUrl.searchParams.get('ids')||'').split(',').filter(Boolean))];if(ids.length<2||ids.length>3)data.fail(400,'Choose two or three forecasts.');const items=await Promise.all(ids.map(async id=>data.runData(await data.ownedRun(user.userId,id))));if(items.some(r=>r.currency!==items[0].currency||r.horizon!==items[0].horizon))data.fail(400,'Compare forecasts with the same currency and time period.');return json({items});}
   if(resource==='export'&&path.length===1){
    const [account,history,cashCalendars]=await Promise.all([data.exportAccount(user.userId),exportDecisions(user.userId),exportCalendars(user.userId)]);
    return json({...account,...history,cashCalendars});
   }
  }
  if(method==='POST'||method==='PATCH'){
   const input=await body(req,resource==='calendar'&&path.length===2?196608:16384);
   if(method==='POST' && resource==='erase-workspace' && path.length===1) {
    if(input.confirmation!=='DELETE MY WORKSPACE') data.fail(400,'Type DELETE MY WORKSPACE to confirm.');
    return json(await eraseWorkspace(user.userId));
   }
   if(method==='POST'&&resource==='calendar'&&path.length===2)return json(await saveCalendar(user.userId,id,input));
   if(method==='POST'&&resource==='decisions'){
    if(path.length===1)return json(await createDecision(user.userId, input),201);
    if(path.length===3&&action==='revisions')return json(await reviseDecision(user.userId,id,input),201);
    if(path.length===3&&action==='actuals')return json(await reviewActuals(user.userId,id,input),201);
    if(path.length===3&&action==='adopt-ledger')return json(await adoptLegacyLedger(user.userId,id,input));
    if(path.length===3&&action==='corrections')return json(await correctActual(user.userId,id,input),201);
   }
   if(method==='POST'&&resource==='projects'&&path.length===1)return json({project:await data.createProject(user.userId,input)},201);
   if(method==='PATCH'&&resource==='projects'&&id&&path.length===2)return json({project:await data.updateProject(user.userId,id,input)});
   if(method==='POST'&&['projects','plans','runs'].includes(resource)&&id&&['archive','restore'].includes(action)&&path.length===3)return json(await data.archive(user.userId,resource as 'projects'|'plans'|'runs',id,action==='archive'?1:0));
   if(method==='POST'&&resource==='plans'&&id&&action==='duplicate'&&path.length===3){const original=await data.ownedPlan(user.userId,id);return json({plan:await data.savePlan(user.userId,{name:(original.name+' copy').slice(0,80),params:JSON.parse(original.params),currency:original.currency,projectId:input.projectId||original.projectId,notes:original.notes})},201);}
   if(method==='POST'&&resource==='plans'&&path.length===1)return json({plan:await data.savePlan(user.userId,input)},201);
   if(method==='PATCH'&&resource==='plans'&&id&&path.length===2)return json({plan:await data.savePlan(user.userId,input,id)});
   if(method==='POST'&&resource==='runs'&&path.length===1)return json({run:await data.createRun(user.userId,input)},201);
   if(method==='POST'&&resource==='stress'&&path.length===1)return json(await data.stressTest(user.userId,input),201);
   if(method==='PATCH'&&resource==='profile'&&path.length===1)return json({profile:await data.updateProfile(user,input)});
  }
  return json({error:'Endpoint not found.'},404);
 }catch(error){if(error instanceof Error && [error.message,String(error.cause)].some(message=>message.includes('kepler_storage_quota')))return json({error:'Workspace storage limit reached.'},409);if(data.isCurrencyConflict(error))return json({error:'Project currency changed or is fixed by saved records. Reload the project before saving.'},409);if(error instanceof data.HttpError)return json({error:error.message},error.status);if(error instanceof ZodError)return json({error:error.issues.map(v=>v.message).join(' ')},400);console.error('KEPLER API',trace,error instanceof Error?error.message:'Unknown failure');return json({error:'The operation could not be completed. Please retry.',requestId:trace},503);}
}
export const GET=handle;export const POST=handle;export const PATCH=handle;
