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
    return { started: Date.now(), apiUrls: [], urls: [], pages: [] };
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
      state.pages = [];
    }
    if (!Array.isArray(state.pages)) state.pages = [];

    // Ported from the native collector's scrollPageToBottom:
    // keep scrolling every scrollable target until all of
    // them sit at their bottom AND the page height and the
    // collected link count stay unchanged for several
    // rounds (lazy-loaded cards grow the height). A fixed
    // number of scrolls moved to the next page while still
    // mid-page and missed the cards below.
    const scrollableTargets = () => {
      const root = document.scrollingElement || document.documentElement;
      const targets = root ? [root] : [];
      for (const element of document.querySelectorAll('body *')) {
        if (!element || element.clientHeight <= 0 ||
            element.scrollHeight <= element.clientHeight + 40) continue;
        const overflowY = getComputedStyle(element).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll' ||
            overflowY === 'overlay') targets.push(element);
      }
      return [...new Set(targets)];
    };
    const pageHeight = () => {
      const root = document.scrollingElement || document.documentElement;
      return Math.max(root?.scrollHeight || 0,
                      document.body?.scrollHeight || 0);
    };
    const scrollToBottom = async () => {
      let steps = 0, stableRounds = 0;
      let previousHeight = -1, previousApiCount = -1;
      // 120 steps x ~0.35s plus bottom waits stays well
      // inside the relay's 5-minute window for 3 pages.
      for (; steps < 120 && stableRounds < 6; steps += 1) {
        let moved = false;
        for (const element of scrollableTargets()) {
          const maxTop = Math.max(0, element.scrollHeight - element.clientHeight);
          if (maxTop - element.scrollTop <= 24) continue;
          const delta = Math.max(320, Math.floor(element.clientHeight * 0.8));
          const nextTop = Math.min(maxTop, element.scrollTop + delta);
          if (element === (document.scrollingElement || document.documentElement)) {
            window.scrollTo({ top: nextTop, behavior: 'instant' });
          } else {
            element.scrollTop = nextTop;
          }
          element.dispatchEvent(new Event('scroll', { bubbles: true }));
          moved = true;
        }
        // Collect along the way in case cards are dropped
        // from the DOM after scrolling past them.
        if (steps % 4 === 3) collectFromDom(state);
        const height = pageHeight();
        const apiCount =
          document.querySelectorAll('a[href*="/api/video.php"]').length;
        if (moved || height !== previousHeight || apiCount !== previousApiCount) {
          stableRounds = 0;
        } else {
          // At the bottom of every target with no growth
          // and no new links: count a stable round and
          // wait longer so slow lazy loads can still land.
          stableRounds += 1;
        }
        previousHeight = height;
        previousApiCount = apiCount;
        document.title = 'TwiVideo収集 ' + (pageIndex + 1) + '/3 ' +
          'スクロール中 API ' + apiCount + '件';
        await sleep(moved ? 350 : 600);
      }
      collectFromDom(state);
      const root = document.scrollingElement || document.documentElement;
      return {
        steps,
        scrollTop: Math.round(root?.scrollTop || 0),
        scrollHeight: pageHeight(),
        clientHeight: root?.clientHeight || window.innerHeight,
        atBottom: pageHeight() - (root?.scrollTop || 0) -
          (root?.clientHeight || window.innerHeight) <= 24,
      };
    };

    // Let the first cards render, then scroll to the very
    // bottom twice (native did the same): the second pass
    // catches content lazy-loaded during the pause.
    const apiBefore = state.apiUrls.length;
    await sleep(1_800);
    sweepAds();
    collectFromDom(state);
    let scroll = await scrollToBottom();
    await sleep(1_200);
    sweepAds();
    const second = await scrollToBottom();
    scroll = { ...second, steps: scroll.steps + second.steps };
    collectFromDom(state);
    state.pages[pageIndex] = {
      page: PAGES[pageIndex],
      apiAdded: state.apiUrls.length - apiBefore,
      apiTotal: state.apiUrls.length,
      steps: scroll.steps,
      scrollTop: scroll.scrollTop,
      scrollHeight: scroll.scrollHeight,
      clientHeight: scroll.clientHeight,
      atBottom: scroll.atBottom,
    };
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
        body: JSON.stringify({
          apiUrls: state.apiUrls, urls: state.urls, pages: state.pages,
        }),
      });
      const result = await response.json().catch(() => ({}));
      document.title = 'TwiVideo収集完了 ' + JSON.stringify(result);
    } catch (error) {
      document.title = 'TwiVideo収集失敗 ' + error;
    }
  }
  run();
})();
