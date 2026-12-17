import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const verifier = await readFile(
  new URL('../worker/scripts/verify-facts-live.mjs', import.meta.url),
  'utf8',
);

test('live facts verification requires the ISRC dictionary and latest stats view', () => {
  assert.match(verifier, /pragma_table_info\('sh_tracks'\)/);
  assert.match(verifier, /pragma_table_info\('sh_track_metadata'\)/);
  assert.match(verifier, /pragma_table_info\('sh_track_dictionary'\)/);
  assert.match(verifier, /pragma_table_info\('sh_track_stats_by_isrc'\)/);
  assert.match(verifier, /WITH latest_live AS/);
  assert.match(
    verifier,
    /FROM sh_minute_facts INDEXED BY idx_sh_minute_facts_live_minute[\s\S]*WHERE source_code=1[\s\S]*ORDER BY minute_at DESC,id DESC/,
  );
  for (const field of [
    'sh_tracks_isrc_present',
    'sh_track_metadata_isrc_present',
    'track_dictionary_present',
    'track_dictionary_thumbnail_present',
    'track_stats_by_isrc_present',
    'revision_materialized_count_present',
    'revision_coverage_present',
    'revision_source_job_present',
    'revision_source_visible_present',
    'revision_checkpoint_present',
  ]) {
    assert.match(verifier, new RegExp(field));
  }
  assert.match(verifier, /revision_reach/);
  assert.match(verifier, /p95_reached_tracks/);
  assert.match(
    verifier,
    /last\.track_dictionary_present[\s\S]*last\.track_dictionary_thumbnail_present[\s\S]*last\.track_stats_by_isrc_present/,
  );
  assert.match(
    verifier,
    /last\.live_fact_count > 0 && recent && requiredSchemaPresent/,
  );
});
