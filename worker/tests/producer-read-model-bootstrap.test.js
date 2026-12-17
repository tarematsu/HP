import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapProducerReadModel } from '../scripts/bootstrap-producer-read-model.mjs';
import { REGIONAL_MUSIC_READ_MODEL_SERVICES } from '../src/regional-music-read-model.js';
import { pagesR2ResponseKey } from '../src/pages-response-r2.js';

for (const name of ['wrangler.regional-music.jsonc', 'wrangler.nogizaka46smej.jsonc']) {
  test(`${name} initializes an honest empty response without starting collection`, async () => {
    const writes = [];
    const db = { prepare() { return {
      bind() { return this; },
      async all() { return { results: [] }; },
      async first() { return null; },
    }; } };
    await bootstrapProducerReadModel(name, {
      db, now: Date.UTC(2026, 9, 1, 12),
      r2: { async put(key, body) { writes.push({ key, body }); } },
    });

    if (name.includes('regional')) {
      assert.equal(writes.length, REGIONAL_MUSIC_READ_MODEL_SERVICES.length);
      const payloads = writes.map(({ body }) => JSON.parse(body));
      assert.deepEqual(
        payloads.map(({ service }) => service).sort(),
        [...REGIONAL_MUSIC_READ_MODEL_SERVICES].sort(),
      );
      for (const payload of payloads) {
        assert.equal(payload.ok, true);
        assert.equal(payload.read_model_version, 1);
        assert.deepEqual(payload.tracks, []);
        assert.deepEqual(payload.artists, []);
      }
    } else {
      assert.equal(writes.length, 1);
      const payload = JSON.parse(writes[0].body);
      assert.equal(payload.ok, true);
      assert.equal(payload.event, null);
      assert.equal(payload.row, null);
      assert.equal(payload.collection_active, false);
    }
  });
}

test('followers deployment does not recollect an already current JST date', async () => {
  const now = Date.parse('2026-10-08T16:00:00Z');
  const result = await bootstrapProducerReadModel('wrangler.scheduled-collection-jobs.jsonc', {
    now,
    db: { prepare() { throw new Error('No D1 query should be needed for a current follower model'); } },
    r2: { async get() { return { body: {}, async json() { return { version: 1, status: 200,
      updated_at: now, body: JSON.stringify({ ok: true, latest_date: '2026-10-09' }) }; } }; } },
  });
  assert.equal(result.reason, 'followers-current');
});

test('regional deploy bootstrap skips the full load when envelopes match collector state', async () => {
  const now = Date.UTC(2026, 11, 18, 0, 0);
  const objects = new Map(REGIONAL_MUSIC_READ_MODEL_SERVICES.map((service) => [
    pagesR2ResponseKey(`music-service:${service}`),
    { ok: true, service, read_model_version: 1, source_updated_at: now - 60_000, updated_at: now - 60_000 },
  ]));
  let queries = 0;
  const result = await bootstrapProducerReadModel('wrangler.regional-music.jsonc', {
    now,
    db: { prepare(sql) {
      queries += 1;
      assert.match(sql, /regional_music_collector_state/);
      return {
        bind() { return this; },
        async all() {
          return { results: REGIONAL_MUSIC_READ_MODEL_SERVICES.map((service) => ({
            service, updated_at: now - 120_000, last_success_at: now - 120_000,
          })) };
        },
      };
    } },
    r2: {
      async get(key) {
        const payload = objects.get(key);
        return payload ? { async json() { return payload; } } : null;
      },
      async put() { throw new Error('must not publish when current'); },
    },
  });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'regional-current');
  assert.equal(result.models, REGIONAL_MUSIC_READ_MODEL_SERVICES.length);
  assert.equal(queries, 1);
});

test('nogizaka deploy bootstrap skips the history scan for a fresh inactive model', async () => {
  const now = Date.parse('2026-12-18T01:00:00Z');
  const result = await bootstrapProducerReadModel('wrangler.nogizaka46smej.jsonc', {
    now,
    db: { prepare() { throw new Error('No D1 query should be needed for a fresh nogizaka model'); } },
    r2: {
      async get() {
        return { async json() { return {
          ok: true, date: '2026-12-18', collection_active: false, generated_at: now - 60_000,
        }; } };
      },
      async put() { throw new Error('must not publish when current'); },
    },
  });
  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'nogizaka-current');
});
