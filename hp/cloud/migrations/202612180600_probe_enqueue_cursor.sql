-- Persisted id cursor bounding the video metadata probe enqueue scan.
-- Each scan only walks videos with id > probe_cursor_id and advances
-- the cursor to the last enqueued id (or the pre-scan MAX(id) when
-- the range is exhausted), so hourly runs stop re-walking every
-- active video once the probe backfill has drained. probe_full_scan_at
-- stamps the last wrap to id 0; the enqueue rescans from the start
-- once a day so rows that become candidates again behind the cursor
-- are still picked up. Both default to 0, which makes the first scan
-- after this migration a full scan that stamps probe_full_scan_at.
ALTER TABLE d1_maintenance_state ADD COLUMN probe_cursor_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE d1_maintenance_state ADD COLUMN probe_full_scan_at INTEGER NOT NULL DEFAULT 0;
