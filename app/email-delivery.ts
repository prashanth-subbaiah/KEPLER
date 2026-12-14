import { env } from 'cloudflare:workers';

export type CodePurpose = 'verify' | 'reset';

export function usesLocalMailbox(hostname: string, marker: string | null) {
  return __KEPLER_PORTABLE_DEV__ && marker === 'loopback' &&
    (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') &&
    !env.RESEND_API_KEY && !env.KEPLER_MAIL_FROM;
}

export async function deliverCode(email: string, purpose: CodePurpose, code: string, local: boolean, expires: number) {
  if (__KEPLER_PORTABLE_DEV__ && local) {
    const db = env.DB!;
    await db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS kepler_local_mail (email TEXT, purpose TEXT, code TEXT, expires INTEGER, PRIMARY KEY(email, purpose))'),
      db.prepare('DELETE FROM kepler_local_mail WHERE expires <= ?').bind(Date.now()),
      db.prepare('INSERT OR REPLACE INTO kepler_local_mail VALUES (?, ?, ?, ?)').bind(email, purpose, code, expires),
    ]);
    return true;
  }
  if (!env.RESEND_API_KEY || !env.KEPLER_MAIL_FROM) return false;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.KEPLER_MAIL_FROM,
      to: [email],
      subject: purpose === 'verify' ? 'Verify your KEPLER email' : 'Reset your KEPLER password',
      text: 'Your KEPLER code is ' + code + '. Enter it within 10 minutes. If you did not request this, ignore this email.',
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return Boolean(response?.ok);
}
