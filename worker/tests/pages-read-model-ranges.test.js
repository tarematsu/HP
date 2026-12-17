import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MATERIALIZED_API_VARIANTS,
  materializedApiKey,
} from '../../site/functions/lib/api-contract.js';

const ALL_VARIANTS = [
  'dashboard',
  'history:daily',
  'history:weekly',
  'history:broadcasts',
  'host-history:summary',
  'spotify-playcounts',
];

test('canonical materialized variants exclude playback and monthly history', () => {
  const materialized = new Map(MATERIALIZED_API_VARIANTS.map((variant) => [variant.key, variant]));
  assert.deepEqual([...materialized.keys()], ALL_VARIANTS);
  assert.equal(materialized.has('track-history'), false);
  assert.equal(materialized.has('history:monthly'), false);
  assert.equal(materializedApiKey('https://pages.test/api/track-history'), null);
  assert.equal(materializedApiKey('https://pages.test/api/history?mode=monthly'), null);
  assert.equal(materialized.get('host-history:summary').cadence_minutes, 1440);
  assert.equal(materialized.get('history:daily').cadence_minutes, 1440);
  assert.equal(materialized.get('history:weekly').cadence_minutes, 1440);
  assert.equal(materialized.get('history:broadcasts').cadence_minutes, 1440);
  assert.equal(materialized.get('spotify-playcounts').cadence_minutes, 720);
  assert.equal(materialized.get('spotify-playcounts').event_driven, true);
  assert.equal(materialized.get('dashboard').cadence_minutes, 5);
});
