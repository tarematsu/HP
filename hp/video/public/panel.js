// HomePanel Web dashboard (Debian / Surface Go kiosk).
//
// Display only: Stationhead playback, the CO2 sensor daemon and
// Hey Muse stay resident outside the browser, so this page is a
// light read-only view over the existing /v1/dashboard.json
// payload (weather / octopus / environment / switchbot /
// stationhead), plus the media cards the native panel had
// (YouTube playlist embed, TVer episode links from the
// existing R2 feed, X timeline). It polls every 5 minutes
// with ETag
// revalidation and renders the cached payload first, so a slow
// or failed refresh never blanks the panel. No new D1 reads or
// writes are introduced: the dashboard snapshot is the same one
// the native panel already fetches, cached in the Worker.

// Tauri widget windows load this same page with
// ?widget=felis|cards|media: one frameless window per
// widget on the desktop, instead of the full kiosk panel.
// No parameter keeps the kiosk layout unchanged.
export function widgetMode(search) {
  const value = new URLSearchParams(search ?? '').get('widget');
  return ['felis', 'cards', 'media'].includes(value) ? value : '';
}
const TOKEN_KEY = 'hp-panel-token';
const CACHE_KEY = 'hp-panel-cache';
const POLL_MS = 5 * 60_000;
const TVER_POLL_MS = 30 * 60_000;
// Same playlist the native panel played (see
// hp/cloud/src/youtube_playlist_start.js).
export const YOUTUBE_PLAYLIST_ID = 'PLMWqSdpIVl30';
export function youtubeEmbedUrl() {
  return 'https://www.youtube-nocookie.com/embed/videoseries'
    + `?list=${YOUTUBE_PLAYLIST_ID}`
    + '&autoplay=1&mute=1&loop=1&playsinline=1&rel=0&enablejsapi=1';
}
// The native X panel showed this account's media tab.
export const X_ACCOUNT = 'KaiyoYagi';
export function xTimelineUrl() {
  return 'https://syndication.twitter.com/srv/timeline-profile'
    + `/screen-name/${X_ACCOUNT}`;
}
export function tverEpisodeLabel(episode) {
  const title = typeof record(episode).title === 'string'
    ? episode.title.trim() : '';
  if (title) return title;
  const url = String(record(episode).url ?? '');
  const id = url.match(/\/episodes\/([A-Za-z0-9_-]+)/)?.[1];
  return id ? `エピソード ${id}` : 'TVerエピソード';
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function list(value) {
  return Array.isArray(value) ? value : [];
}
export function yen(value) {
  const n = num(value);
  return n === null ? '--' : `¥${Math.round(n).toLocaleString('ja-JP')}`;
}

// Port of hp/native/src/electricity_cost.h EstimateYen: cloud
// tariff fields win per-field, compiled constants are fallback.
const TARIFF_FALLBACK = {
  basicYenPerDay30A: 36.90,
  tier1LimitKwh: 120,
  tier2LimitKwh: 300,
  tier1YenPerKwh: 19.95,
  tier2YenPerKwh: 25.15,
  tier3YenPerKwh: 28.54,
  fuelAdjustmentYenPerKwh: 8.44,
  renewableLevyYenPerKwh: 4.18,
  governmentSubsidyYenPerKwh: 0,
};
function tariffField(tariff, name, low, high) {
  const value = num(record(tariff)[name]);
  return value !== null && value >= low && value <= high
    ? value : TARIFF_FALLBACK[name];
}
export function estimateYen(usageKwh, tariff) {
  const usage = num(usageKwh);
  if (usage === null || usage <= 0) return null;
  const basic = tariffField(tariff, 'basicYenPerDay30A', 0, 1000);
  const tier1Limit = tariffField(tariff, 'tier1LimitKwh', 1, 10000);
  const tier2Limit = Math.max(tier1Limit,
    tariffField(tariff, 'tier2LimitKwh', 1, 10000));
  const tier1 = Math.min(usage, tier1Limit);
  const tier2 = Math.min(Math.max(usage - tier1Limit, 0), tier2Limit - tier1Limit);
  const tier3 = Math.max(usage - tier2Limit, 0);
  const energy = tier1 * tariffField(tariff, 'tier1YenPerKwh', 0, 500)
    + tier2 * tariffField(tariff, 'tier2YenPerKwh', 0, 500)
    + tier3 * tariffField(tariff, 'tier3YenPerKwh', 0, 500);
  const adjustments = usage * (
    tariffField(tariff, 'fuelAdjustmentYenPerKwh', -50, 100)
    + tariffField(tariff, 'renewableLevyYenPerKwh', 0, 50)
    - tariffField(tariff, 'governmentSubsidyYenPerKwh', 0, 50));
  return Math.max(0, basic * 30 + energy + adjustments);
}

export function weatherSymbol(icon) {
  const code = String(icon ?? '');
  if (code.startsWith('1')) return '☀';
  if (code.startsWith('2')) return '☁';
  if (code.startsWith('3')) return '☂';
  if (code.startsWith('4')) return '☃';
  if (code.startsWith('5') || code.startsWith('6')) return '⚡';
  return '・';
}

export function latestEnvironment(environment) {
  const history = list(record(environment).history);
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const point = record(history[i]);
    if (num(point.co2) !== null || num(point.temperature) !== null) {
      return {
        t: num(point.t),
        co2: num(point.co2),
        temperature: num(point.temperature),
        humidity: num(point.humidity),
      };
    }
  }
  return null;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function heading(card, text) {
  card.replaceChildren(el('h2', '', text));
}
function empty(card, text) {
  card.append(el('div', 'empty', text));
}

function renderWeather(card, weather) {
  heading(card, '天気');
  const hourly = record(record(weather).hourly);
  const startHour = num(record(weather).startHour) ?? 0;
  const hours = el('div', 'hours');
  let shown = 0;
  for (let offset = 0; offset < 12; offset += 1) {
    const hour = (startHour + offset) % 24;
    const item = record(hourly[String(hour)]);
    if (!Object.keys(item).length) continue;
    shown += 1;
    const cell = el('div', 'hour');
    cell.append(
      el('div', 'h', `${hour}時`),
      el('div', 'sym', weatherSymbol(item.icon)),
      el('div', 'temp', num(item.temp) === null ? '--' : `${Math.round(item.temp)}°`),
      el('div', 'pop', num(item.pop) === null ? '' : `${Math.round(item.pop)}%`),
    );
    hours.append(cell);
  }
  if (!shown) empty(card, '天気データなし');
  else card.append(hours);
}

function drawLine(canvas, points) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width = canvas.clientWidth * 2;
  const height = canvas.height = canvas.clientHeight * 2;
  ctx.clearRect(0, 0, width, height);
  const values = points.map((p) => p.co2).filter((v) => v !== null);
  if (values.length < 2) return;
  const min = Math.min(...values, 400);
  const max = Math.max(...values, 1000);
  ctx.strokeStyle = '#5ec8e6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  let started = false;
  points.forEach((point, index) => {
    if (point.co2 === null) { started = false; return; }
    const x = (index / Math.max(1, points.length - 1)) * (width - 16) + 8;
    const y = height - 10 - ((point.co2 - min) / (max - min)) * (height - 24);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function renderRoom(card, environment) {
  heading(card, '室内');
  const latest = latestEnvironment(environment);
  if (!latest) { empty(card, 'センサーデータなし'); return; }
  const big = el('div', 'big');
  big.append(document.createTextNode(
    latest.co2 === null ? '--' : String(Math.round(latest.co2))));
  big.append(el('small', '', ' ppm CO2'));
  card.append(big);
  const parts = [];
  if (latest.temperature !== null) parts.push(`${latest.temperature.toFixed(1)}℃`);
  if (latest.humidity !== null) parts.push(`湿度 ${Math.round(latest.humidity)}%`);
  const history = list(record(environment).history)
    .map((point) => ({ co2: num(record(point).co2) }));
  const co2Values = history.map((p) => p.co2).filter((v) => v !== null);
  if (co2Values.length) parts.push(`24h最大 ${Math.round(Math.max(...co2Values))} ppm`);
  card.append(el('div', 'sub', parts.join('　')));
  const canvas = el('canvas', 'chart');
  card.append(canvas);
  requestAnimationFrame(() => drawLine(canvas, history));
}

function drawPie(canvas, slices, total) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width = canvas.height = 320;
  ctx.clearRect(0, 0, size, size);
  const scale = Math.max(CARD_SCALE_YEN, total);
  let angle = -Math.PI / 2;
  slices.forEach((slice, index) => {
    const sweep = (slice.amountYen / scale) * Math.PI * 2;
    ctx.fillStyle = PIE_COLORS[index % PIE_COLORS.length];
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.arc(size / 2, size / 2, size / 2 - 4, angle, angle + sweep);
    ctx.closePath();
    ctx.fill();
    angle += sweep;
  });
  if (total < scale) {
    ctx.fillStyle = '#26313e';
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.arc(size / 2, size / 2, size / 2 - 4, angle, angle + ((scale - total) / scale) * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
}

function shortDate(date) {
  const text = String(date ?? '');
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(text);
  return match ? `${Number(match[1])}/${Number(match[2])}` : text;
}


function drawProfile(canvas, profile) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width = canvas.clientWidth * 2;
  const height = canvas.height = canvas.clientHeight * 2;
  ctx.clearRect(0, 0, width, height);
  const values = profile.flatMap((p) => [p.current, p.previous])
    .filter((v) => v !== null);
  if (!values.length) return;
  const max = Math.max(...values) * 1.1;
  const slot = width / Math.max(1, profile.length);
  const barWidth = Math.min(36, slot / 3);
  profile.forEach((point, index) => {
    const base = height - 34;
    const draw = (value, offset, color) => {
      if (value === null) return;
      const h = (value / max) * (height - 60);
      ctx.fillStyle = color;
      ctx.fillRect(index * slot + slot / 2 + offset, base - h, barWidth, h);
    };
    draw(point.previous, -barWidth - 3, '#93a3b5');
    draw(point.current, 3, '#5ec8e6');
    ctx.fillStyle = '#93a3b5';
    ctx.font = '24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(point.day, index * slot + slot / 2, height - 6);
  });
}

function renderEnergy(card, octopus, switchbot) {
  heading(card, '電気');
  const data = record(octopus);
  const tariff = record(data.tariff);
  const summary = el('div', 'energySummary');
  const addSummary = (label, usage, tariffPart) => {
    const box = el('div', '');
    box.append(el('div', 'label', label));
    box.append(el('div', 'value',
      num(usage) === null ? '-- kWh' : `${usage.toFixed(1)} kWh`));
    const cost = estimateYen(usage, tariffPart);
    box.append(el('div', 'cost', cost === null ? '' : `約${yen(cost)}`));
    summary.append(box);
  };
  addSummary('先月', record(data.lastMonth).usage, tariff.lastMonth);
  addSummary('今月見込み', record(data.thisMonth).projectedUsage, tariff.forecast);
  card.append(summary);
  const profile = list(data.profile).slice(0, 7).map((item) => ({
    day: String(record(item).day ?? ''),
    current: record(item).currentComplete ? num(record(item).currentTotal) : null,
    previous: record(item).previousComplete ? num(record(item).previousTotal) : null,
  })).filter((item) => item.day);
  if (profile.length) {
    const comparison = record(data.comparison);
    card.append(el('div', 'sub',
      `${comparison.currentLabel ?? '今週'} / ${comparison.previousLabel ?? '先週'}`));
    const canvas = el('canvas', 'chart');
    card.append(canvas);
    requestAnimationFrame(() => drawProfile(canvas, profile));
  }
  const plugs = list(record(switchbot).devices)
    .filter((device) => String(record(device).deviceType ?? '').includes('Plug'))
    .slice(0, 4)
    .map((device) => `${record(device).deviceName ?? 'Plug'} ${
      num(record(device).watts) === null ? '--' : Math.round(record(device).watts)}W`);
  if (plugs.length) card.append(el('div', 'plugs', plugs.join('　')));
}

function renderStationhead(card, stationhead) {
  heading(card, 'Stationhead');
  const data = record(stationhead);
  const item = record(data.item);
  if (data.playing && item.name) {
    card.append(el('div', 'nowPlaying', String(item.name)));
    if (item.artist) card.append(el('div', 'artist', String(item.artist)));
  } else {
    empty(card, data.connected ? '再生なし' : '未接続');
  }
}


function render(payload) {
  const data = record(payload);
  // Felis (felis.js) reads context from the same payload;
  // no extra fetch, so D1 reads/writes stay unchanged.
  dispatchEvent(new CustomEvent('hp-dashboard', { detail: data }));
  renderWeather(document.getElementById('weatherCard'), data.weather);
  renderRoom(document.getElementById('roomCard'), data.environment);
  renderEnergy(document.getElementById('energyCard'), data.octopus, data.switchbot);
  renderStationhead(document.getElementById('stationheadCard'), data.stationhead);
}

// Media cards (2026-12-22, like the native panel):
// YouTube embeds the playlist (muted autoplay; tap the
// player to unmute), TVer lists the latest episodes from
// the existing R2-backed feed as links (TVer pages do not
// embed usefully -- the player needs its own session), and
// X is link-first with an on-demand timeline embed: the
// syndication endpoint rate-limits by IP (429 even on a
// first hit, verified 2026-12-22), so auto-loading it on
// every panel open only burned the quota and showed
// "Rate limit exceeded". The iframe now loads only on an
// explicit tap, with a cooldown between attempts kept in
// localStorage. Built once so the 5-minute dashboard poll
// never reloads a playing embed. No D1 reads or writes:
// the TVer feed is the same R2 object the native panel
// already fetches, and X needs no server fetch at all.
let mediaReady = false;
function mediaFrame(src, title) {
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = title;
  frame.loading = 'lazy';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.allowFullscreen = true;
  return frame;
}
async function renderTver() {
  const card = document.getElementById('tverCard');
  heading(card, 'TVer');
  let episodes = [];
  try {
    const response = await fetch('/v1/native/tver-feed');
    if (response.ok) episodes = list((await response.json()).episodes);
  } catch { /* keep the empty state below */ }
  episodes = episodes.filter((episode) =>
    /^https:\/\/tver\.jp\/episodes\/[A-Za-z0-9_-]+$/
      .test(String(record(episode).url ?? ''))).slice(0, 6);
  if (!episodes.length) { empty(card, 'TVerフィードなし'); return; }
  const links = el('ul', 'mediaLinks');
  for (const episode of episodes) {
    const item = el('li');
    const link = el('a', '', tverEpisodeLabel(episode));
    link.href = episode.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    item.append(link);
    links.append(item);
  }
  card.append(links);
}
const X_EMBED_KEY = 'hp-panel-x-embed-at';
const X_EMBED_COOLDOWN_MS = 10 * 60_000;
export function xEmbedCooldownLeft(lastAt, now = Date.now()) {
  const last = num(lastAt);
  if (last === null) return 0;
  return Math.max(0, X_EMBED_COOLDOWN_MS - (now - last));
}
function initX(card) {
  heading(card, 'X');
  const links = el('div', 'xLinks');
  const media = el('a', 'mediaOpen xMedia', `@${X_ACCOUNT} のメディアを開く`);
  media.href = `https://x.com/${X_ACCOUNT}/media`;
  const home = el('a', 'mediaOpen', 'Xホームを開く');
  home.href = 'https://x.com/home';
  for (const link of [media, home]) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    links.append(link);
  }
  card.append(links);
  // On-demand embed only (see the rate-limit note above):
  // a tap loads the syndication timeline once, and the
  // cooldown stops panel reloads / repeated taps from
  // spending the IP quota again right away.
  const load = el('button', 'xLoad', 'タイムラインをここに表示');
  load.type = 'button';
  let lastAt = null;
  try { lastAt = Number(localStorage.getItem(X_EMBED_KEY)) || null; }
  catch { /* storage is best-effort on a kiosk */ }
  const left = xEmbedCooldownLeft(lastAt);
  if (left > 0) {
    load.disabled = true;
    load.textContent = `制限回避のため待機中（あと約${Math.ceil(left / 60_000)}分）`;
    setTimeout(() => {
      load.disabled = false;
      load.textContent = 'タイムラインをここに表示';
    }, left);
  }
  load.addEventListener('click', () => {
    try { localStorage.setItem(X_EMBED_KEY, String(Date.now())); }
    catch { /* ignore */ }
    load.replaceWith(mediaFrame(xTimelineUrl(), 'X'));
  });
  card.append(load);
}
// Native-style rotation: one media slot, services take
// turns (native ran X 3min at startup, then YouTube
// 60min / TVer 58min; the web card is a glanceable slot,
// so the turns are shorter). Tapping a tab switches now
// and restarts that service's turn. YouTube is paused
// while hidden so unmuted audio never plays off-screen.
export const MEDIA_ROTATION = [
  { id: 'youtubeCard', label: 'YouTube', ms: 20 * 60_000 },
  { id: 'tverCard', label: 'TVer', ms: 10 * 60_000 },
  { id: 'xCard', label: 'X', ms: 5 * 60_000 },
];
function initMedia() {
  if (mediaReady) return;
  mediaReady = true;
  const youtube = document.getElementById('youtubeCard');
  heading(youtube, 'YouTube');
  const ytFrame = mediaFrame(youtubeEmbedUrl(), 'YouTube');
  youtube.append(ytFrame);
  initX(document.getElementById('xCard'));
  renderTver();
  setInterval(renderTver, TVER_POLL_MS);
  const tabs = el('nav', 'mediaTabs');
  tabs.setAttribute('aria-label', 'メディア切り替え');
  const buttons = MEDIA_ROTATION.map((phase, index) => {
    const button = el('button', 'mediaTab', phase.label);
    button.type = 'button';
    button.addEventListener('click', () => showPhase(index));
    tabs.append(button);
    return button;
  });
  document.getElementById('grid').append(tabs);
  let timer = null;
  function ytCommand(func) {
    ytFrame.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args: [] }),
      'https://www.youtube-nocookie.com');
  }
  function showPhase(index) {
    MEDIA_ROTATION.forEach((phase, i) => {
      document.getElementById(phase.id).hidden = i !== index;
      buttons[i].setAttribute('aria-pressed', String(i === index));
    });
    ytCommand(MEDIA_ROTATION[index].id === 'youtubeCard'
      ? 'playVideo' : 'pauseVideo');
    clearTimeout(timer);
    timer = setTimeout(
      () => showPhase((index + 1) % MEDIA_ROTATION.length),
      MEDIA_ROTATION[index].ms);
  }
  showPhase(0);
}

