CREATE TABLE workspace_personal_sessions (
  token_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  identity TEXT NOT NULL,
  email TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'email'))
);
--> statement-breakpoint
CREATE INDEX personal_session_expiry ON workspace_personal_sessions (expires);
--> statement-breakpoint
CREATE TABLE workspace_personal_data (
  identity TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  revision INTEGER NOT NULL
);
