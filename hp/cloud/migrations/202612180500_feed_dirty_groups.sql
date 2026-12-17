-- Feed snapshot incremental recompute: record which variant groups a
-- feed-relevant change touched, so refreshFeedSnapshot can recompute
-- only those groups and merge them over the published snapshot instead
-- of rescanning every active video. Each dirty row carries the
-- feed_dirty_version (seq) of the change that last touched it; a
-- publish at version V deletes rows with seq <= V. feed_dirty_epoch
-- pins the version at which recording started: a snapshot checkpoint
-- older than the epoch cannot be merged incrementally because changes
-- between the checkpoint and the epoch were never recorded.
CREATE TABLE IF NOT EXISTS feed_dirty_groups (
  group_key TEXT NOT NULL,
  video_id INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (group_key, video_id)
);
CREATE INDEX IF NOT EXISTS idx_feed_dirty_groups_seq
  ON feed_dirty_groups(seq);

ALTER TABLE d1_maintenance_state
  ADD COLUMN feed_dirty_epoch INTEGER NOT NULL DEFAULT 0;
UPDATE d1_maintenance_state
   SET feed_dirty_epoch = feed_dirty_version
 WHERE id = 1;

-- Replace the 202612180400 triggers (same names and WHEN clauses):
-- each still bumps feed_dirty_version, and additionally upserts the
-- effective variant group(s) of the changed video with seq set to the
-- new version. The effective group is the metadata variant_group_key,
-- or the singleton 'video:<id>' when there is no metadata group.
DROP TRIGGER IF EXISTS feed_dirty_videos_insert;
CREATE TRIGGER feed_dirty_videos_insert
AFTER INSERT ON videos
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES ('video:' || NEW.id, NEW.id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;

DROP TRIGGER IF EXISTS feed_dirty_videos_update;
CREATE TRIGGER feed_dirty_videos_update
AFTER UPDATE OF status, media_url, first_seen_at ON videos
WHEN NEW.status IS NOT OLD.status
  OR NEW.media_url IS NOT OLD.media_url
  OR NEW.first_seen_at IS NOT OLD.first_seen_at
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(
            (SELECT variant_group_key FROM video_metadata WHERE video_id = NEW.id),
            'video:' || NEW.id),
          NEW.id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;

-- BEFORE DELETE so the metadata row (removed by ON DELETE CASCADE,
-- which does not fire the metadata delete trigger) is still readable
-- for the effective-group lookup.
DROP TRIGGER IF EXISTS feed_dirty_videos_delete;
CREATE TRIGGER feed_dirty_videos_delete
BEFORE DELETE ON videos
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(
            (SELECT variant_group_key FROM video_metadata WHERE video_id = OLD.id),
            'video:' || OLD.id),
          OLD.id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;

-- A metadata insert moves the video out of its singleton group when a
-- variant group appears, so record the singleton as well as the new
-- effective group.
DROP TRIGGER IF EXISTS feed_dirty_metadata_insert;
CREATE TRIGGER feed_dirty_metadata_insert
AFTER INSERT ON video_metadata
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(NEW.variant_group_key, 'video:' || NEW.video_id),
          NEW.video_id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  SELECT 'video:' || NEW.video_id, NEW.video_id,
         (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1)
   WHERE NEW.variant_group_key IS NOT NULL
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;

DROP TRIGGER IF EXISTS feed_dirty_metadata_update;
CREATE TRIGGER feed_dirty_metadata_update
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
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(OLD.variant_group_key, 'video:' || OLD.video_id),
          OLD.video_id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(NEW.variant_group_key, 'video:' || NEW.video_id),
          NEW.video_id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;

-- A metadata delete drops the video back to its singleton group when
-- it had a variant group, so record the singleton as well as the old
-- effective group.
DROP TRIGGER IF EXISTS feed_dirty_metadata_delete;
CREATE TRIGGER feed_dirty_metadata_delete
AFTER DELETE ON video_metadata
BEGIN
  UPDATE d1_maintenance_state SET feed_dirty_version = feed_dirty_version + 1 WHERE id = 1;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  VALUES (COALESCE(OLD.variant_group_key, 'video:' || OLD.video_id),
          OLD.video_id,
          (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1))
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
  INSERT INTO feed_dirty_groups (group_key, video_id, seq)
  SELECT 'video:' || OLD.video_id, OLD.video_id,
         (SELECT feed_dirty_version FROM d1_maintenance_state WHERE id = 1)
   WHERE OLD.variant_group_key IS NOT NULL
  ON CONFLICT (group_key, video_id) DO UPDATE SET seq = excluded.seq;
END;
