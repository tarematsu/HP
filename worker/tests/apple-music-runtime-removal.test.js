import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const fastStore = readFileSync(new URL('../src/minute-facts-fast-store.js', import.meta.url), 'utf8');

test('minute enrichment handoff does not copy Apple Music IDs', () => {
  const compactQueue = fastStore.slice(
    fastStore.indexOf('function compactPlaybackQueue'),
    fastStore.indexOf('async function enqueueMinuteEnrichment'),
  );
  assert.doesNotMatch(compactQueue, /apple[_-]?music/i);
  assert.match(compactQueue, /spotify_id/);
  assert.match(compactQueue, /isrc/);
});

