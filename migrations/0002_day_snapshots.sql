-- A single atomic snapshot per UTC day, including days with no requests.
-- totals contains only grouped provider/model counters, never raw log entries.
CREATE TABLE day_snapshots (
  date TEXT PRIMARY KEY,
  synced_at TEXT NOT NULL,
  final INTEGER NOT NULL CHECK(final IN (0, 1)),
  covered INTEGER NOT NULL CHECK(covered IN (0, 1)),
  totals TEXT NOT NULL CHECK(json_valid(totals))
);
