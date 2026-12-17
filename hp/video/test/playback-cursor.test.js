import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePlaybackCursor } from '../src/playback-cursor.js';

test('invalid playback cursors safely restart pagination', () => {
  assert.equal(parsePlaybackCursor('start'), null);
  assert.equal(parsePlaybackCursor('not-a-cursor'), null);
  assert.deepEqual(parsePlaybackCursor('1.42.7'), {
    phase: 1,
    shuffleKey: 42,
    videoId: 7
  });
});
