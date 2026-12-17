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

  return { stateEntries, upsertDiscovery, selectBatch };
}
