// Felis resident on the HomePanel Web panel.
//
// A light 2D companion over the dashboard: one static WebP,
// procedural eyelid / mouth overlays, and irregular motion
// (wandering between panel spots, blinks, gaze shifts, head
// tilts) driven by randomized timers that pause while the
// page is hidden. No framework, no extra
// polling: context comes from the dashboard payload panel.js
// already fetched (the `hp-dashboard` event), so D1 reads and
// writes do not grow.
//
// Speech uses clips generated ahead of time with chibi-tts
// (scripts/generate-felis-voice-chibi.mjs, voice "mio") and
// served as static assets from /felis/voice/<id>.opus: the
// whole phrase bank is ~200KB, so no TTS model or WASM ever
// runs on the Surface Go or in the Worker, and the strict
// CSP needs no external exception. Playback is a plain
// <audio> element with WebAudio amplitude driving the mouth
// overlay. When a clip is missing or audio is locked, the
// speech bubble and timed mouth motion still carry the line.
// A designed Irodori-TTS voice can replace the clips later
// via scripts/generate-felis-voice.mjs (same paths).

export const FELIS_PHRASES = [
  { id: 'greet', text: 'おかえり。今日もお疲れさま' },
  { id: 'wake', text: 'おはよう。よく寝れた？' },
  { id: 'sleep-soon', text: 'そろそろ寝る時間よ。無理しないでね' },
  { id: 'late', text: '夜更かしさんね。わたしは起きてるわ' },
  { id: 'co2-high', text: 'CO2が上がってるわ。換気してちょうだい' },
  { id: 'co2-good', text: '空気、いい感じよ' },
  { id: 'rain', text: '雨が近づいてるわ。傘を忘れないでね' },
  { id: 'sunny', text: 'いい天気ね' },
  { id: 'card-ok', text: '今月のクレカ、まだ余裕があるわ' },
  { id: 'card-tight', text: 'クレカ、そろそろ気をつけてね' },
  { id: 'music', text: 'いい曲が流れてるわね' },
  { id: 'news', text: 'ニュース、気になるのがあるかも' },
  { id: 'electric', text: '電気代、見てるわよ' },
  { id: 'idle-break', text: 'ねえ、少し休憩しない？' },
  { id: 'idle-here', text: 'わたし、ここにいるわよ' },
  { id: 'idle-day', text: '今日はどんな一日だった？' },
  { id: 'idle-water', text: '水分、取ってる？' },
  { id: 'idle-stretch', text: '肩、凝ってない？ 伸びしてごらん' },
  { id: 'idle-watch', text: 'ふふ、見てるわよ' },
  { id: 'tap-what', text: 'なあに？' },
  { id: 'tap-called', text: '呼んだ？' },
  { id: 'tap-listening', text: 'うん、聞いてるわ' },
];
const PHRASE_BY_ID = new Map(FELIS_PHRASES.map((p) => [p.id, p]));
const IDLE_IDS = FELIS_PHRASES.map((p) => p.id).filter((id) => id.startsWith('idle-'));
const TAP_IDS = FELIS_PHRASES.map((p) => p.id).filter((id) => id.startsWith('tap-'));

