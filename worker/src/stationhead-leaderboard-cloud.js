import { readAuthState } from './auth-state.js';
import { API_BASE } from './collector-config.js';
import { stationheadGuestHeaders } from './stationhead-guest-session.js';

// Cloud-side weekly leaderboard collection. The device DOM snapshot path
// (HomePanel native capture -> R2 -> queue) stops whenever the tablet
// browser is signed out, so the scheduled worker now fetches
// /weeklyLeaderboard directly with the collector's existing Stationhead
// auth state (OTHER_DB sh_worker_collector_state, refreshed by the
// collectors). Guest sessions are rejected by this endpoint
// (audience: RealUser), hence the real-account token reuse.
// The result is shaped as the same artifact the device path produces, so
// import/materialize/publish stay unchanged. D1 cost: one indexed
// single-row auth read per refresh; no writes here.

const LEADERBOARD_URL = `${API_BASE}/weeklyLeaderboard`;
const MAX_ACCOUNTS = 100;

function metric(account, keys) {
  for (const key of keys) {
    const value = account?.[key] ?? account?.station?.[key];
    const parsed = Number(value);
    if (value != null && Number.isFinite(parsed) && parsed >= 0) return Math.round(parsed);
  }
  return null;
}

export function leaderboardRankingFromAccounts(accounts) {
  if (!Array.isArray(accounts)) return [];
  const ranking = [];
  const seen = new Set();
  for (const account of accounts) {
    const handle = String(account?.handle ?? account?.station?.handle ?? '').trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(handle) || seen.has(handle.toLowerCase())) continue;
    seen.add(handle.toLowerCase());
    ranking.push({
      rank: ranking.length + 1,
      username: handle,
      streams: metric(account, ['streams', 'listens', 'plays', 'total_listens', 'weekly_streams', 'stream_count']),
      days: metric(account, ['days', 'day_count', 'active_days', 'streak_days']),
    });
    if (ranking.length >= MAX_ACCOUNTS) break;
  }
  return ranking;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function fetchStationheadLeaderboardArtifact(env, now = Date.now(), dependencies = {}) {
  const readState = dependencies.readAuthState || readAuthState;
  const fetchImpl = dependencies.fetchImpl || fetch;
  // /weeklyLeaderboard requires a real (non-guest) account. A one-time
  // seeded SH_AUTH_TOKEN/SH_DEVICE_UID secret takes precedence; otherwise
  // the collector auth state row is used. The token is refreshed through
  // /web/token on every run so a seeded real session stays alive in cloud.
  const stateId = String(env.SAKURAZAKA_AUTH_STATE_ID || 'sakurazaka46jp').trim().toLowerCase();
  let state = env.SH_AUTH_TOKEN && env.SH_DEVICE_UID
    ? { authToken: env.SH_AUTH_TOKEN, deviceUid: env.SH_DEVICE_UID }
    : await readState({ ...env, DB: env.OTHER_DB }, stateId);
  if (!state?.authToken || !state?.deviceUid) throw new Error('stationhead auth state unavailable for leaderboard');
  const refresh = await fetchImpl(`${API_BASE}/web/token`, {
    method: 'POST',
    headers: stationheadGuestHeaders(
      { authToken: state.authToken, deviceUid: state.deviceUid },
      { referer: 'https://www.stationhead.com/leaderboard' },
    ),
    body: '',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const refreshed = refresh?.headers?.get?.('authorization')?.replace(/^Bearer\s+/i, '');
  if (refresh?.ok && refreshed && refreshed !== state.authToken) {
    state = { ...state, authToken: refreshed };
    if (!env.SH_AUTH_TOKEN && env.OTHER_DB?.prepare) {
      await env.OTHER_DB.prepare(
        'UPDATE sh_worker_collector_state SET auth_token=?, updated_at=? WHERE id=?',
      ).bind(refreshed, now, stateId).run().catch(() => {});
    }
  }
  const response = await fetchImpl(LEADERBOARD_URL, {
    headers: stationheadGuestHeaders(
      { authToken: state.authToken, deviceUid: state.deviceUid },
      { referer: 'https://www.stationhead.com/leaderboard' },
    ),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`stationhead weeklyLeaderboard failed: ${response.status}`);
  const payload = await response.json();
  const ranking = leaderboardRankingFromAccounts(payload?.accounts);
  if (ranking.length < MAX_ACCOUNTS) {
    throw new Error(`stationhead weeklyLeaderboard incomplete: ${ranking.length} accounts`);
  }
  const snapshot = {
    schema: 2,
    signed_in: true,
    leaderboard_ready: true,
    path: '/leaderboard',
    captured_at: now,
    ranking,
  };
  const digest = await sha256Hex(JSON.stringify({ version: 1, source: 'cloud', ranking }));
  return {
    version: 1,
    device_id: 'cloud',
    received_at: now,
    digest,
    records: [{
      observed_at: now,
      source: 'cloud',
      page: 'https://www.stationhead.com/leaderboard',
      url: LEADERBOARD_URL,
      method: 'GET',
      status: response.status,
      content_type: 'application/json',
      body: JSON.stringify(snapshot),
    }],
  };
}
