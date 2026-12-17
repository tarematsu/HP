import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { loadMaterializedR2Response, pagesR2ResponseKey } from '../src/pages-response-r2.js';

function bucket() {
  const values = new Map();
  let parsedRaw = false;
  return {
    values, get parsedRaw() { return parsedRaw; },
    async put(key, body) { values.set(key, String(body)); },
    async get(key) {
      if (!values.has(key)) return null;
      const text = values.get(key);
      return { body: new Response(text).body, text: async () => text,
        checksums: { md5: Uint8Array.from(createHash('md5').update(text).digest()).buffer },
        json: async () => {
          if (key.includes('/raw-body-v1/')) { parsedRaw = true; throw new Error('HTTP must stream raw body'); }
          return JSON.parse(text);
        } };
    },
  };
}

test('reference reader rejects missing bodies and foreign object paths', async () => {
  const r2 = bucket();
  const key = pagesR2ResponseKey('music-service:kkbox');
  for (const body_key of ['private/data.json', `pages-response/raw-body-v1/${'a'.repeat(64)}.json`]) {
    await r2.put(key, JSON.stringify({ format: 'raw-response-reference-v1', version: 1,
      updated_at: 1000, body_key }));
    assert.equal(await loadMaterializedR2Response(r2, 'music-service:kkbox', 2000), null);
  }
});
