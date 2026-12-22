// HomePanel Web dashboard (Debian / Surface Go kiosk).
//
// Display only: Stationhead playback, the CO2 sensor daemon and
// Hey Muse stay resident outside the browser, so this page is a
// light read-only view over the existing /v1/dashboard.json
// payload (weather / octopus / card / environment / switchbot /
// stationhead / news). It polls every 5 minutes with ETag
// revalidation and renders the cached payload first, so a slow
// or failed refresh never blanks the panel. No new D1 reads or
// writes are introduced: the dashboard snapshot is the same one
// the native panel already fetches, cached in the Worker.

const TOKEN_KEY = 'hp-panel-token';
const CACHE_KEY = 'hp-panel-cache';
const POLL_MS = 5 * 60_000;
const CARD_SCALE_YEN = 30_000;
const PIE_COLORS = ['#5ec8e6', '#ffc46b', '#8be08b', '#ff9d9d', '#c39bff', '#93a3b5'];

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

export function aggregateCard(items, limit = 5) {
  const byPlace = new Map();
  for (const item of list(items)) {
    const place = typeof record(item).place === 'string' ? item.place : '';
    const amount = num(record(item).amountYen);
    if (!place || amount === null) continue;
    byPlace.set(place, (byPlace.get(place) ?? 0) + amount);
  }
  const sorted = [...byPlace.entries()]
    .map(([place, amountYen]) => ({ place, amountYen }))
    .sort((a, b) => b.amountYen - a.amountYen);
  if (sorted.length <= limit) return sorted;
  const rest = sorted.slice(limit)
    .reduce((sum, entry) => sum + entry.amountYen, 0);
  return [...sorted.slice(0, limit), { place: 'その他', amountYen: rest }];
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

function renderCard(card, cardData) {
  heading(card, 'クレカ利用額');
  const total = num(record(cardData).monthTotalYen);
  if (total === null) { empty(card, 'クレカデータなし'); return; }
  const layout = el('div', 'cardLayout');
  const canvas = el('canvas', 'pie');
  const side = el('div', '');
  side.append(el('div', 'big', yen(total)));
  side.append(el('div', 'remaining',
    total >= CARD_SCALE_YEN ? '上限到達' : `あと ${yen(CARD_SCALE_YEN - total)}`));
  const slices = aggregateCard(record(cardData).items);
  const legend = el('ul', 'legend');
  slices.forEach((slice, index) => {
    const row = el('li', '');
    row.append(
      el('span', `dot c${index % PIE_COLORS.length}`, '●'),
      el('span', 'place', slice.place),
      el('span', '', yen(slice.amountYen)),
    );
    legend.append(row);
  });
  side.append(legend);
  layout.append(canvas, side);
  card.append(layout);
  const items = list(record(cardData).items).slice(0, 6);
  if (items.length) {
    const recent = el('ul', 'items');
    for (const item of items) {
      const row = el('li', '');
      const place = el('span', 'place', String(record(item).place ?? ''));
      if (record(item).detail) {
        place.append(el('span', 'detail', ` ${record(item).detail}`));
      }
      row.append(
        el('span', 'date', shortDate(record(item).date)),
        place,
        el('span', '', yen(record(item).amountYen)),
      );
      recent.append(row);
    }
    card.append(recent);
  }
  requestAnimationFrame(() => drawPie(canvas, slices, total));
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

function renderNews(card, news) {
  heading(card, String(record(news).title ?? 'ニュース'));
  const items = list(record(news).items).slice(0, 5);
  if (!items.length) { empty(card, 'ニュースなし'); return; }
  const headlines = el('ul', 'headlines');
  for (const item of items) {
    const title = typeof item === 'string' ? item : record(item).title;
    if (title) headlines.append(el('li', '', String(title)));
  }
  card.append(headlines);
}

function render(payload) {
  const data = record(payload);
  // Felis (felis.js) reads context from the same payload;
  // no extra fetch, so D1 reads/writes stay unchanged.
  dispatchEvent(new CustomEvent('hp-dashboard', { detail: data }));
  renderWeather(document.getElementById('weatherCard'), data.weather);
  renderRoom(document.getElementById('roomCard'), data.environment);
  renderCard(document.getElementById('cardCard'), data.card);
  renderEnergy(document.getElementById('energyCard'), data.octopus, data.switchbot);
  renderStationhead(document.getElementById('stationheadCard'), data.stationhead);
  renderNews(document.getElementById('newsCard'), data.news);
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
  card: {
    monthTotalYen: 21778,
    items: [
      { date: '2026-12-20', place: 'Amazon', amountYen: 4980, detail: '日用品' },
      { date: '2026-12-19', place: 'ヤオコー川越今福店', amountYen: 3210 },
      { date: '2026-12-18', place: 'オクトパスエナジー', amountYen: 7632 },
      { date: '2026-12-17', place: 'ファミリーマート', amountYen: 980 },
      { date: '2026-12-16', place: 'ドラッグエース岸町南店', amountYen: 2450 },
      { date: '2026-12-15', place: 'Amazon', amountYen: 2526 },
    ],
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
  news: {
    title: 'NHKニュース',
    items: [{ title: 'サンプル見出し1' }, { title: 'サンプル見出し2' }],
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
  tickClock();
  setInterval(tickClock, 20_000);
}

function init() {
  if (location.hash === '#demo') {
    showPanel();
    render(DEMO);
    setFreshness(Date.now(), 'サンプル表示');
    document.getElementById('unpair').hidden = true;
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
  document.getElementById('unpair').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CACHE_KEY);
    location.reload();
  });
  refresh(state);
  setInterval(() => {
    if (!document.hidden) refresh(state);
  }, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - state.fetchedAt > 60_000) refresh(state);
  });
}

if (typeof document !== 'undefined') init();
