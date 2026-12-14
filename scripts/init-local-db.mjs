import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import './sites-env.mjs';

// Older local installations applied the SQL files directly, without a migration journal.
// Identify a complete historical schema before applying the remaining tracked migrations.
const state = process.argv[2] || '.wrangler/state';
const config = 'dist/server/wrangler.json';
if (!existsSync(config)) throw new Error('Run npm run build before initializing local D1.');
const files = readdirSync('drizzle').filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
const schema = "SELECT name, sql FROM sqlite_master WHERE type IN ('table','index','trigger') AND sql IS NOT NULL ORDER BY name";
const signatures = rows => Object.fromEntries(rows.map(row => [row.name, row.sql.trim()]));
const reference = new DatabaseSync(':memory:');
const versions = [{}];
for (const name of files) {
  reference.exec(readFileSync('drizzle/' + name, 'utf8'));
  versions.push(signatures(reference.prepare(schema).all()));
}
reference.close();
function execute(args) {
  const run = spawnSync(process.execPath, ['./node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB',
    '--local', '--config', config, '--persist-to', state, '--json', ...args], { encoding: 'utf8' });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(run.stderr || run.stdout || 'Local D1 command failed.');
  return JSON.parse(run.stdout);
}
const local = signatures(execute(['--command', schema])[0].results);
const names = Object.keys(versions.at(-1));
const version = versions.findIndex(expected => names.every(name => local[name] === expected[name]));
if (version < 0) throw new Error('Local schema differs from the tracked migrations. Inspect the database before upgrading.');
for (const name of files.slice(version)) {
  execute(['--file', 'drizzle/' + name]);
  console.log('Applied ' + name);
}
console.log('Local D1 is ready.');