const DEMO = {
  weather: {
    startHour: 10,
    hourly: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
      String((10 + i) % 24),
      { icon: i < 5 ? '100' : i < 9 ? '200' : '300', temp: 9 + i, pop: i < 9 ? 10 : 60 },
    ])),
  },
  environment: {
    history: Array.from({ length: 96 }, (_, i) => ({
      t: Date.now() - (95 - i) * 900_000,
      co2: 620 + Math.round(260 * Math.sin(i / 11)),
      temperature: 21.4,
      humidity: 44,
    })),
  },
  octopus: {
    lastMonth: { usage: 211.0 },
    thisMonth: { projectedUsage: 238.5 },
    comparison: { currentLabel: '今週', previousLabel: '先週' },
    profile: ['月', '火', '水', '木', '金', '土', '日'].map((day, i) => ({
      day,
      currentComplete: true, currentTotal: 6.5 + i * 0.7,
      previousComplete: true, previousTotal: 7.8 - i * 0.3,
    })),
    tariff: {},
  },
  switchbot: {
    devices: [{ deviceName: '洗濯機', deviceType: 'Plug Mini (JP)', watts: 3 }],
  },
  stationhead: {
    connected: true, playing: true,
    item: { name: 'サンプル曲', artist: 'サンプルアーティスト' },
  },
};

