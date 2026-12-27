import assert from 'node:assert/strict';
import test from 'node:test';

import {
  inferVideoOrientation,
  matchesOrientation,
  normalizeOrientation
} from '../public/video-orientation.js';
import {
  inferVideoDimensions,
  inferVideoOrientation as inferServerOrientation,
  isHdVideo,
  matchesVideoOrientationFilter,
  normalizeVideoOrientationFilter
} from '../src/video-orientation.js';

test('orientation is determined only by portrait or landscape aspect ratio', () => {
  const samples = [
    ['https://cdn.example/video/360x640/a.mp4', 'vertical'],
    ['https://cdn.example/video/720x1280/b.mp4', 'vertical'],
    ['https://cdn.example/video/1080x1920/c.mp4', 'vertical'],
    ['https://cdn.example/video/640x360/d.mp4', 'horizontal'],
    ['https://cdn.example/video/1920x1080/e.mp4', 'horizontal'],
    ['https://cdn.example/video/500x500/f.mp4', 'horizontal'],
    ['https://cdn.example/video/no-dimensions/g.mp4', 'horizontal']
  ];
  for (const [url, expected] of samples) {
    assert.equal(inferVideoOrientation(url), expected);
    assert.equal(inferServerOrientation(url), expected);
  }
});

test('the three playback categories are vertical, horizontal and anime', () => {
  const vertical = 'https://cdn.example/video/360x640/a.mp4';
  const horizontal = 'https://cdn.example/video/640x360/b.mp4';

  assert.equal(matchesOrientation(vertical, 'vertical'), true);
  assert.equal(matchesOrientation(horizontal, 'horizontal'), true);
  assert.equal(matchesOrientation(vertical, 'anime', 'anime'), true);
  assert.equal(matchesOrientation(vertical, 'anime', 'other'), false);

  assert.equal(matchesVideoOrientationFilter(vertical, 'vertical'), true);
  assert.equal(matchesVideoOrientationFilter(horizontal, 'horizontal'), true);
  assert.equal(matchesVideoOrientationFilter(vertical, 'anime', 'anime'), true);
  assert.equal(matchesVideoOrientationFilter(vertical, 'anime', 'other'), false);
  assert.equal(matchesVideoOrientationFilter(vertical, 'vertical-1080'), true);
  assert.equal(matchesVideoOrientationFilter(horizontal, 'horizontal-720'), true);
});

test('legacy player preferences migrate to the corresponding orientation', () => {
  assert.equal(normalizeOrientation('vertical-720'), 'vertical');
  assert.equal(normalizeOrientation('vertical-1080'), 'vertical');
  assert.equal(normalizeOrientation('horizontal-720'), 'horizontal');
  assert.equal(normalizeOrientation('horizontal-1080'), 'horizontal');
  assert.equal(normalizeOrientation('anime'), 'anime');
  assert.equal(normalizeOrientation('both'), 'vertical');
  assert.equal(normalizeOrientation('nonsense'), 'vertical');

  assert.equal(normalizeVideoOrientationFilter('vertical'), 'vertical');
  assert.equal(normalizeVideoOrientationFilter('horizontal'), 'horizontal');
  assert.equal(normalizeVideoOrientationFilter('anime'), 'anime');
  assert.equal(normalizeVideoOrientationFilter('square'), 'both');
  assert.equal(normalizeVideoOrientationFilter(null), 'both');
});

test('HD floor keeps 720p-class and drops below-HD or unknown', () => {
  assert.equal(isHdVideo('https://cdn.example/video/1280x720/a.mp4'), true);
  assert.equal(isHdVideo('https://cdn.example/video/720x1280/b.mp4'), true);
  assert.equal(isHdVideo('https://cdn.example/video/1920x1080/c.mp4'), true);
  assert.equal(isHdVideo('https://cdn.example/video/854x480/d.mp4'), false);
  assert.equal(isHdVideo('https://cdn.example/video/640x640/e.mp4'), false);
  assert.equal(isHdVideo('https://cdn.example/video/720x720/f.mp4'), false);
  assert.equal(isHdVideo('https://cdn.example/video/1280x544/g.mp4'), false);
  assert.equal(isHdVideo('https://cdn.example/video/no-dimensions/h.mp4'), false);
  // Metadata dimensions win over the URL segment.
  assert.equal(isHdVideo('https://cdn.example/video/1280x720/i.mp4', 640, 360), false);
  assert.equal(isHdVideo('https://cdn.example/video/640x360/j.mp4', 1280, 720), true);
});

test('dimension parser extracts only what is needed to determine orientation', () => {
  assert.deepEqual(inferVideoDimensions('https://cdn.example/640x360/360x640/video.mp4'), {
    width: 360,
    height: 640
  });
  assert.equal(inferVideoDimensions('not a url'), null);
});
