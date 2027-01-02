import assert from 'node:assert/strict';
import test from 'node:test';

import { runResolutionRetention } from '../src/resolution-retention.js';
import { filterExcludedItems } from '../src/collection-exclusions.js';

const NOW = Date.parse('2026-12-29T00:00:00.000Z');
const at = (daysAgo) => new Date(NOW - daysAgo * 86_400_000).toISOString();

function createRetentionDb(rows) {
  const batches = [];
  let state = { cursorId: 0, upperId: 0, deletedTotal: 0 };
  return {
    batches,
    get state() { return state; },
    prepare(sql) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      return {
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (normalized.includes('video_resolution_retention_state')) return state;
          if (normalized.includes('MAX(id)')) {
            return { upperId: Math.max(0, ...rows.map((row) => row.id)) };
          }
          return null;
        },
        async all() {
          const [cursor, upper, limit] = this.args;
          return {
            results: rows
              .filter((row) => row.id > cursor && row.id <= upper)
              .slice(0, limit)
          };
        }
      };
    },
    async batch(statements) {
      batches.push(statements);
      for (const statement of statements) {
        if (statement.args.length === 6) {
          const [cursorId, upperId, deleted] = statement.args;
          state = {
            cursorId, upperId,
            deletedTotal: state.deletedTotal + deleted
          };
        }
      }
      return statements.map(() => ({ results: [], meta: { changes: 0 } }));
    }
  };
}

test('retention purge deletes past below-floor rows and tombstones them', async () => {
  const rows = [
    // Recent SD: deleted under the near-Full-HD floor.
    { id: 1, mediaUrl: 'https://cdn.example/video/360x640/1.mp4', canonicalKey: 'k1', firstSeenAt: at(1), classification: null, width: null, height: null },
    // Past HD vertical: below near-Full-HD, deleted.
    { id: 2, mediaUrl: 'https://cdn.example/video/720x1280/2.mp4', canonicalKey: 'k2', firstSeenAt: at(30), classification: null, width: null, height: null },
    // Past near-Full-HD (1920x1078): kept.
    { id: 3, mediaUrl: 'https://cdn.example/video/1920x1078/3.mp4', canonicalKey: 'k3', firstSeenAt: at(30), classification: null, width: null, height: null },
    // Past anime HD: kept (anime HD+ at any age).
    { id: 4, mediaUrl: 'https://cdn.example/video/1280x720/4.mp4', canonicalKey: 'k4', firstSeenAt: at(30), classification: 'anime', width: null, height: null, durationMs: 120000 },
    // Past anime SD: deleted.
    { id: 5, mediaUrl: 'https://cdn.example/video/640x360/5.mp4', canonicalKey: 'k5', firstSeenAt: at(30), classification: 'anime', width: null, height: null },
    // Past unknown resolution: deleted.
    { id: 6, mediaUrl: 'https://cdn.example/video/no-dims/6.mp4', canonicalKey: 'k6', firstSeenAt: at(30), classification: null, width: null, height: null },
    // Anime HD at or below 61 seconds: deleted and tombstoned.
    { id: 7, mediaUrl: 'https://cdn.example/video/1280x720/7.mp4', canonicalKey: 'k7', firstSeenAt: at(1), classification: 'anime', width: null, height: null, durationMs: 30000 }
  ];
  const db = createRetentionDb(rows);
  const result = await runResolutionRetention({ DB: db }, NOW);
  assert.deepEqual(result, {
    ok: true, skipped: false, scanned: 7, deleted: 5, cycleComplete: true
  });
  const statements = db.batches[0];
  assert.equal(statements.length, 4);
  assert.match(statements[0].args[1], /\[1,2,5,6,7\]/);
  assert.equal(db.state.deletedTotal, 5);
  assert.equal(db.state.cursorId, 0);
  assert.equal(db.state.upperId, 0);
});

test('collection URL selection skips existing below-floor candidates at every age', async () => {
  const items = [
    { key: 'new-sd', url: 'https://cdn.example/video/360x640/a.mp4', orientation: 'vertical' },
    { key: 'new-hd', url: 'https://cdn.example/video/720x1280/new.mp4', orientation: 'vertical' },
    { key: 'old-hd', url: 'https://cdn.example/video/720x1280/b.mp4', orientation: 'vertical' },
    { key: 'old-near', url: 'https://cdn.example/video/1078x1920/c.mp4', orientation: 'vertical' },
    { key: 'old-short-anime', url: 'https://cdn.example/video/1280x720/short.mp4', orientation: 'horizontal' },
    { key: 'purged', url: 'https://cdn.example/video/720x1280/d.mp4', orientation: 'vertical' }
  ];
  const db = {
    prepare(sql) {
      return {
        sql: sql.replace(/\s+/g, ' ').trim(),
        bind(...args) { this.args = args; return this; }
      };
    },
    async batch(statements) {
      return statements.map((statement) => {
        if (statement.sql.includes('video_resolution_retired')) {
          return {
            results: [
              { canonicalKey: 'old-hd', orientation: 'vertical', listType: 'existing-old', savedOrientation: 'vertical', firstSeenAt: at(30), classification: null, width: null, height: null },
              { canonicalKey: 'old-near', orientation: 'vertical', listType: 'existing-old', savedOrientation: 'vertical', firstSeenAt: at(30), classification: null, width: null, height: null },
              { canonicalKey: 'old-short-anime', orientation: 'horizontal', listType: 'existing-old', savedOrientation: 'horizontal', firstSeenAt: at(30), classification: 'anime', width: null, height: null, durationMs: 30000 },
              { canonicalKey: 'purged', orientation: 'vertical', listType: 'retired', savedOrientation: 'vertical', firstSeenAt: null, classification: null, width: null, height: null }
            ],
            meta: { changes: 0 }
          };
        }
        return { results: [], meta: { changes: 0 } };
      });
    }
  };
  const result = await filterExcludedItems(db, items, NOW);
  assert.deepEqual(result.items.map((item) => item.key), ['new-hd', 'old-near']);
  assert.equal(result.retiredCount, 4);
  assert.equal(result.blockedCount, 0);
  assert.equal(result.deathCount, 0);
});
