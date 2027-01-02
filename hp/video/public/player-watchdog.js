// xxx-black-v2: last-resort black-screen recovery for
// the web player. Classic script (CSP-safe, like
// auth-pending.js) so it runs even when the module
// scripts fail to load. If the page stays auth-pending,
// or authenticated with no ready video and no message,
// past a grace period, reload automatically (bounded:
// at most 2 reloads per 10 minutes, tracked in
// sessionStorage). No reload button is ever shown
// (2027-01-02 user instruction: auto-recovery only,
// including mid-playback stalls).
(() => {
  const startedAt = Date.now();
  const KEY = 'felis-player-auto-reloads';
  const MAX_RELOADS = 2;
  const WINDOW_MS = 10 * 60 * 1000;

  const usable = () => {
    const body = document.body;
    if (!body || body.classList.contains('is-auth-pending')) {
      return false;
    }
    const gate = document.querySelector('#authGate');
    if (gate && !gate.hidden) {
      const style = getComputedStyle(gate);
      if (style.display !== 'none'
        && style.visibility !== 'hidden') return true;
    }
    const message = document.querySelector('#message');
    if (message && !message.hidden
      && message.textContent.trim()) return true;
    const video = document.querySelector('video.is-active');
    return Boolean(video && video.readyState >= 2);
  };

  const loading = () => {
    const loader = document.querySelector('#loader');
    return Boolean(loader && !loader.hidden);
  };

  const autoReload = () => {
    let stamps = [];
    try {
      stamps = JSON.parse(sessionStorage.getItem(KEY) || '[]')
        .filter((t) => Date.now() - t < WINDOW_MS);
    } catch {}
    if (stamps.length >= MAX_RELOADS) return;
    stamps.push(Date.now());
    try {
      sessionStorage.setItem(KEY, JSON.stringify(stamps));
    } catch {}
    location.reload();
  };

  const check = () => {
    if (usable()) return;
    // A visible loader means work is in flight; give it
    // longer before calling the screen dead.
    const graceMs = loading() ? 45000 : 20000;
    if (Date.now() - startedAt >= graceMs) autoReload();
  };

  window.setInterval(check, 5000);
})();
