import {
  SPOTIFY_DETAIL_ARTISTS,
  spotifyArtistChartSql,
  spotifyMonthlyListenersSql,
  spotifyReadModelAll,
  spotifyReadModelWindowStart,
  spotifyTrendSql,
} from 'sh-shared/spotify-read-model.mjs';
import { pagesR2ResponseKey, saveMaterializedR2Response } from './pages-response-r2.js';
import { loadSpotifyLatestDetailRows } from './spotify-read-model-detail.js';

export const SPOTIFY_READ_MODEL_KEY = 'spotify-playcounts';
export const SPOTIFY_READ_MODEL_REFRESH_TYPE = 'spotify-read-model-refresh';

const RESPONSE_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
});
const MAX_REFRESH_MARKERS = 12;
const RENDERER_REVISION = 'spotify-event-v4';

function rows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}

function metadataObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

async function existingRecord(r2, key) {
  if (typeof r2?.get !== 'function') return null;
  const object = await r2.get(key);
  if (!object) return null;
  try {
    return {
      body: await object.text(),
      metadata: metadataObject(object.customMetadata),
    };
  } catch {
    return null;
  }
}

function recordModel(record) {
  if (typeof record?.body !== 'string') return null;
  try {
    const parsed = JSON.parse(record.body);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isDateString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isNullableDate(value) {
  return value === null || isDateString(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableFiniteNumber(value) {
  return value === null || isFiniteNumber(value);
}

function isArtistRef(value) {
  return isRecord(value)
    && typeof value.key === 'string' && value.key !== ''
    && typeof value.name === 'string';
}

// A previous model is only reused section-by-section when it was rendered by
// this exact renderer and every section still has the shape that renderer
// writes; anything else (bootstrap, corrupt body, older revision) reloads all
// sections so a scoped publish can never propagate a malformed section.
function reusablePreviousModel(previous) {
  if (previous?.metadata?.renderer_revision !== RENDERER_REVISION) return null;
  const model = recordModel(previous);
  if (!model || model.ok !== true) return null;
  if (typeof model.default_artist !== 'string' || !model.default_artist) return null;
  if (!Array.isArray(model.detail_artists) || !model.detail_artists.length
    || !model.detail_artists.every(isArtistRef)) return null;
  if (!isRecord(model.groups)) return null;
  for (const artist of SPOTIFY_DETAIL_ARTISTS) {
    const group = model.groups[artist.key];
    if (!isRecord(group) || !isArtistRef(group.artist)
      || !isNullableDate(group.snapshot_date)
      || typeof group.carried_forward !== 'boolean'
      || !isFiniteNumber(group.track_count)
      || !isFiniteNumber(group.unresolved_track_count)
      || !isNullableFiniteNumber(group.total_delta)
      || !Array.isArray(group.tracks)
      || !group.tracks.every((track) => isRecord(track)
        && isFiniteNumber(track.rank)
        && isNullableFiniteNumber(track.track_id)
        && typeof track.spotify_track_id === 'string'
        && typeof track.name === 'string'
        && isFiniteNumber(track.playcount)
        && isNullableFiniteNumber(track.delta)
        && typeof track.is_carried_forward === 'boolean'
        && isNullableFiniteNumber(track.collected_at))) return null;
  }
  if (!isRecord(model.trend)) return null;
  for (const points of Object.values(model.trend)) {
    if (!Array.isArray(points)
      || !points.every((point) => isRecord(point)
        && isDateString(point.snapshot_date)
        && typeof point.artist_name === 'string'
        && isNullableFiniteNumber(point.current_rank)
        && isNullableFiniteNumber(point.total_delta)
        && isNullableFiniteNumber(point.top10_delta)
        && isNullableFiniteNumber(point.top10_year_delta))) return null;
  }
  const chart = model.artist_chart;
  if (!isRecord(chart) || typeof chart.chart_id !== 'string'
    || !isNullableDate(chart.latest_chart_date)
    || !isNullableFiniteNumber(chart.latest_observed_at)
    || !Array.isArray(chart.days)
    || !chart.days.every((day) => isRecord(day)
      && isDateString(day.chart_date)
      && Array.isArray(day.entries)
      && day.entries.every((entry) => isRecord(entry)
        && typeof entry.artist_key === 'string'
        && typeof entry.artist_name === 'string'
        && isFiniteNumber(entry.rank)
        && isNullableFiniteNumber(entry.previous_rank)
        && isNullableFiniteNumber(entry.peak_rank)
        && isNullableFiniteNumber(entry.streak)))) return null;
  if (!Array.isArray(model.monthly_listener_rows)
    || !model.monthly_listener_rows.every((row) => isRecord(row)
      && isDateString(row.snapshot_date)
      && typeof row.artist_key === 'string'
      && typeof row.artist_name === 'string'
      && isNullableFiniteNumber(row.monthly_listeners)
      && isNullableFiniteNumber(row.collected_at)
      && isNullableFiniteNumber(row.current_rank))) return null;
  return model;
}

// Sections each refresh reason can change. Detail and trend always move
// together (the trend's latest total is patched from the detail groups), and
// the chart section includes its sync confirmation. A batch unions the scopes
// of its messages; an unknown reason, or no messages at all, returns null and
// forces a full reload.
function refreshScope(messages) {
  if (!messages.length) return null;
  const scope = new Set();
  for (const message of messages) {
    const reason = String(message?.reason || '').trim();
    if (reason === 'playcount-complete' || reason === 'playcount-carry-forward') {
      scope.add('detail');
      scope.add('trend');
    } else if (reason === 'monthly-listeners-complete') {
      scope.add('monthly');
    } else if (reason === 'artist-chart') {
      scope.add('chart');
    } else {
      return null;
    }
  }
  return scope;
}

// Reused history sections are pruned to the same rolling window the SQL
// applies on a reload (snapshot_date/chart_date >= windowStart), including
// dropping trend artists whose points have all aged out.
function prunedTrend(trend, windowStart) {
  const pruned = {};
  for (const [artistKey, points] of Object.entries(trend)) {
    const kept = points.filter((point) => point.snapshot_date >= windowStart);
    if (kept.length) pruned[artistKey] = kept;
  }
  return pruned;
}

function prunedArtistChart(chart, windowStart) {
  // latest_chart_date/latest_observed_at are the sync confirmation, not rows:
  // a full reload re-derives them from chart sync even when every chart day
  // has aged out of the window, so they survive day pruning.
  return { ...chart, days: chart.days.filter((day) => day.chart_date >= windowStart) };
}

function groupSnapshotDates(model) {
  return {
    sakurazaka46: model.groups?.sakurazaka46?.snapshot_date ?? null,
    nogizaka46: model.groups?.nogizaka46?.snapshot_date ?? null,
    hinatazaka46: model.groups?.hinatazaka46?.snapshot_date ?? null,
  };
}

function monthlyListenerRevision(monthlyListenerRows) {
  let latestDate = '';
  let latestCollectedAt = 0;
  for (const row of monthlyListenerRows) {
    const date = String(row?.snapshot_date || '');
    const collectedAt = Number(row?.collected_at || 0);
    if (date > latestDate) latestDate = date;
    if (Number.isFinite(collectedAt) && collectedAt > latestCollectedAt) latestCollectedAt = collectedAt;
  }
  return `${latestDate}:${latestCollectedAt}:${monthlyListenerRows.length}`;
}

function refreshMessages(values) {
  return (Array.isArray(values) ? values : [])
    .map((value) => value?.body && typeof value.body === 'object' ? value.body : value)
    .filter((value) => value && typeof value === 'object' && !Array.isArray(value));
}

export function spotifyReadModelRefreshMarker(message = {}) {
  const reason = String(message?.reason || '').trim();
  if (reason === 'playcount-complete') {
    const revision = String(message?.source_revision || '').trim();
    return revision ? `playcount-complete:${revision}` : null;
  }
  if (reason === 'monthly-listeners-complete') {
    const snapshotDate = String(message?.snapshot_date || '').trim();
    const revision = String(message?.source_revision || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) && revision
      ? `monthly-listeners-complete:${snapshotDate}:${revision}`
      : null;
  }
  if (reason === 'artist-chart') {
    const chartDate = String(message?.chart_date || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(chartDate) ? `artist-chart:${chartDate}` : null;
  }
  return null;
}

function recordRefreshMarkers(record) {
  try {
    const values = JSON.parse(record?.metadata?.refresh_markers_json || '[]');
    return Array.isArray(values)
      ? values.map((value) => String(value || '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function refreshesCoveredByRecord(record, messages) {
  if (!recordModel(record) || !messages.length) return false;
  const markers = messages.map(spotifyReadModelRefreshMarker);
  if (markers.some((marker) => !marker)) return false;
  const covered = new Set(recordRefreshMarkers(record));
  return markers.every((marker) => covered.has(marker));
}

function mergedRefreshMarkers(previous, messages) {
  const markers = [...recordRefreshMarkers(previous)];
  for (const message of messages) {
    const marker = spotifyReadModelRefreshMarker(message);
    if (!marker) continue;
    const existingIndex = markers.indexOf(marker);
    if (existingIndex >= 0) markers.splice(existingIndex, 1);
    markers.push(marker);
  }
  return markers.slice(-MAX_REFRESH_MARKERS);
}

function readModelResultFromRecord(record, key) {
  const model = recordModel(record);
  if (!model) return null;
  const snapshots = groupSnapshotDates(model);
  const monthlyListenerRows = Array.isArray(model.monthly_listener_rows)
    ? model.monthly_listener_rows
    : [];
  return {
    published: false,
    changed: false,
    skipped_d1: true,
    object_key: key,
    snapshot_date: snapshots.sakurazaka46,
    snapshot_dates: snapshots,
    chart_date: model.artist_chart?.latest_chart_date ?? null,
    monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows),
  };
}

export function spotifyReadModelRefreshMessage(reason, detail = {}) {
  return {
    message_type: SPOTIFY_READ_MODEL_REFRESH_TYPE,
    message_version: 1,
    reason: String(reason || 'spotify-data'),
    ...detail,
  };
}

export async function requestSpotifyReadModelRefresh(env, reason, detail = {}) {
  if (typeof env?.SPOTIFY_PLAYCOUNT_QUEUE?.send !== 'function') return false;
  await env.SPOTIFY_PLAYCOUNT_QUEUE.send(spotifyReadModelRefreshMessage(reason, detail));
  return true;
}

export async function publishSpotifyPagesReadModel(env, options = {}) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (typeof r2?.get !== 'function' || typeof r2?.put !== 'function') {
    throw new Error('PAGES_RESPONSE_R2 binding is required for Spotify read-model refresh');
  }
  const key = pagesR2ResponseKey(SPOTIFY_READ_MODEL_KEY);
  if (!key) throw new Error('Spotify read-model R2 key is unavailable');

  const messages = refreshMessages(options.refreshMessages);
  const previous = Object.hasOwn(options, 'previousRecord')
    ? options.previousRecord
    : await existingRecord(r2, key);
  if (messages.length && refreshesCoveredByRecord(previous, messages)) {
    return readModelResultFromRecord(previous, key);
  }

  const db = env?.OTHER_DB;
  if (!db?.prepare) throw new Error('OTHER_DB binding is required for Spotify read-model refresh');

  const windowStart = spotifyReadModelWindowStart(options.now ?? Date.now());
  // Reload only the sections this batch's reasons can change and reuse the
  // rest of the previous model; without a reusable previous model (bootstrap,
  // corrupt/shape/revision mismatch, unknown or absent reasons) every section
  // reloads exactly as before.
  const scope = refreshScope(messages);
  const previousModel = scope ? reusablePreviousModel(previous) : null;
  const reloads = (section) => !previousModel || scope.has(section);
  const [latestRows, trendResult, artistChartResult, monthlyListenersResult, chartSync] = await Promise.all([
    reloads('detail') ? loadSpotifyLatestDetailRows(db) : null,
    reloads('trend') ? db.prepare(spotifyTrendSql(windowStart)).all() : null,
    reloads('chart') ? db.prepare(spotifyArtistChartSql(windowStart)).all() : null,
    reloads('monthly') ? db.prepare(spotifyMonthlyListenersSql(windowStart)).all() : null,
    reloads('chart')
      ? db.prepare('SELECT latest_chart_date,latest_observed_at FROM sh_spotify_artist_chart_sync_state WHERE id=1').first()
      : null,
  ]);
  // Fresh sections are only consulted for reloaded scopes; detail and trend
  // are always reloaded together, so the trend total patched from the detail
  // groups stays consistent, and reused groups/trend were patched when the
  // previous model was published.
  const fresh = spotifyReadModelAll(latestRows ?? [], rows(trendResult), rows(artistChartResult));
  const monthlyListenerRows = reloads('monthly')
    ? rows(monthlyListenersResult)
    : previousModel.monthly_listener_rows.filter((row) => row.snapshot_date >= windowStart);
  const model = {
    default_artist: reloads('detail') ? fresh.default_artist : previousModel.default_artist,
    detail_artists: reloads('detail') ? fresh.detail_artists : previousModel.detail_artists,
    groups: reloads('detail') ? fresh.groups : previousModel.groups,
    trend: reloads('trend') ? fresh.trend : prunedTrend(previousModel.trend, windowStart),
    artist_chart: reloads('chart')
      ? fresh.artist_chart
      : prunedArtistChart(previousModel.artist_chart, windowStart),
    monthly_listener_rows: monthlyListenerRows,
  };
  if (chartSync?.latest_chart_date && chartSync.latest_chart_date >= (model.artist_chart.latest_chart_date || '')) {
    model.artist_chart.latest_chart_date = chartSync.latest_chart_date;
    model.artist_chart.latest_observed_at = chartSync.latest_observed_at;
  }
  const body = JSON.stringify({ ok: true, ...model });

  const snapshots = groupSnapshotDates(model);
  const refreshMarkers = mergedRefreshMarkers(previous, messages);
  const previousMarkers = recordRefreshMarkers(previous);
  const markersChanged = JSON.stringify(refreshMarkers) !== JSON.stringify(previousMarkers);

  if (previous?.body === body && !markersChanged) {
    return {
      published: false,
      changed: false,
      skipped_d1: false,
      object_key: key,
      snapshot_date: snapshots.sakurazaka46,
      snapshot_dates: snapshots,
      chart_date: model.artist_chart?.latest_chart_date ?? null,
      monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows),
    };
  }

  const now = Number(options.now ?? Date.now());
  const sourceRevision = [
    'spotify-event',
    snapshots.sakurazaka46 ?? '',
    snapshots.nogizaka46 ?? '',
    snapshots.hinatazaka46 ?? '',
    model.artist_chart?.latest_chart_date ?? '',
    model.artist_chart?.latest_observed_at ?? '',
    monthlyListenerRevision(monthlyListenerRows),
    `w${windowStart}`,
  ].join(':');
  await saveMaterializedR2Response(
    r2,
    SPOTIFY_READ_MODEL_KEY,
    body,
    200,
    RESPONSE_HEADERS,
    Number.isFinite(now) ? now : Date.now(),
    0,
    {
      source_revision: sourceRevision,
      renderer_revision: RENDERER_REVISION,
      refresh_markers_json: JSON.stringify(refreshMarkers),
    },
  );
  return {
    published: true,
    changed: previous?.body !== body,
    skipped_d1: false,
    object_key: key,
    snapshot_date: snapshots.sakurazaka46,
    snapshot_dates: snapshots,
    chart_date: model.artist_chart?.latest_chart_date ?? null,
    monthly_listener_revision: monthlyListenerRevision(monthlyListenerRows),
  };
}

export async function processSpotifyReadModelRefreshBatch(batch, env) {
  const messages = [...(batch?.messages || [])];
  if (!messages.length) return { processed: 0, failed: 0, ignored: 0 };
  try {
    await publishSpotifyPagesReadModel(env, { refreshMessages: messages });
    for (const message of messages) message.ack?.();
    return { processed: messages.length, failed: 0, ignored: 0 };
  } catch (error) {
    for (const message of messages) message.retry?.();
    if (!messages.every((message) => typeof message.retry === 'function')) throw error;
    return { processed: 0, failed: messages.length, ignored: 0 };
  }
}

