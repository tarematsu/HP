import assert from 'node:assert/strict';
import test from 'node:test';

import { MANUAL_IMPORT_MAX_URLS } from '../src/manual-import-limits.js';
import { runManualImport } from '../src/manual-import.js';

function importRequest(count) {
  return new Request('https://example.com/api/admin/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-HomePanel-Diagnostic-Id': 'diag-test-123' },
    body: JSON.stringify({
      sourceUrl: 'https://example.com/source',
      urls: Array.from({ length: count }, (_, index) => `https://cdn.example/${index}.mp4`)
    })
  });
}

test('manual imports reject more than 300 URLs even when MAX_VIDEOS is larger', async () => {
  const result = await runManualImport(importRequest(301), { MAX_VIDEOS: '2000' });

  assert.equal(MANUAL_IMPORT_MAX_URLS, 300);
  assert.equal(result.status, 413);
  assert.deepEqual(result.data, {
    ok: false,
    error: 'At most 300 URLs are allowed'
  });
});

test('a lower MAX_VIDEOS setting remains a stricter manual import cap', async () => {
  const result = await runManualImport(importRequest(201), { MAX_VIDEOS: '200' });

  assert.equal(result.status, 413);
  assert.deepEqual(result.data, {
    ok: false,
    error: 'At most 200 URLs are allowed'
  });
});


test('large import reports D1 job creation failures as retryable instead of throwing', async () => {
  const db = {
    prepare() {
      return { bind() { return this; } };
    },
    async batch() {
      throw new Error('D1 batch unavailable');
    }
  };
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    const result = await runManualImport(importRequest(79), { DB: db });
    assert.equal(result.status, 503);
    assert.deepEqual(result.data, {
      ok: false,
      error: 'Manual import could not be queued',
      retryable: true,
      diagnosticId: 'diag-test-123',
      stage: 'create-job',
      detail: 'D1 batch unavailable'
    });
    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], 'manual-import-queue-failed');
    assert.equal(logged[0][1].stage, 'create-job');
    assert.equal(logged[0][1].urlCount, 79);
    assert.match(logged[0][1].error, /D1 batch unavailable/);
  } finally {
    console.error = originalError;
  }
});

test('small import reports sync failures as retryable instead of throwing', async () => {
  const request = new Request('https://example.com/api/admin/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-HomePanel-Diagnostic-Id': 'diag-sync-123' },
    body: JSON.stringify({
      sourceUrl: 'https://twivideo.net/?trending',
      urls: ['https://video.twimg.com/ext_tw_video/1/pu/vid/720x1280/a.mp4']
    })
  });
  const db = {
    prepare() {
      throw new Error('D1 unavailable');
    }
  };
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    const result = await runManualImport(request, { DB: db });
    assert.equal(result.status, 503);
    assert.deepEqual(result.data, {
      ok: false,
      error: 'Manual import could not be completed',
      retryable: true,
      diagnosticId: 'diag-sync-123',
      stage: 'persist-feed',
      detail: 'D1 unavailable'
    });
    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], 'manual-import-sync-failed');
    assert.equal(logged[0][1].event, 'twivideo_import');
    assert.equal(logged[0][1].stage, 'persist-feed');
  } finally {
    console.error = originalError;
  }
});
