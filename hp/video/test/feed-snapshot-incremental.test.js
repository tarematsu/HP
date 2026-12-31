import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
  ACTIVE_PLAYBACK_DIRTY_ROWS_SQL,
  ACTIVE_PLAYBACK_ROWS_SQL,
  readPrimedActivePlaybackRows
} from '../src/active-playback-rows.js';
import { readAllActivePlaybackCursorPage } from '../src/active-playback-feed.js';
import { refreshFeedSnapshot } from '../src/feed-snapshot.js';
import { isFeedEligibleVideo } from '../src/video-orientation.js';

// Real-SQLite property tests: every incremental merge must reproduce
// the full-scan oracle exactly. node:sqlite is unflagged in the
// Node versions used locally; skip cleanly where it is unavailable.
let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch { /* skip below */ }
const sqliteTest = (name, fn) => test(name, {
  skip: DatabaseSync ? false : 'node:sqlite unavailable'
}, fn);

const MIGRATION_0400 = fs.readFileSync(
  new URL('../../cloud/migrations/202612180400_feed_dirty_version.sql', import.meta.url), 'utf8');
const MIGRATION_0500 = fs.readFileSync(
  new URL('../../cloud/migrations/202612180500_feed_dirty_groups.sql', import.meta.url), 'utf8');

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE videos (
  id INTEGER PRIMARY KEY,
  media_url TEXT NOT NULL UNIQUE,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT,
  status TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE video_metadata (
  video_id INTEGER PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
  width INTEGER, height INTEGER, duration_ms INTEGER,
  size_bytes INTEGER, bitrate_bps INTEGER,
  variant_group_key TEXT, classification TEXT
);
CREATE TABLE d1_maintenance_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_cleanup_at INTEGER NOT NULL DEFAULT 0
);
INSERT INTO d1_maintenance_state (id) VALUES (1);
CREATE INDEX idx_video_metadata_variant_group
  ON video_metadata(variant_group_key, video_id);
CREATE INDEX idx_videos_active_id ON videos(id) WHERE status = 'active';
`;

function seed(sqlite) {
  const video = sqlite.prepare(
    'INSERT INTO videos (id, media_url, first_seen_at, status) VALUES (?, ?, ?, ?)');
  const metadata = sqlite.prepare(
    'INSERT INTO video_metadata VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const rows = [
    // id, status, group, width, durationMs, classification
    [1, 'active', 'group-alpha-1', 1280, 60000, 'other'],
    [2, 'active', 'group-alpha-1', 1920, 120000, 'anime'],
    // Duration far from the group reference: split winner.
    [3, 'active', 'group-alpha-1', 640, 30000, 'other'],
    [4, 'active', 'group-beta-22', 1280, 45000, null],
    [5, 'active', 'group-beta-22', 1920, 120000, 'anime'],
    [6, 'active', null, null, null, null],
    [7, 'active', null, 1280, 120000, 'anime'],
    [8, 'dead', 'group-alpha-1', 2560, 60200, 'other'],
    [9, 'hidden', null, null, null, null],
    [10, 'active', 'group-gamma-3', 1280, 80000, 'other'],
  ];
  for (const [id, status, group, width, duration, classification] of rows) {
    video.run(id, `https://cdn.example/video/1280x720/${id}.mp4`,
      `2026-12-${String(id).padStart(2, '0')}T00:00:00.000Z`, status);
    if (width) {
      metadata.run(id, width, Math.round(width * 9 / 16), duration,
        width * 1000, width * 10, group, classification);
    }
  }
}

function createDb({ migrations = ['0400', '0500'], withSeed = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA);
  if (migrations.includes('0400')) sqlite.exec(MIGRATION_0400);
  if (withSeed) seed(sqlite);
  if (migrations.includes('0500')) sqlite.exec(MIGRATION_0500);
  return sqlite;
}

