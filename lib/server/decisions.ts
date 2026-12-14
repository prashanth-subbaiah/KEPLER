import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../../db';
import { projects, activities, decisions, monthlyActuals, revisions, projectCashRevisions } from '../../db/schema';
import { analyzeHiring } from '../decision.js';
import { forecastVintage } from '../backtest.js';
import { idSchema, nameSchema, requestKeySchema } from '../domain';
import type { Params, Result } from '../engine.js';
import { fail, HttpError, ownedProject, ownedRun } from './data';

import { appendCash, correctedPeriods, dated, decisionCash, periodAt, rollOperations, sameCash, type Ledger, type DatedCash } from './project-cash';

const money = z.number().finite().min(0).max(1e9);
const cashAmount = money.refine(value => Math.abs(Math.round(value * 100) / 100 - value) < 1e-8,
  'Use amounts with at most two decimal places.');
const offerSchema = z.object({
  minPayrollMonths: z.number().int().min(1).max(36).optional(),
  monthlyCost: cashAmount, reserve: cashAmount, coverage: z.number().int().min(1).max(100),
  selectedMonth: z.number().int().min(1).max(36).optional(),
});
const reasonSchema = z.string().trim().min(1).max(1000);
const newDecisionSchema = z.object({
  forecastStartMonth:z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/).optional(),
  runId: idSchema, requestId: requestKeySchema, name: nameSchema, reason: reasonSchema, offer: offerSchema,
});
const mutationSchema = z.object({ requestId: requestKeySchema, version: z.number().int().positive() });
const reviseSchema = mutationSchema.extend({ offer: offerSchema, reason: reasonSchema });
const correctionSchema = mutationSchema.extend({
  month: z.number().int().min(1).max(36), received: cashAmount, paid: cashAmount, reason: reasonSchema,
}).strict();
const rowSchema = z.object({
  month: z.number().int().min(1).max(36), opening: cashAmount, received: cashAmount, paid: cashAmount, closing: cashAmount,
});
const importSchema = mutationSchema.extend({
  operatingBaseline:z.object({revenue:cashAmount,cost:cashAmount}).optional(),
  rows: z.array(rowSchema).min(1).max(36).optional(), csv: z.string().max(12000).optional(),
  reason: reasonSchema.default('Reviewed reconciled cash figures.'),
}).refine(value => Boolean(value.rows) !== (value.csv !== undefined), 'Provide either cash rows or CSV.');

type DecisionRow = typeof decisions.$inferSelect;
type RevisionRow = typeof revisions.$inferSelect;
type CashRow = z.infer<typeof rowSchema>;
type Offer = z.infer<typeof offerSchema>;
type Correction = { month: number; before: CashRow; after: CashRow };
type Snapshot = {
  runId: string; offer: Offer; params: Params; actualThrough: number;
  analysis: ReturnType<typeof analyzeHiring> | null; expectedClosing: number | null;
  variance: number | null; modelVersion: string;
  ledgerVersion?: number; forecastStartMonth?:string; recordedCash?:CashRow[];
  knownMonthsAtIssue?:number[];
  correction?: Correction;
  forecastBands?: ReturnType<typeof forecastVintage>;
};

