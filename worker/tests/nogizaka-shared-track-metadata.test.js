import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/solo-station-collector.js', import.meta.url), 'utf8')
  + readFileSync(new URL('../src/nogizaka-raw-materializer.js', import.meta.url), 'utf8');

test('Nogizaka uses the canonical Stationhead identity and metadata pipeline for active queues', () => {
  assert.match(source, /canonicalizeStationheadQueueTracks/);
  assert.match(source, /if \(canonicalizeQueue && active && queue\?\.tracks\?\.length && env\?\.MINUTE_DB\?\.prepare\)/);
  assert.doesNotMatch(source, /resolveMissingSpotifyPresentation/);
});