function d1(sqlite, sqlLog = []) {
  return {
    prepare(sql) {
      sqlLog.push(sql);
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          const row = sqlite.prepare(sql).get(...params);
          return row ? { ...row } : null;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...params).map((row) => ({ ...row })) };
        },
        async run() {
          const result = sqlite.prepare(sql).run(...params);
          return { meta: { changes: Number(result.changes) } };
        },
      };
      return statement;
    },
  };
}

function makeBucket() {
  const objects = new Map();
  const puts = [];
  return {
    objects,
    puts,
    async head(key) {
      const object = objects.get(key);
      return object ? { customMetadata: { ...object.customMetadata } } : null;
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        customMetadata: { ...object.customMetadata },
        async text() { return object.body; },
      };
    },
    async put(key, body, options) {
      puts.push({ key, customMetadata: { ...(options?.customMetadata || {}) } });
      objects.set(key, { body, customMetadata: { ...(options?.customMetadata || {}) } });
    },
  };
}

const SNAPSHOT_KEY = 'video/active-playback/v1.json';
const MARKER_KEY = 'video/active-playback/v1.refresh.json';

function normalizeRow(row) {
  return {
    id: Number(row.id),
    mediaUrl: row.mediaUrl,
    firstSeenAt: new Date(Date.parse(row.firstSeenAt)).toISOString(),
    classification: row.classification ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    durationMs: row.durationMs ?? null,
  };
}

function makeHarness(options) {
  const sqlite = createDb(options);
  const bucket = makeBucket();
  const sqlLog = [];
  let nextAt = Date.parse('2026-12-18T00:00:00.000Z');
  let lastAt = nextAt;
  const harness = {
    sqlite,
    bucket,
    sqlLog,
    version() {
      return sqlite.prepare(
        'SELECT feed_dirty_version AS v FROM d1_maintenance_state WHERE id = 1').get().v;
    },
    dirty() {
      return sqlite.prepare(
        'SELECT group_key, video_id, seq FROM feed_dirty_groups ORDER BY group_key, video_id')
        .all().map((row) => ({ ...row }));
    },
    oracle() {
      // Full-scan rows after the retention eligibility filter the
      // snapshot publish applies (recent all resolutions, past
      // near-Full-HD, anime HD+).
      return sqlite.prepare(ACTIVE_PLAYBACK_ROWS_SQL).all()
        .filter((row) => isFeedEligibleVideo(
          row.mediaUrl, row.classification, row.firstSeenAt,
          lastAt, row.width, row.height, row.durationMs))
        .map(normalizeRow);
    },
    snapshotRows() {
      const body = JSON.parse(bucket.objects.get(SNAPSHOT_KEY).body);
      return body.items.map(([id, mediaUrl, firstSeenMs, flag, width, height, durationMs]) => ({
        id,
        mediaUrl,
        firstSeenAt: new Date(firstSeenMs).toISOString(),
        classification: flag === 'a' ? 'anime' : flag === 'o' ? 'other' : null,
        width: width > 0 ? width : null,
        height: height > 0 ? height : null,
        durationMs: durationMs > 0 ? durationMs : null,
      }));
    },
    assertOracle(message) {
      assert.deepEqual(harness.snapshotRows(), harness.oracle(), message);
    },
    markerMeta() { return bucket.objects.get(MARKER_KEY)?.customMetadata; },
    bodyMeta() { return bucket.objects.get(SNAPSHOT_KEY)?.customMetadata; },
    async refresh(atIso) {
      const at = atIso ? Date.parse(atIso) : nextAt;
      lastAt = at;
      nextAt = at + 10 * 60_000;
      sqlLog.length = 0;
      bucket.puts.length = 0;
      const logs = [];
      const originalLog = console.log;
      console.log = (...args) => {
        if (args[0] === 'feed-snapshot-refresh') logs.push(args[1]);
        else originalLog(...args);
      };
      try {
        // Fresh DB wrapper per refresh simulates a new isolate: no
        // in-isolate coalescing or primed-row reuse across refreshes.
        const rowCount = await refreshFeedSnapshot(
          { DB: d1(sqlite, sqlLog), DATA_BUCKET: bucket },
          new Date(at).toISOString());
        return {
          rowCount,
          at: new Date(at).toISOString(),
          mode: logs.at(-1)?.mode,
          dirtyRows: logs.at(-1)?.dirtyRows,
          sql: [...sqlLog],
          puts: [...bucket.puts],
        };
      } finally {
        console.log = originalLog;
      }
    },
  };
  return harness;
}

