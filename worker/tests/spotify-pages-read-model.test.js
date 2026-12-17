import assert from 'node:assert/strict';
import test from 'node:test';

import { spotifyMonthlyListenersSql } from '../src/pages-query-api-spotify-monthly-listeners.js';
import {
  spotifyArtistChartSql,
  spotifyTrendSql,
} from '../src/pages-query-api-spotify-playcounts.js';
import { pagesR2ResponseKey } from '../src/pages-response-r2.js';
import {
  processSpotifyReadModelRefreshBatch,
  publishSpotifyPagesReadModel,
  requestSpotifyReadModelRefresh,
  spotifyReadModelRefreshMarker,
  SPOTIFY_READ_MODEL_REFRESH_TYPE,
} from '../src/spotify-pages-read-model.js';
import {
  spotifyLatestDetailSql,
  spotifyLatestSnapshotDatesSql,
} from '../src/spotify-read-model-detail.js';

function detailRow(artistKey, trackId, name, playcount, delta) {
  return {
    artist_key: artistKey,
    snapshot_date: '2026-09-29',
    track_id: trackId,
    spotify_track_id: `track-${trackId}`,
    name,
    playcount,
    delta,
    collected_at: 123,
    is_carried_forward: 0,
  };
}

function db(overrides = {}) {
  return {
    prepare(sql) {
      const statement = {
        args: [],
        async first() {
          return overrides.chartSync ?? { latest_chart_date: '2026-09-29', latest_observed_at: 456 };
        },
        bind(...args) {
          this.args = args;
          return this;
        },
        async all() {
          let results = [];
          if (sql === spotifyLatestSnapshotDatesSql(3)) {
            results = [
              { artist_key: 'sakurazaka46', snapshot_date: '2026-09-29' },
              { artist_key: 'nogizaka46', snapshot_date: '2026-09-29' },
              { artist_key: 'hinatazaka46', snapshot_date: '2026-09-29' },
            ];
          } else if (sql === spotifyLatestDetailSql()) {
            const [snapshotDate, artistKey] = this.args;
            assert.equal(snapshotDate, '2026-09-29');
            const detailByArtist = {
              sakurazaka46: detailRow('sakurazaka46', 41, 'Song S', 1000, 25),
              nogizaka46: detailRow('nogizaka46', 42, 'Song N', 2000, 40),
              hinatazaka46: detailRow('hinatazaka46', 43, 'Song H', 1500, 30),
              ...(overrides.detailByArtist || {}),
            };
            results = detailByArtist[artistKey] ? [detailByArtist[artistKey]] : [];
          } else if (sql === spotifyTrendSql() || sql.includes('FROM sh_spotify_artist_daily daily')) {
            results = overrides.trendRows ?? [
              {
                artist_key: 'sakurazaka46',
                artist_name: '櫻坂46',
                current_rank: 1,
                snapshot_date: '2026-09-29',
                total_delta: 25,
                top10_delta: 25,
                top10_year_delta: 25,
              },
              {
                artist_key: 'nogizaka46',
                artist_name: '乃木坂46',
                current_rank: 2,
                snapshot_date: '2026-09-29',
                total_delta: 40,
                top10_delta: 40,
                top10_year_delta: 40,
              },
              {
                artist_key: 'hinatazaka46',
                artist_name: '日向坂46',
                current_rank: 3,
                snapshot_date: '2026-09-29',
                total_delta: 30,
                top10_delta: 30,
                top10_year_delta: 30,
              },
            ];
          } else if (sql === spotifyArtistChartSql() || sql.includes('FROM sh_spotify_artist_chart_daily chart')) {
            results = overrides.chartRows ?? [{
              chart_date: '2026-09-29',
              artist_key: 'sakurazaka46',
              artist_name: '櫻坂46',
              rank: 16,
              previous_rank: 17,
              peak_rank: 10,
              streak: 3,
              observed_at: 456,
            }];
          } else if (sql === spotifyMonthlyListenersSql() || sql.includes('FROM sh_spotify_artist_monthly_listeners_daily daily')) {
            results = overrides.monthlyRows ?? [{
              snapshot_date: '2026-09-29',
              artist_key: 'sakurazaka46',
              artist_name: '櫻坂46',
              monthly_listeners: 345678,
              collected_at: 789,
              current_rank: 1,
            }];
          } else {
            assert.fail(`unexpected SQL: ${sql}`);
          }
          return { results };
        },
      };
      return statement;
    },
  };
}

