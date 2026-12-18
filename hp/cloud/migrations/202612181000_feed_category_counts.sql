-- Independent vertical/horizontal/anime playback feeds: per-category
-- ranking periods ('24h:vertical' etc., 2,000 cap each) replace the
-- single combined '24h' window. Existing legacy rows migrate into
-- their category period on the next feed sync; no backfill scan here.
ALTER TABLE status_counts ADD COLUMN feed_vertical_videos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE status_counts ADD COLUMN feed_horizontal_videos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE status_counts ADD COLUMN feed_anime_videos INTEGER NOT NULL DEFAULT 0;
