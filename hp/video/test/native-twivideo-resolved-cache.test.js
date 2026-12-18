import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const collector = readFileSync(
  new URL('../../native/src/twivideo_collector.cpp', import.meta.url),
  'utf8',
);

test('TwiVideo resolved URLs persist with a 30-day TTL across restarts', () => {
  assert.match(collector, /kResolvedUrlCacheTtlMs = 30LL \* 24 \* 60 \* 60 \* 1000/);
  assert.match(collector, /twivideo-resolved-cache\.tsv/);
  assert.match(collector, /LoadResolvedUrlCache\(userDataFolder_, nowMs\)/);
  assert.match(collector, /SaveResolvedUrlCache\(userDataFolder_, resolvedUrlCache_, UnixMillis\(\)\)/);
  // Cached final URLs are still imported to cloud; only the redirect GET
  // is skipped, so server-side last_seen semantics are preserved.
  assert.match(collector, /cachedUrls\.push_back\(cached->second\)/);
  assert.match(collector, /state->urls = cachedUrls/);
  // Cache entries are revalidated to the video CDN host on load.
  assert.match(collector, /host != L"video\.twimg\.com"/);
});
