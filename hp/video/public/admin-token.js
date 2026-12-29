const ADMIN_TOKEN_KEY = 'video-scraper-admin-token';
const ADMIN_TOKEN_COOKIE = 'video_scraper_admin_token';
const COOKIE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const TOKEN_CHANGE_EVENT = 'videoscraper:admin-token-change';

function storageGet(key) {
  try {
    return String(localStorage.getItem(key) || '').trim();
  } catch {
    return '';
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function storageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function cookieGet(name) {
  try {
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const [rawName, ...rest] = part.trim().split('=');
      if (rawName === name) return decodeURIComponent(rest.join('='));
    }
  } catch {}
  return '';
}

function cookieSet(name, value) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Strict; Secure`;
  } catch {}
}

function cookieRemove(name) {
  try {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Strict; Secure`;
  } catch {}
}

function authGate() {
  return document.querySelector('#authGate');
}

function authForm() {
  return document.querySelector('#authForm');
}

function authInput() {
  return document.querySelector('#authTokenInput');
}

function authMessage() {
  return document.querySelector('#authMessage');
}

function player() {
  return document.querySelector('#player');
}

function setAuthMessage(text = '') {
  const target = authMessage();
  if (target) target.textContent = text;
}

export function pauseMediaElements(elements = []) {
  let paused = 0;
  for (const media of elements) {
    try {
      media.pause();
      paused += 1;
    } catch {}
  }
  return paused;
}

function releaseLockedPresentation() {
  const targetPlayer = player();
  if (targetPlayer) pauseMediaElements(targetPlayer.querySelectorAll('video, audio'));

  try {
    globalThis.screen?.orientation?.unlock?.();
  } catch {}

  try {
    globalThis.VideoPlayerNative?.lockOrientation?.('');
  } catch {}

  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  } catch {}
}

function releasePresentationIfLocked() {
  if (document.body.classList.contains('is-locked')) releaseLockedPresentation();
}

function applyAccessState(unlocked) {
  if (!unlocked) releaseLockedPresentation();

  document.body.classList.toggle('is-authenticated', unlocked);
  document.body.classList.toggle('is-locked', !unlocked);
  document.body.classList.remove('is-auth-pending');

  const gate = authGate();
  if (gate) gate.hidden = unlocked;

  const targetPlayer = player();
  if (targetPlayer) {
    if (unlocked) targetPlayer.removeAttribute('inert');
    else targetPlayer.setAttribute('inert', '');
  }

  document.title = unlocked ? 'VideoPlayer' : '認証';
}

function emitTokenChange() {
  const stored = Boolean(readAdminToken());
  applyAccessState(stored);
  window.dispatchEvent(new CustomEvent(TOKEN_CHANGE_EVENT, {
    detail: { stored }
  }));
}

// xxx-reset-v1: a malformed stored token (paste accident,
// old format, corruption) was trusted forever: the gate
// unlocked, every fetch failed, and nothing cleared it.
// Validate shape on read and self-heal by clearing.
export function validAdminTokenShape(value) {
  const token = String(value || '').trim();
  return token.length > 0 && token.length <= 1024
    && !/[\s\u0000-\u001f\u007f]/.test(token);
}

export function readAdminToken() {
  const stored = storageGet(ADMIN_TOKEN_KEY);
  if (stored && !validAdminTokenShape(stored)) {
    storageRemove(ADMIN_TOKEN_KEY);
  } else if (stored) {
    return stored;
  }
  const cookie = cookieGet(ADMIN_TOKEN_COOKIE);
  if (cookie && !validAdminTokenShape(cookie)) {
    cookieRemove(ADMIN_TOKEN_COOKIE);
    return '';
  }
  return cookie;
}

export function clearAdminToken() {
  storageRemove(ADMIN_TOKEN_KEY);
  cookieRemove(ADMIN_TOKEN_COOKIE);
  setAuthMessage('');
  emitTokenChange();
}

function saveAdminToken(token) {
  const value = String(token || '').trim();
  if (!value) return '';
  storageSet(ADMIN_TOKEN_KEY, value);
  cookieSet(ADMIN_TOKEN_COOKIE, value);
  setAuthMessage('');
  emitTokenChange();
  return value;
}

