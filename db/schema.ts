import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core';

export const profiles = sqliteTable('profiles', {
  owner: text('owner').primaryKey(), displayName: text('display_name').notNull(),
  currency: text('currency').notNull().default('USD'), horizon: integer('horizon').notNull().default(24),
  onboardingComplete: integer('onboarding_complete').notNull().default(0), updatedAt: text('updated_at').notNull(),
});
export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(), owner: text('owner').notNull(), name: text('name').notNull(),
  currency: text('currency').notNull().default('USD'), description: text('description').notNull().default(''),
  archived: integer('archived').notNull().default(0), createdAt: text('created_at').notNull(), updatedAt: text('updated_at').notNull(),
},t=>[index('projects_owner').on(t.owner,t.archived)]);

export const runs = sqliteTable('simulation_runs', {
  id: text('id').primaryKey(), owner: text('owner').notNull(), name: text('name').notNull(),
  createdAt: text('created_at').notNull(), params: text('params').notNull(), result: text('result').notNull(),
  survival: text('survival').notNull(), runway: integer('runway').notNull(), horizon: integer('horizon').notNull(),
  trials: integer('trials').notNull(), durationMs: integer('duration_ms').notNull(),
  projectId: text('project_id').references(()=>projects.id), currency: text('currency').notNull().default('USD'),
  engineVersion: text('engine_version').notNull().default('2.0'), requestKey: text('request_key'),
  archived: integer('archived').notNull().default(0),
}, t=>[index('runs_owner_created').on(t.owner,t.createdAt),index('runs_project_created').on(t.owner,t.projectId,t.createdAt),uniqueIndex('runs_idempotency').on(t.owner,t.requestKey)]);
export const scenarios = sqliteTable('scenarios', {
  id: text('id').primaryKey(), owner: text('owner').notNull(), name: text('name').notNull(),
  createdAt: text('created_at').notNull(), params: text('params').notNull(), archived: integer('archived').notNull().default(0),
  projectId: text('project_id').references(()=>projects.id), currency: text('currency').notNull().default('USD'),
  notes: text('notes').notNull().default(''), version: integer('version').notNull().default(1), updatedAt:text('updated_at'),
},t=>[index('scenarios_owner_created').on(t.owner,t.createdAt)]);

export const activities = sqliteTable('activities', {
  id:text('id').primaryKey(),owner:text('owner').notNull(),projectId:text('project_id').references(()=>projects.id),
  action:text('action').notNull(),entityId:text('entity_id').notNull(),summary:text('summary').notNull(),createdAt:text('created_at').notNull(),
},t=>[index('activity_owner_created').on(t.owner,t.createdAt)]);

export const decisions = sqliteTable('hiring_decisions', {
  forecastStartMonth: text('forecast_start_month'),
  id: text('id').primaryKey(),
  owner: text('owner').notNull(),
  projectId: text('project_id').notNull().references(() => projects.id),
  runId: text('run_id').notNull().references(() => runs.id),
  name: text('name').notNull(),
  currency: text('currency').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [index('decisions_by_project').on(table.owner, table.projectId, table.createdAt)]);

export const revisions = sqliteTable('decision_revisions', {
  decisionId: text('decision_id').notNull().references(() => decisions.id),
  version: integer('version').notNull(),
  owner: text('owner').notNull(),
  requestId: text('request_id').notNull(),
  fingerprint: text('fingerprint').notNull(),
  createdAt: text('created_at').notNull(),
  reason: text('reason').notNull(),
  snapshot: text('snapshot').notNull(),
}, table => [
  primaryKey({ columns: [table.decisionId, table.version] }),
  uniqueIndex('decision_request_replay').on(table.owner, table.requestId),
]);

export const monthlyActuals = sqliteTable('decision_actuals', {
  decisionId: text('decision_id').notNull().references(() => decisions.id),
  month: integer('month').notNull(),
  openingCents: integer('opening_cents').notNull(),
  receivedCents: integer('received_cents').notNull(),
  paidCents: integer('paid_cents').notNull(),
  closingCents: integer('closing_cents').notNull(),
}, table => [primaryKey({ columns: [table.decisionId, table.month] })]);

export const projectCashRevisions = sqliteTable('project_cash_revisions', {
  projectId: text('project_id').notNull().references(() => projects.id),
  version: integer('version').notNull(),
  createdAt: text('created_at').notNull(),
  reason: text('reason').notNull(),
  changes: text('changes').notNull(),
}, table => [primaryKey({ columns: [table.projectId, table.version] })]);
export { cashCalendars } from './calendar-schema';
