import { NextRequest, NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import { digest, hex, sessionCookie } from '../../auth';
import { deliverCode, usesLocalMailbox, type CodePurpose } from '../../email-delivery';
import { eraseAccount } from '../../../lib/server/account';
import { safeReturnPath } from '../../../lib/return-path';

const actions = new Set(['register', 'recover', 'login', 'verify', 'reset']);
const encoder = new TextEncoder();
const flowCookie = 'kepler_flow_email';
const tenMinutes = 600_000;
const sessionSeconds = 7 * 24 * 3600;

async function verifier(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: encoder.encode(salt),
  }, key, 256));
}

async function readForm(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return new Response(null, { status: 415 });
  }
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const decoder = new TextDecoder();
  let body = '', size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4096) { await reader.cancel(); return new Response(null, { status: 413 }); }
      body += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return new URLSearchParams(body + decoder.decode());
}

async function allowed(email: string, action: string, now: number) {
  const window = 900000;
  const bucket = await digest([email, action, Math.floor(now / window)].join(':'));
  const db = env.DB!;
  const [, , , result] = await db.batch<{attempts:number}>([
    db.prepare('DELETE FROM kepler_auth_limits WHERE expires <= ?').bind(now),
    db.prepare('DELETE FROM kepler_sessions WHERE expires <= ?').bind(now),
    db.prepare('DELETE FROM kepler_email_codes WHERE expires <= ?').bind(now),
    db.prepare('INSERT INTO kepler_auth_limits VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts')
      .bind(bucket, now + window),
  ]);
  return Number(result.results[0]?.attempts) <= 10;
}

async function sendChallenge(email: string, purpose: CodePurpose, local: boolean, now: number) {
  if (!local && (!env.RESEND_API_KEY || !env.KEPLER_MAIL_FROM)) return false;
  const db = env.DB!;
  const account = await db.prepare('SELECT verified FROM kepler_accounts WHERE email=?').bind(email).first<{ verified: number }>();
  if (purpose === 'verify' ? !!account?.verified : !account) return true;

  const entropy = crypto.getRandomValues(new Uint32Array(1))[0];
  const code = String(entropy % 100_000_000).padStart(8, '0');
  const hashed = await digest([email, purpose, code].join(':'));
  const expires = now + tenMinutes;
  await db.prepare('INSERT OR REPLACE INTO kepler_email_codes VALUES (?, ?, ?, ?)').bind(email, purpose, hashed, expires).run();
  const sent = await deliverCode(email, purpose, code, local, expires);
  if (!sent) {
    await db.prepare('DELETE FROM kepler_email_codes WHERE email=? AND purpose=? AND digest=?').bind(email, purpose, hashed).run();
  }
  return sent;
}

async function completeChallenge(email: string, purpose: CodePurpose, password: string, code: string) {
  const hashed = await digest([email, purpose, code.trim().toLowerCase()].join(':'));
  const db = env.DB!;
  const proof = [email, purpose, hashed, Date.now()];
  const valid = 'EXISTS (SELECT 1 FROM kepler_email_codes WHERE email=? AND purpose=? AND digest=? AND expires>?)';
  if (!(await db.prepare('SELECT 1 WHERE ' + valid).bind(...proof).first())) return null;

  const salt = crypto.randomUUID();
  const value = await verifier(password, salt);
  proof[3] = Date.now();
  const save = purpose === 'verify'
    ? db.prepare('INSERT INTO kepler_accounts(id,email,salt,verifier,verified) SELECT ?,?,?,?,1 WHERE ' + valid +
        ' ON CONFLICT(email) DO UPDATE SET salt=excluded.salt,verifier=excluded.verifier,verified=1 WHERE verified=0 RETURNING id')
      .bind(crypto.randomUUID(), email, salt, value, ...proof)
    : db.prepare('UPDATE kepler_accounts SET salt=?,verifier=?,verified=1 WHERE email=? AND ' + valid + ' RETURNING id')
      .bind(salt, value, email, ...proof);
  const [saved] = await db.batch<{id:string}>([
    save,
    db.prepare('DELETE FROM kepler_sessions WHERE account_id=(SELECT id FROM kepler_accounts WHERE email=?) AND ' + valid)
      .bind(email, ...proof),
    db.prepare('DELETE FROM kepler_email_codes WHERE email=? AND ' + valid).bind(email, ...proof),
  ]);
  return saved.results[0]?.id;
}

