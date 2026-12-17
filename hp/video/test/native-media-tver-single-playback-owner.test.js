import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readExpandedNativeSource } from './helpers/read-expanded-native-source.js';

const runtime = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_tver_episode_loop_policy.inc', import.meta.url);
const mediaBase = readFileSync(
  new URL('../../native/src/renderer_panels/media_section_base.inc', import.meta.url), 'utf8');

test('one TVer runtime owns event reporting and idempotent playback recovery', () => {
  assert.match(runtime, /window\.__homePanelTverRuntime/);
  assert.match(runtime, /'playing','pause','waiting','stalled','ended','error'/);
  assert.match(runtime, /if \(video\.paused && !video\.ended\)/);
  assert.match(runtime, /video\.play\(\)\?\.catch/);
  assert.match(runtime, /arm\(play, 'play', 1200\)/);
  assert.match(runtime, /post\('homepanel:tver-wake'\)/);
});

test('paused TVer playback recovery never toggles the video surface', () => {
  assert.doesNotMatch(runtime, /point\(video\)/);
  assert.doesNotMatch(runtime, /video\.pause\s*\(/);
});

test('TVer redesigned settings bridge owns program setup before native fullscreen', () => {
  assert.match(runtime, /currentSettingsSpeedConfirmed/);
  assert.match(runtime, /currentSettingsQualityConfirmed/);
  assert.match(runtime, /if \(!speedConfirmed \|\| !qualityConfirmed\)/);
  assert.match(runtime, /homepanel:tver-fullscreen-key/);
  assert.match(runtime, /currentSettingsFullscreenRequestAt/);
  assert.match(runtime, /state\.fullscreenCornerTapAt = now/);
});

test('TVer routing keys live directly in the shared media base', () => {
  assert.match(mediaBase, /kNativeMediaTverWatchdogScript\[\]/);
  assert.match(mediaBase, /homepanel-tver-watchdog-routing-key/);
  assert.doesNotMatch(mediaBase, /MutationObserver|querySelectorAll|video\.play/);
});