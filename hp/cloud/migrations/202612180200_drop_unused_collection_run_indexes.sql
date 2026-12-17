-- collection_runs readers seek (source_method, id DESC) for the latest runs,
-- the partial incomplete index for stale-run closing, and started_at for
-- retention deletes. No query filters by period or orders a method's runs by
-- started_at, so these two indexes only amplify every collection-run insert
-- and completion update.
DROP INDEX IF EXISTS idx_collection_runs_period_id;
DROP INDEX IF EXISTS idx_collection_runs_method_started;