function storedObject(stored) {
  if (!stored) return null;
  return {
    customMetadata: stored.customMetadata,
    async text() { return stored.body; },
  };
}

function classifySql(sql) {
  if (sql.includes('sh_spotify_artist_chart_sync_state')) return 'chart-sync';
  if (sql.includes('FROM sh_spotify_artist_monthly_listeners_daily daily')) return 'monthly';
  if (sql.includes('FROM sh_spotify_artist_chart_daily chart')) return 'chart';
  if (sql.includes('FROM sh_spotify_artist_daily daily')) return 'trend';
  if (sql.includes('sh_spotify_playcount_daily')) return 'detail';
  if (sql.includes('WITH requested')) return 'detail-dates';
  return sql;
}

const FULL_QUERY_SECTIONS = ['chart', 'chart-sync', 'detail', 'detail-dates', 'monthly', 'trend'];

function trackedDb(queries, overrides) {
  const database = db(overrides);
  const prepare = database.prepare.bind(database);
  database.prepare = (sql) => {
    queries.push(classifySql(sql));
    return prepare(sql);
  };
  return database;
}

function memoryR2(initialStored = null) {
  let stored = initialStored;
  const writes = [];
  return {
    writes,
    get stored() { return stored; },
    r2: {
      async get() { return storedObject(stored); },
      async put(key, body, options = {}) {
        writes.push({ key, body, options });
        stored = { body, customMetadata: options.customMetadata || {} };
      },
    },
  };
}

function storedModel(memory) {
  return JSON.parse(memory.stored.body);
}

// Publishes a full model first, then republishes with the given refresh
// messages against a query-tracking DB, returning both models and the second
// publish's query sections.
async function republish(refreshMessages, overrides = {}, now = 2000) {
  const memory = memoryR2();
  await publishSpotifyPagesReadModel(
    { OTHER_DB: db(), PAGES_RESPONSE_R2: memory.r2 },
    { now: 1000 },
  );
  const before = storedModel(memory);
  const queries = [];
  const result = await publishSpotifyPagesReadModel(
    { OTHER_DB: trackedDb(queries, overrides), PAGES_RESPONSE_R2: memory.r2 },
    { now, refreshMessages },
  );
  return { before, after: storedModel(memory), queries, result, memory };
}

test('a successful empty chart retains confirmation date separately from ranking rows', async () => {
  const database = db();
  const prepare = database.prepare.bind(database);
  database.prepare = (sql) => {
    const statement = prepare(sql);
    if (sql.includes('FROM sh_spotify_artist_chart_daily chart')) statement.all = async () => ({ results: [] });
    return statement;
  };
  const objects = new Map();
  const r2 = { get: async () => null, put: async (key, body) => { objects.set(key, body); } };
  const result = await publishSpotifyPagesReadModel({ OTHER_DB: database, PAGES_RESPONSE_R2: r2 });
  assert.equal(result.chart_date, '2026-09-29');
  const model = JSON.parse(objects.get(pagesR2ResponseKey('spotify-playcounts')));
  assert.deepEqual(model.artist_chart.days, []);
  assert.equal(model.artist_chart.latest_observed_at, 456);
});

