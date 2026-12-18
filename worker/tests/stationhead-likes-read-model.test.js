import assert from 'node:assert/strict';
import test from 'node:test';

import {
  publishStationheadLikesReadModel,
  stationheadLikeRanking,
  stationheadLikesModelKey,
} from '../src/stationhead-likes-read-model.js';
import { FakeR2 } from './helpers/fake-r2.js';

test('Stationhead likes ranking is canonical and sorted by latest count', () => {
  const ranking = stationheadLikeRanking({
    '2': { track_id: 2, title: 'B', artist: '日向坂46', like_count: 12, observed_at: 200 },
    '1': { track_id: 1, title: 'A', artist: '日向坂46', like_count: 20, observed_at: 100 },
  });
  assert.deepEqual(ranking.map((row) => [row.track_id, row.like_count]), [[1, 20], [2, 12]]);
});

test('likes model keys use canonical Stationhead sources and reject unknown names', () => {
  assert.equal(stationheadLikesModelKey('ohisama'), 'track-likes:ohisama');
  assert.equal(stationheadLikesModelKey('Hinata'), 'track-likes:ohisama');
  assert.equal(stationheadLikesModelKey('NOGIZAKA46SMEJ'), 'track-likes:nogizaka');
  assert.equal(stationheadLikesModelKey('unknown'), null);
});

test('likes ranking excludes rows with missing IDs or counts instead of coercing them to zero', () => {
  const result = stationheadLikeRanking([
    { track_id: null, like_count: 5, title: 'No ID' },
    { track_id: '', like_count: 5, title: 'Blank ID' },
    { track_id: 7, like_count: null, title: 'No count' },
    { track_id: 8, like_count: ' ', title: 'Blank count' },
    { track_id: 9, like_count: 0, title: 'Valid zero' },
  ]);
  assert.deepEqual(result.map((row) => [row.track_id, row.like_count]), [[9, 0]]);
});

test('source-scoped likes read model writes canonical R2 only at its cadence', async () => {
  const r2 = new FakeR2();
  const key = stationheadLikesModelKey('ohisama');
  const likes = {
    '1': { track_id: 1, title: 'A', artist: '日向坂46', like_count: 20, observed_at: 100 },
  };
  const first = await publishStationheadLikesReadModel(r2, 'ohisama', likes, 1_000, { cadenceMs: 6 * 60 * 60_000 });
  assert.equal(first.published, true);
  assert.deepEqual(r2.puts, [expectKey(key)]);

  const second = await publishStationheadLikesReadModel(r2, 'ohisama', likes, 2_000, { cadenceMs: 6 * 60 * 60_000 });
  assert.equal(second.published, false);
  assert.equal(second.reason, 'cadence');
  assert.equal(r2.puts.length, 1);

  const changed = {
    '1': { track_id: 1, title: 'A', artist: '日向坂46', like_count: 21, observed_at: 3_000 },
  };
  const third = await publishStationheadLikesReadModel(r2, 'ohisama', changed, 3_000, { cadenceMs: 6 * 60 * 60_000 });
  assert.equal(third.published, true);
  assert.equal(third.reason, 'updated');
  assert.equal(r2.puts.length, 2);
  assert.equal(third.payload.ranking[0].like_count, 21);
});

test('source-scoped likes read model replaces an empty ranking immediately', async () => {
  const r2 = new FakeR2();
  const empty = await publishStationheadLikesReadModel(r2, 'ohisama', {}, 1_000, { cadenceMs: 6 * 60 * 60_000 });
  assert.equal(empty.published, true);
  assert.equal(empty.payload.ranking.length, 0);

  const populated = await publishStationheadLikesReadModel(r2, 'ohisama', {
    '7': { track_id: 7, title: 'New', artist: '日向坂46', like_count: 4, observed_at: 2_000 },
  }, 2_000, { cadenceMs: 6 * 60 * 60_000 });
  assert.equal(populated.published, true);
  assert.equal(populated.reason, 'updated');
  assert.equal(populated.payload.ranking.length, 1);
  assert.equal(r2.puts.length, 2);
});

