// Amazon Music playlist collector (slice-parse source model; see f0d2922d).
import { getJson, putJson, text, objectValue as object } from './shared-utils.js';
const AMAZON_HOST = 'music.amazon.co.jp';
const AMAZON_ORIGIN = `https://${AMAZON_HOST}`;
const CONFIG_URL = `${AMAZON_ORIGIN}/config.json?skipToken=false&clientApplication=skyfire`;
const WEB_SKILL_BASE = 'https://fe.web.skill.music.a2z.com/api';
const CATALOG_SKILL_BASE = 'https://fe.mesk.skill.music.a2z.com/api';
const USER_HASH = JSON.stringify({ level: 'LIBRARY_MEMBER' });
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const PRIME_ARTIST_ID = 'B08P3RHP1P';
const SOURCE_MODEL_KEY = 'amazon-music/read-model/latest.json';

export const AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY = 'amazon-music/track-playlists/state.json';
export const AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY = 'amazon-music/track-playlists/latest.json';
export const AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE = 2;

let cachedConfig = null;
let configExpiresAt = 0;
let primePromise = null;
// Parsed R2 objects reused across queue invocations in the same isolate,
// keyed by object etag and only trusted after a head() etag match. The
// source read model is ~5.9MB (90% history this collector never reads);
// parsing it on every 2-track batch was the dominant per-invocation CPU
// cost and the exceededCpu trigger. The state object is ~200KB and was
// likewise re-parsed and re-stringified per batch.
let cachedSource = null;
let cachedState = null;

function integer(value) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function stringValue(value) {
  if (typeof value === 'string') return text(value);
  const entry = object(value);
  return text(entry?.text ?? entry?.value ?? entry?.label ?? entry?.title);
}

function deepValues(value, visit, depth = 0) {
  if (depth > 22 || value === null || value === undefined) return false;
  if (Array.isArray(value)) {
    for (const child of value) if (deepValues(child, visit, depth + 1)) return true;
    return false;
  }
  const entry = object(value);
  if (!entry) return false;
  if (visit(entry)) return true;
  for (const key in entry) if (deepValues(entry[key], visit, depth + 1)) return true;
  return false;
}

function playlistIdFromDeeplink(value) {
  const match = String(value || '').match(/\/(?:user-)?playlists\/([A-Za-z0-9_-]+)/iu);
  return match?.[1] || null;
}

function catalogPlaylistId(strings) {
  for (const value of strings) {
    if (!String(value).includes('/api/showCatalogPlaylist?')) continue;
    try {
      const url = new URL(value, CATALOG_SKILL_BASE);
      const id = text(url.searchParams.get('id'));
      if (id) return id;
    } catch {
      // Ignore malformed action URLs.
    }
  }
  return null;
}

const IMAGE_URL_PATTERN = /^https:\/\/[^\s]+(?:jpg|jpeg|png|webp)(?:\?|$)/iu;

// First deeplink / catalog link / image string in a subtree, in the same DFS
// order nestedStrings() would produce, memoised per (node, depth budget).
// Collecting every descendant string for every node (the previous approach)
// is quadratic in document size and was the dominant CPU cost of a batch:
// a ~85KB detail document took ~40ms locally, before pagination.
function subtreeFirsts(value, budget, cache, stringCache) {
  if (budget < 0 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    let firsts = stringCache.get(value);
    if (!firsts) {
      firsts = {
        deeplink: value.includes('playlists/') && playlistIdFromDeeplink(value) ? value : null,
        catalogId: catalogPlaylistId([value]),
        image: value.startsWith('https://') && IMAGE_URL_PATTERN.test(value) ? value : null,
      };
      stringCache.set(value, firsts);
    }
    return firsts;
  }
  if (typeof value !== 'object') return null;
  // Budget is bounded by the caller's 12, so a plain array indexed by
  // budget replaces a Map allocation per node.
  let byBudget = cache.get(value);
  if (byBudget?.[budget]) return byBudget[budget];
  const firsts = { deeplink: null, catalogId: null, image: null };
  const absorb = (child) => {
    const childFirsts = subtreeFirsts(child, budget - 1, cache, stringCache);
    if (!childFirsts) return false;
    firsts.deeplink ??= childFirsts.deeplink;
    firsts.catalogId ??= childFirsts.catalogId;
    firsts.image ??= childFirsts.image;
    return Boolean(firsts.deeplink && firsts.catalogId && firsts.image);
  };
  if (Array.isArray(value)) {
    for (const child of value) if (absorb(child)) break;
  } else {
    for (const key in value) if (absorb(value[key])) break;
  }
  if (!byBudget) {
    byBudget = [];
    cache.set(value, byBudget);
  }
  byBudget[budget] = firsts;
  return firsts;
}

