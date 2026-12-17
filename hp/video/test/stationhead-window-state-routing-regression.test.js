import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = name => readFileSync(new URL(`../../native/src/${name}`, import.meta.url), 'utf8');
const bridge = source('stationhead_monitor_probe.h');
const handles = source('app_stationhead_handles.cpp');
const layout = source('sh_layout.cpp');

test('Stationhead startup preview is armed before the deferred WebView start and stays fullscreen behind the dashboard', () => {
  assert.match(bridge, /gStationheadBackgroundPreview\{true\}/);
  assert.doesNotMatch(bridge, /ComputeMediaSurfaceAnchors|anchors\.clock|kStationheadSurfaceWidth|kStationheadSurfaceHeight|CenterMediaSurfaceOnAnchor/);
});

test('initial startup keeps the in-client background preview armed through WebView creation', () => {
  const start = section(
    handles,
    'void StationheadHandleBase::Start()',
    'void StationheadHandleBase::Tick(',
  );
  assert.match(start, /SetStationheadBackgroundPreview\(true\)/);
  assert.ok(
    start.indexOf('SetStationheadBackgroundPreview(true)') <
      start.indexOf('player_->Start()'),
  );
});

test('stable audio retires the startup preview without a periodic-refresh rearm path', () => {
  const sync = section(
    handles,
    'void SyncStationheadBackgroundPreview(',
    'static_assert(',
  );
  assert.match(sync, /if \(!StationheadBackgroundPreview\(\) \|\| !player\.AudioPlaying\(\)\) return;/);
  assert.match(sync, /!state\.navigating && !state\.loginRequired/);
  assert.match(sync, /!state\.spotifyAuthorization/);
  assert.match(sync, /const auto state = player\.ReadSchedulerState\(\)/);
  assert.match(sync, /SetStationheadBackgroundPreview\(false\)/);
  assert.doesNotMatch(sync, /SetStationheadBackgroundPreview\(true\)/);
  assert.doesNotMatch(handles, /IsStationheadPeriodicRefresh|kStationheadPeriodicRefreshDetail|50-minute periodic refresh/);
  assert.match(bridge, /StationheadBackgroundBounds/);
  assert.doesNotMatch(bridge, /StationheadOffscreenBounds/);

  const tick = section(
    handles,
    'void StationheadHandleBase::Tick(int64_t nowMs)',
    'void StationheadHandleBase::ShowAfterAudioStop()',
  );
  assert.match(tick, /player_->RecoverUnavailableAuthorization\(\);[\s\S]*SyncStationheadBackgroundPreview/);
  assert.match(tick, /player_->EvaluateAudioLossRecovery\(nowMs\);[\s\S]*SyncStationheadBackgroundPreview/);

  const changes = section(
    handles,
    'uint32_t StationheadHandleBase::ConsumeChangeFlags()',
    'void StationheadHandleBase::AssignPlayer(',
  );
  assert.match(changes, /SyncStationheadBackgroundPreview\(\*player_, workspaceBounds_\)/);
});

test('non-auth playback selection changes only foreground state, not onscreen geometry', () => {
  const policy = section(
    layout,
    'constexpr StationheadSurfacePolicy ResolveStationheadSurfacePolicy(',
    'static_assert(!ResolveStationheadSurfacePolicy(',
  );

  const interactive = section(
    handles,
    'bool StationheadHandleBase::IsInteractive(',
    'bool StationheadHandleBase::SuppressTrackTransitionGap(',
  );
  assert.match(interactive, /status\.loginRequired \|\| status\.spotifyAuthorization/);
  assert.doesNotMatch(interactive, /!status\.audioPlaying/);
});
