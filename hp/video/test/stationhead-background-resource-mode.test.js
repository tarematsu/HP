import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const layout = readFileSync(
  new URL('../../native/src/sh_layout.cpp', import.meta.url),
  'utf8',
);
const routing = readFileSync(
  new URL('../../native/src/power_saving_window_routing.inc', import.meta.url),
  'utf8',
);
const bridge = readFileSync(
  new URL('../../native/src/stationhead_monitor_probe.h', import.meta.url),
  'utf8',
);
const appMessages = readFileSync(
  new URL('../../native/src/app_messages.cpp', import.meta.url),
  'utf8',
);

test('Stationhead background playback keeps a full internal surface without forcing a memory target', () => {
  assert.doesNotMatch(
    layout,
    /SetControllerMemoryUsageTarget|put_MemoryUsageTargetLevel|COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_(?:LOW|NORMAL)/,
  );
  assert.match(layout, /playbackHostBounds = surfaceBounds/);
  assert.doesNotMatch(layout, /StationheadOffscreenBounds/);
  assert.doesNotMatch(layout, /put_IsVisible\(FALSE\)/);
});

test('Stationhead playback and auth leave the WebView2 memory target unmanaged in foreground', () => {
  assert.match(layout, /StationheadMonitorForegroundForProfile\(profileName_\)/);
});

test('named Stationhead monitor and interactive auth both overlay the YouTube media panel', () => {
  assert.match(routing, /PostMessageW\(parent_, WM_TIMER, 0, 0\)/);
  assert.match(bridge, /inline std::atomic<unsigned> gStationheadMonitorProfile\{0\}/);
  assert.match(layout, /const RECT monitorPanelBounds = StationheadMonitorPanelBounds\(workspaceBounds\)/);
  assert.match(layout, /const RECT authHostBounds = showAuth \? monitorPanelBounds : surfaceBounds/);
  assert.match(layout, /playbackForeground && \(monitorForeground \|\| interactivePlayback\)/);
  assert.match(layout, /const RECT expectedPlayback = StationheadMonitorPanelBounds\(bounds_\);/);
  assert.match(layout, /SurfaceMatches\(authHostWindow, authController, authSurface, HWND_TOP, false\)/);
  assert.match(layout, /authPlacement = showAuth \? HWND_TOP : HWND_BOTTOM/);
});

test('Stationhead monitor wake invalidates cached placement before Tick relayout', () => {
  assert.match(
    appMessages,
    /case WM_TIMER:[\s\S]*if \(wParam == 0 && stationheadEnabled_\) MarkStationheadPlacementDirty\(\);[\s\S]*Tick\(\);/,
  );
});
