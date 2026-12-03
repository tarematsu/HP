import assert from 'node:assert/strict';
import test from 'node:test';

import { runOfficialNewsListStage } from '../src/official-news-check-stages.js';

test('missing R00641 bypasses the hourly interval and is queued from its official URL', async () => {
  const now = Date.UTC(2026, 11, 3, 12, 0);
  let fetched = false;
  const env = {
    OTHER_DB: {
      prepare(sql) {
        assert.match(sql, /COUNT\(DISTINCT scheduled_at\)/);
        return {
          bind(newsId) {
            assert.equal(newsId, 'R00641');
            return { first: async () => ({ count: 0 }) };
          },
        };
      },
    },
  };
  const result = await runOfficialNewsListStage(env, {
    checkIntervalMs: 60 * 60 * 1000,
    bodyScanCount: 5,
    articleLimit: 20,
    requestTimeoutMs: 8000,
    lateWindowMs: 90 * 60 * 1000,
  }, now, {
    monitorState: async () => ({ last_check_at: now - 1000 }),
    markMissedAnnouncements: async () => {},
    fetch: async (url) => {
      fetched = true;
      assert.equal(url, 'https://sakurazaka46.com/s/s46/news/list');
      return { ok: true, text: async () => '<html></html>' };
    },
    articleLinks: () => [],
  });

  assert.equal(fetched, true);
  assert.deepEqual(result.candidates, [{
    newsId: 'R00641',
    href: 'https://sakurazaka46.com/s/s46/news/detail/R00641?ima=0000',
    listTitle: 'LIVE Blu-ray BOX リリース記念 Stationheadリスニングパーティー開催決定！',
  }]);
});

test('complete R00641 schedule does not force a check before the normal interval', async () => {
  const now = Date.UTC(2026, 11, 3, 12, 0);
  const env = {
    OTHER_DB: {
      prepare() {
        return { bind: () => ({ first: async () => ({ count: 7 }) }) };
      },
    },
  };
  const result = await runOfficialNewsListStage(env, {
    checkIntervalMs: 60 * 60 * 1000,
    bodyScanCount: 5,
    articleLimit: 20,
    requestTimeoutMs: 8000,
    lateWindowMs: 90 * 60 * 1000,
  }, now, {
    monitorState: async () => ({ last_check_at: now - 1000 }),
    markMissedAnnouncements: async () => {},
    fetch: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(result.reason, 'not-due');
  assert.deepEqual(result.candidates, []);
});
