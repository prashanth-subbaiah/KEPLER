import { cookies } from 'next/headers';
import { env } from 'cloudflare:workers';

export type KeplerUser = {userId:string; displayName:string; email:string; fullName:null};
export const sessionCookie = 'kepler_session';
export const hex = (bytes:ArrayBuffer) => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
export const digest = async (value:string) => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));

export async function currentUser():Promise<KeplerUser|null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const account = await env.DB!.prepare(
    'SELECT a.id,a.email FROM kepler_sessions s JOIN kepler_accounts a ON a.id=s.account_id WHERE s.digest=? AND expires>?'
  ).bind(await digest(token),Date.now()).first<{id:string,email:string}>();
  return account ? {userId:account.id,displayName:account.email,email:account.email,fullName:null} : null;
}
