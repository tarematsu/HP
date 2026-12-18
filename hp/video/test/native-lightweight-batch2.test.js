import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = filename => readFileSync(
  new URL('../../native/src/' + filename, import.meta.url), 'utf8');

test('viewport observer only reacts to policy-breaking mutations', () => {
  const viewport = source('renderer_panels/media_viewport_policy.inc');
  assert.match(viewport, /const mutationMatters = records =>/);
  assert.match(viewport, /node\.id === id/);
  assert.match(viewport, /if \(mutationMatters\(records\)\) schedule\(\)/);
  assert.doesNotMatch(viewport, /new MutationObserver\(schedule\)/);
  assert.match(viewport, /yt-navigate-finish/);
});

test('healthy Stationhead auth scans are throttled and avoid innerText', () => {
  const interaction = source('sh_runtime_interaction_script.h');
  assert.match(interaction, /lastHealthyAuthScanAt/);
  assert.match(interaction, /now - lastHealthyAuthScanAt < 5000/);
  assert.match(interaction, /return cheap \|\| normalize\(element\?\.innerText\)/);
});

test('startup X scripts are removed when the X phase ends', () => {
  const host = source('renderer_panels/media_host.inc');
  assert.match(host, /RemoveScriptToExecuteOnDocumentCreated\(xLikeScriptId_\.c_str\(\)\)/);
  assert.match(host, /RemoveScriptToExecuteOnDocumentCreated\(xAnimeScriptId_\.c_str\(\)\)/);
  assert.match(host, /startupXActive_ = false;\s*RemoveStartupXScripts\(\)/);
});
