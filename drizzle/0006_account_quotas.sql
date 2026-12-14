CREATE TRIGGER quota_hiring_decisions BEFORE INSERT ON hiring_decisions
WHEN (SELECT COUNT(*) FROM hiring_decisions WHERE owner = NEW.owner) >= 1000
BEGIN
  SELECT RAISE(ABORT, 'kepler_storage_quota');
END;
--> statement-breakpoint
CREATE TRIGGER quota_decision_revisions BEFORE INSERT ON decision_revisions
WHEN (SELECT COUNT(*) FROM decision_revisions WHERE owner = NEW.owner) >= 10000
BEGIN
  SELECT RAISE(ABORT, 'kepler_storage_quota');
END;
--> statement-breakpoint
CREATE TRIGGER quota_scenarios BEFORE INSERT ON scenarios
WHEN (SELECT COUNT(*) FROM scenarios WHERE owner = NEW.owner) >= 2000
BEGIN
  SELECT RAISE(ABORT, 'kepler_storage_quota');
END;
--> statement-breakpoint
CREATE TRIGGER quota_simulation_runs BEFORE INSERT ON simulation_runs
WHEN (SELECT COUNT(*) FROM simulation_runs WHERE owner = NEW.owner) >= 5000
BEGIN
  SELECT RAISE(ABORT, 'kepler_storage_quota');
END;
--> statement-breakpoint
CREATE TRIGGER quota_projects BEFORE INSERT ON projects
WHEN NOT EXISTS (SELECT 1 FROM projects WHERE id=NEW.id) AND (SELECT COUNT(*) FROM projects WHERE owner = NEW.owner) >= 100
BEGIN
  SELECT RAISE(ABORT, 'kepler_storage_quota');
END;
