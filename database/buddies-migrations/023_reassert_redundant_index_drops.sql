-- Re-assert the redundant-index drops from migrations 021/022. Production
-- still carried idx_sh_channel_snapshots_time and
-- idx_sh_track_like_observations_time after those migrations landed, so the
-- per-minute snapshot/like inserts kept paying for both indexes. Snapshot
-- retention now requires the surviving
-- idx_sh_track_like_observations_time_track index (observed_at prefix)
-- instead of the dropped duplicate, so applying these drops no longer
-- disables retention.
DROP INDEX IF EXISTS idx_sh_track_like_observations_time;
DROP INDEX IF EXISTS idx_sh_track_daily_summary_period;
DROP INDEX IF EXISTS idx_sh_channel_snapshots_time;
DROP INDEX IF EXISTS idx_sh_track_plays_track_id;
DROP INDEX IF EXISTS idx_sh_track_plays_track_key;
