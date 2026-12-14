'use client';
import {useEffect,useRef,useState} from 'react';
import {WorkspaceShell} from '../components/kepler/workspace-shell';
import './workspace.css';
import {workspaceSignInPath} from '../lib/return-path';
import {useRouter,useSearchParams} from 'next/navigation';
import {Plus,ArrowRight,ArrowUpRight,Search,Download,LogOut,Check,X,Loader2,Copy,Archive,RotateCcw} from 'lucide-react';
import {basicDefaults,currencies,money,pct,runway,type Currency,type Workspace,type Project,type Plan,type Run,type RunSummary,type Profile,type Activity,type PageData} from '../lib/domain';
import {request,download,PageHeading,Empty,Loading,Modal,displayDate} from '../components/kepler/common';
import ModelEditor,{type ModelInput} from '../components/kepler/editor';
import CashCalendarView from '../components/calendar/calendar';
import DecisionWorkspace from '../components/decisions/workspace';
import Report from '../components/kepler/report';
import {HelpContent,PrivacyContent,LicensesContent} from '../components/kepler/content';

type ApplicationProps={page:string;itemId?:string;signedIn:boolean};

export default function Application(props:ApplicationProps){
 const query=useSearchParams();
 return <WorkspacePage key={JSON.stringify([props.page,props.itemId,query.toString(),props.signedIn])} {...props}/>;
}