sqliteTest('dirty triggers record effective groups for every event', () => {
  const sqlite = createDb({ withSeed: false });
  const state = () => sqlite.prepare(
    'SELECT feed_dirty_version AS v, feed_dirty_epoch AS e FROM d1_maintenance_state').get();
  const dirty = () => sqlite.prepare(
    'SELECT group_key, video_id, seq FROM feed_dirty_groups ORDER BY group_key, video_id')
    .all().map((row) => [row.group_key, row.video_id, row.seq]);
  const clear = () => sqlite.exec('DELETE FROM feed_dirty_groups');
  assert.deepEqual({ ...state() }, { v: 0, e: 0 });

  sqlite.exec(`INSERT INTO videos VALUES (1, 'https://cdn.example/1.mp4',
    '2026-12-01T00:00:00.000Z', NULL, 'active')`);
  assert.deepEqual(dirty(), [['video:1', 1, 1]]);
  clear();
  sqlite.exec(`INSERT INTO video_metadata VALUES
    (1, 1280, 720, 60000, 1000, 1000, 'group-alpha-1', 'anime')`);
  assert.deepEqual(dirty(), [['group-alpha-1', 1, 2], ['video:1', 1, 2]]);
  clear();
  sqlite.exec(`INSERT INTO videos VALUES (2, 'https://cdn.example/2.mp4',
    '2026-12-01T00:00:00.000Z', NULL, 'active')`);
  clear();
  sqlite.exec(`INSERT INTO video_metadata VALUES
    (2, 1280, 720, 20000, 1000, 1000, NULL, 'other')`);
  assert.deepEqual(dirty(), [['video:2', 2, 4]]);
  clear();
  // Videos update resolves the effective group through metadata.
  sqlite.exec(`UPDATE videos SET media_url = 'https://cdn.example/1b.mp4' WHERE id = 1`);
  assert.deepEqual(dirty(), [['group-alpha-1', 1, 5]]);
  clear();
  sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 2`);
  assert.deepEqual(dirty(), [['video:2', 2, 6]]);
  clear();
  // Metadata update records old and new effective groups.
  sqlite.exec(`UPDATE video_metadata SET variant_group_key = 'group-beta-22' WHERE video_id = 1`);
  assert.deepEqual(dirty(), [['group-alpha-1', 1, 7], ['group-beta-22', 1, 7]]);
  clear();
  // No-op and irrelevant updates do not bump.
  sqlite.exec('UPDATE video_metadata SET width = 1280 WHERE video_id = 1');
  sqlite.exec(`UPDATE videos SET last_seen_at = '2026-12-18T00:00:00.000Z' WHERE id = 1`);
  assert.deepEqual(dirty(), []);
  assert.equal(state().v, 7);
  // Metadata delete records old group plus singleton.
  sqlite.exec('DELETE FROM video_metadata WHERE video_id = 1');
  assert.deepEqual(dirty(), [['group-beta-22', 1, 8], ['video:1', 1, 8]]);
  clear();
  sqlite.exec(`INSERT INTO video_metadata VALUES
    (1, 1280, 720, 60000, 1000, 1000, 'group-alpha-1', 'anime')`);
  clear();
  // Video delete resolves the group before the metadata cascade.
  sqlite.exec('DELETE FROM videos WHERE id = 1');
  assert.ok(dirty().some(([group, videoId]) => group === 'group-alpha-1' && videoId === 1));
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS c FROM video_metadata WHERE video_id = 1').get().c, 0);
  clear();
  sqlite.exec('DELETE FROM video_metadata WHERE video_id = 2');
  clear();
  const before = state().v;
  sqlite.exec('DELETE FROM videos WHERE id = 2');
  assert.deepEqual(dirty(), [['video:2', 2, before + 1]]);
});

sqliteTest('incremental merge matches full-scan oracle across mutations', async () => {
  const h = makeHarness();
  const initial = await h.refresh();
  assert.equal(initial.mode, 'full');
  h.assertOracle('initial publish');
  assert.deepEqual(h.dirty(), []);
  // Claim marker, then body, then checkpoint marker, then the
  // per-category snapshot objects.
  assert.deepEqual(initial.puts.map((put) => put.key), [
    MARKER_KEY, SNAPSHOT_KEY, MARKER_KEY,
    'video/active-playback/v1-vertical.json',
    'video/active-playback/v1-horizontal.json',
    'video/active-playback/v1-vertical-past.json',
    'video/active-playback/v1-horizontal-past.json',
    'video/active-playback/v1-anime.json'
  ]);
  assert.equal(h.markerMeta().feedVersion, String(h.version()));
  assert.ok(h.markerMeta().contentHash);

  const checkpointBefore = { ...h.markerMeta() };
  const mutations = [
    ['insert singleton', `INSERT INTO videos VALUES (11, 'https://cdn.example/video/1280x720/11.mp4', '2026-12-11T00:00:00.000Z', NULL, 'active')`],
    ['insert dead', `INSERT INTO videos VALUES (12, 'https://cdn.example/video/1280x720/12.mp4', '2026-12-12T00:00:00.000Z', NULL, 'dead')`],
    ['revive', `UPDATE videos SET status = 'active' WHERE id = 12`],
    ['winner media_url', `UPDATE videos SET media_url = 'https://cdn.example/video/1920x1080/2-v2.mp4' WHERE id = 2`],
    ['first_seen_at', `UPDATE videos SET first_seen_at = '2026-12-17T00:00:00.000Z' WHERE id = 6`],
    ['winner dies', `UPDATE videos SET status = 'dead' WHERE id = 5`],
    ['winner revives', `UPDATE videos SET status = 'active' WHERE id = 5`],
    ['delete group winner', 'DELETE FROM videos WHERE id = 2'],
    ['delete singleton', 'DELETE FROM videos WHERE id = 6'],
    ['metadata insert joins group', `INSERT INTO video_metadata VALUES (11, 2560, 1440, 45100, 2560000, 25600, 'group-beta-22', 'anime')`],
    ['insert video with metadata', (db) => {
      db.exec(`INSERT INTO videos VALUES (13, 'https://cdn.example/video/1920x1080/13.mp4', '2026-12-13T00:00:00.000Z', NULL, 'active')`);
      db.exec(`INSERT INTO video_metadata VALUES (13, 1920, 1080, 80100, 1920000, 19200, 'group-gamma-3', 'other')`);
    }],
    ['group move', `UPDATE video_metadata SET variant_group_key = 'group-gamma-3' WHERE video_id = 4`],
    ['group to singleton', 'UPDATE video_metadata SET variant_group_key = NULL WHERE video_id = 10'],
    ['resolution change', 'UPDATE video_metadata SET width = 2560, height = 1440 WHERE video_id = 1'],
    ['duration split collapses', 'UPDATE video_metadata SET duration_ms = 59500 WHERE video_id = 3'],
    ['duration split reappears', 'UPDATE video_metadata SET duration_ms = 20000 WHERE video_id = 3'],
    ['classification change', `UPDATE video_metadata SET classification = 'other' WHERE video_id = 7`],
    ['metadata delete singleton', 'DELETE FROM video_metadata WHERE video_id = 7'],
    ['metadata delete to singleton', 'DELETE FROM video_metadata WHERE video_id = 11'],
    ['group move with classification', `UPDATE video_metadata SET variant_group_key = 'group-alpha-1', classification = 'other' WHERE video_id = 5`],
    ['dead member revives', `UPDATE videos SET status = 'active' WHERE id = 8`],
    ['batch of mutations', (db) => {
      db.exec(`INSERT INTO videos VALUES (14, 'https://cdn.example/video/1280x720/14.mp4', '2026-12-14T00:00:00.000Z', NULL, 'active')`);
      db.exec('DELETE FROM videos WHERE id = 12');
      db.exec(`UPDATE videos SET status = 'active' WHERE id = 9`);
      db.exec(`UPDATE video_metadata SET variant_group_key = 'group-beta-22' WHERE video_id = 4`);
    }],
  ];
  for (const [label, mutation] of mutations) {
    if (typeof mutation === 'function') mutation(h.sqlite);
    else h.sqlite.exec(mutation);
    const result = await h.refresh();
    assert.equal(result.mode, 'incremental', label);
    assert.ok(result.sql.includes(ACTIVE_PLAYBACK_DIRTY_ROWS_SQL), label);
    assert.ok(!result.sql.includes(ACTIVE_PLAYBACK_ROWS_SQL), label);
    assert.equal(result.rowCount, h.oracle().length, label);
    h.assertOracle(label);
    assert.deepEqual(h.dirty(), [], label);
    assert.equal(h.markerMeta().feedVersion, String(h.version()), label);
    if (label === 'insert singleton') {
      // Claim preserves the checkpoint trio, only backdating time.
      const claim = result.puts[0];
      assert.equal(claim.key, MARKER_KEY);
      assert.equal(claim.customMetadata.feedVersion, checkpointBefore.feedVersion);
      assert.equal(claim.customMetadata.contentHash, checkpointBefore.contentHash);
      assert.equal(claim.customMetadata.rowCount, checkpointBefore.rowCount);
      assert.ok(claim.customMetadata.generatedAt < result.at);
    }
  }
  // No feed-relevant change: gate skips without any scan.
  h.sqlite.exec('UPDATE video_metadata SET width = 2560 WHERE video_id = 1');
  h.sqlite.exec(`UPDATE videos SET last_seen_at = '2026-12-18T01:00:00.000Z' WHERE id = 1`);
  const skipped = await h.refresh();
  assert.equal(skipped.mode, 'skip');
  h.assertOracle('gate skip');
});

sqliteTest('randomized mutations keep incremental snapshot equal to oracle', async () => {
  const h = makeHarness();
  await h.refresh();
  let state = 123456789;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const pick = (values) => values[Math.floor(random() * values.length)];
  const groups = ['group-alpha-1', 'group-beta-22', 'group-gamma-3', 'group-delta-4', null];
  const widths = [640, 1280, 1920, 2560];
  const durations = [20000, 30000, 45000, 60000, 60500, 80000];
  let nextId = 100;
  let urlCounter = 0;
  const insertMetadata = (id) => {
    const width = pick(widths);
    h.sqlite.prepare('INSERT INTO video_metadata VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, width, Math.round(width * 9 / 16), pick(durations),
        width * 1000, width * 10, pick(groups), pick(['anime', 'other', null]));
  };
  for (let step = 0; step < 80; step += 1) {
    const ids = h.sqlite.prepare('SELECT id FROM videos').all().map((row) => row.id);
    const id = pick(ids);
    const hasMetadata = h.sqlite.prepare(
      'SELECT COUNT(*) AS c FROM video_metadata WHERE video_id = ?').get(id).c > 0;
    const versionBefore = h.version();
    switch (Math.floor(random() * 10)) {
      case 0: {
        const newId = nextId;
        nextId += 1;
        h.sqlite.prepare('INSERT INTO videos VALUES (?, ?, ?, NULL, ?)')
          .run(newId, `https://cdn.example/video/1280x720/${newId}.mp4`,
            '2026-12-15T00:00:00.000Z', pick(['active', 'active', 'dead', 'hidden']));
        if (random() < 0.7) insertMetadata(newId);
        break;
      }
      case 1:
        if (ids.length > 5) h.sqlite.prepare('DELETE FROM videos WHERE id = ?').run(id);
        break;
      case 2:
        h.sqlite.prepare('UPDATE videos SET status = ? WHERE id = ?')
          .run(pick(['active', 'dead', 'hidden']), id);
        break;
      case 3:
        urlCounter += 1;
        h.sqlite.prepare('UPDATE videos SET media_url = ? WHERE id = ?')
          .run(`https://cdn.example/video/1280x720/${id}-v${urlCounter}.mp4`, id);
        break;
      case 4:
        h.sqlite.prepare('UPDATE videos SET first_seen_at = ? WHERE id = ?')
          .run(`2026-12-${String(1 + Math.floor(random() * 17)).padStart(2, '0')}T00:00:00.000Z`, id);
        break;
      case 5:
        if (hasMetadata) {
          h.sqlite.prepare('UPDATE video_metadata SET variant_group_key = ? WHERE video_id = ?')
            .run(pick(groups), id);
        } else insertMetadata(id);
        break;
      case 6:
        if (hasMetadata) h.sqlite.prepare('DELETE FROM video_metadata WHERE video_id = ?').run(id);
        else insertMetadata(id);
        break;
      case 7:
        if (hasMetadata) {
          const width = pick(widths);
          h.sqlite.prepare(
            'UPDATE video_metadata SET width = ?, height = ?, size_bytes = ?, bitrate_bps = ? WHERE video_id = ?')
            .run(width, Math.round(width * 9 / 16), width * 1000, width * 10, id);
        }
        break;
      case 8:
        if (hasMetadata) {
          h.sqlite.prepare('UPDATE video_metadata SET duration_ms = ? WHERE video_id = ?')
            .run(pick(durations), id);
        }
        break;
      default:
        if (hasMetadata) {
          h.sqlite.prepare('UPDATE video_metadata SET classification = ? WHERE video_id = ?')
            .run(pick(['anime', 'other', null]), id);
        }
        break;
    }
    const result = await h.refresh();
    assert.equal(result.mode, h.version() === versionBefore ? 'skip' : 'incremental',
      `step ${step}`);
    h.assertOracle(`step ${step}`);
    assert.deepEqual(h.dirty(), [], `step ${step}`);
  }
});

