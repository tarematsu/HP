-- Feed snapshot dirty version: triggers bump a counter only when a
-- feed-relevant field changes, so refreshFeedSnapshot can skip the
-- ~42k-row full scan when nothing changed since the last publish.
-- No-op metadata re-imports and liveness churn (last_seen_at,
-- fail_count, ...) do not bump the version.
ALTER TABLE d1_maintenance_state
  ADD COLUMN feed_dirty_version INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER IF NOT EXISTS feed_dirty_videos_insert
AFTER INSERT ON videos
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS feed_dirty_videos_update
AFTER UPDATE OF status, media_url, first_seen_at ON videos
WHEN NEW.status IS NOT OLD.status
  OR NEW.media_url IS NOT OLD.media_url
  OR NEW.first_seen_at IS NOT OLD.first_seen_at
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS feed_dirty_videos_delete
AFTER DELETE ON videos
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS feed_dirty_metadata_insert
AFTER INSERT ON video_metadata
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS feed_dirty_metadata_update
AFTER UPDATE OF variant_group_key, classification, width, height,
  duration_ms, bitrate_bps, size_bytes ON video_metadata
WHEN NEW.variant_group_key IS NOT OLD.variant_group_key
  OR NEW.classification IS NOT OLD.classification
  OR NEW.width IS NOT OLD.width
  OR NEW.height IS NOT OLD.height
  OR NEW.duration_ms IS NOT OLD.duration_ms
  OR NEW.bitrate_bps IS NOT OLD.bitrate_bps
  OR NEW.size_bytes IS NOT OLD.size_bytes
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS feed_dirty_metadata_delete
AFTER DELETE ON video_metadata
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
END;
