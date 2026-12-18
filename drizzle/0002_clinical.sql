CREATE TABLE clinical_drugs (
  id TEXT PRIMARY KEY NOT NULL,
  generic TEXT NOT NULL,
  brand TEXT NOT NULL,
  strength TEXT NOT NULL,
  form TEXT NOT NULL,
  UNIQUE (generic, brand, strength, form)
);
--> statement-breakpoint
CREATE TABLE clinical_prescriptions (
  visit_id TEXT PRIMARY KEY REFERENCES clinic_visits(id),
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  revision INTEGER NOT NULL,
  issued_at TEXT
);
--> statement-breakpoint
CREATE INDEX clinical_rx_by_author ON clinical_prescriptions(author, issued_at DESC);
--> statement-breakpoint
CREATE TABLE clinical_scans (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT NOT NULL REFERENCES clinic_visits(id),
  kind TEXT NOT NULL CHECK (kind IN ('lab', 'prescription')),
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploader TEXT NOT NULL,
  uploaded_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX clinical_scans_by_visit ON clinical_scans(visit_id, uploaded_at DESC);
--> statement-breakpoint
CREATE TABLE clinical_contacts (
  visit_id TEXT PRIMARY KEY REFERENCES clinic_visits(id),
  phone TEXT NOT NULL,
  whatsapp INTEGER NOT NULL CHECK (whatsapp IN (0,1)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE clinical_notifications (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT NOT NULL REFERENCES clinic_visits(id),
  event TEXT NOT NULL CHECK (event IN ('rx_ready','lab_scan_ready')),
  state TEXT NOT NULL CHECK (state IN ('pending','sending','accepted','rejected','unconfirmed','cancelled')),
  provider_id TEXT,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX clinical_notifications_by_visit ON clinical_notifications(visit_id, updated_at DESC);
--> statement-breakpoint
CREATE TABLE clinical_calls (
  visit_id TEXT PRIMARY KEY REFERENCES clinic_visits(id),
  requested_at INTEGER NOT NULL,
  requested_by TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE clinical_abdm_milestones (
  milestone TEXT PRIMARY KEY CHECK (milestone IN ('M1','M2','M3')),
  status TEXT NOT NULL CHECK (status IN ('not_started','in_progress','sandbox_tested')),
  evidence TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
