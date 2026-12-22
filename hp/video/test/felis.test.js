import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import {
  FELIS_PHRASES,
  VOICE_CLIP_PATHS,
  VOICE_ENGINES,
  contextFromPayload,
  eventPhrase,
  isQuietHour,
  nextPose,
  onFelisBody,
  nextSpeakDelayMs,
  poseForPhrase,
  sceneForPhrase,
  pickPhrase,
  replyToUtterance,
  tickleZone,
  wakeCommand,
} from '../public/felis.js';
import {
  FELIS2D_GESTURES, FELIS2D_PARTS, FELIS2D_POSES, FELIS2D_SPRITE,
  FELIS2D_VIEWS,
} from '../public/felis2d.js';

const html = await readFile(new URL('../public/panel.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/panel.css', import.meta.url), 'utf8');
const felisJs = await readFile(new URL('../public/felis.js', import.meta.url), 'utf8');
const felis2dJs = await readFile(new URL('../public/felis2d.js', import.meta.url), 'utf8');

test('felis shell is wired into the panel under the strict CSP', () => {
  assert.match(html, /id="felis"/);
  assert.match(html, /<img src="\/felis\/felis\.webp"/);
  assert.match(html, /<script type="module" src="\/felis\.js"><\/script>/);
  assert.doesNotMatch(html, /<style(?:\s|>)/i);
  // Blink / mouth overlays exist and motion stays subtle.
  assert.match(css, /\.felisLid/);
  assert.match(css, /#felis\.blinking \.felisLid/);
  assert.match(css, /\.felisMouth/);
  assert.match(css, /prefers-reduced-motion/);
});

test('avatar asset stays light for the 4GB kiosk', async () => {
  const { size } = await stat(new URL('../public/felis/felis.webp', import.meta.url));
  assert.ok(size < 120_000, `felis.webp is ${size} bytes`);
});

test('phrase bank ids are unique and clip-safe', () => {
  const ids = FELIS_PHRASES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const phrase of FELIS_PHRASES) {
    assert.match(phrase.id, /^[a-z0-9-]+$/);
    assert.ok(phrase.text.length > 0 && phrase.text.length <= 40);
  }
  // Speech plays pre-generated clips only; no TTS model
  // runs in the browser.
  assert.match(felisJs, /\/felis\/voice\/\$\{id\}\.opus/);
});

test('every phrase has a light pre-generated voice clip', async () => {
  let total = 0;
  for (const phrase of FELIS_PHRASES) {
    const { size } = await stat(
      new URL(`../public/felis/voice/${phrase.id}.opus`, import.meta.url),
    );
    assert.ok(size > 1000, `${phrase.id}.opus is ${size} bytes`);
    total += size;
  }
  // The whole bank stays far below the ~10MB a browser-side
  // chibi-tts + chibi-yomi runtime would download.
  assert.ok(total < 650_000, `voice bank is ${total} bytes`);
});

test('quiet hours cover the night-shift sleep window', () => {
  assert.equal(isQuietHour(11), false);
  assert.equal(isQuietHour(12), true);
  assert.equal(isQuietHour(19), true);
  assert.equal(isQuietHour(20), false);
  assert.equal(isQuietHour(3), false);
});

test('context picks urgent lines first', () => {
  const base = { hour: 22, co2: 600, rainPop: 0, cardTotalYen: 5000, playing: false };
  assert.equal(pickPhrase({ ...base, co2: 1240 }), 'co2-high');
  assert.equal(pickPhrase({ ...base, hour: 11 }), 'sleep-soon');
  assert.equal(pickPhrase({ ...base, hour: 20 }), 'wake');
  assert.equal(pickPhrase({ ...base, rainPop: 80 }), 'rain');
  assert.equal(pickPhrase({ ...base, cardTotalYen: 26000 }), 'card-tight');
  const idle = pickPhrase({ ...base, random: () => 0 });
  assert.ok(FELIS_PHRASES.some((p) => p.id === idle));
});

test('context is read from the existing dashboard payload', () => {
  const context = contextFromPayload({
    environment: { history: [{ co2: 700 }, { co2: null }, { co2: 1100 }] },
    weather: { startHour: 22, hourly: { 22: { pop: 10 }, 23: { pop: 70 }, 0: { pop: 20 } } },
    card: { monthTotalYen: 21778 },
    stationhead: { playing: true },
  }, new Date(2026, 11, 21, 22, 30));
  assert.deepEqual(context, {
    hour: 22, minute: 30, co2: 1100, temperature: null, humidity: null,
    rainPop: 70, cardTotalYen: 21778, playing: true,
    trackName: null, trackArtist: null,
  });
  assert.deepEqual(contextFromPayload(null, new Date(2026, 11, 21, 3, 0)), {
    hour: 3, minute: 0, co2: null, temperature: null, humidity: null,
    rainPop: null, cardTotalYen: null, playing: false,
    trackName: null, trackArtist: null,
  });
  const rich = contextFromPayload({
    environment: { history: [{ co2: 700, temperature: 21.4, humidity: 44 }] },
    stationhead: { playing: true, item: { name: '曲', artist: '歌手' } },
  }, new Date(2026, 11, 21, 22, 30));
  assert.equal(rich.temperature, 21.4);
  assert.equal(rich.trackName, '曲');
});

