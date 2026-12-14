'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import {
  Activity, ArrowLeftRight, BookOpen, CalendarDays, ChartNoAxesCombined,
  ChevronDown, ChevronRight, CircleUserRound, Folder, FolderOpen, History,
  LayoutDashboard, LogOut, Menu, NotebookPen, Orbit, Settings, SlidersHorizontal,
  UsersRound, X,
} from 'lucide-react';
import type { Workspace } from '../../lib/domain';

const sections = [
  { label: 'Workspace', links: [
    { page: 'overview', label: 'Overview', icon: LayoutDashboard },
    { page: 'projects', label: 'Projects', icon: Folder },
    { page: 'activity', label: 'Activity', icon: Activity },
  ] },
  { label: 'Forecasts', links: [
    { page: 'forecast', label: 'New forecast', icon: ChartNoAxesCombined },
    { page: 'plans', label: 'Saved plans', icon: NotebookPen },
    { page: 'history', label: 'Forecast history', icon: History },
    { page: 'compare', label: 'Compare forecasts', icon: ArrowLeftRight },
    { page: 'stress', label: 'Stress test', icon: SlidersHorizontal },
  ] },
  { label: 'Decisions', links: [
    { page: 'decisions', label: 'Hiring decisions', icon: UsersRound },
    { page: 'calendar', label: 'Cash calendar', icon: CalendarDays },
  ] },
  { label: 'Resources', links: [
    { page: 'settings', label: 'Account settings', icon: Settings },
    { page: 'help', label: 'Help', icon: BookOpen },
  ] },
];

const detailPages:Record<string,string> = {
  reports: 'history', onboarding: 'projects', licenses: 'help', privacy: 'help',
};

function Brand({href}:{href:string}) {
  return <a className="ws-brand" href={href} aria-label="Kepler home">
    <Orbit aria-hidden="true" strokeWidth={1.6}/><span>KEPLER</span>
  </a>;
}

function Navigation({page, url, onNavigate}:{page:string;url:(path:string)=>string;onNavigate?:()=>void}) {
  return <nav className="ws-navigation" aria-label="Main navigation">
    {sections.map(section=><section key={section.label} aria-label={section.label}>
      <h2>{section.label}</h2>
      {section.links.map(({page:destination,label,icon:Icon})=>
        <a key={destination} href={url('/'+destination)} onClick={onNavigate}
          aria-current={destination===page?'page':destination===detailPages[page]?'location':undefined}>
          <Icon size={17} strokeWidth={1.7} aria-hidden="true"/>{label}
        </a>
      )}
    </section>)}
  </nav>;
}

type Props={
  page:string; workspace:Workspace|null; signedIn:boolean; children:ReactNode;
  url:(path:string)=>string; onProjectChange:(id:string)=>void;
};

export function WorkspaceShell({page,workspace,signedIn,children,url,onProjectChange}:Props){
  const drawer=useRef<HTMLDialogElement>(null);
  const menu=useRef<HTMLDetailsElement>(null);
  const section=sections.find(group=>group.links.some(item=>item.page===(detailPages[page]??page)));
  const title=sections.flatMap(group=>group.links).find(item=>item.page===page)?.label ??
    ({reports:'Forecast report',onboarding:'Set up project',privacy:'Data and privacy',licenses:'Software licenses'} as Record<string,string>)[page];

  useEffect(()=>{
    const closeOnOutside=(event:PointerEvent)=>{
      if(menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target))menu.current.open=false;
    };
    const closeOnEscape=(event:KeyboardEvent)=>{
      if(event.key==='Escape' && menu.current?.open){
        menu.current.open=false;
        menu.current.querySelector('summary')?.focus();
      }
    };
    const desktop=window.matchMedia('(min-width: 960px)');
    const closeDrawer=()=>{if(desktop.matches && drawer.current?.open)drawer.current.close();};
    desktop.addEventListener('change',closeDrawer);
    document.addEventListener('pointerdown',closeOnOutside);
    document.addEventListener('keydown',closeOnEscape);
    return ()=>{
      desktop.removeEventListener('change',closeDrawer);
      document.removeEventListener('pointerdown',closeOnOutside);
      document.removeEventListener('keydown',closeOnEscape);
    };
  },[]);

  const home=signedIn?url('/overview'):'/';
  return <div className={'ws-shell'+(signedIn?'':' ws-public')}>
    <a href="#workspace-main" className="ws-skip">Skip to content</a>
    {signedIn&&<>
      <aside className="ws-rail"><Brand href={home}/><Navigation page={page} url={url}/></aside>
      <dialog className="ws-drawer" ref={drawer} aria-label="Workspace menu"
        onClick={e=>{if(e.target===drawer.current)drawer.current.close();}}>
        <div className="ws-drawer-content"><div className="ws-drawer-head"><Brand href={home}/>
          <button aria-label="Close navigation" onClick={()=>drawer.current?.close()}><X/></button>
        </div><Navigation page={page} url={url} onNavigate={()=>drawer.current?.close()}/></div>
      </dialog>
    </>}
    <div className="ws-column">
      <header className="ws-header">
        {signedIn?<><button className="ws-nav-trigger" type="button" aria-label="Open navigation" aria-haspopup="dialog" onClick={()=>drawer.current?.showModal()}><Menu size={22}/></button>
          <div className="ws-location"><span>{section?.label??'Workspace'}</span><ChevronRight size={14} aria-hidden="true"/><strong>{title}</strong></div></>:<Brand href={home}/>}
        <div className="ws-utilities">
          {workspace&&<label className="ws-project"><FolderOpen size={16} aria-hidden="true"/>
            <select aria-label="Current project" value={workspace.project.id} onChange={e=>onProjectChange(e.target.value)}>
              {workspace.projects.filter(p=>!p.archived||p.id===workspace.project.id).map(p=><option key={p.id} value={p.id}>{p.name}{p.archived?' (archived)':''}</option>)}
            </select><ChevronDown size={13} aria-hidden="true"/>
          </label>}
          {signedIn?<details className="ws-account" ref={menu}>
            <summary aria-label="Account menu"><CircleUserRound size={22} aria-hidden="true"/></summary>
            <div><strong>{workspace?.profile.displayName??'Your account'}</strong>{workspace&&<small>{workspace.user.email}</small>}
              <a href={url('/settings')} onClick={()=>{if(menu.current)menu.current.open=false;}}><Settings size={15}/>Account settings</a>
              <form method="post" action="/api/account?action=logout"><button type="submit"><LogOut size={15}/>Sign out</button></form>
            </div>
          </details>:<a className="btn primary" href="/login">Sign in</a>}
        </div>
      </header>
      <main id="workspace-main" tabIndex={-1} className="app-main">{children}</main>
      <footer className="app-footer"><span>Kepler</span><div><a href="/help">Help</a><a href="/privacy">Privacy</a><a href="/licenses">Licenses</a></div></footer>
    </div>
  </div>;
}
