import assert from 'node:assert/strict';
import test from 'node:test';

import { refreshFeedSnapshot } from '../src/feed-snapshot.js';

test('feed snapshot refresh coalesces bursts to avoid repeated full scans', async () => {
  let dbQueries = 0;
  const env = {
    DB: { prepare() { dbQueries += 1; throw new Error('must not scan'); } },
    DATA_BUCKET: {
      async head() {
        return {
          customMetadata: {
            generatedAt: '2026-12-17T16:00:00.000Z',
            rowCount: '123',
            schemaVersion: '4'
          }
        };
      }
    }
  };
  assert.equal(await refreshFeedSnapshot(env, '2026-12-17T16:03:00.000Z'), 123);
  assert.equal(dbQueries, 0);
});
