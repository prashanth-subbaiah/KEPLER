import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export const testEmail = () => randomUUID()+'@example.test';
function mailboxPath(port,email) {
  assert.match(email,/^[\da-f-]+@example\.test$/i);
  const dir=join('.sites-runtime','test-mail',String(port));
  return {dir,file:join(dir,createHash('sha256').update(email).digest('hex')+'.txt')};
}

// This transport exists only on the loopback Miniflare test server.
// The production Worker still sends its ordinary provider request.
export function testMailTransport(port) {
  return async request => {
    if(request.url!=='https://api.resend.com/emails' || request.method!=='POST')
      return new Response('External requests are disabled for this test server',{status:403});
    assert.equal(request.headers.get('authorization'),'Bearer fixture-key');
    const mail=await request.json();
    assert.equal(mail.to.length,1);
    const {dir,file}=mailboxPath(port,mail.to[0]);
    await mkdir(dir,{recursive:true});
    await writeFile(file,mail.text,{mode:0o600});
    return Response.json({id:randomUUID()});
  };
}

export async function readCode(base,email) {
  const {port,hostname}=new URL(base);
  assert.ok(['127.0.0.1','localhost'].includes(hostname));
  const {file}=mailboxPath(port,email);
  const body=await readFile(file,'utf8');
  await unlink(file);
  const match=body.match(/Your KEPLER code is ([a-f0-9]+)\./i);
  assert.ok(match,'Verification email should contain a code');
  return match[1];
}

export function postAccount(base,action,params) {
  const {origin,hostname}=new URL(base);
  assert.ok(['127.0.0.1','localhost'].includes(hostname));
  return fetch(origin+'/api/account?action='+action,{method:'POST',headers:{origin},body:new URLSearchParams(params),redirect:'manual'});
}

export async function loginCookie(base,email,password) {
  const response=await postAccount(base,'login',{email,password});
  const cookies=response.headers.getSetCookie();
  const cookie=cookies.find(value=>value.startsWith('kepler_session='));
  assert.ok(cookie,'Expected a session cookie from verified account sign-in');
  return cookie.split(';')[0];
}

export async function createAccount(base) {
  const email=testEmail(),password=randomUUID();
  const sent=await postAccount(base,'register',{email});
  assert.equal(sent.status,303);
  const code=await readCode(base,email);
  const verified=await postAccount(base,'verify',{email,code,password});
  assert.equal(verified.status,303);
  return {email,password,cookie:await loginCookie(base,email,password)};
}

export async function signInBrowser(page,base) {
  const {cookie}=await createAccount(base);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:base,httpOnly:true,sameSite:'Lax'}]);
}