function tickClock() {
  const now = new Date();
  document.getElementById('clock').textContent =
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  document.getElementById('dateLine').textContent = now.toLocaleDateString('ja-JP', {
    month: 'long', day: 'numeric', weekday: 'short',
  });
}

function setFreshness(fetchedAt, note) {
  const node = document.getElementById('freshness');
  if (!fetchedAt) { node.textContent = note ?? ''; return; }
  const time = new Date(fetchedAt);
  node.textContent = `${String(time.getHours()).padStart(2, '0')}:${
    String(time.getMinutes()).padStart(2, '0')} 更新${note ? `（${note}）` : ''}`;
  node.classList.toggle('stale', Date.now() - fetchedAt > 30 * 60_000 || Boolean(note));
}

function loadCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

async function refresh(state) {
  const headers = { Authorization: `Bearer ${state.token}` };
  if (state.etag) headers['If-None-Match'] = state.etag;
  let response;
  try {
    response = await fetch('/v1/dashboard.json', { headers });
  } catch {
    setFreshness(state.fetchedAt, '接続失敗');
    return;
  }
  if (response.status === 304) {
    state.fetchedAt = Date.now();
    setFreshness(state.fetchedAt);
    return;
  }
  if (response.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CACHE_KEY);
    location.reload();
    return;
  }
  if (!response.ok) {
    setFreshness(state.fetchedAt, `取得失敗 ${response.status}`);
    return;
  }
  const payload = await response.json();
  state.etag = response.headers.get('etag') ?? '';
  state.fetchedAt = Date.now();
  render(payload);
  setFreshness(state.fetchedAt);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      etag: state.etag, fetchedAt: state.fetchedAt, payload,
    }));
  } catch { /* cache is best-effort on a kiosk */ }
}

