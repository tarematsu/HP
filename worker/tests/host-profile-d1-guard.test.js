import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { persistHostEvent } from '../../packages/sh-shared/host-ingest.mjs';
import { sqliteD1 } from './helpers/sqlite-d1.js';

test('host profile snapshot fills start values once and then writes nothing', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec(`CREATE TABLE sh_host_broadcast_sessions (
    id INTEGER PRIMARY KEY,account_id INTEGER,
    followers_start INTEGER,total_streams_start INTEGER,
    followers_end INTEGER,total_streams_end INTEGER)`);
  database.prepare('INSERT INTO sh_host_broadcast_sessions (id) VALUES (77)').run();
  const updates = [];
  const db = sqliteD1(database, {
    onResult: (kind, sql, _params, result) => {
      if (kind === 'run' && sql.includes('followers_start')) {
        updates.push(result.meta.changes);
      }
    },
  });
  const env = { OTHER_DB: db, DB: db };
  const send = (observedAt, followers) => persistHostEvent(env, {
    type: 'host_profile_snapshot',
    collector_id: 'test',
    observed_at: observedAt,
    data: { session_id: 77, account_id: 5, followers, total_streams: 100 },
  });
  assert.equal((await send(1_700_000_040_000, 10)).accepted, true);
  assert.equal((await send(1_700_000_100_000, 11)).accepted, true);
  assert.deepEqual(updates, [1, 0]);
  const row = database.prepare('SELECT * FROM sh_host_broadcast_sessions WHERE id=77').get();
  assert.equal(row.account_id, 5);
  assert.equal(row.followers_start, 10);
  assert.equal(row.total_streams_start, 100);
  database.close();
});
