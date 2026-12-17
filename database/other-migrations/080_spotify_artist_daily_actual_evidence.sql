-- Actual (non-carried-forward) collection evidence per artist/day, maintained
-- by the artist-daily summary writers. The observability audit previously
-- re-aggregated sh_spotify_playcount_daily joined with track targets on
-- every cycle (~880 daily rows grouped, plus a 48-hour range probe per
-- carried-only/missing artist); it now reads at most three summary rows per
-- artist. NULL means the row predates this migration and has not been
-- rewritten since; the audit falls back to the daily probe for those.
ALTER TABLE sh_spotify_artist_daily ADD COLUMN actual_track_count INTEGER;
ALTER TABLE sh_spotify_artist_daily ADD COLUMN actual_collected_at INTEGER;

-- Open-run seeks (oldest incomplete run, stale-day list/probe) filtered
-- status<>'complete' over the whole run history through the snapshot_date
-- primary key. The partial index holds only the handful of open runs.
-- Note: SQLite only proves the partial predicate from a literal
-- status<>'complete' term, so the status='stale' readers spell it out.
CREATE INDEX IF NOT EXISTS idx_sh_spotify_collection_runs_open
  ON sh_spotify_collection_runs(snapshot_date)
  WHERE status<>'complete';

-- Latest-snapshot-per-artist readers (read-model detail, playcount API)
-- seek artist_key first; the (snapshot_date,artist_key) primary key cannot
-- serve them without scanning every day.
CREATE INDEX IF NOT EXISTS idx_sh_spotify_artist_daily_artist_date
  ON sh_spotify_artist_daily(artist_key, snapshot_date DESC);

-- Bounded backfill: only the last three summary days, which is all the
-- 48-hour audit window can read. Older rows stay NULL until a writer
-- refreshes that date. Replaying recomputes the then-current three days
-- from the daily rows, so it is idempotent.
WITH latest AS (
  SELECT MAX(snapshot_date) AS snapshot_date
  FROM sh_spotify_artist_daily
),
actual AS (
  SELECT
    daily.snapshot_date,
    target.artist_key,
    SUM(CASE WHEN COALESCE(daily.is_carried_forward,0)=0 THEN 1 ELSE 0 END)
      AS actual_track_count,
    MAX(CASE WHEN COALESCE(daily.is_carried_forward,0)=0
      THEN daily.collected_at END) AS actual_collected_at
  FROM sh_spotify_playcount_daily AS daily
  INNER JOIN sh_spotify_track_targets AS target ON target.track_id=daily.track_id
  WHERE daily.snapshot_date >= date((SELECT snapshot_date FROM latest), '-2 days')
  GROUP BY daily.snapshot_date,target.artist_key
)
UPDATE sh_spotify_artist_daily
SET
  actual_track_count=COALESCE((
    SELECT actual.actual_track_count
    FROM actual
    WHERE actual.snapshot_date=sh_spotify_artist_daily.snapshot_date
      AND actual.artist_key=sh_spotify_artist_daily.artist_key
  ), 0),
  actual_collected_at=(
    SELECT actual.actual_collected_at
    FROM actual
    WHERE actual.snapshot_date=sh_spotify_artist_daily.snapshot_date
      AND actual.artist_key=sh_spotify_artist_daily.artist_key
  )
WHERE snapshot_date >= date((SELECT MAX(snapshot_date) FROM sh_spotify_artist_daily), '-2 days');
