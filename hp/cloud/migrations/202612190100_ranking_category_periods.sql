-- Independent vertical/horizontal/anime playback feeds write ranking
-- rows under category periods ('24h:vertical' etc., see
-- 202612181000_feed_category_counts.sql), but ranking_entries still
-- carries the original CHECK (period IN ('24h', '3d', '7d')), so every
-- feed finalize that inserts a category row fails with
-- SQLITE_CONSTRAINT_CHECK. Rebuild the table with the widened CHECK;
-- SQLite cannot alter a CHECK constraint in place.
--
-- The copy targets the new table (no triggers on it yet) and DROP TABLE
-- does not fire DELETE triggers, so status_counts is untouched. All
-- indexes and triggers that lived on the old table are recreated below
-- in their current form. The two status_counts triggers on videos
-- reference ranking_entries, so they must be dropped first (SQLite
-- refuses the rebuild while they point at a missing table) and are
-- recreated verbatim at the end.
DROP TRIGGER IF EXISTS status_counts_on_video_update;
DROP TRIGGER IF EXISTS status_counts_on_video_delete;

CREATE TABLE ranking_entries_new (
  period TEXT NOT NULL CHECK (period IN (
    '24h', '24h:vertical', '24h:horizontal', '24h:anime', '3d', '7d'
  )),
  video_id INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  captured_at TEXT NOT NULL,
  PRIMARY KEY (period, video_id),
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

INSERT INTO ranking_entries_new (period, video_id, rank, captured_at)
SELECT period, video_id, rank, captured_at FROM ranking_entries;

DROP TABLE ranking_entries;

ALTER TABLE ranking_entries_new RENAME TO ranking_entries;

CREATE INDEX idx_ranking_period_rank
  ON ranking_entries(period, rank, video_id);
CREATE INDEX idx_ranking_period_shuffle_v2
  ON ranking_entries(
    period,
    (((video_id % 2147483647) * 1103515245) % 2147483647),
    video_id
  );
CREATE INDEX idx_ranking_video_period
  ON ranking_entries(video_id, period);

CREATE TRIGGER video_death_skip_ranking
BEFORE INSERT ON ranking_entries
WHEN EXISTS (
  SELECT 1 FROM video_death_list AS death
  INNER JOIN videos AS video ON video.canonical_key = death.canonical_key
  WHERE video.id = NEW.video_id
)
BEGIN
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER status_counts_on_ranking_insert
AFTER INSERT ON ranking_entries
WHEN NEW.period='24h'
 AND EXISTS(SELECT 1 FROM videos WHERE id=NEW.video_id AND status='active')
BEGIN
  UPDATE status_counts
     SET feed_videos=feed_videos+1,
         feed_mp4_videos=feed_mp4_videos+EXISTS(
           SELECT 1 FROM videos
            WHERE id=NEW.video_id AND status='active' AND media_type='mp4'
         ),
         updated_at=CURRENT_TIMESTAMP,
         dirty=0
   WHERE id=1;
END;

CREATE TRIGGER status_counts_on_ranking_delete
AFTER DELETE ON ranking_entries
WHEN OLD.period='24h'
 AND EXISTS(SELECT 1 FROM videos WHERE id=OLD.video_id AND status='active')
BEGIN
  UPDATE status_counts
     SET feed_videos=MAX(0,feed_videos-1),
         feed_mp4_videos=MAX(0,feed_mp4_videos-EXISTS(
           SELECT 1 FROM videos
            WHERE id=OLD.video_id AND status='active' AND media_type='mp4'
         )),
         updated_at=CURRENT_TIMESTAMP,
         dirty=0
   WHERE id=1;
END;

CREATE TRIGGER status_counts_on_video_update
AFTER UPDATE OF status,media_type ON videos
WHEN (NEW.status='active')<>(OLD.status='active')
  OR (NEW.status='active' AND NEW.media_type='mp4')<>
     (OLD.status='active' AND OLD.media_type='mp4')
BEGIN
  UPDATE status_counts
     SET active_videos=MAX(0,active_videos+(NEW.status='active')-(OLD.status='active')),
         active_mp4_videos=MAX(0,active_mp4_videos+
           (NEW.status='active' AND NEW.media_type='mp4')-
           (OLD.status='active' AND OLD.media_type='mp4')),
         feed_videos=MAX(0,feed_videos+
           ((NEW.status='active')-(OLD.status='active'))*EXISTS(
             SELECT 1 FROM ranking_entries
              WHERE period='24h' AND video_id=NEW.id
           )),
         feed_mp4_videos=MAX(0,feed_mp4_videos+
           ((NEW.status='active' AND NEW.media_type='mp4')-
            (OLD.status='active' AND OLD.media_type='mp4'))*EXISTS(
             SELECT 1 FROM ranking_entries
              WHERE period='24h' AND video_id=NEW.id
           )),
         updated_at=CURRENT_TIMESTAMP,
         dirty=0
   WHERE id=1;
END;

CREATE TRIGGER status_counts_on_video_delete
BEFORE DELETE ON videos
BEGIN
  UPDATE status_counts
     SET total_videos=MAX(0,total_videos-1),
         active_videos=MAX(0,active_videos-(OLD.status='active')),
         active_mp4_videos=MAX(0,active_mp4_videos-
           (OLD.status='active' AND OLD.media_type='mp4')),
         feed_videos=MAX(0,feed_videos-
           (OLD.status='active')*EXISTS(
             SELECT 1 FROM ranking_entries
              WHERE period='24h' AND video_id=OLD.id
           )),
         feed_mp4_videos=MAX(0,feed_mp4_videos-
           (OLD.status='active' AND OLD.media_type='mp4')*EXISTS(
             SELECT 1 FROM ranking_entries
              WHERE period='24h' AND video_id=OLD.id
           )),
         updated_at=CURRENT_TIMESTAMP,
         dirty=0
   WHERE id=1;
END;
