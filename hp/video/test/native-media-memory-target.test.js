import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');
const stationheadResourceMode = source('stationhead_permanent_resource_mode.h');

test('Stationhead remains the permanent LOW-memory WebView2 exception', () => {
  assert.match(stationheadResourceMode, /put_MemoryUsageTargetLevel/);
  assert.match(
    stationheadResourceMode,
    /COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW/,
  );
  assert.doesNotMatch(
    stationheadResourceMode,
    /COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL/,
  );
});
