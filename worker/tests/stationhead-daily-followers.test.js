import assert from 'node:assert/strict';
import test from 'node:test';

import {
  followerProfileFromPayload,
  jstDateKey,
} from '../src/stationhead-daily-followers.js';

const MIDNIGHT_JST = Date.parse('2026-09-30T15:00:00.000Z');

function followerPayload(handle, followers, id) {
  return { data: { account: { id, handle, followers } } };
}

test('JST date key rolls over at JST midnight', () => {
  assert.equal(jstDateKey(MIDNIGHT_JST), '2026-10-01');
  assert.equal(jstDateKey(MIDNIGHT_JST - 1), '2026-09-30');
});

test('profile extraction requires a non-negative follower count', () => {
  for (const missing of [null, '', false]) {
    assert.throws(() => followerProfileFromPayload(followerPayload('sakuramankai', missing, 99), 'sakuramankai'), /followers missing/);
  }
  assert.deepEqual(
    followerProfileFromPayload(followerPayload('sakuramankai', 1234, 99), 'sakuramankai'),
    { handle: 'sakuramankai', account_id: 99, followers: 1234 },
  );
  assert.throws(
    () => followerProfileFromPayload({ account: { handle: 'sakuramankai' } }, 'sakuramankai'),
    /followers missing/,
  );
});
