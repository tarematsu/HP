// TwiVideo collection, ported from the native HomePanel
// collector: visit trending -> ranking -> like, gather
// /api/video.php?id= links (50 per page) plus direct
// video.twimg.com URLs, then hand them to the local relay
// (scripts/collect-relay.py) which resolves redirects and
// imports to the cloud. Runs only in the small dedicated
// Chromium window launched by scripts/twivideo-window.sh.
(() => {
  const PAGES = ['?trending', '?ranking', '?like'];
  const KEY = 'felis-twivideo-collect';
  const RELAY = 'http://127.0.0.1:17331/collect';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const pageIndex = PAGES.findIndex((p) => location.search.includes(p.slice(1)));
  if (pageIndex < 0) return;

  function loadState() {
    try {
      const state = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (state && Date.now() - state.started < 10 * 60_000) return state;
    } catch {}
    return { started: Date.now(), apiUrls: [], urls: [] };
  }

  function normalizeApiLink(raw) {
    try {
      const url = new URL(raw, location.origin);
      if (!/(^|\.)twivideo\.net$/i.test(url.hostname) ||
          url.pathname !== '/api/video.php') return null;
      const id = url.searchParams.get('id');
      return id ? url.origin + '/api/video.php?id=' + encodeURIComponent(id) : null;
    } catch { return null; }
  }

  function collectFromDom(state) {
    const api = new Set(state.apiUrls);
    const direct = new Set(state.urls);
    for (const anchor of document.querySelectorAll('a[href]')) {
      const link = normalizeApiLink(anchor.getAttribute('href'));
      if (link) api.add(link);
    }
    const html = document.documentElement?.innerHTML || '';
    for (const match of html.matchAll(
        /(?:https?:\/\/(?:www\.)?twivideo\.net)?\/api\/video\.php\?id=[A-Za-z0-9_-]+/gi)) {
      const link = normalizeApiLink(match[0]);
      if (link) api.add(link);
    }
    for (const match of html.matchAll(
        /https:\/\/(?:video|pbs)\.twimg\.com\/[^"'\\\s<>]+/g)) {
      direct.add(match[0]);
    }
    state.apiUrls = [...api].slice(0, 240);
    state.urls = [...direct].slice(0, 80);
  }

  async function run() {
    // Remove ads in-page (the tablet also uses ad-blocking
    // DNS): hide ad slots, drop foreign iframes and fixed
    // overlay banners, and neutralize popups.
    const style = document.createElement('style');
    style.textContent =
      'ins.adsbygoogle,[id^="google_ads"],[id*="ad-container"],' +
      '[class*="ad-slot"],[class*="ad_container"],[data-ad],' +
      '[data-adunit],[aria-label*="広告"],[title*="広告"],' +
      'iframe[src*="doubleclick"],iframe[src*="googlesyndication"],' +
      'iframe[src*="adservice"],iframe[src*="popads"],' +
      'iframe[src*="exoclick"],iframe[src*="trafficjunky"]' +
      '{display:none!important;visibility:hidden!important;' +
      'pointer-events:none!important}';
    document.head?.appendChild(style);
    const sweepAds = () => {
      for (const frame of document.querySelectorAll('iframe')) {
        const src = frame.getAttribute('src') || '';
        if (src && !/twivideo\.net/.test(src)) frame.remove();
      }
      for (const el of document.querySelectorAll('body *')) {
        const marker = (el.id + ' ' + el.className).toString();
        if (/(広告|advert|sponsor|promotion|ad[-_ ]?(popup|modal|overlay|interstitial|banner))/i
            .test(marker)) {
          el.style.setProperty('display', 'none', 'important');
          continue;
        }
        // Fixed/sticky overlay banners pinned to the bottom
        // that are not part of the site chrome.
        const rect = el.getBoundingClientRect?.();
        if (rect && rect.height > 40 && rect.height < 260 &&
            rect.width > window.innerWidth * 0.7 &&
            rect.bottom > window.innerHeight - 4 &&
            getComputedStyle(el).position === 'fixed' &&
            !el.querySelector('a[href*="/api/video.php"]')) {
          el.style.setProperty('display', 'none', 'important');
        }
      }
    };
    sweepAds();
    let sweepQueued = false;
    new MutationObserver(() => {
      if (sweepQueued) return;
      sweepQueued = true;
      setTimeout(() => { sweepQueued = false; sweepAds(); }, 500);
    }).observe(document.documentElement, { childList: true, subtree: true });

    const state = loadState();
    if (pageIndex === 0) {
      // Trending is always the first page of a session. (No
      // marker in the URL: twivideo.net treats extra query
      // params and hashes as unknown pages.)
      state.started = Date.now(); state.apiUrls = []; state.urls = [];
    }
    // Scroll to load more cards, collecting as we go.
    for (let step = 0; step < 6; step += 1) {
      sweepAds();
      collectFromDom(state);
      window.scrollBy(0, window.innerHeight * 0.9);
      await sleep(1_200);
    }
    collectFromDom(state);
    localStorage.setItem(KEY, JSON.stringify(state));
    document.title = 'TwiVideo収集 ' + (pageIndex + 1) + '/3 API ' +
      state.apiUrls.length + '件';

    if (pageIndex < PAGES.length - 1) {
      location.href = 'https://twivideo.net/' + PAGES[pageIndex + 1];
      return;
    }
    localStorage.removeItem(KEY);
    try {
      const response = await fetch(RELAY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiUrls: state.apiUrls, urls: state.urls }),
      });
      const result = await response.json().catch(() => ({}));
      document.title = 'TwiVideo収集完了 ' + JSON.stringify(result);
    } catch (error) {
      document.title = 'TwiVideo収集失敗 ' + error;
    }
  }
  run();
})();