function WorkspacePage({page,itemId,signedIn}:ApplicationProps){
 const router=useRouter(),query=useSearchParams(),projectQuery=query.get('project'),from=query.get('from');
 const returnPath='/'+page+(itemId?'/'+encodeURIComponent(itemId):'')+(query.size?'?'+query.toString():'');
 const loginUrl=workspaceSignInPath(returnPath);
 const[workspace,setWorkspace]=useState<Workspace|null>(null),[loading,setLoading]=useState(signedIn),[pageLoading,setPageLoading]=useState(Boolean(itemId||from||['plans','history','compare','stress','activity'].includes(page))),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 const[plans,setPlans]=useState<Plan[]>([]),[history,setHistory]=useState<RunSummary[]>([]),[events,setEvents]=useState<Activity[]>([]),[next,setNext]=useState<string|null>(null),[total,setTotal]=useState(0),[search,setSearch]=useState(''),[archived,setArchived]=useState(false);
 const[currentRun,setCurrentRun]=useState<Run|null>(null),[currentPlan,setCurrentPlan]=useState<Plan|null>(null),[compareIds,setCompareIds]=useState<string[]>([]),[comparison,setComparison]=useState<Run[]>([]),[stressId,setStressId]=useState(''),[stressResults,setStressResults]=useState<Run[]>([]);
 const[projectDialog,setProjectDialog]=useState<Project|'new'|null>(null);
 const project=workspace?.project,projectId=project?.id;
 const url=(path:string,id=projectId)=>id?`${path}${path.includes('?')?'&':'?'}project=${encodeURIComponent(id)}`:path;
 function flash(message:string){setNotice(message);setTimeout(()=>setNotice(''),4500);}
 async function reload(){const data=await request<Workspace>('workspace'+(projectQuery?'?project='+encodeURIComponent(projectQuery):''));setWorkspace(data);setRevision(v=>v+1);return data;}
 async function act(task:()=>Promise<void>){setBusy(true);setError('');try{await task();}catch(e){setError((e as Error).message);window.scrollTo({top:0,behavior:'smooth'});}finally{setBusy(false);}}
 useEffect(()=>{if(!signedIn)return;let cancelled=false;request<Workspace>('workspace'+(projectQuery?'?project='+encodeURIComponent(projectQuery):'')).then(data=>{if(!cancelled)setWorkspace(data);}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[signedIn,projectQuery]);
 const listQuery=new URLSearchParams();
 if(projectId&&page!=='activity')listQuery.set('project',projectId);
 if(search)listQuery.set('q',search);
 if(archived)listQuery.set('archived','1');
 if(['compare','stress'].includes(page))listQuery.set('limit','50');
 const queryString=listQuery.toString();
 function listPath(kind:string,after:string){
   const params=new URLSearchParams(queryString);
   params.set('after',after);
   return kind+'?'+params.toString();
 }
 useEffect(()=>{
   if(!projectId)return;
   let cancelled=false, redirecting=false;
   const alignProject=(ownerProject:string)=>{
     if(ownerProject===projectId)return true;
     const dest=new URL(window.location.href);
     dest.searchParams.set('project',ownerProject);
     redirecting=true;
     router.replace(dest.pathname+dest.search);
     return false;
   };
   const timer=setTimeout(async()=>{
     setPageLoading(true);
     try{
       if(page==='plans'&&itemId){
         const {plan}=await request<{plan:Plan}>('plans/'+encodeURIComponent(itemId));
         if(!cancelled&&alignProject(plan.projectId))setCurrentPlan(plan);
       }else if((page==='reports'&&itemId)||(page==='forecast'&&from)){
         const {run}=await request<{run:Run}>('runs/'+encodeURIComponent((itemId||from)!));
         if(!cancelled&&alignProject(run.projectId))setCurrentRun(run);
       }else if(page==='plans'){
         const data=await request<PageData<Plan>>('plans?'+queryString);
         if(!cancelled){setPlans(data.items);setNext(data.next);setTotal(data.total);}
       }else if(['history','compare','stress'].includes(page)){
         const data=await request<PageData<RunSummary>>('runs?'+queryString);
         if(!cancelled){setHistory(data.items);setNext(data.next);setTotal(data.total);setStressId(data.items[0]?.id||'');}
       }else if(page==='activity'){
         const data=await request<PageData<Activity>>('activity?'+queryString);
         if(!cancelled){setEvents(data.items);setNext(data.next);setTotal(data.total);}
       }
     }catch(e){if(!cancelled)setError((e as Error).message);}
     finally{if(!cancelled&&!redirecting)setPageLoading(false);}
   },search?250:0);
   return ()=>{cancelled=true;clearTimeout(timer);};
 },[page,itemId,from,projectId,queryString,search,revision,router]);
 async function loadMore(){await act(async()=>{if(!next)return;const kind=page==='plans'?'plans':page==='activity'?'activity':'runs';const data=await request<PageData<Plan|RunSummary|Activity>>(listPath(kind,next));if(kind==='plans')setPlans(p=>[...p,...data.items as Plan[]]);else if(kind==='runs')setHistory(p=>[...p,...data.items as RunSummary[]]);else setEvents(p=>[...p,...data.items as Activity[]]);setNext(data.next);});}
 async function runModel(input:ModelInput & {currency:Currency}){await act(async()=>{const data=await request<{run:Run}>('runs','POST',{...input,projectId,requestId:crypto.randomUUID()});flash('Forecast saved.');router.push(url('/reports/'+data.run.id));await reload();});}
 async function saveModel(input:ModelInput & {currency:Currency}){await act(async()=>{const data=await request<{plan:Plan}>('plans'+(currentPlan?'/'+currentPlan.id:''),currentPlan?'PATCH':'POST',{...input,projectId,version:currentPlan?.version});flash(currentPlan?'Plan updated.':'Plan saved.');router.push(url('/plans/'+data.plan.id));await reload();});}
 async function archiveRecord(kind:'plans'|'runs'|'projects',id:string,isArchived:number){await act(async()=>{await request(`${kind}/${id}/${isArchived?'restore':'archive'}`,'POST',{});flash(isArchived?'Record restored.':'Record archived.');await reload();});}
 async function duplicatePlan(plan:Plan){await act(async()=>{const data=await request<{plan:Plan}>(`plans/${plan.id}/duplicate`,'POST',{});flash('Plan duplicated.');router.push(url('/plans/'+data.plan.id,plan.projectId));await reload();});}
 async function compareRuns(){await act(async()=>{const data=await request<{items:Run[]}>('compare?ids='+compareIds.join(','));setComparison(data.items);});}
 async function runStress(){await act(async()=>{const data=await request<{items:Run[]}>('stress','POST',{runId:stressId,requestId:crypto.randomUUID()});setStressResults(data.items);flash('Stress test completed. Results are saved in forecast history.');});}
 function filters(){return <div className="list-filters"><label className="search-input"><Search size={16}/><input aria-label="Search by name" placeholder="Search by name" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>Archived</label><span>{total} {page==='plans'?'plans':'forecasts'}</span></div>;}
 function more(){return next&&<div className="load-more"><button className="btn" disabled={busy} onClick={loadMore}>Load more</button></div>;}
 const settingsSignOut=useRef<HTMLFormElement>(null);
 const switchProject=(id:string)=>{
   const hasProjectRecord=Boolean(itemId||from||query.get('decision')||query.get('run'));
   router.push((hasProjectRecord?'/overview':'/'+page)+'?project='+encodeURIComponent(id));
 };
 return <>
 <WorkspaceShell page={page} workspace={workspace} signedIn={signedIn} url={url} onProjectChange={switchProject}>
 {error&&<div className="error-box" role="alert"><span>{error}</span>{error.includes('session expired')?<a href={loginUrl}>Sign in again</a>:<button onClick={()=>{setError('');if(signedIn)void act(async()=>{await reload();});}}>Reload</button>}<button aria-label="Dismiss error" onClick={()=>setError('')}><X size={16}/></button></div>}
 {Boolean(project?.archived)&&<div className="info-box">This project is archived. Restore it from Projects to create or edit records.</div>}
 {['help','privacy','licenses'].includes(page)?page==='help'?<HelpContent/>:page==='privacy'?<PrivacyContent/>:<LicensesContent/>:loading?<Loading/>:!workspace?<Empty title="Workspace unavailable" action={<a className="btn primary" href={loginUrl}>Sign in</a>}>Sign in and reload this page to access your saved records.</Empty>:<>
 {page==='calendar'&&<CashCalendarView key={project!.id} projectId={project!.id} decisionId={query.get('decision') || undefined} currency={project!.currency} archived={Boolean(project!.archived)}/>}
 {page==='decisions' && <DecisionWorkspace key={itemId || projectId} projectId={projectId} decisionId={itemId} runId={query.get('run') || undefined} currency={project!.currency} />}
 {page==='overview'&&<>
   <section className="ws-overview-hero">
     <div className="ws-overview-heading"><span>{project!.name} · {project!.currency}</span>
       <h1>Cash overview</h1>
       <p>{workspace.latest?'Review your latest forecast and plan the next cash decision.':'Start with opening cash, monthly income and regular spending.'}</p>
       <a className="btn primary" href={url('/forecast')}><Plus size={16}/>{workspace.latest?'New forecast':'Create your first forecast'}</a>
     </div>
     <dl className="ws-overview-ledger">
       <div><dt>Forecasts</dt><dd><a href={url('/history')} aria-label={workspace.counts.runs+' forecasts in history'}>{workspace.counts.runs}<ArrowUpRight size={17}/></a></dd></div>
       <div><dt>Saved plans</dt><dd><a href={url('/plans')} aria-label={workspace.counts.plans+' saved plans'}>{workspace.counts.plans}<ArrowUpRight size={17}/></a></dd></div>
     </dl>
   </section>
   {!workspace.profile.onboardingComplete&&<div className="setup-banner"><div><strong>Set up your company</strong><p>Add your company name and choose a currency.</p></div><a className="btn" href={url('/onboarding')}>Set up project <ArrowRight size={15}/></a></div>}
   {workspace.latest&&<Report run={workspace.latest} compact/>}
   <div className="ws-actions-grid">
     <a href={url('/decisions')}><h2>Hiring decisions <ArrowUpRight size={18}/></h2><p>Test the earliest start date and review saved offers.</p></a>
     <a href={url('/calendar')}><h2>Cash calendar <ArrowUpRight size={18}/></h2><p>Check collections and payroll across the next 13 weeks.</p></a>
     <a href={url('/stress')}><h2>Stress test <ArrowUpRight size={18}/></h2><p>See how a setback changes a saved forecast.</p></a>
   </div>
 </>}
 {page==='forecast'&&<><PageHeading title="New forecast" description="Enter current cash, income and spending. Add other assumptions if needed."/>{from&&!currentRun?(pageLoading?<Loading/>:<Empty title="Forecast unavailable" action={<a href={url('/history')} className="btn">Open forecast history</a>}>Choose another forecast to edit its inputs.</Empty>):<div className="editor-layout"><ModelEditor key={currentRun?.id||projectId} initial={currentRun?{name:(currentRun.name+' revision').slice(0,80),params:currentRun.params,notes:''}:{name:'New forecast',params:{...basicDefaults,months:workspace.profile.horizon},notes:''}} currency={project!.currency} busy={busy} onRun={runModel} onSave={saveModel}/><aside className="editor-guide"><h2>Before you run</h2><ol><li>Use cash received and paid, rather than invoiced revenue.</li><li>Include all regular costs in monthly spending.</li><li>Keep growth at 0% for a flat starting forecast.</li></ol><p>Each run is saved. You can compare it with another forecast later.</p><a className="text-link" href={url('/help')}>Read the model guide <ArrowRight size={14}/></a></aside></div>}</>}
 {page==='plans'&&!itemId&&<><PageHeading title="Saved plans" description="Reusable inputs for your forecasts." actions={<a className="btn primary" href={url('/forecast')}><Plus size={16}/>Create plan</a>}/><section className="panel">{filters()}{pageLoading?<Loading/>:plans.length?<div className="table-wrap"><table><thead><tr><th>Plan</th><th>Cash available</th><th>Monthly spending</th><th>Updated</th><th>Actions</th></tr></thead><tbody>{plans.map(p=><tr key={p.id}><td><a className="row-link" href={url('/plans/'+p.id)}>{p.name}</a><small>Version {p.version} · {p.currency}</small></td><td>{money(p.params.cash,p.currency)}</td><td>{money(p.params.cost,p.currency)}</td><td>{displayDate(p.updatedAt||p.createdAt)}</td><td><div className="row-actions"><button aria-label={`Duplicate ${p.name}`} title="Duplicate plan" disabled={busy} onClick={()=>duplicatePlan(p)}><Copy size={15}/></button><button aria-label={`${p.archived?'Restore':'Archive'} ${p.name}`} title={p.archived?'Restore plan':'Archive plan'} disabled={busy} onClick={()=>archiveRecord('plans',p.id,p.archived)}>{p.archived?<RotateCcw size={15}/>:<Archive size={15}/>}</button></div></td></tr>)}</tbody></table></div>:<Empty title={search?'No matching plans':archived?'No archived plans':'No saved plans'}>Use Save plan in the forecast form to keep inputs for later.</Empty>}{more()}</section></>}
 {page==='plans'&&itemId&&(pageLoading?<Loading/>:currentPlan?<><PageHeading title={currentPlan.name} description={`Version ${currentPlan.version} · Last saved ${displayDate(currentPlan.updatedAt||currentPlan.createdAt)}`} actions={<><button className="btn" disabled={busy} onClick={()=>duplicatePlan(currentPlan)}><Copy size={15}/>Duplicate</button><button className="btn" disabled={busy} onClick={()=>archiveRecord('plans',currentPlan.id,currentPlan.archived)}>{currentPlan.archived?'Restore':'Archive'}</button></>}/>{currentPlan.archived?<Empty title="This plan is archived" action={<button className="btn primary" onClick={()=>archiveRecord('plans',currentPlan.id,1)}>Restore plan</button>}>Restore it to edit its inputs or run another forecast.</Empty>:<ModelEditor key={currentPlan.id+':'+currentPlan.version} initial={{name:currentPlan.name,params:currentPlan.params,notes:currentPlan.notes}} currency={currentPlan.currency} busy={busy} isEdit onRun={runModel} onSave={saveModel}/>}</>:null)}
 {page==='history'&&<><PageHeading title="Forecast history" description="Saved results and the assumptions used to calculate them." actions={<a className="btn primary" href={url('/forecast')}>New forecast <ArrowRight size={16}/></a>}/><section className="panel">{filters()}{pageLoading?<Loading/>:history.length?<div className="table-wrap"><table><thead><tr><th>Forecast</th><th>Runway</th><th>Chance of running out</th><th>Created</th><th/></tr></thead><tbody>{history.map(r=><tr key={r.id}><td><a className="row-link" href={url('/reports/'+r.id)}>{r.name}</a><small>{r.trials.toLocaleString()} simulations · {r.currency}</small></td><td>{runway(r)} months</td><td>{pct(1-Number(r.survival))}<small>Over {r.horizon} months</small></td><td>{displayDate(r.createdAt)}</td><td><button className="icon-button" disabled={busy} aria-label={`${r.archived?'Restore':'Archive'} ${r.name}`} onClick={()=>archiveRecord('runs',r.id,r.archived)}>{r.archived?<RotateCcw size={15}/>:<Archive size={15}/>}</button></td></tr>)}</tbody></table></div>:<Empty title={search?'No matching forecasts':archived?'No archived forecasts':'No forecasts yet'}>Run a forecast to save its results here.</Empty>}{more()}</section></>}
 {page==='reports'&&itemId&&(pageLoading?<Loading/>:currentRun?<><PageHeading title="Forecast report" description={`Report ${currentRun.id.slice(0,8)}`} actions={<><a className="btn" href={url('/decisions?run='+currentRun.id,currentRun.projectId)}>Test a hire</a><a className="btn primary" href={url('/forecast?from='+currentRun.id)}>Edit inputs <ArrowRight size={16}/></a></>}/>{currentRun.archived===1&&<div className="info-box">This forecast is archived. Its saved result is unchanged.</div>}<Report run={currentRun}/></>:null)}
 {page==='projects'&&<><PageHeading title="Projects" description="Keep each company’s plans, currency and forecast history together." actions={<button className="btn primary" onClick={()=>setProjectDialog('new')}><Plus size={16}/>New project</button>}/><label className="checkbox project-filter"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>Show archived projects</label><div className="project-grid">{workspace.projects.filter(p=>Boolean(p.archived)===archived).map(p=><article className="project-card" key={p.id}><span className="eyebrow">{p.currency} · {p.id===workspace.defaultProjectId?'DEFAULT PROJECT':'PROJECT'}</span><h2>{p.name}</h2><p>{p.description||'No project description.'}</p><div className="project-actions"><a className="btn" href={url('/overview',p.id)}>Open project <ArrowRight size={14}/></a><button className="text-link" onClick={()=>setProjectDialog(p)}>Edit</button>{p.id!==workspace.defaultProjectId&&<button className="text-link" disabled={busy} onClick={()=>archiveRecord('projects',p.id,p.archived)}>{p.archived?'Restore':'Archive'}</button>}</div></article>)}</div>{workspace.projects.filter(p=>Boolean(p.archived)===archived).length===0&&<Empty title="No archived projects">Archived projects will appear here.</Empty>}</>}
 {page==='onboarding'&&<><PageHeading title="Set up your company" description="Create a project for your company’s financial plans."/><ProjectForm busy={busy} defaultCurrency={workspace.profile.currency} onSave={input=>act(async()=>{const result=await request<{project:Project}>('projects','POST',input);await request('profile','PATCH',{displayName:workspace.profile.displayName,currency:input.currency,horizon:workspace.profile.horizon});flash('Project created.');router.push('/forecast?project='+result.project.id);})}/></>}
 {page==='compare'&&<><PageHeading title="Compare forecasts" description="Select two or three results with the same currency and forecast period."/><section className="panel selection-panel">{pageLoading?<Loading/>:history.length<2?<Empty title="Two forecasts are needed" action={<a className="btn primary" href={url('/forecast')}>Create forecast</a>}>Run another set of inputs, then compare it with your first result.</Empty>:<><div className="selection-list">{history.map(r=><label key={r.id} className="selection-row"><input type="checkbox" checked={compareIds.includes(r.id)} disabled={!compareIds.includes(r.id)&&compareIds.length===3} onChange={e=>setCompareIds(ids=>e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/><span><strong>{r.name}</strong><small>{displayDate(r.createdAt)} · {r.horizon} months · {r.currency}</small></span><b>{runway(r)} mo</b></label>)}</div>{more()}<button className="btn primary" disabled={busy||compareIds.length<2} onClick={compareRuns}>{busy?<Loader2 className="spin" size={15}/>:null}Compare selected forecasts</button></>}</section>{comparison.length>0&&<ComparisonTable runs={comparison}/>}</>}
 {page==='stress'&&<><PageHeading title="Stress test" description="Check how a saved forecast responds to lower income or higher spending."/><section className="panel stress-form">{pageLoading?<Loading/>:history.length?<><label className="field"><span>Base forecast</span><select value={stressId} onChange={e=>setStressId(e.target.value)}>{history.map(r=><option key={r.id} value={r.id}>{r.name} · {displayDate(r.createdAt)}</option>)}</select></label><ul><li>Starting monthly income reduced by 30%</li><li>Monthly spending increased by 20%</li><li>Funding delayed three months, if included</li></ul><p>Each test uses the original seed, simulation count and forecast period. Results are saved in History.</p><button className="btn primary" disabled={busy||!stressId} onClick={runStress}>{busy?<Loader2 className="spin" size={15}/>:null}Run stress test <ArrowRight size={15}/></button>{more()}</>:<Empty title="Create a base forecast first" action={<a className="btn primary" href={url('/forecast')}>New forecast</a>}>Stress tests use the inputs from one of your saved forecasts.</Empty>}</section>{stressResults.length>0&&<ComparisonTable runs={stressResults}/>}</>}
 {page==='activity'&&<><PageHeading title="Activity" description="Saved changes and forecast runs across your account."/><section className="panel">{pageLoading?<Loading/>:events.length?<div className="activity-list">{events.map(event=><div key={event.id}><span className="activity-dot"/><div><strong>{event.summary}</strong><small>{displayDate(event.createdAt)}</small></div><a className="text-link" href={event.action.startsWith('decision')?url('/decisions/'+event.entityId,event.projectId||undefined):event.action.startsWith('forecast')?url('/reports/'+event.entityId,event.projectId||undefined):event.action.startsWith('plan')?url('/plans/'+event.entityId,event.projectId||undefined):event.action.startsWith('project')?url('/projects',event.projectId||undefined):url('/settings')}>View <ArrowUpRight size={14}/></a></div>)}</div>:<Empty title="No activity recorded yet">New plans, forecasts and account changes will appear here.</Empty>}{more()}</section></>}
 {page==='settings'&&<><PageHeading title="Account settings" description="Manage your profile, default settings and data."/><div className="settings-grid"><AccountForm key={workspace.profile.displayName+workspace.profile.currency+workspace.profile.horizon} profile={workspace.profile} email={workspace.user.email} busy={busy} onSave={input=>act(async()=>{await request('profile','PATCH',input);await reload();flash('Account settings saved.');})}/><div><section className="panel settings-section"><h2>Data export</h2><p>Download financial records, full forecast results, revision history and activity. Pause edits during export. This file is for offline review and has no automatic restore workflow.</p><button className="btn" disabled={busy} onClick={()=>act(async()=>{const tables:Record<string,unknown[]>={};
let cursor:{section:number;after:number}|null={section:0,after:0};
while(cursor){
 const page:{table:string;rows:unknown[];next:{section:number;after:number}|null}=await request('export-page?section='+cursor.section+'&after='+cursor.after);
 (tables[page.table]??=[]).push(...page.rows);
 cursor=page.next;
}
download('kepler-account-export.json',JSON.stringify({version:4,tables}));flash('Account data exported.');})}><Download size={15}/>Export account data</button></section><section className="panel settings-section ws-danger"><h2>Delete workspace data</h2><p>Permanently erase all your KEPLER projects and financial records from the active database. Hosting backups follow the provider’s retention policy.</p><button className="btn" disabled={busy} onClick={()=>act(async()=>{const confirmation=window.prompt('Type DELETE MY WORKSPACE to permanently erase your records.');if(confirmation!=='DELETE MY WORKSPACE')return;await request('erase-workspace','POST',{confirmation});settingsSignOut.current?.requestSubmit();})}>Delete my workspace data</button></section><section className="panel settings-section"><h2>Delete account permanently</h2><p>This deletes your sign-in, projects and financial records. Export your records first. Hosting backups expire under the provider’s retention policy.</p>
{query.get('deletion')==='failed'&&<p role="alert">Deletion was not authorized. Check your current password and confirmation.</p>}
<form method="post" action="/api/account?action=delete"><label className="field">Current password<input type="password" autoComplete="current-password" name="password" required maxLength={128}/></label>
<label className="field">Type DELETE MY ACCOUNT<input name="confirmation" autoComplete="off" pattern="DELETE MY ACCOUNT" required/></label>
<button type="submit" className="btn">Permanently delete account</button></form></section><section className="panel settings-section"><h2>Sign-in and session</h2><p>Sign in with your KEPLER email and password.</p><form ref={settingsSignOut} method="post" action="/api/account?action=logout"><button className="btn" type="submit"><LogOut size={15}/>Sign out</button></form></section></div></div></>}
 </>}
 </WorkspaceShell>
 {projectDialog&&<Modal title={projectDialog==='new'?'New project':'Edit project'} onClose={()=>setProjectDialog(null)}>{error&&<p className="inline-error" role="alert">{error}</p>}<ProjectForm initial={projectDialog==='new'?undefined:projectDialog} defaultCurrency={workspace?.profile.currency||'USD'} busy={busy} onSave={input=>act(async()=>{const editing=projectDialog!=='new';await request('projects'+(editing?'/'+projectDialog.id:''),editing?'PATCH':'POST',input);setProjectDialog(null);await reload();flash(editing?'Project updated.':'Project created.');})}/></Modal>}
 {notice&&<div className="toast" role="status"><Check size={16}/>{notice}</div>}
 </>;
}
const currencyNames = new Intl.DisplayNames(['en'], {type:'currency'});

function ProjectForm({initial,defaultCurrency,busy,onSave}:{initial?:Project;defaultCurrency:Currency;busy:boolean;onSave:(value:{name:string;currency:Currency;description:string})=>void}){const[name,setName]=useState(initial?.name||''),[currency,setCurrency]=useState<Currency>(initial?.currency||defaultCurrency),[description,setDescription]=useState(initial?.description||'');return <form className="project-form" onSubmit={e=>{e.preventDefault();onSave({name,currency,description});}}><fieldset disabled={busy}><label className="field"><span>Company or project name</span><input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Company name"/></label><label className="field"><span>Currency</span><select value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c} value={c}>{c} · {currencyNames.of(c)}</option>)}</select><small>Currency cannot be changed after plans or forecasts have been saved. Amounts are not converted.</small></label><label className="field"><span>Description (optional)</span><textarea maxLength={1000} rows={3} value={description} onChange={e=>setDescription(e.target.value)}/></label><button className="btn primary" type="submit">{busy?<Loader2 className="spin" size={15}/>:null}{initial?'Save project':'Create project'}</button></fieldset></form>;}
function AccountForm({profile,email,busy,onSave}:{profile:Profile;email:string;busy:boolean;onSave:(value:{displayName:string;currency:Currency;horizon:number})=>void}){const[name,setName]=useState(profile.displayName),[currency,setCurrency]=useState(profile.currency),[horizon,setHorizon]=useState(profile.horizon);return <form className="panel account-form" onSubmit={e=>{e.preventDefault();onSave({displayName:name,currency,horizon});}}><fieldset disabled={busy}><h2>Profile and defaults</h2><label className="field"><span>Display name</span><input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label className="field"><span>Sign-in email</span><input readOnly value={email}/><small>Provided by your sign-in account.</small></label><label className="field"><span>Default currency for new projects</span><select value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c} value={c}>{c} · {currencyNames.of(c)}</option>)}</select></label><label className="field"><span>Default forecast period</span><select value={horizon} onChange={e=>setHorizon(+e.target.value)}>{[12,24,36].map(v=><option key={v} value={v}>{v} months</option>)}</select></label><button className="btn primary" type="submit">Save settings</button></fieldset></form>;}
function ComparisonTable({runs}:{runs:Run[]}){return <section className="panel comparison"><h2>Results</h2><div className="table-wrap"><table><thead><tr><th>Measure</th>{runs.map(r=><th key={r.id}><a href={`/reports/${r.id}?project=${r.projectId}`}>{r.name} ↗</a></th>)}</tr></thead><tbody>{[['Forecast period',...runs.map(r=>`${r.horizon} months`)],['Cash runway',...runs.map(r=>`${runway(r)} months`)],['Chance of running out',...runs.map(r=>pct(1-r.result.survival))],['Median ending cash',...runs.map(r=>money(r.result.bands.at(-1)!.p50,r.currency))],['Reserve breach risk',...runs.map(r=>pct(r.result.breach))],['Starting cash',...runs.map(r=>money(r.params.cash,r.currency))],['Monthly income',...runs.map(r=>money(r.params.revenue,r.currency))],['Monthly spending',...runs.map(r=>money(r.params.cost,r.currency))]].map(row=><tr key={row[0]}>{row.map((value,i)=><td key={i}>{value}</td>)}</tr>)}</tbody></table></div></section>;}
