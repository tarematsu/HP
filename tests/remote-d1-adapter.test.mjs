import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  bindD1Sql,
  createWranglerRemoteD1,
  parseWranglerD1Json,
  transientWranglerD1Failure,
  wranglerD1Results,
} from '../worker/scripts/remote-d1-adapter.mjs';

const workerRoot = fileURLToPath(new URL('../worker/', import.meta.url));

const resultJson = (entries) => JSON.stringify(entries);

test('numbered D1 placeholders preserve indexes and repeated bindings', () => {
  assert.equal(
    bindD1Sql('SELECT ?1 AS first,?2 AS second,?1 AS repeated', [10, 20]),
    'SELECT 10 AS first,20 AS second,10 AS repeated',
  );
  assert.equal(
    bindD1Sql('SELECT ? AS first,? AS second', ['a', 'b']),
    "SELECT 'a' AS first,'b' AS second",
  );
});

test('D1 binding ignores question marks inside strings, identifiers, and comments', () => {
  const sql = "SELECT '?' AS literal,\"?\" AS identifier,?1 AS value -- ?\n/* ? */";
  assert.equal(
    bindD1Sql(sql, ['bound']),
    "SELECT '?' AS literal,\"?\" AS identifier,'bound' AS value -- ?\n/* ? */",
  );
});

test('Wrangler JSON parsing skips banners and preserves result metadata', () => {
  const output = `warning [retry]\n${resultJson([{
    success: true,
    results: [{ value: 1 }],
    meta: { changes: 7, rows_read: 3 },
  }])}`;
  assert.deepEqual(parseWranglerD1Json(output), [{
    success: true,
    results: [{ value: 1 }],
    meta: { changes: 7, rows_read: 3 },
  }]);
  assert.deepEqual(wranglerD1Results(output), [{
    success: true,
    results: [{ value: 1 }],
    meta: { changes: 7, rows_read: 3 },
  }]);
});

test('remote D1 run returns Wrangler meta.changes', async () => {
  const calls = [];
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    execFileSync(_command, args) {
      calls.push(args);
      return resultJson([{ success: true, results: [], meta: { changes: 9 } }]);
    },
  });
  const result = await db.prepare('UPDATE items SET value=?1 WHERE id=?2').bind('next', 5).run();
  assert.equal(result.meta.changes, 9);
  assert.match(calls[0].at(-1), /value='next' WHERE id=5/);
});

test('remote D1 sends large statements through a temporary file instead of argv', async () => {
  let filePath = null;
  let fileContents = null;
  let capturedArgs = null;
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    maxCommandBytes: 32,
    execFileSync(_command, args) {
      capturedArgs = args;
      const fileIndex = args.indexOf('--file');
      assert.ok(fileIndex >= 0);
      filePath = args[fileIndex + 1];
      fileContents = readFileSync(filePath, 'utf8');
      return resultJson([{ success: true, results: [], meta: { changes: 1 } }]);
    },
  });

  const payload = 'x'.repeat(256);
  const result = await db.prepare('INSERT INTO payloads(value) VALUES(?1)').bind(payload).run();
  assert.equal(result.meta.changes, 1);
  assert.equal(capturedArgs.includes('--command'), false);
  assert.equal(capturedArgs.includes('--file'), true);
  assert.match(fileContents, /INSERT INTO payloads\(value\) VALUES\('x{256}'\);/);
  assert.equal(existsSync(filePath), false);
});

