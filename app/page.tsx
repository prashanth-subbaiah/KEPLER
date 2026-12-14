import MobileNavigation from '../components/landing/mobile-navigation';
import { redirect } from 'next/navigation';
import { ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, Orbit, UsersRound } from 'lucide-react';
import { currentUser } from './auth';
import OrbitField from '../components/landing/orbit-field';
import ScenarioPreview from '../components/landing/scenario-preview';
import './landing.css';

export const dynamic = 'force-dynamic';
const workflows = [
  { title:'Forecast your runway', text:'Explore how growth, costs and funding change the cash you have left each month.', href:'/forecast', icon:ChartNoAxesCombined },
  { title:'Test a hiring decision', text:'Compare first-pay dates and see how much reserve survives a recurring offer.', href:'/demo', icon:UsersRound },
  { title:'Check the next payday', text:'Place collections and payments on a calendar to find cash gaps between monthly closes.', href:'/calendar', icon:CalendarDays },
];
export default async function Home(){
  if(await currentUser()) redirect('/overview');
  return <div className="launch"><a className="launch-skip" href="#main">Skip to content</a>
    <header className="launch-header"><div className="launch-width">
      <a className="launch-brand" href="/" aria-label="KEPLER home"><Orbit size={28} strokeWidth={1.6} aria-hidden="true"/>Kepler</a>
      <nav className="launch-nav" aria-label="Primary navigation"><a href="#workflows">Planning tools</a><a href="#case-study">Case study</a><a href="/help">Resources</a></nav>
      <div className="launch-actions"><a className="launch-signin" href="/login">Sign in</a><a className="launch-pill" href="/login?mode=register">Create account <i><ArrowUpRight size={17}/></i></a>
      <MobileNavigation/></div>
    </div></header>
    <main id="main"><section className="launch-hero"><OrbitField/><div className="launch-hero-inner launch-width"><div className="hero-copy">
      <h1>Know when your next hire fits.</h1><p>Plan your runway, test an offer and check payroll against the cash you actually have.</p>
      <div className="hero-actions"><a className="launch-pill" href="/demo">Try the hiring demo <i><ArrowRight size={18}/></i></a><a className="launch-pill" href="/login?mode=register">Start planning <i><ArrowUpRight size={18}/></i></a></div>
    </div></div></section>
    <section className="launch-metrics" aria-label="Planning capabilities"><div className="launch-width"><div><b>36 months</b><span>Maximum forecast horizon</span></div><div><b>20,000</b><span>Maximum paths per forecast</span></div><div><b>13 weeks</b><span>Dated cash calendar</span></div></div></section>
    <section id="workflows" className="launch-workflows launch-width"><h2>From cash forecast to payday.</h2>
      <div className="workflow-cards">{workflows.map(({title,text,href,icon:Icon})=><a href={href} key={href}><Icon aria-hidden="true" size={26}/><h3>{title}</h3><p>{text}</p><ArrowUpRight className="workflow-arr" size={21}/></a>)}</div>
    </section><ScenarioPreview/></main>
    <footer className="launch-footer"><div className="launch-width"><a className="launch-brand" href="/">Kepler</a><nav aria-label="Footer"><a href="/help">Help</a><a href="/privacy">Privacy</a><a href="/licenses">Licenses</a></nav></div></footer>
  </div>;
}
