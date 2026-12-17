import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');
const config = source('config.h');
const cloudConfig = source('cloud_config.cpp');
const app = source('app.cpp');
const player = source('sh.h');
const policy = source('sh_track_boundary_message_policy.h');
const trackScript = source('sh_track_boundary_script.h');

test('native schedule owns Stationhead destinations', () => {
  assert.match(config, /url = L"https:\/\/www\.stationhead\.com\/sakuramankai"/);
  assert.match(config, /std::wstring fallbackUrl = L"https:\/\/www\.stationhead\.com\/buddy46"/);
  assert.match(cloudConfig, /kCanonicalPrimaryStationheadUrl\[\] =[\s\S]*L"https:\/\/www\.stationhead\.com\/sakuramankai"/);
  assert.match(cloudConfig, /config\.stationhead\.fallbackUrl = kCanonicalFallbackStationheadUrl;/);
  assert.doesNotMatch(cloudConfig, /config\.stationhead\.fallbackUrl\.clear\(\)/);

  assert.doesNotMatch(player, /StationheadNextRouteChangeAt|SetRouteDelayMinutes/);
  assert.match(player, /NextWakeAt\(\) const noexcept \{ return nextTickAt_; \}/);
});

test('Stationhead has no preventive periodic reload or timed room switching', () => {
  const wake = section(policy, '#define NextWakeAt()', '#define RecoverUnavailableAuthorization()');
  assert.doesNotMatch(policy, /StationheadScheduledReload|scheduledReload|stationhead_scheduled_reload/);
  assert.doesNotMatch(wake, /Reload/);
  assert.doesNotMatch(player, /StationheadNextRouteChangeAt|routeDelayMs_/);
});

test('one-minute native audio health and loss recovery remain active', () => {
  const wake = section(policy, '#define NextWakeAt()', '#define RecoverUnavailableAuthorization()');
  assert.match(wake, /audioHealthCheckStartedAt_/);
  assert.match(wake, /StationheadAudioHealthCheckIntervalMs\(\)/);
  assert.match(wake, /audioLossRecoveryStartedAt_/);
  assert.match(wake, /StationheadAudioRecoverySettleMs\(\)/);
  assert.match(policy, /const int64_t nowMs = UnixMillis\(\)/);
  assert.match(policy, /PollPeriodicAudioHealth\(nowMs\)/);
});

test('page-side track-boundary polling stays removed', () => {
  const script = section(trackScript, 'inline std::wstring StationheadTrackBoundaryScript(',
    '}  // namespace hp');
  assert.doesNotMatch(script, /timeupdate|setInterval|MutationObserver|track-ended/);
});

test('App schedules every Stationhead handle independently', () => {
  assert.match(app, /stationheadPeers_\[i\]->NextWakeAt\(\)/);
  assert.match(app, /stationheadPeers_\[i\]->Tick\(now\)/);
  assert.match(app, /stationhead_->Tick\(now\)/);
  assert.doesNotMatch(app, /SetRouteDelayMinutes/);
  assert.doesNotMatch(app, /UpdateStationheadPlaybackFallback|ApplyScheduledStationheadAudioProfile/);
});