test('remote D1 script sends many bounded statements through one SQL file', async () => {
  let filePath = null;
  let fileContents = null;
  let calls = 0;
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    maxFileStatementBytes: 90_000,
    execFileSync(_command, args) {
      calls += 1;
      assert.equal(args.includes('--command'), false);
      const fileIndex = args.indexOf('--file');
      assert.ok(fileIndex >= 0);
      filePath = args[fileIndex + 1];
      fileContents = readFileSync(filePath, 'utf8');
      return resultJson([{ success: true, results: [], meta: { changes: 3 } }]);
    },
  });

  const result = await db.script([
    db.prepare('INSERT INTO chunks(id,payload) VALUES(?1,?2)').bind(1, 'a'.repeat(40_000)),
    db.prepare('INSERT INTO chunks(id,payload) VALUES(?1,?2)').bind(2, "b'b".repeat(10_000)),
    db.prepare('UPDATE model SET generation_id=?1 WHERE id=1').bind('generation-1'),
  ]);
  assert.equal(result.meta.changes, 3);
  assert.equal(calls, 1);
  assert.match(fileContents, /INSERT INTO chunks\(id,payload\) VALUES\(1,'a+/);
  assert.match(fileContents, /INSERT INTO chunks\(id,payload\) VALUES\(2,'b''bb''b/);
  assert.match(fileContents, /UPDATE model SET generation_id='generation-1' WHERE id=1;/);
  assert.equal(existsSync(filePath), false);
});

test('remote D1 rejects any individual file statement above the safety ceiling', async () => {
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    maxCommandBytes: 32,
    maxFileStatementBytes: 1000,
    execFileSync() {
      throw new Error('oversized statement must be rejected before Wrangler');
    },
  });
  await assert.rejects(
    db.script([db.prepare('INSERT INTO payloads(value) VALUES(?1)').bind('x'.repeat(1200))]),
    /remote D1 statement is \d+ bytes; limit is 1000/,
  );
});

test('remote D1 retries Cloudflare code 7500 and preserves exponential delays', async () => {
  let attempts = 0;
  const delays = [];
  const transient = new Error('command failed');
  transient.stdout = JSON.stringify({ error: { code: 7500, notes: [{ text: 'internal error; reference = e_test' }] } });
  assert.equal(transientWranglerD1Failure(transient), true);

  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    maxRetries: 2,
    retryDelayMs: 100,
    sleepSync(milliseconds) { delays.push(milliseconds); },
    execFileSync() {
      attempts += 1;
      if (attempts < 3) throw transient;
      return resultJson([{ success: true, results: [{ value: 1 }], meta: {} }]);
    },
  });

  assert.deepEqual(await db.prepare('SELECT 1 AS value').all(), {
    success: true,
    results: [{ value: 1 }],
    meta: {},
  });
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [100, 200]);
});

test('remote D1 permanent failures are not retried and preserve Wrangler stderr', async () => {
  let attempts = 0;
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    execFileSync() {
      attempts += 1;
      const error = new Error('command failed');
      error.stderr = 'D1_ERROR: missing table sh_example';
      throw error;
    },
  });
  await assert.rejects(
    db.prepare('SELECT * FROM sh_example').all(),
    /Wrangler D1 execute failed for test-db: D1_ERROR: missing table sh_example/,
  );
  assert.equal(attempts, 1);
});

test('remote D1 batch uses command JSON output and returns per-statement metadata', async () => {
  const calls = [];
  const db = createWranglerRemoteD1({
    database: 'test-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    execFileSync(_command, args) {
      calls.push(args);
      return resultJson([
        { success: true, results: [], meta: { changes: 5000 } },
        { success: true, results: [], meta: { changes: 12 } },
      ]);
    },
  });
  const results = await db.batch([
    db.prepare('DELETE FROM first_table WHERE observed_at<?1').bind(100),
    db.prepare('DELETE FROM second_table WHERE observed_at<?1').bind(100),
  ]);
  assert.deepEqual(results.map(({ meta }) => meta.changes), [5000, 12]);
  assert.equal(calls[0].includes('--json'), true);
  assert.equal(calls[0].includes('--command'), true);
  assert.equal(calls[0].includes('--file'), false);
  const command = calls[0][calls[0].indexOf('--command') + 1];
  assert.match(command, /DELETE FROM first_table WHERE observed_at<100;/);
  assert.match(command, /DELETE FROM second_table WHERE observed_at<100;/);
});

