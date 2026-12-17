import assert from 'node:assert/strict';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createPartialRevision } from '../src/minute-partial-revision.js';
import { queueStructuralHash, queueStructurePayload } from '../src/minute-facts-normalize.js';
import { resolveMissingQueueRevisionTracks } from '../src/minute-queue-revision-progress.js';

test('resume resolves only holes while preserving preceding duration and invalid schedules', async () => {
  const tracks = [100, 200, null, 400].map((duration_ms, position) => ({ position, duration_ms }));
  let selected;
  const resolved = await resolveMissingQueueRevisionTracks(tracks, [{ position: 0 }, { position: 2 }], async (missing) => {
    selected = missing.map((track) => track.position);
    return missing.map((track) => ({ ...track, trackId: track.position + 10 }));
  });
  assert.deepEqual(selected, [1, 3]);
  assert.deepEqual(resolved.map(({ playbackOffset, scheduleValid }) => [playbackOffset, scheduleValid]), [[100, true], [null, false]]);
  await resolveMissingQueueRevisionTracks(tracks, tracks, () => assert.fail('complete positions must not resolve again'));
});

for (const createRevision of [createPartialRevision]) {
  test(`${createRevision.name}: resume does not read or rewrite persisted track identities`, async () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readFileSync(new URL('../../database/facts-migrations/001_initial_schema.sql', import.meta.url), 'utf8'));
    const calls = [];
    const db = sqliteD1(sqlite, {
      batch: 'parallel',
      onExecute: (kind, sql, args) => calls.push({ sql, args }),
    });
    const queue = { queue_id: 7, start_time: 1700000000000, tracks: [0, 1, 2].map((position) => ({ position, isrc: `JP-${position}`, duration_ms: 100 })) };
    const hash = await queueStructuralHash(queue, queueStructurePayload(queue));
    sqlite.prepare(`INSERT INTO sh_queue_revisions(id,channel_id,queue_id,queue_start_time,effective_at,received_at,structural_hash,item_count,status,source,source_priority) VALUES(1,318,7,?,1,1,?,3,'pending','live_collector',100)`).run(queue.start_time, hash);
    sqlite.exec(`INSERT INTO sh_tracks(id,canonical_key,isrc,first_seen_at,last_seen_at) VALUES(10,'isrc:JP-0','JP-0',1,1),(12,'isrc:JP-2','JP-2',1,1);
      INSERT INTO sh_queue_revision_items(revision_id,position,track_id,duration_ms,playback_offset_ms,schedule_valid) VALUES(1,0,10,100,0,1),(1,2,12,100,200,1);`);
    const input = { channelId: 318, stationId: null, sessionId: null, queue, observedAt: 1700000000100, receivedAt: 1700000000101 };
    await createRevision(db, null, input);
    assert.deepEqual(sqlite.prepare('SELECT position,playback_offset_ms FROM sh_queue_revision_items ORDER BY position').all().map((row) => [row.position,row.playback_offset_ms]), [[0,0],[1,100],[2,200]]);
    assert.equal(sqlite.prepare('SELECT last_seen_at FROM sh_tracks WHERE id=10').get().last_seen_at, 1);
    assert.equal(sqlite.prepare('SELECT last_seen_at FROM sh_tracks WHERE id=12').get().last_seen_at, 1);
    const identityReads = calls.filter(({ sql }) => /FROM sh_tracks|FROM sh_track_aliases/.test(sql));
    assert.ok(identityReads.length > 0);
    assert.ok(identityReads.every(({ args }) => !args.includes('JP-0') && !args.includes('JP-2') && !args.includes('isrc:JP-0') && !args.includes('isrc:JP-2')));
    calls.length = 0;
    await createRevision(db, null, input);
    assert.equal(calls.length, 1);
    sqlite.close();
  });

}

function atomicDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../../database/facts-migrations/001_initial_schema.sql', import.meta.url), 'utf8'));
  const calls = [];
  const db = sqliteD1(sqlite, {
    batch: 'transaction',
    onExecute: (kind, sql, args) => calls.push({ sql, args }),
    onResult: (kind, sql, args, result) => {
      if (result?.meta) calls.at(-1).changes = result.meta.changes;
    },
  });
  return { sqlite, db, calls };
}

