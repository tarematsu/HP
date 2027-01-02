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
  feedSnapshotCategory,
  isFeedEligibleVideo,
  isFullHdVideo,
  isHdVideo,
  isNearFullHdVideo,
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
  const vertical = 'https://cdn.example/video/720x1280/a.mp4';
  const horizontal = 'https://cdn.example/video/1280x720/b.mp4';

  assert.equal(matchesOrientation(vertical, 'vertical'), true);
  assert.equal(matchesOrientation(horizontal, 'horizontal'), true);
  assert.equal(matchesOrientation(vertical, 'anime', 'anime'), true);
  assert.equal(matchesOrientation(vertical, 'anime', 'other'), false);

  assert.equal(matchesVideoOrientationFilter(vertical, 'vertical'), false);
  assert.equal(matchesVideoOrientationFilter(horizontal, 'horizontal'), false);
  assert.equal(matchesVideoOrientationFilter(vertical, 'anime', 'anime'), true);
  assert.equal(matchesVideoOrientationFilter(vertical, 'anime', 'other'), false);
  assert.equal(matchesVideoOrientationFilter(vertical, 'vertical-1080'), false);
  assert.equal(matchesVideoOrientationFilter(horizontal, 'horizontal-720'), false);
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

test('Full-HD floor keeps 1080p-class and drops HD or unknown', () => {
  assert.equal(isFullHdVideo('https://cdn.example/video/1920x1080/a.mp4'), true);
  assert.equal(isFullHdVideo('https://cdn.example/video/1080x1920/b.mp4'), true);
  assert.equal(isFullHdVideo('https://cdn.example/video/3840x2160/c.mp4'), true);
  assert.equal(isFullHdVideo('https://cdn.example/video/1280x720/d.mp4'), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/720x1280/e.mp4'), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/1080x1440/f.mp4'), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/1920x1078/g.mp4'), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/no-dimensions/h.mp4'), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/1920x1080/i.mp4', 1280, 720), false);
  assert.equal(isFullHdVideo('https://cdn.example/video/1280x720/j.mp4', 1920, 1080), true);
});

