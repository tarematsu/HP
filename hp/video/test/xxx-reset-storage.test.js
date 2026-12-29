import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePlaybackBag } from '../public/playback-bag.js';
import { validAdminTokenShape } from '../public/admin-token.js';

// xxx-reset-v1: corrupt stored XXX state self-heals on
// read instead of wedging every open.
test('malformed stored admin token shape is rejected', () => {
  assert.equal(validAdminTokenShape('abc123'), true);
  assert.equal(validAdminTokenShape(''), false);
  assert.equal(validAdminTokenShape('   '), false);
  assert.equal(validAdminTokenShape('has space'), false);
  assert.equal(validAdminTokenShape('line\nbreak'), false);
  assert.equal(validAdminTokenShape('x'.repeat(2000)), false);
});

test('oversized stored playback bag is capped', () => {
  const remainingIds = Array.from(
    { length: 25000 }, (_, i) => String(i + 1));
  remainingIds.push('y'.repeat(200));
  const bag = parsePlaybackBag(JSON.stringify({
    version: 1, seed: 7, remainingIds, lastPlayedId: null
  }));
  assert.equal(bag.remainingIds.length, 20000);
});
