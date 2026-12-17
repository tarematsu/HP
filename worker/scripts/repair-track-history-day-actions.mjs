import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { canonicalizeTrackRows } from '../../packages/sh-shared/canonical-track-rows.mjs';
import { mergeTrackRows } from '../../packages/sh-shared/track-history-merge.mjs';
import { applyTrackPeriodCompleteness } from '../../packages/sh-shared/period-completeness.mjs';
import { attachCompactTrackLikes, loadTrackLikeRows } from '../../packages/sh-shared/track-likes.mjs';
import { PERIOD_BOUNDARY_TOLERANCE_MS } from '../../packages/sh-shared/period-completeness.mjs';
import { PLAYBACK_EVENT_HISTORY_SQL } from '../src/pages-track-history-r2-shards.js';
import {
  loadDirectRevisionTrackHistoryData,
  loadTrackHistoryCoverageRows,
} from '../src/track-history-direct-revision-sql.js';
import { createWranglerRemoteD1 } from './remote-d1-adapter.mjs';
import { publishTrackHistoryR2DayRows } from './sync-track-history-r2-days-actions.mjs';

const DAY_MS = 86_400_000;
const TRACK_HISTORY_LIMIT = 40_000;
const factsDatabase = process.env.FACTS_DATABASE_NAME || 'stationhead-minute';
const buddiesDatabase = process.env.BUDDIES_DATABASE_NAME || 'stationhead-buddies';

function validDay(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const timestamp = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === text;
}

export function defaultRepairDay(now = Date.now()) {
  const timestamp = Number(now);
  if (!Number.isFinite(timestamp)) throw new Error('invalid Track History refresh time');
  const currentDayStart = Math.floor(timestamp / DAY_MS) * DAY_MS;
  return new Date(currentDayStart - DAY_MS).toISOString().slice(0, 10);
}

function remoteDatabase(database, tempPrefix) {
  return createWranglerRemoteD1({
    database,
    tempPrefix,
  });
}

function remoteMinuteDatabase() {
  return remoteDatabase(factsDatabase, '.track-history-day-repair-minute-');
}

function remoteBuddiesDatabase() {
  return remoteDatabase(buddiesDatabase, '.track-history-day-repair-buddies-');
}

async function loadPlaybackEventRows(db, targetDay, fromTs, toTs) {
  if (!db?.prepare) return [];
  try {
    const result = await db.prepare(PLAYBACK_EVENT_HISTORY_SQL)
      .bind(targetDay, fromTs, toTs, TRACK_HISTORY_LIMIT)
      .all();
    return Array.isArray(result?.results) ? result.results : [];
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || error))) return [];
    throw error;
  }
}

function firstEventAt(eventRows, fallback) {
  const values = (eventRows || [])
    .map((row) => Number(row?.first_played_at ?? row?.played_at))
    .filter(Number.isFinite);
  return values.length ? Math.min(...values) : fallback;
}

const PLAYBACK_EVENT_TIMES_SQL = `SELECT played_at
  FROM sh_track_plays
  WHERE period_key=? AND played_at>=? AND played_at<?
  ORDER BY played_at ASC`;
const PLAYBACK_EVENT_SUMMARY_SQL = `SELECT total_plays
  FROM sh_track_daily_summary WHERE period_key=?`;
const MAX_EVENT_GAP_MS = 60 * 60_000;

// Event-first gate: the incremental playback-event record is complete for
// the day, so the legacy reconstruction (which reads ~500k D1 rows and
// whose grouped rows are then discarded in favour of the events) can be
// skipped entirely. Any doubt falls back to the legacy path unchanged.
export function playbackEventsComplete(eventTimes, summaryTotal, fromTs, toTs) {
  const times = (eventTimes || []).map(Number).filter(Number.isFinite)
    .sort((left, right) => left - right);
  if (!times.length || Number(summaryTotal) !== times.length) return false;
  if (times[0] - fromTs > PERIOD_BOUNDARY_TOLERANCE_MS) return false;
  if (toTs - times[times.length - 1] > PERIOD_BOUNDARY_TOLERANCE_MS) return false;
  for (let index = 1; index < times.length; index += 1) {
    if (times[index] - times[index - 1] > MAX_EVENT_GAP_MS) return false;
  }
  return true;
}

async function loadPlaybackEventCompleteness(db, targetDay, fromTs, toTs) {
  if (!db?.prepare) return null;
  try {
    const [times, summary] = await Promise.all([
      db.prepare(PLAYBACK_EVENT_TIMES_SQL).bind(targetDay, fromTs, toTs).all(),
      db.prepare(PLAYBACK_EVENT_SUMMARY_SQL).bind(targetDay).all(),
    ]);
    return {
      eventTimes: (times?.results || []).map((row) => row?.played_at),
      summaryTotal: summary?.results?.[0]?.total_plays,
    };
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || error))) return null;
    throw error;
  }
}

