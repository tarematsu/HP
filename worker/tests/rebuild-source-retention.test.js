import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const retention = read('../src/snapshot-retention.js');
const migration = (name) => read(`../../database/buddies-migrations/${name}`);
const manifest = JSON.parse(read('../../database/buddies-db.json'));
const runtime = JSON.parse(read('../wrangler.runtime.jsonc'));

test('all durable reconstruction sources share a thirty-day retention floor', () => {
  assert.match(retention, /REBUILD_SOURCE_RETENTION_MS = 30 \* 24 \* 60 \* 60_000/);
  assert.match(retention, /MIN_RETENTION_MS = REBUILD_SOURCE_RETENTION_MS/);
  assert.match(retention, /FROM sh_channel_snapshots INDEXED BY idx_sh_channel_snapshots_observed_id/);
  assert.doesNotMatch(retention, /WHERE minute_at>=\? AND minute_at<\?/);
  assert.doesNotMatch(retention, /sh_comment_minute_counts|bucket_start/);
  assert.equal(Object.hasOwn(runtime.vars, 'SNAPSHOT_RETENTION_MS'), false);
  assert.equal(Object.hasOwn(runtime.vars, 'SNAPSHOT_RETENTION_ENABLED'), false);
});

test('current buddies schema keeps retention safe and indexes bounded repair paths', () => {
  assert.equal(manifest.schema, 'database/buddies-migrations/018_retired_comment_read_compat.sql');
  assert.match(migration('009_rebuild_source_retention_30d.sql'), /DROP TRIGGER IF EXISTS trg_sh_claim_retention/);
  assert.doesNotMatch(migration('009_rebuild_source_retention_30d.sql'), /172800000|DELETE FROM sh_comment_minute_counts/);
  assert.match(migration('011_track_metadata_isrc_index.sql'), /WHERE isrc IS NOT NULL AND TRIM\(isrc\)<>''/);
  assert.doesNotMatch(migration('011_track_metadata_isrc_index.sql'), /INSERT|UPDATE|DELETE|ANALYZE|PRAGMA optimize/);
  for (const name of ['012_rollup_materialization_state.sql', '013_minute_fact_outbox_cleanup_index.sql']) {
    assert.doesNotMatch(migration(name), /DELETE FROM sh_channel_snapshots|DELETE FROM sh_queue_snapshots/, name);
  }
  assert.doesNotMatch(migration('014_retention_time_indexes.sql'), /DELETE|UPDATE|ANALYZE|PRAGMA optimize/);
  assert.match(migration('015_track_history_dirty_days.sql'), /INSERT OR IGNORE INTO sh_track_history_dirty_days/);
  assert.doesNotMatch(migration('018_retired_comment_read_compat.sql'), /CREATE TRIGGER|INSERT INTO|UPDATE sh_comment|DELETE FROM/);
});
