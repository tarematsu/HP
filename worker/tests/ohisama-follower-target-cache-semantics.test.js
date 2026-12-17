import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OHISAMA_FOLLOWER_TARGET_CACHE_KEY,
  cachedOhisamaFollowerMetadataRegistrar,
} from '../src/ohisama-follower-target-cache.js';
import { FakeR2 } from './helpers/fake-r2.js';

test('Ohisama R2 cache suppresses metadata work but not registry work outside the wrapper', async () => {
  const r2 = new FakeR2(JSON.stringify({ version: 3, handles: ['host-a'] }));
  let metadataCalls = 0;
  const cachedMetadata = cachedOhisamaFollowerMetadataRegistrar(async () => {
    metadataCalls += 1;
    return true;
  });

  assert.equal(await cachedMetadata({ PAGES_RESPONSE_R2: r2 }, { host_handle: 'host-a' }, 1000), false);
  assert.equal(metadataCalls, 0);
  assert.equal(r2.puts.length, 0);
  assert.equal(OHISAMA_FOLLOWER_TARGET_CACHE_KEY, 'stationhead/ohisama/follower-targets.json');
});
