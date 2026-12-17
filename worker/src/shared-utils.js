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

export async function putJson(r2, key, value) {
  await r2.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });
}
