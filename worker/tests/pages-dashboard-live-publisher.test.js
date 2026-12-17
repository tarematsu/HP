import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const publisher = readFileSync(new URL('../src/pages-dashboard-live-publisher.js', import.meta.url), 'utf8');
const readModelState = readFileSync(new URL('../src/stationhead-read-model-state.js', import.meta.url), 'utf8');
const factReader = readFileSync(new URL('../src/stationhead-minute-facts-reader.js', import.meta.url), 'utf8');
const sharedReadModel = readFileSync(new URL('../../packages/sh-shared/stationhead-read-models.mjs', import.meta.url), 'utf8');
const fastStore = readFileSync(new URL('../src/minute-facts-fast-store.js', import.meta.url), 'utf8');
const dashboardEntry = readFileSync(new URL('../../site/public/dashboard-metrics.js', import.meta.url), 'utf8');
const dashboardReadModel = readFileSync(new URL('../../site/public/stationhead/buddies-read-model.js', import.meta.url), 'utf8');

test('committed live minute facts immediately publish the current dashboard model', () => {
  assert.match(fastStore, /await timedStage\('upsert_minute_fact'/);
  assert.match(fastStore, /await publishCurrentDashboard\(env, input, fact\)/);
  assert.match(publisher, /publishStationheadReadModel\(bucket, 'buddies'/);
  assert.match(readModelState, /saveMaterializedR2Response/);
  // Buddies dashboard is public-only: no hot-state put/read, and the public
  // payload retains the _live_* seed the next incremental publish reads back.
  assert.doesNotMatch(publisher, /BUDDIES_DASHBOARD_HOT_STATE_KEY|saveHotState|state_seeded/);
  assert.match(publisher, /hotKey: null/);
  assert.match(publisher, /must retain its _live_\*/);
  assert.match(publisher, /savePublicEnvelope\(bucket, payload, now\)/);
  assert.match(publisher, /directFiveMinuteStreamHistory\(history\)/);
});

test('steady-state live publication is differential and reads D1 only for bounded gap recovery', () => {
  assert.doesNotMatch(publisher, /FULL_REFRESH_MS|6 \* 60 \* 60_000/);
  assert.match(publisher, /STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS/);
  assert.match(publisher, /STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS/);
  assert.match(sharedReadModel, /STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS = 11 \* 60_000/);
  assert.match(sharedReadModel, /STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS = DAY_MS/);
  assert.match(publisher, /loadStationheadMinuteFactGapRows\(env\?\.MINUTE_DB, 'buddies'/);
  assert.match(factReader, /facts\.minute_at>\? AND facts\.minute_at<\?/);
  assert.match(factReader, /LEFT JOIN sh_minute_fact_context context ON context\.fact_id=facts\.id/);
  assert.match(publisher, /mode = 'recovery'/);
  assert.match(publisher, /mode = 'bootstrap'/);
  assert.match(publisher, /loadExistingState\(bucket\)/);
  assert.doesNotMatch(publisher, /saveStationheadReadModelHotState/);
  assert.doesNotMatch(publisher, /FROM sh_dashboard_history_5m/);
});

test('current-tab read model has no secondary details request when the materialized model embeds details', () => {
  assert.doesNotMatch(dashboardEntry, /dashboard-details-client\.js/);
  assert.doesNotMatch(dashboardReadModel, /\/api\/dashboard-details|dashboard:details/);
  assert.equal((dashboardReadModel.match(/\/api\/dashboard\?history=0/g) || []).length, 1);
});
