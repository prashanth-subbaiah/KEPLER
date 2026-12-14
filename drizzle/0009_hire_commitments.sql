CREATE TABLE project_hire_commitments (
  decision_id TEXT PRIMARY KEY NOT NULL REFERENCES hiring_decisions(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  version INTEGER NOT NULL,
  first_pay TEXT NOT NULL,
  monthly_cents INTEGER NOT NULL CHECK (monthly_cents > 0),
  calendar_version INTEGER NOT NULL,
  covered INTEGER NOT NULL,
  trials INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX commitments_by_project ON project_hire_commitments(project_id, created_at);
