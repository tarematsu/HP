import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bool,
  observedAtFrom,
} from '../../packages/sh-shared/api-utils.mjs';

test('observedAtFrom uses numeric observed_at or a fallback', () => {
  assert.equal(observedAtFrom({ observed_at: '1234' }, 999), 1234);
  assert.equal(observedAtFrom({ observed_at: 'not-a-number' }, 999), 999);
  assert.equal(observedAtFrom({}, 999), 999);
});

test('observedAtFrom does not evaluate the clock when observed_at is valid', () => {
  const originalNow = Date.now;
  let calls = 0;
  Date.now = () => {
    calls += 1;
    return 777;
  };
  try {
    assert.equal(observedAtFrom({ observed_at: 1234 }), 1234);
    assert.equal(calls, 0);
    assert.equal(observedAtFrom({}), 777);
    assert.equal(calls, 1);
  } finally {
    Date.now = originalNow;
  }
});

test('bool parses known representations and rejects unknown encodings', () => {
  assert.equal(bool(true), 1);
  assert.equal(bool(false), 0);
  assert.equal(bool('true'), 1);
  assert.equal(bool('FALSE'), 0);
  assert.equal(bool('1'), 1);
  assert.equal(bool('0'), 0);
  assert.equal(bool('yes'), 1);
  assert.equal(bool('off'), 0);
  assert.equal(bool('unknown'), null);
  assert.equal(bool('null'), null);
  assert.equal(bool(Number.NaN), null);
  assert.equal(bool({}), null);
  assert.equal(bool(null), null);
});

