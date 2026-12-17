import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { resolveConfiguredD1DatabaseId } from './cloudflare-d1-database-resolver.mjs';

export const FREE_READ_ROWS_PER_DAY = 5_000_000;
export const FREE_WRITE_ROWS_PER_DAY = 100_000;
export const TARGET_RATIO = 1;

const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';

export function requireCloudflareCredentials(env = process.env) {
  const token = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (!token || !accountId) {
    throw new Error('CLOUDFLARE_API_TOKEN and resolved CLOUDFLARE_ACCOUNT_ID are required');
  }
  return { token, accountId };
}

export function numeric(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

export function percentage(value, limit) {
  return limit > 0 ? (value / limit) * 100 : 0;
}

export function emptyUsage(extra = {}) {
  return { ...extra, rowsRead: 0, rowsWritten: 0, readQueries: 0, writeQueries: 0 };
}

export function addUsage(target, source) {
  target.rowsRead += numeric(source.rowsRead);
  target.rowsWritten += numeric(source.rowsWritten);
  target.readQueries += numeric(source.readQueries);
  target.writeQueries += numeric(source.writeQueries);
}

export async function fetchD1AnalyticsGroups({ token, query, variables, fetchImpl = globalThis.fetch }) {
  const response = await fetchImpl(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Cloudflare returned non-JSON (${response.status}): ${text.slice(0, 500)}`);
  }
  if (!response.ok || body?.errors?.length) {
    throw new Error(`Cloudflare GraphQL failed (${response.status}): ${JSON.stringify(body?.errors || body).slice(0, 1200)}`);
  }
  const accounts = body?.data?.viewer?.accounts || [];
  if (accounts.length !== 1) throw new Error(`Expected one GraphQL account row, got ${accounts.length}`);
  return accounts[0].d1AnalyticsAdaptiveGroups || [];
}

export async function referencedD1Databases({ token, accountId, workerDir = path.resolve('worker') }) {
  const files = (await readdir(workerDir)).filter((name) => /^wrangler.*\.jsonc$/.test(name));
  const databases = new Map();
  const pattern = /"database_name"\s*:\s*"([^"]+)"[\s\S]{0,300}?"database_id"\s*:\s*"([^"]+)"/g;
  for (const file of files) {
    const text = await readFile(path.join(workerDir, file), 'utf8');
    for (const match of text.matchAll(pattern)) {
      const [, name, configuredId] = match;
      const id = await resolveConfiguredD1DatabaseId({
        databaseId: configuredId,
        databaseName: name,
        token,
        accountId,
      });
      const current = databases.get(id) || { id, name, configs: [] };
      if (current.name !== name) {
        throw new Error(`D1 database ID ${id} maps to conflicting names ${current.name} and ${name}`);
      }
      current.configs.push(file);
      databases.set(id, current);
    }
  }
  if (!databases.size) throw new Error('No D1 databases found in worker/wrangler*.jsonc');
  return databases;
}
