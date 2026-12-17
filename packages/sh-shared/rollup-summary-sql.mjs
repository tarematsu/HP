// Rollup summary SQL shared by the live maintenance path
// (worker/src/rollup-maintenance.js) and the Pages gap-repair script
// (worker/scripts/repair-pages-summary-gaps.mjs). The minute query seeks the
// canonical minute_at index once, materializes only compact fact columns for
// that day, selects the dominant channel, and only then joins context tables
// for that channel; routing it through the sh_channel_snapshots compatibility
// view can make SQLite materialize the full minute-fact history first.

export const SUMMARY_COLUMNS = `period_key,period_start,period_end,sample_count,reliable_sample_count,
listener_avg,listener_min,listener_max,stream_start,stream_end,stream_growth,
member_start,member_end,member_growth,likes_max,distinct_tracks,primary_host,
quality_score,quality_flags`;

function finite(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const MINUTE_STREAM_VALUE_SQL = `CASE
  WHEN source_code IN (3,4) THEN CASE WHEN total_listens>0 THEN total_listens END
  WHEN current_stream_count IS NOT NULL
  AND current_stream_count>0 AND current_stream_count IS NOT total_listens
  THEN current_stream_count END`;
const MINUTE_DAILY_ROWS_CTE = `WITH daily_fact_rows AS MATERIALIZED (
  SELECT
    f.id,f.minute_at AS observed_at,f.channel_id,f.listener_count,f.source_code,
    f.total_member_count,f.reported_total_listens,f.reported_current_stream_count,
    f.broadcast_session_id
  FROM sh_minute_facts AS f INDEXED BY idx_sh_minute_facts_time
  WHERE f.minute_at>=?1 AND f.minute_at<?2
), selected_channel AS (
  SELECT channel_id FROM daily_fact_rows
  GROUP BY channel_id
  ORDER BY COUNT(*) DESC,MAX(observed_at) DESC,channel_id ASC
  LIMIT 1
), selected_rows AS MATERIALIZED (
  SELECT
    f.id,f.observed_at,f.channel_id,f.listener_count,f.source_code,
    COALESCE(d.last_total_member_count,f.total_member_count) AS total_member_count,
    f.reported_total_listens AS total_listens,
    f.reported_current_stream_count AS current_stream_count,
    h.current_handle AS host_handle
  FROM daily_fact_rows AS f
  LEFT JOIN sh_minute_fact_context_v2 AS c ON c.fact_id=f.id
  LEFT JOIN sh_broadcast_sessions AS session ON session.id=f.broadcast_session_id
  LEFT JOIN sh_hosts AS h ON h.id=COALESCE(c.host_id_override,session.host_id)
  LEFT JOIN sh_total_member_daily_latest AS d
    ON d.channel_id=f.channel_id
    AND d.day_at=(f.observed_at/86400000)*86400000
  WHERE f.channel_id=(SELECT channel_id FROM selected_channel)
)`;
export const MINUTE_DAILY_SUMMARY_SQL = `${MINUTE_DAILY_ROWS_CTE}
SELECT
  channel_id,MIN(observed_at) AS period_start,MAX(observed_at) AS period_end,
  COUNT(*) AS sample_count,COUNT(listener_count) AS reliable_sample_count,
  AVG(listener_count) AS listener_avg,MIN(listener_count) AS listener_min,
  MAX(listener_count) AS listener_max,NULL AS likes_max,NULL AS distinct_tracks,1 AS quality_score,
  (SELECT ${MINUTE_STREAM_VALUE_SQL} FROM selected_rows
   WHERE ${MINUTE_STREAM_VALUE_SQL} IS NOT NULL
   ORDER BY observed_at ASC,id ASC LIMIT 1) AS stream_start,
  (SELECT ${MINUTE_STREAM_VALUE_SQL} FROM selected_rows
   WHERE ${MINUTE_STREAM_VALUE_SQL} IS NOT NULL
   ORDER BY observed_at DESC,id DESC LIMIT 1) AS stream_end,
  (SELECT total_member_count FROM selected_rows
   WHERE total_member_count IS NOT NULL
   ORDER BY observed_at ASC,id ASC LIMIT 1) AS member_start,
  (SELECT total_member_count FROM selected_rows
   WHERE total_member_count IS NOT NULL
   ORDER BY observed_at DESC,id DESC LIMIT 1) AS member_end,
  (SELECT host_handle FROM selected_rows
   WHERE host_handle IS NOT NULL AND host_handle<>''
   GROUP BY host_handle ORDER BY COUNT(*) DESC,host_handle ASC LIMIT 1) AS primary_host
FROM selected_rows
GROUP BY channel_id`;

export const SUMMARY_BOUNDARIES_SQL = `SELECT
    (SELECT stream_start FROM sh_daily_summary
     WHERE period_key>=?1 AND period_key<?2 AND stream_start IS NOT NULL
     ORDER BY period_key ASC LIMIT 1) AS stream_start,
    (SELECT stream_end FROM sh_daily_summary
     WHERE period_key>=?1 AND period_key<?2 AND stream_end IS NOT NULL
     ORDER BY period_key DESC LIMIT 1) AS stream_end,
    (SELECT member_start FROM sh_daily_summary
     WHERE period_key>=?1 AND period_key<?2 AND member_start IS NOT NULL
     ORDER BY period_key ASC LIMIT 1) AS member_start,
    (SELECT member_end FROM sh_daily_summary
     WHERE period_key>=?1 AND period_key<?2 AND member_end IS NOT NULL
     ORDER BY period_key DESC LIMIT 1) AS member_end,
    (SELECT primary_host FROM sh_daily_summary
     WHERE period_key>=?1 AND period_key<?2 AND primary_host IS NOT NULL AND primary_host<>''
     GROUP BY primary_host ORDER BY SUM(reliable_sample_count) DESC,primary_host ASC LIMIT 1) AS primary_host`;

export const DAILY_SUMMARY_AGGREGATE_SQL = `SELECT MIN(period_start) AS period_start,MAX(period_end) AS period_end,
      SUM(sample_count) AS sample_count,SUM(reliable_sample_count) AS reliable_sample_count,
      CASE WHEN SUM(CASE WHEN listener_avg IS NOT NULL THEN reliable_sample_count ELSE 0 END)>0
        THEN SUM(listener_avg*reliable_sample_count)
          /SUM(CASE WHEN listener_avg IS NOT NULL THEN reliable_sample_count ELSE 0 END) END AS listener_avg,
      MIN(listener_min) AS listener_min,MAX(listener_max) AS listener_max,
      MAX(likes_max) AS likes_max,NULL AS distinct_tracks,
      CASE WHEN SUM(reliable_sample_count)>0
        THEN SUM(quality_score*reliable_sample_count)/SUM(reliable_sample_count) ELSE 1 END AS quality_score
    FROM sh_daily_summary WHERE period_key>=? AND period_key<?`;

// Insert-or-replace one daily/weekly/monthly summary row. Callers keep their
// own sample-count validation (and error wording) via `validate`, which runs
// only after the empty-aggregate guard, matching both historical call sites.
export async function upsertSummaryRow(db, table, key, aggregate, boundaries, updatedAt, qualityFlags, validate) {
  if (!aggregate || Number(aggregate.sample_count || 0) < 1) return false;
  validate?.();
  const sampleCount = Number(aggregate.sample_count || 0);
  const reliableSampleCount = Number(aggregate.reliable_sample_count ?? sampleCount);
  const streamStart = finite(boundaries?.stream_start);
  const streamEnd = finite(boundaries?.stream_end);
  const memberStart = finite(boundaries?.member_start);
  const memberEnd = finite(boundaries?.member_end);
  await db.prepare(`INSERT INTO ${table}(
      period_key,period_start,period_end,sample_count,reliable_sample_count,
      listener_avg,listener_min,listener_max,stream_start,stream_end,stream_growth,
      member_start,member_end,member_growth,likes_max,distinct_tracks,primary_host,
      quality_score,quality_flags,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(period_key) DO UPDATE SET
      period_start=excluded.period_start,period_end=excluded.period_end,
      sample_count=excluded.sample_count,reliable_sample_count=excluded.reliable_sample_count,
      listener_avg=excluded.listener_avg,listener_min=excluded.listener_min,
      listener_max=excluded.listener_max,stream_start=excluded.stream_start,
      stream_end=excluded.stream_end,stream_growth=excluded.stream_growth,
      member_start=excluded.member_start,member_end=excluded.member_end,
      member_growth=excluded.member_growth,likes_max=excluded.likes_max,
      distinct_tracks=excluded.distinct_tracks,primary_host=excluded.primary_host,
      quality_score=excluded.quality_score,quality_flags=excluded.quality_flags,
      updated_at=excluded.updated_at`).bind(
    key, finite(aggregate.period_start), finite(aggregate.period_end),
    sampleCount, reliableSampleCount,
    finite(aggregate.listener_avg), finite(aggregate.listener_min), finite(aggregate.listener_max),
    streamStart, streamEnd,
    streamStart != null && streamEnd != null && streamEnd >= streamStart ? streamEnd - streamStart : null,
    memberStart, memberEnd, memberStart != null && memberEnd != null ? memberEnd - memberStart : null,
    finite(aggregate.likes_max), finite(aggregate.distinct_tracks), boundaries?.primary_host || null,
    finite(aggregate.quality_score) ?? 1, qualityFlags, updatedAt,
  ).run();
  return true;
}