function showPanel() {
  document.getElementById('pairing').hidden = true;
  document.getElementById('panel').hidden = false;
  // Only the media widget (or the full kiosk panel) loads
  // the YouTube/TVer/X embeds; the felis and cards widgets
  // stay light and never consume the X embed budget.
  const widget = widgetMode(location.search);
  if (!widget || widget === 'media') initMedia();
  tickClock();
  setInterval(tickClock, 20_000);
}

function init() {
  const widget = widgetMode(location.search);
  if (widget) document.body.dataset.widget = widget;
  document.getElementById('panelReloadButton')
    .addEventListener('click', () => {
      // Cache-busting replace so a kiosk tap always picks
      // up the newest panel build, hash (e.g. #demo) kept.
      const url = new URL(location.href);
      url.searchParams.set('r', String(Date.now()));
      location.replace(url);
    });
  if (location.hash === '#demo') {
    showPanel();
    render(DEMO);
    setFreshness(Date.now(), 'サンプル表示');
    return;
  }
  const token = localStorage.getItem(TOKEN_KEY) ?? '';
  if (!token) {
    document.getElementById('pairing').hidden = false;
    document.getElementById('pairingCode').focus();
    document.getElementById('pairingForm')
      .addEventListener('submit', async (event) => {
        event.preventDefault();
        const code = document.getElementById('pairingCode').value.trim();
        const message = document.getElementById('pairingMessage');
        message.textContent = '';
        try {
          const response = await fetch('/v1/pairing/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, label: 'HomePanel Web' }),
          });
          if (!response.ok) throw new Error('pairing failed');
          const { deviceId, secret } = await response.json();
          localStorage.setItem(TOKEN_KEY, `pair.${deviceId}.${secret}`);
          location.reload();
        } catch {
          message.textContent = 'コードが違うか、期限切れよ';
        }
      });
    return;
  }
  showPanel();
  const cached = loadCache();
  const state = {
    token,
    etag: cached?.etag ?? '',
    fetchedAt: cached?.fetchedAt ?? 0,
  };
  if (cached?.payload) {
    render(cached.payload);
    setFreshness(state.fetchedAt);
  }
  refresh(state);
  setInterval(() => {
    if (!document.hidden) refresh(state);
  }, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - state.fetchedAt > 60_000) refresh(state);
  });
}

if (typeof document !== 'undefined') init();
