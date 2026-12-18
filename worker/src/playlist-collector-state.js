import { text } from './shared-utils.js';

// State handling shared by the public-page playlist collectors (Spotify and
// Apple Music). URL canonicalization and ID extraction stay per-service; the
// persisted entry shape, discovery upsert, and scan ordering are identical.
export async function fetchPlaylistHtml(fetchImpl, url, { label, userAgent }) {
  const response = await fetchImpl(url, {
    headers: {
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'ja-JP,ja;q=0.9,en;q=0.5',
      'user-agent': userAgent,
    },
    redirect: 'follow',
  });
  if (!response?.ok) throw new Error(`${label} page HTTP ${response?.status || 0}: ${url}`);
  return response.text();
}

// Warm-isolate cache for a collector's sweep state object. A sweep is
// hundreds of queue batches that each re-read and re-parse the full state
// JSON (600-900 playlists) before scanning 2-5 of them; when consecutive
// batches land on the same isolate, a head() etag check replaces the full
// GET + parse. Callers must invalidate() before mutating anything derived
// from the cached value, and write() re-caches under the new etag, so a
// failed batch can never serve unpersisted mutations as current. Buckets
// without head()/etag (test fakes) simply never hit the cache.
export function createCachedJsonState() {
  let cached = null;
  return {
    async read(r2, key) {
      if (cached && typeof r2?.head === 'function') {
        try {
          const head = await r2.head(key);
          if (head?.etag && head.etag === cached.etag) return cached.value;
        } catch { /* fall through to a full read */ }
      }
      if (typeof r2?.get !== 'function') return null;
      const stored = await r2.get(key);
      if (!stored) { cached = null; return null; }
      let value = null;
      try {
        if (typeof stored.json === 'function') value = await stored.json();
        else if (typeof stored.text === 'function') value = JSON.parse(await stored.text());
      } catch {
        value = null;
      }
      cached = stored.etag && value != null ? { etag: stored.etag, value } : null;
      return value;
    },
    invalidate() { cached = null; },
    async write(r2, key, value, metadata) {
      const body = JSON.stringify(value);
      const entries = metadata ? Object.entries(metadata) : [];
      let stored;
      try {
        stored = await r2.put(key, body, {
          httpMetadata: { contentType: 'application/json; charset=utf-8' },
          ...(entries.length
            ? { customMetadata: Object.fromEntries(entries.map(([name, item]) => [name, String(item)])) }
            : {}),
        });
      } catch (error) {
        cached = null;
        throw error;
      }
      cached = stored?.etag ? { etag: stored.etag, value } : null;
      return body.length;
    },
  };
}

export function createPlaylistCollectorState({ canonicalPlaylistUrl, playlistIdFromUrl, maxKnownPlaylists }) {
  function stateEntries(state) {
    const map = new Map();
    for (const entry of Array.isArray(state?.playlists) ? state.playlists : []) {
      const url = canonicalPlaylistUrl(entry?.url);
      if (!url) continue;
      map.set(url, {
        url,
        id: playlistIdFromUrl(url),
        name: text(entry.name),
        curator: text(entry.curator),
        artwork: text(entry.artwork),
        priority: Number.isFinite(Number(entry.priority)) ? Number(entry.priority) : 999999,
        discovered_at: Number(entry.discovered_at) || null,
        last_scanned_at: Number(entry.last_scanned_at) || null,
        last_match_at: Number(entry.last_match_at) || null,
        last_error: text(entry.last_error),
        tracks: Array.isArray(entry.tracks) ? entry.tracks : [],
      });
    }
    return map;
  }

  function upsertDiscovery(map, url, now, priority) {
    const canonical = canonicalPlaylistUrl(url);
    if (!canonical) return;
    const existing = map.get(canonical);
    if (existing) {
      existing.priority = Math.min(existing.priority ?? 999999, priority);
      return;
    }
    if (map.size >= maxKnownPlaylists) return;
    map.set(canonical, {
      url: canonical,
      id: playlistIdFromUrl(canonical),
      name: null,
      curator: null,
      artwork: null,
      priority,
      discovered_at: now,
      last_scanned_at: null,
      last_match_at: null,
      last_error: null,
      tracks: [],
    });
  }

  function selectBatch(entries, limit) {
    const values = entries instanceof Map ? [...entries.values()] : Array.isArray(entries) ? entries : [];
    return values
      .sort((a, b) => {
        const aNever = a.last_scanned_at ? 1 : 0;
        const bNever = b.last_scanned_at ? 1 : 0;
        if (aNever !== bNever) return aNever - bNever;
        return (a.last_scanned_at || 0) - (b.last_scanned_at || 0)
          || (a.tracks?.length ? 0 : 1) - (b.tracks?.length ? 0 : 1)
          || (a.priority || 999999) - (b.priority || 999999)
          || String(a.url).localeCompare(String(b.url));
      })
      .slice(0, Math.max(0, Number(limit) || 0));
  }

  // Compact persisted form: id is derivable from url, and null/empty
  // fields are stateEntries' defaults, so omitting them shrinks every
  // per-batch state put (hundreds per sweep) without changing semantics.
  function serializeEntries(entries, limit = maxKnownPlaylists) {
    const values = entries instanceof Map ? [...entries.values()] : [];
    return values.slice(0, limit).map((entry) => {
      const out = { url: entry.url };
      if (entry.name) out.name = entry.name;
      if (entry.curator) out.curator = entry.curator;
      if (entry.artwork) out.artwork = entry.artwork;
      if (Number.isFinite(entry.priority) && entry.priority !== 999999) out.priority = entry.priority;
      if (entry.discovered_at) out.discovered_at = entry.discovered_at;
      if (entry.last_scanned_at) out.last_scanned_at = entry.last_scanned_at;
      if (entry.last_match_at) out.last_match_at = entry.last_match_at;
      if (entry.last_error) out.last_error = entry.last_error;
      if (Array.isArray(entry.tracks) && entry.tracks.length) out.tracks = entry.tracks;
      return out;
    });
  }

  return { stateEntries, upsertDiscovery, selectBatch, serializeEntries };
}
