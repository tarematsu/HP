-- Rank swaps no longer park moved rows at negative ranks before upserting
-- (that doubled the written rows on every membership change). The planner
-- dedupes the desired set and readers ORDER BY rank, video_id, so the
-- period/rank index does not need to be unique.
DROP INDEX IF EXISTS idx_ranking_period_rank;
CREATE INDEX IF NOT EXISTS idx_ranking_period_rank
  ON ranking_entries(period, rank, video_id);
