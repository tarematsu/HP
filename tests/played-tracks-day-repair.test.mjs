import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { TRACK_HISTORY_SQL } from '../site/functions/lib/track-history-restored-handler.js';
import { defaultRepairDay } from '../worker/scripts/repair-track-history-day-actions.mjs';
import { loadDirectRevisionTrackHistoryData } from '../worker/src/track-history-direct-revision-sql.js';

const repair = readFileSync(
  new URL('../worker/scripts/repair-track-history-day-actions.mjs', import.meta.url),
  'utf8',
);
const sync = readFileSync(
  new URL('../worker/scripts/sync-track-history-r2-days-actions.mjs', import.meta.url),
  'utf8',
);
const workflow = readFileSync(
  new URL('../.github/workflows/repair-played-tracks-day.yml', import.meta.url),
  'utf8',
);

test('played-tracks refresh defaults to the latest completed UTC day', () => {
  assert.equal(defaultRepairDay(Date.UTC(2026, 8, 28, 0, 46)), '2026-09-27');
  assert.equal(defaultRepairDay(Date.UTC(2026, 8, 28, 23, 59)), '2026-09-27');
  assert.match(repair, /currentDayStart - DAY_MS/);
  assert.match(repair, /TRACK_HISTORY_REPAIR_DAY \|\| ''/);
});