// The user works nights and sleeps roughly 12:00-20:00 JST:
// during those hours Felis stays bubble-only so the panel
// never speaks into the room while he is asleep.
export function isQuietHour(hour) {
  return hour >= 12 && hour < 20;
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// Pure context -> phrase choice, kept separate for tests.
// `context`: { hour, co2, rainPop, cardTotalYen, playing,
// random } where random() returns [0, 1).
export function pickPhrase(context) {
  const { hour, co2, rainPop, cardTotalYen, playing } = context;
  const random = context.random ?? Math.random;
  if (co2 !== null && co2 >= 1000) return 'co2-high';
  if (hour === 11) return 'sleep-soon';
  if (hour === 20) return 'wake';
  if (rainPop !== null && rainPop >= 60) return 'rain';
  if (cardTotalYen !== null && cardTotalYen >= 24000) return 'card-tight';
  const pool = [...IDLE_IDS];
  if (hour >= 0 && hour < 5) pool.push('late', 'late');
  if (co2 !== null && co2 < 800) pool.push('co2-good');
  if (rainPop !== null && rainPop <= 10) pool.push('sunny');
  if (cardTotalYen !== null && cardTotalYen < 15000) pool.push('card-ok');
  if (playing) pool.push('music', 'music');
  pool.push('news', 'electric');
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export function contextFromPayload(payload, now = new Date()) {
  const data = payload && typeof payload === 'object' ? payload : {};
  const history = Array.isArray(data.environment?.history)
    ? data.environment.history : [];
  let co2 = null;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (num(history[i]?.co2) !== null) { co2 = history[i].co2; break; }
  }
  const hourly = data.weather?.hourly ?? {};
  const startHour = num(data.weather?.startHour) ?? now.getHours();
  let rainPop = null;
  for (let offset = 0; offset < 6; offset += 1) {
    const pop = num(hourly[String((startHour + offset) % 24)]?.pop);
    if (pop !== null) rainPop = Math.max(rainPop ?? 0, pop);
  }
  return {
    hour: now.getHours(),
    co2,
    rainPop,
    cardTotalYen: num(data.card?.monthTotalYen),
    playing: Boolean(data.stationhead?.playing),
  };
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

const MUTE_KEY = 'hp-felis-muted';
const SPEAK_MIN_MS = 12 * 60_000;
const SPEAK_MAX_MS = 25 * 60_000;
const ALERT_COOLDOWN_MS = 60 * 60_000;

function initFelis() {
  const root = document.getElementById('felis');
  if (!root) return;
  const figure = root.querySelector('.felisFigure');
  const bubble = root.querySelector('.felisBubble');
  const bubbleText = root.querySelector('.felisText');
  const bubbleSub = root.querySelector('.felisSub');
  const muteButton = root.querySelector('.felisMute');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let payload = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let audioUnlocked = false;
  let speaking = false;
  let lastSpokenAt = 0;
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

  // --- irregular idle motion ---------------------------------
  function blink() {
    if (document.hidden || reduced) return scheduleBlink();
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

  function gaze() {
    if (!document.hidden && !reduced && !root.classList.contains('moving')) {
      const x = rand(-3.5, 3.5);
      const tilt = rand(-1.1, 1.1);
      figure.style.transform =
        `translateX(${x.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg)`;
    }
    later(gaze, rand(4000, 11000));
  }

  // --- wandering ----------------------------------------------
  // She glides to a new spot every half-minute or so, facing
  // her direction of travel, then idles there. Speaking and
  // hidden pages pause the walk; reduced-motion stays home.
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
    if (document.hidden || reduced || speaking) {
      later(wander, speaking ? rand(3000, 6000) : rand(6000, 14000));
      return;
    }
    const from = spot;
    spot = nextSpot(spot.id);
    const distance = Math.hypot(spot.ax - from.ax, spot.ay - from.ay);
    const travelMs = Math.round(2600 + distance * 5200);
    root.style.transitionDuration = `${travelMs}ms`;
    root.classList.toggle('flip', spot.ax < from.ax);
    root.classList.add('moving');
    // Slight lean into the walk; gaze resumes on arrival.
    figure.style.transform =
      `rotate(${spot.ax < from.ax ? -1.6 : 1.6}deg)`;
    place(spot);
    later(() => {
      root.classList.remove('moving');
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
  }

  function stopMouth() {
    cancelAnimationFrame(mouthFrame);
    setMouth(0);
    root.classList.remove('talking');
    speaking = false;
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

  function playClip(id, text) {
    const audio = new Audio(`/felis/voice/${id}.opus`);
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
    audio.addEventListener('error', () => flutterMouth(text), { once: true });
    audio.play().catch(() => flutterMouth(text));
  }

  function speak(id, { force = false, sub = '' } = {}) {
    const phrase = PHRASE_BY_ID.get(id);
    if (!phrase || speaking) return;
    const now = Date.now();
    if (!force && now - lastSpokenAt < SPEAK_MIN_MS) return;
    if (id === 'co2-high' || id === 'rain' || id === 'card-tight') {
      if (!force && now - (lastAlertAt.get(id) ?? 0) < ALERT_COOLDOWN_MS) return;
      lastAlertAt.set(id, now);
    }
    lastSpokenAt = now;
    speaking = true;
    bubbleText.textContent = phrase.text;
    bubbleSub.textContent = sub;
    bubbleSub.hidden = !sub;
    bubble.classList.add('show');
    root.classList.add('talking');
    later(() => bubble.classList.remove('show'),
      Math.max(4500, phrase.text.length * 320));
    const quiet = isQuietHour(new Date().getHours());
    if (!muted && !quiet && (audioUnlocked || force)) playClip(id, phrase.text);
    else flutterMouth(phrase.text);
  }

  function speakFromContext(force = false) {
    const context = contextFromPayload(payload);
    const id = pickPhrase(context);
    const sub = id === 'co2-high' && context.co2 !== null
      ? `現在 ${Math.round(context.co2).toLocaleString('ja-JP')} ppm` : '';
    speak(id, { force, sub });
  }

  function scheduleSpeech(first = false) {
    later(() => {
      if (!document.hidden) speakFromContext();
      scheduleSpeech();
    }, first ? rand(6000, 12000) : rand(SPEAK_MIN_MS, SPEAK_MAX_MS));
  }

  // Browsers block audio before a gesture; the kiosk launch
  // flags in docs/homepanel-web.md bypass that, and any tap
  // on the panel unlocks it everywhere else.
  const unlock = () => { audioUnlocked = true; };
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });

  figure.addEventListener('click', () => {
    audioUnlocked = true;
    speak(TAP_IDS[Math.floor(Math.random() * TAP_IDS.length)], { force: true });
  });

  addEventListener('hp-dashboard', (event) => {
    payload = event.detail;
    // A fresh payload can carry an urgent context (CO2): let
    // it interrupt the idle cadence, still cooldown-bound.
    const context = contextFromPayload(payload);
    if (context.co2 !== null && context.co2 >= 1000) {
      speak('co2-high', {
        sub: `現在 ${Math.round(context.co2).toLocaleString('ja-JP')} ppm`,
      });
    }
  });

  if (location.hash === '#demo') {
    payload = {
      environment: { history: [{ co2: 1240 }] },
      weather: { startHour: 10, hourly: { 10: { pop: 70 } } },
      card: { monthTotalYen: 21778 },
      stationhead: { playing: true },
    };
    later(() => speak('greet', { force: true }), 800);
  }

  scheduleBlink();
  later(gaze, rand(1500, 4000));
  later(wander, location.hash === '#demo' ? 4000 : rand(14000, 30000));
  scheduleSpeech(true);
}

if (typeof document !== 'undefined') initFelis();
