import { execFileSync as defaultExecFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 1_000;
const DEFAULT_MAX_COMMAND_BYTES = 64 * 1024;
const DEFAULT_MAX_FILE_STATEMENT_BYTES = 90_000;
export const DEFAULT_D1_WARN_ROWS_READ = 50_000;

// Observe-only D1 metering: cumulative counters per adapter (one database).
// No caps or behavior changes; callers may pass `counters` to own the object
// and/or `onMeta` to observe each successful result's metadata.
export function createD1MeteringCounters() {
  return {
    statements: 0,
    rows_read: 0,
    rows_written: 0,
    changes: 0,
    max_single_rows_read: 0,
  };
}

function normalizeCounters(counters) {
  const target = counters && typeof counters === 'object' ? counters : {};
  for (const [key, fallback] of Object.entries(createD1MeteringCounters())) {
    const value = Number(target[key]);
    target[key] = Number.isFinite(value) && value > 0 ? value : fallback;
  }
  return target;
}

function metaCount(meta, key) {
  const value = Number(meta?.[key]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// Fingerprint of the SQL shape only: comments, string/blob literals, and
// numbers are stripped before hashing, so logs never carry literal values.
export function sqlFingerprint(sql) {
  const shape = String(sql ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\b[xX]'(?:[^']|'')*'/g, '?')
    .replace(/'(?:[^']|'')*'/g, '?')
    .replace(/\b\d+(?:\.\d+)?\b/g, '?')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return createHash('sha256').update(shape).digest('hex').slice(0, 16);
}

function jsonStartIndexes(text) {
  const indexes = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '[' || text[index] === '{') indexes.push(index);
  }
  return indexes;
}

export function parseWranglerD1Json(output) {
  const text = String(output || '').trim();
  if (!text) throw new Error('Wrangler returned an empty D1 response');
  for (const index of jsonStartIndexes(text)) {
    try {
      return JSON.parse(text.slice(index));
    } catch {
      // Wrangler may print a banner or warning before its JSON payload.
    }
  }
  throw new Error(`Wrangler did not return valid D1 JSON: ${text.slice(0, 500)}`);
}

function appendResultEntries(value, entries) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) appendResultEntries(item, entries);
    return;
  }
  if (Array.isArray(value.result)) {
    for (const item of value.result) appendResultEntries(item, entries);
    return;
  }
  if (value.result && typeof value.result === 'object'
      && (Array.isArray(value.result.results) || value.result.meta || 'success' in value.result)) {
    appendResultEntries(value.result, entries);
    return;
  }
  if (Array.isArray(value.results) || value.meta || 'success' in value) entries.push(value);
}

export function wranglerD1Results(output) {
  const entries = [];
  appendResultEntries(parseWranglerD1Json(output), entries);
  return entries.map((entry) => ({
    success: entry.success !== false,
    results: Array.isArray(entry.results) ? entry.results : [],
    meta: entry.meta && typeof entry.meta === 'object' ? entry.meta : {},
  }));
}

function sqlValue(value) {
  if (value == null) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('D1 binding must be a finite number');
    return String(value);
  }
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (value instanceof Uint8Array) return `X'${Buffer.from(value).toString('hex')}'`;
  return `'${String(value).replaceAll('\u0000', '').replaceAll("'", "''")}'`;
}

export function bindD1Sql(sql, bindings = []) {
  const source = String(sql);
  let output = '';
  let state = 'normal';
  let nextAnonymousIndex = 0;
  let maximumIndex = -1;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (state === 'normal') {
      if (char === "'") state = 'single';
      else if (char === '"') state = 'double';
      else if (char === '`') state = 'backtick';
      else if (char === '[') state = 'bracket';
      else if (char === '-' && next === '-') state = 'line-comment';
      else if (char === '/' && next === '*') state = 'block-comment';
      else if (char === '?') {
        let end = index + 1;
        while (/\d/.test(source[end] || '')) end += 1;
        const digits = source.slice(index + 1, end);
        const bindingIndex = digits
          ? Number(digits) - 1
          : nextAnonymousIndex;
        if (digits) nextAnonymousIndex = Math.max(nextAnonymousIndex, bindingIndex + 1);
        else nextAnonymousIndex += 1;
        if (!Number.isSafeInteger(bindingIndex) || bindingIndex < 0 || bindingIndex >= bindings.length) {
          throw new Error(`remote D1 binding index ${bindingIndex + 1} is unavailable`);
        }
        maximumIndex = Math.max(maximumIndex, bindingIndex);
        output += sqlValue(bindings[bindingIndex]);
        index = end - 1;
        continue;
      }
      output += char;
      if ((char === '-' && next === '-') || (char === '/' && next === '*')) {
        output += next;
        index += 1;
      }
      continue;
    }

    output += char;
    if (state === 'single' && char === "'") {
      if (next === "'") {
        output += next;
        index += 1;
      } else state = 'normal';
    } else if (state === 'double' && char === '"') {
      if (next === '"') {
        output += next;
        index += 1;
      } else state = 'normal';
    } else if (state === 'backtick' && char === '`') {
      if (next === '`') {
        output += next;
        index += 1;
      } else state = 'normal';
    } else if (state === 'bracket' && char === ']') {
      state = 'normal';
    } else if (state === 'line-comment' && char === '\n') {
      state = 'normal';
    } else if (state === 'block-comment' && char === '*' && next === '/') {
      output += next;
      index += 1;
      state = 'normal';
    }
  }

  if (maximumIndex + 1 !== bindings.length) {
    throw new Error(`remote D1 binding count mismatch: SQL references ${maximumIndex + 1}, received ${bindings.length}`);
  }
  return output;
}

