import assert from 'node:assert/strict';
import test from 'node:test';

import { publishDashboardFromMinuteFact } from '../src/pages-dashboard-live-publisher.js';
import { BUDDIES_PLAYBACK_HOT_STATE_KEY } from '../src/buddies-playback-state.js';
import { pagesR2ResponseKey } from '../src/pages-response-r2.js';
import { FakeR2 } from './helpers/fake-r2.js';

const DAY_MS = 24 * 60 * 60_000;
const DASHBOARD_KEY = pagesR2ResponseKey('dashboard');

function dayStart(timestamp) {
  return Math.floor(timestamp / DAY_MS) * DAY_MS;
}

function previousPayload(observedAt, overrides = {}) {
  return {
    ok: true,
    generated_at: observedAt,
    latest_observed_at: observedAt,
    latest: {
      observed_at: observedAt,
      channel_id: 46,
      station_id: 99,
      is_broadcasting: 1,
      online_member_count: 100,
      total_member_count: 2000,
      total_listens: 9000,
      current_stream_count: 5000,
      stream_goal: 10000,
    },
    history: [{
      observed_at: observedAt,
      listener_count: 90,
      online_member_count: 100,
      total_member_count: 2000,
      total_listens: 9000,
      current_stream_count: 5000,
    }],
    previous_day_history: [],
    stream_5m_history: [],
    daily_change: {
      member_baseline_observed_at: observedAt - 60_000,
      listens_baseline_observed_at: observedAt - 60_000,
      member_cutoff_hour_jst: 16,
      listens_cutoff_hour_jst: 9,
      total_member_count: 10,
      total_listens: 100,
    },
    daily_summaries: {
      current_day_start: dayStart(observedAt),
    },
    queue: [],
    queue_status: null,
    queue_revision: '',
    _live_source_minute_at: observedAt,
    ...overrides,
  };
}

// The public dashboard object is the only seed (no hot-state object), so
// seed it in its published raw-response form, _live_* fields included.
function publicDashboardR2(payload, updatedAt, extraEntries = []) {
  const r2 = new FakeR2(new Map([
    [DASHBOARD_KEY, JSON.stringify(payload)],
    ...extraEntries,
  ]));
  const customMetadata = {
    version: '1',
    format: 'raw-response-v1',
    status: '200',
    headers_json: JSON.stringify({ 'content-type': 'application/json; charset=utf-8' }),
    updated_at: String(updatedAt),
    cadence_seconds: '300',
    model_key: 'dashboard',
  };
  r2.options.set(DASHBOARD_KEY, { customMetadata });
  r2.metadata.set(DASHBOARD_KEY, customMetadata);
  return r2;
}

function liveInput(observedAt, track = { track_id: 10, spotify_id: 'sp10' }) {
  return {
    snapshot: {
      channel_id: 46,
      station_id: 99,
      is_broadcasting: 1,
      listener_count: 95,
      online_member_count: 110,
      total_member_count: 2001,
      total_listens: 9030,
      current_stream_count: 5030,
      stream_goal: 10000,
    },
    queue: {
      station_id: 99,
      queue_id: 7,
      start_time: observedAt - 30_000,
      total_track_count: 1,
      is_paused: false,
      tracks: [{
        position: 0,
        duration_ms: 180000,
        title: 'Song',
        artist: '櫻坂46',
        thumbnail_url: 'https://example.test/song.jpg',
        ...track,
      }],
    },
  };
}

function fact(observedAt) {
  return {
    source_code: 1,
    channel_id: 46,
    station_id: 99,
    minute_at: observedAt,
    observed_at: observedAt,
    is_broadcasting: 1,
    listener_count: 95,
    online_member_count: 110,
    total_member_count: 2001,
    reported_total_listens: 9030,
    reported_current_stream_count: 5030,
  };
}

test('Buddies steady-state dashboard refresh performs zero D1 reads', async () => {
  const observedAt = Date.parse('2026-10-01T12:05:00Z');
  const previousAt = observedAt - 300_000;
  const r2 = publicDashboardR2(previousPayload(previousAt), previousAt);
  let d1Reads = 0;
  const env = {
    PAGES_RESPONSE_R2: r2,
    MINUTE_DB: {
      prepare() {
        d1Reads += 1;
        throw new Error('unexpected D1 read');
      },
    },
  };

  const result = await publishDashboardFromMinuteFact(
    env,
    liveInput(observedAt),
    fact(observedAt),
    { now: () => observedAt },
  );

  assert.equal(result.mode, 'incremental');
  assert.equal(d1Reads, 0);
  assert.deepEqual(r2.gets, [DASHBOARD_KEY]);
  assert.deepEqual(r2.puts, [DASHBOARD_KEY]);
  const published = JSON.parse(r2.values.get(DASHBOARD_KEY));
  assert.equal(published.history.at(-1).observed_at, observedAt);
  assert.equal(published.latest.current_stream_count, 5030);
  // The public payload doubles as the next seed, so _live_* must survive.
  assert.equal(published._live_source_minute_at, observedAt);
});

