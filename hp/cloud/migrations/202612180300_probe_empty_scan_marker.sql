-- Persisted empty-scan marker for the video metadata probe enqueue.
-- The hourly liveness run otherwise rescans active videos (thousands of
-- D1 rows read) to insert nothing once the probe backfill has drained.
ALTER TABLE d1_maintenance_state ADD COLUMN probe_empty_scan_at INTEGER NOT NULL DEFAULT 0;
