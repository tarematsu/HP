import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  COMPLETE_MINUTE_FACT_JOB_SQL,
  FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL,
  MINUTE_FACT_INBOX_STATS_SQL,
  minuteFactJobPayload,
  RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL,
  REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL,
} from '../src/minute-facts-inbox.js';

test('minute fact inbox payload preserves raw capture input until generation completes', () => {
  const input = {
    observedAt: 123_456,
    snapshot: { channel_id: 10, listener_count: 42 },
    queue: { queue_id: 20, tracks: [{ position: 0 }] },
    comments: { commentCount: 3, degraded: false },
  };
  const payload = minuteFactJobPayload(input);

  assert.deepEqual(payload, {
    payload_version: 1,
    observedAt: 123_456,
    snapshot: input.snapshot,
    queue: input.queue,
    comments: input.comments,
    rebuild: null,
  });
});

test('minute fact inbox schema is unique per channel minute in its owning migration', () => {
  const migration = readFileSync(
    new URL('../../database/facts-migrations/013_minute_runtime_tables.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS sh_minute_fact_jobs/);
  assert.match(migration, /UNIQUE\(channel_id, minute_at\)/);
  assert.match(migration, /payload_json TEXT NOT NULL/);
});

test('job completion delegates payload eligibility to update-time triggers', () => {
  assert.match(COMPLETE_MINUTE_FACT_JOB_SQL, /status='done'/);
  assert.match(COMPLETE_MINUTE_FACT_JOB_SQL, /payload_clearable=0/);
  assert.doesNotMatch(COMPLETE_MINUTE_FACT_JOB_SQL, /sh_queue_revisions/);
  assert.doesNotMatch(COMPLETE_MINUTE_FACT_JOB_SQL, /payload_json=CASE/);
});

test('dead-job recovery only retries missing facts and leaves poison payloads for rebuild', () => {
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /NOT EXISTS[\s\S]*FROM sh_minute_facts/);
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /facts\.channel_id=jobs\.channel_id/);
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /facts\.minute_at=jobs\.minute_at/);
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /invalid minute fact job payload/);
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /unsupported minute fact payload version/);
  assert.match(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, /RETURNING id/);
});

test('stalled-job recovery finalizes durable facts before releasing expired leases', () => {
  assert.match(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, /status='done'/);
  assert.match(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, /EXISTS[\s\S]*FROM sh_minute_facts/);
  assert.match(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, /payload_clearable=1/);
  assert.match(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, /LIMIT \?/);
  assert.match(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, /idx_sh_minute_fact_jobs_processing_lease/);
  assert.match(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, /status='processing'/);
  assert.match(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, /NOT EXISTS[\s\S]*FROM sh_minute_facts/);
  assert.match(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, /status='pending'/);
});

test('inbox health measures pending wait time instead of the historical source minute', () => {
  assert.match(MINUTE_FACT_INBOX_STATS_SQL, /sh_minute_fact_pending_age/);
  assert.match(MINUTE_FACT_INBOX_STATS_SQL, /oldest_pending_at AS oldest_pending_minute/);
  assert.doesNotMatch(MINUTE_FACT_INBOX_STATS_SQL, /stats\.oldest_pending_minute/);
});
