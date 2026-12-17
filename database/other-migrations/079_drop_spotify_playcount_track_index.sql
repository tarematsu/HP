-- Every production reader of sh_spotify_playcount_daily constrains
-- snapshot_date (exact date or a bounded date range) together with track_id,
-- so the PRIMARY KEY (snapshot_date, track_id) already serves each seek:
-- latest-detail joins, previous-day alias seeks, artist-daily summary scans
-- and the observability audit all bind a date first. No reader seeks by
-- track_id alone. The (track_id, snapshot_date) index therefore only
-- amplifies the daily finalize insert (~880 tracks/day, measured as the
-- largest OTHER_DB writer) and every carried-forward rewrite.
DROP INDEX IF EXISTS idx_sh_spotify_playcount_daily_track;
