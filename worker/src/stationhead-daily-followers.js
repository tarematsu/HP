import {
  pagesR2ResponseKey,
  saveMaterializedR2Response,
} from './pages-response-r2.js';
import { stationheadFollowerMembership } from './stationhead-follower-membership.js';

const PROFILE_BASE = 'https://production1.stationhead.com/account/handle/';
const JST_OFFSET_MS = 9 * 60 * 60_000;
const DEFAULT_TIMEOUT_MS = 8_000;
const FOLLOWERS_READ_MODEL_KEY = 'followers';
const FOLLOWERS_READ_MODEL_CADENCE_SECONDS = 24 * 60 * 60;
const JSON_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=30, s-maxage=300, stale-while-revalidate=600',
});

export const STATIONHEAD_DAILY_FOLLOWER_HANDLES = Object.freeze([
  'sakuramankai',
  'sakuramankai2',
  'sakurazaka46jp',
  'nogizaka46smej',
]);

function nonNegativeInteger(value) {
  if (value == null || typeof value === 'boolean' || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function positiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizedHandle(value) {
  const handle = String(value || '').trim().toLowerCase();
  return handle && handle.length <= 128 ? handle : '';
}

function fixedHandleIndex(handle) {
  const index = STATIONHEAD_DAILY_FOLLOWER_HANDLES.indexOf(handle);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

function orderedHandles(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(normalizedHandle)
    .filter(Boolean))]
    .sort((a, b) => {
      const aFixed = fixedHandleIndex(a);
      const bFixed = fixedHandleIndex(b);
      if (aFixed !== bFixed) return aFixed - bFixed;
      return a.localeCompare(b);
    });
}

function followerMembership(handleValue, sourceMaskValue) {
  return stationheadFollowerMembership(handleValue, sourceMaskValue);
}

function followerMemberships(handles, sourceMasks = {}) {
  const memberships = {};
  for (const handle of handles) {
    const membership = followerMembership(handle, sourceMasks?.[handle]);
    if (membership) memberships[handle] = membership;
  }
  return memberships;
}

function findAccount(value, handle, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return null;
  if (!Array.isArray(value)) {
    const followers = nonNegativeInteger(value.followers);
    if (followers != null && normalizedHandle(value.handle) === handle) return value;
  }
  for (const child of Object.values(value)) {
    const found = findAccount(child, handle, depth + 1);
    if (found) return found;
  }
  return null;
}

function fallbackAccount(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return null;
  if (!Array.isArray(value) && nonNegativeInteger(value.followers) != null) return value;
  for (const child of Object.values(value)) {
    const found = fallbackAccount(child, depth + 1);
    if (found) return found;
  }
  return null;
}

function validDateKey(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === text;
}

function offsetDateKey(date, days) {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return new Date(parsed + days * 86_400_000).toISOString().slice(0, 10);
}

function normalizedFollowerRow(row, handles) {
  if (!validDateKey(row?.date)) return null;
  const normalized = { date: row.date };
  let values = 0;
  for (const handle of handles) {
    const followers = nonNegativeInteger(row?.[handle]);
    if (followers == null) continue;
    normalized[handle] = followers;
    values += 1;
  }
  return values ? normalized : null;
}

function normalizeFollowerRows(rows, handles) {
  const byDate = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const normalized = normalizedFollowerRow(row, handles);
    if (!normalized) continue;
    const previous = byDate.get(normalized.date) || { date: normalized.date };
    byDate.set(normalized.date, { ...previous, ...normalized });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function followerSummary(rows, handles, latestDate) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const latest = byDate.get(latestDate) || null;
  const previous = byDate.get(offsetDateKey(latestDate, -1));
  const previousWeek = byDate.get(offsetDateKey(latestDate, -7));
  return handles.map((handle) => {
    const followers = nonNegativeInteger(latest?.[handle]);
    const previousFollowers = nonNegativeInteger(previous?.[handle]);
    const previousWeekFollowers = nonNegativeInteger(previousWeek?.[handle]);
    return {
      handle,
      followers,
      previous_day_delta: followers != null && previousFollowers != null
        ? followers - previousFollowers
        : null,
      previous_week_delta: followers != null && previousWeekFollowers != null
        ? followers - previousWeekFollowers
        : null,
    };
  });
}

async function loadFollowerModel(r2) {
  if (typeof r2?.get !== 'function') throw new Error('PAGES_RESPONSE_R2 binding is unavailable');
  const key = pagesR2ResponseKey(FOLLOWERS_READ_MODEL_KEY);
  const object = key ? await r2.get(key) : null;
  if (!object) return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  try {
    const payload = await object.json();
    const handles = orderedHandles([
      ...STATIONHEAD_DAILY_FOLLOWER_HANDLES,
      ...(Array.isArray(payload?.handles) ? payload.handles : []),
    ]);
    return { handles, rows: normalizeFollowerRows(payload?.rows, handles), memberships: payload?.memberships || {} };
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'stationhead_followers_r2_history_invalid',
      error: String(error?.message || error).slice(0, 300),
    }));
    return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  }
}

