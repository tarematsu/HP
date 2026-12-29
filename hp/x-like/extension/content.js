// X auto-like, ported from the native HomePanel spec:
// Following tab, normal posts only (no ads / reposts /
// NG words), random 4/7/9s waits, same-author cooldown
// 2-7 days, max 3 attempts per post, 2-minute session cap.
// Runs only in the small dedicated Chromium window on the
// tablet (see ../scripts/x-like-window.sh); the launcher
// opens x.com/home and this script does one session, then
// stops. NG words: edit NG_WORDS below (the native list of
// 274 was not carried over; add terms as needed).
//
// Followed-only (2026-12-29): the Following timeline still
// contains ads / suggested posts from accounts the user does
// NOT follow (verified on device), so tab selection alone is
// not proof. Before every like, the author's follow relation
// is confirmed via friendships/show (relationship.source.
// following === true); anything unconfirmed is skipped
// (fail-closed). The web bearer is read from the page's own
// JS bundle and cached in localStorage; it is never logged.
(() => {
  const NG_WORDS = [];
  const SESSION_MS = 2 * 60_000;
  const WAITS = [4_000, 7_000, 9_000];
  const KEY = 'felis-x-like-cooldown';
  const BEARER_KEY = 'felis-x-like-bearer';
  const STATS_KEY = 'felis-x-like-last';
  const started = Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const stats = { ts: new Date().toISOString(), checked: 0,
    confirmed: 0, notFollowing: 0, liked: [], aborted: null };

  function cooldowns() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); }
    catch { return {}; }
  }
  function saveCooldowns(map) {
    try { localStorage.setItem(KEY, JSON.stringify(map)); } catch {}
  }
  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch {}
  }

  function followingTab() {
    return [...document.querySelectorAll('[role="tab"]')]
      .find((t) => /フォロー中|Following/.test(t.textContent || ''));
  }

  async function ensureFollowing() {
    for (let i = 0; i < 20; i += 1) {
      const tab = followingTab();
      if (tab) {
        if (tab.getAttribute('aria-selected') !== 'true') tab.click();
        // Verify the switch actually happened; liking while the
        // For-you timeline is still shown would hit non-followed
        // accounts, so never proceed on an unverified tab.
        for (let j = 0; j < 20; j += 1) {
          if (tab.getAttribute('aria-selected') === 'true') {
            await sleep(3_000); // let the Following timeline replace
            return followingTab()?.getAttribute('aria-selected') === 'true';
          }
          await sleep(500);
        }
        return false;
      }
      await sleep(1_000);
    }
    return false;
  }

  function myHandle() {
    const href = document.querySelector(
      '[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href') || '';
    const m = href.match(/^\/([A-Za-z0-9_]{1,15})$/);
    return m ? m[1] : null;
  }

  async function extractBearer() {
    const scripts = [...document.scripts].map((s) => s.src)
      .filter((u) => u.includes('abs.twimg.com'));
    for (const u of scripts) {
      try {
        const t = await (await fetch(u)).text();
        const m = t.match(/Bearer (A{10,}[A-Za-z0-9%_-]{20,})/) ||
                  t.match(/"(A{10,}[A-Za-z0-9%_-]{40,})"/);
        if (m) {
          try { localStorage.setItem(BEARER_KEY, m[1]); } catch {}
          return m[1];
        }
      } catch {}
    }
    return null;
  }

  // Returns true only when the relation API positively confirms
  // following. Session-cached; no cross-session cache, so an
  // unfollow takes effect from the next session at the latest.
  const relationCache = new Map();
  let relationBroken = false;
  async function isFollowing(me, author) {
    if (relationCache.has(author)) return relationCache.get(author);
    if (relationBroken) return false;
    const ct0 = document.cookie.match(/ct0=([^;]+)/)?.[1];
    if (!ct0) { relationBroken = true; return false; }
    let bearer = null;
    try { bearer = localStorage.getItem(BEARER_KEY); } catch {}
    if (!bearer) bearer = await extractBearer();
    if (!bearer) { relationBroken = true; return false; }
    const url = '/i/api/1.1/friendships/show.json?source_screen_name=' +
      encodeURIComponent(me) + '&target_screen_name=' +
      encodeURIComponent(author);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const r = await fetch(url, {
          credentials: 'include',
          headers: {
            authorization: 'Bearer ' + bearer,
            'x-csrf-token': ct0,
            'x-twitter-auth-type': 'OAuth2Session',
            'x-twitter-active-user': 'yes',
          },
        });
        if ((r.status === 401 || r.status === 403) && attempt === 0) {
          // Cached bearer may be stale; re-read it from the bundle.
          try { localStorage.removeItem(BEARER_KEY); } catch {}
          bearer = await extractBearer();
          if (!bearer) break;
          continue;
        }
        if (!r.ok) break;
        const j = await r.json().catch(() => null);
        const following = j?.relationship?.source?.following === true;
        relationCache.set(author, following);
        return following;
      } catch { break; }
    }
    // Unconfirmed: skip this author, and stop trusting the
    // relation path for the rest of the session (fail-closed).
    relationBroken = true;
    return false;
  }

  function eligible(article, map, me) {
    // Reposts / suggested / liked-by contexts carry socialContext.
    if (article.querySelector('[data-testid="socialContext"]')) return null;
    const text = article.innerText || '';
    // Ad / suggested markers sit in the header lines; matching the
    // whole body would also drop normal posts mentioning those words.
    const head = text.split('\n').slice(0, 5);
    if (head.some((l) => /^(広告|プロモーション|Promoted|おすすめ|Suggested)$/
        .test(l.trim()))) return null;
    if (/リポスト|Reposted/.test(head.join('\n'))) return null;
    if (NG_WORDS.some((w) => w && text.includes(w))) return null;
    // Outer author only (quoted posts have their own User-Name later).
    const authorLink = article.querySelector(
      '[data-testid="User-Name"] a[href^="/"]');
    const m = (authorLink?.getAttribute('href') || '')
      .match(/^\/([A-Za-z0-9_]{1,15})$/);
    const author = m ? m[1] : '';
    if (!author || author.toLowerCase() === me.toLowerCase()) return null;
    if (map[author] && map[author] > Date.now()) return null;
    // A Follow button in the article means not followed.
    if (article.querySelector('[data-testid$="-follow"]')) return null;
    const like = article.querySelector('[data-testid="like"]');
    if (!like) return null; // already liked shows unlike
    return { author, like };
  }

  async function run() {
    if (!await ensureFollowing()) {
      stats.aborted = 'following-tab-unverified'; saveStats(); return;
    }
    const me = myHandle();
    if (!me) { stats.aborted = 'no-my-handle'; saveStats(); return; }
    saveStats(); // overwrite previous session even if nothing eligible
    const map = cooldowns();
    const attempts = new Map();
    while (Date.now() - started < SESSION_MS) {
      if (followingTab()?.getAttribute('aria-selected') !== 'true') {
        stats.aborted = 'following-tab-lost'; break;
      }
      const articles = [...document.querySelectorAll('article')];
      let acted = false;
      for (const article of articles) {
        if (Date.now() - started >= SESSION_MS) break;
        const found = eligible(article, map, me);
        if (!found) continue;
        const key = found.author + (article.innerText || '').slice(0, 80);
        if ((attempts.get(key) || 0) >= 3) continue;
        attempts.set(key, (attempts.get(key) || 0) + 1);
        stats.checked += 1; saveStats();
        if (!await isFollowing(me, found.author)) {
          stats.notFollowing += 1;
          if (relationBroken) { stats.aborted = 'relation-unconfirmed'; }
          continue;
        }
        stats.confirmed += 1;
        // Re-verify right before clicking: tab, article, button.
        if (followingTab()?.getAttribute('aria-selected') !== 'true' ||
            !article.isConnected ||
            !article.querySelector('[data-testid="like"]')) continue;
        found.like.click();
        stats.liked.push(found.author); saveStats();
        const days = 2 + Math.random() * 5; // 2-7 days
        map[found.author] = Date.now() + days * 86_400_000;
        saveCooldowns(map);
        acted = true;
        await sleep(pick(WAITS));
      }
      if (stats.aborted) break;
      if (!acted) {
        window.scrollBy(0, window.innerHeight * 0.9);
        await sleep(2_500);
      }
    }
    saveStats();
  }
  run().catch((e) => {
    stats.aborted = 'error:' + String(e && e.message || e).slice(0, 80);
    saveStats();
  });
})();