async function repairedRows(sourceDb, db, targetDay, generation) {
  const fromTs = Date.parse(`${targetDay}T00:00:00Z`);
  const toTs = fromTs + DAY_MS;
  const [eventRows, completeness] = await Promise.all([
    loadPlaybackEventRows(sourceDb, targetDay, fromTs, toTs),
    loadPlaybackEventCompleteness(sourceDb, targetDay, fromTs, toTs),
  ]);
  let groupedRows;
  let likeRows;
  let coverageRows;
  let source;
  if (eventRows.length && completeness
      && playbackEventsComplete(completeness.eventTimes, completeness.summaryTotal, fromTs, toTs)) {
    groupedRows = eventRows;
    source = 'playback-events-complete';
    [likeRows, coverageRows] = await Promise.all([
      loadTrackLikeRows(db, fromTs, toTs),
      loadTrackHistoryCoverageRows(db, targetDay, fromTs, toTs),
    ]);
  } else {
    const legacy = await loadDirectRevisionTrackHistoryData(
      db,
      fromTs,
      toTs,
      TRACK_HISTORY_LIMIT,
      true,
    );
    const legacyGroupedRows = legacy.result.results || [];
    likeRows = legacy.likeRows;
    groupedRows = legacyGroupedRows;
    source = 'legacy-reconstruction';
    if (eventRows.length) {
      const eventStart = Math.max(fromTs, Math.min(toTs, firstEventAt(eventRows, fromTs)));
      let legacyPrefixRows = [];
      if (eventStart > fromTs) {
        const prefix = await loadDirectRevisionTrackHistoryData(
          db,
          fromTs,
          eventStart,
          TRACK_HISTORY_LIMIT,
          false,
        );
        legacyPrefixRows = prefix.result?.results || [];
      }
      groupedRows = [...legacyPrefixRows, ...eventRows];
      source = legacyPrefixRows.length ? 'legacy-prefix+playback-events' : 'playback-events';
    }
    coverageRows = eventRows.length ? legacyGroupedRows : null;
  }
  if (groupedRows.length > TRACK_HISTORY_LIMIT) {
    throw new Error(`track-history repair exceeded ${TRACK_HISTORY_LIMIT} grouped rows`);
  }
  const combinedRows = [...groupedRows, ...(likeRows || [])];
  const canonicalRows = await canonicalizeTrackRows(db, combinedRows);
  const canonicalGroupedRows = canonicalRows.slice(0, groupedRows.length);
  const canonicalLikeRows = canonicalRows.slice(groupedRows.length);
  const mergedRows = mergeTrackRows(canonicalGroupedRows);
  const likedRows = attachCompactTrackLikes(mergedRows, canonicalLikeRows);
  const completed = applyTrackPeriodCompleteness(
    likedRows,
    coverageRows ?? canonicalGroupedRows,
    generation,
  );
  const rows = completed.rows.filter((row) => String(row?.play_date || '') === targetDay);
  const totalPlays = rows.reduce((sum, row) => sum + Math.max(0, Number(row?.play_count || 0)), 0);
  if (!rows.length || totalPlays <= 0) {
    throw new Error(`track-history repair produced no playable rows for ${targetDay}`);
  }
  return {
    groupedRows: canonicalGroupedRows,
    completed,
    rows,
    totalPlays,
    source,
  };
}

export async function repairTrackHistoryDay({
  sourceDb = null,
  db,
  day,
  now = Date.now(),
  publish = publishTrackHistoryR2DayRows,
} = {}) {
  const targetDay = day || defaultRepairDay(now);
  if (!validDay(targetDay)) throw new Error(`invalid track-history repair day: ${targetDay}`);
  if (!db?.prepare) throw new Error('MINUTE_DB adapter is missing');
  const generation = Number(now);
  if (!Number.isFinite(generation) || generation <= 0) throw new Error('invalid repair generation');

  const repaired = await repairedRows(sourceDb, db, targetDay, generation);
  const r2 = await publish({ day: targetDay, rows: repaired.rows, now: generation });
  return {
    ok: true,
    day: targetDay,
    generation,
    source: repaired.source,
    grouped_rows: repaired.groupedRows.length,
    rows: repaired.rows.length,
    total_plays: repaired.totalPlays,
    stored_rows: Number(r2?.rows || repaired.rows.length),
    stored_total_plays: Number(r2?.plays || repaired.totalPlays),
    excluded_dates: repaired.completed.excludedDates,
    storage: 'r2-day',
    r2,
  };
}

export async function refreshTrackHistoryDay({
  sourceDb = remoteBuddiesDatabase(),
  db = remoteMinuteDatabase(),
  day,
  now = Date.now(),
  publish = publishTrackHistoryR2DayRows,
} = {}) {
  const targetDay = day || defaultRepairDay(now);
  const repaired = await repairTrackHistoryDay({
    sourceDb,
    db,
    day: targetDay,
    now,
    publish,
  });
  return {
    ok: true,
    day: targetDay,
    repair: { ...repaired, r2: undefined },
    r2: repaired.r2,
  };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  const day = String(process.env.TRACK_HISTORY_REPAIR_DAY || '').trim() || undefined;
  const result = await refreshTrackHistoryDay({ day });
  console.log(JSON.stringify(result));
}