export async function publishFollowerReadModel(
  r2,
  date,
  handles,
  followers,
  updatedAt,
  failures = [],
  sourceMasks = {},
) {
  const existing = await loadFollowerModel(r2);
  const allHandles = orderedHandles([...existing.handles, ...handles, ...Object.keys(followers)]);
  const rows = normalizeFollowerRows(existing.rows, allHandles);
  const previousToday = rows.find((row) => row.date === date) || { date };
  const next = normalizeFollowerRows([
    ...rows.filter((row) => row.date !== date),
    { ...previousToday, ...followers, date },
  ], allHandles);
  const body = JSON.stringify({
    ok: true,
    updated_at: updatedAt,
    latest_date: date,
    handles: allHandles,
    rows: next,
    accounts: followerSummary(next, allHandles, date),
    memberships: { ...existing.memberships, ...followerMemberships(allHandles, sourceMasks) },
    failures,
  });
  const saved = await saveMaterializedR2Response(
    r2,
    FOLLOWERS_READ_MODEL_KEY,
    body,
    200,
    JSON_HEADERS,
    updatedAt,
    FOLLOWERS_READ_MODEL_CADENCE_SECONDS,
  );
  if (!saved) throw new Error('followers R2 read model write failed');
  return next.length;
}

function bearer(value) {
  const token = String(value || '').trim();
  if (!token) return '';
  return /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
}

export function jstDateKey(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) throw new TypeError('timestamp must be finite');
  return new Date(value + JST_OFFSET_MS).toISOString().slice(0, 10);
}

export function followerProfileFromPayload(payload, expectedHandle) {
  const handle = normalizedHandle(expectedHandle);
  const account = findAccount(payload, handle) || fallbackAccount(payload);
  const followers = nonNegativeInteger(account?.followers);
  if (followers == null) throw new Error(`Stationhead followers missing for ${handle}`);
  const responseHandle = normalizedHandle(account?.handle);
  if (responseHandle && responseHandle !== handle) {
    throw new Error(`Stationhead profile handle mismatch: expected=${handle}, actual=${responseHandle}`);
  }
  return {
    handle,
    account_id: positiveInteger(account?.id ?? account?.account_id),
    followers,
  };
}

export async function fetchStationheadFollowerProfile(handle, options = {}) {
  const normalized = normalizedHandle(handle);
  if (!normalized) throw new Error('Stationhead handle is empty');
  const fetchFn = options.fetchFn || globalThis.fetch;
  if (typeof fetchFn !== 'function') throw new Error('fetch is unavailable');
  const session = options.session;
  if (!session?.auth_token || !session?.device_uid) throw new Error('Stationhead session is unavailable');
  const timeoutMs = Math.max(1_000, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);
  const response = await fetchFn(`${PROFILE_BASE}${encodeURIComponent(normalized)}`, {
    headers: {
      accept: 'application/json, text/plain, */*',
      'accept-language': 'ja,en-US;q=0.9,en;q=0.8',
      'app-platform': 'web',
      'app-version': String(options.appVersion || '1.0.0'),
      origin: 'https://www.stationhead.com',
      referer: 'https://www.stationhead.com/',
      'sth-device-uid': String(session.device_uid),
      authorization: bearer(session.auth_token),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Stationhead profile request failed for ${normalized}: ${response.status}`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Stationhead profile JSON failed for ${normalized}: ${String(error?.message || error)}`);
  }
  return followerProfileFromPayload(payload, normalized);
}

