import { env } from 'cloudflare:workers';
import { fail } from './data';

const owned = 'owner = ?';
const project = 'project_id IN (SELECT id FROM projects WHERE owner = ?)';
const decision = 'decision_id IN (SELECT id FROM hiring_decisions WHERE owner = ?)';
const sections = [
  ['decision_actuals', decision], ['decision_revisions', owned],
  ['project_cash_revisions', project], ['cash_calendars', project],
  ['hiring_decisions', owned], ['activities', owned], ['scenarios', owned],
  ['simulation_runs', owned], ['projects', owned], ['profiles', owned], ['project_hire_commitments', project],
] as const;

export async function exportPage(owner: string, section: number, after: number) {
  if (!Number.isSafeInteger(section) || !sections[section] || !Number.isSafeInteger(after) || after < 0)
    return fail(400, 'Invalid export cursor.');
  const [table, filter] = sections[section];
  const { results } = await env.DB!.prepare(
    'SELECT rowid AS cursor, * FROM ' + table + ' WHERE ' + filter + ' AND rowid > ? ORDER BY rowid LIMIT 5'
  ).bind(owner, after).all();
  const next = results.length === 5 ? {section, after: Number(results[4].cursor)} :
    section + 1 < sections.length ? {section: section + 1, after: 0} : null;
  return { table, rows: results.map(({cursor, owner, ...row}) => row), next };
}

function workspaceRemovals(owner: string, guard = '', proof: (string|number)[] = []) {
  const db = env.DB!;
  return [sections[sections.length-1], ...sections.slice(0,-1)].map(([table, filter]) =>
    db.prepare('DELETE FROM ' + table + ' WHERE ' + filter + guard).bind(owner,...proof));
}
export async function eraseWorkspace(owner: string) {
  await env.DB!.batch([...workspaceRemovals(owner), env.DB!.prepare('DELETE FROM kepler_sessions WHERE account_id = ?').bind(owner)]);
  return { erased: true };
}

export async function eraseAccount(id:string, email:string, verifier:string, session:string) {
  const db=env.DB!;
  const localMail=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kepler_local_mail'").first();
  const guard=' AND EXISTS (SELECT 1 FROM kepler_accounts a JOIN kepler_sessions s ON s.account_id=a.id WHERE a.id=? AND a.verifier=? AND s.digest=? AND s.expires>?)';
  const proof=[id,verifier,session,Date.now()];
  const results=await db.batch<{id:string}>([
    ...workspaceRemovals(id,guard,proof),
    ...[...(localMail?['kepler_local_mail']:[]),'kepler_email_codes'].map(table=>
      db.prepare('DELETE FROM '+table+' WHERE email=?'+guard).bind(email,...proof)),
    // The account foreign key cascades to every session in this same transaction.
    db.prepare('DELETE FROM kepler_accounts WHERE id=?'+guard+' RETURNING id').bind(id,...proof),
  ]);
  return results.at(-1)?.results[0]?.id===id;
}