test('Spotify read model writes one canonical raw object and skips unchanged bodies', async () => {
  let stored = null;
  const writes = [];
  const r2 = {
    async get(key) {
      assert.equal(key, pagesR2ResponseKey('spotify-playcounts'));
      return storedObject(stored);
    },
    async put(key, body, options = {}) {
      writes.push({ key, body, options });
      stored = { body, customMetadata: options.customMetadata || {} };
    },
  };
  const env = { OTHER_DB: db(), PAGES_RESPONSE_R2: r2 };

  const first = await publishSpotifyPagesReadModel(env, { now: 1000 });
  assert.equal(first.published, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].key, 'pages-response/v1/spotify-playcounts.json');
  assert.deepEqual(first.snapshot_dates, {
    sakurazaka46: '2026-09-29',
    nogizaka46: '2026-09-29',
    hinatazaka46: '2026-09-29',
  });
  assert.equal(first.monthly_listener_revision, '2026-09-29:789:1');
  assert.equal(stored.customMetadata.format, 'raw-response-v1');
  assert.equal(stored.customMetadata.updated_at, '1000');
  assert.equal(stored.customMetadata.cadence_seconds, '0');
  assert.equal(stored.customMetadata.renderer_revision, 'spotify-event-v4');
  assert.equal(stored.customMetadata.refresh_markers_json, '[]');
  const body = JSON.parse(stored.body);
  assert.deepEqual(Object.keys(body.groups), ['sakurazaka46', 'nogizaka46', 'hinatazaka46']);
  assert.equal(body.groups.sakurazaka46.total_delta, 25);
  assert.equal(body.groups.nogizaka46.total_delta, 40);
  assert.equal(body.groups.hinatazaka46.total_delta, 30);
  assert.equal(body.groups.sakurazaka46.tracks[0].track_id, 41);
  assert.equal(body.groups.nogizaka46.tracks[0].track_id, 42);
  assert.equal(body.groups.hinatazaka46.tracks[0].track_id, 43);
  assert.equal(body.artist_chart.latest_chart_date, '2026-09-29');
  assert.deepEqual(body.monthly_listener_rows, [{
    snapshot_date: '2026-09-29',
    artist_key: 'sakurazaka46',
    artist_name: '櫻坂46',
    monthly_listeners: 345678,
    collected_at: 789,
    current_rank: 1,
  }]);

  const second = await publishSpotifyPagesReadModel(env, { now: 2000 });
  assert.equal(second.published, false);
  assert.equal(second.changed, false);
  assert.equal(second.skipped_d1, false);
  assert.equal(writes.length, 1);
});

test('duplicate Spotify refresh is satisfied from R2 metadata without any D1 read', async () => {
  const event = {
    message_type: SPOTIFY_READ_MODEL_REFRESH_TYPE,
    reason: 'playcount-complete',
    source_revision: '2026-09-29:321:1000:1100',
  };
  const marker = spotifyReadModelRefreshMarker(event);
  assert.equal(marker, 'playcount-complete:2026-09-29:321:1000:1100');

  let stored = null;
  let r2Reads = 0;
  let r2Writes = 0;
  const r2 = {
    async get() {
      r2Reads += 1;
      return storedObject(stored);
    },
    async put(_key, body, options = {}) {
      r2Writes += 1;
      stored = { body, customMetadata: options.customMetadata || {} };
    },
  };

  const first = await publishSpotifyPagesReadModel(
    { OTHER_DB: db(), PAGES_RESPONSE_R2: r2 },
    { now: 1000, refreshMessages: [event] },
  );
  assert.equal(first.published, true);
  assert.equal(first.skipped_d1, false);
  assert.equal(r2Writes, 1);
  assert.deepEqual(JSON.parse(stored.customMetadata.refresh_markers_json), [marker]);

  let d1Reads = 0;
  let acknowledged = 0;
  const duplicate = {
    body: event,
    ack() { acknowledged += 1; },
  };
  const result = await processSpotifyReadModelRefreshBatch({ messages: [duplicate] }, {
    OTHER_DB: {
      prepare() {
        d1Reads += 1;
        throw new Error('D1 must not be touched for a covered refresh');
      },
    },
    PAGES_RESPONSE_R2: r2,
  });

  assert.deepEqual(result, { processed: 1, failed: 0, ignored: 0 });
  assert.equal(acknowledged, 1);
  assert.equal(d1Reads, 0);
  assert.equal(r2Reads, 2, 'one R2 read per refresh attempt');
  assert.equal(r2Writes, 1, 'duplicate refresh must not rewrite R2');
});

test('Spotify refresh markers cover monthly-listener and immutable chart events', () => {
  assert.equal(
    spotifyReadModelRefreshMarker({
      reason: 'monthly-listeners-complete',
      snapshot_date: '2026-09-29',
      source_revision: 'rev-1',
    }),
    'monthly-listeners-complete:2026-09-29:rev-1',
  );
  assert.equal(
    spotifyReadModelRefreshMarker({ reason: 'artist-chart', chart_date: '2026-09-29' }),
    'artist-chart:2026-09-29',
  );
  assert.equal(spotifyReadModelRefreshMarker({ reason: 'playcount-carry-forward' }), null);
});