sqliteTest('unchanged-content publish leaves older body verifiable by hash', async () => {
  const h = makeHarness();
  await h.refresh();
  // Net-zero change: dirty rows exist but content returns to base.
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  h.sqlite.exec(`UPDATE videos SET status = 'active' WHERE id = 5`);
  const unchanged = await h.refresh();
  assert.equal(unchanged.mode, 'incremental');
  assert.ok(!unchanged.puts.some((put) => put.key === SNAPSHOT_KEY));
  assert.ok(Number(h.bodyMeta().feedVersion) < Number(h.markerMeta().feedVersion));
  assert.equal(h.bodyMeta().contentHash, h.markerMeta().contentHash);
  h.assertOracle('net-zero');
  // Next merge verifies the older body through the checkpoint hash.
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  const next = await h.refresh();
  assert.equal(next.mode, 'incremental');
  h.assertOracle('hash-verified base');
});

sqliteTest('body newer than marker (crash after body put) still merges', async () => {
  const h = makeHarness();
  await h.refresh();
  const oldMarker = { ...h.markerMeta() };
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  await h.refresh();
  // Simulate the crash: marker never advanced, dirty rows not cleared.
  h.bucket.objects.get(MARKER_KEY).customMetadata = oldMarker;
  h.sqlite.prepare('INSERT INTO feed_dirty_groups VALUES (?, ?, ?)')
    .run('group-beta-22', 5, h.version());
  h.sqlite.exec(`UPDATE videos SET media_url = 'https://cdn.example/video/1280x720/4-v2.mp4' WHERE id = 4`);
  const result = await h.refresh();
  assert.equal(result.mode, 'incremental');
  h.assertOracle('body newer than marker');
  assert.deepEqual(h.dirty(), []);
});

