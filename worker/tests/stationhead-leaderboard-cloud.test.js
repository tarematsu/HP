import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchStationheadLeaderboardArtifact, leaderboardRankingFromAccounts } from '../src/stationhead-leaderboard-cloud.js';
import { extractLeaderboardFromArtifact } from '../src/stationhead-leaderboard-worker.js';

const accounts = Array.from({ length: 100 }, (_, index) => ({
  handle: `station${index + 1}`,
  leaderboard_movement: index === 0 ? 'fire' : String(index),
}));

test('ranking keeps API order as rank and drops duplicates/invalid handles', () => {
  const ranking = leaderboardRankingFromAccounts([
    { handle: '@Alpha', streams: 1200 },
    { handle: 'alpha' },
    { handle: 'bad handle!' },
    { station: { handle: 'beta' }, listens: '300' },
  ]);
  assert.deepEqual(ranking, [
    { rank: 1, username: 'Alpha', streams: 1200, days: null },
    { rank: 2, username: 'beta', streams: 300, days: null },
  ]);
});

test('cloud artifact is importable by the existing leaderboard pipeline', async () => {
  const now = Date.UTC(2026, 11, 21, 12, 17); // Monday
  let request = null;
  const artifact = await fetchStationheadLeaderboardArtifact({ OTHER_DB: {} }, now, {
    readAuthState: async () => ({ authToken: 'token', deviceUid: 'device' }),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => ({ accounts }) };
    },
  });
  assert.match(request.url, /\/weeklyLeaderboard$/);
  assert.equal(request.options.headers.authorization, 'Bearer token');
  assert.equal(request.options.headers['sth-device-uid'], 'device');
  const extracted = extractLeaderboardFromArtifact(artifact);
  assert.equal(extracted.status, 'ready');
  assert.equal(extracted.rows.length, 100);
  assert.equal(extracted.rows[0].channel_name, 'station1');
  assert.equal(extracted.ranking_date, '2026-12-21');
});

test('incomplete or failed cloud fetch throws so the device fallback runs', async () => {
  await assert.rejects(
    fetchStationheadLeaderboardArtifact({ OTHER_DB: {} }, Date.now(), {
      readAuthState: async () => ({ authToken: 'token', deviceUid: 'device' }),
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ accounts: accounts.slice(0, 3) }) }),
    }),
    /incomplete: 3 accounts/,
  );
  await assert.rejects(
    fetchStationheadLeaderboardArtifact({ OTHER_DB: {} }, Date.now(), {
      readAuthState: async () => ({ authToken: '', deviceUid: '' }),
      fetchImpl: async () => { throw new Error('must not fetch'); },
    }),
    /auth state unavailable/,
  );
});
