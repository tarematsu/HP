import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readExpandedNativeSource } from './helpers/read-expanded-native-source.js';

const runtime = readExpandedNativeSource(
  '../../native/src/renderer_panels/media_tver_episode_loop_policy.inc', import.meta.url);
const mediaBase = readFileSync(
  new URL('../../native/src/renderer_panels/media_section_base.inc', import.meta.url), 'utf8');

test('paused TVer playback recovery never toggles the video surface', () => {
  assert.doesNotMatch(runtime, /video\.pause\s*\(/);
});

test('TVer redesigned settings bridge owns program setup before native fullscreen', () => {
  assert.match(runtime, /if \(!speedConfirmed \|\| !qualityConfirmed\)/);
});

test('TVer routing keys live directly in the shared media base', () => {
  assert.doesNotMatch(mediaBase, /MutationObserver|querySelectorAll|video\.play/);
});