test('Buddies dashboard gap recovery selects only the missing D1 interval', async () => {
  const observedAt = Date.parse('2026-10-01T12:20:00Z');
  const previousAt = observedAt - 20 * 60_000;
  const r2 = publicDashboardR2(previousPayload(previousAt), previousAt);
  const queries = [];
  const binds = [];
  const env = {
    PAGES_RESPONSE_R2: r2,
    MINUTE_DB: {
      prepare(sql) {
        queries.push(String(sql));
        return {
          bind(...args) {
            binds.push(args);
            return this;
          },
          async all() {
            return {
              results: [5, 10, 15].map((minutes) => ({
                channel_id: 46,
                station_id: 99,
                minute_at: previousAt + minutes * 60_000,
                observed_at: previousAt + minutes * 60_000,
                is_broadcasting: 1,
                listener_count: 90,
                online_member_count: 100 + minutes,
                total_member_count: 2000,
                reported_total_listens: 9000 + minutes,
                reported_current_stream_count: 5000 + minutes,
              })),
            };
          },
        };
      },
    },
  };

  const result = await publishDashboardFromMinuteFact(
    env,
    liveInput(observedAt),
    fact(observedAt),
    { now: () => observedAt },
  );

  assert.equal(result.mode, 'recovery');
  assert.equal(result.recovery_rows, 3);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /FROM sh_minute_facts/);
  assert.match(queries[0], /facts\.minute_at>\? AND facts\.minute_at<\?/);
  assert.match(queries[0], /LEFT JOIN sh_minute_fact_context context ON context\.fact_id=facts\.id/);
  assert.deepEqual(binds[0], [46, previousAt, observedAt]);
  assert.deepEqual(r2.puts, [DASHBOARD_KEY]);
  const published = JSON.parse(r2.values.get(DASHBOARD_KEY));
  assert.equal(published.history.at(-1).observed_at, observedAt);
  assert.ok(published.history.some((row) => row.observed_at === previousAt + 10 * 60_000));
});

test('Buddies dashboard retries in the same five-minute bucket are idempotent', async () => {
  const observedAt = Date.parse('2026-10-01T12:05:00Z');
  const r2 = publicDashboardR2(previousPayload(observedAt), observedAt);
  const env = {
    PAGES_RESPONSE_R2: r2,
    MINUTE_DB: {
      prepare() { throw new Error('same bucket retry must not read D1'); },
    },
  };

  const result = await publishDashboardFromMinuteFact(
    env,
    liveInput(observedAt),
    fact(observedAt),
    { now: () => observedAt + 30_000 },
  );

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'already-published');
  assert.equal('state_seeded' in result, false);
  assert.equal(r2.puts.length, 0);
});

test('Buddies dashboard reuses playback hot-state canonical ids before D1 lookup', async () => {
  const observedAt = Date.parse('2026-10-01T12:05:00Z');
  const previousAt = observedAt - 300_000;
  const r2 = publicDashboardR2(previousPayload(previousAt), previousAt, [[
    BUDDIES_PLAYBACK_HOT_STATE_KEY,
    JSON.stringify({
      version: 2,
      updated_at: observedAt,
      queue: [{
        track_id: 77,
        spotify_id: 'shared-track',
        title: 'Canonical Song',
        artist: '櫻坂46',
      }],
    }),
  ]]);
  let d1Reads = 0;
  const env = {
    PAGES_RESPONSE_R2: r2,
    MINUTE_DB: {
      prepare() {
        d1Reads += 1;
        throw new Error('playback hot-state should avoid canonical D1 lookup');
      },
    },
  };

  const result = await publishDashboardFromMinuteFact(
    env,
    liveInput(observedAt, { spotify_id: 'shared-track' }),
    fact(observedAt),
    { now: () => observedAt },
  );

  assert.equal(result.mode, 'incremental');
  assert.equal(d1Reads, 0);
  assert.deepEqual(r2.gets, [DASHBOARD_KEY, BUDDIES_PLAYBACK_HOT_STATE_KEY]);
  assert.deepEqual(r2.puts, [DASHBOARD_KEY]);
  const payload = JSON.parse(r2.values.get(DASHBOARD_KEY));
  assert.equal(payload.queue[0].track_id, 77);
});
