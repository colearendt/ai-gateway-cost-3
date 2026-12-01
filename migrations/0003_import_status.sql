-- Only the latest import's sanitized progress, shared by manual and scheduled runs.
CREATE TABLE import_status (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  started_at TEXT NOT NULL,
  run_id TEXT NOT NULL,
  progress TEXT NOT NULL CHECK (json_valid(progress))
);
