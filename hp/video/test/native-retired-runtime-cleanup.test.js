import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');

test('native monitor DOM authentication probes target selected or potentially unauthenticated profiles', () => {
  const code = source('sh_audio_loss.cpp');
  assert.match(code, /const bool needsDomProbe = selectedMonitor \|\|/);
  assert.match(code, /!snapshot\.audioPlaying/);
  assert.match(code, /if \(needsDomProbe\)/);
  assert.match(code, /clearMonitorAuth = true/);
});
