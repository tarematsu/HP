import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = name => readFileSync(
  new URL(`../../native/src/${name}`, import.meta.url),
  'utf8',
);

const profilePolicy = source('sh_playback_resource_policy_fix.h');
const recovery = source('sh_track_boundary_message_policy.h');
const app = source('app.cpp');
const startupCache = source('webview_startup_cache_reset.h');

test('Stationhead periodic native work uses stable one-minute profile phases', () => {
  for (let ordinal = 1; ordinal <= 6; ordinal += 1) {
    assert.match(profilePolicy, new RegExp(`spotify-v2-${ordinal}`));
  }
  assert.match(recovery, /StationheadPeriodicProfileSlot\(profileName_\)/);
});

test('Stationhead startup work stays staggered independently', () => {
  assert.match(
    app,
    /kMediaStartupStageDelayMs \* static_cast<int64_t>\(i \+ 1\)/,
  );
  assert.match(app, /kMediaStartupStageDelayMs \* 6/);
});

test('retired play-count polling cannot reintroduce a synchronized five-minute burst', () => {
  assert.doesNotMatch(startupCache, /StationheadApiPlayStatsScript|kStationheadDailyPlayStatsIntervalMs/);
});