sqliteTest('stale base snapshot falls back to full scan', async () => {
  const h = makeHarness();
  await h.refresh();
  const body = JSON.parse(h.bucket.objects.get(SNAPSHOT_KEY).body);
  body.contentHash = 'bogus';
  h.bucket.objects.get(SNAPSHOT_KEY).body = JSON.stringify(body);
  h.bucket.objects.get(SNAPSHOT_KEY).customMetadata.contentHash = 'bogus';
  h.bucket.objects.get(SNAPSHOT_KEY).customMetadata.feedVersion =
    String(Number(h.markerMeta().feedVersion) - 1);
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  const result = await h.refresh();
  assert.equal(result.mode, 'full');
  h.assertOracle('stale base');
  assert.deepEqual(h.dirty(), []);
});

sqliteTest('dirty-row threshold bounds incremental recompute', async () => {
  const h = makeHarness();
  await h.refresh();
  const insertFakeDirty = (count) => {
    const insert = h.sqlite.prepare('INSERT INTO feed_dirty_groups VALUES (?, ?, ?)');
    for (let i = 0; i < count; i += 1) {
      insert.run(`fake-group-${i}`, 900000 + i, h.version());
    }
  };
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  insertFakeDirty(11999);
  const boundary = await h.refresh();
  assert.equal(boundary.mode, 'incremental');
  assert.equal(boundary.dirtyRows, 12000);
  h.assertOracle('threshold boundary');
  assert.deepEqual(h.dirty(), []);

  h.sqlite.exec(`UPDATE videos SET status = 'active' WHERE id = 5`);
  insertFakeDirty(12000);
  const over = await h.refresh();
  assert.equal(over.mode, 'full');
  assert.equal(over.dirtyRows, 12001);
  h.assertOracle('over threshold');
  assert.deepEqual(h.dirty(), []);
});

