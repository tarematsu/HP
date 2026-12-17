import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

import { readSource } from './helpers/source-contract.mjs';
import { resolveConfiguredD1DatabaseId } from '../scripts/cloudflare-d1-database-resolver.mjs';

const workflow = readSource('.github/workflows/fetch-cloudflare-d1-usage.yml');
const daily = readSource('scripts/cloudflare-d1-usage.mjs');
const rolling = readSource('scripts/cloudflare-d1-hourly-usage.mjs');
const usageCommon = readSource('scripts/cloudflare-d1-usage-common.mjs');
const queryCosts = readSource('.github/scripts/query-cloudflare-d1-costs.py');
const observabilityWorkflow = readSource('.github/workflows/sh-observability.yml');

function reconcileFixture(analytics, perQuery) {
  const program = [
    'import importlib.util, json, sys',
    'sys.path.insert(0, ".github/scripts")',
    'spec = importlib.util.spec_from_file_location('
      + '"d1_costs", ".github/scripts/query-cloudflare-d1-costs.py")',
    'module = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(module)',
    'fixture = json.load(sys.stdin)',
    'print(json.dumps(module.reconcile(fixture["analytics"], fixture["perQuery"])))',
  ].join('\n');
  const result = spawnSync('python3', ['-c', program], {
    encoding: 'utf8',
    input: JSON.stringify({ analytics, perQuery }),
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

const usage = (rowsRead, rowsWritten = 0) => ({ rowsRead, rowsWritten });

test('manual D1 reports use the resolved account and support placeholder D1 IDs', () => {
  for (const source of [daily, rolling]) assert.match(source, /requireCloudflareCredentials\(\)/);
  for (const source of [usageCommon, queryCosts]) {
    assert.match(source, /CLOUDFLARE_ACCOUNT_ID/);
    assert.match(source, /resolved CLOUDFLARE_ACCOUNT_ID/);
    assert.doesNotMatch(source, /accounts\?per_page=50|discoverAccounts|def account_id|REST_API/);
  }
});

test('daily and rolling D1 usage query GraphQL once and retain repository scope', () => {
  assert.match(usageCommon, /api\.cloudflare\.com\/client\/v4\/graphql/);
  for (const source of [daily, rolling]) {
    assert.match(source, /fetchD1AnalyticsGroups\(/);
    assert.match(source, /repository-referenced-databases/);
    assert.match(source, /if \(!referenced\.has\(databaseId\)\) continue/);
    assert.match(source, /accounts: \[\{ id: accountId, name: null \}\]/);
    assert.doesNotMatch(source, /\/d1\/database\?per_page=100|for \(const account of accounts\)/);
  }
});

test('D1 query-cost metrics remain GraphQL and resolve only placeholder IDs by name', () => {
  assert.match(queryCosts, /d1QueriesAdaptiveGroups/);
  assert.match(queryCosts, /sanitize_query/);
  assert.match(queryCosts, /hashlib\.sha256/);
  assert.match(queryCosts, /request_database_id_by_name/);
  assert.match(queryCosts, /resolve_database_id/);
  assert.doesNotMatch(queryCosts, /wrangler d1 insights/);
});

test('analytics reconciliation uses a top-100 union and a top-15 summary', () => {
  assert.match(observabilityWorkflow, /D1_QUERY_LIMIT: "100"/);
  assert.match(queryCosts, /d1AnalyticsAdaptiveGroups/);
  assert.match(queryCosts, /dimensions \{ databaseId \}/);
  assert.match(queryCosts, /analytics_window/);
  assert.match(queryCosts, /Unattributed D1 usage \(export\/full-scan suspect\)/);
  assert.match(queryCosts, /report\["top"\]\[key\]\[:15\]/);
});

test('analytics reconciliation stays quiet for a normal tail gap', () => {
  const result = reconcileFixture(
    { 'db-a': usage(1_000_000, 20_000) },
    { 'db-a': usage(950_000, 19_500) },
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.total.unattributedRowsRead, 50_000);
  assert.equal(result.total.unattributedReadRatio, 0.05);
  // Alerts do not arm at or below 500k analytics rows read.
  const quiet = reconcileFixture({ 'db-a': usage(500_000) }, { 'db-a': usage(0) });
  assert.equal(quiet.status, 'ok');
});

test('analytics reconciliation fails on a Dec 17-like export gap', () => {
  const result = reconcileFixture(
    { 'homepanel-data': usage(4_560_000, 30_000), 'db-a': usage(800_000, 10_000) },
    { 'homepanel-data': usage(900_000, 29_000), 'db-a': usage(780_000, 9_800) },
  );
  assert.equal(result.status, 'fail');
  assert.equal(result.databases.find((row) => row.database === 'homepanel-data').status, 'fail');
  assert.equal(result.total.unattributedRowsRead, 3_680_000);
  assert.ok(result.total.unattributedReadRatio > 0.5);
});

test('analytics reconciliation warns without failing on moderate gaps', () => {
  const readWarn = reconcileFixture(
    { 'db-a': usage(2_000_000) },
    { 'db-a': usage(1_400_000) },
  );
  assert.equal(readWarn.status, 'warn');
  assert.equal(readWarn.total.unattributedReadRatio, 0.3);
  const writeWarn = reconcileFixture(
    { 'db-a': usage(1_000_000, 40_000) },
    { 'db-a': usage(990_000, 5_000) },
  );
  assert.equal(writeWarn.status, 'warn');
  assert.equal(writeWarn.total.unattributedRowsWritten, 35_000);
});

test('analytics reconciliation floors ingestion-lag negative gaps at zero', () => {
  const result = reconcileFixture(
    { 'db-a': usage(1_000_000, 10_000) },
    { 'db-a': usage(1_200_000, 12_000) },
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.total.unattributedRowsRead, 0);
  assert.equal(result.total.unattributedRowsWritten, 0);
  assert.equal(result.total.unattributedReadRatio, 0);
});

test('placeholder D1 IDs resolve by exact database name; real IDs avoid REST lookup', async () => {
  const actualId = '9b2b4d61-2d73-4e12-9d23-0b0d9d6f1a42';
  let calls = 0;
  const resolved = await resolveConfiguredD1DatabaseId({
    databaseId: '00000000-0000-0000-0000-000000000000',
    databaseName: 'stationhead-ohisama',
    token: 'test-token',
    accountId: 'test-account',
    fetchImpl: async (url, options) => {
      calls += 1;
      assert.equal(options.method, 'GET');
      assert.equal(new URL(url).searchParams.get('name'), 'stationhead-ohisama');
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          success: true,
          result: [
            { name: 'stationhead-ohisama', uuid: actualId },
            { name: 'stationhead-ohisama-archive', uuid: '2a2b4d61-2d73-4e12-9d23-0b0d9d6f1a42' },
          ],
        }),
      };
    },
  });
  assert.equal(resolved, actualId);
  assert.equal(calls, 1);

  const configured = '43c12c1e-886d-4496-9c37-61bc8a15bbd7';
  assert.equal(await resolveConfiguredD1DatabaseId({
    databaseId: configured,
    databaseName: 'stationhead-minute',
    token: 'test-token',
    accountId: 'test-account',
    fetchImpl: async () => { throw new Error('unexpected REST lookup'); },
  }), configured);
});

test('placeholder D1 IDs fail closed when name resolution is ambiguous or missing', async () => {
  await assert.rejects(resolveConfiguredD1DatabaseId({
    databaseId: '00000000-0000-0000-0000-000000000000',
    databaseName: 'stationhead-ohisama',
    token: 'test-token',
    accountId: 'test-account',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, result: [] }),
    }),
  }), /Expected exactly one Cloudflare D1 database named stationhead-ohisama, found 0/);
});

test('manual D1 workflow has one credential resolver and no unused npm cache', () => {
  assert.match(workflow, /uses: \.\/\.github\/actions\/cloudflare-context/);
  assert.match(workflow, /api-token: \$\{\{ secrets\.CLOUDFLARE_BUILDS_API_TOKEN \}\}/);
  assert.doesNotMatch(workflow, /^\s{6}CLOUDFLARE_API_TOKEN:/m);
  assert.doesNotMatch(workflow, /cache: npm|cache-dependency-path|npm (?:ci|install)/);
});
