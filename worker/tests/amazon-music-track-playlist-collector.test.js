import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY,
  AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY,
  collectAmazonMusicTrackPlaylists,
  extractAmazonTrackRelatedPlaylists,
  selectAmazonTrackPlaylistBatch,
} from '../src/amazon-music-track-playlist-collector.js';
import { FakeR2 } from './helpers/fake-r2.js';

function sourceModel() {
  return {
    observed_at: 1_000,
    tracks: [
      { amazon_music_id: 'A1', track_id: 101, group_name: '櫻坂46', title: '曲A', album: 'Album A', amazon_rank: 20 },
      { amazon_music_id: 'A2', track_id: 102, group_name: '乃木坂46', title: '曲B', album: 'Album B', amazon_rank: 10 },
      { amazon_music_id: 'A3', track_id: 103, group_name: '日向坂46', title: '曲C', album: 'Album C', amazon_rank: 30 },
    ],
  };
}

test('extracts Amazon related playlists with public and catalog identifiers', () => {
  const payload = {
    methods: [{
      template: {
        widgets: [{
          items: [{
            primaryText: { text: 'ベスト・オブ・J-POP' },
            secondaryText: { text: 'Amazon Music' },
            image: { url: 'https://example.test/cover.jpg' },
            primaryTextLink: {
              deeplink: '/playlists/BEST123',
              onItemSelected: [{
                url: 'https://fe.mesk.skill.music.a2z.com/api/showCatalogPlaylist?id=uri%3A%2F%2Fplaylist%2Finternal-123&userHash=x',
              }],
            },
          }],
        }],
      },
    }],
  };

  assert.deepEqual(extractAmazonTrackRelatedPlaylists(payload), [{
    playlist_id: 'BEST123',
    catalog_id: 'uri://playlist/internal-123',
    name: 'ベスト・オブ・J-POP',
    curator: 'Amazon Music',
    image: 'https://example.test/cover.jpg',
    url: 'https://music.amazon.co.jp/playlists/BEST123',
  }]);
});

test('batch prioritizes never-attempted tracks and then oldest attempts', () => {
  const tracks = sourceModel().tracks;
  const state = {
    tracks: {
      A1: { last_attempt_at: 500 },
      A2: { last_attempt_at: 100 },
    },
  };

  assert.deepEqual(
    selectAmazonTrackPlaylistBatch(tracks, state, 3).map((track) => track.amazon_music_id),
    ['A3', 'A2', 'A1'],
  );
});

test('collector stores per-track playlists and preserves first-seen history', async () => {
  const r2 = new FakeR2({ 'amazon-music/read-model/latest.json': sourceModel() });
  const env = { PAGES_RESPONSE_R2: r2 };
  const firstLookup = async (id) => id === 'A2'
    ? [{ playlist_id: 'P2', catalog_id: 'C2', name: 'Playlist 2', curator: 'Amazon Music', image: null, url: 'https://music.amazon.co.jp/playlists/P2' }]
    : [{ playlist_id: 'P1', catalog_id: 'C1', name: 'Playlist 1', curator: 'Amazon Music', image: null, url: 'https://music.amazon.co.jp/playlists/P1' }];

  const first = await collectAmazonMusicTrackPlaylists(env, 2_000, fetch, firstLookup);
  assert.deepEqual(first, {
    handled: true,
    batch_tracks: 2,
    succeeded: 2,
    failed: 0,
    total_tracks: 3,
    checked_tracks: 2,
    pending_tracks: 1,
  });

  const stateAfterFirst = r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY);
  assert.equal(stateAfterFirst.tracks.A1.playlists[0].first_seen_at, 2_000);
  assert.equal(stateAfterFirst.tracks.A1.playlists[0].last_seen_at, 2_000);
  assert.equal(stateAfterFirst.tracks.A2.playlists[0].playlist_id, 'P2');

  const secondLookup = async (id) => {
    if (id === 'A3') throw new Error('temporary Amazon error');
    return id === 'A1'
      ? [{ playlist_id: 'P1', catalog_id: 'C1', name: 'Playlist 1 renamed', curator: 'Amazon Music', image: null, url: 'https://music.amazon.co.jp/playlists/P1' }]
      : [];
  };
  // Second batch covers the never-attempted A3 and the oldest attempt (A2).
  const second = await collectAmazonMusicTrackPlaylists(env, 3_000, fetch, secondLookup);
  assert.equal(second.succeeded, 1);
  assert.equal(second.failed, 1);

  const stateAfterSecond = r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY);
  assert.equal(stateAfterSecond.tracks.A1.playlists[0].first_seen_at, 2_000);
  assert.equal(stateAfterSecond.tracks.A1.playlists[0].last_seen_at, 2_000);
  assert.equal(stateAfterSecond.tracks.A2.playlists.length, 0);
  assert.equal(stateAfterSecond.tracks.A3.status, 'error');

  // Third batch revisits A1 (oldest attempt) and preserves first-seen history
  // across the rename; A3 keeps its error state.
  const third = await collectAmazonMusicTrackPlaylists(env, 4_000, fetch, secondLookup);
  assert.equal(third.succeeded, 2);
  assert.equal(third.failed, 0);
  const stateAfterThird = r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY);
  assert.equal(stateAfterThird.tracks.A1.playlists[0].first_seen_at, 2_000);
  assert.equal(stateAfterThird.tracks.A1.playlists[0].last_seen_at, 4_000);
  assert.equal(stateAfterThird.tracks.A1.playlists[0].name, 'Playlist 1 renamed');

  const latest = r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY);
  assert.equal(latest.coverage.total_tracks, 3);
  assert.equal(latest.coverage.checked_tracks, 2);
  assert.equal(latest.coverage.error_tracks, 1);
  assert.equal(latest.tracks.find((track) => track.amazon_music_id === 'A1').playlist_count, 1);
});

