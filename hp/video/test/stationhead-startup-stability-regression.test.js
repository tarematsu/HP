import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const app = readFileSync(new URL('../../native/src/app.cpp', import.meta.url), 'utf8');

function ordered(text, markers) {
  let previous = -1;
  for (const marker of markers) {
    const at = text.indexOf(marker);
    assert.ok(at > previous, `missing/out-of-order marker: ${marker}`);
    previous = at;
  }
}

test('dashboard and YouTube initialize before the top-level window is exposed', () => {
  const start = section(app, 'void App::StartServices()', 'void App::StartDeferredServices(');
  ordered(start, [
    'renderer_->Initialize();',
    'rendererStarted_ = true;',
    'LayoutWorkspace();',
    'renderer_->TickNativePanels(startupAt_);',
    'ShowWindow(window_, startupShowCommand_);',
  ]);
  assert.doesNotMatch(start, /stationhead_->Start\(\)|stationheadPeers_\[i\]->Start\(\)/);
});

test('Stationhead fleet workspace keeps the dashboard visible', () => {
  const layout = section(app, 'void App::LayoutWorkspace()',
    'void App::ApplyStationheadWindowPlacement(');
  assert.match(layout, /selectedTab_ = WorkspaceTab::Main;/);
  assert.match(layout, /renderer_->SetVisible\(rendererStarted_\);/);
});
