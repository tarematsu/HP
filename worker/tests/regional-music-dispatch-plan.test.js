import assert from 'node:assert/strict';
import test from 'node:test';
import { REGIONAL_MUSIC_DAILY_SERVICES, regionalMusicR2DueServices } from '../src/regional-music-dispatch-plan.js';

test('regional daily services cover KKBOX, QQ Music and Kugou Music', () => {
  assert.deepEqual(REGIONAL_MUSIC_DAILY_SERVICES, ['kkbox', 'qq_music', 'kugou_music']);
});

test('R2 due services follow the QQ/Kugou/KKBOX JST schedule', () => {
  // 2026-10-01 is a Thursday; 09:00Z = 18:00 JST.
  assert.deepEqual(regionalMusicR2DueServices(Date.UTC(2026, 9, 1, 9)), ['qq_music']);
  // Weekday 02:00Z = 11:00 JST.
  assert.deepEqual(regionalMusicR2DueServices(Date.UTC(2026, 9, 1, 2)), ['kugou_music']);
  // Saturday 00:00 JST = Friday 15:00Z.
  assert.deepEqual(regionalMusicR2DueServices(Date.UTC(2026, 9, 2, 15)), ['kkbox']);
  assert.deepEqual(regionalMusicR2DueServices(Date.UTC(2026, 9, 1, 0)), []);
});
