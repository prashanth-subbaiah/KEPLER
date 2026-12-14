ALTER TABLE kepler_accounts ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
DELETE FROM kepler_sessions;
--> statement-breakpoint
CREATE TABLE kepler_email_codes (
  email TEXT NOT NULL, purpose TEXT NOT NULL, digest TEXT NOT NULL,
  expires INTEGER NOT NULL, PRIMARY KEY(email,purpose)
);
