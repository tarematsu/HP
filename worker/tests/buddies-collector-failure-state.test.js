import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { sqliteD1 } from './helpers/sqlite-d1.js';
import {
  BUDDIES_COLLECTOR_CRON,
  minuteLiveRecoveryDispatchDue,
  runBuddiesCollectorScheduled,
} from '../src/buddies-collector-core.js';
import {
  clearCollectorFailure,
  recordCollectorFailure,
} from '../src/collector-failure.js';

const SCHEDULED_AT = Date.UTC(2026, 6, 26, 15, 20, 0);
const controller = { cron: BUDDIES_COLLECTOR_CRON, scheduledTime: SCHEDULED_AT };

test('live minute recovery dispatch is due only once per five-minute window', () => {
  assert.equal(minuteLiveRecoveryDispatchDue(SCHEDULED_AT), true);
  assert.equal(minuteLiveRecoveryDispatchDue(SCHEDULED_AT + 60_000), false);
  assert.equal(minuteLiveRecoveryDispatchDue(SCHEDULED_AT + 4 * 60_000), false);
  assert.equal(minuteLiveRecoveryDispatchDue(SCHEDULED_AT + 5 * 60_000), true);
  assert.equal(minuteLiveRecoveryDispatchDue(Number.NaN), false);
});

test('bounded live recovery runs before buddies collection acquires its lease', async () => {
  const calls = [];
  const result = await runBuddiesCollectorScheduled(controller, {}, null, {
    now: () => SCHEDULED_AT + 100,
    holderId: 'holder-success',
    async claimPrimaryRunLock() {
      calls.push('claim');
      return true;
    },
    async collectRawChannel() {
      calls.push('collect');
      return { payload_bytes: 123 };
    },
    async clearCollectorFailure() {
      calls.push('clear');
      return true;
    },
    async releasePrimaryRunLock() {
      calls.push('release');
      return true;
    },
    async dispatchPendingMinuteFacts(_env, dependencies) {
      calls.push('recover');
      assert.equal(dependencies.now, SCHEDULED_AT);
      return { dispatched: 2 };
    },
  });

  assert.deepEqual(calls, ['recover', 'claim', 'collect', 'clear', 'release']);
  assert.equal(result.collected, true);
  assert.equal(result.payload_bytes, 123);
  assert.deepEqual(result.minute_live_recovery, { dispatched: 2 });
});

test('collector lease contention does not suppress bounded live recovery', async () => {
  const calls = [];
  const result = await runBuddiesCollectorScheduled(controller, {}, null, {
    now: () => SCHEDULED_AT + 100,
    holderId: 'holder-busy',
    async claimPrimaryRunLock() {
      calls.push('claim');
      return false;
    },
    async collectRawChannel() {
      calls.push('collect');
    },
    async dispatchPendingMinuteFacts() {
      calls.push('recover');
      return { dispatched: 5 };
    },
  });

  assert.deepEqual(calls, ['recover', 'claim']);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'collector-run-already-active');
  assert.deepEqual(result.minute_live_recovery, { dispatched: 5 });
});

test('successful collection skips recovery outside the five-minute boundary', async () => {
  const calls = [];
  const result = await runBuddiesCollectorScheduled({
    ...controller,
    scheduledTime: SCHEDULED_AT + 60_000,
  }, {}, null, {
    now: () => SCHEDULED_AT + 60_100,
    holderId: 'holder-no-recovery',
    async claimPrimaryRunLock() { return true; },
    async collectRawChannel() { return { payload_bytes: 1 }; },
    async clearCollectorFailure() {},
    async releasePrimaryRunLock() {},
    async dispatchPendingMinuteFacts() { calls.push('recover'); },
  });

  assert.deepEqual(calls, []);
  assert.equal(result.minute_live_recovery, undefined);
});

