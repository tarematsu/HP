import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const reconcile = readFileSync(new URL('../worker/src/minute-facts-day-reconcile.js', import.meta.url), 'utf8');
const normalize = readFileSync(new URL('../worker/src/minute-facts-write-guards.js', import.meta.url), 'utf8');

test('protected corrections are not overwritten by restore writes', () => {
  assert.match(reconcile, /PROTECTED_CORRECTION_PRIORITY = 200/);
  assert.match(reconcile, /source_priority \|\| 0\) >= PROTECTED_CORRECTION_PRIORITY\) continue/);
  assert.match(normalize, /excluded\.source_priority>sh_minute_facts\.source_priority/);
});