sqliteTest('epoch and checkpoint bounds gate incremental recompute', async () => {
  // Checkpoint exactly at the epoch: recording covers everything after.
  const h = makeHarness({ migrations: ['0400'] });
  await h.refresh();
  h.sqlite.exec(MIGRATION_0500);
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  assert.equal((await h.refresh()).mode, 'incremental');
  h.assertOracle('checkpoint at epoch');

  // Checkpoint before the epoch: unrecorded changes may exist.
  const epoch = h.sqlite.prepare(
    'SELECT feed_dirty_epoch AS e FROM d1_maintenance_state').get().e;
  h.bucket.objects.get(MARKER_KEY).customMetadata.feedVersion = String(epoch - 1);
  h.sqlite.exec(`UPDATE videos SET status = 'active' WHERE id = 5`);
  assert.equal((await h.refresh()).mode, 'full');
  h.assertOracle('checkpoint before epoch');

  // Checkpoint ahead of the current version: inconsistent, full scan.
  h.bucket.objects.get(MARKER_KEY).customMetadata.feedVersion = String(h.version() + 10);
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  assert.equal((await h.refresh()).mode, 'full');
  h.assertOracle('checkpoint ahead of version');
});

sqliteTest('UTC day rollover forces full scan, then incremental resumes', async () => {
  const h = makeHarness();
  await h.refresh('2026-12-18T00:00:00.000Z');
  const nextDay = await h.refresh('2026-12-19T00:00:00.000Z');
  assert.equal(nextDay.mode, 'full');
  assert.equal(h.bodyMeta().generatedAt.slice(0, 10), '2026-12-19');
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  const result = await h.refresh('2026-12-19T00:10:00.000Z');
  assert.equal(result.mode, 'incremental');
  h.assertOracle('day rollover');
});

