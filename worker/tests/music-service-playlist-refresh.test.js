import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { MUSIC_PLAYLIST_REFRESH_CRON } from '../src/scheduled-crons.js';

function dispatcher() {
  return readFileSync(new URL('../src/cron-dispatcher-entry.js', import.meta.url), 'utf8');
}

test('Spotify and Apple Music playlist sweeps are dispatched at 02:00 and 14:00 JST', () => {
  const source = dispatcher();
  assert.equal(MUSIC_PLAYLIST_REFRESH_CRON, '0 5,17 * * *');
  assert.match(source, /MUSIC_PLAYLIST_REFRESH_CRON/);
  assert.match(source, /minute === 0 && \[5, 17\]\.includes\(hour\)/);
  assert.match(source, /'music-playlist-refresh'/);
  assert.match(source, /'AMAZON_MUSIC_SCHEDULED'/);
  assert.match(source, /\['music-playlist-refresh', 'AMAZON_MUSIC_SCHEDULED', MUSIC_PLAYLIST_REFRESH_CRON, due\.playlists\]/);
});
