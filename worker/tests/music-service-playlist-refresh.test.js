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

const SPOTIFY_PLAYLIST_ID = '1234567890ABCDEFGHIJKL';
const SPOTIFY_STATE_KEY = 'spotify/playlists/state.json';

function spotifyEmbedHtml() {
  const data = {
    props: { pageProps: { state: { data: { entity: {
      title: 'Spotify Test Playlist',
      subtitle: 'Spotify Japan',
      trackList: [{
        title: 'Samidareyo',
        subtitle: 'Sakurazaka46',
        uri: 'spotify:track:0123456789ABCDEFGHIJKL',
        artistUri: 'spotify:artist:0Ti7MfCiVVQAK8zLSiqlto',
      }],
    } } } } },
  };
  return `<!doctype html><html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></head></html>`;
}

function spotifyState() {
  return {
    [SPOTIFY_STATE_KEY]: {
      version: 1,
      seeds: [],
      playlists: [{
        id: SPOTIFY_PLAYLIST_ID,
        url: `https://open.spotify.com/playlist/${SPOTIFY_PLAYLIST_ID}`,
        priority: 1,
        discovered_at: 1,
        last_scanned_at: null,
        tracks: [],
      }],
    },
  };
}

async function runSpotifyMessage(body) {
  const r2 = new FakeR2(spotifyState());
  const sent = [];
  let acked = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(spotifyEmbedHtml(), { status: 200 });
  try {
    await runMusicPlaylistQueue({
      messages: [{ body, ack() { acked = true; } }],
    }, { PAGES_RESPONSE_R2: r2, MUSIC_PLAYLIST_QUEUE: { send: async (m) => sent.push(m) } });
  } finally {
    globalThis.fetch = originalFetch;
  }
  return { r2, sent, acked };
}

test('spotify sweep intermediate batch defers model publication', async () => {
  const { r2, sent, acked } = await runSpotifyMessage({
    message_type: 'spotify-playlists', run_id: 1, batch: 1, processed: 5, target: 100,
  });
  assert.equal(acked, true);
  assert.deepEqual(r2.puts, [SPOTIFY_STATE_KEY]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message_type, 'spotify-playlists');
  assert.equal(sent[0].processed, 6);
  assert.equal(sent[0].target, 100);
});

test('spotify sweep final batch publishes the full model', async () => {
  const { r2, sent, acked } = await runSpotifyMessage({
    message_type: 'spotify-playlists', run_id: 1, batch: 10, processed: 99, target: 100,
  });
  assert.equal(acked, true);
  assert.equal(r2.puts.length, 3);
  assert.ok(r2.puts.includes('spotify/playlists/latest.json'));
  assert.equal(r2.puts.at(-1), SPOTIFY_STATE_KEY);
  assert.deepEqual(sent, []);
});

test('spotify sweep ending on a deferred batch enqueues a guaranteed publish', async () => {
  const { r2, sent, acked } = await runSpotifyMessage({
    message_type: 'spotify-playlists', run_id: 1, batch: 599, processed: 0, target: 10000,
  });
  assert.equal(acked, true);
  assert.deepEqual(r2.puts, [SPOTIFY_STATE_KEY]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message_type, 'spotify-playlists-publish');
});

test('spotify publish message publishes without chaining', async () => {
  const { r2, sent, acked } = await runSpotifyMessage({
    message_type: 'spotify-playlists-publish', run_id: 1, batch: 600, processed: 100, target: 100,
  });
  assert.equal(acked, true);
  assert.equal(r2.puts.length, 3);
  assert.ok(r2.puts.includes('spotify/playlists/latest.json'));
  assert.deepEqual(sent, []);
});
