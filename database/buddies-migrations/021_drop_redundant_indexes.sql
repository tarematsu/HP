-- Prefix/PK duplicates covered by wider indexes or reverse PK scans.
-- These tables are inserted every minute, so each index costs write rows.
DROP INDEX IF EXISTS idx_sh_track_like_observations_time;
DROP INDEX IF EXISTS idx_sh_track_daily_summary_period;
DROP INDEX IF EXISTS idx_sh_channel_snapshots_time;
