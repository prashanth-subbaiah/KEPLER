import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core';
import {projects} from './schema';

export const cashCalendars = sqliteTable('cash_calendars', {
  projectId: text('project_id').primaryKey().references(()=>projects.id),
  currency: text('currency').notNull(),
  version: integer('version').notNull(),
  payload: text('payload').notNull(),
});