sqliteTest('pre-migration databases fall back to full scans', async () => {
  const versionOnly = makeHarness({ migrations: ['0400'] });
  assert.equal((await versionOnly.refresh()).mode, 'full');
  versionOnly.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  assert.equal((await versionOnly.refresh()).mode, 'full');
  versionOnly.assertOracle('dirty version without groups');
  assert.equal(versionOnly.markerMeta().feedVersion, String(versionOnly.version()));

  const untracked = makeHarness({ migrations: [] });
  assert.equal((await untracked.refresh()).mode, 'full');
  untracked.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  assert.equal((await untracked.refresh()).mode, 'full');
  untracked.assertOracle('no dirty tracking');
  assert.equal(untracked.markerMeta().feedVersion, undefined);
});

sqliteTest('fallback scan captures version before scanning and primes it', async () => {
  const h = makeHarness();
  const db = d1(h.sqlite, h.sqlLog);
  const before = h.oracle();
  const page = await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 10,
  });
  assert.ok(page.items.length > 0);
  const primed = readPrimedActivePlaybackRows(db);
  assert.equal(primed.feedVersion, h.version());
  const primedVersion = primed.feedVersion;
  // A change after the scan stays dirty: primed publish records the
  // captured checkpoint and clears only up to it.
  h.sqlite.exec(`UPDATE videos SET status = 'dead' WHERE id = 5`);
  const requestedAt = new Date(Date.parse(primed.generatedAt) + 60_000).toISOString();
  const logs = [];
  const originalLog = console.log;
  console.log = (...args) => { if (args[0] === 'feed-snapshot-refresh') logs.push(args[1]); };
  try {
    await refreshFeedSnapshot({ DB: db, DATA_BUCKET: h.bucket }, requestedAt);
  } finally {
    console.log = originalLog;
  }
  assert.equal(logs.at(-1)?.mode, 'primed');
  assert.equal(h.markerMeta().feedVersion, String(primedVersion));
  assert.deepEqual(h.snapshotRows(), before);
  assert.deepEqual(h.dirty(), [
    { group_key: 'group-beta-22', video_id: 5, seq: primedVersion + 1 },
  ]);
  const nextAt = new Date(Date.parse(primed.generatedAt) + 11 * 60_000).toISOString();
  const result = await h.refresh(nextAt);
  assert.equal(result.mode,
    nextAt.slice(0, 10) === requestedAt.slice(0, 10) ? 'incremental' : 'full');
  h.assertOracle('after primed publish');
  assert.deepEqual(h.dirty(), []);
});

