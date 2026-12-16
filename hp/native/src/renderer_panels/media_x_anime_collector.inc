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
  const extract = article => {
    const urls = [];
    for (const video of article.querySelectorAll('video')) {
      const candidates = [video.currentSrc, video.src,
        ...Array.from(video.querySelectorAll('source'), source => source.src)];
      for (const value of candidates) {
        try {
          const url = new URL(value, location.href);
          if (url.protocol === 'https:' && url.hostname === 'video.twimg.com' &&
              !url.username && !url.password && !url.port &&
              /\.(?:mp4|m4s|m3u8)(?:$|[?#])/i.test(url.pathname + url.search)) urls.push(url.href);
        } catch (_) {}
      }
    }
    return urls;
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (_) {}
  const seen = new Set(Array.isArray(saved.urls) ? saved.urls : []);
  const deepBackfill = saved.backfillComplete !== true;
  const discovered = new Set(), sent = new Set();
  let batch = [], sentCount = 0, scannedPosts = 0;
  const send = () => {
    if (!batch.length || !window.chrome?.webview?.postMessage) return;
    window.chrome.webview.postMessage({ type: 'homepanel-x-anime-media', urls: batch });
    sentCount += batch.length;
    batch = [];
  };
  const scan = () => {
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      if (isRepost(article)) continue;
      scannedPosts++;
      for (const url of extract(article)) {
        discovered.add(url);
        if (seen.has(url) || sent.has(url)) continue;
        sent.add(url);
        batch.push(url);
        if (batch.length >= 80) send();
      }
    }
  };
  const run = async () => {
    const deadline = Date.now() + 112000;
    let stableBottom = 0, previousHeight = 0, steps = 0;
    try {
      await sleep(1800);
      const resumeY = deepBackfill ? Math.max(0, Number(saved.backfillScrollY) || 0) : 0;
      window.scrollTo(0, resumeY);
      await sleep(800);
      while (Date.now() < deadline) {
        scan();
        if (!deepBackfill && steps >= 10) break;
        const before = document.documentElement.scrollHeight;
        window.scrollBy({ top: Math.max(500, Math.floor(innerHeight * 0.82)), behavior: 'instant' });
        await sleep(850);
        const after = document.documentElement.scrollHeight;
        const atBottom = window.scrollY + innerHeight >= after - 80;
        stableBottom = deepBackfill && atBottom && after === previousHeight && after === before
          ? stableBottom + 1 : 0;
        previousHeight = after;
        steps++;
        if (deepBackfill && stableBottom >= 7) {
          saved.backfillComplete = true;
          saved.backfillScrollY = 0;
          break;
        }
      }
      scan();
      send();
      saved.urls = [...new Set([...seen, ...discovered])].slice(-12000);
      if (deepBackfill && saved.backfillComplete !== true)
        saved.backfillScrollY = Math.max(0, window.scrollY);
      if (!deepBackfill) saved.backfillScrollY = 0;
      saved.lastRunAt = Date.now();
      try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch (_) {}
      runtime.result = 'complete';
      runtime.sentCount = sentCount;
      runtime.scannedPosts = scannedPosts;
      runtime.backfillComplete = saved.backfillComplete === true;
    } catch (_) {
      send();
      runtime.result = 'error';
    }
  };
  setTimeout(() => { void run(); }, 1200);
  return true;
})()
)JS";