test('failed buddies collection still dispatches bounded recovery before recording failure', async () => {
  const calls = [];
  let recorded = null;
  const originalError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      runBuddiesCollectorScheduled(controller, {}, null, {
        now: () => SCHEDULED_AT + 100,
        holderId: 'holder-failure',
        async claimPrimaryRunLock() {
          calls.push('claim');
          return true;
        },
        async collectRawChannel() {
          calls.push('collect');
          throw new Error('request failed with Bearer secret-token-value');
        },
        async recordCollectorFailure(_env, error, stage, source, at) {
          calls.push('record');
          recorded = { error, stage, source, at };
          return {
            recorded: true,
            diagnosis: { code: 'NETWORK_ERROR', stage },
          };
        },
        async clearCollectorFailure() {
          calls.push('clear');
        },
        async releasePrimaryRunLock() {
          calls.push('release');
        },
        async dispatchPendingMinuteFacts() {
          calls.push('recover');
          return { dispatched: 1 };
        },
      }),
      /secret-token-value/,
    );
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(calls, ['recover', 'claim', 'collect', 'record']);
  assert.equal(recorded.stage, 'collector_unknown');
  assert.equal(recorded.source, 'cron');
  assert.equal(recorded.at, SCHEDULED_AT);
});

function failureStateFixture() {
  const database = new DatabaseSync(':memory:');
  database.exec(`CREATE TABLE sh_collector_failure_state (
    id TEXT PRIMARY KEY,first_failure_at INTEGER NOT NULL,
    last_failure_at INTEGER NOT NULL,code TEXT NOT NULL,stage TEXT NOT NULL,
    summary TEXT NOT NULL,detail TEXT,hint TEXT,source TEXT NOT NULL,
    consecutive_failures INTEGER NOT NULL DEFAULT 1,updated_at INTEGER NOT NULL)`);
  const statements = [];
  const env = {
    DB: sqliteD1(database, { onPrepare: (sql) => statements.push(sql) }),
  };
  const count = (prefix) => statements.filter((sql) => sql.startsWith(prefix)).length;
  return { database, env, statements, count };
}

test('clearing absent failure state writes nothing and then reads nothing', async () => {
  const { database, env, count } = failureStateFixture();
  // Unknown absence: one existence SELECT, no DELETE write.
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT), false);
  assert.equal(count('SELECT'), 1);
  assert.equal(count('DELETE'), 0);
  // Verified absent in this isolate: repeated five-minute clears are free.
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT + 5 * 60_000), false);
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT + 55 * 60_000), false);
  assert.equal(count('SELECT'), 1);
  assert.equal(count('DELETE'), 0);
  // Hourly revalidation still catches a failure recorded by another isolate.
  database.prepare(`INSERT INTO sh_collector_failure_state
    (id,first_failure_at,last_failure_at,code,stage,summary,source,updated_at)
    VALUES ('stationhead',?,?,?,?,?,?,?)`)
    .run(SCHEDULED_AT, SCHEDULED_AT, 'NETWORK_ERROR', 'cron', 'summary', 'cron', SCHEDULED_AT);
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT + 60 * 60_000), true);
  assert.equal(count('DELETE'), 1);
  assert.equal(
    database.prepare('SELECT COUNT(*) AS rows FROM sh_collector_failure_state').get().rows,
    0,
  );
  database.close();
});

test('recorded failure is deleted on next clear, then clears stay free', async () => {
  const { database, env, count } = failureStateFixture();
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT), false);
  const recorded = await recordCollectorFailure(
    env, new Error('fetch failed'), 'collector_unknown', 'cron', SCHEDULED_AT + 60_000,
  );
  assert.equal(recorded.recorded, true);
  // Recording invalidates the verified-absent memo, so the next successful
  // run really deletes the row instead of trusting the memo.
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT + 5 * 60_000), true);
  assert.equal(count('DELETE'), 1);
  assert.equal(await clearCollectorFailure(env, SCHEDULED_AT + 10 * 60_000), false);
  assert.equal(count('DELETE'), 1);
  database.close();
});

test('clearing failure state without a DB binding is a no-op', async () => {
  assert.equal(await clearCollectorFailure({}, SCHEDULED_AT), false);
  assert.equal(await clearCollectorFailure(null, SCHEDULED_AT), false);
});
