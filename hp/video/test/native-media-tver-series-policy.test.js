import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const wrapper = readFileSync(
  new URL('../../native/src/renderer_panels/media_section.inc', import.meta.url), 'utf8');
const feed = readFileSync(
  new URL('../../native/src/renderer_panels/media_tver_cloud_feed_native.inc', import.meta.url), 'utf8');
const refresh = readFileSync(
  new URL('../../native/src/renderer_panels/media_tver_cloud_queue_refresh.inc', import.meta.url), 'utf8');

test('unexpected TVer non-episode pages fail back to native navigation', () => {
  assert.match(wrapper, /kNativeMediaTverUnexpectedPageScript/);
  assert.match(wrapper, /tver\.jp\/episodes\//);
  assert.match(wrapper, /NativeMediaWebViewSourceContains\(webview, L"tver\.jp\/"\)/);
  assert.match(wrapper, /'restart'/);
});

test('native cloud feed client is bounded with no series API fallback', () => {
  assert.match(wrapper, /#include "media_tver_cloud_feed_native\.inc"/);
  assert.match(wrapper, /#include "media_tver_cloud_queue_refresh\.inc"/);
  assert.match(feed, /kNativeMediaTverMaximumFeedBytes = 2U \* 1024U \* 1024U/);
  assert.match(feed, /hp::WinHttpDownload/);
  assert.match(feed, /Referer: https:\/\/tver\.jp\//);
  assert.doesNotMatch(feed, /WinHttpOpen\(|WinHttpConnect\(|WinHttpReadData\(/);
  assert.match(feed, /NativeMediaTverFetchCloudFeed/);
  assert.match(feed, /NativeMediaTverCloudFeedEpisodeIds/);
  assert.doesNotMatch(feed, /callSeriesSeasons|callSeasonEpisodes|platform_users\/browser\/create/);
});

test('cloud refresh operates on the single native episode queue', () => {
  assert.match(refresh, /struct NativeMediaTverNativeQueueState/);
  assert.match(refresh, /latestEpisodeIds/);
  assert.match(refresh, /queueEpisodeIds/);
  assert.match(refresh, /consumedEpisodeIds/);
  assert.match(refresh, /currentEpisodeId/);
  assert.match(refresh, /NativeMediaTverFetchCloudFeed\(\)/);
  assert.match(refresh, /NativeMediaTverParseCloudFeed/);
  assert.doesNotMatch(refresh, /__homePanelTverEpisodeQueue\s*[:=]/);
});
