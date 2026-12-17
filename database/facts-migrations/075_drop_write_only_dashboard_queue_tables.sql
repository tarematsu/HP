-- Writers for these write-only tables were removed in 042ee190 and the
-- deployed workers confirmed a write freeze; no reader remains.
DROP INDEX IF EXISTS idx_sh_dashboard_history_5m_recent;
DROP TABLE IF EXISTS sh_dashboard_history_5m;
DROP TABLE IF EXISTS sh_queue_state_events;
DROP TABLE IF EXISTS amazon_music_group_rank_history;
PRAGMA optimize;
