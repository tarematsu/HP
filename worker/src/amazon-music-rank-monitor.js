import { extractAmazonMusicTracks } from './amazon-music-web-client.js';
import { getJson, putJson, text, objectValue as object } from './shared-utils.js';

const AMAZON_HOST = 'music.amazon.co.jp';
const AMAZON_ORIGIN = `https://${AMAZON_HOST}`;
const CONFIG_URL = `${AMAZON_ORIGIN}/config.json?skipToken=false&clientApplication=skyfire`;
const WEB_SKILL_BASE = 'https://fe.web.skill.music.a2z.com/api';
const CATALOG_SKILL_BASE = 'https://fe.mesk.skill.music.a2z.com/api';
const OVERALL_CHART_PAGE_URL = `${AMAZON_ORIGIN}/popular/songs/browsePanel/popularTracks`;
const OVERALL_CHART_INITIAL_URL = `${CATALOG_SKILL_BASE}/showChartsWidget?genreTitle=browsePanel&genreId=popularTracks&widgetId=top-songs&userHash=%7B%22level%22%3A%22LIBRARY_MEMBER%22%7D`;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const RETRY_ATTEMPTS = 6;
export const AMAZON_MUSIC_TOP_SCAN_RANK = 500;
export const AMAZON_MUSIC_TOP_STATE_KEY = 'amazon-music/rank-monitor/top-500.json';
// Returning true from visit stops the traversal; chart documents are
// large and both callers can decide long before the last node.
function deepValues(value, visit, depth = 0) {
  if (depth > 20 || value === null || value === undefined) return false;
  if (Array.isArray(value)) {
    for (const child of value) {
      if (deepValues(child, visit, depth + 1)) return true;
    }
    return false;
  }
  const entry = object(value);
  if (!entry) return false;
  if (visit(entry)) return true;
  for (const child of Object.values(entry)) {
    if (deepValues(child, visit, depth + 1)) return true;
  }
  return false;
}

function nextChartsWidgetUrl(document) {
  let found = null;
  deepValues(document, (node) => {
    for (const value of Object.values(node)) {
      if (typeof value !== 'string'
        || !value.includes('/api/showChartsWidget?')
        || !value.includes('widgetId=top-songs')
        || !value.includes('next=')) continue;
      try {
        found = new URL(value, CATALOG_SKILL_BASE).toString();
        return true;
      } catch {
        // Ignore malformed pagination actions.
      }
    }
    return false;
  });
  return found;
}

