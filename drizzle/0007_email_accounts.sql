CREATE TABLE kepler_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, verifier TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE kepler_sessions (digest TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES kepler_accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX kepler_sessions_expiry ON kepler_sessions(expires);
--> statement-breakpoint
CREATE TABLE kepler_auth_limits (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
