-- Writer removed in 7cb80d3e; no reader remains and writes were frozen
-- (max observed_at 2026-12-17T13:10Z when checked 2026-12-18).
DROP INDEX IF EXISTS idx_sh_sakurazaka_track_metadata_session;
DROP INDEX IF EXISTS idx_sh_sakurazaka_track_metadata_identity;
DROP TABLE IF EXISTS sh_sakurazaka46jp_track_metadata;
PRAGMA optimize;
