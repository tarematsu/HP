// Felis resident on the HomePanel Web panel.
//
// A light companion over the dashboard: a full-body 2D
// figure (felis2d.js, Live2D-style part animation on a 2D
// canvas; the bust-up WebP with eyelid / mouth overlays
// remains the no-canvas fallback), or -- picked in settings
// and lazy-loaded -- an illustration-based 3D figure
// (felis3d.js, a Blender-modelled GLB with textures cropped
// from the illustration, toon-rendered in WebGL; drag to
// orbit her). Both share one state API. Irregular
// motion (wandering between panel spots, blinks, gaze
// shifts, head tilts, and free pose changes -- standing,
// sitting, lying down, sleeping, stretching, waving) is
// driven by randomized timers that pause while the page is
// hidden. Poses follow context: quiet hours keep her
// asleep, lines and replies move her body to match, and
// direct requests (座って / 寝転んで / 立って) are obeyed. No framework, no extra polling:
// context comes from the dashboard payload panel.js already
// fetched (the `hp-dashboard` event), so D1 reads and
// writes do not grow.
//
// She speaks up irregularly: the gap between lines is drawn
// from a mixture distribution (sometimes a few minutes,
// sometimes most of an hour, occasionally a short follow-up
// line), and dashboard changes (CO2 crossing a threshold,
// rain approaching, a new card charge, a track change) can
// prompt a remark of their own, each with its own cooldown.
//
// She also answers speech. Tapping her (or the 話す button)
// listens for one utterance via the Web Speech API and
// replies from the phrase bank, using the dashboard payload
// for data questions (CO2, room temperature, weather, card
// total, now playing, time). The optional 聞き耳 toggle keeps
// recognition running and answers when she hears her name
// (「フェリス」); it is off by default, pauses while she is
// speaking so she never triggers herself, and pauses during
// the sleep window. Note Chrome's SpeechRecognition sends
// audio to Google's speech service, and plain Chromium
// builds usually cannot use it at all; when recognition is
// unavailable the panel degrades to tap phrases only.
//
// Speech uses clips generated ahead of time, one bank per
// voice engine, switchable live from the settings gear
// (top-left): chibi-tts "mio" clips in /felis/voice/ and a
// designed Irodori-TTS voice in /felis/voice-irodori/
// (scripts/generate-felis-voice*.mjs). Neither model ever
// runs on the Surface Go or in the Worker -- chibi-tts in
// the browser would cost a ~10MB download, and Irodori-TTS
// is a ~1.19B-parameter flow-matching model whose browser
// ONNX ports need WebGPU plus a 0.65GB+ download, far past
// a 4GB kiosk -- so synthesis stays at build time and the
// strict CSP needs no external exception. Until the irodori
// bank is generated and committed, selecting it falls back
// to the chibi clip per line and the settings panel says
// so. Playback is a plain <audio> element with WebAudio
// amplitude driving the mouth. When a clip is missing or
// audio is locked, the speech bubble and timed mouth motion
// still carry the line.

import { createFelis2D } from './felis2d.js';

export const VOICE_ENGINES = ['chibi', 'irodori'];
export const VOICE_CLIP_PATHS = {
  chibi: (id) => `/felis/voice/${id}.opus`,
  irodori: (id) => `/felis/voice-irodori/${id}.opus`,
};

export const FELIS_PHRASES = [
  { id: 'greet', text: 'おかえり。今日もお疲れさま' },
  { id: 'wake', text: 'おはよう。よく寝れた？' },
  { id: 'sleep-soon', text: 'そろそろ寝る時間よ。無理しないでね' },
  { id: 'late', text: '夜更かしさんね。わたしは起きてるわ' },
  { id: 'co2-high', text: 'CO2が上がってるわ。換気してちょうだい' },
  { id: 'co2-good', text: '空気、いい感じよ' },
  { id: 'co2-clear', text: '換気できたね。空気がきれいになったわ' },
  { id: 'rain', text: '雨が近づいてるわ。傘を忘れないでね' },
  { id: 'sunny', text: 'いい天気ね' },
  { id: 'card-ok', text: '今月のクレカ、まだ余裕があるわ' },
  { id: 'card-tight', text: 'クレカ、そろそろ気をつけてね' },
  { id: 'card-used', text: 'クレカ、使ったね' },
  { id: 'music', text: 'いい曲が流れてるわね' },
  { id: 'news', text: 'ニュース、気になるのがあるかも' },
  { id: 'electric', text: '電気代、見てるわよ' },
  { id: 'idle-break', text: 'ねえ、少し休憩しない？' },
  { id: 'idle-here', text: 'わたし、ここにいるわよ' },
  { id: 'idle-day', text: '今日はどんな一日だった？' },
  { id: 'idle-water', text: '水分、取ってる？' },
  { id: 'idle-stretch', text: '肩、凝ってない？ 伸びしてごらん' },
  { id: 'idle-watch', text: 'ふふ、見てるわよ' },
  { id: 'idle-think', text: 'ねえ、今なに考えてるの？' },
  { id: 'idle-quiet', text: '静かだね。こういう時間、好きよ' },
  { id: 'idle-cheer', text: '無理しすぎてない？ わたしは味方よ' },
  { id: 'tap-what', text: 'なあに？' },
  { id: 'tap-called', text: '呼んだ？' },
  { id: 'tap-listening', text: 'うん、聞いてるわ' },
  { id: 'reply-morning', text: 'おはよう。今日もよろしくね' },
  { id: 'reply-hello', text: 'こんにちは。どうしたの？' },
  { id: 'reply-evening', text: 'こんばんは。お疲れさま' },
  { id: 'reply-home', text: 'おかえりなさい。待ってたわよ' },
  { id: 'reply-night', text: 'おやすみ。いい夢見てね' },
  { id: 'reply-thanks', text: 'どういたしまして。嬉しいわ' },
  { id: 'reply-tired', text: 'お疲れさま。少し休んでね' },
  { id: 'reply-sleepy', text: '眠いの？ 無理しないでね' },
  { id: 'reply-hot', text: '暑いの？ 水分取ってね' },
  { id: 'reply-cold', text: '寒いの？ 暖かくしてね' },
  { id: 'reply-hungry', text: 'お腹すいたの？ 何か食べよう' },
  { id: 'reply-cute', text: 'えへへ、ありがとう。照れるわ' },
  { id: 'reply-yes', text: 'うん、わかったわ' },
  { id: 'reply-no', text: 'そっか、わかったわ' },
  { id: 'reply-unknown1', text: 'うんうん、それで？' },
  { id: 'reply-unknown2', text: 'へえ、そうなんだ' },
  { id: 'reply-unknown3', text: 'なるほどね' },
  { id: 'reply-time', text: '今の時間はね' },
  { id: 'reply-weather', text: '天気はパネルに出てるわよ' },
  { id: 'reply-card', text: '今月のクレカはね' },
  { id: 'reply-co2', text: '今のCO2はね' },
  { id: 'reply-temp', text: '室温はね' },
  { id: 'reply-track', text: '今流れてるのはね' },
  { id: 'reply-hear-fail', text: 'ごめん、うまく聞き取れなかったわ' },
];
const PHRASE_BY_ID = new Map(FELIS_PHRASES.map((p) => [p.id, p]));
const IDLE_IDS = FELIS_PHRASES.map((p) => p.id).filter((id) => id.startsWith('idle-'));
const TAP_IDS = FELIS_PHRASES.map((p) => p.id).filter((id) => id.startsWith('tap-'));
const UNKNOWN_IDS = ['reply-unknown1', 'reply-unknown2', 'reply-unknown3'];