function atomicQueue(trackCount) {
  return {
    queue_id: 7,
    start_time: 1700000000000,
    total_track_count: trackCount,
    tracks: Array.from({ length: trackCount }, (_, position) => ({
      position, isrc: `JP-${position}`, duration_ms: 100,
    })),
  };
}

test('new partial revision is inserted complete atomically with its items', async () => {
  const { sqlite, db, calls } = atomicDatabase();
  const result = await createPartialRevision(db, null, {
    channelId: 318, stationId: null, sessionId: null,
    queue: atomicQueue(3), observedAt: 1700000000100, receivedAt: 1700000000101,
  });
  assert.equal(result.created, true);
  assert.equal(result.materializedCount, 3);
  assert.equal(result.coverageComplete, true);
  const revision = sqlite.prepare(
    'SELECT status,item_count,materialized_item_count,coverage_complete FROM sh_queue_revisions',
  ).get();
  assert.deepEqual({ ...revision }, {
    status: 'complete', item_count: 3, materialized_item_count: 3, coverage_complete: 1,
  });
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS count FROM sh_queue_revision_items').get().count, 3,
  );
  const revisionWrites = calls.filter(({ sql }) => /INTO sh_queue_revisions|UPDATE sh_queue_revisions/.test(sql));
  // One complete insert; the completion guard is a 0-row no-op. No pending row.
  assert.equal(revisionWrites.length, 2);
  assert.match(revisionWrites[0].sql, /'complete'/);
  assert.equal(revisionWrites[0].changes, 1);
  assert.equal(revisionWrites[1].changes, 0);
  sqlite.close();
});

test('atomic complete insert completes a concurrently inserted pending revision', async () => {
  const { sqlite, db } = atomicDatabase();
  const queue = atomicQueue(2);
  const hash = await queueStructuralHash(queue, queueStructurePayload(queue));
  // Same unique key, but a queue start the reusable lookup does not match.
  sqlite.prepare(`INSERT INTO sh_queue_revisions(
      channel_id,queue_id,queue_start_time,effective_at,received_at,
      structural_hash,item_count,status,source,source_priority)
    VALUES(318,7,?,1700000000100,1,?,2,'pending','live_collector',100)`)
    .run(queue.start_time + 1, hash);
  const result = await createPartialRevision(db, null, {
    channelId: 318, stationId: null, sessionId: null,
    queue, observedAt: 1700000000100, receivedAt: 1700000000101,
  });
  const revision = sqlite.prepare(
    'SELECT id,status,materialized_item_count FROM sh_queue_revisions',
  ).get();
  assert.equal(result.revisionId, revision.id);
  assert.equal(revision.status, 'complete');
  assert.equal(revision.materialized_item_count, 2);
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS count FROM sh_queue_revision_items').get().count, 2,
  );
  sqlite.close();
});

test('atomic complete insert never resurrects an invalid revision', async () => {
  const { sqlite, db } = atomicDatabase();
  const queue = atomicQueue(2);
  const hash = await queueStructuralHash(queue, queueStructurePayload(queue));
  sqlite.prepare(`INSERT INTO sh_queue_revisions(
      channel_id,queue_id,queue_start_time,effective_at,received_at,
      structural_hash,item_count,status,source,source_priority)
    VALUES(318,7,?,1700000000100,1,?,2,'invalid','live_collector',100)`)
    .run(queue.start_time, hash);
  await assert.rejects(
    createPartialRevision(db, null, {
      channelId: 318, stationId: null, sessionId: null,
      queue, observedAt: 1700000000100, receivedAt: 1700000000101,
    }),
    /failed to create or resume partial queue revision/,
  );
  assert.equal(sqlite.prepare('SELECT status FROM sh_queue_revisions').get().status, 'invalid');
  sqlite.close();
});

test('oversized new partial revision keeps the resumable pending flow', async () => {
  const { sqlite, db, calls } = atomicDatabase();
  const result = await createPartialRevision(db, null, {
    channelId: 318, stationId: null, sessionId: null,
    queue: atomicQueue(34), observedAt: 1700000000100, receivedAt: 1700000000101,
  });
  assert.equal(result.materializedCount, 34);
  assert.equal(sqlite.prepare('SELECT status FROM sh_queue_revisions').get().status, 'complete');
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS count FROM sh_queue_revision_items').get().count, 34,
  );
  assert.ok(calls.some(({ sql }) => /INTO sh_queue_revisions/.test(sql) && sql.includes("'pending'")));
  sqlite.close();
});
