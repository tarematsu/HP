-- Resolution retention (2026-12-29): past (>7 days since first
-- collection) vertical/horizontal videos below near-Full-HD
-- (long edge >= 1800 and short edge >= 1000) and past anime below
-- HD are deleted by the hourly retention purge. The retired table
-- tombstones their canonical keys so re-collection cannot
-- resurrect them as fresh recent items; the state row carries
-- the purge id cursor.
CREATE TABLE IF NOT EXISTS video_resolution_retired (
  canonical_key TEXT PRIMARY KEY,
  media_url TEXT NOT NULL,
  retired_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS video_resolution_retention_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cursor_id INTEGER NOT NULL DEFAULT 0,
  upper_id INTEGER NOT NULL DEFAULT 0,
  deleted_total INTEGER NOT NULL DEFAULT 0,
  last_run_at TEXT,
  last_scanned_count INTEGER NOT NULL DEFAULT 0,
  last_deleted_count INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO video_resolution_retention_state (id) VALUES (1);