function isErrorOnlyPayload(document) {
  let hasError = false;
  // Any content template settles the answer (not error-only), so stop
  // there instead of walking the whole chart document on every page.
  const hasContent = deepValues(document, (node) => {
    const iface = text(node?.interface) || '';
    if (iface.includes('DetailTemplateInterface')
      || iface.includes('VerticalListTemplateInterface')
      || iface.includes('TrackListTemplateInterface')) return true;
    const message = text(node?.message);
    if (message && /アクションを完了できません|unable to complete|service error/i.test(message)) hasError = true;
    return false;
  });
  return hasError && !hasContent;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function responseJson(response, label) {
  if (!response.ok) throw new Error(`${label} failed with HTTP ${response.status}`);
  const value = await response.json();
  if (!object(value)) throw new Error(`${label} returned a non-object payload`);
  return value;
}

async function amazonConfig(fetchImpl) {
  const response = await fetchImpl(CONFIG_URL, {
    method: 'POST',
    headers: {
      accept: '*/*',
      'accept-language': 'ja-JP,ja;q=0.9,en;q=0.5',
      'user-agent': USER_AGENT,
      referer: `${AMAZON_ORIGIN}/`,
    },
  });
  return responseJson(response, 'Amazon Music config');
}

function outerHeaders() {
  return {
    accept: '*/*',
    'accept-language': 'ja-JP,ja;q=0.9,en;q=0.5',
    'content-type': 'text/plain;charset=UTF-8',
    origin: AMAZON_ORIGIN,
    referer: `${AMAZON_ORIGIN}/`,
    'user-agent': USER_AGENT,
  };
}

function amazonHeaders(configuration, pageUrl = OVERALL_CHART_PAGE_URL) {
  const csrf = object(configuration?.csrf) || {};
  return {
    'x-amzn-authentication': JSON.stringify({
      interface: 'ClientAuthenticationInterface.v1_0.ClientTokenElement',
      accessToken: configuration?.accessToken || '',
    }),
    'x-amzn-device-model': 'WEBPLAYER',
    'x-amzn-device-width': '1920',
    'x-amzn-device-family': 'WebPlayer',
    'x-amzn-device-id': configuration?.deviceId || '',
    'x-amzn-user-agent': USER_AGENT,
    'x-amzn-session-id': configuration?.sessionId || '',
    'x-amzn-device-height': '1080',
    'x-amzn-request-id': crypto.randomUUID(),
    'x-amzn-device-language': 'ja_JP',
    'x-amzn-currency-of-preference': 'JPY',
    'x-amzn-os-version': '1.0',
    'x-amzn-application-version': configuration?.version || '',
    'x-amzn-device-time-zone': 'UTC',
    'x-amzn-timestamp': String(Date.now()),
    'x-amzn-csrf': JSON.stringify({
      interface: 'CSRFInterface.v1_0.CSRFHeaderElement',
      token: csrf.token || '',
      timestamp: csrf.ts == null ? '' : String(csrf.ts),
      rndNonce: csrf.rnd == null ? '' : String(csrf.rnd),
    }),
    'x-amzn-music-domain': AMAZON_HOST,
    'x-amzn-page-url': pageUrl,
    'x-amzn-feature-flags': 'hd-supported,uhd-supported',
  };
}

async function primeWebPlayer(fetchImpl, configuration) {
  const artistId = 'B08P3RHP1P';
  const pageUrl = `${AMAZON_ORIGIN}/artists/${artistId}`;
  const response = await fetchImpl(`${WEB_SKILL_BASE}/showHome`, {
    method: 'POST',
    headers: outerHeaders(),
    body: JSON.stringify({
      deeplink: JSON.stringify({
        interface: 'DeeplinkInterface.v1_0.DeeplinkClientInformation',
        deeplink: `/artists/${artistId}`,
      }),
      headers: JSON.stringify(amazonHeaders(configuration, pageUrl)),
    }),
  });
  // Priming only needs the request to land; parsing the full home
  // payload on every scan slice was pure CPU overhead.
  if (!response.ok) throw new Error(`Amazon Music /showHome failed with HTTP ${response.status}`);
  await response.body?.cancel?.().catch(() => {});
}

async function fetchChartPage(fetchImpl, configuration, url) {
  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt += 1) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: outerHeaders(),
      body: JSON.stringify({ headers: JSON.stringify(amazonHeaders(configuration)) }),
    });
    if (response.status === 429) {
      await sleep(Math.min(15_000, 1_000 * (2 ** attempt)));
      continue;
    }
    const document = await responseJson(response, 'Amazon Music overall chart');
    if (isErrorOnlyPayload(document)) throw new Error('Amazon Music overall chart returned an error template');
    return document;
  }
  throw new Error('Amazon Music overall chart rate-limit retries exhausted');
}

