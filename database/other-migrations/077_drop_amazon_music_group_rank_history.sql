-- Writer removed in 042ee190; no reader remains for the group rank history.
DROP INDEX IF EXISTS idx_amazon_music_group_rank_history_group_time;
DROP INDEX IF EXISTS idx_amazon_music_group_rank_history_source_time;
DROP INDEX IF EXISTS idx_amazon_music_group_rank_history_track_id_time;
DROP TABLE IF EXISTS amazon_music_group_rank_history;
PRAGMA optimize;
