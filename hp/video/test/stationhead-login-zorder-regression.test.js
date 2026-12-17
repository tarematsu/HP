import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { section } from './helpers/section.js';

const source = readFileSync(
  new URL('../../native/src/app_stationhead_handles.cpp', import.meta.url), 'utf8');

test('interactive Stationhead is re-raised after every handle tick', () => {
  const tick = section(source, 'void StationheadHandleBase::Tick(int64_t nowMs)',
    'void StationheadHandleBase::ShowAfterAudioStop()');
  assert.ok(
    tick.indexOf('player_->EvaluateAudioLossRecovery(nowMs);') <
      tick.indexOf('RaiseActiveHost();'),
  );

  const raise = section(source, 'void StationheadHandleBase::RaiseActiveHost() const',
    'void StationheadHandleBase::ApplyBounds()');
  assert.match(raise, /!player_->SurfaceVisible\(\)/);
  assert.match(raise, /SetWindowPos\(host, HWND_TOP/);
  assert.match(raise, /if \(interactive\) BringMainWindowToFront\(host\);/);
});