function publicDecision({ owner, ...data }: DecisionRow) { return data; }
function publicRevision(row: RevisionRow) {
  return { ...JSON.parse(row.snapshot) as Snapshot, version: row.version, createdAt: row.createdAt, reason: row.reason };
}
function publicActual(row: typeof monthlyActuals.$inferSelect): CashRow {
  return { month: row.month, opening: row.openingCents / 100, received: row.receivedCents / 100,
    paid: row.paidCents / 100, closing: row.closingCents / 100 };
}
// Keep original bank entries immutable. Each amendment adjusts that month's flows
// and carries the resulting balance through all months closed at the time.
function amendCash(ledger: CashRow[], month: number, received: number, paid: number) {
  let openingCents = Math.round(ledger[month - 1].opening * 100);
  return ledger.map(row => {
    if (row.month < month) return row;
    const receipts = row.month === month ? received : row.received;
    const payments = row.month === month ? paid : row.paid;
    const closingCents = openingCents + Math.round(receipts * 100) - Math.round(payments * 100);
    if (closingCents < 0 || closingCents > 100_000_000_000)
      return fail(400, 'Correction puts month ' + row.month + ' outside the supported cash range.');
    const amended = { month: row.month, opening: openingCents / 100, received: receipts, paid: payments, closing: closingCents / 100 };
    openingCents = closingCents;
    return amended;
  });
}
function ledgerHistory(versions: RevisionRow[], originals: CashRow[]) {
  let actuals: CashRow[] = [];
  const projected = versions.map(row => {
    const revision = publicRevision(row);
    if(revision.recordedCash) actuals=revision.recordedCash;
    else {
      actuals = actuals.concat(originals.slice(actuals.length, revision.actualThrough));
      const amendment = revision.correction;
      if (amendment) actuals = amendCash(actuals, amendment.month, amendment.after.received, amendment.after.paid);
    }
    return { ...revision, actuals };
  });
  return { actuals, versions: projected.reverse() };
}
async function ownedDecision(owner: string, id: string) {
  const [row] = await getDb().select().from(decisions).where(and(eq(decisions.id, id), eq(decisions.owner, owner)));
  if (!row) return fail(404, 'Decision not found.');
  return row;
}
export async function listDecisions(owner: string, projectId: string) {
  await ownedProject(owner, projectId);
  const rows = await getDb().select().from(decisions).where(and(eq(decisions.owner, owner), eq(decisions.projectId, projectId)))
    .orderBy(desc(decisions.createdAt), desc(decisions.id));
  return { items: rows.map(publicDecision) };
}
export async function exportDecisions(owner: string) {
  const db = getDb();
  const [heads, versions, actuals, projectLedgerHistory] = await db.batch([
    db.select().from(decisions).where(eq(decisions.owner, owner)),
    db.select().from(revisions).where(eq(revisions.owner, owner)).orderBy(asc(revisions.version)),
    db.select({ record: monthlyActuals }).from(monthlyActuals)
      .innerJoin(decisions, eq(monthlyActuals.decisionId, decisions.id))
      .where(eq(decisions.owner, owner)).orderBy(asc(monthlyActuals.month)),
    db.select({row:projectCashRevisions}).from(projectCashRevisions).innerJoin(projects,eq(projects.id,projectCashRevisions.projectId)).where(eq(projects.owner,owner)).orderBy(asc(projectCashRevisions.projectId),asc(projectCashRevisions.version)),
  ]);
  const historyById = new Map<string, RevisionRow[]>();
  const actualsById = new Map<string, CashRow[]>();
  for (const row of versions) {
    if (!historyById.has(row.decisionId)) historyById.set(row.decisionId, []);
    historyById.get(row.decisionId)!.push(row);
  }
  for (const { record } of actuals) {
    if (!actualsById.has(record.decisionId)) actualsById.set(record.decisionId, []);
    actualsById.get(record.decisionId)!.push(publicActual(record));
  }
  const histories = heads.map(({ id }) => ({ id, ...ledgerHistory(historyById.get(id) ?? [], actualsById.get(id) ?? []) }));
  return { decisions: heads.map(publicDecision), projectCashRevisions:projectLedgerHistory.map(({row})=>({...row,changes:JSON.parse(row.changes)})), 
    decisionVersions: histories.flatMap(h => h.versions.map(v => ({ decisionId: h.id, ...v }))),
    monthlyActuals: histories.flatMap(h => h.actuals.map(row => ({ decisionId: h.id, ...row }))),
  };
}
async function decisionHistory(owner: string, id: string) {
  const row = await ownedDecision(owner, id);
  const db = getDb();
  const [versions, actuals] = await db.batch([
    db.select().from(revisions).where(and(eq(revisions.decisionId, id), eq(revisions.owner, owner))).orderBy(asc(revisions.version)),
    db.select().from(monthlyActuals).where(eq(monthlyActuals.decisionId, id)).orderBy(asc(monthlyActuals.month)),
  ]);
  return { decision: publicDecision(row), ...ledgerHistory(versions, actuals.map(publicActual)) };
}
type DecisionHistory=Awaited<ReturnType<typeof decisionHistory>>;
type CashHistory=DecisionHistory & { closeRecordedAt:Record<number,string>; ledgerConflict?:string };

