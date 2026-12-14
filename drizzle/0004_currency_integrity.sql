-- Refuse to silently relabel existing amounts during an upgrade.
CREATE TABLE currency_migration_check (mismatches INTEGER CONSTRAINT existing_record_currency_matches_project CHECK (mismatches = 0));
--> statement-breakpoint
INSERT INTO currency_migration_check
SELECT COUNT(*) FROM (
  SELECT owner, currency, project_id FROM scenarios
  UNION ALL SELECT owner, currency, project_id FROM simulation_runs
) AS records JOIN projects ON projects.id = records.project_id
WHERE records.currency <> projects.currency OR records.owner <> projects.owner;
--> statement-breakpoint
DROP TABLE currency_migration_check;
--> statement-breakpoint
CREATE TRIGGER lock_project_currency AFTER UPDATE OF currency ON projects
WHEN OLD.currency <> NEW.currency AND (
  EXISTS (SELECT 1 FROM scenarios WHERE project_id = NEW.id)
  OR EXISTS (SELECT 1 FROM simulation_runs WHERE project_id = NEW.id)
)
BEGIN
  SELECT RAISE(ABORT, 'KEPLER project currency mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER scenarios_currency_insert
BEFORE INSERT ON scenarios
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner = NEW.owner AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'KEPLER project currency mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER scenarios_currency_update
BEFORE UPDATE OF project_id, currency, owner ON scenarios
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner = NEW.owner AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'KEPLER project currency mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER simulation_runs_currency_insert
BEFORE INSERT ON simulation_runs
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner = NEW.owner AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'KEPLER project currency mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER simulation_runs_currency_update
BEFORE UPDATE OF project_id, currency, owner ON simulation_runs
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM projects
  WHERE id = NEW.project_id AND owner = NEW.owner AND currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'KEPLER project currency mismatch');
END;