function statementResult(output) {
  const results = wranglerD1Results(output);
  if (results.length !== 1) {
    throw new Error(`Wrangler returned ${results.length} D1 results for one statement`);
  }
  if (!results[0].success) throw new Error('Wrangler reported an unsuccessful D1 statement');
  return results[0];
}

function scriptResult(output) {
  const results = wranglerD1Results(output);
  if (!results.length) throw new Error('Wrangler returned no D1 result for SQL file');
  if (results.some((result) => !result.success)) {
    throw new Error('Wrangler reported an unsuccessful D1 file statement');
  }
  return results.at(-1);
}

function commandFailureDetail(error) {
  const stderr = String(error?.stderr || '').trim();
  const stdout = String(error?.stdout || '').trim();
  return stderr || stdout || String(error?.message || error || '').trim();
}

export function transientWranglerD1Failure(error) {
  const detail = commandFailureDetail(error);
  return /["']?code["']?\s*:\s*7500\b/i.test(detail)
    || /internal error; reference\s*=/i.test(detail)
    || /\b(?:ECONNRESET|ETIMEDOUT|EAI_AGAIN)\b|socket hang up|fetch failed/i.test(detail);
}

function defaultSleepSync(milliseconds) {
  if (!(milliseconds > 0)) return;
  const state = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(state, 0, 0, milliseconds);
}

function renderPreparedStatement(item) {
  if (!item || typeof item.__sql !== 'string' || !Array.isArray(item.__bindings)) {
    throw new TypeError('remote D1 received an incompatible prepared statement');
  }
  return `${bindD1Sql(item.__sql, item.__bindings).replace(/;+\s*$/, '')};`;
}

const DEFAULT_CWD = join(import.meta.dirname, '..');

export function createWranglerRemoteD1({
  database,
  cwd = DEFAULT_CWD,
  wranglerScript = join(cwd, 'node_modules/wrangler/bin/wrangler.js'),
  execFileSync = defaultExecFileSync,
  maxRetries = DEFAULT_MAX_RETRIES,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  maxCommandBytes = DEFAULT_MAX_COMMAND_BYTES,
  maxFileStatementBytes = DEFAULT_MAX_FILE_STATEMENT_BYTES,
  sleepSync = defaultSleepSync,
  onMeta = null,
  counters = null,
  warnRowsReadThreshold = DEFAULT_D1_WARN_ROWS_READ,
  logger = console,
}) {
  if (!String(database || '').trim()) throw new Error('remote D1 database name is required');
  if (!String(cwd || '').trim()) throw new Error('remote D1 working directory is required');
  if (!String(wranglerScript || '').trim()) throw new Error('Wrangler script path is required');
  const retryCount = Math.max(0, Math.min(5, Math.trunc(Number(maxRetries)) || 0));
  const baseRetryDelayMs = Math.max(0, Math.min(30_000, Math.trunc(Number(retryDelayMs)) || 0));
  const commandByteLimit = Math.max(1, Math.trunc(Number(maxCommandBytes)) || DEFAULT_MAX_COMMAND_BYTES);
  const fileStatementByteLimit = Math.max(
    commandByteLimit,
    Math.trunc(Number(maxFileStatementBytes)) || DEFAULT_MAX_FILE_STATEMENT_BYTES,
  );

  const metering = normalizeCounters(counters);
  const warnThreshold = Number(warnRowsReadThreshold);
  const warnLimit = Number.isFinite(warnThreshold) && warnThreshold > 0
    ? warnThreshold
    : DEFAULT_D1_WARN_ROWS_READ;

  // Records one successful result. `statementCount` exceeds 1 only for
  // script(), whose --file result metadata is an aggregate over the file;
  // its rows_read is then not attributed to max_single_rows_read.
  const recordMeta = ({ kind, sql, statementCount = 1, meta = {} }) => {
    const rowsRead = metaCount(meta, 'rows_read');
    const rowsWritten = metaCount(meta, 'rows_written');
    const changes = metaCount(meta, 'changes');
    metering.statements += statementCount;
    metering.rows_read += rowsRead;
    metering.rows_written += rowsWritten;
    metering.changes += changes;
    if (statementCount === 1) {
      metering.max_single_rows_read = Math.max(metering.max_single_rows_read, rowsRead);
    }
    const fingerprint = sqlFingerprint(sql);
    if (rowsRead > warnLimit) {
      try {
        logger?.warn?.(JSON.stringify({
          event: 'remote_d1_large_rows_read',
          database,
          kind,
          statement_count: statementCount,
          rows_read: rowsRead,
          rows_written: rowsWritten,
          changes,
          warn_threshold_rows_read: warnLimit,
          sql_fingerprint: fingerprint,
        }));
      } catch { /* observe-only: logging must not fail the statement */ }
    }
    if (typeof onMeta === 'function') {
      try {
        onMeta({
          database,
          kind,
          statement_count: statementCount,
          rows_read: rowsRead,
          rows_written: rowsWritten,
          changes,
          sql_fingerprint: fingerprint,
          counters: { ...metering },
        });
      } catch { /* observe-only: callbacks must not fail the statement */ }
    }
  };

  const execute = (tail) => {
    for (let attempt = 0; attempt <= retryCount; attempt += 1) {
      try {
        return execFileSync(process.execPath, [
          wranglerScript,
          'd1', 'execute', database,
          '--remote', '--yes', '--json',
          ...tail,
        ], {
          cwd,
          env: process.env,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (error) {
        if (attempt < retryCount && transientWranglerD1Failure(error)) {
          sleepSync(baseRetryDelayMs * (2 ** attempt));
          continue;
        }
        const detail = commandFailureDetail(error).slice(0, 4000);
        const wrapped = new Error(`Wrangler D1 execute failed for ${database}${detail ? `: ${detail}` : ''}`);
        wrapped.cause = error;
        throw wrapped;
      }
    }
    throw new Error(`Wrangler D1 execute exhausted retries for ${database}`);
  };

  const executeFile = (sqlText) => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'wrangler-d1-'));
    const sqlFile = join(temporaryDirectory, 'statement.sql');
    try {
      writeFileSync(sqlFile, sqlText, 'utf8');
      return execute(['--file', sqlFile]);
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  };

  const ensureStatementSize = (renderedSql) => {
    const bytes = Buffer.byteLength(renderedSql, 'utf8');
    if (bytes > fileStatementByteLimit) {
      throw new Error(`remote D1 statement is ${bytes} bytes; limit is ${fileStatementByteLimit}`);
    }
  };

  const executeStatement = (renderedSql) => {
    ensureStatementSize(renderedSql);
    if (Buffer.byteLength(renderedSql, 'utf8') <= commandByteLimit) {
      return execute(['--command', renderedSql]);
    }
    return executeFile(`${renderedSql.replace(/;+\s*$/, '')};\n`);
  };

  const createStatement = (sql, bindings = []) => ({
    __sql: String(sql),
    __bindings: bindings,
    bind(...values) { return createStatement(sql, values); },
    async all() {
      const result = statementResult(executeStatement(bindD1Sql(sql, bindings)));
      recordMeta({ kind: 'statement', sql, meta: result.meta });
      return result;
    },
    async first(columnName) {
      const result = statementResult(executeStatement(bindD1Sql(sql, bindings)));
      recordMeta({ kind: 'statement', sql, meta: result.meta });
      const row = result.results[0] || null;
      return columnName == null ? row : row?.[columnName] ?? null;
    },
    async run() {
      const result = statementResult(executeStatement(bindD1Sql(sql, bindings)));
      recordMeta({ kind: 'statement', sql, meta: result.meta });
      return result;
    },
  });

  return {
    database,
    counters: metering,
    prepare(sql) { return createStatement(sql); },
    async script(statements = []) {
      if (!statements.length) return { success: true, results: [], meta: {} };
      const rendered = statements.map(renderPreparedStatement);
      for (const statement of rendered) ensureStatementSize(statement);
      const result = scriptResult(executeFile(`${rendered.join('\n')}\n`));
      recordMeta({
        kind: 'script',
        sql: statements.map((item) => item.__sql).join(';\n'),
        statementCount: statements.length,
        meta: result.meta,
      });
      return result;
    },
    async batch(statements = []) {
      if (!statements.length) return [];
      const rendered = statements.map(renderPreparedStatement);
      // Remote --file uses D1 import and returns aggregate result metadata. A multi-query
      // --command preserves the per-statement results expected by the D1 batch API.
      const joined = rendered.join('\n');
      if (Buffer.byteLength(joined, 'utf8') > commandByteLimit) {
        throw new Error('remote D1 batch exceeds command size; use script() for large write-only batches');
      }
      const results = wranglerD1Results(execute(['--command', joined]));
      if (results.length !== statements.length) {
        throw new Error(`Wrangler returned ${results.length} D1 results for ${statements.length} statements`);
      }
      if (results.some((result) => !result.success)) {
        throw new Error('Wrangler reported an unsuccessful D1 batch statement');
      }
      results.forEach((result, index) => {
        recordMeta({ kind: 'batch', sql: statements[index].__sql, meta: result.meta });
      });
      return results;
    },
  };
}
