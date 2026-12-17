import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  addUsage,
  emptyUsage,
  fetchD1AnalyticsGroups,
  percentage,
  referencedD1Databases,
  requireCloudflareCredentials,
} from '../scripts/cloudflare-d1-usage-common.mjs';

test('credentials require the resolved account ID', () => {
  assert.deepEqual(
    requireCloudflareCredentials({ CLOUDFLARE_API_TOKEN: ' token ', CLOUDFLARE_ACCOUNT_ID: ' acct ' }),
    { token: 'token', accountId: 'acct' },
  );
  assert.throws(
    () => requireCloudflareCredentials({ CLOUDFLARE_API_TOKEN: 'token' }),
    /resolved CLOUDFLARE_ACCOUNT_ID are required/,
  );
});

test('usage accumulation ignores non-numeric values', () => {
  const total = emptyUsage({ date: '2026-12-18' });
  addUsage(total, { rowsRead: '10', rowsWritten: 2, readQueries: 'x' });
  addUsage(total, { rowsRead: 5, writeQueries: 1 });
  assert.deepEqual(total, {
    date: '2026-12-18', rowsRead: 15, rowsWritten: 2, readQueries: 0, writeQueries: 1,
  });
  assert.equal(percentage(25, 200), 12.5);
  assert.equal(percentage(25, 0), 0);
});

test('GraphQL fetch returns the single account groups and fails closed', async () => {
  const groups = [{ sum: { rowsRead: 1 } }];
  const fetched = await fetchD1AnalyticsGroups({
    token: 'token',
    query: 'query {}',
    variables: { accountTag: 'acct' },
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.cloudflare.com/client/v4/graphql');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, 'Bearer token');
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          data: { viewer: { accounts: [{ d1AnalyticsAdaptiveGroups: groups }] } },
        }),
      };
    },
  });
  assert.deepEqual(fetched, groups);
  await assert.rejects(fetchD1AnalyticsGroups({
    token: 'token',
    query: 'query {}',
    variables: {},
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: { viewer: { accounts: [] } } }),
    }),
  }), /Expected one GraphQL account row, got 0/);
});

test('referenced databases are collected from wrangler configs only', async () => {
  const workerDir = await mkdtemp(path.join(tmpdir(), 'd1-usage-'));
  const id = '43c12c1e-886d-4496-9c37-61bc8a15bbd7';
  await writeFile(path.join(workerDir, 'wrangler.runtime.jsonc'), JSON.stringify({
    d1_databases: [{ binding: 'DB', database_name: 'stationhead-minute', database_id: id }],
  }));
  await writeFile(path.join(workerDir, 'wrangler.other.jsonc'), JSON.stringify({
    d1_databases: [{ binding: 'DB', database_name: 'stationhead-minute', database_id: id }],
  }));
  await writeFile(path.join(workerDir, 'ignored.json'), '{}');
  const databases = await referencedD1Databases({ token: 'token', accountId: 'acct', workerDir });
  const [database] = databases.values();
  assert.equal(database.id, id);
  assert.equal(database.name, 'stationhead-minute');
  assert.deepEqual([...database.configs].sort(), ['wrangler.other.jsonc', 'wrangler.runtime.jsonc']);
});
