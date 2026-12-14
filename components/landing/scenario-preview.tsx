'use client';
import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

const views = [
  { name:'Original offer', cost:'$20,000', cash:'$1,500,000', result:'Month 4', why:'The first start date that keeps the reserve intact in at least 90% of simulated paths.' },
  { name:'Higher payroll', cost:'$24,000', cash:'$1,500,000', result:'Month 7', why:'With payroll 20% higher, the first qualifying start moves three months later.' },
  { name:'After the close', cost:'$20,000', cash:'$1,400,000', result:'Month 6', why:'After the first month closes, the original offer qualifies in month six on the original timeline.' },
];

export default function ScenarioPreview(){
  const [index,setIndex]=useState(0);
  const item=views[index];
  return <section id="case-study" className="launch-case launch-width">
    <div><p className="launch-kicker">Fictional company · Sora Instruments</p><h2>When can we hire our first engineer?</h2>
    <p>Keep a $100,000 reserve through month 24. Compare the same offer before and after a change in cash.</p>
    <a className="launch-text-link" href="/demo">Open the full hiring demo <ArrowUpRight size={17}/></a></div>
    <div className="case-sheet"><div className="case-tabs" aria-label="Hiring scenario" role="group">{views.map((v,i)=><button key={v.name} type="button" aria-pressed={i===index} onClick={()=>setIndex(i)}>{v.name}</button>)}</div>
      <div aria-live="polite"><div className="case-numbers"><span>Opening cash<strong>{item.cash}</strong></span><span>Monthly offer<strong>{item.cost}</strong></span></div>
      <p>Earliest qualifying start</p><b className="case-result">{item.result}</b><p className="case-detail">{item.why}</p></div>
    </div>
  </section>;
}
