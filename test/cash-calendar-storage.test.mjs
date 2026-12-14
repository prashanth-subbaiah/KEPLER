import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

test('calendar reporting currency stays aligned with its project before and after its first save',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec("CREATE TABLE projects (id TEXT PRIMARY KEY,currency TEXT, archived INTEGER); INSERT INTO projects VALUES ('test','USD',0)");
    db.exec(readFileSync(new URL('../drizzle/0005_cash_calendars.sql',import.meta.url),'utf8'));
    const insert=db.prepare("INSERT INTO cash_calendars VALUES ('test',?,1,'{}')");
    assert.throws(()=>insert.run('INR'),/currency/);
    insert.run('USD');
    assert.throws(()=>db.exec("UPDATE projects SET currency='INR'"),/currency/);
    db.exec("UPDATE projects SET archived=1");
    assert.throws(()=>db.exec("UPDATE cash_calendars SET version=2"),/archive/);
    assert.equal(db.prepare('SELECT version FROM cash_calendars').get().version,1);
  } finally {db.close();}
});