function imageFromNode(node, subtreeImage) {
  const direct = node?.image ?? node?.cover ?? node?.artwork;
  if (typeof direct === 'string') return text(direct);
  const entry = object(direct);
  if (entry) return text(entry.url ?? entry.src ?? entry.uri);
  return subtreeImage || null;
}

// One traversal yields both the related playlists and the see-more page
// URL; the previous separate relatedPlaylistsUrl() pass re-walked every
// fetched document in full.
function extractTrackDetail(document, currentUrl = null) {
  const byId = new Map();
  const cache = new WeakMap();
  const stringCache = new Map();
  let nextUrl = null;
  deepValues(document, (node) => {
    if (!nextUrl) {
      for (const key in node) {
        const value = node[key];
        if (typeof value !== 'string'
          || !value.includes('/api/cosmicTrack/showTrackDetailSeeMore?')
          || !value.includes('pageType=related-playlists')) continue;
        try {
          const url = new URL(value, CATALOG_SKILL_BASE).toString();
          if (url !== currentUrl) nextUrl = url;
        } catch {
          // Ignore malformed action URLs.
        }
      }
    }
    const firsts = subtreeFirsts(node, 12, cache, stringCache);
    const deeplink = firsts?.deeplink;
    const publicId = playlistIdFromDeeplink(deeplink);
    if (!publicId) return;
    const candidate = {
      playlist_id: publicId,
      catalog_id: firsts.catalogId,
      name: stringValue(node?.primaryText ?? node?.title ?? node?.headerText),
      curator: stringValue(node?.secondaryText ?? node?.subtitle),
      image: imageFromNode(node, firsts.image),
      url: new URL(deeplink, AMAZON_ORIGIN).toString(),
    };
    const previous = byId.get(publicId);
    if (!previous) {
      byId.set(publicId, candidate);
      return;
    }
    byId.set(publicId, {
      playlist_id: publicId,
      catalog_id: previous.catalog_id || candidate.catalog_id,
      name: previous.name || candidate.name,
      curator: previous.curator || candidate.curator,
      image: previous.image || candidate.image,
      url: previous.url || candidate.url,
    });
  });
  return { playlists: [...byId.values()], nextUrl };
}

export function extractAmazonTrackRelatedPlaylists(document) {
  return extractTrackDetail(document).playlists;
}

async function responseJson(response, label) {
  if (!response.ok) throw new Error(`${label} failed with HTTP ${response.status}`);
  const value = await response.json();
  if (!object(value)) throw new Error(`${label} returned a non-object payload`);
  return value;
}

async function config(fetchImpl) {
  const now = Date.now();
  if (cachedConfig && now < configExpiresAt) return cachedConfig;
  const response = await fetchImpl(CONFIG_URL, {
    method: 'POST',
    headers: {
      accept: '*/*',
      'accept-language': 'ja-JP,ja;q=0.9,en;q=0.5',
      'user-agent': USER_AGENT,
      referer: `${AMAZON_ORIGIN}/`,
    },
  });
  cachedConfig = await responseJson(response, 'Amazon Music config');
  configExpiresAt = now + 30 * 60_000;
  primePromise = null;
  return cachedConfig;
}

function amazonHeaders(configuration, pageUrl) {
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
    'x-amzn-referer': '',
    'x-amzn-affiliate-tags': '',
    'x-amzn-ref-marker': '',
    'x-amzn-page-url': pageUrl,
    'x-amzn-weblab-id-overrides': '',
    'x-amzn-video-player-token': '',
    'x-amzn-feature-flags': 'hd-supported,uhd-supported',
    'x-amzn-has-profile-id': '',
    'x-amzn-age-band': '',
  };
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