// xxx-black-v1: a hung fetch (cloud stall, deploy
// window) used to pend forever -- the player sat black
// with moving=true and dead swipes. Bound every admin
// fetch; callers surface the error and can retry.
const ADMIN_FETCH_TIMEOUT_MS = 15000;

async function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(), ADMIN_FETCH_TIMEOUT_MS);
  const callerSignal = init.signal;
  const forwardAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener(
      'abort', forwardAbort, { once: true });
  }
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener(
      'abort', forwardAbort);
  }
}

export async function verifyAdminToken(token) {
  const value = String(token || '').trim();
  if (!value) return false;

  // Token verification must not touch D1: the previous exclusions-status
  // endpoint reads D1, so a correct token was rejected whenever the D1
  // daily row-read limit was exceeded.
  const response = await fetchWithTimeout('/api/admin/verify', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      authorization: `Bearer ${value}`
    }
  });

  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return true;
}

export async function requestAdminToken(options = {}) {
  const {
    force = false,
    reason = ''
  } = options;

  const existing = readAdminToken();
  if (!force && existing) {
    emitTokenChange();
    return existing;
  }

  const input = authInput();
  if (input) {
    applyAccessState(false);
    if (reason) setAuthMessage(reason);
    input.focus();
    return '';
  }

  const entered = window.prompt('ADMIN_TOKEN');
  if (entered === null) return '';

  const token = String(entered || '').trim();
  if (!token) {
    clearAdminToken();
    return '';
  }

  try {
    if (await verifyAdminToken(token)) return saveAdminToken(token);
    clearAdminToken();
    return '';
  } catch {
    setAuthMessage('認証サーバーへ接続できません');
    return '';
  }
}

export async function adminFetch(input, init = {}, options = {}) {
  const reason = options.reason || '';
  const token = readAdminToken() || await requestAdminToken({ reason });
  if (!token) throw new Error('ADMIN_TOKEN未設定');

  const headers = new Headers(init.headers || {});
  headers.set('authorization', `Bearer ${token}`);

  let response = await fetchWithTimeout(input, {
    ...init,
    credentials: 'same-origin',
    headers
  });

  if (response.status !== 401 && response.status !== 403) return response;

  clearAdminToken();
  await requestAdminToken({
    force: true,
    reason: '認証してください。'
  });

  const refreshed = readAdminToken();
  if (!refreshed) return response;

  const retryHeaders = new Headers(init.headers || {});
  retryHeaders.set('authorization', `Bearer ${refreshed}`);
  response = await fetchWithTimeout(input, {
    ...init,
    credentials: 'same-origin',
    headers: retryHeaders
  });
  return response;
}

export function initializeAuthGate() {
  if (document.body.dataset.authGateInitialized === 'true') return;
  document.body.dataset.authGateInitialized = 'true';

  const form = authForm();
  const input = authInput();
  const submitButton = document.querySelector('#authSubmitButton');

  document.addEventListener('fullscreenchange', releasePresentationIfLocked);
  globalThis.screen?.orientation?.addEventListener?.('change', releasePresentationIfLocked);

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const token = String(input?.value || '').trim();
    if (!token) {
      clearAdminToken();
      setAuthMessage('');
      return;
    }

    if (submitButton) submitButton.disabled = true;
    setAuthMessage('確認中');
    try {
      if (await verifyAdminToken(token)) {
        if (input) input.value = '';
        saveAdminToken(token);
        return;
      }
      clearAdminToken();
      setAuthMessage('認証できません');
      input?.focus();
    } catch {
      setAuthMessage('認証サーバーへ接続できません');
      input?.focus();
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  window.addEventListener(TOKEN_CHANGE_EVENT, () => {
    if (!readAdminToken()) input?.focus();
  });

  emitTokenChange();
}

export async function ensureViewerAdminTokenPrompt() {
  initializeAuthGate();
  const existing = readAdminToken();
  if (existing) return existing;
  applyAccessState(false);
  authInput()?.focus();
  return '';
}
