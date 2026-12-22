// X auto-like, ported from the native HomePanel spec:
// Following tab, normal posts only (no ads / reposts /
// NG words), random 4/7/9s waits, same-author cooldown
// 2-7 days, max 3 attempts per post, 2-minute session cap.
// Runs only in the small dedicated Chromium window on the
// tablet (see ../scripts/x-like-window.sh); the launcher
// opens x.com/home and this script does one session, then
// stops. NG words: edit NG_WORDS below (the native list of
// 274 was not carried over; add terms as needed).
(() => {
  const NG_WORDS = [];
  const SESSION_MS = 2 * 60_000;
  const WAITS = [4_000, 7_000, 9_000];
  const KEY = 'felis-x-like-cooldown';
  const started = Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function cooldowns() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); }
    catch { return {}; }
  }
  function saveCooldowns(map) {
    try { localStorage.setItem(KEY, JSON.stringify(map)); } catch {}
  }

  async function ensureFollowing() {
    for (let i = 0; i < 20; i += 1) {
      const tab = [...document.querySelectorAll('[role="tab"]')]
        .find((t) => /フォロー中|Following/.test(t.textContent || ''));
      if (tab) {
        if (tab.getAttribute('aria-selected') !== 'true') tab.click();
        return true;
      }
      await sleep(1_000);
    }
    return false;
  }

  function eligible(article, map) {
    const text = article.innerText || '';
    if (/プロモーション|Promoted|リポスト|Reposted/.test(text)) return null;
    if (NG_WORDS.some((w) => w && text.includes(w))) return null;
    const authorLink = article.querySelector('a[href^="/"][role="link"]');
    const author = authorLink?.getAttribute('href')?.slice(1) || '';
    if (!author || (map[author] && map[author] > Date.now())) return null;
    const like = article.querySelector('[data-testid="like"]');
    if (!like) return null; // already liked shows unlike
    return { author, like };
  }

  async function run() {
    if (!await ensureFollowing()) return;
    await sleep(2_000);
    const map = cooldowns();
    const attempts = new Map();
    while (Date.now() - started < SESSION_MS) {
      const articles = [...document.querySelectorAll('article')];
      let acted = false;
      for (const article of articles) {
        if (Date.now() - started >= SESSION_MS) break;
        const found = eligible(article, map);
        if (!found) continue;
        const key = found.author + (article.innerText || '').slice(0, 80);
        if ((attempts.get(key) || 0) >= 3) continue;
        attempts.set(key, (attempts.get(key) || 0) + 1);
        found.like.click();
        const days = 2 + Math.random() * 5; // 2-7 days
        map[found.author] = Date.now() + days * 86_400_000;
        saveCooldowns(map);
        acted = true;
        await sleep(pick(WAITS));
      }
      if (!acted) {
        window.scrollBy(0, window.innerHeight * 0.9);
        await sleep(2_500);
      }
    }
  }
  run();
})();