sqliteTest('scoped query plan uses indexes, not full scans', () => {
  const sqlite = createDb({ withSeed: false });
  const video = sqlite.prepare(
    'INSERT INTO videos VALUES (?, ?, ?, NULL, ?)');
  const metadata = sqlite.prepare('INSERT INTO video_metadata VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (let i = 1; i <= 5000; i += 1) {
    video.run(i, `https://cdn.example/video/1280x720/${i}.mp4`,
      '2026-12-01T00:00:00.000Z', 'active');
    metadata.run(i, 1280, 720, 60000, 1280000, 12800, `group-${i % 500}-key`, null);
  }
  for (let i = 5001; i <= 7000; i += 1) {
    video.run(i, `https://cdn.example/video/1280x720/${i}.mp4`,
      '2026-12-01T00:00:00.000Z', 'active');
  }
  sqlite.exec('DELETE FROM feed_dirty_groups');
  sqlite.exec(`INSERT INTO feed_dirty_groups VALUES
    ('group-10-key', 10, 1), ('video:6000', 6000, 1)`);
  const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${ACTIVE_PLAYBACK_DIRTY_ROWS_SQL}`)
    .all(1).map((row) => row.detail).join('\n');
  assert.match(plan, /SEARCH metadata USING (COVERING )?INDEX idx_video_metadata_variant_group/);
  assert.match(plan, /SEARCH feed_dirty_groups USING INDEX idx_feed_dirty_groups_seq/);
  assert.match(plan, /SEARCH video USING INTEGER PRIMARY KEY/);
  assert.doesNotMatch(plan, /SCAN (video|metadata|feed_dirty_groups)\b/);
});