test('Spotify detail lookup resolves dates first and then seeks indexed artist/date rows', () => {
  const latestSql = spotifyLatestSnapshotDatesSql(3);
  const detailSql = spotifyLatestDetailSql();

  assert.match(latestSql, /FROM sh_spotify_artist_daily/);
  assert.match(latestSql, /ORDER BY daily.snapshot_date DESC LIMIT 1/);
  assert.doesNotMatch(latestSql, /GROUP BY|MAX\(/);
  assert.doesNotMatch(latestSql, /sh_spotify_playcount_daily/);

  assert.match(detailSql, /INDEXED BY idx_sh_spotify_track_targets_artist/);
  assert.match(detailSql, /d\.snapshot_date=\?/);
  assert.match(detailSql, /WHERE target\.artist_key=\?/);
  assert.match(detailSql, /LEFT JOIN music_service_track_refs AS ref/);
  assert.match(detailSql, /ref\.service='spotify'/);
  assert.match(detailSql, /ref\.source_track_id=d\.track_id/);
  assert.match(detailSql, /ref\.track_id/);
  assert.match(detailSql, /d\.track_id AS spotify_track_id/);
  assert.doesNotMatch(detailSql, /MAX\(snapshot_date\)|WITH latest/i);
});

test('Spotify source events use the existing collector queue', async () => {
  const sent = [];
  const queued = await requestSpotifyReadModelRefresh({
    SPOTIFY_PLAYCOUNT_QUEUE: { async send(message) { sent.push(message); } },
  }, 'artist-chart', { chart_date: '2026-09-29' });
  assert.equal(queued, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message_type, SPOTIFY_READ_MODEL_REFRESH_TYPE);
  assert.equal(sent[0].reason, 'artist-chart');
  assert.equal(sent[0].chart_date, '2026-09-29');
});


async function bootstrappedStored() {
  const memory = memoryR2();
  await publishSpotifyPagesReadModel(
    { OTHER_DB: db(), PAGES_RESPONSE_R2: memory.r2 },
    { now: 1000 },
  );
  return memory.stored;
}

async function publishFromStored(stored, refreshMessages, overrides = {}, now = 2000) {
  const memory = memoryR2(stored);
  const queries = [];
  const result = await publishSpotifyPagesReadModel(
    { OTHER_DB: trackedDb(queries, overrides), PAGES_RESPONSE_R2: memory.r2 },
    { now, refreshMessages },
  );
  return { after: storedModel(memory), queries, result, memory };
}

function querySections(queries) {
  return [...new Set(queries)].sort();
}

test('monthly-listeners-complete reloads only monthly rows and reuses the other sections', async () => {
  const monthlyRows = [{
    snapshot_date: '2026-09-30',
    artist_key: 'sakurazaka46',
    artist_name: '櫻坂46',
    monthly_listeners: 400000,
    collected_at: 999,
    current_rank: 1,
  }];
  const { before, after, queries, result } = await republish(
    [{ reason: 'monthly-listeners-complete', snapshot_date: '2026-09-30', source_revision: 'rev-2' }],
    { monthlyRows },
  );
  assert.deepEqual(queries, ['monthly']);
  assert.equal(result.published, true);
  assert.deepEqual(after.monthly_listener_rows, monthlyRows);
  const beforeRest = { ...before };
  const afterRest = { ...after };
  delete beforeRest.monthly_listener_rows;
  delete afterRest.monthly_listener_rows;
  assert.deepEqual(afterRest, beforeRest);
});

test('playcount refreshes reload detail and trend and reuse monthly rows and the chart', async () => {
  for (const message of [
    { reason: 'playcount-complete', source_revision: 'rev-2' },
    { reason: 'playcount-carry-forward', carried_days: 1 },
  ]) {
    const { before, after, queries } = await republish([message], {
      detailByArtist: {
        sakurazaka46: detailRow('sakurazaka46', 41, 'Song S', 1100, 125),
      },
    });
    assert.deepEqual(querySections(queries), ['detail', 'detail-dates', 'trend'], message.reason);
    assert.equal(after.groups.sakurazaka46.total_delta, 125);
    assert.equal(after.trend.sakurazaka46[0].total_delta, 125);
    assert.deepEqual(after.monthly_listener_rows, before.monthly_listener_rows);
    assert.deepEqual(after.artist_chart, before.artist_chart);
  }
});

test('artist-chart reloads the chart and its sync state and reuses the other sections', async () => {
  const { before, after, queries } = await republish(
    [{ reason: 'artist-chart', chart_date: '2026-09-30' }],
    {
      chartRows: [{
        chart_date: '2026-09-30',
        artist_key: 'sakurazaka46',
        artist_name: '櫻坂46',
        rank: 15,
        previous_rank: 16,
        peak_rank: 10,
        streak: 4,
        observed_at: 999,
      }],
      chartSync: { latest_chart_date: '2026-09-30', latest_observed_at: 999 },
    },
  );
  assert.deepEqual(querySections(queries), ['chart', 'chart-sync']);
  assert.equal(after.artist_chart.latest_chart_date, '2026-09-30');
  assert.equal(after.artist_chart.latest_observed_at, 999);
  assert.deepEqual(after.groups, before.groups);
  assert.deepEqual(after.trend, before.trend);
  assert.deepEqual(after.monthly_listener_rows, before.monthly_listener_rows);
});

test('mixed refresh reasons reload the union of their scopes', async () => {
  const monthlyAndChart = await republish([
    { reason: 'monthly-listeners-complete', snapshot_date: '2026-09-29', source_revision: 'rev-2' },
    { reason: 'artist-chart', chart_date: '2026-09-29' },
  ]);
  assert.deepEqual(querySections(monthlyAndChart.queries), ['chart', 'chart-sync', 'monthly']);
  assert.deepEqual(monthlyAndChart.after.groups, monthlyAndChart.before.groups);
  assert.deepEqual(monthlyAndChart.after.trend, monthlyAndChart.before.trend);

  const playcountAndMonthly = await republish([
    { reason: 'playcount-complete', source_revision: 'rev-2' },
    { reason: 'monthly-listeners-complete', snapshot_date: '2026-09-29', source_revision: 'rev-2' },
  ]);
  assert.deepEqual(
    querySections(playcountAndMonthly.queries),
    ['detail', 'detail-dates', 'monthly', 'trend'],
  );
  assert.deepEqual(playcountAndMonthly.after.artist_chart, playcountAndMonthly.before.artist_chart);
});

test('unknown reasons, no messages, and bootstrap reload every section', async () => {
  const fullReloadBatches = [
    [{ reason: 'spotify-data' }],
    [{ reason: 'playcount-complete', source_revision: 'rev-2' }, { reason: 'mystery' }],
    [],
    undefined,
  ];
  for (const refreshMessages of fullReloadBatches) {
    const { queries } = await republish(refreshMessages);
    assert.deepEqual(querySections(queries), FULL_QUERY_SECTIONS, JSON.stringify(refreshMessages));
  }

  const memory = memoryR2();
  const queries = [];
  const result = await publishSpotifyPagesReadModel(
    { OTHER_DB: trackedDb(queries), PAGES_RESPONSE_R2: memory.r2 },
    {
      now: 1000,
      refreshMessages: [{
        reason: 'monthly-listeners-complete',
        snapshot_date: '2026-09-29',
        source_revision: 'rev-1',
      }],
    },
  );
  assert.equal(result.published, true);
  assert.deepEqual(querySections(queries), FULL_QUERY_SECTIONS);
});

test('corrupt, misshapen, or older-revision previous models reload every section', async () => {
  const valid = await bootstrappedStored();
  const message = [{ reason: 'monthly-listeners-complete', snapshot_date: '2026-09-29', source_revision: 'rev-2' }];
  const variants = [
    { ...valid, body: '{not json' },
    {
      ...valid,
      customMetadata: { ...valid.customMetadata, renderer_revision: 'spotify-event-v3' },
    },
  ];
  for (const mutate of [
    (model) => { model.trend = []; },
    (model) => { delete model.monthly_listener_rows; },
    (model) => { model.groups.sakurazaka46.tracks = 'Song S'; },
    (model) => { model.artist_chart.days = [{ chart_date: 'not-a-date', entries: [] }]; },
    (model) => { model.monthly_listener_rows = [{ snapshot_date: '2026-09-29' }]; },
  ]) {
    const model = JSON.parse(valid.body);
    mutate(model);
    variants.push({ ...valid, body: JSON.stringify(model) });
  }
  for (const stored of variants) {
    const { queries } = await publishFromStored(stored, message);
    assert.deepEqual(querySections(queries), FULL_QUERY_SECTIONS);
  }
});

test('reused trend, chart, and monthly rows are pruned to the rolling window', async () => {
  // 2027-02-01 puts the 120-day window start at 2026-10-05.
  const now = Date.parse('2027-02-01T00:00:00Z');
  const valid = await bootstrappedStored();
  const model = JSON.parse(valid.body);
  const trendPoint = (snapshotDate) => ({
    snapshot_date: snapshotDate,
    artist_name: '櫻坂46',
    current_rank: 1,
    total_delta: 1,
    top10_delta: 1,
    top10_year_delta: 1,
  });
  model.trend.sakurazaka46 = [trendPoint('2026-10-04'), trendPoint('2026-10-05'), trendPoint('2026-10-06')];
  model.trend.nogizaka46 = [trendPoint('2026-10-04')];
  model.trend.hinatazaka46 = [trendPoint('2026-10-05')];
  const chartDay = (chartDate) => ({
    chart_date: chartDate,
    entries: [{
      artist_key: 'sakurazaka46',
      artist_name: '櫻坂46',
      rank: 16,
      previous_rank: 17,
      peak_rank: 10,
      streak: 3,
    }],
  });
  model.artist_chart.days = [chartDay('2026-10-04'), chartDay('2026-10-05')];
  model.artist_chart.latest_chart_date = '2026-10-05';
  const monthlyRow = (snapshotDate) => ({
    snapshot_date: snapshotDate,
    artist_key: 'sakurazaka46',
    artist_name: '櫻坂46',
    monthly_listeners: 345678,
    collected_at: 789,
    current_rank: 1,
  });
  model.monthly_listener_rows = [monthlyRow('2026-10-04'), monthlyRow('2026-10-05')];
  const stored = { ...valid, body: JSON.stringify(model) };
  const prunedTrendDates = {
    sakurazaka46: ['2026-10-05', '2026-10-06'],
    hinatazaka46: ['2026-10-05'],
  };
  const trendDates = (trend) => Object.fromEntries(
    Object.entries(trend).map(([artistKey, points]) => [
      artistKey,
      points.map((point) => point.snapshot_date),
    ]),
  );

  const monthlyOnly = await publishFromStored(
    stored,
    [{ reason: 'monthly-listeners-complete', snapshot_date: '2026-10-06', source_revision: 'rev-2' }],
    { monthlyRows: [monthlyRow('2026-10-06')] },
    now,
  );
  assert.deepEqual(monthlyOnly.queries, ['monthly']);
  assert.deepEqual(trendDates(monthlyOnly.after.trend), prunedTrendDates);
  assert.deepEqual(
    monthlyOnly.after.artist_chart.days.map((day) => day.chart_date),
    ['2026-10-05'],
  );
  assert.equal(monthlyOnly.after.artist_chart.latest_chart_date, '2026-10-05');

  const chartOnly = await publishFromStored(
    stored,
    [{ reason: 'artist-chart', chart_date: '2026-10-06' }],
    {
      chartRows: [{
        chart_date: '2026-10-06',
        artist_key: 'sakurazaka46',
        artist_name: '櫻坂46',
        rank: 15,
        previous_rank: 16,
        peak_rank: 10,
        streak: 4,
        observed_at: 999,
      }],
      chartSync: { latest_chart_date: '2026-10-06', latest_observed_at: 999 },
    },
    now,
  );
  assert.deepEqual(querySections(chartOnly.queries), ['chart', 'chart-sync']);
  assert.deepEqual(trendDates(chartOnly.after.trend), prunedTrendDates);
  assert.deepEqual(
    chartOnly.after.monthly_listener_rows.map((row) => row.snapshot_date),
    ['2026-10-05'],
  );
  assert.deepEqual(chartOnly.after.groups, model.groups);

  const playcountOnly = await publishFromStored(
    stored,
    [{ reason: 'playcount-complete', source_revision: 'rev-2' }],
    {},
    now,
  );
  assert.deepEqual(querySections(playcountOnly.queries), ['detail', 'detail-dates', 'trend']);
  assert.deepEqual(
    playcountOnly.after.monthly_listener_rows.map((row) => row.snapshot_date),
    ['2026-10-05'],
  );
  assert.deepEqual(
    playcountOnly.after.artist_chart.days.map((day) => day.chart_date),
    ['2026-10-05'],
  );
});
