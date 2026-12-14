// Run against a stopped local Worker with a migrated, populated D1 database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [sourcePath, outputDirectory] = process.argv.slice(2);
if (!sourcePath || !outputDirectory) throw Error('Usage: node scripts/verify-cash-restore.mjs <D1 sqlite file or state directory> <new output directory>');
const files = statSync(sourcePath).isDirectory()
  ? readdirSync(sourcePath, {recursive:true}).filter(name=>name.endsWith('.sqlite')).map(name=>path.join(sourcePath,name))
  : [sourcePath];
const sources = files.filter(file=>{
  const db=new DatabaseSync(file,{readOnly:true});
  try { return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name='hiring_decisions'").get()); }
  finally { db.close(); }
});
if(sources.length!==1) throw Error('Choose a single test state containing the KEPLER project database.');
if(existsSync(outputDirectory)) throw Error('Choose a new output directory for this recovery drill.');
mkdirSync(outputDirectory,{recursive:true});
const snapshot = path.join(outputDirectory,'backup.sqlite');
const restored = path.join(outputDirectory,'restored.sqlite');
const quote = name => '"'+name.replaceAll('"','""')+'"';
function summary(db) {
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  const schema = db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  const hash = createHash('sha256').update(JSON.stringify(schema));
  const counts = {};
  for(const {name} of schema.filter(row=>row.type==='table')) {
    const fields=db.prepare('PRAGMA table_info('+quote(name)+')').all().map(col=>quote(col.name)).join(',');
    let n=0;
    const statement = db.prepare('SELECT '+fields+' FROM '+quote(name)+' ORDER BY '+fields);
    for(const row of statement.iterate()) {
      hash.update(JSON.stringify(row)).update('\n');
      n++;
    }
    counts[name]=n;
  }
  return {digest:hash.digest('hex'),counts};
}
const source = new DatabaseSync(sources[0],{readOnly:true});
const expected = summary(source);
source.prepare('VACUUM INTO ?').run(snapshot);
source.close();
const copy = new DatabaseSync(snapshot,{readOnly:true});
copy.prepare('VACUUM INTO ?').run(restored);
copy.close();
const result = new DatabaseSync(restored,{readOnly:true});
try {
  assert.deepEqual(summary(result),expected);
  assert.ok(expected.counts.hiring_decisions && expected.counts.project_cash_revisions && expected.counts.decision_revisions,'Populate decisions and a project ledger before this drill.');
  assert.ok(result.prepare("SELECT 1 FROM decision_revisions WHERE json_extract(snapshot,'$.correction') IS NOT NULL LIMIT 1").get(),'Record a correction before this drill.');
  console.log('Restore verified: identical schema and data, foreign keys and integrity checks passed.');
  console.log(JSON.stringify(expected.counts));
} finally { result.close(); }
