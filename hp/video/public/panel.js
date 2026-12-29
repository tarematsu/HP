// HomePanel Web dashboard (Debian / Surface Go kiosk).
//
// Display only: the CO2 sensor daemon and Hey Muse stay
// resident outside the browser, so this page is a light
// read-only view over the existing /v1/dashboard.json
// payload (weather / octopus / environment / switchbot).
// No media embeds: YouTube was removed 2026-12-22 and X
// auto-like runs in its own small browser window.
// It polls every 5 minutes
// with ETag
// revalidation and renders the cached payload first, so a slow
// or failed refresh never blanks the panel. No new D1 reads or
// writes are introduced: the dashboard snapshot is the same one
// the native panel already fetches, cached in the Worker.

const TOKEN_KEY = 'hp-panel-token';
const CACHE_KEY = 'hp-panel-cache';
const POLL_MS = 5 * 60_000;

// Daily anime background (2026-12-24): a new background is
// generated every day and kept forever on the tablet
// itself (/home/felis-gadget/panel-bg/, served by the
// conversation bridge on loopback; never in the repo).
// The panel picks one entry per
// JST day by a date-seeded hash, so the choice is stable
// within a day, changes day to day, and becomes a random
// draw from the whole saved pool as it grows. Static
// assets only: no D1 reads or writes.
export function jstDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric',
    month: '2-digit', day: '2-digit',
  }).format(date);
}
export function dailyBackground(images, dateKey) {
  const pool = list(images).filter((value) =>
    typeof value === 'string'
    && /^(?:\/panel-bg\.svg|http:\/\/127\.0\.0\.1:17321\/panel-bg\/[\w.-]+\.(?:webp|png|jpe?g))$/.test(value));
  // The painted SVG is only a fallback: once real saved
  // backgrounds exist it leaves the draw (2026-12-24).
  const saved = pool.filter((value) => value !== '/panel-bg.svg');
  const draw = saved.length ? saved : pool;
  if (!draw.length) return '';
  // Today's freshly generated background wins outright
  // (panel-bg-today-v1, 2026-12-30): the morning job names
  // files YYYY-MM-DD-<scene>.webp, and the user expects that
  // image on the tablet the same day, not a hash draw that
  // may land on an older pool entry. Hash draw remains the
  // fallback for days with no fresh generation.
  const today = draw.filter((value) =>
    value.includes(`/panel-bg/${dateKey}-`)).sort();
  if (today.length) return today[today.length - 1];
  let hash = 0x811c9dc5;
  for (const ch of String(dateKey)) {
    hash ^= ch.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return draw[hash % draw.length];
}
// Panel tint from the background (2026-12-24): every
// panel is white translucent; the day's background
// colour is washed faintly into that white (mostly
// white, a cast of the image colour) so dark text
// stays readable on any image. Saturation-weighted
// average, so the colourful parts of the picture
// (maple red, sakura pink) win over pale sky.
export function backgroundTint(pixels) {
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i + 2 < pixels.length; i += 4) {
    const pr = pixels[i], pg = pixels[i + 1], pb = pixels[i + 2];
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb);
    const weight = 0.3 + (max ? (max - min) / max : 0);
    r += pr * weight; g += pg * weight; b += pb * weight; w += weight;
  }
  if (!w) return null;
  r /= w; g /= w; b /= w;
  const wash = (ratio) => [r, g, b].map((c) =>
    Math.round(c * ratio + 255 * (1 - ratio)));
  const tint = wash(0.18);
  const deep = wash(0.32);
  const soft = wash(0.09);
  return { tint, deep, soft };
}
function applyBackgroundTint(image) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 48; canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, 48, 32);
    const picked = backgroundTint(
      ctx.getImageData(0, 0, 48, 32).data);
    if (!picked) return;
    const style = document.documentElement.style;
    style.setProperty('--panel-tint', picked.tint.join(' '));
    style.setProperty('--panel-tint-deep', picked.deep.join(' '));
    style.setProperty('--panel-tint-soft', picked.soft.join(' '));
  } catch { /* keep the default white glass */ }
}
let backgroundDateKey = '';
async function applyDailyBackground() {
  const dateKey = jstDateKey();
  if (dateKey === backgroundDateKey) return;
  try {
    const response = await fetch('http://127.0.0.1:17321/panel-bg/manifest.json',
      { cache: 'no-cache' });
    if (!response.ok) return;
    const url = dailyBackground(
      record(await response.json()).images, dateKey);
    if (!url) return;
    // Swap only after the image is decoded, so the current
    // background never blanks while the next one loads.
    const image = new Image();
    // The bridge serves the pool with CORS *, so the canvas
    // colour pick below is not tainted.
    if (url.startsWith('http:')) image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    applyBackgroundTint(image);
    document.documentElement.style
      .setProperty('--panel-bg-image', `url("${url}")`);
    backgroundDateKey = dateKey;
  } catch { /* keep the CSS fallback background */ }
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
  // Eight hours = two rows of four in the common card
  // size; a third row only peeked in clipped (2026-12-24).
  for (let offset = 0; offset < 12 && shown < 8; offset += 1) {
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

// Room chart (2026-12-24): temperature is the headline,
// and the graph carries all three series over the last
// 72 hours with axis numbers and gridlines. Each series
// has its own scale: temperature labels on the left, CO2
// on the right, humidity fixed 0-100% (legend carries it).
export const ROOM_SERIES = [
  { key: 'temperature', label: '温度', unit: '℃', color: '#dd7a16' },
  { key: 'co2', label: 'CO2', unit: 'ppm', color: '#0e8ab5' },
  { key: 'humidity', label: '湿度', unit: '%', color: '#1d9e63' },
];
export function roomHistory72(history, now = Date.now()) {
  const cutoff = now - 72 * 60 * 60_000;
  return list(history)
    .map((point) => {
      const row = record(point);
      return {
        t: num(row.t), co2: num(row.co2),
        temperature: num(row.temperature),
        humidity: num(row.humidity),
      };
    })
    .filter((point) => point.t !== null
      && point.t >= cutoff && point.t <= now + 15 * 60_000)
    .sort((a, b) => a.t - b.t);
}
function seriesScale(points, key, padMin, padRatio) {
  const values = points.map((p) => p[key]).filter((v) => v !== null);
  if (!values.length) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max(padMin, (hi - lo) * padRatio);
  return { min: lo - pad, max: hi + pad };
}
function drawRoomChart(canvas, points, now = Date.now()) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width = canvas.clientWidth * 2;
  const height = canvas.height = canvas.clientHeight * 2;
  ctx.clearRect(0, 0, width, height);
  if (points.length < 2) return;
  const left = 66, right = width - 82, top = 16, bottom = height - 40;
  const start = now - 72 * 60 * 60_000;
  const x = (t) => left + ((t - start) / (72 * 60 * 60_000)) * (right - left);
  const scales = {
    temperature: seriesScale(points, 'temperature', 0.8, 0.15),
    co2: seriesScale(points, 'co2', 120, 0.15),
    humidity: { min: 0, max: 100 },
  };
  const y = (key, value) => {
    const scale = scales[key];
    return bottom - ((value - scale.min) / (scale.max - scale.min))
      * (bottom - top);
  };
  // Gridlines + Y numbers (temperature left, CO2 right).
  ctx.font = '23px system-ui, sans-serif';
  for (let i = 0; i <= 4; i += 1) {
    const gy = top + (bottom - top) * i / 4;
    ctx.strokeStyle = 'rgb(38 48 60 / .16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(left, gy); ctx.lineTo(right, gy);
    ctx.stroke();
    if (scales.temperature) {
      const v = scales.temperature.max
        - (scales.temperature.max - scales.temperature.min) * i / 4;
      ctx.fillStyle = '#c96a12'; ctx.textAlign = 'right';
      ctx.fillText(v.toFixed(0), left - 8, gy + 8);
    }
    if (scales.co2) {
      const v = scales.co2.max
        - (scales.co2.max - scales.co2.min) * i / 4;
      ctx.fillStyle = '#0e7ea8'; ctx.textAlign = 'left';
      ctx.fillText(String(Math.round(v)), right + 8, gy + 8);
    }
  }
  // X numbers every 24h: date + hour, vertical gridlines.
  ctx.fillStyle = 'rgb(38 48 60 / .78)';
  for (let i = 0; i <= 3; i += 1) {
    const t = start + i * 24 * 60 * 60_000;
    const gx = x(t);
    ctx.strokeStyle = 'rgb(38 48 60 / .12)';
    ctx.beginPath(); ctx.moveTo(gx, top); ctx.lineTo(gx, bottom);
    ctx.stroke();
    const d = new Date(t);
    const label = i === 3 ? '現在'
      : `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}時`;
    ctx.textAlign = i === 0 ? 'left' : i === 3 ? 'right' : 'center';
    ctx.fillText(label, gx, height - 10);
  }
  for (const series of ROOM_SERIES) {
    if (!scales[series.key]) continue;
    ctx.strokeStyle = series.color;
    ctx.lineWidth = series.key === 'temperature' ? 4 : 3;
    ctx.beginPath();
    let started = false;
    let lastT = null;
    for (const point of points) {
      const value = point[series.key];
      // Break the line over gaps longer than an hour.
      if (value === null
        || (lastT !== null && point.t - lastT > 60 * 60_000)) {
        started = false;
      }
      if (value === null) continue;
      lastT = point.t;
      if (!started) { ctx.moveTo(x(point.t), y(series.key, value)); started = true; }
      else ctx.lineTo(x(point.t), y(series.key, value));
    }
    ctx.stroke();
  }
}

// 72h history comes from the archive endpoint (the
// dashboard payload only carries a rolling 24h window);
// fetched at start and every 15 minutes, R2 reads only.
let roomHistory = [];
let lastPayload = null;
async function refreshRoomHistory(token) {
  if (!token) return;
  try {
    const response = await fetch('/v1/environment/history?days=3', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    const payload = await response.json();
    roomHistory = roomHistory72(record(payload).history);
    if (lastPayload) render(lastPayload);
  } catch { /* keep the dashboard 24h window */ }
}

function renderRoom(card, environment) {
  heading(card, '室内');
  const latest = latestEnvironment(environment);
  if (!latest) { empty(card, 'センサーデータなし'); return; }
  // Temperature is the headline (2026-12-24); CO2 and
  // humidity ride in the legend line with their colours.
  const big = el('div', 'big');
  big.append(document.createTextNode(
    latest.temperature === null ? '--' : latest.temperature.toFixed(1)));
  big.append(el('small', '', ' ℃'));
  card.append(big);
  const legend = el('div', 'roomLegend');
  for (const series of ROOM_SERIES) {
    const value = latest[series.key];
    const text = value === null ? '--'
      : series.key === 'temperature' ? value.toFixed(1)
      : String(Math.round(value));
    const item = el('span', 'roomLegendItem');
    const dot = el('span', 'roomDot');
    dot.style.background = series.color;
    item.append(dot, document.createTextNode(
      `${series.label} ${text}${series.unit}`));
    legend.append(item);
  }
  card.append(legend);
  const dashboard = roomHistory72(record(environment).history);
  const byTime = new Map(dashboard.map((point) => [point.t, point]));
  for (const point of roomHistory) byTime.set(point.t, point);
  const points = [...byTime.values()].sort((a, b) => a.t - b.t);
  const canvas = el('canvas', 'chart roomChart');
  card.append(canvas);
  requestAnimationFrame(() => drawRoomChart(canvas, points));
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
  const barWidth = Math.min(44, slot / 3);
  profile.forEach((point, index) => {
    const base = height - 34;
    const draw = (value, offset, color) => {
      if (value === null) return;
      const h = (value / max) * (height - 60);
      ctx.fillStyle = color;
      ctx.fillRect(index * slot + slot / 2 + offset, base - h, barWidth, h);
    };
    draw(point.previous, -barWidth - 3, '#93a3b5');
    draw(point.current, 3, '#0e8ab5');
    ctx.fillStyle = '#5a6d82';
    ctx.font = '30px system-ui, sans-serif';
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

function render(payload) {
  lastPayload = payload;
  const data = record(payload);
  renderWeather(document.getElementById('weatherCard'), data.weather);
  renderRoom(document.getElementById('roomCard'), data.environment);
  renderEnergy(document.getElementById('energyCard'), data.octopus, data.switchbot);
  // Hand the room/electricity numbers to felis.js, which
  // forwards them to the conversation bridge so her
  // irregular chatter can mention CO2 / room temperature /
  // electricity use (2026-12-22). Same dashboard payload,
  // no extra fetch, no D1 growth; the bridge itself holds
  // no credentials and never sees the panel token.
  const room = latestEnvironment(data.environment);
  const octopus = record(data.octopus);
  const profile = list(octopus.profile);
  const today = profile.length ? record(profile[profile.length - 1]) : {};
  const envDetail = {
    co2: room?.co2 ?? null,
    temperature: room?.temperature ?? null,
    humidity: room?.humidity ?? null,
    elecMonthKwh: num(record(octopus.thisMonth).projectedUsage),
    elecTodayKwh: today.currentComplete
      ? num(today.currentTotal) : null,
  };
  // felis.js loads after panel.js, so the first render's
  // event would be missed; stash it for pickup at init.
  window.__felisEnv = envDetail;
  dispatchEvent(new CustomEvent('felis-env', { detail: envDetail }));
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
};

function tickClock() {
  const now = new Date();
  document.getElementById('clock').textContent =
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  document.getElementById('dateLine').textContent = now.toLocaleDateString('ja-JP', {
    month: 'long', day: 'numeric', weekday: 'short',
  });
}

// Daily Muse token usage graph, pushed by the aggregation
// job to R2 via POST /v1/token-usage (2026-12-22). The
// weekly pill that used to sit top-right was removed
// 2026-12-24 (the graph already carries the numbers).
export function tokenDailyBars(payload) {
  const daily = list(record(payload).daily)
    .map((item) => record(item))
    .filter((item) => typeof item.date === 'string'
      && num(item.input) !== null && num(item.output) !== null)
    .slice(-14);
  if (!daily.length) return [];
  const totals = daily.map((item) => item.input + item.output);
  const max = Math.max(...totals, 1);
  // Hourly pushes grow today's bar through the day
  // (2026-12-26); past days are frozen upstream.
  const today = new Date().toLocaleDateString('en-CA');
  return daily.map((item, index) => ({
    date: item.date,
    today: item.date === today,
    total: totals[index],
    heightPercent: Math.max(3,
      Math.round(totals[index] / max * 100)),
    label: totals[index] >= 1e8
      ? `${(totals[index] / 1e8).toFixed(1)}億`
      : `${Math.round(totals[index] / 1e6)}M`,
  }));
}
// Period label from the reset-anchored cycle the job
// pushes (starts on the 24th; rolls over on its own).
export function tokenPeriodTitle(payload) {
  const start = record(payload).periodStart;
  const end = record(payload).periodEnd;
  const fmt = (value) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? `${date.getMonth() + 1}/${date.getDate()}` : null;
  };
  const from = typeof start === 'string' ? fmt(start) : null;
  const to = typeof end === 'string' ? fmt(end) : null;
  return from && to
    ? `トークン使用量（${from}〜${to}）`
    : 'トークン使用量（日別）';
}
function renderTokenCard(payload) {
  const card = document.getElementById('tokenCard');
  if (!card) return;
  const bars = tokenDailyBars(payload);
  if (!bars.length) { card.hidden = true; return; }
  card.textContent = '';
  const title = document.createElement('h2');
  title.textContent = tokenPeriodTitle(payload);
  card.append(title);
  const wrap = document.createElement('div');
  wrap.className = 'tokenBars';
  for (const bar of bars) {
    const col = document.createElement('div');
    col.className = bar.today
      ? 'tokenBar tokenBarToday' : 'tokenBar';
    col.title = `${bar.date} ${bar.total.toLocaleString()} tokens`;
    const value = document.createElement('span');
    value.className = 'tokenBarValue';
    value.textContent = bar.label;
    const fill = document.createElement('div');
    fill.className = 'tokenBarFill';
    fill.style.height = `${bar.heightPercent}%`;
    const day = document.createElement('span');
    day.className = 'tokenBarDay';
    day.textContent = bar.date.slice(5).replace('-', '/');
    col.append(value, fill, day);
    wrap.append(col);
  }
  card.append(wrap);
  card.hidden = false;
}
async function refreshTokenUsage(token) {
  if (!token) return;
  try {
    const response = await fetch('/v1/token-usage', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    renderTokenCard(await response.json());
  } catch { /* keep the last shown value */ }
}

// Main chat on the tablet (2026-12-28 user request):
// recent user/Felis messages from the existing paired
// history endpoint (R2 only, no D1, no localStorage cache
// so private text never persists on the kiosk). Sakura /
// Workers / LLM-jp side lines are not the main chat and
// stay out; attachment refs, sandbox links and widget
// tokens never render. Pure for tests.
export function mainChatMessages(payload) {
  const byId = new Map();
  for (const item of list(record(payload).messages)) {
    const m = record(item);
    if (m.role !== 'felis' && m.role !== 'user') continue;
    if (typeof m.text !== 'string') continue;
    const text = m.text
      .replace(/\[\[felis-options:[^\]]*\]\]/g, '')
      .replace(/!\[[^\]]*\]\(sandbox:\/\/[^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\(sandbox:\/\/[^)]*\)/g, '$1')
      .replace(/sandbox:\/\/\S+/g, '')
      .replace(/\[(?:image|file|video|audio):[^\]]*\]/g, '')
      .replace(/^\s*\[(?:neutral|joy|shy|whisper|surprised|worried|sorrow|sleepy|thinking|anger)\]\s*/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!text) continue;
    const id = typeof m.id === 'string' && m.id
      ? `${m.role}:${m.id}` : `${m.role}:${m.ts}:${text}`;
    byId.set(id, {
      role: m.role,
      text: text.length > 300 ? `${text.slice(0, 300)}…` : text,
      ts: num(m.ts) ?? 0,
      partial: m.partial === true,
    });
  }
  return [...byId.values()]
    .sort((a, b) => a.ts - b.ts)
    .slice(-8);
}
// Unified chat (2026-12-28): her live lines from felis.js
// (irregular chatter, pet reactions, streaming replies)
// mix into the main-chat log. Chatter also lands in the
// inbox history, so dedupe by text against history; lines
// that never reach history stay for the session only.
export function mergeMainChat(history, live) {
  const texts = new Set(history.map((m) => m.text));
  const extra = live.filter((m) => m.text && !texts.has(m.text));
  return [...history, ...extra]
    .sort((a, b) => a.ts - b.ts).slice(-8);
}
let mainChatHistory = [];
let mainChatLive = [];
let mainChatStamp = '';
function renderMainChat(payload) {
  const log = document.getElementById('mainChatLog');
  if (!log) return;
  if (payload) mainChatHistory = mainChatMessages(payload);
  const messages = mergeMainChat(mainChatHistory, mainChatLive);
  const stamp = messages
    .map((m) => `${m.role}:${m.ts}:${m.text.length}`).join('|');
  if (stamp === mainChatStamp) return;
  mainChatStamp = stamp;
  log.textContent = '';
  for (const m of messages) {
    const el = document.createElement('div');
    el.className = `mainChatMsg ${m.role}`
      + (m.partial ? ' partial' : '')
      + (m.streaming ? ' streaming' : '');
    el.textContent = m.text;
    log.append(el);
  }
}
if (typeof window !== 'undefined') {
  window.__felisPanelChat = {
    show(text, final) {
      const clean = String(text ?? '').trim();
      if (!clean) return;
      const last = mainChatLive[mainChatLive.length - 1];
      if (last && last.streaming) {
        last.text = clean; last.streaming = !final;
      } else {
        mainChatLive.push({
          role: 'felis', text: clean, ts: Date.now(),
          streaming: !final,
        });
      }
      mainChatLive = mainChatLive.slice(-8);
      renderMainChat(null);
    },
  };
}
async function refreshMainChat(token) {
  if (!token) return;
  try {
    const response = await fetch('/v1/felis-inbox/history', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    renderMainChat(await response.json());
  } catch { /* keep the last shown exchange */ }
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
  applyDailyBackground();
  // Resident kiosk: re-check so the background rotates at
  // the JST day boundary without a reload.
  setInterval(applyDailyBackground, 30 * 60_000);
  document.getElementById('panelReloadButton')
    .addEventListener('click', () => {
      // Cache-busting replace so a kiosk tap always picks
      // up the newest panel build, hash (e.g. #demo) kept.
      const url = new URL(location.href);
      url.searchParams.set('r', String(Date.now()));
      location.replace(url);
    });
  if (location.hash.startsWith('#demo')) {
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
  refreshTokenUsage(token);
  refreshRoomHistory(token);
  refreshMainChat(token);
  setInterval(() => {
    if (!document.hidden) refreshMainChat(token);
  }, 6000);
  setInterval(() => {
    if (!document.hidden) {
      refresh(state);
      refreshTokenUsage(token);
    }
  }, POLL_MS);
  setInterval(() => {
    if (!document.hidden) refreshRoomHistory(token);
  }, 15 * 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - state.fetchedAt > 60_000) refresh(state);
  });
}

if (typeof document !== 'undefined') init();
