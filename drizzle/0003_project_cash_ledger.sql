ALTER TABLE hiring_decisions ADD COLUMN forecast_start_month TEXT;
--> statement-breakpoint
UPDATE hiring_decisions SET forecast_start_month = substr((SELECT created_at FROM simulation_runs WHERE id = hiring_decisions.run_id), 1, 7);
--> statement-breakpoint
CREATE TABLE project_cash_revisions (
  project_id TEXT NOT NULL REFERENCES projects(id),
  version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  changes TEXT NOT NULL,
  PRIMARY KEY(project_id, version)
);
--> statement-breakpoint
CREATE TRIGGER enforce_decision_ledger_version BEFORE INSERT ON decision_revisions
WHEN json_extract(NEW.snapshot, '$.ledgerVersion') IS NOT NULL
 AND json_extract(NEW.snapshot, '$.ledgerVersion') != COALESCE((
   SELECT MAX(l.version) FROM project_cash_revisions l
   JOIN hiring_decisions d ON d.project_id=l.project_id WHERE d.id=NEW.decision_id
 ),0)
BEGIN
  SELECT RAISE(ABORT, 'project_ledger_changed');
END;
