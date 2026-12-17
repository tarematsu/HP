import assert from 'node:assert/strict';
import test from 'node:test';

import { inferVideoOrientation } from '../src/video-orientation.js';

test('orientation uses the final adjacent dimension segment', () => {
  assert.equal(
    inferVideoOrientation('https://cdn.example/640x360/720x1280/video.mp4'),
    'vertical'
  );
});