test('recent/past feed split at exactly 30 days since first collection', async () => {
  const { feedSnapshotCategory, FEED_RECENT_WINDOW_MS } =
    await import('../src/video-orientation.js');
  const now = Date.parse('2026-12-29T00:00:00.000Z');
  const v = 'https://cdn.example/video/1080x1920/a.mp4';
  const h = 'https://cdn.example/video/1920x1080/b.mp4';
  const at = (ms) => new Date(ms).toISOString();
  const boundary = now - FEED_RECENT_WINDOW_MS;
  // Exactly 30 days old is still recent; 1ms older is past.
  assert.equal(matchesVideoOrientationFilter(v, 'vertical', null, at(boundary), now), true);
  assert.equal(matchesVideoOrientationFilter(v, 'vertical-past', null, at(boundary), now), false);
  assert.equal(matchesVideoOrientationFilter(v, 'vertical', null, at(boundary - 1), now), false);
  assert.equal(matchesVideoOrientationFilter(v, 'vertical-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(h, 'horizontal-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(h, 'vertical-past', null, at(boundary - 1), now), false);
  // Anime never enters vertical/horizontal or their past feeds.
  assert.equal(matchesVideoOrientationFilter(v, 'vertical-past', 'anime', at(boundary - 1), now), false);
  assert.equal(matchesVideoOrientationFilter(v, 'anime', 'anime', at(boundary - 1), now), true);
  assert.equal(feedSnapshotCategory(v, null, at(now), now), 'vertical');
  assert.equal(feedSnapshotCategory(v, null, null, now), 'vertical');
  assert.equal(matchesVideoOrientationFilter(v, 'vertical', null, null, now), true);
  assert.equal(matchesVideoOrientationFilter(v, 'vertical-past', null, null, now), false);
  assert.equal(feedSnapshotCategory(v, null, at(boundary - 1), now), 'vertical-past');
  assert.equal(feedSnapshotCategory(h, null, at(boundary - 1), now), 'horizontal-past');
  assert.equal(feedSnapshotCategory(v, 'anime', at(boundary - 1), now), 'anime');
  assert.equal(normalizeVideoOrientationFilter('vertical-past'), 'vertical-past');
  assert.equal(normalizeOrientation('horizontal-past'), 'horizontal-past');

  // Retention: every vertical/horizontal age keeps near-Full-HD only (long>=1800,
  // short>=1000), anime keeps HD or above at any age.
  const vHd = 'https://cdn.example/video/720x1280/hd.mp4';
  const hHd = 'https://cdn.example/video/1280x720/hd.mp4';
  const vSd = 'https://cdn.example/video/360x640/sd.mp4';
  const noDims = 'https://cdn.example/video/no-dimensions/x.mp4';
  const nearV = 'https://cdn.example/video/1078x1920/near.mp4';
  const nearH = 'https://cdn.example/video/1920x1078/near.mp4';
  assert.equal(isNearFullHdVideo(nearV), true);
  assert.equal(isNearFullHdVideo(nearH), true);
  assert.equal(isNearFullHdVideo('https://cdn.example/video/1080x1440/x.mp4'), false);
  assert.equal(isNearFullHdVideo('https://cdn.example/video/896x1920/x.mp4'), false);
  assert.equal(matchesVideoOrientationFilter(vHd, 'vertical', null, at(now), now), false);
  assert.equal(matchesVideoOrientationFilter(vSd, 'vertical', null, at(now), now), false);
  assert.equal(matchesVideoOrientationFilter(noDims, 'horizontal', null, at(now), now), false);
  assert.equal(matchesVideoOrientationFilter(vHd, 'vertical-past', null, at(boundary - 1), now), false);
  assert.equal(matchesVideoOrientationFilter(hHd, 'horizontal-past', null, at(boundary - 1), now), false);
  assert.equal(matchesVideoOrientationFilter(nearV, 'vertical-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(nearH, 'horizontal-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(v, 'vertical-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(h, 'horizontal-past', null, at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(vSd, 'anime', 'anime', at(now), now), false);
  assert.equal(matchesVideoOrientationFilter(hHd, 'anime', 'anime', at(boundary - 1), now), true);
  assert.equal(matchesVideoOrientationFilter(noDims, 'anime', 'anime', at(now), now), false);
  assert.equal(matchesVideoOrientationFilter(noDims, 'vertical-past', null, at(boundary - 1), now), false);
  assert.equal(isFeedEligibleVideo(vSd, null, at(now), now), false);
  assert.equal(isFeedEligibleVideo(vSd, null, at(boundary - 1), now), false);
  assert.equal(isFeedEligibleVideo(hHd, 'anime', at(boundary - 1), now), true);
  assert.equal(feedSnapshotCategory(vHd, null, at(boundary - 1), now), null);
  assert.equal(feedSnapshotCategory(nearV, null, at(boundary - 1), now), 'vertical-past');
  assert.equal(feedSnapshotCategory(vSd, null, at(now), now), null);
  assert.equal(feedSnapshotCategory(vSd, 'anime', at(now), now), null);
  assert.equal(feedSnapshotCategory(hHd, 'anime', at(boundary - 1), now), 'anime');
  assert.equal(isFeedEligibleVideo(hHd, 'anime', at(now), now, 1280, 720, 61000), false);
  assert.equal(matchesVideoOrientationFilter(hHd, 'anime', 'anime', at(now), now, 1280, 720, 61000), false);
  assert.equal(feedSnapshotCategory(hHd, 'anime', at(now), now, 1280, 720, 61000), null);
  assert.equal(isFeedEligibleVideo(hHd, 'anime', at(now), now, 1280, 720, 61001), true);
  assert.equal(isFeedEligibleVideo(hHd, 'anime', at(now), now, 1280, 720, null), true);
  assert.equal(isFeedEligibleVideo(hHd, 'anime', at(now), now, 1280, 720, 0), true);
  assert.equal(isFeedEligibleVideo(v, null, at(now), now, null, null, 30000), true);
  // 8-30 days remains recent, while older near-Full-HD items are past;
  // every eligible item belongs to exactly one of those categories.
  const eightDaysAgo = at(now - 8 * 86_400_000);
  const thirtyOneDaysAgo = at(now - 31 * 86_400_000);
  assert.equal(feedSnapshotCategory(v, null, eightDaysAgo, now), 'vertical');
  assert.equal(feedSnapshotCategory(v, null, thirtyOneDaysAgo, now), 'vertical-past');
  for (const seenAt of [at(now), at(boundary), at(boundary - 1), eightDaysAgo, thirtyOneDaysAgo]) {
    const category = feedSnapshotCategory(v, null, seenAt, now);
    const matches = ['vertical', 'vertical-past'].filter((filter) =>
      matchesVideoOrientationFilter(v, filter, null, seenAt, now));
    assert.equal(matches.length, category == null ? 0 : 1);
  }
});
