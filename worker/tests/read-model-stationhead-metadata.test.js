import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attachPlaybackReadModelTrackMetadata,
  loadPlaybackReadModelTrackMetadata,
} from '../src/read-model-stationhead-metadata.js';
import { readModelMetadataTask } from '../src/read-model-metadata-plan.js';

function metadataDb(calls) {
  return {
    prepare(sql) {
      const statement = {
        bindings: [],
        bind(...bindings) {
          this.bindings = bindings;
          return this;
        },
        async all() {
          calls.push({ sql, bindings: this.bindings });
          if (/FROM sh_tracks/.test(sql) && /WHERE isrc IN/.test(sql)) {
            return { results: [{ track_id: 42, isrc: 'JPX42' }] };
          }
          if (/FROM sh_tracks(?! AS t)/.test(sql)) {
            return { results: [{
              stationhead_track_id: 42,
              spotify_id: 'spotify-42',
              isrc: 'JPX42',
              title: null,
              artist: null,
              album_name: null,
              thumbnail_url: null,
              fetched_at: 10,
            }] };
          }
          if (/FROM sh_tracks AS t/.test(sql)) {
            const wanted = new Set(this.bindings);
            if (!wanted.has('spotify-42') && !wanted.has('JPX42') && !wanted.has(42)) return { results: [] };
            return { results: [{
              track_id: 42,
              spotify_id: 'spotify-42',
              isrc: 'JPX42',
              title: 'Resolved Song',
              artist: 'Resolved Artist',
              thumbnail_url: 'https://img.example/42.jpg',
              fetched_at: 20,
            }] };
          }
          return { results: [] };
        },
      };
      return statement;
    },
  };
}

test('Stationhead-only playback tracks use sh_tracks for identity and canonical view for presentation', async () => {
  const calls = [];
  const queue = {
    tracks: [{
      position: 0,
      stationhead_track_id: 42,
      title: '曲名不明',
      artist: 'アーティスト不明',
      duration_ms: 240000,
    }],
  };

  const rows = await loadPlaybackReadModelTrackMetadata({ MINUTE_DB: metadataDb(calls) }, queue.tracks);
  const hydrated = attachPlaybackReadModelTrackMetadata(queue, rows);

  assert.equal(hydrated.tracks[0].title, 'Resolved Song');
  assert.equal(hydrated.tracks[0].artist, 'Resolved Artist');
  assert.equal(hydrated.tracks[0].thumbnail_url, 'https://img.example/42.jpg');
  assert.equal(hydrated.tracks[0].spotify_id, 'spotify-42');
  assert.equal(hydrated.tracks[0].isrc, 'JPX42');
  const identityCall = calls.find((call) => /FROM sh_tracks/.test(call.sql));
  assert.ok(identityCall);
  assert.match(identityCall.sql, /NULL AS title,NULL AS artist/);
  assert.ok(calls.some((call) => /FROM sh_tracks AS t/.test(call.sql)));
  assert.equal(calls.some((call) => /FROM sh_track_metadata/.test(call.sql)), false);
});

test('Stationhead-only incomplete tracks are scheduled for hydration', () => {
  assert.equal(readModelMetadataTask({
    queue: {
      value: {
        tracks: [{
          stationhead_track_id: 42,
          title: '曲名不明',
          artist: 'アーティスト不明',
          thumbnail_url: null,
        }],
      },
    },
  }), 'read-model-hydration');
});
