CREATE TABLE cash_calendars (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES projects(id),
  currency TEXT NOT NULL,
  version INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER calendar_currency_matches_project BEFORE INSERT ON cash_calendars
WHEN NOT EXISTS (SELECT 1 FROM projects WHERE id=NEW.project_id AND currency=NEW.currency AND archived=0)
BEGIN
  SELECT RAISE(ABORT,'Project currency or archive state changed');
END;
--> statement-breakpoint
CREATE TRIGGER calendar_update_matches_project BEFORE UPDATE ON cash_calendars
WHEN NOT EXISTS (SELECT 1 FROM projects WHERE id=NEW.project_id AND currency=NEW.currency AND archived=0)
BEGIN
  SELECT RAISE(ABORT,'Project currency or archive state changed');
END;
--> statement-breakpoint
CREATE TRIGGER calendar_locks_project_currency BEFORE UPDATE OF currency ON projects
WHEN NEW.currency<>OLD.currency AND EXISTS (SELECT 1 FROM cash_calendars WHERE project_id=OLD.id)
BEGIN
  SELECT RAISE(ABORT,'Project currency is fixed after saving financial records.');
END;