function withCloseTimes(history:DecisionHistory, ledger:Ledger):CashHistory {
  const closeRecordedAt:Record<number,string> = {};
  const start=history.decision.forecastStartMonth;
  if (start) {
    for (const {month} of history.actuals) {
      const recordedAt=ledger.periods.get(periodAt(start,month-1))?.firstRecordedAt;
      if (recordedAt) closeRecordedAt[month]=recordedAt;
    }
  }
  return {...history,closeRecordedAt};
}

function rowsEqual(a:CashRow[],b:CashRow[]) {
  return a.length===b.length && a.every((row,i)=>row.month===b[i].month && sameCash(row,b[i]));
}

function applyLedgerChanges(periods:Ledger['periods'], changes:DatedCash[], createdAt:string) {
  for (const entry of changes) {
    const firstRecordedAt=periods.get(entry.period)?.firstRecordedAt ?? entry.firstRecordedAt ?? createdAt;
    periods.set(entry.period,{...entry,firstRecordedAt});
  }
}

async function storedLedger(projectId:string):Promise<Ledger> {
  const versions=await getDb().select().from(projectCashRevisions)
    .where(eq(projectCashRevisions.projectId,projectId)).orderBy(asc(projectCashRevisions.version));
  const periods=new Map<string,DatedCash>();
  for(const version of versions){
    applyLedgerChanges(periods,JSON.parse(version.changes) as DatedCash[],version.createdAt);
  }
  return {version:versions.at(-1)?.version ?? 0, periods};
}

class LegacyConflict extends HttpError { constructor(message:string){super(409,message);} }
// Legacy months were relative to a source run. Infer month one from its creation
// month. Keep every old revision, and require an explicit choice on disagreement.
async function projectLedger(owner:string,projectId:string,authority?:string,reason?:string):Promise<Ledger> {
  const ledger=await storedLedger(projectId);
  if(ledger.version) return ledger;
  const db=getDb();
  const legacy=await db.selectDistinct({id:decisions.id}).from(monthlyActuals)
    .innerJoin(decisions,eq(decisions.id,monthlyActuals.decisionId))
    .where(and(eq(decisions.projectId,projectId),eq(decisions.owner,owner)));
  const conflicts=new Set<string>();
  const selected=new Map<string,DatedCash>();
  for(const {id} of legacy){
    const history=await decisionHistory(owner,id);
    for(const row of history.actuals){
      const entry=dated(history.decision.forecastStartMonth!,row);
      const other=ledger.periods.get(entry.period);
      if(other && !sameCash(other,entry)) conflicts.add(entry.period);
      const originalClose=[...history.versions].reverse().find(version=>version.actualThrough>=row.month)?.createdAt;
      entry.firstRecordedAt=[other?.firstRecordedAt,originalClose].filter((time):time is string=>Boolean(time)).sort()[0];
      ledger.periods.set(entry.period,entry);
      if(id===authority) selected.set(entry.period,entry);
    }
  }
  for(const period of conflicts){
    const authenticated=selected.get(period);
    if(!authenticated) throw new LegacyConflict('Historical decisions contain different bank figures for '+period+'. Compare the original statements and select a decision containing the correct figures for all disputed months.');
    ledger.periods.set(period,{...authenticated,firstRecordedAt:ledger.periods.get(period)?.firstRecordedAt});
  }
  const records=Array.from(ledger.periods.values()).sort((a,b)=>a.period.localeCompare(b.period));
  for(const entry of records){
    const next=ledger.periods.get(periodAt(entry.period,1));
    if(next && next.opening!==entry.closing) throw new LegacyConflict('Historical cash does not reconcile between '+entry.period+' and '+next.period+'. Reconcile these statements before adding a shared close.');
  }
  if(!records.length) return ledger;
  await db.insert(projectCashRevisions).values({projectId,version:1,createdAt:new Date().toISOString(),
    reason:reason ?? 'Imported reconciled decision cash into the project ledger.',changes:JSON.stringify(records)}).onConflictDoNothing();
  return storedLedger(projectId);
}