async function postAmazon(fetchImpl, url, request, pageUrl) {
  const configuration = await config(fetchImpl);
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: outerHeaders(),
    body: JSON.stringify({
      ...request,
      headers: JSON.stringify(amazonHeaders(configuration, pageUrl)),
    }),
  });
  return responseJson(response, `Amazon Music ${new URL(url).pathname}`);
}

async function primeWebPlayer(fetchImpl) {
  if (primePromise) return primePromise;
  primePromise = (async () => {
    const pageUrl = `${AMAZON_ORIGIN}/artists/${PRIME_ARTIST_ID}`;
    const deeplink = JSON.stringify({
      interface: 'DeeplinkInterface.v1_0.DeeplinkClientInformation',
      deeplink: `/artists/${PRIME_ARTIST_ID}`,
    });
    return postAmazon(fetchImpl, `${WEB_SKILL_BASE}/showHome`, { deeplink }, pageUrl);
  })().catch((error) => {
    primePromise = null;
    throw error;
  });
  return primePromise;
}

async function fetchTrackRelatedPlaylists(trackId, fetchImpl = fetch) {
  await primeWebPlayer(fetchImpl);
  const pageUrl = `${AMAZON_ORIGIN}/tracks/${encodeURIComponent(trackId)}`;
  const detail = await postAmazon(fetchImpl, `${CATALOG_SKILL_BASE}/cosmicTrack/displayCatalogTrack`, {
    id: trackId,
    userHash: USER_HASH,
  }, pageUrl);

  const first = extractTrackDetail(detail);
  const byId = new Map(first.playlists.map((item) => [item.playlist_id, item]));
  let url = first.nextUrl;
  const seen = new Set();
  for (let page = 0; page < 10 && url && !seen.has(url); page += 1) {
    seen.add(url);
    const document = await postAmazon(fetchImpl, url, {}, pageUrl);
    const extracted = extractTrackDetail(document, url);
    let added = 0;
    for (const item of extracted.playlists) {
      if (!byId.has(item.playlist_id)) added += 1;
      byId.set(item.playlist_id, item);
    }
    // Most tracks have 0-3 related playlists (state avg 0.1/track), yet a
    // see-more chain can run 10 pages. A page contributing no new playlist
    // means the ordered list is exhausted or repeating; chasing the rest
    // of the chain was pure fetch+parse+extract CPU per track.
    if (!added) break;
    url = extracted.nextUrl;
  }
  return [...byId.values()];
}

