import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const appHeader = readFileSync(
  new URL('../../native/src/app.h', import.meta.url),
  'utf8',
);
const appSource = readFileSync(
  new URL('../../native/src/app.cpp', import.meta.url),
  'utf8',
);
const appMessages = readFileSync(
  new URL('../../native/src/app_messages.cpp', import.meta.url),
  'utf8',
);
const rendererLifecycle = readFileSync(
  new URL('../../native/src/renderer_lifecycle.cpp', import.meta.url),
  'utf8',
);
const airHistory = readFileSync(
  new URL('../../native/src/app_air_history.cpp', import.meta.url),
  'utf8',
);

function functionBody(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `${signature} is missing`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail(`${signature} has no closing brace`);
}

test('active native panel state lives on the app', () => {
  assert.match(appHeader, /std::vector<AirHistorySample> airHistory_/);
  assert.match(appHeader, /std::wstring toastText_/);
});

test('sensor notifications update renderer directly without aggregate publication', () => {
  const sensorCase = appMessages.match(
    /case WM_HP_SENSOR_UPDATED:[\s\S]*?return 0;\s*\}/,
  )?.[0] ?? '';
  assert.match(sensorCase, /renderer_->UpdateSensors\(snapshot\)/);
  assert.match(sensorCase, /UpdateAirHistory\(snapshot\)/);

  const switchBotCase = appMessages.match(
    /case WM_HP_SWITCHBOT_UPDATED:[\s\S]*?return 0;/,
  )?.[0] ?? '';
  assert.match(switchBotCase, /renderer_->LoadSwitchBot\(dataDir_ \/ L"switchbot\.json"\)/);
  assert.doesNotMatch(switchBotCase, /UpdateSensors|sensors_->Snapshot/);
});

test('air history owns its vector and pushes only history changes to renderer', () => {
  assert.match(airHistory, /airHistory_\.insert\(position, sample\)/);
  assert.match(airHistory, /renderer_->UpdateAirHistory\(airHistory_\)/);
});

test('normal app paint renders through the renderer', () => {
  const draw = functionBody(appSource, 'void App::Draw()');
  assert.match(draw, /renderer_->Render\(dc, paint\.rcPaint\)/);
});

test('Stationhead players start directly from the app', () => {
  assert.match(appSource, /std::make_unique<StationheadPlayer>\(\s*window_, config_\.stationhead,/);
  assert.match(appSource, /stationheadPeers_\[i\]->Start\(\)/);
  assert.match(appSource, /stationhead_->Start\(\)/);
  assert.match(appSource, /Stationhead peer #[\s\S]*launch issued at \+/);
  assert.match(appSource, /Stationhead #6 launch issued at \+180 seconds/);
});

test('unchanged visibility requests do not reprocess dashboard native window state', () => {
  const setVisible = functionBody(rendererLifecycle, 'void Renderer::SetVisible(bool visible)');
  assert.match(setVisible, /if \(requestedDashboardVisible_ == visible\) return;/);
  assert.ok(setVisible.indexOf('if (requestedDashboardVisible_ == visible) return;') <
    setVisible.indexOf('ApplyDashboardVisibility();'));
  const powerSaving = functionBody(rendererLifecycle, 'void Renderer::SetPowerSavingMode(bool enabled)');
  assert.match(powerSaving, /if \(powerSavingMode_ == enabled\) return;/);
  assert.match(powerSaving, /ApplyDashboardVisibility\(\);/);
  // A hidden-to-visible transition still starts the radar composer/timer.
  const apply = functionBody(rendererLifecycle, 'void Renderer::ApplyDashboardVisibility()');
  assert.match(apply, /if \(visibilityChanged\) ApplyNativeStaticBounds\(\);/);
  assert.match(apply, /StartRadarCompose\(\)/);
  assert.match(apply, /StopRadarCompose\(\)/);
});
