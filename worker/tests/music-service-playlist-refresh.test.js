import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { MUSIC_PLAYLIST_REFRESH_CRON } from '../src/scheduled-crons.js';
import { runMusicPlaylistQueue } from '../src/music-playlist-refresh-queue.js';
import { FakeR2 } from './helpers/fake-r2.js';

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


test('apple sweep first batch only discovers seeds and defers publishing', async () => {
  const r2 = new FakeR2();
  const sent = [];
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response('<a href="https://music.apple.com/jp/playlist/test/pl.abc123">x</a>', { status: 200 });
  };
  try {
    let acked = false;
    await runMusicPlaylistQueue({
      messages: [{
        body: { message_type: 'apple-playlists', run_id: 1, batch: 0, processed: 0, target: 0 },
        ack() { acked = true; },
      }],
    }, { PAGES_RESPONSE_R2: r2, MUSIC_PLAYLIST_QUEUE: { send: async (m) => sent.push(m) } });
    assert.equal(acked, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
  // Seed pages only: no playlist page scan, no public model publication.
  assert.ok(requests.length > 0);
  assert.ok(requests.every((url) => !url.includes('/playlist/')));
  assert.deepEqual(r2.puts, ['apple-music/playlists/state.json']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message_type, 'apple-playlists');
  assert.equal(sent[0].processed, 0);
  assert.equal(sent[0].target, 1);
});

test('apple sweep final batch enqueues canonicalization as its own invocation', async () => {
  const r2 = new FakeR2({
    'apple-music/playlists/state.json': {
      scan_date: '2999-01-01',
      seeds: [],
      playlists: [{
        url: 'https://music.apple.com/jp/playlist/test/pl.abc123',
        id: 'pl.abc123', name: 'test', priority: 1, last_scanned_at: null, tracks: [],
      }],
    },
  });
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html></html>', { status: 200 });
  try {
    await runMusicPlaylistQueue({
      messages: [{
        body: { message_type: 'apple-playlists', run_id: 1, batch: 5, processed: 0, target: 1 },
        ack() {},
      }],
    }, { PAGES_RESPONSE_R2: r2, MUSIC_PLAYLIST_QUEUE: { send: async (m) => sent.push(m) } });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message_type, 'apple-playlists-canonicalize');
  // Final batch publishes the public model before canonicalization.
  assert.ok(r2.puts.includes('apple-music/playlists/latest.json'));
});

test('canonicalize queue message is handled and acked', async () => {
  let acked = false;
  await runMusicPlaylistQueue({
    messages: [{
      body: { message_type: 'apple-playlists-canonicalize', run_id: 1 },
      ack() { acked = true; },
    }],
  }, { PAGES_RESPONSE_R2: new FakeR2() });
  assert.equal(acked, true);
});