export async function POST(req: NextRequest) {
  const url = req.nextUrl;
  if (req.headers.get('origin') !== url.origin) return new Response('Origin mismatch', { status: 403 });
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, url), 303);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  };
  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: url.protocol === 'https:', path: '/' };
  const db = env.DB!;
  const action = url.searchParams.get('action');
  if (action === 'logout') {
    const token = req.cookies.get(sessionCookie)?.value;
    if (token) await db.prepare('DELETE FROM kepler_sessions WHERE digest=?').bind(await digest(token)).run();
    const response = redirect('/login');
    response.cookies.delete(sessionCookie);
    response.cookies.delete(flowCookie);
    return response;
  }
  if (action === 'delete') {
    const form=await readForm(req);
    if(form instanceof Response)return form;
    const denied=()=>redirect('/settings?deletion=failed');
    const session=await digest(req.cookies.get(sessionCookie)?.value??'');
    const account=await db.prepare('SELECT a.id,a.email,a.verifier,a.salt FROM kepler_sessions s JOIN kepler_accounts a ON a.id=s.account_id WHERE s.digest=? AND s.expires>?')
      .bind(session,Date.now()).first<{id:string;email:string;verifier:string;salt:string}>();
    if(!account || form.get('confirmation')!=='DELETE MY ACCOUNT')return denied();
    const password=form.get('password')??'';
    if(password.length>128 || !await allowed(account.email,'delete',Date.now()) ||
       await verifier(password,account.salt)!==account.verifier)return denied();
    if(!await eraseAccount(account.id,account.email,account.verifier,session))return denied();
    const response=redirect('/login?deleted=1');
    response.cookies.delete(sessionCookie);
    response.cookies.delete(flowCookie);
    return response;
  }
  if (!action || !actions.has(action)) return new Response(null, { status: 404 });
  const form = await readForm(req);
  if (form instanceof Response) return form;
  const email = (form.get('email') ?? '').trim().toLowerCase();
  const password = form.get('password') ?? '';
  const next = safeReturnPath(form.get('next'));
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
  function accountPage(mode: string, message?: Record<string, string>) {
    const params = new URLSearchParams(message);
    if (mode !== 'login') params.set('mode', mode);
    if (next !== '/overview') params.set('next', next);
    const response = redirect('/login' + (params.size ? '?' + params : ''));
    if (validEmail) response.cookies.set(flowCookie, email, { ...cookieOptions, maxAge: 900 });
    return response;
  }

  if (!validEmail) return accountPage(action, { error: 'email' });
  const now = Date.now();
  if (!await allowed(email, action, now)) return accountPage(action, { error: 'limit' });

  if (action === 'register' || action === 'recover') {
    const purpose = action === 'register' ? 'verify' : 'reset';
    const local = usesLocalMailbox(url.hostname, req.headers.get('x-kepler-dev-mail'));
    if (!await sendChallenge(email, purpose, local, now)) return accountPage(action, { error: 'mail' });
    return accountPage(purpose, local ? { delivery: 'local' } : {});
  }
  if (password.length < 12 || password.length > 128) return accountPage(action, { error: 'password' });

  let id: string;
  if (action === 'verify' || action === 'reset') {
    const completed = await completeChallenge(email, action, password, form.get('code') ?? '');
    if (!completed) return accountPage(action, { error: 'code' });
    if (action === 'reset') return accountPage('login', { done: '1' });
    id = completed;
  } else {
    const row = await db.prepare('SELECT id,salt,verifier FROM kepler_accounts WHERE email=? AND verified=1')
      .bind(email).first<{ id: string, salt: string, verifier: string }>();
    const candidate = await verifier(password, row?.salt ?? 'invalid-account');
    if (!row || candidate !== row.verifier) return accountPage(action, { error: 'credentials' });
    id = row.id;
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  await db.prepare('INSERT INTO kepler_sessions VALUES(?,?,?)').bind(await digest(token), id, now + sessionSeconds * 1000).run();
  const response = redirect(next);
  response.cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: sessionSeconds });
  response.cookies.delete(flowCookie);
  return response;
}
