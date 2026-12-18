import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../../native/src/app.cpp');
const overlay = read('../../native/src/power_saving_overlay.inc');
const http = read('../../native/src/cloud_client_http.cpp');
const media = read('../../native/src/renderer_panels/media_host.inc');
const layout = read('../../native/src/renderer_panels/layout_overrides.inc');

test('version display removed and Onward button added', () => {
  assert.doesNotMatch(layout, /hpVersionText/);
  assert.match(overlay, /kControlButtonCount = 5/);
  assert.match(overlay, /L"Onward"/);
  assert.match(overlay, /UiAction::OnwardToggle/);
});

test('Onward pause stops services, media and HTTP; press again resumes', () => {
  assert.match(app, /case UiAction::OnwardToggle:/);
  assert.match(app, /StopStationheadServices\(\)/);
  assert.match(app, /twivideoCollector_->Stop\(\)/);
  assert.match(app, /cloud_->Stop\(\)/);
  assert.match(app, /sensors_->Stop\(\)/);
  assert.match(app, /cloud_->Start\(\)/);
  assert.match(app, /if \(OnwardPaused\(\)\) \{[\s\S]*ScheduleNextTick\(60'000\)/);
  assert.match(http, /if \(OnwardPaused\(\)\) return HttpResponse\{\};/);
  assert.match(media, /Navigate\(L"about:blank"\)/);
  assert.match(media, /NavigateCurrentPhase\(\);\s*ArmPhaseTimer\(\);/);
});
