import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dashboardLoader = readFileSync(
  new URL('../../native/src/renderer_dashboard.cpp', import.meta.url),
  'utf8',
);

const artworkCache = readFileSync(
  new URL('../../native/src/artwork_cache.h', import.meta.url),
  'utf8',
);
const airHistory = readFileSync(
  new URL('../../native/src/app_air_history.cpp', import.meta.url),
  'utf8',
);
const stationheadHandles = readFileSync(
  new URL('../../native/src/app_stationhead_handles.cpp', import.meta.url),
  'utf8',
);
const stationheadPlayerHeader = readFileSync(
  new URL('../../native/src/sh.h', import.meta.url),
  'utf8',
);
const sensorSerial = readFileSync(
  new URL('../../native/src/sensors_serial.cpp', import.meta.url),
  'utf8',
);
const loggerHeader = readFileSync(
  new URL('../../native/src/logger.h', import.meta.url),
  'utf8',
);
const loggerSource = readFileSync(
  new URL('../../native/src/logger.cpp', import.meta.url),
  'utf8',
);
const radarUi = readFileSync(
  new URL('../../native/src/renderer_radar_ui.cpp', import.meta.url),
  'utf8',
);
const bitmapCache = readFileSync(
  new URL('../../native/src/renderer_bitmap_cache.cpp', import.meta.url),
  'utf8',
);
const rendererHeader = readFileSync(
  new URL('../../native/src/web_renderer.h', import.meta.url),
  'utf8',
);
const panelState = readFileSync(
  new URL('../../native/src/renderer_panel_state.cpp', import.meta.url),
  'utf8',
);
const layout = readFileSync(
  new URL('../../native/src/renderer_panels/layout_overrides.inc', import.meta.url),
  'utf8',
);

test('dashboard loader publishes weather and energy changes', () => {
  assert.match(dashboardLoader, /const bool contentChanged = weatherChanged \|\| energyChanged;/);
});

test('dashboard loader retains a compact signature instead of the full JSON copy', () => {
  assert.match(dashboardLoader, /compatibility field name/);
  assert.match(dashboardLoader, /const std::string contentSignature =/);
  assert.match(
    dashboardLoader,
    /std::to_string\(sourceSize\) \+ ":" \+ std::to_string\(Fnv1a64\(text\)\)/,
  );
  assert.match(dashboardLoader, /dashboardUtf8_ = contentSignature;/);
  assert.doesNotMatch(dashboardLoader, /dashboardUtf8_ = std::move\(text\)/);
});

test('unused artwork pipeline performs no native caching or download', () => {
  assert.match(artworkCache, /inline std::wstring CacheArtworkUrl/);
  assert.match(artworkCache, /return \{\};/);
  assert.doesNotMatch(
    artworkCache,
    /MemoryIndex|WinHttpDownload|spotify-artwork-cache|NetworkRequestCoordinator/,
  );
});

test('air history display remains five minute data while persistence is batched', () => {
  assert.match(airHistory, /kAirHistoryBucketMs = 5LL \* 60 \* 1000;/);
  assert.match(airHistory, /kAirHistoryPersistIntervalMs = 30LL \* 60 \* 1000;/);
  assert.match(
    airHistory,
    /now - lastAirHistorySavedAt_ >= kAirHistoryPersistIntervalMs[\s\S]*SaveAirHistory\(\)/,
  );
  assert.doesNotMatch(
    airHistory,
    /\+\+renderState_\.airHistoryRevision;\s*SaveAirHistory\(\);\s*MarkRenderStateDirty\(\);/s,
  );
});

test('steady Stationhead ticks read only the authorization flag', () => {
  assert.match(stationheadPlayerHeader, /bool SpotifyAuthorizationActive\(\) const/);
  assert.match(stationheadHandles, /player_->SpotifyAuthorizationActive\(\)/);
  assert.doesNotMatch(stationheadHandles, /player_->Status\(\)\.spotifyAuthorization/);
});

test('missing serial sensors use bounded exponential retry backoff', () => {
  assert.match(sensorSerial, /kSerialRetryInitial = std::chrono::seconds\(10\)/);
  assert.match(sensorSerial, /kSerialRetryMaximum = std::chrono::seconds\(60\)/);
  assert.match(sensorSerial, /const auto waitForRetry/);
  assert.match(sensorSerial, /retryDelay = std::min\(retryDelay \* 2, kSerialRetryMaximum\)/);
  assert.match(sensorSerial, /if \(changed\) PostMessageW\(window_, WM_HP_SENSOR_UPDATED/);
  assert.doesNotMatch(sensorSerial, /wait_for\(lock, std::chrono::seconds\(10\)/);
});

test('runtime logger performs no file I/O', () => {
  assert.match(loggerHeader, /explicit Logger\([^)]*\) noexcept \{\}/);
  assert.match(loggerHeader, /void Info\([^)]*\) const noexcept \{\}/);
  assert.match(loggerHeader, /void Warn\([^)]*\) const noexcept \{\}/);
  assert.match(loggerHeader, /void Error\([^)]*\) const noexcept \{\}/);
  assert.doesNotMatch(loggerHeader, /ofstream|mutex_|path_|currentBytes_|pendingBytes_/);
  assert.doesNotMatch(loggerSource, /ofstream|wofstream|write\(|flush\(|Rotate|create_directories|file_size/);
});

test('single radar waits only for cloud update notifications', () => {
  assert.match(radarUi, /radarComposeWake_\.wait\(waitLock/);
  assert.match(radarUi, /radarComposePending_/);
  assert.doesNotMatch(radarUi, /wait_for\s*\(/);
});

test('single radar performs no local frame snapshot serialization', () => {
  assert.match(radarUi, /DecodeImageFileToBitmap/);
  assert.match(radarUi, /radarFrameBitmap_ = decoded/);
});

test('radar updates invalidate only the relocated radar section', () => {
  assert.match(radarUi, /InvalidatePanelSection\(nativeMainWindow_, PanelSection::Radar\);/);
  assert.doesNotMatch(radarUi, /InvalidateAllNativePanels\(\)/);
  assert.doesNotMatch(radarUi, /CreateCompatibleDC/);
});

test('native bitmap caching keeps only weather icons plus the single radar frame', () => {
  assert.match(bitmapCache, /kWeatherIconBitmapCacheLimit = 12;/);
  assert.match(rendererHeader, /HBITMAP radarFrameBitmap_ = nullptr;/);
});

test('native panels share one retained backing bitmap', () => {
  assert.match(bitmapCache, /PanelBackBuffer& buffer = nativeBackBuffer_/);
  assert.match(bitmapCache, /buffer\.width >= width && buffer\.height >= height/);
  assert.doesNotMatch(bitmapCache, /nativeBackBuffers_\[/);
});

test('clock second ticks redraw only the time while footer refreshes by minute', () => {
  assert.match(panelState, /const bool clockMinuteChanged = previousClockSecondKey < 0 \|\|/);
  assert.match(panelState, /clockDayChanged \|\| clockMinuteChanged[\s\S]*PanelSection::Clock[\s\S]*PanelSection::ClockTime/s);
  assert.match(
    layout,
    /RECT timeRect\{content\.left, content\.top \+ SpanY\(content, 170\),\s*content\.right, content\.top \+ SpanY\(content, 650\)\}/s,
  );
  assert.doesNotMatch(layout, /Include the footer in the clock tick invalidation/);
});
