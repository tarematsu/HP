// Shared Amazon Music chart fixtures for the pipeline, rank-monitor,
// and rank-monitor-pacing tests.
export function jsonResponse(value, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return value; },
  };
}

export function track(id, title = `Song ${id}`, artist = 'Other Artist') {
  return {
    primaryText: { text: title },
    secondaryText: artist,
    primaryTextLink: { deeplink: `/tracks/${id}/${title}` },
  };
}

export function chartDocument(items, next = null) {
  return {
    methods: [{
      template: {
        items,
        onCreated: next == null ? [] : [{
          url: `https://fe.mesk.skill.music.a2z.com/api/showChartsWidget?genreTitle=browsePanel&genreId=popularTracks&widgetId=top-songs&next=${encodeURIComponent(String(next))}`,
        }],
      },
    }],
  };
}

export function amazonFetch(pages) {
  let pageIndex = 0;
  return async (url) => {
    const value = String(url);
    if (value.includes('/config.json?')) {
      return jsonResponse({
        accessToken: 'access',
        deviceId: 'device',
        sessionId: 'session',
        version: '1.0.11376.0',
        csrf: { token: 'csrf', ts: 123, rnd: 456 },
      });
    }
    if (value.endsWith('/api/showHome')) return jsonResponse({ methods: [] });
    if (value.includes('/api/showChartsWidget?')) {
      const page = pages[Math.min(pageIndex, pages.length - 1)];
      pageIndex += 1;
      return jsonResponse(page);
    }
    throw new Error(`Unexpected request: ${value}`);
  };
}

export function top500Pages({ swap = false } = {}) {
  const ids = Array.from({ length: 500 }, (_, index) => `OTHER${String(index + 1).padStart(4, '0')}`);
  if (swap) [ids[10], ids[11]] = [ids[11], ids[10]];
  return Array.from({ length: 25 }, (_, page) => {
    const start = page * 20;
    return chartDocument(
      ids.slice(start, start + 20).map((id, offset) => track(id, `Song ${start + offset + 1}`, 'Other Artist')),
      page < 24 ? `page-${page + 2}` : null,
    );
  });
}
