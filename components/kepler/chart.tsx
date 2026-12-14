'use client';

import { useEffect, useRef, useState } from 'react';
import { money, type Currency } from '../../lib/domain';
import type { Band, Result } from '../../lib/engine.js';
import './cash-chart.css';

export default function CashChart({result, currency}:{result:Result; currency:Currency}) {
  const [selectedMonth, setSelectedMonth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(720);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.max(220, Math.round(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const {bands, params} = result;
  const height = width < 500 ? 220 : 280;
  const left = width < 500 ? 58 : 80;
  const right = width - 18;
  const top = 18;
  const bottom = height - 32;
  const max = Math.max(params.cash, params.threshold, 1, ...bands.map(b => b.p90)) * 1.1;
  const x = (month:number) => left + month / params.months * (right - left);
  const y = (amount:number) => bottom - amount / max * (bottom - top);
  const points = (series:Band[], key:'p10'|'p50'|'p90') =>
    series.map(b => x(b.month) + ',' + y(b[key])).join(' ');
  const point = bands[Math.min(hover ?? selectedMonth, bands.length - 1)];
  const selectFromPointer = (clientX:number) => {
    const bounds = svg.current?.getBoundingClientRect();
    if (!bounds || !bounds.width) return 0;
    return Math.max(0, Math.min(params.months, Math.round(
      ((clientX - bounds.left) / bounds.width * width - left) / (right - left) * params.months
    )));
  };
  const ticks = width < 480 ? 2 : 4;
  const period = point.month === 0 ? 'Opening balance' : 'Month ' + point.month;

  return <section className="forecast-plot" aria-label="Cash forecast chart">
    <svg ref={svg} viewBox={`0 0 ${width} ${height}`} height={height} role="img"
      aria-label={`Median ending cash ${money(bands[bands.length-1].p50,currency)} after ${params.months} months.`}
      onPointerMove={event => { if(event.pointerType === 'mouse') setHover(selectFromPointer(event.clientX)); }}
      onPointerLeave={() => setHover(null)}
      onPointerUp={event => setSelectedMonth(selectFromPointer(event.clientX))}>
      {[0,1,2,3,4].map(i => <g key={i}>
        <line x1={left} x2={right} y1={y(max*i/4)} y2={y(max*i/4)} className="plot-grid"/>
        <text x={left-7} y={y(max*i/4)+4} textAnchor="end">{money(max*i/4,currency,true)}</text>
      </g>)}
      <polygon points={points(bands,'p90')+' '+points([...bands].reverse(),'p10')} className="plot-band"/>
      <polyline points={points(bands,'p50')} className="plot-median"/>
      {params.threshold>0 && <line x1={left} x2={right} y1={y(params.threshold)} y2={y(params.threshold)} className="plot-reserve"/>}
      {Array.from({length:ticks+1},(_,i) => <text key={i} x={x(params.months*i/ticks)} y={height-8}
        textAnchor={i===ticks?'end':'middle'}>{i===0?'Start':'Month '+params.months*i/ticks}</text>)}
      <line x1={x(point.month)} x2={x(point.month)} y1={top} y2={bottom} className="plot-guide"/>
      <circle cx={x(point.month)} cy={y(point.p50)} r={5} className="plot-point"/>
    </svg>
    <div className="plot-legend"><span>Median cash</span><span>Middle 80% of outcomes</span>{params.threshold>0&&<span>Cash reserve</span>}</div>
    <div className="plot-inspector"><label>Inspect forecast month
      <select value={Math.min(selectedMonth,bands.length-1)} onChange={event=>{setHover(null);setSelectedMonth(+event.target.value);}}>
        {bands.map(band=><option key={band.month} value={band.month}>{band.month===0?'Opening balance':'Month '+band.month}</option>)}
      </select></label>
      <div aria-live={hover===null?'polite':'off'}><strong>{money(point.p50,currency)}</strong><span>{period} median · range {money(point.p10,currency)} to {money(point.p90,currency)}</span></div>
    </div>
  </section>;
}
