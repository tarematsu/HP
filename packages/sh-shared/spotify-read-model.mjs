const SAKURAZAKA = Object.freeze({ key: 'sakurazaka46', name: '櫻坂46' });
const NOGIZAKA = Object.freeze({ key: 'nogizaka46', name: '乃木坂46' });
const HINATAZAKA = Object.freeze({ key: 'hinatazaka46', name: '日向坂46' });

export const SPOTIFY_DETAIL_ARTISTS = Object.freeze([SAKURAZAKA, NOGIZAKA, HINATAZAKA]);
export const SPOTIFY_DEFAULT_ARTIST_KEY = SAKURAZAKA.key;
export const SPOTIFY_TREND_START_DATE = '2026-09-28';
// Trend/chart/monthly history is a rolling window, not an ever-growing
// archive: the artist chart alone adds ~200 rows/day to every read-model
// load, so an unbounded window makes each deploy bootstrap and publish
// read more D1 rows forever.
export const SPOTIFY_READ_MODEL_WINDOW_DAYS = 120;

export function spotifyReadModelWindowStart(now = Date.now()) {
  const at = Number(now);
  const base = Number.isFinite(at) && at > 0 ? at : Date.now();
  const rolling = new Date(base - (SPOTIFY_READ_MODEL_WINDOW_DAYS - 1) * 86_400_000)
    .toISOString().slice(0, 10);
  return rolling > SPOTIFY_TREND_START_DATE ? rolling : SPOTIFY_TREND_START_DATE;
}

function windowStartDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
    ? String(value)
    : SPOTIFY_TREND_START_DATE;
}

export function spotifyLatestDetailSql() {
  return `SELECT
    target.artist_key,
    d.snapshot_date,
    ref.track_id,
    d.track_id AS spotify_track_id,
    track.name,
    d.playcount,
    d.delta,
    d.collected_at,
    COALESCE(d.is_carried_forward,0) AS is_carried_forward
  FROM sh_spotify_track_targets AS target INDEXED BY idx_sh_spotify_track_targets_artist
  INNER JOIN sh_spotify_playcount_daily AS d
    ON d.track_id=target.track_id AND d.snapshot_date=?
  INNER JOIN sh_spotify_tracks AS track ON track.track_id=d.track_id
  LEFT JOIN music_service_track_refs AS ref
    ON ref.service='spotify' AND ref.source_track_id=d.track_id
  WHERE target.artist_key=?
  ORDER BY
    CASE WHEN d.delta IS NULL THEN 1 ELSE 0 END,
    d.delta DESC,
    d.playcount DESC,
    track.name COLLATE NOCASE ASC,
    d.track_id ASC`;
}

export function spotifyTrendSql(startDate = SPOTIFY_TREND_START_DATE) {
  return `WITH latest_ranking_date AS (
    SELECT MAX(ranking_date) AS ranking_date FROM sh_spotify_top20_history
  ), current_rank AS (
    SELECT h.artist_key,h.rank
    FROM sh_spotify_top20_history h
    INNER JOIN latest_ranking_date latest ON latest.ranking_date=h.ranking_date
  )
  SELECT
    daily.artist_key,
    artist.artist_name,
    current_rank.rank AS current_rank,
    daily.snapshot_date,
    daily.total_delta,
    daily.top10_delta,
    daily.top10_year_delta
  FROM sh_spotify_artist_daily daily
  INNER JOIN sh_spotify_artists artist ON artist.artist_key=daily.artist_key
  LEFT JOIN current_rank ON current_rank.artist_key=daily.artist_key
  WHERE daily.snapshot_date >= '${windowStartDate(startDate)}'
  ORDER BY
    CASE WHEN current_rank.rank IS NULL THEN 1 ELSE 0 END,
    current_rank.rank ASC,
    artist.artist_name COLLATE NOCASE ASC,
    daily.snapshot_date ASC`;
}

export function spotifyArtistChartSql(startDate = SPOTIFY_TREND_START_DATE) {
  return `SELECT
    chart.chart_date,
    chart.artist_key,
    chart.artist_name,
    chart.rank,
    chart.previous_rank,
    chart.peak_rank,
    chart.streak,
    chart.observed_at
  FROM sh_spotify_artist_chart_daily chart
  WHERE chart.chart_date >= '${windowStartDate(startDate)}'
  ORDER BY chart.chart_date ASC,chart.rank ASC,chart.artist_name COLLATE NOCASE ASC`;
}

