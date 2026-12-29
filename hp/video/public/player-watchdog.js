// xxx-black-v1: last-resort black-screen recovery for
// the web player. Classic script (CSP-safe, like
// auth-pending.js) so it runs even when the module
// scripts fail to load. If the page stays auth-pending,
// or authenticated with no ready video and no message,
// past a grace period, offer a reload button instead
// of pure black. Hides itself as soon as the player
// looks usable (gate, message, or ready video).
(() => {
  const startedAt = Date.now();
  let button = null;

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

  const hide = () => {
    if (button) button.hidden = true;
  };

  const show = () => {
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.id = 'playerRecoveryButton';
      button.textContent = '再読み込み';
      button.addEventListener(
        'click', () => location.reload());
      document.body.appendChild(button);
    }
    button.hidden = false;
  };

  const check = () => {
    if (usable()) {
      hide();
      return;
    }
    // A visible loader means work is in flight; give it
    // longer before calling the screen dead.
    const graceMs = loading() ? 45000 : 20000;
    if (Date.now() - startedAt >= graceMs) show();
  };

  window.setInterval(check, 5000);
})();
