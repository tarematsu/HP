import test from 'node:test';
import assert from 'node:assert/strict';

import { AUTH_STATE_SQL, parseAuthState, readAuthState } from '../worker/src/auth-state.js';

test('auth state loads session and lock control in one D1 query', async () => {
  let prepareCalls = 0;
  let boundId = null;
  const env = {
    DB: {
      prepare(sql) {
        prepareCalls += 1;
        assert.equal(sql, AUTH_STATE_SQL);
        return {
          bind(id) {
            boundId = id;
            return this;
          },
          async first() {
            return {
              auth_token: 'stored-token',
              device_uid: 'device-1',
              token_expires_at: 123,
              control_id: 'stationhead',
              last_attempt_at: 10,
              last_success_at: 20,
              last_error: null,
              lock_until: 30,
            };
          },
        };
      },
    },
  };

  const state = await readAuthState(env);
  assert.equal(prepareCalls, 1);
  assert.equal(boundId, 'stationhead');
  assert.equal(state.authToken, 'stored-token');
  assert.equal(state.deviceUid, 'device-1');
  assert.equal(state.controlExists, true);
  assert.equal(state.lockUntil, 30);
});

test('auth state falls back to Worker secrets without creating a control row', () => {
  const state = parseAuthState(null, {
    STATIONHEAD_AUTH_TOKEN: 'Bearer fallback-token',
    STATIONHEAD_DEVICE_UID: 'fallback-device',
  });
  assert.equal(state.authToken, 'fallback-token');
  assert.equal(state.deviceUid, 'fallback-device');
  assert.equal(state.controlExists, false);
});
