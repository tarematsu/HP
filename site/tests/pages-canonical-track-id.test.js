import { browserSource } from './helpers/dashboard-source.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { canonicalTrackKey } from '../../packages/sh-shared/canonical-track-rows.mjs';
import { mergeTrackRows } from '../../packages/sh-shared/track-history-merge.mjs';
import { attachCompactTrackLikes } from '../../packages/sh-shared/track-likes.mjs';
import { FIRST_WEEK_READ_MODEL_SQL } from '../../worker/src/pages-query-first-week-comparison.js';

const playedTracks = browserSource('stationhead/played-tracks.js');
const appleMusic = readFileSync(new URL('../public/apple-music.js', import.meta.url), 'utf8');
const amazonMusic = readFileSync(new URL('../public/amazon-music.js', import.meta.url), 'utf8');
const spotifyApi = readFileSync(new URL('../../worker/src/pages-query-api-spotify-playcounts.js', import.meta.url), 'utf8');
const migration = readFileSync(
  new URL('../../database/facts-migrations/066_pages_canonical_track_identity.sql', import.meta.url),
  'utf8',
);
const dashboardPublisher = readFileSync(
  new URL('../../worker/src/pages-dashboard-live-publisher.js', import.meta.url),
  'utf8',
);

const date = '2026-09-30';

test('canonical track key always prefers sh_tracks.id over provider aliases', () => {
  assert.equal(canonicalTrackKey({
    track_id: 123,
    isrc: 'JPXXX0000001',
    spotify_id: 'spotify-a',
    stationhead_track_id: 999,
  }), 'track:123');
  assert.equal(canonicalTrackKey({ isrc: 'jp-xxx-0000001' }), 'isrc:JPXXX0000001');
});

test('played-track merge collapses provider variants by sh_tracks.id', () => {
  const rows = mergeTrackRows([
    {
      play_date: date,
      track_id: 42,
      spotify_id: 'spotify-old',
      isrc: 'JPAAA0000001',
      title: 'Song',
      artist: '櫻坂46',
      play_count: 2,
      played_at: 100,
    },
    {
      play_date: date,
      track_id: 42,
      spotify_id: 'spotify-new',
      isrc: 'JPBBB0000002',
      title: 'Song',
      artist: '櫻坂46',
      play_count: 3,
      played_at: 200,
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].track_id, 42);
  assert.equal(rows[0].track_key, 'track:42');
  assert.equal(rows[0].play_count, 5);
});

test('likes attach by sh_tracks.id even when provider ids differ', () => {
  const rows = attachCompactTrackLikes([
    { play_date: date, track_id: 7, spotify_id: 'spotify-a', like_count: 10 },
  ], [
    { play_date: date, track_id: 7, spotify_id: 'spotify-b', like_count: 88, observed_at: 10 },
  ]);
  assert.equal(rows[0].like_count, 88);
});

test('current dashboard publication exposes sh_tracks.id without provider identity fields', () => {
  assert.match(dashboardPublisher, /const trackId = positiveInteger\(track\?\.track_id\)/);
  assert.match(dashboardPublisher, /track_id: trackId/);
  assert.match(dashboardPublisher, /spotify_url/);
});

test('Pages song-bearing surfaces keep canonical identity except provider-specific Amazon rank variants', async () => {
  const { trackIdentity }=await import('../public/stationhead/played-tracks.js'); assert.equal(trackIdentity({track_id:42,spotify_id:'provider'}),'track:42'); assert.equal(trackIdentity({spotify_id:'provider'}),'spotify:provider'); assert.match(browserSource('stationhead/normalize.js'),/track_id/);
});

test('MINUTE compatibility views retain canonical track_id for Pages materialization', () => {
  assert.match(migration, /i\.track_id/);
  assert.match(migration, /c\.track_id,c\.queue_track_id/);
  assert.match(migration, /SELECT station_id,track_key,track_id,queue_id/);
  assert.match(migration, /ADD COLUMN track_id INTEGER/);
});
