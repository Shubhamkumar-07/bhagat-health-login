CREATE TABLE IF NOT EXISTS workspace_sections (
  section TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS workspace_sessions (
  token_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS session_expiry ON workspace_sessions (expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS login_limits (
  bucket INTEGER PRIMARY KEY,
  attempts INTEGER NOT NULL
);
