import assert from 'node:assert/strict';
import test from 'node:test';

import { createCachedJsonState, createPlaylistCollectorState, fetchPlaylistHtml } from '../src/playlist-collector-state.js';

const canonicalPlaylistUrl = (value) => {
  const match = String(value || '').match(/playlist\/([\w-]+)/);
  return match ? `https://example.com/playlist/${match[1]}` : null;
};
const playlistIdFromUrl = (value) => String(value || '').match(/playlist\/([\w-]+)/)?.[1] || null;

test('state entries normalize, dedupe by canonical URL, and drop invalid rows', () => {
  const { stateEntries } = createPlaylistCollectorState({
    canonicalPlaylistUrl, playlistIdFromUrl, maxKnownPlaylists: 10,
  });
  const entries = stateEntries({
    playlists: [
      { url: 'https://example.com/playlist/a?x=1', name: ' A ', priority: '3', tracks: [1] },
      { url: 'https://example.com/playlist/a', name: 'A2' },
      { url: 'https://example.com/other', name: 'bad' },
      null,
    ],
  });
  assert.equal(entries.size, 1);
  assert.deepEqual(entries.get('https://example.com/playlist/a'), {
    url: 'https://example.com/playlist/a',
    id: 'a',
    name: 'A2',
    curator: null,
    artwork: null,
    priority: 999999,
    discovered_at: null,
    last_scanned_at: null,
    last_match_at: null,
    last_error: null,
    tracks: [],
  });
  assert.equal(stateEntries(null).size, 0);
});

test('discovery upsert keeps the best priority and respects the known cap', () => {
  const { upsertDiscovery } = createPlaylistCollectorState({
    canonicalPlaylistUrl, playlistIdFromUrl, maxKnownPlaylists: 1,
  });
  const map = new Map();
  upsertDiscovery(map, 'https://example.com/playlist/a', 100, 50);
  upsertDiscovery(map, 'https://example.com/playlist/a?y=2', 200, 10);
  upsertDiscovery(map, 'https://example.com/playlist/b', 200, 1);
  upsertDiscovery(map, 'not a playlist', 200, 1);
  assert.equal(map.size, 1);
  assert.equal(map.get('https://example.com/playlist/a').priority, 10);
  assert.equal(map.get('https://example.com/playlist/a').discovered_at, 100);
});

test('batch selection prefers never-scanned, then oldest, matched, priority', () => {
  const { selectBatch } = createPlaylistCollectorState({
    canonicalPlaylistUrl, playlistIdFromUrl, maxKnownPlaylists: 10,
  });
  const entries = new Map([
    ['a', { url: 'a', last_scanned_at: 300, tracks: [1], priority: 1 }],
    ['b', { url: 'b', last_scanned_at: null, tracks: [], priority: 9 }],
    ['c', { url: 'c', last_scanned_at: 100, tracks: [], priority: 1 }],
    ['d', { url: 'd', last_scanned_at: 100, tracks: [1], priority: 9 }],
  ]);
  assert.deepEqual(selectBatch(entries, 3).map((entry) => entry.url), ['b', 'd', 'c']);
  assert.deepEqual(selectBatch([...entries.values()], 0), []);
  assert.deepEqual(selectBatch(null, 5), []);
});

test('playlist HTML fetch sends browser headers and labels HTTP errors', async () => {
  const html = await fetchPlaylistHtml(async (url, options) => {
    assert.equal(options.headers['user-agent'], 'UA');
    assert.equal(options.redirect, 'follow');
    return { ok: true, status: 200, text: async () => '<html/>' };
  }, 'https://example.com/playlist/a', { label: 'Spotify', userAgent: 'UA' });
  assert.equal(html, '<html/>');
  await assert.rejects(fetchPlaylistHtml(
    async () => ({ ok: false, status: 403, text: async () => '' }),
    'https://example.com/playlist/a',
    { label: 'Apple Music', userAgent: 'UA' },
  ), /Apple Music page HTTP 403: https:\/\/example\.com\/playlist\/a/);
});

test('cached JSON state serves warm reads via head etag and re-caches on write', async () => {
  const values = new Map();
  let version = 0;
  const calls = { get: 0 };
  const r2 = {
    async head(key) {
      const entry = values.get(key);
      return entry ? { etag: entry.etag } : null;
    },
    async get(key) {
      calls.get += 1;
      const entry = values.get(key);
      return entry ? { etag: entry.etag, json: async () => JSON.parse(entry.body) } : null;
    },
    async put(key, body) {
      version += 1;
      const etag = `etag-${version}`;
      values.set(key, { body: String(body), etag });
      return { etag };
    },
  };
  const cache = createCachedJsonState();
  await cache.write(r2, 'state.json', { playlists: [1] });
  assert.deepEqual(await cache.read(r2, 'state.json'), { playlists: [1] });
  assert.equal(calls.get, 0);
  // An external writer changes the object: etag mismatch forces a full read.
  await r2.put('state.json', JSON.stringify({ playlists: [2] }));
  assert.deepEqual(await cache.read(r2, 'state.json'), { playlists: [2] });
  assert.equal(calls.get, 1);
  cache.invalidate();
  assert.deepEqual(await cache.read(r2, 'state.json'), { playlists: [2] });
  assert.equal(calls.get, 2);
});

test('serializeEntries omits derivable and default fields and round-trips', () => {
  const { stateEntries, serializeEntries } = createPlaylistCollectorState({
    canonicalPlaylistUrl, playlistIdFromUrl, maxKnownPlaylists: 10,
  });
  const entries = stateEntries({
    playlists: [
      { url: 'https://example.com/playlist/a', priority: 3, discovered_at: 5, tracks: [{ title: 't' }] },
      { url: 'https://example.com/playlist/b' },
    ],
  });
  const serialized = serializeEntries(entries);
  assert.deepEqual(serialized[0], {
    url: 'https://example.com/playlist/a', priority: 3, discovered_at: 5, tracks: [{ title: 't' }],
  });
  assert.deepEqual(serialized[1], { url: 'https://example.com/playlist/b' });
  const restored = stateEntries({ playlists: serialized });
  assert.equal(restored.get('https://example.com/playlist/a').id, 'a');
  assert.equal(restored.get('https://example.com/playlist/b').priority, 999999);
  assert.deepEqual(restored.get('https://example.com/playlist/b').tracks, []);
});