test('remote D1 defaults to the worker root and its Wrangler script', async () => {
  const calls = [];
  const db = createWranglerRemoteD1({
    database: 'test-db',
    execFileSync(_command, args, options) {
      calls.push({ args, options });
      return resultJson([{ success: true, results: [{ value: 1 }], meta: {} }]);
    },
  });
  assert.deepEqual(await db.prepare('SELECT 1 AS value').all(), {
    success: true,
    results: [{ value: 1 }],
    meta: {},
  });
  assert.equal(calls[0].options.cwd.replace(/\/$/, ''), workerRoot.replace(/\/$/, ''));
  assert.match(calls[0].args[0], /worker\/node_modules\/wrangler\/bin\/wrangler\.js$/);
});

test('remote D1 metering accumulates per-database counters and reports onMeta', async () => {
  const counters = {};
  const observed = [];
  const warnings = [];
  const metas = [
    { rows_read: 120, rows_written: 3, changes: 2 },
    { rows_read: 60_001, rows_written: 0, changes: 0 },
  ];
  const db = createWranglerRemoteD1({
    database: 'metered-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    counters,
    onMeta: (entry) => observed.push(entry),
    logger: { warn: (line) => warnings.push(JSON.parse(line)) },
    execFileSync(_command, args) {
      if (args.includes('--file')) {
        return resultJson([{ success: true, results: [], meta: { rows_read: 9, rows_written: 1, changes: 1 } }]);
      }
      const command = args[args.indexOf('--command') + 1];
      if (command.includes('batch_a')) {
        return resultJson([
          { success: true, results: [], meta: { rows_read: 5, rows_written: 7, changes: 7 } },
          { success: true, results: [], meta: { rows_read: 1, rows_written: 0, changes: 0 } },
        ]);
      }
      return resultJson([{ success: true, results: [{ value: 1 }], meta: metas.shift() }]);
    },
  });
  assert.equal(db.database, 'metered-db');
  assert.equal(db.counters, counters);
  await db.prepare('SELECT * FROM items WHERE id=?1').bind(1).all();
  await db.prepare("SELECT * FROM secrets WHERE token='hunter2' AND n=42").all();
  await db.batch([
    db.prepare('UPDATE batch_a SET value=1'),
    db.prepare('SELECT value FROM batch_b'),
  ]);
  await db.script([
    db.prepare('INSERT INTO chunks(id) VALUES(1)'),
    db.prepare('INSERT INTO chunks(id) VALUES(2)'),
  ]);

  assert.deepEqual(counters, {
    statements: 6,
    rows_read: 120 + 60_001 + 5 + 1 + 9,
    rows_written: 3 + 0 + 7 + 0 + 1,
    changes: 2 + 0 + 7 + 0 + 1,
    // Script aggregate (9 over 2 statements) is not a single-statement read.
    max_single_rows_read: 60_001,
  });
  assert.deepEqual(observed.map(({ kind, statement_count }) => [kind, statement_count]), [
    ['statement', 1], ['statement', 1], ['batch', 1], ['batch', 1], ['script', 2],
  ]);
  assert.equal(observed.at(-1).counters.rows_read, counters.rows_read);
  // Only the >50k statement warns, with a literal-free fingerprint.
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].event, 'remote_d1_large_rows_read');
  assert.equal(warnings[0].database, 'metered-db');
  assert.equal(warnings[0].rows_read, 60_001);
  assert.match(warnings[0].sql_fingerprint, /^[0-9a-f]{16}$/);
  assert.doesNotMatch(JSON.stringify(warnings), /hunter2|secrets/);
});

test('remote D1 metering is observe-only when callbacks or logging fail', async () => {
  const db = createWranglerRemoteD1({
    database: 'metered-db',
    cwd: workerRoot,
    wranglerScript: '/tmp/wrangler.js',
    onMeta() { throw new Error('observer failed'); },
    logger: { warn() { throw new Error('logger failed'); } },
    execFileSync() {
      return resultJson([{ success: true, results: [], meta: { rows_read: 999_999 } }]);
    },
  });
  const result = await db.prepare('SELECT * FROM huge_table').run();
  assert.equal(result.meta.rows_read, 999_999);
  assert.equal(db.counters.max_single_rows_read, 999_999);
});
