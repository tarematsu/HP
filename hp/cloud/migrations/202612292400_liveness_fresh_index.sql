-- Liveness fresh-first (2026-12-29): hourly liveness probes
-- never-checked active videos (just collected) before resuming the
-- base/death cursor cycle. The partial index holds only unchecked
-- active rows, so the priority select stays bounded and reads
-- nothing when no fresh rows exist.
CREATE INDEX IF NOT EXISTS idx_videos_unchecked_id
  ON videos(id DESC)
 WHERE status = 'active' AND last_checked_at IS NULL;
