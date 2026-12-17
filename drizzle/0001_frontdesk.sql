CREATE TABLE workspace_accounts (
  email TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('frontdesk', 'doctor', 'lab', 'ipd', 'pharmacy', 'reports')),
  hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  changed_on TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 1 CHECK (must_change IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
--> statement-breakpoint
ALTER TABLE workspace_sessions ADD COLUMN user_email TEXT REFERENCES workspace_accounts(email);
--> statement-breakpoint
ALTER TABLE workspace_sessions ADD COLUMN credential_salt TEXT;
--> statement-breakpoint
CREATE INDEX workspace_sessions_by_email ON workspace_sessions (user_email);
--> statement-breakpoint
CREATE TABLE clinic_visits (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  service TEXT NOT NULL,
  doctor TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('appointment', 'walk-in')),
  visit TEXT NOT NULL CHECK (visit IN ('Booked', 'Arrived', 'In consultation', 'Reviewed')),
  lab TEXT NOT NULL DEFAULT '' CHECK (lab IN ('', 'Requested', 'Processing', 'Completed')),
  ipd TEXT NOT NULL DEFAULT '' CHECK (ipd IN ('', 'Requested', 'Admitted', 'Discharged')),
  pharmacy TEXT NOT NULL DEFAULT '' CHECK (pharmacy IN ('', 'Requested', 'Preparing', 'Completed'))
);
--> statement-breakpoint
CREATE INDEX clinic_visits_by_slot ON clinic_visits (date DESC, time DESC, id);