test('played-tracks refresh is bounded to one UTC day and publishes only after non-empty aggregation', () => {
  assert.match(repair, /fromTs = Date\.parse\(`\$\{targetDay\}T00:00:00Z`\)/);
  assert.match(repair, /toTs = fromTs \+ DAY_MS/);
  assert.match(repair, /loadDirectRevisionTrackHistoryData\(/);
  assert.match(repair, /PLAYBACK_EVENT_HISTORY_SQL/);
  assert.match(repair, /groupedRows = \[\.\.\.legacyPrefixRows, \.\.\.eventRows\]/);
  assert.match(repair, /track-history repair produced no playable rows/);
  assert.match(repair, /publishTrackHistoryR2DayRows/);
  assert.doesNotMatch(repair, /materializedTrackHistorySql\(|loadTrackHistoryData\(/);
  assert.doesNotMatch(repair, /INSERT INTO sh_pages_track_history_read_model|DELETE FROM sh_pages_track_history_read_model/);
});

test('played-tracks daily query keeps only the legacy prefix before exact playback events', async () => {
  let sql = null;
  const db = {
    prepare(value) {
      sql = value;
      return { bind: () => ({ all: async () => ({ results: [] }) }) };
    },
  };
  await loadDirectRevisionTrackHistoryData(db, 0, 86_400_000, 100, false);
  assert.match(sql, /starts\.latest_revision_id/);
  assert.match(sql, /JOIN sh_queue_revisions revisions ON revisions\.id=starts\.latest_revision_id/);
  assert.match(sql, /JOIN sh_queue_revision_items items ON items\.revision_id=revisions\.id/);
  assert.match(sql, /FROM sh_track_history_queue_starts starts/);
  assert.match(sql, /FROM sh_track_counter_current counters/);
  assert.doesNotMatch(sql, /FROM sh_track_counter_changes counters/);
  assert.doesNotMatch(sql, /sh_queue_items/);
  assert.equal((sql.match(/\?/g) || []).length, (TRACK_HISTORY_SQL.match(/\?/g) || []).length);
  assert.match(repair, /const eventStart = Math\.max\(fromTs, Math\.min\(toTs, firstEventAt\(eventRows, fromTs\)\)\)/);
  assert.match(repair, /fromTs,\s*eventStart,\s*TRACK_HISTORY_LIMIT,\s*false/);
  assert.match(repair, /'legacy-prefix\+playback-events'/);
  assert.match(repair, /'playback-events'/);
  assert.match(repair, /'legacy-reconstruction'/);
});

test('played-tracks repair canonicalizes grouped and like rows in one pass', () => {
  assert.match(repair, /const combinedRows = \[\.\.\.groupedRows, \.\.\.\(likeRows \|\| \[\]\)\];/);
  assert.match(repair, /const canonicalRows = await canonicalizeTrackRows\(db, combinedRows\);/);
  assert.match(repair, /canonicalRows\.slice\(0, groupedRows\.length\)/);
  assert.match(repair, /canonicalRows\.slice\(groupedRows\.length\)/);
  assert.doesNotMatch(repair, /Promise\.all\(\[\s*canonicalizeTrackRows\(db, groupedRows\)/);
});

test('played-tracks refresh publishes only the changed day and updates the R2 date index', () => {
  assert.match(repair, /publishTrackHistoryR2DayRows/);
  assert.match(repair, /const r2 = await publish\(\{ day: targetDay, rows: repaired\.rows, now: generation \}\)/);
  assert.match(sync, /export async function publishTrackHistoryR2DayRows/);
  assert.match(sync, /trackHistoryDayObjectKey\(day\)/);
  assert.match(sync, /TRACK_HISTORY_DAY_INDEX_KEY/);
  assert.match(sync, /play_counts/);
  assert.doesNotMatch(repair, /sh_pages_track_history_read_model/);
});

test('played-tracks repair no longer stages duplicate D1 row-model writes', () => {
  assert.doesNotMatch(repair, /typeof db\.script === 'function'|await db\.script\(statements\)|await db\.batch\(statements\)/);
  assert.match(repair, /storage: 'r2-day'/);
});

test('played-tracks refresh reads Buddies playback events with the same bounded daily job', () => {
  assert.match(workflow, /BUDDIES_DATABASE_NAME: stationhead-buddies/);
  assert.match(repair, /process\.env\.BUDDIES_DATABASE_NAME \|\| 'stationhead-buddies'/);
  assert.match(repair, /remoteBuddiesDatabase\(\)/);
  assert.match(repair, /\.bind\(targetDay, fromTs, toTs, TRACK_HISTORY_LIMIT\)/);
});

test('played-tracks refresh runs once daily or by explicit manual dispatch, never on main pushes', () => {
  assert.match(workflow, /schedule:\s*\n\s*- cron: '46 0 \* \* \*'/);
  assert.doesNotMatch(workflow, /\n\s*push:\s*\n/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /default: ''/);
  assert.match(workflow, /PAGES_RESPONSE_BUCKET: sh-pages-responses/);
  assert.match(workflow, /TRACK_HISTORY_REPAIR_DAY:/);
  assert.match(workflow, /repair-track-history-day-actions\.mjs/);
  assert.match(workflow, /timeout-minutes: 15/);
});

import {
  playbackEventsComplete,
  repairTrackHistoryDay,
} from '../worker/scripts/repair-track-history-day-actions.mjs';

test('playback event completeness gate requires summary match and bounded gaps', () => {
  const from = Date.UTC(2026, 11, 16);
  const to = from + 86_400_000;
  const times = [];
  for (let at = from + 60_000; at < to; at += 30 * 60_000) times.push(at);
  times.push(to - 60_000);
  assert.equal(playbackEventsComplete(times, times.length, from, to), true);
  assert.equal(playbackEventsComplete(times, times.length - 1, from, to), false);
  assert.equal(playbackEventsComplete(times.slice(10), times.length - 10, from, to), false);
  const gapped = times.filter((at) => at < from + 3_600_000 || at > from + 7_200_000);
  assert.equal(playbackEventsComplete(gapped, gapped.length, from, to), false);
  assert.equal(playbackEventsComplete([], 0, from, to), false);
});

function repairFakes({ summaryTotal }) {
  const day = '2026-12-16';
  const from = Date.parse(`${day}T00:00:00Z`);
  const times = [];
  for (let at = from + 60_000; at < from + 86_400_000; at += 30 * 60_000) times.push(at);
  times.push(from + 86_400_000 - 60_000);
  const prepared = [];
  const statement = (rows) => ({
    bind: () => ({ all: async () => ({ results: rows }) }),
  });
  const sourceDb = {
    prepare(sql) {
      prepared.push(sql);
      if (sql.includes('GROUP BY period_key,track_id')) {
        return statement([{
          play_date: day, track_id: 7, played_at: times[0],
          first_played_at: times[0], last_played_at: times[times.length - 1],
          play_count: times.length,
        }]);
      }
      if (sql.includes('sh_track_daily_summary')) {
        return statement([{ total_plays: summaryTotal ?? times.length }]);
      }
      return statement(times.map((played_at) => ({ played_at })));
    },
  };
  const db = {
    prepare(sql) {
      prepared.push(sql);
      if (sql.includes('history_channel_snapshots') || sql.includes('queue_starts')) {
        return statement([{
          play_date: day, track_id: 7, played_at: times[0],
          first_played_at: times[0], last_played_at: times[times.length - 1],
          play_count: times.length,
          period_first_observed_at: from, period_last_observed_at: from + 86_400_000,
        }]);
      }
      if (sql.includes('sh_minute_facts')) {
        return {
          bind: (target) => ({
            all: async () => ({ results: [{ observed_at: target }] }),
          }),
        };
      }
      if (sql.includes('FROM sh_tracks')) {
        return statement([{ track_id: 7, title: 'Song', artist: 'Artist' }]);
      }
      return statement([]);
    },
  };
  return { day, from, times, prepared, sourceDb, db };
}

test('complete playback events skip the legacy reconstruction entirely', async () => {
  const fakes = repairFakes({});
  let published = null;
  const result = await repairTrackHistoryDay({
    sourceDb: fakes.sourceDb,
    db: fakes.db,
    day: fakes.day,
    now: fakes.from + 86_400_000 + 3_600_000,
    publish: async (input) => { published = input; return { rows: input.rows.length, plays: fakes.times.length }; },
  });
  assert.equal(result.source, 'playback-events-complete');
  assert.equal(result.total_plays, fakes.times.length);
  assert.equal(published.rows[0].period_complete, true);
  assert.ok(!fakes.prepared.some((sql) => sql.includes('history_channel_snapshots')));
});

test('summary mismatch falls back to the legacy reconstruction', async () => {
  const fakes = repairFakes({ summaryTotal: 1 });
  const result = await repairTrackHistoryDay({
    sourceDb: fakes.sourceDb,
    db: fakes.db,
    day: fakes.day,
    now: fakes.from + 86_400_000 + 3_600_000,
    publish: async (input) => ({ rows: input.rows.length, plays: fakes.times.length }),
  });
  assert.notEqual(result.source, 'playback-events-complete');
  assert.ok(fakes.prepared.some((sql) => sql.includes('history_channel_snapshots')));
});
