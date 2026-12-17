import {
  cleanSpotifyTitle,
  finiteNumber,
  highResolutionArtwork,
  normalizeComments,
  positiveNumber,
} from 'sh-shared';

export { cleanSpotifyTitle, finiteNumber, highResolutionArtwork, normalizeComments, positiveNumber };

export const DAY_MS = 86_400_000;
export const MINUTE_MS = 60_000;
export const EMPTY_DEPENDENCIES = Object.freeze({});
export const JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: 'json' });
export const PUBLIC_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
});

export const jsonResponse=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8'}});
export const jsonNoStoreResponse=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export const normalizeBearer=(value)=>String(value||'').replace(/^Bearer\s+/i,'').trim();

export function jwtExpiryMs(token){
  try{
    const part=String(token||'').split('.')[1];if(!part)return 0;
    const normalized=part.replace(/-/g,'+').replace(/_/g,'/');
    const padded=normalized.padEnd(Math.ceil(normalized.length/4)*4,'=');
    return Number(JSON.parse(atob(padded)).exp||0)*1000;
  }catch{return 0;}
}

export async function timedFetch(url,options,timeoutMs){
  return fetch(url,{...(options||{}),signal:AbortSignal.timeout(timeoutMs)});
}

export function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}

export function text(value) {
  if (value === null || value === undefined) return null;
  const parsed = String(value).trim();
  return parsed || null;
}

export function enabled(value) {
  return value === true || value === 1 || /^(1|true|yes|on)$/i.test(String(value || ''));
}

export function chunks(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

export function objectValue(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

export function enabledUnlessDisabled(value, fallback = true) {
  if (value == null || value === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

export function boundedText(value, maximum = 500) {
  const parsed = String(value ?? '').trim();
  return parsed ? parsed.slice(0, maximum) : null;
}

export function safePositiveIntegerOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function integerOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

export function safeIntegerOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function booleanCode(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value === 0 ? 0 : 1;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return 1;
  if (['false', '0', 'no', 'off', ''].includes(normalized)) return 0;
  return null;
}

export function nonNegativeInteger(value, fallback = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(parsed, maximum);
}

export async function getJson(r2, key) {
  if (typeof r2?.get !== 'function') return null;
  const stored = await r2.get(key);
  if (!stored) return null;
  try {
    if (typeof stored.json === 'function') return await stored.json();
    if (typeof stored.text === 'function') return JSON.parse(await stored.text());
  } catch {
    return null;
  }
  return null;
}

export function jstDate(now = Date.now()) {
  const date = new Date(Number(now) + 9 * 60 * 60_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function decodeHtml(value) {
  return String(value || '')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

export function nestedStrings(value, maxDepth, depth = 0) {
  if (depth > maxDepth || value === null || value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap((item) => nestedStrings(item, maxDepth, depth + 1));
  if (typeof value !== 'object') return [];
  return Object.values(value).flatMap((item) => nestedStrings(item, maxDepth, depth + 1));
}

export async function putJson(r2, key, value, metadata) {
  const body = JSON.stringify(value);
  const entries = metadata ? Object.entries(metadata) : [];
  await r2.put(key, body, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    ...(entries.length
      ? { customMetadata: Object.fromEntries(entries.map(([name, item]) => [name, String(item)])) }
      : {}),
  });
  return body.length;
}
