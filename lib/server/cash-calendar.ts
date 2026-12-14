import { env } from 'cloudflare:workers';
import { checkCommitment } from '../commitment-check.js';
import type { CommittedHire } from '../cash-projection.js';
import { eq, and, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../../db';
import { cashCalendars } from '../../db/calendar-schema';
import { decisions, projects, revisions } from '../../db/schema';
import { calendarSchema, type CashCalendar } from '../cash-calendar';
import { makeCalendarSource } from '../calendar-source';
import { reconcileCalendar } from '../calendar-reconciliation.js';
import { getDecision } from './decisions';
import { ownedProject,fail } from './data';

const inputSchema = z.object({version:z.number().int().nonnegative(),plan:calendarSchema});

async function commitments(projectId:string) {
  const result=await env.DB!.prepare(
    'SELECT decision_id AS decisionId, name, first_pay AS first, monthly_cents AS monthlyCents, version FROM project_hire_commitments WHERE project_id=? ORDER BY created_at,decision_id'
  ).bind(projectId).all<CommittedHire>();
  return result.results;
}

async function calendarSnapshot(owner:string, projectId:string, version:number, plan:CashCalendar|null) {
  const committed=await commitments(projectId);
  const extra=committed.length ? {commitments:committed} : {};
  if (!plan?.source) return {...extra, version, plan, source:null, reconciled:false};
  const detail = await getDecision(owner,plan.source.decisionId);
  if (detail.decision.projectId !== projectId || detail.decision.currency !== plan.currency) {
    return fail(404,'Calendar decision not found for this project.');
  }
  if (detail.ledgerConflict) return {...extra, version, plan, source:null, reconciled:false};
  const source = makeCalendarSource(detail);
  return {...extra, version, plan, source, reconciled:reconcileCalendar(plan,source).matched};
}

export async function getCalendar(owner:string, projectId:string) {
  await ownedProject(owner,projectId);
  const [row] = await getDb().select().from(cashCalendars).where(eq(cashCalendars.projectId,projectId));
  return calendarSnapshot(owner,projectId,row?.version ?? 0,row ? calendarSchema.parse(JSON.parse(row.payload)) : null);
}

export async function saveCalendar(owner:string, projectId:string, input:unknown) {
  const project = await ownedProject(owner,projectId,true);
  if(input && typeof input==='object' && 'action' in input && input.action==='commit'){
    return commitOffer(owner,projectId,input);
  }
  const {plan,version} = inputSchema.parse(input);
  if (plan.currency !== project.currency) fail(409,'Reload the calendar in the current project currency.');
  const db = getDb(), payload = JSON.stringify(plan);
  if (plan.source) {
    // Past revisions remain valid draft references. Only the current revision
    // can reconcile, and its model comes from the database on every read.
    const [link] = await db.select({version:revisions.version}).from(decisions)
      .innerJoin(revisions,eq(revisions.decisionId,decisions.id))
      .where(and(eq(decisions.owner,owner),eq(decisions.projectId,projectId),eq(decisions.id,plan.source.decisionId),
        eq(revisions.version,plan.source.version))).limit(1);
    if (!link) return fail(404,'Calendar decision revision not found for this project.');
  }
  const record = {projectId,currency:plan.currency,payload,version:version+1};
  try {
    const rows = version === 0
      ? await db.insert(cashCalendars).values(record).onConflictDoNothing().returning()
      : await db.update(cashCalendars).set({version:sql`${cashCalendars.version} + 1`,payload})
          .where(and(eq(cashCalendars.projectId,projectId),eq(cashCalendars.version,version))).returning();
    if (rows.length) return calendarSnapshot(owner,projectId,rows[0].version,plan);
  } catch (error) {
    if (String(error).includes('currency') || String((error as Error).cause).includes('currency')) {
      fail(409,'The project changed. Reload before saving the calendar.');
    }
    throw error;
  }
  const current = await getCalendar(owner,projectId);
  if (current.version===version+1 && JSON.stringify(current.plan)===payload) return current;
  return fail(409,'Another calendar revision was saved. Reload the saved calendar before editing it.');
}

export async function exportCalendars(owner:string) {
  const rows = await getDb().select({projectId:cashCalendars.projectId,version:cashCalendars.version,payload:cashCalendars.payload})
    .from(cashCalendars).innerJoin(projects,eq(projects.id,cashCalendars.projectId)).where(eq(projects.owner,owner));
  return rows.map(({payload,...metadata})=>({...metadata,plan:JSON.parse(payload)}));
}



const commitSchema=z.object({
  action:z.literal('commit'), version:z.number().int().positive(),
  decisionId:z.string().min(1).max(200), decisionVersion:z.number().int().positive(),
  commitmentCount:z.number().int().nonnegative(),
}).strict();

async function commitOffer(owner:string,projectId:string,input:unknown) {
  const request=commitSchema.parse(input);
  const db=env.DB!;
  const ledger=await db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM project_cash_revisions WHERE project_id=?')
    .bind(projectId).first<{version:number}>();
  const saved=await getCalendar(owner,projectId);
  const plan=saved.plan;
  if(!plan?.source || saved.version!==request.version || plan.source.decisionId!==request.decisionId ||
     plan.source.version!==request.decisionVersion || !saved.reconciled) {
    return fail(409,'Save and reconcile the calendar against the current decision before committing.');
  }
  const committed=saved.commitments??[];
  const prior=committed.find(hire=>hire.decisionId===request.decisionId);
  if(prior){
    if(prior.first===plan.hire.first && prior.version===request.decisionVersion && prior.monthlyCents===Math.round(plan.hire.monthly*100))return saved;
    return fail(409,'This decision already has a committed offer.');
  }
  if(request.commitmentCount!==committed.length)return fail(409,'Committed payroll changed. Reload the calendar and review it.');
  if(committed.length>=100)return fail(409,'This project has reached its limit of 100 committed hires.');
  const detail=await getDecision(owner,request.decisionId);
  const revision=detail.versions[0];
  if(detail.ledgerConflict || revision.version!==request.decisionVersion || !revision.params.months)
    return fail(409,'The decision changed. Review the current forecast and calendar.');
  if(plan.hire.monthly<=0)return fail(400,'Enter a positive monthly hire cost.');
  const check=checkCommitment(plan,revision,committed);
  if('error' in check)return fail(409,check.error);

  // One guarded INSERT fences every read used by the calculation. An overlapping
  // commitment, calendar edit, archive, ledger correction or revision requires a fresh check.
  const result=await db.prepare(`
    INSERT INTO project_hire_commitments
      (decision_id,project_id,name,version,first_pay,monthly_cents,calendar_version,covered,trials,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?
    WHERE EXISTS (SELECT 1 FROM projects WHERE id=? AND owner=? AND archived=0 AND currency=?)
      AND (SELECT version FROM cash_calendars WHERE project_id=?)=?
      AND (SELECT MAX(version) FROM decision_revisions WHERE decision_id=?)=?
      AND (SELECT COALESCE(MAX(version),0) FROM project_cash_revisions WHERE project_id=?)=?
      AND (SELECT COUNT(*) FROM project_hire_commitments WHERE project_id=?)=?
    ON CONFLICT(decision_id) DO NOTHING
  `).bind(request.decisionId,projectId,detail.decision.name,revision.version,plan.hire.first,Math.round(plan.hire.monthly*100),
    saved.version,check.covered,check.trials,new Date().toISOString(),projectId,owner,plan.currency,projectId,saved.version,
    request.decisionId,revision.version,projectId,ledger?.version??0,projectId,committed.length).run();
  if(!result.meta.changes)return fail(409,'The project changed during the check. Reload before committing.');
  return getCalendar(owner,projectId);
}
