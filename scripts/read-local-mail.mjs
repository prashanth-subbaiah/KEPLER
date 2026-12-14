import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { createInterface } from 'node:readline/promises';
let [address, purpose, state = '.wrangler/state'] = process.argv.slice(2);
if (!address && process.stdin.isTTY) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try { address = await terminal.question('Workspace email address: '); }
  finally { terminal.close(); }
}
if (!address || (purpose && !['verify', 'reset'].includes(purpose))) {
  console.error('Usage: node scripts/read-local-mail.mjs <email> [verify|reset] [state-directory]');
  process.exit(2);
}
const files = existsSync(state) ? readdirSync(state, { recursive: true }).filter(name => name.endsWith('.sqlite')) : [];
for (const file of files) {
  const db = new DatabaseSync(path.join(state, file), { readOnly: true });
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kepler_local_mail'").get()) continue;
    const mail = db.prepare('SELECT code FROM kepler_local_mail WHERE email=? AND (? IS NULL OR purpose=?) AND expires>? ORDER BY expires DESC LIMIT 1')
      .get(address.trim().toLowerCase(), purpose ?? null, purpose ?? null, Date.now());
    if (mail) { console.log(mail.code); process.exitCode = 0; break; }
  } finally { db.close(); }
}
if (process.exitCode !== 0) {
  console.error('No current development message. Request a new code on the local KEPLER server.');
  process.exitCode = 1;
}