export async function scanAmazonChart(fetchImpl = fetch, options = {}) {
  const startRank = Math.max(0, Number(options.startRank) || 0);
  const stopRank = Math.max(startRank + 1, Number(options.stopRank) || AMAZON_MUSIC_TOP_SCAN_RANK);
  const maxPages = Math.max(1, Number(options.maxPages) || 100);
  const pacingWindowMs = Math.max(0, Number(options.pacingWindowMs) || 0);
  const nowImpl = typeof options.nowImpl === 'function' ? options.nowImpl : Date.now;
  const sleepImpl = typeof options.sleepImpl === 'function' ? options.sleepImpl : sleep;
  const configuration = await amazonConfig(fetchImpl);
  await primeWebPlayer(fetchImpl, configuration);

  const tracks = [];
  const seenUrls = new Set();
  const seenTrackIds = new Set();
  const pacingStartedAt = nowImpl();
  let url = text(options.startUrl) || OVERALL_CHART_INITIAL_URL;
  let scannedTracks = startRank;
  let pagesScanned = 0;
  let exhausted = false;

  while (scannedTracks < stopRank && pagesScanned < maxPages) {
    if (!url || seenUrls.has(url)) {
      exhausted = true;
      break;
    }
    if (pacingWindowMs > 0 && pagesScanned > 0 && maxPages > 1) {
      const targetElapsedMs = Math.floor((pagesScanned * pacingWindowMs) / (maxPages - 1));
      const elapsedMs = Math.max(0, nowImpl() - pacingStartedAt);
      const delayMs = targetElapsedMs - elapsedMs;
      if (delayMs > 0) await sleepImpl(delayMs);
    }
    seenUrls.add(url);
    const document = await fetchChartPage(fetchImpl, configuration, url);
    pagesScanned += 1;
    const fresh = extractAmazonMusicTracks(document).filter((track) => {
      const id = text(track?.amazon_music_id);
      if (!id || seenTrackIds.has(id)) return false;
      seenTrackIds.add(id);
      return true;
    });
    if (!fresh.length) {
      exhausted = true;
      break;
    }
    for (const track of fresh) {
      if (scannedTracks >= stopRank) break;
      scannedTracks += 1;
      tracks.push({ ...track, rank: scannedTracks });
    }
    const next = nextChartsWidgetUrl(document);
    if (scannedTracks >= stopRank) {
      url = next;
      break;
    }
    if (!next || seenUrls.has(next)) {
      exhausted = true;
      url = null;
      break;
    }
    url = next;
  }

  return {
    tracks,
    scanned_tracks: scannedTracks,
    pages_scanned: pagesScanned,
    continuation_url: exhausted ? null : url,
    exhausted,
    pacing_window_ms: pacingWindowMs,
  };
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((item) => item.toString(16).padStart(2, '0')).join('');
}

function rankSignature(tracks) {
  return tracks.map((track) => `${track.rank}:${track.amazon_music_id}`).join('|');
}

function changedPositions(previous = [], current = []) {
  const prior = new Map(previous.map((track) => [Number(track.rank), text(track.amazon_music_id)]));
  const next = new Map(current.map((track) => [Number(track.rank), text(track.amazon_music_id)]));
  let changed = 0;
  for (let rank = 1; rank <= AMAZON_MUSIC_TOP_SCAN_RANK; rank += 1) {
    if ((prior.get(rank) || null) !== (next.get(rank) || null)) changed += 1;
  }
  return changed;
}

async function saveChartUpdate(db, observedAt, previousHash, currentHash, changedCount) {
  if (!db?.prepare) return false;
  await db.prepare(`INSERT OR IGNORE INTO amazon_music_chart_change_events
    (observed_at, chart_key, previous_hash, current_hash, changed_positions)
    VALUES (?, 'jp-popular-songs', ?, ?, ?)`) 
    .bind(observedAt, previousHash, currentHash, changedCount)
    .run();
  return true;
}

export async function monitorAmazonTop500(env, observedAt = Date.now(), fetchImpl = fetch) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.put) throw new Error('PAGES_RESPONSE_R2 binding is required');
  const scan = await scanAmazonChart(fetchImpl, {
    startRank: 0,
    stopRank: AMAZON_MUSIC_TOP_SCAN_RANK,
    maxPages: 60,
  });
  if (scan.scanned_tracks < AMAZON_MUSIC_TOP_SCAN_RANK) {
    throw new Error(`Amazon top-500 scan incomplete: ${scan.scanned_tracks}`);
  }

  const previous = await getJson(r2, AMAZON_MUSIC_TOP_STATE_KEY);
  const currentHash = await sha256(rankSignature(scan.tracks));
  const previousHash = text(previous?.hash);
  const updated = Boolean(previousHash && previousHash !== currentHash);
  const changedCount = updated ? changedPositions(previous?.tracks, scan.tracks) : 0;
  if (updated) await saveChartUpdate(env?.MINUTE_DB, observedAt, previousHash, currentHash, changedCount);

  await putJson(r2, AMAZON_MUSIC_TOP_STATE_KEY, {
    observed_at: observedAt,
    hash: currentHash,
    tracks: scan.tracks.map(({ rank, amazon_music_id }) => ({ rank, amazon_music_id })),
  });

  return {
    ok: true,
    scanned_tracks: scan.scanned_tracks,
    pages_scanned: scan.pages_scanned,
    initialized: !previousHash,
    updated,
    changed_positions: changedCount,
  };
}