test('collector parses only the tracks slice, never the source history', async () => {
  // The production source model is ~5.9MB, ~90% history. The history here
  // is deliberately invalid JSON: collection succeeding proves the full
  // document is not parsed per batch (the exceededCpu root cause).
  const tracks = JSON.stringify([
    { amazon_music_id: 'A1', track_id: 101, group_name: '櫻坂46', title: '曲"],"history":[\\"', album: 'Album A', amazon_rank: 1 },
  ]);
  const raw = `{"observed_at":1000,"tracks":${tracks},"history":[{broken`;
  const r2 = new FakeR2(new Map([['amazon-music/read-model/latest.json', raw]]));
  const result = await collectAmazonMusicTrackPlaylists(
    { PAGES_RESPONSE_R2: r2 }, 2_000, fetch, async () => [],
  );
  assert.equal(result.total_tracks, 1);
  assert.equal(r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY).source_model_observed_at, 1_000);
  assert.equal(r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY).source_model_updated_at, 1_000);
});

class EtagR2 extends FakeR2 {
  constructor(seed) {
    super(seed);
    this.etags = new Map([...this.values.keys()].map((key) => [key, `seed-${key}`]));
    this.counter = 0;
  }

  async head(key) {
    return this.values.has(key) ? { etag: this.etags.get(key) } : null;
  }

  async get(key) {
    const stored = await super.get(key);
    if (stored) stored.etag = this.etags.get(key);
    return stored;
  }

  async put(key, value, options) {
    await super.put(key, value, options);
    this.counter += 1;
    const etag = `put-${this.counter}`;
    this.etags.set(key, etag);
    return { etag };
  }
}

test('warm isolate reuses etag-cached source and state without re-reading', async () => {
  const r2 = new EtagR2({ 'amazon-music/read-model/latest.json': sourceModel() });
  const env = { PAGES_RESPONSE_R2: r2 };
  const options = { deferPublish: true };
  await collectAmazonMusicTrackPlaylists(env, 2_000, fetch, async () => [], options);
  await collectAmazonMusicTrackPlaylists(env, 3_000, fetch, async () => [], options);
  const getsOf = (key) => r2.gets.filter((entry) => entry === key).length;
  assert.equal(getsOf('amazon-music/read-model/latest.json'), 1);
  assert.equal(getsOf(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY), 1);

  // An external rewrite (new etag) must invalidate the cached source.
  const changed = sourceModel();
  changed.tracks = changed.tracks.slice(0, 1);
  r2.values.set('amazon-music/read-model/latest.json', JSON.stringify(changed));
  r2.etags.set('amazon-music/read-model/latest.json', 'external-change');
  const result = await collectAmazonMusicTrackPlaylists(env, 4_000, fetch, async () => [], options);
  assert.equal(getsOf('amazon-music/read-model/latest.json'), 2);
  assert.equal(result.total_tracks, 1);
});

test('deferred publish advances state without writing the public model', async () => {
  const r2 = new FakeR2({ 'amazon-music/read-model/latest.json': sourceModel() });
  const env = { PAGES_RESPONSE_R2: r2 };
  const result = await collectAmazonMusicTrackPlaylists(
    env, 2_000, fetch, async () => [], { deferPublish: true },
  );
  assert.equal(result.batch_tracks, 2);
  assert.equal(result.total_tracks, 3);
  assert.equal(result.checked_tracks, 2);
  assert.ok(r2.values.has(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY));
  assert.ok(!r2.values.has(AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY));
});

test('see-more pagination stops at the first page with no new playlists', async () => {
  const seeMore = (page) => `https://fe.mesk.skill.music.a2z.com/api/cosmicTrack/showTrackDetailSeeMore?id=A1&pageType=related-playlists&page=${page}`;
  const item = {
    primaryText: { text: 'Playlist 1' },
    primaryTextLink: { deeplink: '/playlists/P1' },
  };
  let seeMoreCalls = 0;
  const fetchImpl = async (url) => {
    const href = String(url);
    let document;
    if (href.includes('/config.json')) document = { accessToken: 'token', csrf: {} };
    else if (href.includes('/showHome')) document = {};
    else if (href.includes('displayCatalogTrack')) {
      document = { items: [item, { action: seeMore(1) }] };
    } else if (href.includes('showTrackDetailSeeMore')) {
      seeMoreCalls += 1;
      // Duplicate-only page that still advertises a further page.
      document = { items: [item, { action: seeMore(2) }] };
    } else throw new Error(`unexpected fetch ${href}`);
    return { ok: true, status: 200, json: async () => document };
  };
  const model = sourceModel();
  model.tracks = model.tracks.slice(0, 1);
  const r2 = new FakeR2({ 'amazon-music/read-model/latest.json': model });
  const result = await collectAmazonMusicTrackPlaylists(
    { PAGES_RESPONSE_R2: r2 }, 2_000, fetchImpl, undefined, { deferPublish: true },
  );
  assert.equal(result.succeeded, 1);
  assert.equal(seeMoreCalls, 1);
  const state = r2.json(AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY);
  assert.deepEqual(state.tracks.A1.playlists.map((entry) => entry.playlist_id), ['P1']);
});
