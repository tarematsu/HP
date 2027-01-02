import assert from 'node:assert/strict';
import test from 'node:test';

import {
  invalidateAllActivePlaybackCache,
  readAllActivePlaybackCursorPage
} from '../src/active-playback-feed.js';
import { ACTIVE_PLAYBACK_ROWS_SQL } from '../src/active-playback-rows.js';
import { refreshFeedSnapshot } from '../src/feed-snapshot.js';

function countingDb() {
  const db = {
    scans: 0,
    sql: [],
    prepare(sql) {
      db.sql.push(sql);
      return {
        async first() { return { version: 3 }; },
        async all() {
          db.scans += 1;
          return {
            results: [{
              id: 1,
              mediaUrl: 'https://cdn.example/video/1920x1080/1.mp4',
              firstSeenAt: new Date(Date.now() - 86_400_000).toISOString(),
              classification: null
            }]
          };
        }
      };
    }
  };
  return db;
}

test('snapshot refresh and D1 fallback share one feed scan per cycle', async () => {
  const db = countingDb();
  // No DATA_BUCKET: refresh still scans and primes; the fallback page
  // read that follows must reuse those rows, not scan active videos again.
  assert.equal(await refreshFeedSnapshot({ DB: db }), 1);
  assert.equal(db.scans, 1);
  assert.equal(db.sql[0], ACTIVE_PLAYBACK_ROWS_SQL);

  const page = await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 10
  });
  assert.deepEqual(page.items.map((item) => item.id), [1]);
  assert.equal(db.scans, 1);

  // Invalidation drops primed rows, so the next fallback read rescans.
  // The fallback captures feed_dirty_version before its scan so the
  // primed rows record the checkpoint they reflect.
  invalidateAllActivePlaybackCache(db);
  await readAllActivePlaybackCursorPage(db, {
    orientation: 'both', cursor: 'start', seed: 7, limit: 10
  });
  assert.equal(db.scans, 2);
  assert.match(db.sql[1], /feed_dirty_version/);
  assert.equal(db.sql[2], ACTIVE_PLAYBACK_ROWS_SQL);
});
