import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const july19Policy = readFileSync(
  new URL('../../native/src/sh_july19_stats_policy_fix.h', import.meta.url), 'utf8');
const composition = readFileSync(
  new URL('../../native/src/sh_track_boundary_script.h', import.meta.url), 'utf8');

test('July 19 auth capture remains in the Stationhead composition', () => {
  assert.match(composition, /#include "sh_july19_stats_policy_fix\.h"/);
  assert.match(july19Policy, /const NativeXhr = window\.XMLHttpRequest/);
  assert.match(july19Policy, /getHeader\('authorization'\)/);
});
