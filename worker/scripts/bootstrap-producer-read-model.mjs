import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createWranglerRemoteR2 } from './remote-r2-json-adapter.mjs';
import { createWranglerRemoteD1 } from './remote-d1-adapter.mjs';
import {
  MUSIC_SERVICE_READ_MODEL_CADENCE_SECONDS,
  MUSIC_SERVICE_READ_MODEL_SERVICES,
  MUSIC_SERVICE_READ_MODEL_VERSION,
  musicServiceReadModelKey,
  publishAllMusicServiceReadModels as publishRegionalMusicReadModel,
} from '../src/music-service-read-model.js';
import { collectStationheadFollowers } from '../src/stationhead-followers-worker.js';
import { pagesR2ResponseKey } from '../src/pages-response-r2.js';
import {
  NOGIZAKA_LISTENING_PARTY_MODEL_KEY,
  publishNogizakaListeningPartyReadModel,
} from '../src/nogizaka-pages-read-model.js';

const workerRoot = resolve(import.meta.dirname, '..');
async function bootstrapFollowers(env, now) {
  const date = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const object = await env.PAGES_RESPONSE_R2.get(pagesR2ResponseKey('followers'));
  const stored = object ? await object.json() : null;
  const payload = typeof stored?.body === 'string' ? JSON.parse(stored.body) : stored;
  if (payload?.ok && payload.latest_date === date) return { skipped: true, reason: 'followers-current', latest_date: date };
  return collectStationheadFollowers(env, now);
}

// Existing R2 model in any of its stored shapes: bootstrap envelope or
// raw-reference manifest (JSON body string), or the raw payload the
// Worker publishes directly.
async function existingModel(r2, modelKey) {
  if (typeof r2?.get !== 'function') return null;
  const object = await r2.get(pagesR2ResponseKey(modelKey)).catch(() => null);
  if (!object) return null;
  const stored = await object.json().catch(() => null);
  if (!stored || typeof stored !== 'object') return null;
  let payload = stored;
  if (typeof stored.body === 'string') {
    try { payload = JSON.parse(stored.body); } catch { return null; }
  }
  if (!payload || typeof payload !== 'object' || payload.ok !== true) return null;
  return {
    payload,
    updatedAt: Number(stored.updated_at ?? payload.updated_at ?? payload.generated_at) || 0,
  };
}

// Regional deploy bootstrap used to reload every service from D1 (or R2
// collector snapshots) on every deploy, then discard the result as
// unchanged. Skip the full load when every service envelope is within
// its publication cadence and no collector state is newer than the
// envelope's source revision. The cheap check is one indexed row per
// service; any doubt falls through to the full publish.
async function bootstrapRegional(env, now) {
  const services = MUSIC_SERVICE_READ_MODEL_SERVICES;
  const existing = await Promise.all(
    services.map((service) => existingModel(env.PAGES_RESPONSE_R2, musicServiceReadModelKey(service))),
  );
  const cadenceMs = MUSIC_SERVICE_READ_MODEL_CADENCE_SECONDS * 1000;
  const envelopesCurrent = existing.every((entry, index) => entry
    && entry.payload.service === services[index]
    && entry.payload.read_model_version === MUSIC_SERVICE_READ_MODEL_VERSION
    && Number(entry.payload.source_updated_at) > 0
    && entry.updatedAt > 0
    && now - entry.updatedAt >= 0
    && now - entry.updatedAt < cadenceMs);
  if (envelopesCurrent && typeof env.OTHER_DB?.prepare === 'function') {
    const placeholders = services.map(() => '?').join(',');
    const result = await env.OTHER_DB.prepare(
      `SELECT service,updated_at,last_success_at
         FROM regional_music_collector_state WHERE service IN (${placeholders})`,
    ).bind(...services).all().catch(() => null);
    const collectorRows = Array.isArray(result?.results) ? result.results : null;
    if (collectorRows) {
      const byService = new Map(collectorRows.map((row) => [row.service, row]));
      const sourceCurrent = services.every((service, index) => {
        const collector = byService.get(service);
        if (!collector) return false;
        const sourceUpdatedAt = Number(existing[index].payload.source_updated_at);
        return Number(collector.updated_at || 0) <= sourceUpdatedAt
          && Number(collector.last_success_at || 0) <= sourceUpdatedAt;
      });
      if (sourceCurrent) {
        return {
          skipped: true,
          reason: 'regional-current',
          storage: 'r2-split',
          models: services.length,
          written: 0,
          skipped_models: services.length,
          results: services.map((service, index) => ({
            service,
            model_key: musicServiceReadModelKey(service),
            skipped: true,
            source_updated_at: Number(existing[index].payload.source_updated_at),
          })),
        };
      }
    }
  }
  return publishRegionalMusicReadModel(env, now);
}

// The Nogizaka model is republished by its Worker on collection; a
// deploy bootstrap only needs to fill a missing/stale envelope. Skip
// the history scan when today's inactive model was generated within
// the last hour (deploy bursts), never while a broadcast is active.
const NOGIZAKA_BOOTSTRAP_FRESH_MS = 60 * 60_000;
async function bootstrapNogizaka(env, now) {
  const existing = await existingModel(env.PAGES_RESPONSE_R2, NOGIZAKA_LISTENING_PARTY_MODEL_KEY);
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const generatedAt = Number(existing?.payload.generated_at) || 0;
  if (existing
      && existing.payload.date === today
      && existing.payload.collection_active === false
      && generatedAt > 0
      && now - generatedAt >= 0
      && now - generatedAt < NOGIZAKA_BOOTSTRAP_FRESH_MS) {
    return {
      skipped: true,
      reason: 'nogizaka-current',
      published: false,
      model_key: NOGIZAKA_LISTENING_PARTY_MODEL_KEY,
      collection_active: false,
      updated_at: generatedAt,
    };
  }
  return publishNogizakaListeningPartyReadModel(env, now);
}

const producers = {
  'wrangler.scheduled-collection-jobs.jsonc': bootstrapFollowers,
  'wrangler.regional-music.jsonc': bootstrapRegional,
  'wrangler.nogizaka46smej.jsonc': bootstrapNogizaka,
};

// Deployment initializes the response from existing observations. It does
// not invent zero measurements when provider data is absent. Followers catch up
// only when today has not been collected, then resume their daily Worker cron.
export async function bootstrapProducerReadModel(configName, dependencies = {}) {
  const publish = producers[configName];
  if (!publish) throw new Error(`Unsupported producer configuration: ${configName}`);
  const config = dependencies.config || JSON.parse(readFileSync(join(workerRoot, configName), 'utf8'));
  const database = config.d1_databases.find(({ binding }) => binding === 'OTHER_DB')?.database_name;
  const bucket = config.r2_buckets.find(({ binding }) => binding === 'PAGES_RESPONSE_R2')?.bucket_name;
  if (!database || !bucket) throw new Error('Producer database and response bucket are required');
  const db = dependencies.db || createWranglerRemoteD1({
    database, cwd: workerRoot,
    wranglerScript: join(workerRoot, 'node_modules/wrangler/bin/wrangler.js'),
    tempPrefix: '.producer-read-model-',
  });
  const r2 = dependencies.r2 || createWranglerRemoteR2({bucket,cwd:workerRoot,wranglerScript:join(workerRoot,'node_modules/wrangler/bin/wrangler.js')});
  return publish({ OTHER_DB: db, PAGES_RESPONSE_R2: r2 }, dependencies.now ?? Date.now());
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(await bootstrapProducerReadModel(process.argv[2])));
}