function afterClose(previous:Snapshot, rows:CashRow[], result:Result, baseline?:{revenue:number;cost:number}):Snapshot {
  const elapsed=rows.length-previous.actualThrough;
  const p=previous.params;
  const params={...p,...rollOperations(p,elapsed,baseline),cash:rows.at(-1)!.closing,months:p.months-elapsed,
    raise:p.raiseMonth>elapsed?p.raise:0,raiseMonth:Math.max(1,p.raiseMonth-elapsed)};
  const offer={...previous.offer,selectedMonth:Math.max(1,(previous.offer.selectedMonth??1)-elapsed)};
  return snapshot(previous.runId,params,offer,rows.length,result.bands[rows.length].p50);
}

export async function getDecision(owner:string,id:string):Promise<CashHistory> {
  const decision=await ownedDecision(owner,id);
  const history=await decisionHistory(owner,id);
  let ledger:Ledger;
  try { ledger=await projectLedger(owner,decision.projectId); }
  catch(err){if(err instanceof LegacyConflict) return {...history,closeRecordedAt:{},ledgerConflict:err.message};throw err;}
  const latest=history.versions[0], start=decision.forecastStartMonth!;
  const rows=decisionCash(ledger,start,latest.params.months+latest.actualThrough);
  for(const vintage of history.versions){
    if(vintage.ledgerVersion===undefined){
      vintage.knownMonthsAtIssue=knownMonths(ledger,start,vintage.actualThrough,vintage.params.months,vintage.createdAt);
    }
  }
  if(rowsEqual(rows,history.actuals)) return withCloseTimes(history,ledger);
  const run=await ownedRun(owner,decision.runId);
  const reviewed=afterClose(latest,rows,JSON.parse(run.result));
  // Materialize one revision on first access. Concurrent readers converge on
  // the same (decision, version), and the SQL trigger rejects a stale ledger.
  try {
    return await persist({decision,ledger,version:latest.version+1,requestId:crypto.randomUUID(),
      digest:'shared-cash/'+ledger.version,reason:'Reviewed project cash ledger revision '+ledger.version+'.',
      snapshot:{...reviewed,forecastStartMonth:start,recordedCash:rows,ledgerVersion:ledger.version}});
  }catch(err){
    if(err instanceof HttpError && err.status===409){
      const fresh=await decisionHistory(owner,id);
      if(fresh.versions[0].version>latest.version && rowsEqual(fresh.actuals,rows)) return withCloseTimes(fresh,ledger);
    }
    throw err;
  }
}

export async function adoptLegacyLedger(owner:string,id:string,input:unknown) {
  const data=z.object({reason:reasonSchema}).parse(input);
  const decision=await ownedDecision(owner,id);
  await ownedProject(owner,decision.projectId,true);
  try {await projectLedger(owner,decision.projectId,id,data.reason);}
  catch(err){if(err instanceof LegacyConflict) fail(409,err.message);throw err;}
  return getDecision(owner,id);
}