// The user works nights and sleeps roughly 12:00-20:00 JST:
// during those hours Felis stays bubble-only so the panel
// never speaks into the room while he is asleep, and the
// always-listening ear pauses too.
export function isQuietHour(hour) {
  return hour >= 12 && hour < 20;
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function yen(value) {
  return `¥${Math.round(value).toLocaleString('ja-JP')}`;
}

// Irregular gap before the next unprompted line: mostly
// 10-30 minutes, sometimes a chatty 3-8, sometimes a quiet
// 30-55, so she never settles into a metronome.
export function nextSpeakDelayMs(random = Math.random) {
  const roll = random();
  const span = (min, max) => Math.round((min + random() * (max - min)) * 60_000);
  if (roll < 0.15) return span(3, 8);
  if (roll < 0.85) return span(10, 30);
  return span(30, 55);
}

// Pure context -> phrase choice, kept separate for tests.
// `context`: { hour, co2, rainPop, cardTotalYen, playing,
// random, lastId } where random() returns [0, 1). The
// previous line is excluded so she does not repeat herself.
export function pickPhrase(context) {
  const { hour, co2, rainPop, cardTotalYen, playing } = context;
  const random = context.random ?? Math.random;
  if (co2 !== null && co2 >= 1000) return 'co2-high';
  if (hour === 11) return 'sleep-soon';
  if (hour === 20) return 'wake';
  if (rainPop !== null && rainPop >= 60) return 'rain';
  if (cardTotalYen !== null && cardTotalYen >= 24000) return 'card-tight';
  let pool = [...IDLE_IDS];
  if (hour >= 0 && hour < 5) pool.push('late', 'late');
  if (co2 !== null && co2 < 800) pool.push('co2-good');
  if (rainPop !== null && rainPop <= 10) pool.push('sunny');
  if (cardTotalYen !== null && cardTotalYen < 15000) pool.push('card-ok');
  if (playing) pool.push('music', 'music');
  pool.push('news', 'electric');
  if (context.lastId) {
    const fresh = pool.filter((id) => id !== context.lastId);
    if (fresh.length) pool = fresh;
  }
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export function contextFromPayload(payload, now = new Date()) {
  const data = payload && typeof payload === 'object' ? payload : {};
  const history = Array.isArray(data.environment?.history)
    ? data.environment.history : [];
  let co2 = null;
  let temperature = null;
  let humidity = null;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (co2 === null && num(history[i]?.co2) !== null) co2 = history[i].co2;
    if (temperature === null && num(history[i]?.temperature) !== null) {
      temperature = history[i].temperature;
    }
    if (humidity === null && num(history[i]?.humidity) !== null) {
      humidity = history[i].humidity;
    }
    if (co2 !== null && temperature !== null && humidity !== null) break;
  }
  const hourly = data.weather?.hourly ?? {};
  const startHour = num(data.weather?.startHour) ?? now.getHours();
  let rainPop = null;
  for (let offset = 0; offset < 6; offset += 1) {
    const pop = num(hourly[String((startHour + offset) % 24)]?.pop);
    if (pop !== null) rainPop = Math.max(rainPop ?? 0, pop);
  }
  const item = data.stationhead?.item ?? {};
  return {
    hour: now.getHours(),
    minute: now.getMinutes(),
    co2,
    temperature,
    humidity,
    rainPop,
    cardTotalYen: num(data.card?.monthTotalYen),
    playing: Boolean(data.stationhead?.playing),
    trackName: typeof item.name === 'string' ? item.name : null,
    trackArtist: typeof item.artist === 'string' ? item.artist : null,
  };
}

// A dashboard change worth remarking on, or null. Pure so
// the thresholds stay testable; the caller applies per-line
// cooldowns and probability (track changes are chatty).
export function eventPhrase(previous, context) {
  if (!previous || !context) return null;
  if (previous.co2 !== null && previous.co2 < 1000
      && context.co2 !== null && context.co2 >= 1000) {
    return { id: 'co2-high', sub: `現在 ${Math.round(context.co2).toLocaleString('ja-JP')} ppm` };
  }
  if (previous.co2 !== null && previous.co2 >= 1000
      && context.co2 !== null && context.co2 < 800) {
    return { id: 'co2-clear', sub: `現在 ${Math.round(context.co2).toLocaleString('ja-JP')} ppm` };
  }
  if (previous.rainPop !== null && previous.rainPop < 60
      && context.rainPop !== null && context.rainPop >= 60) {
    return { id: 'rain', sub: `降水確率 ${Math.round(context.rainPop)}%` };
  }
  if (previous.cardTotalYen !== null && context.cardTotalYen !== null
      && context.cardTotalYen > previous.cardTotalYen) {
    return {
      id: 'card-used',
      sub: `+${yen(context.cardTotalYen - previous.cardTotalYen)}（今月 ${yen(context.cardTotalYen)}）`,
    };
  }
  if (context.playing && context.trackName
      && previous.trackName && context.trackName !== previous.trackName) {
    return {
      id: 'music',
      sub: context.trackArtist
        ? `${context.trackName} / ${context.trackArtist}` : context.trackName,
    };
  }
  return null;
}

// Keyword reply to a recognized utterance. Pure: the caller
// shows the heard text alongside, so a mishearing is visible
// instead of mysterious. `listenAgain` means she asked a
// question back and should keep listening for the answer.
export function replyToUtterance(rawText, context, random = Math.random) {
  const text = String(rawText ?? '').replace(/[\s。、！？!?・ー〜]/g, '');
  const ctx = context ?? {};
  const pick = (ids) => ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
  if (!text) return { id: 'reply-hear-fail', sub: '' };
  if (/^(フェリス|ふぇりす|フェリ)$/.test(text)) {
    return { id: 'tap-called', sub: '', listenAgain: true };
  }
  // Direct pose requests: she answers and moves.
  if (/座って|座りな|お座り/.test(text)) {
    return { id: 'reply-yes', sub: '', pose: 'sit' };
  }
  if (/寝転|横にな|ごろん/.test(text)) {
    return { id: 'reply-yes', sub: '', pose: 'lie' };
  }
  if (/寝て|おやすみなさい|眠って/.test(text)) {
    return { id: 'reply-night', sub: '', pose: 'sleep' };
  }
  if (/立って|起きて|起き上が/.test(text)) {
    return { id: 'reply-yes', sub: '', pose: 'stand' };
  }
  if (/伸び|ストレッチ/.test(text)) {
    return { id: 'reply-yes', sub: '', gesture: 'stretch' };
  }
  if (/手.*振|バイバイ|ばいばい/.test(text)) {
    return { id: 'reply-yes', sub: '', gesture: 'wave' };
  }
  if (/何時|時刻|時間は/.test(text)) {
    const hh = String(ctx.hour ?? 0).padStart(2, '0');
    const mm = String(ctx.minute ?? 0).padStart(2, '0');
    return { id: 'reply-time', sub: `${hh}:${mm}` };
  }
  if (/CO2|二酸化炭素|空気|換気/i.test(text)) {
    if (ctx.co2 !== null && ctx.co2 !== undefined) {
      return {
        id: ctx.co2 >= 1000 ? 'co2-high' : 'reply-co2',
        sub: `現在 ${Math.round(ctx.co2).toLocaleString('ja-JP')} ppm`,
      };
    }
    return { id: 'reply-co2', sub: 'まだ測れてないみたい' };
  }
  if (/室温|温度|湿度|部屋.*(暑|寒)/.test(text)) {
    const parts = [];
    if (ctx.temperature !== null && ctx.temperature !== undefined) {
      parts.push(`${ctx.temperature.toFixed(1)}℃`);
    }
    if (ctx.humidity !== null && ctx.humidity !== undefined) {
      parts.push(`湿度 ${Math.round(ctx.humidity)}%`);
    }
    return { id: 'reply-temp', sub: parts.join('　') || 'まだ測れてないみたい' };
  }
  if (/天気|雨|傘/.test(text)) {
    if (ctx.rainPop !== null && ctx.rainPop !== undefined && ctx.rainPop >= 60) {
      return { id: 'rain', sub: `降水確率 ${Math.round(ctx.rainPop)}%` };
    }
    if (ctx.rainPop !== null && ctx.rainPop !== undefined && ctx.rainPop <= 10) {
      return { id: 'sunny', sub: `降水確率 ${Math.round(ctx.rainPop)}%` };
    }
    return {
      id: 'reply-weather',
      sub: ctx.rainPop !== null && ctx.rainPop !== undefined
        ? `降水確率 ${Math.round(ctx.rainPop)}%` : '',
    };
  }
  if (/クレカ|カード|いくら使|利用額/.test(text)) {
    return {
      id: 'reply-card',
      sub: ctx.cardTotalYen !== null && ctx.cardTotalYen !== undefined
        ? `今月 ${yen(ctx.cardTotalYen)}` : 'まだ集計できてないみたい',
    };
  }
  if (/電気/.test(text)) return { id: 'electric', sub: '' };
  if (/曲|音楽|流れて|歌/.test(text)) {
    if (ctx.playing && ctx.trackName) {
      return {
        id: 'reply-track',
        sub: ctx.trackArtist ? `${ctx.trackName} / ${ctx.trackArtist}` : ctx.trackName,
      };
    }
    return { id: 'reply-track', sub: '今は流れてないみたい' };
  }
  if (/ただいま/.test(text)) return { id: 'reply-home', sub: '', gesture: 'wave' };
  if (/おはよう/.test(text)) return { id: 'reply-morning', sub: '', pose: 'stand', gesture: 'stretch' };
  if (/こんばんは/.test(text)) return { id: 'reply-evening', sub: '', gesture: 'wave' };
  if (/こんにちは|やっほ|ハロー/.test(text)) return { id: 'reply-hello', sub: '', gesture: 'wave' };
  if (/おやすみ/.test(text)) return { id: 'reply-night', sub: '', pose: 'sleep' };
  if (/ありがとう|助かった/.test(text)) return { id: 'reply-thanks', sub: '', gesture: 'wave' };
  if (/かわいい|可愛い|好きだ|大好き/.test(text)) return { id: 'reply-cute', sub: '', gesture: 'wave' };
  if (/疲れ|つかれ|しんどい/.test(text)) return { id: 'reply-tired', sub: '', pose: 'sit' };
  if (/眠い|ねむい|寝たい/.test(text)) return { id: 'reply-sleepy', sub: '', pose: 'lie' };
  if (/暑い|あつい/.test(text)) return { id: 'reply-hot', sub: '' };
  if (/寒い|さむい/.test(text)) return { id: 'reply-cold', sub: '' };
  if (/お腹|おなか|腹減|はらへ/.test(text)) return { id: 'reply-hungry', sub: '' };
  if (/^(うん|はい|そうだね|そうそう|オッケー|了解)/.test(text)) {
    return { id: 'reply-yes', sub: '' };
  }
  if (/^(いいえ|違う|ちがう|やだ|いや)/.test(text)) {
    return { id: 'reply-no', sub: '' };
  }
  return { id: pick(UNKNOWN_IDS), sub: '', listenAgain: true };
}

// Wake word inside a continuous transcript: returns the
// command after her name ('' when she was only called), or
// null when she was not addressed.
export function wakeCommand(rawText) {
  const text = String(rawText ?? '');
  const match = text.match(/(?:フェリス|ふぇりす|フェリ一ス|ふぇり一す)[、,\s]?(.*)$/);
  if (!match) return null;
  return match[1].trim();
}

// Wander spots as alignment fractions of the free space
// (0 = left/top edge, 1 = right/bottom edge). She drifts
// between panel corners and edges instead of staying fixed;
// the top strip is avoided so she never covers the clock.
export const FELIS_SPOTS = [
  { id: 'home', ax: 1, ay: 1 },
  { id: 'bottom-left', ax: 0, ay: 1 },
  { id: 'bottom-middle', ax: 0.52, ay: 1 },
  { id: 'left-middle', ax: 0.01, ay: 0.42 },
  { id: 'right-middle', ax: 0.99, ay: 0.38 },
  { id: 'left-lower', ax: 0.06, ay: 0.78 },
  { id: 'right-lower', ax: 0.94, ay: 0.72 },
];

export function nextSpot(currentId, random = Math.random) {
  const pool = FELIS_SPOTS.filter((spot) => spot.id !== currentId);
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

// Irregular pose changes for the 2D figure: she stands,
// sits, lies down and (in the sleep window) sleeps, with
// stretch/wave gestures in between. Pure so the weighting
// stays testable. Returns { pose } or { gesture }; the
// current pose is never re-picked, and quiet hours keep
// her down (sleep/lie/sit only, no gestures).
export function nextPose({ quiet = false, current = 'stand', random = Math.random } = {}) {
  const table = quiet
    ? [['sleep', 0.55], ['lie', 0.25], ['sit', 0.20]]
    : [['stand', 0.34], ['sit', 0.30], ['lie', 0.14],
      ['gesture:stretch', 0.11], ['gesture:wave', 0.11]];
  const pool = table.filter(([name]) => name !== current);
  const total = pool.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [name, weight] of pool) {
    roll -= weight;
    if (roll <= 0) {
      return name.startsWith('gesture:')
        ? { gesture: name.slice('gesture:'.length) }
        : { pose: name };
    }
  }
  return { pose: pool[pool.length - 1][0] };
}

// Pose/gesture that fits a spoken line, or null. Replies
// carry their own (see replyToUtterance); this covers the
// unprompted lines so her body matches her words.
export function poseForPhrase(id) {
  switch (id) {
    case 'wake': return { pose: 'stand', gesture: 'stretch' };
    case 'sleep-soon': return { pose: 'sit' };
    case 'late': return { pose: 'lie' };
    case 'idle-quiet': return { pose: 'sit' };
    case 'idle-stretch': return { gesture: 'stretch' };
    case 'idle-break': return { pose: 'sit' };
    case 'greet': return { gesture: 'wave' };
    default: return null;
  }
}

const MUTE_KEY = 'hp-felis-muted';
const EAR_KEY = 'hp-felis-ear';
const ENGINE_KEY = 'hp-felis-voice-engine';
const FIGURE_KEY = 'hp-felis-figure';
const OUTFIT_KEY = 'hp-felis-outfit';
export const OUTFIT_MODES = ['maid', 'dirndl'];
export const FIGURE_MODES = ['2d', '3d', 'booth'];
// Minimum gap for unprompted lines; event lines and replies
// bypass it through their own cooldowns / force flag.
const SPEAK_MIN_MS = 4 * 60_000;
const ALERT_COOLDOWN_MS = 60 * 60_000;
const EVENT_COOLDOWN_MS = 30 * 60_000;

function initFelis() {
  const root = document.getElementById('felis');
  if (!root) return;
  const figure = root.querySelector('.felisFigure');
  const bubble = root.querySelector('.felisBubble');
  const bubbleText = root.querySelector('.felisText');
  const bubbleSub = root.querySelector('.felisSub');
  const muteButton = document.querySelector('.felisMute');
  const talkButton = root.querySelector('.felisTalk');
  const earButton = document.querySelector('.felisEar');
  const settingsButton = document.getElementById('panelSettingsButton');
  const settingsPanel = document.getElementById('panelSettings');
  const engineButtons = [...document.querySelectorAll('.voiceEngine')];
  const figureButtons = [...document.querySelectorAll('.figureMode')];
  const figureStatus = document.getElementById('figureModeStatus');
  const outfitButtons = [...document.querySelectorAll('.outfitMode')];
  const outfitLoadButton = document.querySelector('.outfitLoad');
  const outfitFileInput = document.getElementById('outfitFile');
  const outfitStatus = document.getElementById('outfitStatus');
  const engineStatus = document.getElementById('voiceEngineStatus');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  let payload = null;
  let lastContext = null;
  let lastPhraseId = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let earOn = localStorage.getItem(EAR_KEY) === '1' && Boolean(Recognition);
  let voiceEngine = VOICE_ENGINES.includes(localStorage.getItem(ENGINE_KEY))
    ? localStorage.getItem(ENGINE_KEY) : 'chibi';
  // null = not probed yet; the irodori bank may not be
  // committed yet, in which case playback falls back.
  let irodoriAvailable = null;
  let audioUnlocked = false;
  let speaking = false;
  let listening = false;
  let pendingListen = false;
  let lastSpokenAt = 0;
  // Pose state for the 2D figure.
  // A pose the user asked for (or a reply chose) is held
  // for a few minutes before the irregular scheduler may
  // change it again.
  let currentPose = 'stand';
  let poseHoldUntil = 0;
  const lastAlertAt = new Map();
  const timers = new Set();

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };
  const rand = (min, max) => min + Math.random() * (max - min);

  function renderMute() {
    muteButton.textContent = muted ? '声オフ' : '声オン';
    muteButton.setAttribute('aria-pressed', String(muted));
  }
  renderMute();
  muteButton.addEventListener('click', (event) => {
    event.stopPropagation();
    muted = !muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    renderMute();
    if (!muted) speak(TAP_IDS[Math.floor(Math.random() * TAP_IDS.length)], { force: true });
  });

  // --- settings (gear, top-left) ------------------------------
  // Voice engine switches live: the next line uses the new
  // engine. The choice persists in localStorage; nothing is
  // fetched beyond the clip that gets played (plus one
  // metadata probe below).
  function renderEngine() {
    for (const button of engineButtons) {
      button.setAttribute('aria-checked',
        String(button.dataset.engine === voiceEngine));
    }
    if (!engineStatus) return;
    if (voiceEngine === 'chibi') {
      engineStatus.textContent = 'chibi-tts（mio）の事前合成クリップで喋るよ。';
    } else if (irodoriAvailable === true) {
      engineStatus.textContent = 'irodori-ttsの事前合成クリップで喋るよ。';
    } else if (irodoriAvailable === false) {
      engineStatus.textContent =
        'irodori-ttsのクリップはまだ生成されていないから、' +
        '今はchibi-ttsの声で代替再生するね。';
    } else {
      engineStatus.textContent = 'irodori-ttsのクリップを確認中…';
    }
  }
  // One metadata-only probe of a single clip tells whether
  // the irodori bank has been generated/committed yet. No
  // network fetch: an <audio> element keeps the no-polling rule.
  function probeIrodori() {
    if (irodoriAvailable !== null) { renderEngine(); return; }
    const probe = new Audio(VOICE_CLIP_PATHS.irodori('greet'));
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', () => {
      irodoriAvailable = true;
      renderEngine();
    }, { once: true });
    probe.addEventListener('error', () => {
      irodoriAvailable = false;
      renderEngine();
    }, { once: true });
  }
  for (const button of engineButtons) {
    button.addEventListener('click', () => {
      audioUnlocked = true;
      if (button.dataset.engine === voiceEngine) return;
      voiceEngine = button.dataset.engine;
      localStorage.setItem(ENGINE_KEY, voiceEngine);
      if (voiceEngine === 'irodori') probeIrodori();
      renderEngine();
      // A sample line in the new voice, right away.
      speak('idle-here', { force: true });
    });
  }
  renderEngine();
  if (voiceEngine === 'irodori') probeIrodori();

  // The full-body 2D figure is the standard figure; the
  // illustration-based 3D figure (felis3d.js + felis3d.glb,
  // modelled in Blender from the turnaround sprites) is
  // lazy-loaded only when picked in settings, so the panel
  // pays nothing for it by default. Canvas/WebGL failure
  // keeps the bust-up WebP / 2D fallback. Behaviour code
  // talks to figureApi, which forwards to whichever figure
  // is active; both share the same state API.
  const felis2d = createFelis2D(root.querySelector('.felisCanvas2d'));
  let felis3d = null;
  let felis3dKind = null; // 'illustration' | 'booth'
  let figureMode = FIGURE_MODES.includes(localStorage.getItem(FIGURE_KEY))
    ? localStorage.getItem(FIGURE_KEY) : '2d';
  const activeFigure = () =>
    ((figureMode === '3d' || figureMode === 'booth') && felis3d)
      ? felis3d : felis2d;
  const figureApi = new Proxy({}, {
    get: (_target, prop) => {
      const active = activeFigure();
      const value = active?.[prop];
      return typeof value === 'function' ? value.bind(active) : value;
    },
  });
  // Outfits are separate GLBs on the same base body. The maid
  // outfit is bundled; the dirndl pack's licence forbids
  // redistribution, so that outfit GLB is never served by the
  // panel -- it is loaded from a file the user picks and kept
  // only in this device's IndexedDB.
  let outfitMode = OUTFIT_MODES.includes(localStorage.getItem(OUTFIT_KEY))
    ? localStorage.getItem(OUTFIT_KEY) : 'maid';
  let dirndlBuffer = null;
  const outfitStore = {
    open() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open('hp-felis-outfits', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('outfits');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    async get(key) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const req = db.transaction('outfits').objectStore('outfits')
          .get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },
    async set(key, value) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const req = db.transaction('outfits', 'readwrite')
          .objectStore('outfits').put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
  };
  async function loadDirndlBuffer() {
    if (dirndlBuffer) return dirndlBuffer;
    try {
      dirndlBuffer = await outfitStore.get('dirndl');
    } catch {
      dirndlBuffer = null;
    }
    return dirndlBuffer;
  }
  function renderOutfit() {
    for (const button of outfitButtons) {
      button.setAttribute('aria-checked',
        String(button.dataset.outfit === outfitMode));
    }
    if (!outfitStatus) return;
    outfitStatus.textContent = outfitMode === 'dirndl'
      ? (dirndlBuffer
        ? 'ディアンドルだよ。衣装ファイルはこの端末の中だけに保存してるよ。'
        : 'ディアンドルの衣装ファイル（GLB）を読み込んでね。' +
          '再配布できない衣装だから、端末内だけに保存するよ。')
      : 'メイド服だよ。素体と衣装は別々に持ってるから着せ替えできるよ。';
  }
  async function applyOutfit(mode) {
    if (mode === 'dirndl' && !(await loadDirndlBuffer())) {
      outfitMode = 'dirndl';
      localStorage.setItem(OUTFIT_KEY, outfitMode);
      renderOutfit();
      outfitFileInput?.click();
      return;
    }
    outfitMode = mode;
    localStorage.setItem(OUTFIT_KEY, outfitMode);
    renderOutfit();
    if (felis3dKind === 'booth' && felis3d) {
      const ok = await felis3d.setOutfit(
        mode === 'dirndl' ? dirndlBuffer : null);
      if (!ok && outfitStatus) {
        outfitStatus.textContent =
          'その衣装ファイルは読み込めなかったから、前の衣装のままにするね。';
      }
    } else if (figureMode !== 'booth') {
      applyFigureMode('booth');
    }
  }
  for (const button of outfitButtons) {
    button.addEventListener('click', () => {
      audioUnlocked = true;
      if (button.dataset.outfit !== outfitMode
          || (button.dataset.outfit === 'dirndl' && !dirndlBuffer)) {
        applyOutfit(button.dataset.outfit);
      }
    });
  }
  outfitLoadButton?.addEventListener('click', () => {
    audioUnlocked = true;
    outfitFileInput?.click();
  });
  outfitFileInput?.addEventListener('change', async () => {
    const file = outfitFileInput.files?.[0];
    outfitFileInput.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      if (new DataView(buffer).getUint32(0, true) !== 0x46546c67) {
        throw new Error('not glb');
      }
      dirndlBuffer = buffer;
      await outfitStore.set('dirndl', buffer);
      await applyOutfit('dirndl');
    } catch {
      if (outfitStatus) {
        outfitStatus.textContent =
          'GLBファイルじゃないみたい。衣装のGLBを選んでね。';
      }
    }
  });
  renderOutfit();
  if (outfitMode === 'dirndl') {
    loadDirndlBuffer().then(renderOutfit);
  }
  function renderFigureMode() {
    for (const button of figureButtons) {
      button.setAttribute('aria-checked',
        String(button.dataset.figure === figureMode));
    }
    if (figureStatus) {
      figureStatus.textContent = figureMode === '3d'
        ? 'イラストベースの3Dだよ。ドラッグで回して見られるよ。'
        : figureMode === 'booth'
          ? 'BOOTHのFelisだよ。金髪の猫耳で、衣装は下で着せ替えできるよ。'
          : 'イラストの2D全身だよ。';
    }
  }
  async function applyFigureMode(mode) {
    if ((mode === '3d' || mode === 'booth')
        && felis3dKind !== (mode === 'booth' ? 'booth' : 'illustration')) {
      try {
        const { createFelis3D } = await import('./felis3d.js');
        felis3d?.setEnabled(false);
        felis3d = await createFelis3D(
          root.querySelector('.felisCanvas3d'),
          mode === 'booth' ? 'booth' : 'illustration',
          mode === 'booth' && outfitMode === 'dirndl'
            ? { outfitBuffer: await loadDirndlBuffer() } : {});
        felis3dKind = felis3d
          ? (mode === 'booth' ? 'booth' : 'illustration') : null;
      } catch {
        felis3d = null;
        felis3dKind = null;
      }
      if (!felis3d) {
        if (figureStatus) {
          figureStatus.textContent =
            'この端末では3Dを表示できなかったから、2Dのままにするね。';
        }
        mode = '2d';
      }
    }
    figureMode = mode;
    localStorage.setItem(FIGURE_KEY, figureMode);
    const is3d = (figureMode === '3d' || figureMode === 'booth')
      && Boolean(felis3d);
    root.classList.toggle('mode3d', is3d);
    root.classList.toggle('mode2d', !is3d && Boolean(felis2d));
    felis2d?.setEnabled(!is3d);
    felis3d?.setEnabled(is3d);
    figureApi.setReduced(reduced);
    figureApi.setPose(currentPose);
    renderFigureMode();
  }
  for (const button of figureButtons) {
    button.addEventListener('click', () => {
      audioUnlocked = true;
      if (button.dataset.figure !== figureMode) {
        applyFigureMode(button.dataset.figure);
      }
    });
  }
  root.classList.toggle('mode2d', Boolean(felis2d));
  figureApi.setReduced(reduced);
  figureApi.setEnabled(true);
  figureApi.setPose(currentPose);
  renderFigureMode();
  if (figureMode === '3d' || figureMode === 'booth') {
    applyFigureMode(figureMode);
  }
  function setPose(pose, { holdMs = 0 } = {}) {
    currentPose = pose;
    if (holdMs) poseHoldUntil = Date.now() + holdMs;
    root.classList.toggle('pose-sit', pose === 'sit');
    root.classList.toggle('pose-lie', pose === 'lie' || pose === 'sleep');
    figureApi.setPose(pose);
  }
  function applyPoseAction(action, { holdMs = 0 } = {}) {
    if (!action) return;
    if (action.pose) setPose(action.pose, { holdMs });
    if (action.gesture) {
      // A stretch reads best standing; a wave works seated.
      if (action.gesture === 'stretch'
          && (currentPose === 'lie' || currentPose === 'sleep')) {
        setPose('stand', { holdMs });
      }
      figureApi.gesture(action.gesture);
    }
  }
  function setSettingsOpen(open) {
    if (!settingsPanel || !settingsButton) return;
    settingsPanel.hidden = !open;
    settingsButton.setAttribute('aria-expanded', String(open));
    if (open && voiceEngine === 'irodori') probeIrodori();
  }
  settingsButton?.addEventListener('click', (event) => {
    event.stopPropagation();
    setSettingsOpen(settingsPanel.hidden);
  });
  settingsPanel?.addEventListener('click', (event) => event.stopPropagation());
  document.addEventListener('click', () => setSettingsOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setSettingsOpen(false);
  });

  // --- irregular idle motion ---------------------------------
  function blink() {
    if (document.hidden || reduced) return scheduleBlink();
    figureApi.blink();
    root.classList.add('blinking');
    later(() => {
      root.classList.remove('blinking');
      // Occasional double blink keeps it from feeling metronomic.
      if (Math.random() < 0.18) {
        later(() => {
          root.classList.add('blinking');
          later(() => root.classList.remove('blinking'), 110);
        }, 190);
      }
    }, rand(100, 160));
    scheduleBlink();
  }
  function scheduleBlink() {
    later(blink, rand(2200, 6500));
  }

  let pointerGazeUntil = 0;
  function gaze() {
    if (!document.hidden && !reduced && !root.classList.contains('moving')
        && Date.now() > pointerGazeUntil) {
      const x = rand(-3.5, 3.5);
      const tilt = rand(-1.1, 1.1);
      if (activeFigure()) {
        // Mostly a soft glance; sometimes a strong look
        // up or down, which turns her to the from-above /
        // from-below view for a few seconds.
        const gy = Math.random() < 0.18
          ? (Math.random() < 0.5 ? -1 : 1) * rand(0.65, 0.95)
          : rand(-0.35, 0.35);
        figureApi.gaze(x / 3.5, gy, tilt * 0.05);
      } else {
        figure.style.transform =
          `translateX(${x.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg)`;
      }
    }
    later(gaze, rand(4000, 11000));
  }
  // She also follows the pointer with her eyes/head for a
  // few seconds (kiosk has no pointer; harmless there).
  let lastPointerGaze = 0;
  addEventListener('pointermove', (event) => {
    if (reduced || !activeFigure()) return;
    const now = Date.now();
    if (now - lastPointerGaze < 120) return;
    lastPointerGaze = now;
    const rect = root.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height * 0.3;
    const dx = (event.clientX - cx) / Math.max(240, innerWidth / 2);
    const dy = (event.clientY - cy) / Math.max(240, innerHeight / 2);
    pointerGazeUntil = now + 4000;
    const gx = Math.max(-1, Math.min(1, dx));
    const gy = Math.max(-1, Math.min(1, dy));
    figureApi.gaze(gx, gy, 0);
  });

  // --- wandering ----------------------------------------------
  // She glides to a new spot every half-minute or so, facing
  // her direction of travel, then idles there. Speaking,
  // listening and hidden pages pause the walk;
  // reduced-motion stays home.
  let spot = FELIS_SPOTS[0];
  function place(target, instant = false) {
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    const x = Math.max(0, (innerWidth - width) * target.ax);
    const y = Math.max(0, (innerHeight - height) * target.ay);
    const previous = root.style.transform;
    if (instant) root.style.transitionDuration = '0s';
    root.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    if (instant) requestAnimationFrame(() => { root.style.transitionDuration = ''; });
    root.classList.toggle('side-left', target.ax < 0.4);
    return { x, y, previous };
  }
  function wander() {
    if (document.hidden || reduced || speaking || listening) {
      later(wander, speaking || listening ? rand(3000, 6000) : rand(6000, 14000));
      return;
    }
    // She gets up before she walks anywhere. In the sleep
    // window she mostly stays down instead: wandering is
    // rare and slow there, so the panel stays quiet.
    if (currentPose !== 'stand') {
      if (isQuietHour(new Date().getHours()) && Math.random() < 0.8) {
        later(wander, rand(60000, 120000));
        return;
      }
      setPose('stand');
      later(wander, 1100);
      return;
    }
    const from = spot;
    spot = nextSpot(spot.id);
    const distance = Math.hypot(spot.ax - from.ax, spot.ay - from.ay);
    const travelMs = Math.round(2600 + distance * 5200);
    root.style.transitionDuration = `${travelMs}ms`;
    root.classList.toggle('flip', spot.ax < from.ax);
    root.classList.add('moving');
    // She swings arms/legs and leans slightly into the
    // walk. Gaze resumes on arrival.
    figureApi.setMoving(spot.ax < from.ax ? -1 : 1);
    if (!activeFigure()) {
      figure.style.transform =
        `rotate(${spot.ax < from.ax ? -1.6 : 1.6}deg)`;
    }
    place(spot);
    later(() => {
      root.classList.remove('moving');
      figureApi.setMoving(0);
      figure.style.transform = '';
      // Arriving somewhere new sometimes earns a remark
      // (still bound by the normal speech cadence).
      if (Math.random() < 0.22) speakFromContext();
    }, travelMs + 120);
    const dwell = location.hash === '#demo'
      ? rand(5000, 9000) : rand(28000, 75000);
    later(wander, travelMs + dwell);
  }
  place(spot, true);
  addEventListener('resize', () => place(spot, true));

  // --- speech -------------------------------------------------
  let audioContext = null;
  let mouthFrame = 0;

  function setMouth(open) {
    root.style.setProperty('--mouth', open.toFixed(3));
    figureApi.setMouth(open);
  }

  function stopMouth() {
    cancelAnimationFrame(mouthFrame);
    setMouth(0);
    root.classList.remove('talking');
    figureApi.setTalking(false);
    speaking = false;
    if (pendingListen) {
      pendingListen = false;
      startListening();
    } else {
      resumeEar();
    }
  }

  // Timed mouth motion when no clip can play (missing file,
  // locked audio, quiet hours, muted): syllable-ish flutter
  // for roughly the reading time of the line.
  function flutterMouth(text) {
    const until = performance.now() + Math.max(1200, text.length * 170);
    const step = () => {
      if (performance.now() > until) { stopMouth(); return; }
      setMouth(0.25 + Math.random() * 0.75);
      mouthFrame = requestAnimationFrame(() => later(step, rand(70, 150)));
    };
    step();
  }

  function playClip(id, text, engine = voiceEngine) {
    const audio = new Audio(VOICE_CLIP_PATHS[engine](id));
    audio.preload = 'auto';
    let analyser = null;
    try {
      audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
      const source = audioContext.createMediaElementSource(audio);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser).connect(audioContext.destination);
    } catch { analyser = null; }
    const levels = analyser ? new Uint8Array(analyser.fftSize) : null;
    const follow = () => {
      if (audio.paused || audio.ended) return;
      if (analyser) {
        analyser.getByteTimeDomainData(levels);
        let peak = 0;
        for (const v of levels) peak = Math.max(peak, Math.abs(v - 128) / 128);
        setMouth(Math.min(1, peak * 2.6));
      } else {
        setMouth(0.25 + Math.random() * 0.75);
      }
      mouthFrame = requestAnimationFrame(follow);
    };
    audio.addEventListener('playing', follow, { once: true });
    audio.addEventListener('ended', stopMouth, { once: true });
    // A missing irodori clip (bank not generated yet; the
    // asset fallback answers 200 text/html, which the audio
    // element rejects) falls back to the same line in the
    // chibi voice, once; any other failure degrades to
    // bubble + timed mouth motion.
    let failed = false;
    const fail = () => {
      if (failed) return;
      failed = true;
      if (engine === 'irodori') {
        irodoriAvailable = false;
        renderEngine();
        playClip(id, text, 'chibi');
      } else {
        flutterMouth(text);
      }
    };
    audio.addEventListener('error', fail, { once: true });
    audio.play().catch(fail);
  }

  function showBubble(text, sub = '') {
    bubbleText.textContent = text;
    bubbleSub.textContent = sub;
    bubbleSub.hidden = !sub;
    bubble.classList.add('show');
    later(() => { if (!listening) bubble.classList.remove('show'); },
      Math.max(4500, text.length * 320 + sub.length * 120));
  }

  function speak(id, { force = false, sub = '', listenAfter = false } = {}) {
    const phrase = PHRASE_BY_ID.get(id);
    if (!phrase || speaking || listening) return false;
    const now = Date.now();
    if (!force && now - lastSpokenAt < SPEAK_MIN_MS) return false;
    if (id === 'co2-high' || id === 'rain' || id === 'card-tight') {
      if (!force && now - (lastAlertAt.get(id) ?? 0) < ALERT_COOLDOWN_MS) return false;
      lastAlertAt.set(id, now);
    }
    lastSpokenAt = now;
    lastPhraseId = id;
    speaking = true;
    pendingListen = listenAfter && Boolean(Recognition);
    pauseEar();
    showBubble(phrase.text, sub);
    root.classList.add('talking');
    figureApi.setTalking(true);
    // Her body matches the line (wake = stand + stretch,
    // sleep-soon = sit, ...), unless the user recently
    // asked for a specific pose.
    if (Date.now() > poseHoldUntil) applyPoseAction(poseForPhrase(id));
    const quiet = isQuietHour(new Date().getHours());
    if (!muted && !quiet && (audioUnlocked || force)) playClip(id, phrase.text);
    else flutterMouth(phrase.text);
    return true;
  }

  // Text-only line for states with no clip (recognition
  // unavailable, ear paused for sleep, ...).
  function speakText(text, sub = '') {
    if (speaking || listening) return;
    speaking = true;
    showBubble(text, sub);
    root.classList.add('talking');
    figureApi.setTalking(true);
    flutterMouth(text);
  }

  function speakFromContext(force = false) {
    const context = contextFromPayload(payload);
    const id = pickPhrase({ ...context, lastId: lastPhraseId });
    const sub = id === 'co2-high' && context.co2 !== null
      ? `現在 ${Math.round(context.co2).toLocaleString('ja-JP')} ppm` : '';
    if (!speak(id, { force, sub })) return;
    // Occasionally she adds a short follow-up a little later,
    // like thinking of one more thing to say.
    if (!force && Math.random() < 0.18) {
      later(() => {
        if (!document.hidden && !speaking && !listening) {
          const follow = pickPhrase({
            ...contextFromPayload(payload), lastId: lastPhraseId,
          });
          speak(follow, { force: true });
        }
      }, rand(25_000, 70_000));
    }
  }

  function scheduleSpeech(first = false) {
    later(() => {
      if (!document.hidden) speakFromContext();
      scheduleSpeech();
    }, first ? rand(6000, 12000) : nextSpeakDelayMs());
  }

  // Irregular pose changes between walks and lines. She
  // settles somewhere, sits or lies down for a while,
  // stretches, waves, gets up again; in the sleep window
  // she mostly sleeps. Speaking/listening, a user-requested
  // pose hold, hidden pages and reduced-motion all pause
  // it. No fetch, no polling: a plain timer.
  function poseTick() {
    const demo = location.hash === '#demo';
    later(poseTick, demo ? rand(6000, 10000) : rand(45000, 110000));
    if (document.hidden || reduced || speaking || listening) return;
    if (Date.now() < poseHoldUntil) return;
    if (root.classList.contains('moving')) return;
    const quiet = isQuietHour(new Date().getHours());
    applyPoseAction(nextPose({ quiet, current: currentPose }));
  }

  // --- voice input --------------------------------------------
  // One recognition object reused for push-to-talk and the
  // always-listening ear; modes differ only in `continuous`
  // and in how final transcripts are routed.
  let recognition = null;
  let recognitionRunning = false;
  let earRestartTimer = 0;
  let awaitingCommandUntil = 0;
  let recognitionBroken = false;
  let networkErrors = 0;

  function renderEar() {
    earButton.textContent = earOn ? '聞き耳オン' : '聞き耳オフ';
    earButton.setAttribute('aria-pressed', String(earOn));
    earButton.disabled = !Recognition || recognitionBroken;
    talkButton.disabled = !Recognition || recognitionBroken;
  }

  function makeRecognition(continuous) {
    const rec = new Recognition();
    rec.lang = 'ja-JP';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = continuous;
    rec.addEventListener('result', (event) => {
      if (rec !== recognition) return; // stale session
      networkErrors = 0;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) handleTranscript(transcript, continuous);
        else interim += transcript;
      }
      if (interim && listening) {
        bubbleSub.textContent = `「${interim}」`;
        bubbleSub.hidden = false;
      }
    });
    rec.addEventListener('error', (event) => {
      if (rec !== recognition) return;
      recognitionRunning = false;
      // A lone network error can be transient; three in a row
      // means there is no speech service behind this browser.
      if (event.error === 'network') networkErrors += 1;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed'
          || event.error === 'audio-capture' || networkErrors >= 3) {
        // Plain Chromium, denied mic, or no speech service:
        // stop offering voice input instead of failing loudly
        // on every restart.
        recognitionBroken = true;
        earOn = false;
        localStorage.setItem(EAR_KEY, '0');
        renderEar();
        if (listening) {
          listening = false;
          root.classList.remove('listening');
          figureApi.setListening(false);
          speakText('音声認識が使えないみたい', 'マイク許可とブラウザを確認してね');
        }
      } else if (listening && event.error === 'no-speech') {
        listening = false;
        root.classList.remove('listening');
        figureApi.setListening(false);
        speak('reply-hear-fail', { force: true });
      }
    });
    rec.addEventListener('end', () => {
      if (rec !== recognition) return;
      recognitionRunning = false;
      if (listening) {
        listening = false;
        root.classList.remove('listening');
        figureApi.setListening(false);
        bubble.classList.remove('show');
      }
      resumeEar();
    });
    return rec;
  }

  function stopRecognition() {
    if (recognition && recognitionRunning) {
      try { recognition.stop(); } catch { /* already stopped */ }
    }
    recognitionRunning = false;
  }

  function handleTranscript(transcript, continuous) {
    const heard = String(transcript ?? '').trim();
    if (!heard) return;
    if (continuous) {
      const command = wakeCommand(heard);
      if (command === null) {
        // Not addressed to her; unless she just asked a
        // question back, stay out of the conversation.
        if (Date.now() > awaitingCommandUntil) return;
        answer(heard);
        return;
      }
      if (!command) {
        awaitingCommandUntil = Date.now() + 12_000;
        speak('tap-called', { force: true });
        return;
      }
      answer(command, heard);
      return;
    }
    listening = false;
    root.classList.remove('listening');
    figureApi.setListening(false);
    answer(heard);
  }

  function answer(heard, fullHeard = heard) {
    awaitingCommandUntil = 0;
    const reply = replyToUtterance(heard, contextFromPayload(payload));
    const sub = [`「${fullHeard}」`, reply.sub].filter(Boolean).join('　');
    // Stop the ear while she talks so her own voice (and the
    // music) cannot trigger her; stopMouth resumes it, or
    // reopens push-to-talk when she asked something back and
    // the ear is off.
    stopRecognition();
    // Pose requests and fitting replies move her body too,
    // held a few minutes against the irregular scheduler.
    applyPoseAction(reply, { holdMs: 3 * 60_000 });
    speak(reply.id, {
      force: true,
      sub,
      listenAfter: Boolean(reply.listenAgain) && !earOn,
    });
    if (reply.listenAgain && earOn) {
      awaitingCommandUntil = Date.now() + 15_000;
    }
  }

  // Push-to-talk: one utterance, then she answers.
  function startListening() {
    if (!Recognition || recognitionBroken || speaking) return;
    stopRecognition();
    clearTimeout(earRestartTimer);
    recognition = makeRecognition(false);
    listening = true;
    // Being spoken to wakes her up to a sitting listen.
    if (currentPose === 'lie' || currentPose === 'sleep') {
      setPose('sit', { holdMs: 60_000 });
    }
    root.classList.add('listening');
    figureApi.setListening(true);
    bubbleText.textContent = '聞いてるわ…';
    bubbleSub.textContent = '';
    bubbleSub.hidden = true;
    bubble.classList.add('show');
    try {
      recognition.start();
      recognitionRunning = true;
    } catch {
      // Previous session may still be closing; retry once.
      listening = false;
      root.classList.remove('listening');
      figureApi.setListening(false);
      later(() => { if (!speaking && !listening) startListening(); }, 600);
    }
  }

  function pauseEar() {
    clearTimeout(earRestartTimer);
    if (earOn) stopRecognition();
  }

  function resumeEar() {
    if (!earOn || !Recognition || recognitionBroken) return;
    if (speaking || listening || recognitionRunning) return;
    clearTimeout(earRestartTimer);
    const quiet = isQuietHour(new Date().getHours());
    // Sleep window: keep the mic off; re-check periodically
    // so the ear returns on its own after 20:00.
    const delay = document.hidden || quiet ? 5 * 60_000 : 700;
    earRestartTimer = later(() => {
      if (!earOn || speaking || listening || document.hidden
          || isQuietHour(new Date().getHours())) {
        resumeEar();
        return;
      }
      recognition = makeRecognition(true);
      try {
        recognition.start();
        recognitionRunning = true;
      } catch {
        resumeEar();
      }
    }, delay);
  }

  talkButton.addEventListener('click', (event) => {
    event.stopPropagation();
    audioUnlocked = true;
    if (listening) { stopRecognition(); return; }
    startListening();
  });
  earButton.addEventListener('click', (event) => {
    event.stopPropagation();
    audioUnlocked = true;
    earOn = !earOn;
    localStorage.setItem(EAR_KEY, earOn ? '1' : '0');
    renderEar();
    if (earOn) {
      if (isQuietHour(new Date().getHours())) {
        speakText('睡眠時間は聞き耳を止めてるよ', '20時から聞くね。話すボタンは使えるよ');
      } else {
        speak('tap-listening', { force: true, sub: '「フェリス」って呼んでね' });
      }
      resumeEar();
    } else {
      pauseEar();
      stopRecognition();
    }
  });
  renderEar();
  resumeEar();

  // Browsers block audio before a gesture; the kiosk launch
  // flags in docs/homepanel-web.md bypass that, and any tap
  // on the panel unlocks it everywhere else.
  const unlock = () => { audioUnlocked = true; };
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });

  figure.addEventListener('click', () => {
    audioUnlocked = true;
    if (figureApi.consumeDrag?.()) return;
    // A tap rouses her: up she gets, then the hop.
    if (currentPose !== 'stand') setPose('stand', { holdMs: 60_000 });
    figureApi.hop();
    if (listening) { stopRecognition(); return; }
    // Tap = talk to her: a short answer, then she listens.
    speak(TAP_IDS[Math.floor(Math.random() * TAP_IDS.length)],
      { force: true, listenAfter: Boolean(Recognition) && !recognitionBroken });
  });

  addEventListener('hp-dashboard', (event) => {
    payload = event.detail;
    const context = contextFromPayload(payload);
    const previous = lastContext;
    lastContext = context;
    if (document.hidden || speaking || listening) return;
    const eventLine = eventPhrase(previous, context);
    if (!eventLine) return;
    // Track changes are frequent; remark on only some.
    if (eventLine.id === 'music' && Math.random() >= 0.35) return;
    const now = Date.now();
    if (now - (lastAlertAt.get(`event:${eventLine.id}`) ?? 0) < EVENT_COOLDOWN_MS) return;
    lastAlertAt.set(`event:${eventLine.id}`, now);
    speak(eventLine.id, { force: true, sub: eventLine.sub });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseEar();
    else resumeEar();
  });

  if (location.hash === '#demo') {
    payload = {
      environment: { history: [{ co2: 1240, temperature: 21.4, humidity: 44 }] },
      weather: { startHour: 10, hourly: { 10: { pop: 70 } } },
      card: { monthTotalYen: 21778 },
      stationhead: { playing: true, item: { name: 'サンプル曲', artist: 'サンプルアーティスト' } },
    };
    later(() => speak('greet', { force: true }), 800);
  }

  scheduleBlink();
  later(gaze, rand(1500, 4000));
  later(wander, location.hash === '#demo' ? 4000 : rand(14000, 30000));
  later(poseTick, location.hash === '#demo' ? 3000 : rand(20000, 45000));
  scheduleSpeech(true);
}

if (typeof document !== 'undefined') initFelis();
