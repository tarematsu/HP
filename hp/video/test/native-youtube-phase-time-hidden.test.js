import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const wrapper = readFileSync(
  new URL('../../native/src/renderer_panels/media_section.inc', import.meta.url), 'utf8');
const host = readFileSync(
  new URL('../../native/src/renderer_panels/media_host.inc', import.meta.url), 'utf8');

test('cursor hiding remains independent', () => {
  assert.match(wrapper, /kNativeMediaCursorSuppressionScript/);
  assert.match(wrapper, /cursor:none !important/);
  assert.match(host, /AddScriptToExecuteOnDocumentCreated\(\s*kNativeMediaCursorSuppressionScript/);
  assert.match(wrapper, /script == kNativeMediaTverWatchdogScript/);
  assert.match(wrapper, /script == kNativeMediaYoutubeWatchdogScript/);
});
