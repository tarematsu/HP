constexpr wchar_t kNativeMediaXAnimeCollectorScript[] = LR"JS(
(() => {
  if (location.hostname !== 'x.com' || location.pathname.toLowerCase() !== '/kaiyoyagi/media' ||
      !/(?:^|[?&])homepanel=startup(?:&|$)/.test(location.search)) return false;
  const runtime = window.__homePanelXAnimeCollector || (window.__homePanelXAnimeCollector = {});
  if (runtime.started) return true;
  runtime.started = true;
  const storageKey = 'homepanel:x-anime-media:v1';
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
        if (url.protocol === 'https:' && url.hostname === 'video.twimg.com' &&
            !url.username && !url.password && !url.port &&
            /\.(?:mp4|m3u8)(?:$|[?#])/i.test(url.pathname + url.search)) urls.push(url.href);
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
    runtime.backfillComplete = saved.backfillComplete === true;
    try {
      window.chrome?.webview?.postMessage({
        type: 'homepanel-x-anime-status', result,
        scannedPosts, discovered: discovered.size, sentCount
      });
    } catch (_) {}
  };
  const run = async () => {
    const startedAt = Date.now();
    const deadline = startedAt + 540000;
    let stableBottom = 0, previousHeight = 0, steps = 0, emptyScreens = 0;
    let result = 'deadline';
    try {
      await sleep(1800);
      window.scrollTo(0, 0);
      await sleep(800);
      while (Date.now() < deadline) {
        const newlyDiscovered = scan();
        if (discovered.size === 0 && Date.now() - startedAt >= 60000) {
          result = 'no-content';
          break;
        }
        if (wasBackfillComplete && previousLastDiscovered > 0) {
          emptyScreens = newlyDiscovered === 0 ? emptyScreens + 1 : 0;
          if (emptyScreens >= 20) {
            result = 'complete-known';
            break;
          }
        }
        const before = document.documentElement.scrollHeight;
        window.scrollBy({ top: Math.max(500, Math.floor(innerHeight * 0.82)), behavior: 'instant' });
        await sleep(850);
        const after = document.documentElement.scrollHeight;
        const atBottom = window.scrollY + innerHeight >= after - 80;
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
  };
  setTimeout(() => { void run(); }, 1200);
  return true;
})()
)JS";