test('felis stage is fixed at centre, she stays in it', () => {
  // Walking spots were removed 2026-12-22: no wander
  // scheduler, no setMoving drive from felis.js, and the
  // stage is pinned to the exact centre with no inner
  // offset. Pairing form stays bottom-left, clear of her.
  assert.doesNotMatch(felisJs, /function wander\(\)/);
  assert.doesNotMatch(felisJs, /figureApi\.setMoving\(/);
  assert.doesNotMatch(felisJs, /FELIS_SPOTS|nextSpot/);
  assert.match(felisJs, /\(innerWidth - width\) \/ 2/);
  assert.match(felisJs, /--inner-x', '0px'/);
  assert.match(css, /#pairing \{[\s\S]*?left: \.8rem;[\s\S]*?bottom: \.8rem;[\s\S]*?z-index: 40;/);
});

test('unprompted speech gap is irregular, not a metronome', () => {
  const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };
  const chatty = nextSpeakDelayMs(seq([0.05, 0.5]));
  const normal = nextSpeakDelayMs(seq([0.5, 0.5]));
  const quiet = nextSpeakDelayMs(seq([0.95, 0.5]));
  assert.ok(chatty >= 3 * 60_000 && chatty <= 8 * 60_000);
  assert.ok(normal >= 10 * 60_000 && normal <= 30 * 60_000);
  assert.ok(quiet >= 30 * 60_000 && quiet <= 55 * 60_000);
  // She does not repeat the previous idle line.
  const base = { hour: 22, co2: 600, rainPop: 30, cardTotalYen: 20000, playing: false };
  for (let i = 0; i < 30; i += 1) {
    assert.notEqual(pickPhrase({ ...base, lastId: 'idle-here' }), 'idle-here');
  }
});

test('dashboard changes prompt event lines', () => {
  const base = {
    hour: 22, minute: 0, co2: 700, temperature: 21, humidity: 44,
    rainPop: 10, cardTotalYen: 20000, playing: true,
    trackName: 'A', trackArtist: '歌手',
  };
  assert.equal(eventPhrase(null, base), null);
  assert.equal(eventPhrase(base, base), null);
  assert.equal(eventPhrase(base, { ...base, co2: 1200 }).id, 'co2-high');
  assert.equal(
    eventPhrase({ ...base, co2: 1200 }, { ...base, co2: 650 }).id, 'co2-clear');
  assert.equal(eventPhrase(base, { ...base, rainPop: 80 }).id, 'rain');
  const used = eventPhrase(base, { ...base, cardTotalYen: 21500 });
  assert.equal(used.id, 'card-used');
  assert.match(used.sub, /\+¥1,500/);
  assert.equal(eventPhrase(base, { ...base, trackName: 'B' }).id, 'music');
  // A card total going down (month rollover) is not a charge.
  assert.equal(eventPhrase(base, { ...base, cardTotalYen: 100 }), null);
});

test('voice replies answer from the dashboard context', () => {
  const ctx = {
    hour: 23, minute: 5, co2: 650, temperature: 21.4, humidity: 44,
    rainPop: 80, cardTotalYen: 21778, playing: true,
    trackName: '曲', trackArtist: '歌手',
  };
  assert.deepEqual(replyToUtterance('フェリス', ctx),
    { id: 'tap-called', sub: '', listenAgain: true, scene: 'listening' });
  assert.equal(replyToUtterance('今何時？', ctx).sub, '23:05');
  assert.match(replyToUtterance('CO2どう？', ctx).sub, /650 ppm/);
  assert.equal(replyToUtterance('CO2どう？', { ...ctx, co2: 1300 }).id, 'co2-high');
  assert.match(replyToUtterance('室温は？', ctx).sub, /21\.4℃/);
  assert.equal(replyToUtterance('雨降る？', ctx).id, 'rain');
  assert.match(replyToUtterance('クレカいくら使った？', ctx).sub, /¥21,778/);
  assert.match(replyToUtterance('今何の曲流れてる？', ctx).sub, /曲 \/ 歌手/);
  assert.equal(replyToUtterance('ただいま', ctx).id, 'reply-home');
  assert.equal(replyToUtterance('疲れた', ctx).id, 'reply-tired');
  assert.equal(replyToUtterance('疲れた', ctx).pose, 'stand');
  assert.equal(replyToUtterance('ありがとう', ctx).id, 'reply-thanks');
  assert.equal(replyToUtterance('ありがとう', ctx).gesture, 'wave');
  const unknown = replyToUtterance('今日さ、変な夢を見てね', ctx, () => 0);
  assert.equal(unknown.id, 'reply-unknown1');
  assert.equal(unknown.listenAgain, true);
  // Every reply id exists in the phrase bank (clip check above).
  for (const phrase of ['reply-time', 'reply-card', 'reply-co2', 'reply-temp',
    'reply-track', 'reply-hear-fail']) {
    assert.ok(FELIS_PHRASES.some((p) => p.id === phrase), phrase);
  }
});

test('wake word extracts the command after her name', () => {
  assert.equal(wakeCommand('ねえフェリス、今何時？'), '今何時？');
  assert.equal(wakeCommand('フェリス'), '');
  assert.equal(wakeCommand('今日はいい天気だね'), null);
});

test('turnaround views keep her coherent from every angle', async () => {
  assert.deepEqual(Object.keys(FELIS2D_VIEWS),
    ['front', 'side', 'back', 'top', 'bottom']);
  assert.equal(FELIS2D_VIEWS.front, FELIS2D_SPRITE);
  let total = 0;
  for (const path of Object.values(FELIS2D_VIEWS)) {
    const { size } = await stat(new URL(
      `../public${path}`, import.meta.url));
    assert.ok(size > 10_000 && size < 120_000, `${path} is ${size} bytes`);
    total += size;
  }
  assert.ok(total < 500_000, `turnaround sprites are ${total} bytes`);
  // Walking is profile, idle turns show her back, a strong
  // gaze shows her from above/below; swaps squeeze.
  assert.match(felis2dJs, /yawTarget = frontYaw \+ 90/);
  assert.match(felis2dJs, /nextTurnAt/);
  assert.match(felis2dJs, /pitchTarget/);
  assert.match(felis2dJs, /squeezeX/);
});

test('settings gear sits top-left and switches voice engine live', () => {
  assert.match(html, /id="panelSettingsButton"/);
  assert.match(html, /id="panelSettings"/);
  assert.match(html, /data-engine="chibi"/);
  assert.match(html, /data-engine="irodori"/);
  // No figure/outfit choices: she is always the BOOTH 3D
  // Felis base body, with no outfit loading.
  assert.doesNotMatch(html, /data-figure=/);
  assert.doesNotMatch(html, /data-outfit=/);
  assert.doesNotMatch(html, /outfitLoad|outfitFile|outfitStatus/);
  assert.doesNotMatch(felisJs, /indexedDB|loadOutfit|setOutfit/);
  // The stage stays hidden until the 3D figure is ready (or
  // has failed), so the old bust-up / 2D figure never
  // flashes while the model loads.
  assert.match(html, /id="felis" class="figure-loading"/);
  assert.match(html, /rel="modulepreload" href="\/felis3d\.js"/);
  assert.match(css, /#felis\.figure-loading \.felisStage \{ visibility: hidden; \}/);
  assert.match(felisJs, /classList\.remove\('figure-loading'\)/);
  // Gear is fixed to the top-left corner.
  assert.match(css, /#panelSettingsButton \{[^}]*position: fixed;[^}]*left: [^;]+;[^}]*top: /s);
  // Both engines are pre-generated clip banks; no model,
  // WASM or external host ever reaches the panel.
  assert.deepEqual(VOICE_ENGINES, ['chibi', 'irodori']);
  assert.equal(VOICE_CLIP_PATHS.chibi('greet'), '/felis/voice/greet.opus');
  assert.equal(VOICE_CLIP_PATHS.irodori('greet'),
    '/felis/voice-irodori/greet.opus');
  assert.match(felisJs, /hp-felis-voice-engine/);
  // A missing irodori clip falls back to the chibi line and
  // the settings panel reports the bank as not generated.
  assert.match(felisJs, /playClip\(id, text, 'chibi'\)/);
  assert.match(felisJs, /irodoriAvailable = false/);
  assert.doesNotMatch(felisJs, /fetch\(/);
  assert.doesNotMatch(felisJs, /https?:\/\//);
});

test('irodori clip bank, when generated, stays light', async () => {
  let total = 0;
  let present = 0;
  for (const phrase of FELIS_PHRASES) {
    try {
      const { size } = await stat(new URL(
        `../public/felis/voice-irodori/${phrase.id}.opus`, import.meta.url,
      ));
      assert.ok(size > 1000, `${phrase.id}.opus is ${size} bytes`);
      total += size;
      present += 1;
    } catch { /* bank not generated yet: fallback covers it */ }
  }
  // Either the whole bank is committed or none of it is.
  assert.ok(present === 0 || present === FELIS_PHRASES.length,
    `${present} irodori clips present`);
  assert.ok(total < 1_500_000, `irodori bank is ${total} bytes`);
});

test('voice input is push-to-talk plus an opt-in ear', () => {
  assert.match(html, /class="felisTalk"/);
  assert.match(html, /class="felisEar"/);
  assert.match(css, /#felis\.listening \.felisFigure/);
  // Web Speech API, Japanese, graceful when unavailable.
  assert.match(felisJs, /SpeechRecognition \|\| window\.webkitSpeechRecognition/);
  assert.match(felisJs, /rec\.lang = 'ja-JP'/);
  assert.match(felisJs, /recognitionBroken/);
  // Ear is opt-in (persisted), pauses in the sleep window,
  // and stops while she speaks so she cannot trigger herself.
  assert.match(felisJs, /hp-felis-ear/);
  assert.match(felisJs, /isQuietHour\(new Date\(\)\.getHours\(\)\)/);
  assert.match(felisJs, /function pauseEar\(\)/);
  // No extra polling or fetch for conversation: context is
  // the dashboard payload the panel already has.
  assert.doesNotMatch(felisJs, /fetch\(/);
});

test('full-body 2d felis is the illustration, light and wired', async () => {
  assert.match(html, /<canvas class="felisCanvas2d"/);
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{ display: block; \}/);
  // Bust-up WebP stays as the no-canvas fallback.
  assert.match(html, /<img src="\/felis\/felis\.webp"/);
  assert.match(css, /#felis\.mode2d \.felisStage img/);
  // The figure is the avatar illustration extended to a
  // full body: one light same-origin sprite, clipped into
  // parts per frame. No library, no external network; the
  // procedural figure covers load failure.
  assert.equal(FELIS2D_SPRITE, '/felis/felis-full.webp');
  const sprite = await stat(
    new URL('../public/felis/felis-full.webp', import.meta.url));
  assert.ok(sprite.size < 120_000, `felis-full.webp is ${sprite.size} bytes`);
  assert.match(felis2dJs, /drawIllustrated/);
  assert.match(felis2dJs, /drawProcedural/);
  const { size } = await stat(new URL('../public/felis2d.js', import.meta.url));
  // Turnaround facing logic included; gzip is ~13KB.
  assert.ok(size < 48_000, `felis2d.js is ${size} bytes`);
  assert.doesNotMatch(felis2dJs, /fetch\(|https?:\/\//);
  assert.match(felis2dJs, /getContext\('2d'\)/);
  // Full body, head to shoes, with the avatar's landmarks.
  for (const part of ['hairBack', 'bangs', 'lockL', 'lockR',
    'hairRibbon', 'eyeL', 'eyeR', 'mouth', 'collar', 'chestBow',
    'armL', 'armR', 'skirt', 'legL', 'legR', 'shoeL', 'shoeR']) {
    assert.ok(FELIS2D_PARTS.includes(part), `missing part ${part}`);
  }
  // Behaviour hooks wired from felis.js.
  for (const hook of ['setMouth', 'blink', 'gaze',
    'setTalking', 'setListening', 'tickle']) {
    assert.match(felisJs, new RegExp(`figureApi\\.${hook}\\(`), hook);
  }
  assert.match(felisJs, /createFelis2D/);
  assert.match(felisJs, /mode2d/);
});

test('2d felis changes pose freely, following context', () => {
  assert.deepEqual(FELIS2D_POSES, ['stand']);
  assert.deepEqual(FELIS2D_GESTURES, ['stretch', 'wave']);
  // Standing only (sitting/lying/sleeping removed
  // 2026-12-22); quiet hours never gesture.
  for (let i = 0; i < 60; i += 1) {
    const next = nextPose({ quiet: true, current: 'stand' });
    assert.equal(next.pose, 'stand', JSON.stringify(next));
    assert.equal(next.gesture, undefined);
  }
  // Awake: standing and gestures both occur, never sitting.
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const next = nextPose({ quiet: false, current: 'stand' });
    assert.ok(next.pose === undefined || next.pose === 'stand');
    seen.add(next.pose ?? `gesture:${next.gesture}`);
  }
  for (const name of ['stand', 'gesture:stretch', 'gesture:wave']) {
    assert.ok(seen.has(name), name);
  }
  // Lines move her body to match.
  assert.deepEqual(poseForPhrase('wake'), { pose: 'stand', gesture: 'stretch' });
  assert.deepEqual(poseForPhrase('sleep-soon'), { pose: 'stand' });
  assert.deepEqual(poseForPhrase('idle-stretch'), { gesture: 'stretch' });
  assert.equal(poseForPhrase('co2-high'), null);
  // Direct pose requests are obeyed through voice replies.
  const ctx = { hour: 23, minute: 0 };
  assert.equal(replyToUtterance('座って', ctx).pose, 'stand');
  assert.equal(replyToUtterance('寝転んで', ctx).pose, 'stand');
  assert.equal(replyToUtterance('立って', ctx).pose, 'stand');
  assert.equal(replyToUtterance('伸びして', ctx).gesture, 'stretch');
  assert.equal(replyToUtterance('手を振って', ctx).gesture, 'wave');
  assert.equal(replyToUtterance('おやすみ', ctx).pose, 'stand');
  // Scene pose libraries: lines and replies pick a scene,
  // direct emotion requests play that scene's saved poses.
  assert.equal(sceneForPhrase('greet'), 'greeting');
  assert.equal(sceneForPhrase('reply-cute'), 'shy');
  assert.equal(sceneForPhrase('co2-high'), 'worried');
  assert.equal(sceneForPhrase('music'), 'pleasure');
  assert.equal(sceneForPhrase('idle-think'), 'thinking');
  assert.equal(replyToUtterance('喜んで', ctx).scene, 'joy');
  assert.equal(replyToUtterance('怒ってみて', ctx).scene, 'anger');
  assert.equal(replyToUtterance('悲しい', ctx).scene, 'sorrow');
  assert.equal(replyToUtterance('楽しい', ctx).scene, 'pleasure');
  assert.equal(replyToUtterance('びっくりした', ctx).scene, 'surprised');
  assert.equal(replyToUtterance('ありがとう', ctx).scene, 'joy');
  assert.match(felisJs, /setScene/);
  // Wiring: scheduler, hold. Sit/lie/sleep requests
  // land on standing in both figures.
  assert.match(felisJs, /function poseTick\(\)/);
  assert.match(felisJs, /poseHoldUntil/);
  assert.match(felis2dJs, /setPose\(pose\)/);
  assert.match(felis2dJs, /gesture\(name\)/);
  assert.match(felis2dJs, /pose = 'stand'/);
  assert.match(css, /#felis\.pose-sit \.felisBubble/);
  assert.doesNotMatch(felis2dJs, /fetch\(/);
});

test('3d renderer is lazy-imported and jointed', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS3D_POSES, FELIS3D_GESTURES, FELIS_STAND_STYLES,
    FELIS_SIT_STYLES, FELIS_LIE_STYLES, FELIS_SLEEP_STYLES,
    FELIS_TAIL_STYLES, FELIS_PALM_STYLES,
    FELIS_SCENES, FELIS_SCENE_POSE_NAMES,
    FELIS_CAMERA, FELIS_OUTLINE, FELIS_SMILE_BASE } =
    await import('../public/felis3d.js');
  assert.deepEqual(FELIS3D_POSES, ['stand']);
  assert.deepEqual(FELIS3D_GESTURES, ['stretch', 'wave']);
  // Every pose has ten cute, feminine patterns, not one
  // stiff pose each (2026-12-22 request). The tail and
  // each palm have ten patterns of their own too, rolled
  // independently of pose (2026-12-22 request).
  for (const styles of [FELIS_STAND_STYLES, FELIS_SIT_STYLES,
    FELIS_LIE_STYLES, FELIS_SLEEP_STYLES,
    FELIS_TAIL_STYLES, FELIS_PALM_STYLES]) {
    assert.equal(styles.length, 10);
    assert.equal(new Set(styles).size, 10);
  }
  assert.ok(FELIS_SLEEP_STYLES.includes('cat-curl'));
  assert.ok(FELIS_TAIL_STYLES.includes('tight-curl'));
  assert.ok(FELIS_TAIL_STYLES.includes('stretched-out'));
  assert.ok(FELIS_PALM_STYLES.includes('open-spread'));
  assert.ok(FELIS_PALM_STYLES.includes('soft-fist'));
  // Scene libraries (2026-12-22 request): ten pre-made
  // poses saved per scene, 喜怒哀楽 plus greeting,
  // listening, explaining, surprise, shyness, thinking,
  // sleepiness and worry.
  assert.deepEqual(FELIS_SCENES, ['joy', 'anger', 'sorrow',
    'pleasure', 'greeting', 'listening', 'explaining',
    'surprised', 'shy', 'thinking', 'sleepy', 'worried']);
  for (const scene of FELIS_SCENES) {
    const names = FELIS_SCENE_POSE_NAMES[scene];
    assert.equal(names.length, 10, scene);
    assert.equal(new Set(names).size, 10, scene);
  }
  assert.match(felis3dJs, /SCENE_POSE_TABLES/);
  assert.match(felis3dJs, /setScene\(name/);
  for (const marker of [/TAIL_STYLE_POSES/, /PALM_STYLE_POSES/,
    /nextTailShiftAt/, /nextPalmLShiftAt/, /nextPalmRShiftAt/,
    /pickStyle\('tail'/, /pickStyle\(`palm\$\{side\}`/]) {
    assert.match(felis3dJs, marker);
  }
  assert.match(html, /<canvas class="felisCanvas3d"/);
  assert.match(css, /#felis\.mode3d \.felisCanvas3d \{ display: block;/);
  assert.match(felisJs, /import\('\..felis3d\.js'\)/);
  assert.doesNotMatch(felis3dJs, /https?:\/\//);
  assert.match(felis3dJs, /getContext\('webgl'/);
  // Drag orbits her so front/side/back/above/below can be
  // checked (yaw free for the back view, pitch keeps its
  // existing +-0.9 clamp); a plain tap still talks
  // (consumeDrag gate).
  assert.match(felis3dJs, /orbitYaw/);
  assert.match(felis3dJs, /orbitPitchTarget = clamp\([\s\S]*?-0\.9, 0\.9\)/);
  assert.match(felisJs, /consumeDrag/);
  // Knees-up framing (2026-12-22): standing, the visible
  // span at the subject plane runs from just above the
  // knees (y~0.50) to above the head top (1.64), so the
  // shins fall below the frame and she reads large.
  const halfSpan = FELIS_CAMERA.standDist * Math.tan(0.26);
  const frameBottom = FELIS_CAMERA.standCenterY - halfSpan;
  const frameTop = FELIS_CAMERA.standCenterY + halfSpan;
  assert.ok(frameBottom > 0.42 && frameBottom < 0.54,
    `frameBottom ${frameBottom}`);
  assert.ok(frameTop > 1.68 && frameTop < 1.80,
    `frameTop ${frameTop}`);
  assert.ok(FELIS_CAMERA.sitCenterY < FELIS_CAMERA.standCenterY);
  // Thin, pale outline instead of the near-black line.
  assert.ok(FELIS_OUTLINE.width <= 0.001);
  assert.ok(FELIS_OUTLINE.color[3] < 0.7);
  assert.match(felis3dJs, /vec4\(0\.45, 0\.34, 0\.28, 0\.55\)/);
  // Resting smile raised from 0.55 (not smiling enough).
  assert.ok(FELIS_SMILE_BASE >= 0.8);
  // Tap tickle replaced the hop (2026-12-22): no hop state
  // or vertical bounce anywhere, zones wriggle in place,
  // and walking / lying / sleeping stay disabled.
  assert.doesNotMatch(felis3dJs, /hopT|hopCrouch|hopAir|hopLand/);
  assert.doesNotMatch(felisJs, /figureApi\.hop/);
  assert.match(felis3dJs, /FELIS_TICKLE_ZONES/);
  assert.match(felisJs, /tickleZone\(/);
  // Hair strands ride their own spring joints now.
  assert.match(felis3dJs, /FELIS_HAIR_JOINTS/);
  assert.match(felis3dJs, /hairSpring/);
  assert.match(felis3dJs, /FrontHair_001/);
  assert.match(felis3dJs, /setMoving\(\) \{ s\.moving = 0; \}/);
  assert.match(felis3dJs, /name = 'stand'/);
  // Warm pink shadow tint stands in for lilToon skin
  // shading, weakened 2026-12-22 (real-shadow feel too
  // strong): steps 0.93/0.85, floor 0.80, contact shadow
  // alpha 0.22.
  assert.match(felis3dJs, /vec3\(1\.01, 0\.92, 0\.95\)/);
  assert.match(felis3dJs, /diff > 0\.42 \? 0\.93 : 0\.85/);
  assert.match(felis3dJs, /\(0\.80 \+ 0\.22 \* diff\)/);
  assert.match(felis3dJs, /0\.22 \* \(1 - hopLift \* 0\.7\)/);
});

test('booth felis base is bundled, no outfit layer', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS_BASE_MODEL,
    FELIS_GOLD_TINT, FELIS_BOOTH_JOINTS, FELIS_CORE_JOINTS,
    FELIS_FINGER_JOINTS,
    isHairOrEarMaterial } = await import('../public/felis3d.js');
  assert.equal(FELIS_BASE_MODEL, '/felis/felis-base.glb');
  assert.deepEqual(FELIS_GOLD_TINT, [1.0, 0.76, 0.32, 1]);
  for (const name of ['Hair', 'hair_front', 'Ear_L', 'cat ears',
    'Kami', 'Mimi', 'nekomimi']) {
    assert.ok(isHairOrEarMaterial(name), name);
  }
  for (const name of ['Face', 'Dress', 'heart', 'Skin', '']) {
    assert.ok(!isHairOrEarMaterial(name), name);
  }
  // VN3 licence (Felis head) and the RINNE terms (body below
  // the neck) permit modification/redistribution, so the base
  // body is bundled same-origin. She wears the base
  // base body only: no outfit GLB, loader or device storage.
  assert.doesNotMatch(felis3dJs, /outfit/i);
  assert.doesNotMatch(felisJs, /outfitBuffer|setOutfit/);
  assert.doesNotMatch(felis3dJs, /booth\.pm|https?:\/\//);
  // Normalised bounds, GPU skinning on the real bones with
  // blink/mouth morphs, NPOT-safe textures, and a toon
  // outline pass standing in for lilToon.
  assert.match(felis3dJs, /normalizeMat/);
  assert.match(felis3dJs, /CLAMP_TO_EDGE/);
  // Joint uniform array is sized to the GPU: core bones
  // (every tail segment) always fit the WebGL1 minimum,
  // finger bones join when uniform room allows, so palms
  // curl on real finger joints where hardware permits.
  assert.match(felis3dJs, /uJoints\[\$\{jointCount\}\]/);
  assert.match(felis3dJs, /MAX_VERTEX_UNIFORM_VECTORS/);
  assert.match(felis3dJs, /aBlink/);
  assert.match(felis3dJs, /outline: imported/);
  for (const joint of ['Hips', 'Head', 'UpperArm.L', 'LowerArm.R',
    'UpperLeg.L', 'Tail_001', 'Tail_005',
    'IndexProximal.L', 'ThumbDistal.R']) {
    assert.ok(FELIS_BOOTH_JOINTS.includes(joint), joint);
  }
  assert.equal(FELIS_CORE_JOINTS.length, 26);
  assert.equal(FELIS_FINGER_JOINTS.length, 30);
  assert.equal(FELIS_BOOTH_JOINTS.length, 56);
  const readGlb = async (name) => {
    const buf = await readFile(
      new URL(`../public/felis/${name}`, import.meta.url));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, name); // 'glTF'
    const len = buf.readUInt32LE(12);
    return { buf, jsonLen: len,
      gltf: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) };
  };
  const base = await readGlb('felis-base.glb');
  // HQ head/hair/ears/tail (2026-12-22, Felis.fbx instead
  // of the Android-light variant) grew the lazy-loaded
  // base from ~1.06MB to ~1.30MB; budget keeps headroom
  // without letting it balloon.
  assert.ok(base.buf.length < 1_400_000,
    `base is ${base.buf.length} bytes`);
  assert.equal(base.gltf.extras?.hqHead, true);
  assert.equal(base.gltf.extras?.smileMorph, true);
  // Painted mouth (2026-12-22, scripts/paint-felis-mouth.py):
  // lip smile arc on the face sheet plus teeth/tongue bands
  // the interior verts sample via their remapped v, so the
  // smile reads closed and teeth show open.
  assert.equal(base.gltf.extras?.mouthPainted, true);
  const meshNames = (g) => g.nodes.filter((n) => n.mesh !== undefined)
    .map((n) => n.name);
  for (const node of ['Body', 'Skin', 'Hair', 'Ear', 'Tail']) {
    assert.ok(meshNames(base.gltf).includes(node), `base ${node}`);
  }
  for (const node of ['UnderCloth', 'maidWhite', 'UnderWear']) {
    assert.ok(!meshNames(base.gltf).includes(node), `base lacks ${node}`);
  }
  const gltf = base.gltf;
  assert.ok(gltf.images.length >= 2);
  const hair = gltf.materials.find((m) => m.name === 'Hair');
  assert.deepEqual(
    hair.pbrMetallicRoughness.baseColorFactor, [1.0, 0.88, 0.62, 1]);
  // Real armature, skin weights and blink/mouth morphs ride
  // in the GLB so she moves freely on the panel.
  assert.equal(gltf.skins.length, 1);
  assert.ok(gltf.skins[0].joints.length > 50);
  const jointNames = gltf.skins[0].joints
    .map((j) => gltf.nodes[j].name);
  for (const joint of FELIS_BOOTH_JOINTS) {
    assert.ok(jointNames.includes(joint), `missing joint ${joint}`);
  }
  const body = gltf.meshes.find((m) => m.extras?.targetNames);
  assert.ok(body, 'morph targets');
  assert.ok(body.extras.targetNames.some((n) => /blink/i.test(n)));
  assert.ok(body.extras.targetNames.some((n) => /v_aa/i.test(n)));
  // Smile morph (2026-12-22): analytic delta field added
  // by scripts/add-felis-smile.py; the renderer drives it
  // per scene (joy 1.0 .. anger -0.5 pout, resting 0.82
  // after the not-smiling-enough raise).
  assert.ok(body.extras.targetNames.includes('smile'));
  for (const marker of [/aSmile/, /uSmile/, /setSmile\(value\)/,
    /smile: 1\.0/, /smile: -0\.5/, /smile: -0\.35/,
    /FELIS_SMILE_BASE = 0\.82/,
    /lerp\(smileTarget, 0\.35, s\.sleepy\)/,
    /0\.10 \* s\.talkEnergy/]) {
    assert.match(felis3dJs, marker);
  }
  // Pose naturalness: most tail patterns keep a sideways
  // curl bias under the sway (not dead-straight between her
  // legs from the front), lying rolls sideways like the 2D
  // figure instead of tipping below the frame.
  assert.match(felis3dJs,
    /\(tailStyle\.curl \+ floorSit \* 1\.30\) \* 0\.42 \* curlK/);
  // Contact shadow grounds her (chair-sit floating fix),
  // supine styles pitch back instead of side-lying, and
  // the floor-sit tail curls along the floor.
  assert.match(felis3dJs, /shadowGeo/);
  assert.match(felis3dJs, /s\.liePitch/);
  assert.match(felis3dJs, /pitch: -1\.25/);
  assert.match(felis3dJs, /floorSit/);
  assert.match(felis3dJs, /tailWrap \* curlK/);
  assert.match(felis3dJs, /s\.lieRoll \* s\.lie/);
  // Sleep styles blend and reposition while asleep, and an
  // idle back-turn never carries into sit/lie/sleep/gesture.
  for (const marker of [/SLEEP_STYLE_POSES/, /STAND_STYLE_POSES/,
    /SIT_STYLE_POSES/, /LIE_STYLE_POSES/, /pickStyle/,
    /nextSleepShiftAt/, /sleepStirT/, /facingFront/]) {
    assert.match(felis3dJs, marker);
  }
  // Baked AO/cloth shading rides COLOR_0 into the shader,
  // and the gait uses the measured mirrored leg axes
  // (thigh forward z+ left / z- right, knee flexion
  // opposite) with a blended stride and centre-of-mass
  // bob -- single-joint renders caught both legs swinging
  // together and the sit splitting front/back before.
  assert.match(felis3dJs, /aColor/);
  assert.match(felis3dJs, /COLOR_0/);
  assert.match(felis3dJs, /moveBlend/);
  assert.match(felis3dJs, /thighLZ = swing \* 0\.42 \+ 1\.32/);
  assert.match(felis3dJs, /kneeLZ = -kneeL - 1\.30/);
  // Animation follow-through: transition velocity lean,
  // speech-energy gestures, listening nod pulses, idle
  // micro-actions, spring head lag and double blink.
  for (const marker of [/sitVel/, /lieVel/, /talkEnergy/,
    /nodPulse/, /idleAct/, /headLagVX/, /doubleBlink/,
    /swingLag/, /footTap/, /actShrug/]) {
    assert.match(felis3dJs, marker);
  }
  // Loose micro-motion: hands/feet/tail drift on layered
  // noise (never fixed or mirrored), forearms and hands
  // trail on underdamped springs, listening clasp eases in
  // and re-grips, and idle fidgets fold/shake an arm,
  // shuffle a foot or sway sitting knees.
  for (const marker of [/const wob =/, /foreLagL/, /handLagL/,
    /listenK/, /armFold/, /armShake/, /footShuffle/,
    /legSway/, /kneeSoftL/, /toeTap/, /flick/]) {
    assert.match(felis3dJs, marker);
  }
  // Arms basically never stretch straight (2026-12-22
  // request): a soft-elbow guard applied after every
  // animation layer keeps a loose bend in every pose,
  // gesture and transition, caps deep folds so hands do
  // not sink into chest/face, and transition flare keeps
  // hands travelling around the torso, not through it.
  for (const marker of [/softElbow/, /armX > 0\.15 \? 0\.05/, /armStyleOff/,
    /transitFlare/]) {
    assert.match(felis3dJs, marker);
  }
  // Arms must not interpenetrate each other either
  // (2026-12-22 request): an arm-separation guard applied
  // after every layer staggers the pair in depth/height
  // and counter-rotates the forearms whenever both fold
  // across her front, with a matching stagger lying down.
  for (const marker of [/bothCross/, /armsLow/, /frontK/, /const sep =/,
    /lieK > 0\.001/]) {
    assert.match(felis3dJs, marker);
  }
  // The bust grows only along the author's own BreastSlim
  // vector field in reverse (front only, back untouched);
  // the earlier ad-hoc displacement read unnatural, so no
  // bustEnlarged flag may come back.
  assert.equal(gltf.extras?.bustEnlarged, undefined);
  assert.equal(gltf.extras?.naturalBustFactor, -1.8);
  // Bust refinement (2026-12-22 Blender multi-angle
  // check): lobes settled and the lobe-to-chest crease
  // ring smoothed, back untouched by construction.
  assert.equal(gltf.extras?.bustRefined, true);
  // Merihari bust (2026-12-22 user feedback: too round;
  // gentle upper slope, round lower lobe, slightly
  // larger). Back untouched, seam weld keeps the
  // armpit closed; side close-up checked in Blender.
  assert.equal(gltf.extras?.bustMerihari, true);
  // Texture gloss (eye catchlights, hair strand contrast)
  // and the armpit opening fill (2026-12-22 side close-up
  // check; earlier front/diag-only checks missed the hole
  // because the arm and hair hide the armpit from the
  // front -- side close-up, wireframe and boundary-loop
  // measurement are now part of the model check).
  assert.equal(gltf.extras?.textureGloss, true);
  assert.equal(gltf.extras?.armpitFilled, true);
  // Shoulder repair + pink flush (2026-12-22 user
  // feedback: arm root looked broken). The fan fill tore
  // into a star flap when the arm moved and the shoulder
  // shell itself was open; repair-felis-armpit.py rebuilds
  // the armpit as a weight-blended membrane, adds a
  // deltoid cap and diffuses shoulder weights. Checked in
  // Blender T-pose/half/down/up -- arm-moving poses are
  // now part of the model check, not bind pose only.
  assert.equal(gltf.extras?.armpitRepaired, true);
  assert.equal(gltf.extras?.texturePink, true);
  // Shoulder refine (2026-12-22 user feedback: arm area
  // still wrong, maybe arms should sit further out).
  // The deltoid cap was a ball forward/low of the arm
  // axis; refine-felis-shoulder.py remaps it to an
  // arm-aligned teardrop, pulls the armpit membrane
  // into the hollow, and shifts the arm chain out
  // 0.010. The RINNE original was measured/photographed
  // for this: transplant joints and shoulder slices
  // match the scaled original exactly (nothing shifted
  // inward in the merge), but the original UpperArm
  // joint |x| 0.064 sits inside the torso half-width
  // 0.075, so hanging arms read as embedded either way.
  // Checked in gaming-PC Blender close-ups down/half/T/
  // up/front/back, flat and textured.
  assert.equal(gltf.extras?.shoulderRefined, true);
  // Shoulder rebuild + smile (2026-12-22 close-up audit:
  // grey petals on the shoulder front were the armpit
  // membrane, the cap left a grey ellipse on the upper
  // arm). rebuild-felis-shoulder.py deletes membrane +
  // cap for one skin-coloured deltoid shell per side,
  // caps front UpperArm weights, drops the shoulder-top
  // shelf, tapers the arm and shifts the chain out a
  // further 0.006 (cumulative 0.016).
  assert.equal(gltf.extras?.shoulderRebuilt, true);
  // Shoulder polish (2026-12-22 "exceed the limit"): the
  // pink petal was the shell's nearest-vertex UVs
  // scattered across the skin sheet sampling blush
  // texels. polish-felis-shoulder.py remaps shell UVs
  // to a plain-skin patch, flattens shell front/bottom
  // to meet chest/armpit tangentially, and staged-Taubin
  // fairs the original shoulder region (21 variants in
  // Blender close-ups; weights/topology untouched).
  assert.equal(gltf.extras?.shoulderPolished, true);
  // Armpit soften (2026-12-22 "erase the unnaturalness
  // further"): the side-view grey crescent was the front
  // armpit fold gap between chest slope and shell, and
  // the T/up under-arm line the shell crossing the
  // armpit bottom. soften-felis-armpit.py scales the
  // shell y x1.18 / z x1.30 about its centre to fill the
  // fold and blends fold normals outward/up (26 variants
  // in Blender close-ups; hollow raise, torso bulge, arm
  // inward, weight diffusion, shell front extension and
  // an armpit patch primitive all rejected). Weights and
  // topology untouched.
  assert.equal(gltf.extras?.shoulderArmpitSoftened, true);
  assert.equal(gltf.extras?.smileMorph, true);
  assert.equal(gltf.extras?.armOutward, 0.016);
  for (const marker of [/glossOfMaterial/, /uGloss/, /uHairBand/]) {
    assert.match(felis3dJs, marker);
  }
  const skin = gltf.nodes.find((n) => n.name === 'Skin');
  const skinPrim = gltf.meshes[skin.mesh].primitives[0];
  assert.ok(skinPrim.attributes.COLOR_0 !== undefined,
    'skin carries baked AO');
  assert.equal(gltf.extras?.rinneBody, true);
});

test('tickle zones follow the tapped body part', () => {
  assert.deepEqual(tickleZone(0.5, 0.08), { zone: 'head', side: 1 });
  assert.deepEqual(tickleZone(0.44, 0.24), { zone: 'cheek', side: -1 });
  assert.deepEqual(tickleZone(0.72, 0.36), { zone: 'armpit', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.55), { zone: 'belly', side: 1 });
  assert.deepEqual(tickleZone(0.2, 0.8), { zone: 'side', side: -1 });
});

test('hit area is her body, not the stage rectangle', async () => {
  const { felisBodyHit } = await import('../public/felis3d.js');
  for (const hit of [onFelisBody, felisBodyHit]) {
    assert.ok(hit(0.5, 0.1)); // head
    assert.ok(hit(0.28, 0.3)); // hair edge
    assert.ok(hit(0.5, 0.55)); // belly
    assert.ok(hit(0.36, 0.9)); // thigh
    assert.ok(!hit(0.05, 0.3)); // empty space beside hair
    assert.ok(!hit(0.95, 0.55)); // empty space beside torso
    assert.ok(!hit(0.5, 0.0)); // above her ears
    assert.ok(!hit(0.15, 0.9)); // beside her legs
  }
});

test('touch pets her; only a long swipe rotates, heavily', async () => {
  const { FELIS_DRAG, felisTickleZone } =
    await import('../public/felis3d.js');
  // Long-swipe threshold well past a petting stroke, and
  // rotation gain far below the old 0.012 rad/px spin.
  assert.ok(FELIS_DRAG.rotateMinPx >= 100);
  assert.ok(FELIS_DRAG.rotateThresholdRatio >= 0.2);
  assert.ok(FELIS_DRAG.yawPerPx <= 0.005);
  assert.ok(FELIS_DRAG.petTravelPx < FELIS_DRAG.rotateMinPx);
  assert.deepEqual(felisTickleZone(0.5, 0.08),
    { zone: 'head', side: 1 });
  assert.deepEqual(felisTickleZone(0.72, 0.36),
    { zone: 'armpit', side: 1 });
  const src = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  assert.match(src, /drag\.petted/);
  assert.match(src, /orbitYawTarget/);
});
