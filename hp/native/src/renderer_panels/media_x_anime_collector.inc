constexpr wchar_t kNativeMediaXAnimeCollectorScript[] = LR"JS(
(() => {
  if (location.hostname !== 'x.com' || location.pathname.toLowerCase() !== '/kaiyoyagi/media' ||
      !/(?:^|[?&])homepanel=startup(?:&|$)/.test(location.search)) return false;
  const runtime = window.__homePanelXAnimeCollector || (window.__homePanelXAnimeCollector = {});
  if (runtime.started) return true;
  runtime.started = true;
  const storageKey = 'homepanel:x-anime-media:v2';
  // X plays video through blob: MSE URLs, so DOM <video> elements almost
  // never expose a video.twimg.com URL. The playable MP4 variants only
  // appear in the GraphQL timeline payloads, so capture those responses
  // (this script runs at document creation, before the X app fetches).
  // Only media from tweets authored by KaiyoYagi are kept: the owner id is
  // learned from user objects naming that screen name, and retweets and
  // quoted tweets by other authors are skipped.
  const apiUrls = new Set();
  // MSE/DASH segment URLs (.../vid/avc1/0/0/720x408/x.mp4, .../aud/mp4a/...)
  // are init/media segments, not playable progressive MP4s; never collect.
  const isPlayableMp4 = value => {
    try {
      const url = new URL(String(value || ''));
      return url.protocol === 'https:' && url.hostname === 'video.twimg.com' &&
        /\.mp4(?:[?#]|$)/i.test(url.pathname + url.search) &&
        !/\/(?:vid|aud)\/[^/]+\/\d+\/\d+\//.test(url.pathname) &&
        !url.pathname.includes('/aud/');
    } catch (_) { return false; }
  };
  const ownerIds = new Set();
  const pendingTweets = [];
  let apiDiscovered = 0, perfDiscovered = 0;
  const collectApiPayload = text => {
    let payload;
    try { payload = JSON.parse(text); } catch (_) { return; }
    const stack = [payload];
    const seenObjects = new WeakSet();
    const tweets = [];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || seenObjects.has(node)) continue;
      seenObjects.add(node);
      if (Array.isArray(node)) { stack.push(...node); continue; }
      const legacy = node.legacy;
      if (String(node.core?.screen_name || '').toLowerCase() === 'kaiyoyagi' && node.rest_id) {
        ownerIds.add(String(node.rest_id));
      }
      if (legacy && typeof legacy === 'object') {
        const screenName = legacy.screen_name || node.core?.screen_name;
        if (String(screenName || '').toLowerCase() === 'kaiyoyagi') {
          const id = node.rest_id || legacy.id_str;
          if (id) ownerIds.add(String(id));
        }
        if (legacy.user_id_str && (legacy.extended_entities || legacy.entities)) {
          tweets.push(node);
        }
      }
      stack.push(...Object.values(node));
    }
    // Timeline pages may arrive before the user object that identifies
    // the owner; buffer those tweets and replay them once it is known.
    if (!ownerIds.size) {
      pendingTweets.push(...tweets.slice(0, 500));
      return;
    }
    if (pendingTweets.length) tweets.push(...pendingTweets.splice(0));
    for (const tweet of tweets) {
      const legacy = tweet.legacy;
      if (!ownerIds.has(String(legacy.user_id_str))) continue;
      if (legacy.retweeted_status_id_str || tweet.retweeted_status_result) continue;
      const media = legacy.extended_entities?.media || legacy.entities?.media || [];
      for (const item of Array.isArray(media) ? media : []) {
        const variants = item?.video_info?.variants;
        if (!Array.isArray(variants)) continue;
        let best = null;
        for (const variant of variants) {
          if (variant?.content_type !== 'video/mp4' || !isPlayableMp4(variant.url)) continue;
          if (!best || (Number(variant.bitrate) || 0) > (Number(best.bitrate) || 0)) best = variant;
        }
        if (best && !apiUrls.has(best.url)) { apiUrls.add(best.url); apiDiscovered++; }
      }
    }
  };
  const isApiUrl = value => {
    try {
      const url = new URL(String(value || ''), location.href);
      return (url.hostname === 'x.com' || url.hostname === 'api.x.com') &&
        url.pathname.includes('/api/');
    } catch (_) { return false; }
  };
  try {
    if (typeof window.fetch === 'function' && !window.__homePanelXAnimeFetchHooked) {
      window.__homePanelXAnimeFetchHooked = true;
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const response = await originalFetch(...args);
        try {
          const target = typeof args[0] === 'string' ? args[0] : args[0]?.url;
          if (isApiUrl(target)) {
            response.clone().text().then(collectApiPayload).catch(() => {});
          }
        } catch (_) {}
        return response;
      };
    }
  } catch (_) {}
)JS" LR"JS(
  try {
    const xhrProto = window.XMLHttpRequest?.prototype;
    if (xhrProto && !window.__homePanelXAnimeXhrHooked) {
      window.__homePanelXAnimeXhrHooked = true;
      const originalOpen = xhrProto.open;
      const originalSend = xhrProto.send;
      xhrProto.open = function (method, url, ...rest) {
        this.__homePanelUrl = url;
        return originalOpen.call(this, method, url, ...rest);
      };
      xhrProto.send = function (...args) {
        if (isApiUrl(this.__homePanelUrl)) {
          this.addEventListener('load', () => {
            try { collectApiPayload(this.responseText); } catch (_) {}
          });
        }
        return originalSend.apply(this, args);
      };
    }
  } catch (_) {}
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const isRepost = article => {
    const context = article.querySelector('[data-testid="socialContext"]');
    return !!context && /reposted|repost|retweeted|retweet|リポスト|リツイート/i.test(context.textContent || '');
  };
  const extractVideo = video => {
    const urls = [];
    const candidates = [video.currentSrc, video.src,
      ...Array.from(video.querySelectorAll('source'), source => source.src)];
    for (const value of candidates) {
      try {
        const url = new URL(value, location.href);
        if (!url.username && !url.password && !url.port && isPlayableMp4(url.href)) urls.push(url.href);
      } catch (_) {}
    }
    return urls;
  };
  const extract = article => {
    const urls = [];
    for (const video of article.querySelectorAll('video')) urls.push(...extractVideo(video));
    return urls;
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (_) {}
  const seen = new Set(Array.isArray(saved.urls) ? saved.urls : []);
  const wasBackfillComplete = saved.backfillComplete === true;
  const previousLastDiscovered = Number(saved.lastDiscovered) || 0;
  // Every startup scrolls through the media timeline and collects
  // everything; seen URLs are only used to avoid re-sending known items.
  const discovered = new Set(), sent = new Set();
  let batch = [], sentCount = 0, scannedPosts = 0;
  // LRU-refresh: URLs discovered this run move to the end so the cap evicts
  // the stalest entries first. Persisted after every sent batch so a crash
  // or phase timeout does not lose the seen set.
  const persist = () => {
    saved.urls = [...seen].filter(url => !discovered.has(url))
      .concat([...discovered]).slice(-12000);
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch (_) {}
  };
  const send = () => {
    if (!batch.length || !window.chrome?.webview?.postMessage) return;
    window.chrome.webview.postMessage({ type: 'homepanel-x-anime-media', urls: batch });
    sentCount += batch.length;
    batch = [];
    persist();
  };
  const collect = urls => {
    let newlyDiscovered = 0;
    for (const url of urls) {
      // "Newly discovered" means not in the persisted seen set, so a
      // completed backfill can stop once screens show only known items.
      if (!discovered.has(url) && !seen.has(url)) newlyDiscovered++;
      discovered.add(url);
      if (seen.has(url) || sent.has(url)) continue;
      sent.add(url);
      batch.push(url);
      if (batch.length >= 80) send();
    }
    return newlyDiscovered;
  };
  const scan = () => {
    let newlyDiscovered = 0;
    if (apiUrls.size) newlyDiscovered += collect([...apiUrls]);
)JS" LR"JS(
    // Actually-loaded progressive MP4s also surface as resource entries
    // even when the element itself only holds a blob: URL.
    try {
      const perfUrls = [];
      for (const entry of performance.getEntriesByType('resource')) {
        const name = String(entry?.name || '');
        if (isPlayableMp4(name) && !/segment/i.test(name)) {
          perfUrls.push(name);
        }
      }
      if (perfUrls.length) {
        const before = discovered.size;
        newlyDiscovered += collect(perfUrls);
        perfDiscovered += discovered.size - before;
      }
    } catch (_) {}
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      if (isRepost(article)) continue;
      scannedPosts++;
      newlyDiscovered += collect(extract(article));
    }
    // The profile Media tab is a grid of video cells, not tweet articles;
    // scan video elements directly so grid-only layouts still collect.
    for (const video of document.querySelectorAll('video')) {
      const article = typeof video.closest === 'function'
        ? video.closest('article[data-testid="tweet"]') : null;
      if (article && isRepost(article)) continue;
      if (!article) scannedPosts++;
      newlyDiscovered += collect(extractVideo(video));
    }
    return newlyDiscovered;
  };
  const report = result => {
    runtime.result = result;
    runtime.sentCount = sentCount;
    runtime.scannedPosts = scannedPosts;
    runtime.discovered = discovered.size;
    runtime.apiDiscovered = apiDiscovered;
    runtime.perfDiscovered = perfDiscovered;
    runtime.backfillComplete = saved.backfillComplete === true;
    try {
      window.chrome?.webview?.postMessage({
        type: 'homepanel-x-anime-status', result,
        scannedPosts, discovered: discovered.size, sentCount, apiDiscovered, perfDiscovered
      });
    } catch (_) {}
  };
  const run = async () => {
    const startedAt = Date.now();
    // Collect for 10 seconds only, stopping earlier once scrolling stops
    // producing updates (see idleChecks below), then hand the startup X
    // session over to the Following like automation.
    const deadline = startedAt + 10000;
    let stableBottom = 0, previousHeight = 0, steps = 0, emptyScreens = 0;
    let idleChecks = 0;
    let result = 'deadline';
    try {
      await sleep(600);
      window.scrollTo(0, 0);
      await sleep(300);
      while (Date.now() < deadline) {
        const newlyDiscovered = scan();
        if (discovered.size === 0 && Date.now() - startedAt >= 8000) {
          result = 'no-content';
          break;
        }
        if (wasBackfillComplete && previousLastDiscovered > 0) {
          emptyScreens = newlyDiscovered === 0 ? emptyScreens + 1 : 0;
          if (emptyScreens >= 6) {
            result = 'complete-known';
            break;
          }
        }
        const before = document.documentElement.scrollHeight;
        const scrollBefore = window.scrollY;
        window.scrollBy({ top: Math.max(500, Math.floor(innerHeight * 0.82)), behavior: 'instant' });
        await sleep(850);
        const after = document.documentElement.scrollHeight;
        const atBottom = window.scrollY + innerHeight >= after - 80;
        // Idle termination: no newly discovered items, the page height did
        // not grow, and the scroll position no longer advances. Twelve
        // consecutive idle checks (~5s) mean the timeline stopped
        // updating, so end instead of scrolling until the deadline.
        idleChecks = discovered.size > 0 && newlyDiscovered === 0 &&
            after === before && window.scrollY === scrollBefore
          ? idleChecks + 1 : 0;
        if (idleChecks >= 6) {
          if (atBottom) saved.backfillComplete = true;
          result = 'idle-complete';
          break;
        }
        // Never treat an empty page as a completed backfill: content may
        // simply not have rendered yet (or the layout may have changed).
        stableBottom = discovered.size > 0 && atBottom &&
            after === previousHeight && after === before
          ? stableBottom + 1 : 0;
        previousHeight = after;
        steps++;
        if (stableBottom >= 7) {
          saved.backfillComplete = true;
          result = 'complete';
          break;
        }
      }
      if (result !== 'no-content') scan();
      send();
      if (discovered.size > 0) saved.lastDiscovered = discovered.size;
      saved.backfillScrollY = 0;
      saved.lastRunAt = Date.now();
      persist();
      report(result);
    } catch (_) {
      try { send(); } catch (_) {}
      persist();
      report('error');
    }
    // Resume the previous X like automation for the rest of the startup
    // session: it runs on the home timeline, not this media grid.
    try { location.assign('https://x.com/home?homepanel=startup-like'); } catch (_) {}
  };
  setTimeout(() => { void run(); }, 1200);
  return true;
})()
)JS";
