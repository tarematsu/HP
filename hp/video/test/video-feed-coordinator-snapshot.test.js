import assert from 'node:assert/strict';
import test from 'node:test';

import { VideoFeedCoordinator } from '../src/video-feed-coordinator.js';

test('liveness with no transitions generates a missing feed snapshot', async () => {
  const objects = new Map();
  const scannedSql = [];
  const env = {
    DB: {
      prepare(sql) {
        if (sql.includes('FROM video_liveness_state')) {
          return { async first() { return null; } };
        }
        scannedSql.push(sql);
        return { async all() { return { results: [] }; } };
      }
    },
    DATA_BUCKET: {
      async head(key) {
        const object = objects.get(key);
        return object ? { customMetadata: object.customMetadata } : null;
      },
      async put(key, body, options) {
        objects.set(key, { body, customMetadata: options?.customMetadata || {} });
      }
    }
  };
  const coordinator = new VideoFeedCoordinator({ storage: {} }, env);

  const response = await coordinator.fetch(new Request(
    'https://homepanel.internal/video-liveness-run', { method: 'POST' }
  ));

  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(Number(result.deadCount || 0), 0);
  assert.equal(Number(result.revivedCount || 0), 0);
  assert.ok(objects.has('video/active-playback/v1.json'));
  assert.ok(objects.has('video/active-playback/v1.refresh.json'));
  assert.ok(scannedSql.length > 0);
});
