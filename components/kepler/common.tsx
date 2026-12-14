'use client';
import { useEffect,useId,useRef,type ReactNode } from 'react';
import { X,Loader2 } from 'lucide-react';
import type { Params } from '../../lib/engine.js';
export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/v3/' + path, {
      method,
      headers: body === undefined ? undefined : {'Content-Type':'application/json'},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Error('Connection interrupted. Reconnect and check your workspace before retrying.');
  }
  if (response.status === 401) throw Error('Your session expired. Sign in again to continue.');
  const data = await response.json().catch(() => { throw Error('The server returned an unexpected response. Please retry.'); });
  if (!response.ok) {
    const error = data && typeof data === 'object' && 'error' in data ? data.error : null;
    throw Error(typeof error === 'string' ? error : 'The request failed.');
  }
  return data as T;
}
export function download(name:string,contents:string,type='application/json'){const url=URL.createObjectURL(new Blob([contents],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export const displayDate=(value:string)=>new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
export function PageHeading({title,description,actions}:{title:string;description?:string;actions?:ReactNode}){return <div className="page-heading"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="heading-actions">{actions}</div>}</div>;}
export function Empty({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}){return <div className="empty"><div className="empty-symbol">—</div><h2>{title}</h2><p>{children}</p>{action}</div>;}
export function Loading(){return <div className="loading" role="status"><Loader2 size={18} className="spin"/> Loading workspace…</div>;}
export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){const titleId=useId();const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{ref.current?.showModal();},[]);return <dialog aria-labelledby={titleId} ref={ref} onCancel={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}><div className="modal-heading"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>{children}</dialog>;}
export function NumericField({label,description,value,onChange,min=0,max=1e9,suffix}:{label:string;description?:string;value:number;onChange:(value:number)=>void;min?:number;max?:number;suffix?:string}){return <label className="field"><span>{label}</span><div className="number-input"><input type="number" required step="any" inputMode="decimal" min={min} max={max} value={Number.isNaN(value)?'':value} onChange={e=>onChange(e.target.value===''?NaN:Number(e.target.value))}/>{suffix&&<b>{suffix}</b>}</div>{description&&<small>{description}</small>}</label>;}
export function cleanParams(params:Params){return Object.fromEntries(Object.entries(params).map(([key,value])=>[key,Number(value)])) as Params;}
