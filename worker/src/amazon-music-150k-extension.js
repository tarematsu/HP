import { AMAZON_MUSIC_DEEP_STATE_KEY } from './amazon-music-rank-monitor.js';

export const AMAZON_MUSIC_DEEP_BASE_RANK = 100_000;
export const AMAZON_MUSIC_DEEP_TARGET_RANK = 150_000;
export const AMAZON_MUSIC_150K_EXTENSION_STATE_KEY = 'amazon-music/rank-monitor/deep-150k-extension.json';

function text(value) {
  if (value === null || value === undefined) return null;
  const parsed = String(value).trim();
  return parsed || null;
}

function integer(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

async function getJson(r2, key) {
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

async function putJson(r2, key, value) {
  await r2.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });
}

export function amazon150kExtensionPlan(deepState, extensionState = null) {
  const cycle = Math.max(1, integer(deepState?.cycle) || 1);
  const scanned = Math.max(0, integer(deepState?.scanned_tracks) || 0);
  if (!deepState || !deepState.complete || scanned < AMAZON_MUSIC_DEEP_BASE_RANK) {
    return { eligible: false, reason: 'base-scan-not-complete' };
  }
  if (scanned >= AMAZON_MUSIC_DEEP_TARGET_RANK) {
    return { eligible: false, reason: 'target-already-complete' };
  }
  const sameCycle = integer(extensionState?.cycle) === cycle;
  const armed = sameCycle && extensionState?.status === 'armed';
  const active = sameCycle && ['seeking', 'collecting'].includes(String(extensionState?.status || ''));
  if (active) {
    return {
      eligible: true,
      cycle,
      status: extensionState.status,
      seek_scanned_tracks: Math.max(0, integer(extensionState?.seek_scanned_tracks) || 0),
      seek_next_url: text(extensionState?.seek_next_url),
      scanned_tracks: Math.max(AMAZON_MUSIC_DEEP_BASE_RANK, integer(extensionState?.scanned_tracks) || AMAZON_MUSIC_DEEP_BASE_RANK),
      next_url: text(extensionState?.next_url),
    };
  }
  if (armed) {
    return {
      eligible: true,
      cycle,
      status: 'seeking',
      seek_scanned_tracks: Math.max(0, integer(extensionState?.seek_scanned_tracks) || 0),
      seek_next_url: text(extensionState?.seek_next_url),
      scanned_tracks: AMAZON_MUSIC_DEEP_BASE_RANK,
      next_url: null,
    };
  }
  const direct = text(deepState?.next_url);
  return {
    eligible: true,
    cycle,
    status: direct ? 'collecting' : 'seeking',
    seek_scanned_tracks: direct ? AMAZON_MUSIC_DEEP_BASE_RANK : 0,
    seek_next_url: direct,
    scanned_tracks: AMAZON_MUSIC_DEEP_BASE_RANK,
    next_url: direct,
  };
}

export async function captureAmazon150kBoundaryCheckpoint(env, observedAt = Date.now()) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) return { boundary_checkpoint_captured: false };
  const deepState = await getJson(r2, AMAZON_MUSIC_DEEP_STATE_KEY);
  const scanned = Math.max(0, integer(deepState?.scanned_tracks) || 0);
  const nextUrl = text(deepState?.next_url);
  if (!deepState || deepState.complete || scanned <= 0 || scanned >= AMAZON_MUSIC_DEEP_BASE_RANK || !nextUrl) {
    return { boundary_checkpoint_captured: false };
  }
  const existing = await getJson(r2, AMAZON_MUSIC_150K_EXTENSION_STATE_KEY);
  if (integer(existing?.cycle) === integer(deepState?.cycle)
    && ['seeking', 'collecting'].includes(String(existing?.status || ''))) {
    return { boundary_checkpoint_captured: false };
  }
  await putJson(r2, AMAZON_MUSIC_150K_EXTENSION_STATE_KEY, {
    version: 1,
    status: 'armed',
    observed_at: observedAt,
    cycle: Math.max(1, integer(deepState?.cycle) || 1),
    base_rank: AMAZON_MUSIC_DEEP_BASE_RANK,
    target_rank: AMAZON_MUSIC_DEEP_TARGET_RANK,
    seek_scanned_tracks: scanned,
    seek_next_url: nextUrl,
  });
  return {
    boundary_checkpoint_captured: true,
    boundary_checkpoint_rank: scanned,
  };
}