function expectKey(modelKey) {
  return `pages-response/v1/${encodeURIComponent(modelKey)}.json`;
}

test('stale likes observations never replace a newer ranking, even when the content differs', async () => {
  const r2 = new FakeR2();
  await publishStationheadLikesReadModel(r2, 'ohisama', {
    '1': { track_id: 1, title: 'Current', like_count: 24, observed_at: 3_000 },
  }, 3_000);
  const older = await publishStationheadLikesReadModel(r2, 'ohisama', {
    '1': { track_id: 1, title: 'Old', like_count: 10, observed_at: 2_000 },
  }, 2_000);

  assert.equal(older.published, false);
  assert.equal(older.reason, 'stale-observation');
  assert.equal(r2.puts.length, 1);
  assert.equal(JSON.parse(r2.values.get(expectKey(stationheadLikesModelKey('ohisama'))))
    .ranking[0].like_count, 24);
});

test('transient likes R2 read failure does not allow an unverified overwrite', async () => {
  const r2 = new FakeR2();
  r2.get = async () => { throw new Error('temporary R2 read outage'); };
  await assert.rejects(
    publishStationheadLikesReadModel(r2, 'ohisama', {
      '1': { track_id: 1, like_count: 10, observed_at: 2_000 },
    }, 2_000),
    /temporary R2 read outage/,
  );
  assert.equal(r2.puts.length, 0);
});

test('partial likes updates retain older tracks and select each latest observation once', async () => {
  const r2 = new FakeR2();
  await publishStationheadLikesReadModel(r2, 'ohisama', [
    { track_id: 1, title: 'A', like_count: 100, observed_at: 1000 },
    { track_id: 2, title: 'B', like_count: 50, observed_at: 1000 },
  ], 1000);
  const updated = await publishStationheadLikesReadModel(r2, 'ohisama', [
    { track_id: 1, title: 'A', like_count: 101, observed_at: 2000 },
    { track_id: 2, title: 'Old B', like_count: 10, observed_at: 500 },
  ], 2000);
  assert.deepEqual(updated.payload.ranking.map((row) => [row.track_id, row.like_count]), [[1, 101], [2, 50]]);
});

test('unchanged likes settle the cadence gate from head metadata without loading the ranking', async () => {
  const r2 = new FakeR2();
  const likes = {
    '1': { track_id: 1, title: 'A', artist: '日向坂46', like_count: 20, observed_at: 100 },
  };
  const first = await publishStationheadLikesReadModel(r2, 'ohisama', likes, 1_000, { changed: true });
  assert.equal(first.published, true);
  let heads = 0;
  r2.head = async (key) => {
    heads += 1;
    return r2.values.has(key)
      ? { customMetadata: r2.options.get(key)?.customMetadata || {} }
      : null;
  };
  const getsBefore = r2.gets.length;

  const gated = await publishStationheadLikesReadModel(r2, 'ohisama', likes, 2_000, { changed: false });
  assert.equal(gated.published, false);
  assert.equal(gated.reason, 'cadence');
  assert.equal(heads, 1);
  assert.equal(r2.gets.length, getsBefore);
  assert.equal(r2.puts.length, 1);

  const stale = await publishStationheadLikesReadModel(r2, 'ohisama', likes, 500, { changed: false });
  assert.equal(stale.published, false);
  assert.equal(stale.reason, 'stale-observation');
  assert.equal(r2.gets.length, getsBefore);

  // After the 6h cadence the unchanged ranking republishes in full.
  const elapsed = await publishStationheadLikesReadModel(
    r2, 'ohisama', likes, 1_000 + 6 * 60 * 60_000, { changed: false },
  );
  assert.equal(elapsed.published, true);
  assert.equal(r2.puts.length, 2);

  // A missing model object falls through to the full publish path.
  await r2.delete(expectKey(stationheadLikesModelKey('ohisama')));
  const recreated = await publishStationheadLikesReadModel(
    r2, 'ohisama', likes, 2_000 + 6 * 60 * 60_000, { changed: false },
  );
  assert.equal(recreated.published, true);
  assert.equal(recreated.payload.ranking[0].like_count, 20);
});
