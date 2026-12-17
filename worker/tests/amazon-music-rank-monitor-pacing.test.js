import assert from 'node:assert/strict';
import test from 'node:test';

import { scanAmazonChart } from '../src/amazon-music-rank-monitor.js';
import { amazonFetch, chartDocument, track } from './helpers/amazon-music-fixtures.js';

test('paced chart scan distributes page starts across the configured window', async () => {
  const pages = Array.from({ length: 3 }, (_, page) => chartDocument(
    Array.from({ length: 20 }, (_, offset) => track(`P${page + 1}-${offset + 1}`)),
    page < 2 ? `page-${page + 2}` : null,
  ));

  let now = 0;
  const sleeps = [];
  const result = await scanAmazonChart(amazonFetch(pages), {
    startRank: 0,
    stopRank: 60,
    maxPages: 3,
    pacingWindowMs: 600,
    nowImpl: () => now,
    sleepImpl: async (milliseconds) => {
      sleeps.push(milliseconds);
      now += milliseconds;
    },
  });

  assert.equal(result.pages_scanned, 3);
  assert.equal(result.scanned_tracks, 3);
  assert.equal(result.pacing_window_ms, 600);
  assert.deepEqual(sleeps, [300, 300]);
  assert.equal(now, 600);
});
