-- Indexes with no production read path; each one adds a written row to
-- tables that are updated every minute or on every queue revision.
--
-- idx_sh_queue_revisions_session: revision lookups seek the reuse index
-- (channel_id, structural_hash, session_id, queue_start_time, ...) or the
-- UNIQUE(channel_id, effective_at, structural_hash) key. No query filters
-- revisions by session_id alone.
DROP INDEX IF EXISTS idx_sh_queue_revisions_session;
--
-- idx_sh_channel_read_model_observed / idx_sh_collector_read_model_updated:
-- both read models hold one row per channel/collector and are only read by
-- primary key (channel_id / collector_id). Nothing orders by the timestamp.
DROP INDEX IF EXISTS idx_sh_channel_read_model_observed;
DROP INDEX IF EXISTS idx_sh_collector_read_model_updated;
--
-- idx_sh_counter_changes_time: counter reads use the occurrence-key unique
-- index and the sh_track_counter_current projection. The append-only change
-- log has no observed_at-range reader (the like/bite compatibility views
-- have no production caller), so this index only amplifies counter inserts
-- and their trigger chain.
DROP INDEX IF EXISTS idx_sh_counter_changes_time;
