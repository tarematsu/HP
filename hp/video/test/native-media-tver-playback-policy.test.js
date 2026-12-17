import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readExpandedNativeSource } from './helpers/read-expanded-native-source.js';

const runtime = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_tver_episode_loop_policy.inc', import.meta.url);
const nativeQueue = readFileSync(
  new URL('../../native/src/renderer_panels/media_tver_cloud_queue_refresh.inc', import.meta.url), 'utf8');

test('TVer uses one episode-scoped runtime while queue state stays native-owned', () => {
  assert.match(runtime, /location\.pathname\.startsWith\('\/episodes\/'\)/);
  assert.doesNotMatch(runtime, /__homePanelTverEpisodeQueue|sessionStorage/);
  assert.match(nativeQueue, /std::vector<std::wstring> queueEpisodeIds/);
  assert.match(nativeQueue, /std::vector<std::wstring> consumedEpisodeIds/);
});

test('TVer ad skip is chosen before ordinary legacy program recovery', () => {
  const adIndex = runtime.indexOf('if (adActive) {');
  const skipIndex = runtime.indexOf("arm(skip, 'skip-ad', 600)", adIndex);
  const normalFullscreen = runtime.indexOf('if (!fullscreen()) return requestFullscreen();', skipIndex);
  const paused = runtime.indexOf('if (video.paused && !video.ended)', normalFullscreen);
  assert.ok(adIndex >= 0 && skipIndex > adIndex);
  assert.ok(normalFullscreen > skipIndex && paused > normalFullscreen);
  const adBranch = runtime.slice(adIndex, normalFullscreen);
  assert.doesNotMatch(adBranch, /video\.play\(/);
  assert.doesNotMatch(adBranch, /video\.volume = 1\.0/);
  assert.doesNotMatch(adBranch, /video\.playbackRate = 1\.75/);
});

test('TVer fullscreen is independent of settings confirmation and uses native gesture', () => {
  const speedConfirmed = runtime.indexOf('currentSettingsSpeedConfirmed');
  const qualityConfirmed = runtime.indexOf('currentSettingsQualityConfirmed');
  const gate = runtime.indexOf('if (!speedConfirmed || !qualityConfirmed)');
  const fullscreen = runtime.indexOf("post('homepanel:tver-fullscreen-key')");
  assert.ok(speedConfirmed >= 0 && qualityConfirmed > speedConfirmed);
  assert.ok(fullscreen >= 0 && fullscreen < gate && gate > qualityConfirmed);
});

test('TVer low quality synchronizes the redesigned current-value menu until confirmed', () => {
  assert.match(runtime, /state\.qualityApplied/);
  assert.match(runtime, /lowOption/);
  assert.match(runtime, /qualityConfirmed\) state\.qualityApplied = true/);
});

test('paused TVer program recovery is idempotent and uses the same trusted control path', () => {
  assert.match(runtime, /video\.play\(\)\?\.catch\?\.\(\(\) => \{\}\)/);
  assert.doesNotMatch(runtime, /video\.pause\(/);
  assert.doesNotMatch(runtime, /point\(video\)/);
});

test('TVer natural completion requires the active program media near its real end', () => {
  assert.match(runtime, /state\.programEndPending = true/);
  assert.match(runtime, /state\.endReported = true/);
  assert.match(runtime, /post\('homepanel:tver-ended'\)/);
  assert.doesNotMatch(runtime, /episodeMaxPlaybackMs|postrollGraceMs/);
});

test('TVer program speed is applied only to long-form non-ad media and volume stays after the legacy ad branch', () => {
  const programFlag = runtime.indexOf('const programMedia = duration > 65 && !adMarker;');
  const programBranch = runtime.indexOf('if (programMedia) {', programFlag);
  const rateIndex = runtime.indexOf('video.playbackRate = 1.75', programBranch);
  assert.ok(programFlag >= 0 && programBranch > programFlag && rateIndex > programBranch);

  const adIndex = runtime.indexOf('if (adActive) {');
  const volumeIndex = runtime.indexOf('video.volume = 1.0', adIndex);
  assert.ok(adIndex >= 0 && volumeIndex > adIndex);
  assert.match(runtime, /if \(video\.muted\) video\.muted = false/);
});

test('TVer observation is player-scoped and event-driven', () => {
  assert.match(runtime, /document\.addEventListener\('fullscreenchange'/);
});