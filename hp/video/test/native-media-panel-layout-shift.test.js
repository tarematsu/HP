import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = name => readFileSync(
  new URL(`../../native/src/${name}`, import.meta.url), 'utf8');

const stationhead = source('stationhead_monitor_probe.h');
const routing = source('power_saving_window_routing.inc');
const windows = source('renderer_panels/windows.inc');
const renderer = source('renderer_panels.cpp');

test('named Stationhead monitor promotes only its selected host over the YouTube media panel', () => {
  assert.match(stationhead, /gStationheadMonitorProfile\{0\}/);
  assert.match(stationhead, /StationheadMonitorForegroundForProfile/);
  assert.match(routing, /StationheadProfileNumberFromWindow\(HWND window\)/);
  assert.match(routing, /StationheadProfileNumberFromWindow\(child\) != context->selectedProfile/);
  assert.match(routing, /const RECT monitorBounds = ComputeNativeDashboardLayout\(parentClient\)\.media;/);
  assert.match(routing, /const RECT target = context->monitorBounds;/);
  assert.match(routing, /const bool nativeMediaForeground = monitorMode_ != MonitorMode::Off;/);
});

test('lower dashboard cards shift energy to old weather, weather to old radar, and radar to old energy slots', () => {
  assert.match(windows, /PanelSection::Energy:\s*rect = sections\.weather/);
  assert.match(windows, /PanelSection::Weather: rect = sections\.radar/);
  assert.match(windows, /PanelSection::Radar: rect = sections\.energy/);
  assert.match(windows, /DrawEnergySection\(scope\.dc, sections\.weather\)/);
  assert.match(windows, /DrawWeatherSection\(scope\.dc, sections\.radar\)/);
  assert.match(windows, /DrawRadarSection\(scope\.dc, sections\.energy\)/);
  assert.match(windows, /DrawCardSection\(scope\.dc, sections\.controls\)/);
  assert.match(windows, /DrawAirSection\(scope\.dc, sections\.card\)/);
  // CO2/air and credit-card panels swap slots and sizes, so their
  // invalidations cross between the side and main windows.
  assert.match(windows, /PanelSection::AirStats \|\|[\s\S]*?window = nativeMainWindow_/);
  assert.match(windows, /PanelSection::Card &&[\s\S]*?window = nativeSideWindow_/);
  assert.match(windows, /PanelSection::Card: rect = sections\.controls/);
  assert.match(windows, /RearrangedAirStatsRectFromCard\(sections\.card\)/);
  assert.match(windows, /RearrangedAirGraphRectFromCard\(sections\.card\)/);
});

test('weather shrinks slightly, radar takes just over half, and card panel fills the right end', () => {
  assert.match(renderer, /MainSections SplitWeatherRadarMatchedMainSections/);
  assert.match(renderer, /dashboard\.side\.right - dashboard\.side\.left/);
  assert.match(renderer, /const LONG rowHeight = std::max<LONG>\(1, \(sideHeight - sideGap \* 2\) \/ 3\)/);
  assert.match(renderer, /sideWidth \* 86 \/ 100/);
  assert.match(renderer, /const LONG bottom = std::min<LONG>\(client\.bottom, client\.top \+ rowHeight\)/);
  assert.match(renderer, /sections\.radar = RECT\{\s*client\.left, client\.top, client\.left \+ weatherWidth, bottom\}/);
  assert.match(renderer, /formerRadarWidth \* 52 \/ 100/);
  assert.match(renderer, /sections\.card = RECT\{\s*sections\.energy\.right \+ gapX, client\.top, client\.right, bottom\}/);
  assert.match(renderer, /#define SplitMainSections\(client\)[\s\\]*SplitWeatherRadarMatchedMainSections\(\(client\), bounds_\)/);
});