export function spotifyMonthlyListenersSql(startDate = null) {
  const windowFilter = startDate == null
    ? ''
    : `WHERE daily.snapshot_date >= '${windowStartDate(startDate)}'`;
  return `WITH latest_ranking_date AS (
    SELECT MAX(ranking_date) AS ranking_date FROM sh_spotify_top20_history
  ), current_rank AS (
    SELECT history.artist_key,history.rank
    FROM sh_spotify_top20_history history
    INNER JOIN latest_ranking_date latest ON latest.ranking_date=history.ranking_date
  )
  SELECT
    daily.snapshot_date,
    daily.artist_key,
    artist.artist_name,
    daily.monthly_listeners,
    daily.collected_at,
    current_rank.rank AS current_rank
  FROM sh_spotify_artist_monthly_listeners_daily daily
  INNER JOIN sh_spotify_artists artist ON artist.artist_key=daily.artist_key
  LEFT JOIN current_rank ON current_rank.artist_key=daily.artist_key
  ${windowFilter}
  ORDER BY daily.snapshot_date ASC,artist.artist_name COLLATE NOCASE ASC`;
}

function integer(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function normalizedTrackName(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('ja-JP')
    .replace(/\s+/gu, ' ')
    .trim();
}

function dedupeTrackRows(rows = []) {
  const unique = new Map();
  for (const row of rows) {
    const canonicalId = integer(row?.track_id);
    const key = canonicalId != null
      ? `track:${canonicalId}`
      : normalizedTrackName(row?.name) || `spotify:${String(row?.spotify_track_id || '')}`;
    const current = unique.get(key);
    if (!current) {
      unique.set(key, { ...row });
      continue;
    }

    const currentPlaycount = Math.max(0, integer(current.playcount) ?? 0);
    const nextPlaycount = Math.max(0, integer(row?.playcount) ?? 0);
    if (nextPlaycount > currentPlaycount) {
      current.track_id = row.track_id;
      current.spotify_track_id = row.spotify_track_id;
      current.name = row.name;
      current.playcount = row.playcount;
    }

    const currentDelta = integer(current.delta);
    const nextDelta = integer(row?.delta);
    if (currentDelta == null || (nextDelta != null && nextDelta > currentDelta)) {
      current.delta = row.delta;
    }
    current.collected_at = Math.max(integer(current.collected_at) ?? 0, integer(row?.collected_at) ?? 0);
    current.is_carried_forward = Number(current.is_carried_forward) === 1 && Number(row?.is_carried_forward) === 1 ? 1 : 0;
  }
  return [...unique.values()];
}

function compareTrackRows(a, b) {
  const aDelta = integer(a?.delta);
  const bDelta = integer(b?.delta);
  if (aDelta == null && bDelta != null) return 1;
  if (aDelta != null && bDelta == null) return -1;
  if (aDelta != null && bDelta != null && aDelta !== bDelta) return bDelta - aDelta;

  const aPlaycount = Math.max(0, integer(a?.playcount) ?? 0);
  const bPlaycount = Math.max(0, integer(b?.playcount) ?? 0);
  if (aPlaycount !== bPlaycount) return bPlaycount - aPlaycount;

  const byName = String(a?.name || '').localeCompare(String(b?.name || ''), 'ja', { sensitivity: 'base' });
  if (byName !== 0) return byName;
  return String(a?.track_id || '').localeCompare(String(b?.track_id || ''));
}

export function spotifyPayload(artist, rows = []) {
  // A missing daily baseline is unknown, not zero: a newly discovered older
  // track must not contribute its entire lifetime count to the daily aggregate.
  // Current-year release baselines are assigned by the daily finalizer.
  const uniqueRows = dedupeTrackRows(rows).map((row) => {
    const playcount = Math.max(0, integer(row.playcount) ?? 0);
    const delta = integer(row.delta);
    // A zero count with a large negative delta is a failed cumulative observation,
    // not a real loss of historical streams. Recover the previous count from
    // current - delta and expose this row as carried forward.
    if (playcount === 0 && delta != null && delta < 0) {
      return { ...row, playcount: playcount - delta, delta: 0, is_carried_forward: 1 };
    }
    return { ...row, playcount, delta };
  }).sort(compareTrackRows);
  const tracks = uniqueRows.map((row, index) => ({
    rank: index + 1,
    track_id: integer(row.track_id),
    spotify_track_id: String(row.spotify_track_id || ''),
    name: String(row.name || '').trim() || '曲名不明',
    playcount: Math.max(0, integer(row.playcount) ?? 0),
    delta: integer(row.delta),
    is_carried_forward: Number(row.is_carried_forward) === 1,
    collected_at: integer(row.collected_at),
  }));
  const snapshotDate = uniqueRows.length ? String(uniqueRows[0].snapshot_date || '') : null;
  const carriedForward = tracks.length > 0 && tracks.every((track) => track.is_carried_forward);
  const deltas = tracks.map((track) => track.delta).filter((value) => value != null);
  return {
    artist,
    snapshot_date: snapshotDate,
    carried_forward: carriedForward,
    track_count: tracks.length,
    unresolved_track_count: tracks.filter((track) => track.track_id == null).length,
    total_delta: deltas.length ? deltas.reduce((sum, value) => sum + value, 0) : null,
    tracks,
  };
}

export function spotifyTrend(rows = []) {
  const trend = {};
  for (const row of rows) {
    const artistKey = String(row?.artist_key || '').trim();
    if (!artistKey) continue;
    const snapshotDate = String(row?.snapshot_date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) continue;
    if (!trend[artistKey]) trend[artistKey] = [];
    trend[artistKey].push({
      snapshot_date: snapshotDate,
      artist_name: String(row?.artist_name || '').trim() || artistKey,
      current_rank: integer(row?.current_rank),
      total_delta: integer(row?.total_delta),
      top10_delta: integer(row?.top10_delta),
      top10_year_delta: integer(row?.top10_year_delta),
    });
  }
  return trend;
}

export function spotifyArtistChart(rows = []) {
  const days = new Map();
  let latestChartDate = null;
  let latestObservedAt = null;
  for (const row of rows) {
    const chartDate = String(row?.chart_date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chartDate)) continue;
    const rank = integer(row?.rank);
    if (rank == null || rank < 1 || rank > 200) continue;
    if (!days.has(chartDate)) days.set(chartDate, []);
    days.get(chartDate).push({
      artist_key: String(row?.artist_key || '').trim(),
      artist_name: String(row?.artist_name || '').trim() || String(row?.artist_key || '').trim(),
      rank,
      previous_rank: integer(row?.previous_rank),
      peak_rank: integer(row?.peak_rank),
      streak: integer(row?.streak),
    });
    if (latestChartDate == null || chartDate > latestChartDate) latestChartDate = chartDate;
    const observedAt = integer(row?.observed_at);
    if (observedAt != null && (latestObservedAt == null || observedAt > latestObservedAt)) {
      latestObservedAt = observedAt;
    }
  }
  return {
    chart_id: 'artist-jp-daily',
    latest_chart_date: latestChartDate,
    latest_observed_at: latestObservedAt,
    days: [...days.entries()].map(([chart_date, entries]) => ({ chart_date, entries })),
  };
}