export function selectAmazonTrackPlaylistBatch(tracks, state = {}, limit = AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE) {
  const previous = object(state?.tracks) || {};
  const unique = new Map();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const id = text(track?.amazon_music_id);
    if (!id || unique.has(id)) continue;
    unique.set(id, track);
  }
  return [...unique.values()]
    .map((track) => ({
      track,
      attemptedAt: integer(previous[text(track?.amazon_music_id)]?.last_attempt_at) ?? 0,
      rank: integer(track?.amazon_rank) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((left, right) => left.attemptedAt - right.attemptedAt || left.rank - right.rank)
    .slice(0, Math.max(0, Number(limit) || 0))
    .map((entry) => entry.track);
}

function mergePlaylistHistory(previous, current, now) {
  const old = new Map((Array.isArray(previous) ? previous : []).map((item) => [text(item?.playlist_id), item]));
  return current.map((item) => ({
    ...item,
    first_seen_at: integer(old.get(item.playlist_id)?.first_seen_at) ?? now,
    last_seen_at: now,
  }));
}

function publicTrackRecord(track, entry) {
  return {
    amazon_music_id: text(track?.amazon_music_id),
    track_id: integer(track?.track_id),
    group_name: text(track?.group_name),
    title: text(track?.title),
    album: text(track?.album),
    amazon_rank: integer(track?.amazon_rank),
    checked_at: integer(entry?.checked_at),
    last_attempt_at: integer(entry?.last_attempt_at),
    status: text(entry?.status) || 'pending',
    playlist_count: Array.isArray(entry?.playlists) ? entry.playlists.length : 0,
    playlists: Array.isArray(entry?.playlists) ? entry.playlists : [],
    ...(entry?.error ? { error: text(entry.error) } : {}),
  };
}

// Raw JSON text of the top-level `"key": [...]` array, without parsing the
// rest of the document. Returns null when the shape is not recognised so
// callers can fall back to a full parse.
function jsonArraySlice(raw, key) {
  const keyIndex = raw.indexOf(`"${key}"`);
  if (keyIndex < 0) return null;
  const start = raw.indexOf('[', keyIndex + key.length + 2);
  if (start < 0 || !/^\s*:\s*$/.test(raw.slice(keyIndex + key.length + 2, start))) return null;
  let depth = 0;
  let index = start;
  while (index < raw.length) {
    const char = raw[index];
    if (char === '"') {
      index += 1;
      while (index < raw.length) {
        const quote = raw.indexOf('"', index);
        if (quote < 0) return null;
        let backslashes = 0;
        for (let before = quote - 1; raw[before] === '\\'; before -= 1) backslashes += 1;
        index = quote + 1;
        if (backslashes % 2 === 0) break;
      }
      continue;
    }
    if (char === '[' || char === '{') depth += 1;
    else if (char === ']' || char === '}') {
      depth -= 1;
      if (depth === 0) return raw.slice(start, index + 1);
    }
    index += 1;
  }
  return null;
}

async function headEtag(r2, key) {
  if (typeof r2?.head !== 'function') return null;
  try {
    return (await r2.head(key))?.etag || null;
  } catch {
    return null;
  }
}

// Only the tracks array (~240KB of the ~5.9MB source model; the rest is
// history) plus observed_at are needed. Warm isolates skip the download
// entirely via a head() etag check; cold isolates parse just the slice.
async function readSourceTracks(r2) {
  const head = await headEtag(r2, SOURCE_MODEL_KEY);
  if (head && cachedSource?.etag === head) return cachedSource;
  const stored = await r2.get(SOURCE_MODEL_KEY);
  if (!stored) return null;
  if (stored.etag && cachedSource?.etag === stored.etag) return cachedSource;

  let tracks = null;
  let observedAt = null;
  if (typeof stored.text === 'function') {
    const raw = await stored.text();
    const slice = jsonArraySlice(raw, 'tracks');
    if (slice) {
      try {
        tracks = JSON.parse(slice);
      } catch {
        tracks = null;
      }
    }
    const usable = Array.isArray(tracks)
      && (tracks.length === 0 || tracks.some((track) => text(object(track)?.amazon_music_id)));
    if (usable) {
      const prefix = raw.slice(0, raw.indexOf('"tracks"'));
      observedAt = integer(prefix.match(/"observed_at"\s*:\s*(\d+)/)?.[1])
        ?? integer(prefix.match(/"updated_at"\s*:\s*(\d+)/)?.[1]);
    } else {
      // Unrecognised shape: preserve the old full-parse semantics.
      tracks = null;
      try {
        const model = JSON.parse(raw);
        tracks = Array.isArray(model?.tracks) ? model.tracks : null;
        observedAt = integer(model?.observed_at ?? model?.updated_at);
      } catch {
        tracks = null;
      }
    }
  } else if (typeof stored.json === 'function') {
    const model = await stored.json().catch(() => null);
    tracks = Array.isArray(model?.tracks) ? model.tracks : null;
    observedAt = integer(model?.observed_at ?? model?.updated_at);
  }
  const source = { etag: stored.etag || head, tracks: Array.isArray(tracks) ? tracks : [], observedAt };
  if (source.etag) cachedSource = source;
  return source;
}

async function readState(r2) {
  const head = await headEtag(r2, AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY);
  if (head && cachedState?.etag === head) return cachedState.state;
  const state = await getJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY) || { version: 1, tracks: {} };
  if (!object(state.tracks)) state.tracks = {};
  return state;
}

async function writeState(r2, state) {
  try {
    const stored = await r2.put(
      AMAZON_MUSIC_TRACK_PLAYLIST_STATE_KEY,
      JSON.stringify(state),
      { httpMetadata: { contentType: 'application/json; charset=utf-8' } },
    );
    cachedState = stored?.etag ? { etag: stored.etag, state } : null;
  } catch (error) {
    cachedState = null;
    throw error;
  }
}

export async function collectAmazonMusicTrackPlaylists(
  env,
  observedAt = Date.now(),
  fetchImpl = fetch,
  lookup = fetchTrackRelatedPlaylists,
  { deferPublish = false, returnModel = false } = {},
) {
  const r2 = env?.PAGES_RESPONSE_R2;
  if (!r2?.get || !r2?.put) throw new Error('PAGES_RESPONSE_R2 binding is required');
  const now = integer(observedAt) ?? Date.now();
  const source = await readSourceTracks(r2);
  const tracks = source?.tracks || [];
  if (!tracks.length) throw new Error('Amazon Music Sakamichi read model is empty');

  const state = await readState(r2);
  // The cached state object is about to be mutated; drop the cache entry
  // until writeState() re-caches it under the new etag, so a failed or
  // killed batch can never serve unpersisted mutations as current.
  cachedState = null;
  const batch = selectAmazonTrackPlaylistBatch(tracks, state);
  let succeeded = 0;
  let failed = 0;

  for (const track of batch) {
    const id = text(track?.amazon_music_id);
    const previous = object(state.tracks[id]) || {};
    try {
      const playlists = await lookup(id, fetchImpl);
      // track_id/group/title/album are read from the source model when
      // publishing, never from state; storing copies inflated every
      // per-batch state put (~860/day) by roughly a third.
      state.tracks[id] = {
        checked_at: now,
        last_attempt_at: now,
        status: 'ok',
        playlists: mergePlaylistHistory(previous.playlists, playlists, now),
      };
      succeeded += 1;
    } catch (error) {
      state.tracks[id] = {
        ...(integer(previous.checked_at) != null ? { checked_at: previous.checked_at } : {}),
        ...(Array.isArray(previous.playlists) ? { playlists: previous.playlists } : {}),
        last_attempt_at: now,
        status: 'error',
        error: String(error?.message || error).slice(0, 300),
      };
      failed += 1;
    }
  }

  state.version = 1;
  state.updated_at = now;
  state.source_model_updated_at = source.observedAt;
  await writeState(r2, state);

  if (deferPublish) {
    // Intermediate batches only advance the sweep state. Rebuilding and
    // re-stringifying the full public model (864 tracks) on every batch was
    // a large share of per-invocation CPU; the final batches publish it.
    let total = 0;
    let checked = 0;
    for (const track of tracks) {
      const id = text(track?.amazon_music_id);
      if (!id) continue;
      total += 1;
      if (integer(state.tracks[id]?.checked_at) != null) checked += 1;
    }
    return {
      handled: true,
      batch_tracks: batch.length,
      succeeded,
      failed,
      total_tracks: total,
      checked_tracks: checked,
      pending_tracks: Math.max(0, total - checked),
    };
  }

  const publicTracks = tracks
    .filter((track) => text(track?.amazon_music_id))
    .map((track) => publicTrackRecord(track, state.tracks[text(track.amazon_music_id)]));
  const checked = publicTracks.filter((track) => track.checked_at != null).length;
  const errors = publicTracks.filter((track) => track.status === 'error').length;
  const latest = {
    version: 1,
    source: 'amazon-music-track-related-playlists',
    observed_at: now,
    source_model_observed_at: source.observedAt,
    coverage: {
      total_tracks: publicTracks.length,
      checked_tracks: checked,
      pending_tracks: Math.max(0, publicTracks.length - checked),
      error_tracks: errors,
      batch_size: AMAZON_MUSIC_TRACK_PLAYLIST_BATCH_SIZE,
    },
    tracks: publicTracks,
  };
  await putJson(r2, AMAZON_MUSIC_TRACK_PLAYLIST_MODEL_KEY, latest);

  return {
    handled: true,
    batch_tracks: batch.length,
    succeeded,
    failed,
    total_tracks: publicTracks.length,
    checked_tracks: checked,
    pending_tracks: Math.max(0, publicTracks.length - checked),
    ...(returnModel ? { model: latest } : {}),
  };
}

