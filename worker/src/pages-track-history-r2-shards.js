import { trackHistoryDayObjectKey, loadTrackHistoryDayReadModel, TRACK_HISTORY_DAY_MODEL_VERSION as DAY_MODEL_VERSION } from './pages-track-history-day-reader.js';
import { updateTrackHistoryDayIndex } from './pages-track-history-day-index.js';
import { DAY_MS } from './shared-utils.js';

export { trackHistoryDayObjectKey, loadTrackHistoryDayReadModel };

export const PLAYBACK_EVENT_HISTORY_SQL = `SELECT
    period_key AS play_date,
    track_id,
    MIN(played_at) AS played_at,
    MIN(played_at) AS first_played_at,
    MAX(played_at) AS last_played_at,
    COUNT(*) AS play_count
  FROM sh_track_plays
  WHERE period_key=? AND played_at>=? AND played_at<?
  GROUP BY period_key,track_id
  ORDER BY first_played_at ASC
  LIMIT ?`;

function validTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : null;
}

function dayText(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function trackRowKey(row) {
  const trackId = Number(row?.track_id);
  if (Number.isSafeInteger(trackId) && trackId > 0) {
    return `${row.play_date || ''}|track:${trackId}`;
  }
  return [
    row.play_date || '',
    row.stationhead_track_id ?? '',
    row.isrc || '',
    row.spotify_id || '',
    row.queue_track_id ?? '',
    row.position ?? '',
    row.first_played_at ?? row.played_at ?? '',
  ].join('|');
}

export async function saveTrackHistoryDayReadModel(r2, range, rows, metadata = {}) {
  const from = validTimestamp(range?.fromTs);
  const to = validTimestamp(range?.toTs);
  if (from == null || to == null || to - from !== DAY_MS) {
    throw new Error('track-history day read-model range is invalid');
  }
  const day = dayText(from);
  const source = metadata.source || 'buddies';
  const key = trackHistoryDayObjectKey(day, source);
  const sortedRows = [...(rows || [])].sort((left, right) => (
    Number(left?.first_played_at ?? left?.played_at ?? 0)
      - Number(right?.first_played_at ?? right?.played_at ?? 0)
      || trackRowKey(left).localeCompare(trackRowKey(right))
  ));
  const updatedAt = validTimestamp(metadata.updated_at) ?? Date.now();
  const sourceRowCount = Math.max(0, Number(metadata.source_row_count || 0));
  await r2.put(key, JSON.stringify({
    version: DAY_MODEL_VERSION,
    day,
    updated_at: updatedAt,
    rows: sortedRows,
    source_row_count: sourceRowCount,
    excluded_dates: Array.isArray(metadata.excluded_dates) ? metadata.excluded_dates : [],
  }), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });
  await updateTrackHistoryDayIndex(r2, day, sortedRows.length > 0, updatedAt, sourceRowCount, source);
  return { key, day, rows: sortedRows.length, plays: sourceRowCount };
}