function patchTrendTotals(trend, groups) {
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    const payload = groups[artist.key];
    const latestTrendPoint = (trend[artist.key] || [])
      .find((point) => point.snapshot_date === payload?.snapshot_date);
    if (latestTrendPoint && payload?.total_delta != null) latestTrendPoint.total_delta = payload.total_delta;
  }
}

export function spotifyReadModel(latestRows = [], trendRows = [], artistChartRows = []) {
  const sakurazakaRows = latestRows.filter((row) => String(row?.artist_key || '') === SPOTIFY_DEFAULT_ARTIST_KEY);
  const payload = spotifyPayload(SAKURAZAKA, sakurazakaRows);
  const trend = spotifyTrend(trendRows);
  const latestTrendPoint = (trend[SPOTIFY_DEFAULT_ARTIST_KEY] || [])
    .find((point) => point.snapshot_date === payload.snapshot_date);
  if (latestTrendPoint && payload.total_delta != null) latestTrendPoint.total_delta = payload.total_delta;
  return {
    default_artist: SPOTIFY_DEFAULT_ARTIST_KEY,
    groups: { [SPOTIFY_DEFAULT_ARTIST_KEY]: payload },
    trend,
    artist_chart: spotifyArtistChart(artistChartRows),
  };
}

export function spotifyReadModelAll(latestRows = [], trendRows = [], artistChartRows = []) {
  const groups = {};
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    groups[artist.key] = spotifyPayload(
      artist,
      latestRows.filter((row) => String(row?.artist_key || '') === artist.key),
    );
  }
  const trend = spotifyTrend(trendRows);
  patchTrendTotals(trend, groups);
  return {
    default_artist: SPOTIFY_DEFAULT_ARTIST_KEY,
    detail_artists: SPOTIFY_DETAIL_ARTISTS,
    groups,
    trend,
    artist_chart: spotifyArtistChart(artistChartRows),
  };
}

export function spotifyMonthlyListenersTrend(rows = []) {
  const trend = {};
  let latestSnapshotDate = null;
  for (const row of rows) {
    const artistKey = String(row?.artist_key || '').trim();
    const snapshotDate = String(row?.snapshot_date || '').trim();
    const monthlyListeners = integer(row?.monthly_listeners);
    if (!artistKey || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) || monthlyListeners == null || monthlyListeners < 0) continue;
    if (!trend[artistKey]) trend[artistKey] = [];
    trend[artistKey].push({
      snapshot_date: snapshotDate,
      artist_name: String(row?.artist_name || '').trim() || artistKey,
      current_rank: integer(row?.current_rank),
      monthly_listeners: monthlyListeners,
      collected_at: integer(row?.collected_at),
    });
    if (latestSnapshotDate == null || snapshotDate > latestSnapshotDate) latestSnapshotDate = snapshotDate;
  }
  return { latest_snapshot_date: latestSnapshotDate, trend };
}