function snapshot(runId: string, params: Params, offer: Offer, actualThrough = 0, expectedClosing: number | null = null): Snapshot {
  if (params.months > 0 && offer.selectedMonth && offer.selectedMonth > params.months)
    fail(400, 'Choose a start within the remaining forecast.');
  const analysis = params.months ? analyzeHiring(params, offer) : null;
  const chosenOffer = analysis ? { ...offer, selectedMonth: analysis.selectedMonth } : offer;
  return {
    modelVersion: 'decision-1', runId, params, offer: chosenOffer,
    forecastBands: params.months ? forecastVintage(params, chosenOffer) : [],
    analysis, actualThrough, expectedClosing,
    variance: expectedClosing === null ? null : Math.round((params.cash - expectedClosing) * 100) / 100,
  };
}
function knownMonths(ledger:Ledger,start:string,through:number,remaining:number,issuedAt?:string) {
  const covered:number[]=[];
  for(let month=through+1;month<=through+remaining;month++) {
    const entry=ledger.periods.get(periodAt(start,month-1));
    if(entry && (!issuedAt || (entry.firstRecordedAt && entry.firstRecordedAt<=issuedAt))) covered.push(month);
  }
  return covered;
}
async function fingerprint(operation: string, value: unknown) {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([operation, value])));
  return Array.from(new Uint8Array(sum), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function existing(owner: string, requestId: string, digest: string) {
  const [row] = await getDb().select().from(revisions)
    .where(and(eq(revisions.owner, owner), eq(revisions.requestId, requestId)));
  if (!row) return null;
  if (row.fingerprint !== digest) return fail(409, 'This request ID belongs to another change.');
  return getDecision(owner, row.decisionId);
}
type Save = {
  decision: DecisionRow; version: number; requestId: string; digest: string;
  reason: string; snapshot: Snapshot; ledger:Ledger; ledgerChange?:{version:number;changes:DatedCash[]};
};
async function persist(change: Save) {
  const { decision, version, reason, requestId, digest } = change;
  const db = getDb();
  const createdAt = new Date().toISOString();
  change.snapshot.knownMonthsAtIssue=knownMonths(change.ledger,decision.forecastStartMonth!,change.snapshot.actualThrough,change.snapshot.params.months);
  const insertVersion = db.insert(revisions).values({
    decisionId: decision.id, owner: decision.owner, version, reason, createdAt, requestId,
    fingerprint: digest, snapshot: JSON.stringify(change.snapshot),
  });
  const action = change.snapshot.correction ? 'decision.cashCorrected' : version === 1 ? 'decision.created' : 'decision.reviewed';
  const insertEvent = db.insert(activities).values({
    id: crypto.randomUUID(), owner: decision.owner, projectId: decision.projectId, action,
    entityId: decision.id, summary: decision.name + ' · version ' + version, createdAt,
  });
  try {
    if (version === 1) {
      await db.batch([db.insert(decisions).values(decision), insertVersion, insertEvent]);
    } else if(change.ledgerChange) {
      const {version:ledgerVersion,changes}=change.ledgerChange;
      await db.batch([db.insert(projectCashRevisions).values({projectId:decision.projectId,version:ledgerVersion,createdAt,reason,changes:JSON.stringify(changes)}),insertVersion,insertEvent]);
    } else {
      await db.batch([insertVersion, insertEvent]);
    }
  } catch (err) {
    const prior = await existing(decision.owner, requestId, digest);
    if (prior) return prior;
    const [collision] = await db.select({ version: revisions.version }).from(revisions)
      .where(and(eq(revisions.decisionId, decision.id), eq(revisions.version, version)));
    if (collision) return fail(409, 'Another revision was saved first. Reload the decision.');
    const currentLedger=await storedLedger(decision.projectId);
    if(change.snapshot.ledgerVersion!==undefined && currentLedger.version!==(change.ledgerChange?change.ledgerChange.version-1:change.snapshot.ledgerVersion))
      return fail(409,'Another project close was saved first. Reload the decision.');
    throw err;
  }
  if (change.ledgerChange) applyLedgerChanges(change.ledger.periods,change.ledgerChange.changes,createdAt);
  const saved=await decisionHistory(decision.owner,decision.id);
  if (saved.versions[0].version>version) return getDecision(decision.owner,decision.id);
  return withCloseTimes(saved,change.ledger);
}
export async function createDecision(owner: string, input: unknown) {
  const data = newDecisionSchema.parse(input);
  const digest = await fingerprint('create', data);
  const prior = await existing(owner, data.requestId, digest);
  if (prior) return prior;
  const run = await ownedRun(owner, data.runId);
  if (!run.projectId || run.archived) return fail(409, 'Use an active forecast in a project.');
  await ownedProject(owner, run.projectId, true);
  const forecastStartMonth=data.forecastStartMonth ?? run.createdAt.slice(0,7);
  const decision = { forecastStartMonth,id: crypto.randomUUID(), owner, name: data.name, projectId: run.projectId,
    currency: run.currency, runId: run.id, createdAt: new Date().toISOString() };
  const ledger=await projectLedger(owner,decision.projectId);
  const original:Params=JSON.parse(run.params);
  const rows=decisionCash(ledger,forecastStartMonth,original.months);
  const base=snapshot(run.id,original,data.offer);
  const reviewed=rows.length?afterClose(base,rows,JSON.parse(run.result)):base;
  return persist({ decision,ledger,version:1, requestId:data.requestId, digest, reason:data.reason,
    snapshot:{...reviewed,forecastStartMonth,ledgerVersion:ledger.version,recordedCash:rows} });
}
async function editable(owner: string, id: string, version: number) {
  const decision = await ownedDecision(owner, id);
  await ownedProject(owner, decision.projectId, true);
  const history=await getDecision(owner,id);
  if(history.ledgerConflict) fail(409,history.ledgerConflict);
  const latest=history.versions[0];
  if (latest.version !== version) return fail(409, 'This decision changed. Reload before saving.');
  if (!latest.params.months) return fail(409, 'The final month has already closed.');
  return { decision, latest };
}
export async function reviseDecision(owner: string, id: string, input: unknown) {
  const data = reviseSchema.parse(input);
  const digest = await fingerprint('revise:' + id, data);
  const prior = await existing(owner, data.requestId, digest);
  if (prior) return prior;
  const { decision, latest } = await editable(owner, id, data.version);
  const ledger=await projectLedger(owner,decision.projectId);
  if(!rowsEqual(decisionCash(ledger,decision.forecastStartMonth!,latest.params.months+latest.actualThrough),latest.actuals)) fail(409,'The project cash changed. Reload before saving.');
  const revised = snapshot(decision.runId, latest.params, data.offer, latest.actualThrough, latest.expectedClosing);
  return persist({ decision,ledger,version: latest.version + 1, digest, requestId: data.requestId, reason: data.reason, snapshot: {...revised,forecastStartMonth:decision.forecastStartMonth!,ledgerVersion:ledger.version,recordedCash:latest.actuals} });
}
function numericCsv(csv: string) {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const fields = ['month', 'opening', 'received', 'paid', 'closing'];
  const cells = (line: string) => line.split(',').map(value => value.trim().replace(/^"([^"]*)"$/, '$1').trim());
  if (cells(header).join(',') !== fields.join(',')) return fail(400, 'CSV headers must be month,opening,received,paid,closing.');
  if (!lines.length || lines.length > 36) return fail(400, 'Import between one and 36 months.');
  return lines.map((line, i) => {
    const values = cells(line);
    if (values.length !== fields.length || values.some(value => !/^\d+(\.\d{1,2})?$/.test(value)))
      return fail(400, 'Invalid cash figure on CSV line ' + (i + 2) + '. Use plain numbers without thousands separators.');
    return rowSchema.parse(Object.fromEntries(fields.map((field, index) => [field, Number(values[index])])));
  });
}
export async function reviewActuals(owner: string, id: string, input: unknown) {
  const data = importSchema.parse(input);
  const rows = data.rows ?? numericCsv(data.csv!);
  const digest = await fingerprint('actuals:' + id, data.operatingBaseline ? [data.version,data.reason,rows,data.operatingBaseline] : [data.version, data.reason, rows]);
  const prior = await existing(owner, data.requestId, digest);
  if (prior) return prior;
  const { decision, latest } = await editable(owner, id, data.version);
  const run = await ownedRun(owner, decision.runId);
  const original: Params = JSON.parse(run.params);
  const result: Result = JSON.parse(run.result);
  let month = latest.actualThrough;
  let cents = Math.round(latest.params.cash * 100);
  for (const row of rows) {
    if (row.month !== ++month || month > original.months) return fail(400, 'Enter consecutive months within the original forecast.');
    if (Math.round(row.opening * 100) !== cents) return fail(400, 'Opening cash must match the prior closing balance for month ' + month + '.');
    cents += Math.round(row.received * 100) - Math.round(row.paid * 100);
    if (cents !== Math.round(row.closing * 100)) return fail(400, 'Month ' + month + ' does not reconcile. Opening plus received minus paid must equal closing.');
  }
  if(data.operatingBaseline && data.reason==='Reviewed reconciled cash figures.') fail(400,'Enter a reason for replacing the operating baseline.');
  const ledger=await projectLedger(owner,decision.projectId);
  const start=decision.forecastStartMonth!;
  if(!rowsEqual(decisionCash(ledger,start,original.months),latest.actuals)) fail(409,'The project cash changed. Reload before saving.');
  const changes=appendCash(ledger,start,rows);
  const combined=[...latest.actuals,...rows];
  const reviewed=afterClose(latest,combined,result,data.operatingBaseline);
  return persist({decision,ledger,version:latest.version+1,requestId:data.requestId,digest,reason:data.reason,
    ledgerChange:changes.length?{version:ledger.version+1,changes}:undefined,
    snapshot:{...reviewed,ledgerVersion:ledger.version+(changes.length?1:0),forecastStartMonth:start,recordedCash:combined}});

}

export async function correctActual(owner: string, id: string, input: unknown) {
  const data = correctionSchema.parse(input);
  const digest = await fingerprint('correct:' + id, data);
  const replay = await existing(owner, data.requestId, digest);
  if (replay) return replay;
  const decision = await ownedDecision(owner, id);
  await ownedProject(owner, decision.projectId, true);
  const history = await getDecision(owner, id);
  const latest = history.versions[0];
  if (latest.version !== data.version) return fail(409, 'This decision changed. Reload before correcting cash.');
  const before = history.actuals[data.month - 1];
  if (!before) return fail(400, 'Choose a month already closed.');
  if (before.received === data.received && before.paid === data.paid)
    return fail(400, 'Enter a change to receipts or payments.');
  const ledger=await projectLedger(owner,decision.projectId);
  const start=decision.forecastStartMonth!;
  const changes=correctedPeriods(ledger,periodAt(start,data.month-1),data.received,data.paid);
  const currentRows=decisionCash(ledger,start,latest.params.months+latest.actualThrough);
  if(!rowsEqual(currentRows,history.actuals)) fail(409,'The project cash changed. Reload before saving.');
  const revisedRows = amendCash(history.actuals, data.month, data.received, data.paid);
  const params = { ...latest.params, cash: revisedRows[revisedRows.length - 1].closing };
  const revised = snapshot(decision.runId, params, latest.offer, latest.actualThrough, latest.expectedClosing);
  revised.correction = { month: data.month, before, after: revisedRows[data.month - 1] };
  return persist({ decision,ledger,version: latest.version + 1, requestId:data.requestId,digest,reason:data.reason,
    ledgerChange:{version:ledger.version+1,changes},snapshot:{...revised,ledgerVersion:ledger.version+1,forecastStartMonth:start,recordedCash:revisedRows} });
}
