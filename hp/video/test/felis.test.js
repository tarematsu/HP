import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import {
  FELIS_PHRASES,
  FELIS_SPOTS,
  VOICE_CLIP_PATHS,
  VOICE_ENGINES,
  contextFromPayload,
  eventPhrase,
  isQuietHour,
  nextPose,
  nextSpeakDelayMs,
  nextSpot,
  poseForPhrase,
  pickPhrase,
  replyToUtterance,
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

test('felis wanders between spots instead of staying fixed', () => {
  assert.ok(FELIS_SPOTS.length >= 5);
  const ids = new Set(FELIS_SPOTS.map((s) => s.id));
  assert.equal(ids.size, FELIS_SPOTS.length);
  for (const spot of FELIS_SPOTS) {
    assert.ok(spot.ax >= 0 && spot.ax <= 1);
    // Never the top strip: the clock stays uncovered.
    assert.ok(spot.ay >= 0.35 && spot.ay <= 1);
  }
  // She always moves somewhere new, on both sides.
  for (let i = 0; i < 50; i += 1) {
    assert.notEqual(nextSpot('home').id, 'home');
  }
  assert.ok(FELIS_SPOTS.some((s) => s.ax < 0.4));
  assert.ok(FELIS_SPOTS.some((s) => s.ax > 0.6));
  // Glide + facing flip + bubble side are wired in CSS/JS.
  assert.match(css, /#felis\.flip \.felisFlip/);
  assert.match(css, /#felis\.side-left \.felisBubble/);
  assert.match(felisJs, /function wander\(\)/);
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
    { id: 'tap-called', sub: '', listenAgain: true });
  assert.equal(replyToUtterance('今何時？', ctx).sub, '23:05');
  assert.match(replyToUtterance('CO2どう？', ctx).sub, /650 ppm/);
  assert.equal(replyToUtterance('CO2どう？', { ...ctx, co2: 1300 }).id, 'co2-high');
  assert.match(replyToUtterance('室温は？', ctx).sub, /21\.4℃/);
  assert.equal(replyToUtterance('雨降る？', ctx).id, 'rain');
  assert.match(replyToUtterance('クレカいくら使った？', ctx).sub, /¥21,778/);
  assert.match(replyToUtterance('今何の曲流れてる？', ctx).sub, /曲 \/ 歌手/);
  assert.equal(replyToUtterance('ただいま', ctx).id, 'reply-home');
  assert.equal(replyToUtterance('疲れた', ctx).id, 'reply-tired');
  assert.equal(replyToUtterance('疲れた', ctx).pose, 'sit');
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
  // The figure switch offers the 2D illustration (default)
  // and the illustration-based 3D model.
  assert.match(html, /data-figure="2d"/);
  assert.match(html, /data-figure="3d"/);
  assert.match(html, /data-figure="booth"/);
  assert.match(felisJs, /hp-felis-figure/);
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
  for (const hook of ['setMouth', 'blink', 'gaze', 'setMoving',
    'setTalking', 'setListening', 'hop']) {
    assert.match(felisJs, new RegExp(`figureApi\\.${hook}\\(`), hook);
  }
  assert.match(felisJs, /createFelis2D/);
  assert.match(felisJs, /mode2d/);
});

test('2d felis changes pose freely, following context', () => {
  assert.deepEqual(FELIS2D_POSES, ['stand', 'sit', 'lie', 'sleep']);
  assert.deepEqual(FELIS2D_GESTURES, ['stretch', 'wave']);
  // Quiet hours: she only rests, never stands or gestures.
  for (let i = 0; i < 60; i += 1) {
    const next = nextPose({ quiet: true, current: 'stand' });
    assert.ok(['sleep', 'lie', 'sit'].includes(next.pose), JSON.stringify(next));
  }
  assert.deepEqual(nextPose({ quiet: true, current: 'sit', random: () => 0 }),
    { pose: 'sleep' });
  // Awake: poses and gestures both occur, current excluded.
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const next = nextPose({ quiet: false, current: 'stand' });
    assert.notEqual(next.pose, 'stand');
    seen.add(next.pose ?? `gesture:${next.gesture}`);
  }
  for (const name of ['sit', 'lie', 'gesture:stretch', 'gesture:wave']) {
    assert.ok(seen.has(name), name);
  }
  // Lines move her body to match.
  assert.deepEqual(poseForPhrase('wake'), { pose: 'stand', gesture: 'stretch' });
  assert.deepEqual(poseForPhrase('sleep-soon'), { pose: 'sit' });
  assert.deepEqual(poseForPhrase('idle-stretch'), { gesture: 'stretch' });
  assert.equal(poseForPhrase('co2-high'), null);
  // Direct pose requests are obeyed through voice replies.
  const ctx = { hour: 23, minute: 0 };
  assert.equal(replyToUtterance('座って', ctx).pose, 'sit');
  assert.equal(replyToUtterance('寝転んで', ctx).pose, 'lie');
  assert.equal(replyToUtterance('立って', ctx).pose, 'stand');
  assert.equal(replyToUtterance('伸びして', ctx).gesture, 'stretch');
  assert.equal(replyToUtterance('手を振って', ctx).gesture, 'wave');
  assert.equal(replyToUtterance('おやすみ', ctx).pose, 'sleep');
  // Wiring: scheduler, hold, get-up-before-walk, bubble drop.
  assert.match(felisJs, /function poseTick\(\)/);
  assert.match(felisJs, /poseHoldUntil/);
  assert.match(felis2dJs, /setPose\(pose\)/);
  assert.match(felis2dJs, /gesture\(name\)/);
  assert.match(css, /#felis\.pose-lie \.felisBubble/);
  assert.doesNotMatch(felis2dJs, /fetch\(/);
});

test('illustration-based 3d felis is lazy, light and jointed', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS3D_MODEL, FELIS3D_POSES, FELIS3D_GESTURES } =
    await import('../public/felis3d.js');
  assert.equal(FELIS3D_MODEL, '/felis/felis3d.glb');
  assert.deepEqual(FELIS3D_POSES, ['stand', 'sit', 'lie', 'sleep']);
  assert.deepEqual(FELIS3D_GESTURES, ['stretch', 'wave']);
  assert.match(html, /<canvas class="felisCanvas3d"/);
  assert.match(css, /#felis\.mode3d \.felisCanvas3d \{ display: block;/);
  // Lazy: felis.js dynamic-imports the renderer only when the
  // 3D figure is picked; the GLB is same-origin, no library.
  assert.match(felisJs, /import\('\..felis3d\.js'\)/);
  assert.doesNotMatch(felis3dJs, /https?:\/\//);
  assert.match(felis3dJs, /getContext\('webgl'/);
  // Drag orbits her so front/side/back/above/below can be
  // checked; a plain tap still talks (consumeDrag gate).
  assert.match(felis3dJs, /orbitYaw/);
  assert.match(felisJs, /consumeDrag/);
  const glb = await readFile(
    new URL('../public/felis/felis3d.glb', import.meta.url));
  assert.ok(glb.length < 600_000, `felis3d.glb is ${glb.length} bytes`);
  assert.equal(glb.readUInt32LE(0), 0x46546c67); // 'glTF'
  const jsonLen = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const names = gltf.nodes.map((n) => n.name);
  for (const joint of ['root', 'hips', 'torso', 'head', 'armL', 'foreL',
    'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR',
    'faceShell', 'hairCap', 'backHair', 'skirt', 'bodice']) {
    assert.ok(names.includes(joint), `missing node ${joint}`);
  }
  // Illustration textures ride inside the GLB.
  assert.ok(gltf.images.length >= 3);
});

test('booth felis base and outfits are separate GLBs', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS_BASE_MODEL, FELIS_OUTFIT_MODELS, FELIS_OUTFITS,
    FELIS_GOLD_TINT, FELIS_BOOTH_JOINTS,
    isHairOrEarMaterial } = await import('../public/felis3d.js');
  assert.equal(FELIS_BASE_MODEL, '/felis/felis-base.glb');
  assert.deepEqual(FELIS_OUTFIT_MODELS,
    { maid: '/felis/felis-outfit-maid.glb' });
  assert.deepEqual(FELIS_OUTFITS, ['maid', 'dirndl']);
  assert.deepEqual(FELIS_GOLD_TINT, [1.0, 0.76, 0.32, 1]);
  for (const name of ['Hair', 'hair_front', 'Ear_L', 'cat ears',
    'Kami', 'Mimi', 'nekomimi']) {
    assert.ok(isHairOrEarMaterial(name), name);
  }
  for (const name of ['Face', 'Dress', 'heart', 'Skin', '']) {
    assert.ok(!isHairOrEarMaterial(name), name);
  }
  // VN3 licence permits modification/redistribution/embedding,
  // so the base body and maid outfit are bundled and
  // lazy-loaded same-origin, as separate GLBs on one skeleton
  // so outfits swap without touching the body. The dirndl
  // pack forbids redistribution, so that outfit is never
  // bundled: it loads from a user-picked file into this
  // device's IndexedDB only.
  assert.match(html, /data-outfit="maid"/);
  assert.match(html, /data-outfit="dirndl"/);
  assert.match(html, /id="outfitFile"/);
  assert.match(felisJs, /hp-felis-outfit/);
  assert.match(felisJs, /indexedDB\.open\('hp-felis-outfits'/);
  assert.doesNotMatch(felis3dJs, /felis-outfit-dirndl/);
  assert.match(felis3dJs, /async setOutfit\(buffer\)/);
  // Outfits may hide base meshes they replace (hideBase:).
  assert.match(felis3dJs, /hideBase:/);
  assert.match(felis3dJs, /applyOutfitVisibility/);
  assert.match(felisJs, /mode === 'booth' \? 'booth' : 'illustration'/);
  assert.doesNotMatch(felis3dJs, /booth\.pm|https?:\/\//);
  // Normalised bounds, GPU skinning on the real bones with
  // blink/mouth morphs, NPOT-safe textures, and a toon
  // outline pass standing in for lilToon.
  assert.match(felis3dJs, /normalizeMat/);
  assert.match(felis3dJs, /CLAMP_TO_EDGE/);
  assert.match(felis3dJs, /uJoints\[24\]/);
  assert.match(felis3dJs, /aBlink/);
  assert.match(felis3dJs, /outline: imported/);
  for (const joint of ['Hips', 'Head', 'UpperArm.L', 'LowerArm.R',
    'UpperLeg.L', 'Tail_001']) {
    assert.ok(FELIS_BOOTH_JOINTS.includes(joint), joint);
  }
  assert.equal(FELIS_BOOTH_JOINTS.length, 24);
  const readGlb = async (name) => {
    const buf = await readFile(
      new URL(`../public/felis/${name}`, import.meta.url));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, name); // 'glTF'
    const len = buf.readUInt32LE(12);
    return { buf, jsonLen: len,
      gltf: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) };
  };
  const base = await readGlb('felis-base.glb');
  const maid = await readGlb('felis-outfit-maid.glb');
  assert.ok(base.buf.length + maid.buf.length < 1_300_000,
    `base+maid is ${base.buf.length + maid.buf.length} bytes`);
  const meshNames = (g) => g.nodes.filter((n) => n.mesh !== undefined)
    .map((n) => n.name);
  // Separation: no cloth on the base, no body in the outfit.
  for (const node of ['Body', 'Skin', 'Hair', 'Ear', 'Tail',
    'UnderWear']) {
    assert.ok(meshNames(base.gltf).includes(node), `base ${node}`);
  }
  for (const node of ['UnderCloth', 'maidWhite']) {
    assert.ok(!meshNames(base.gltf).includes(node), `base lacks ${node}`);
  }
  for (const node of ['UnderCloth', 'Shoes', 'maidWhite',
    'maidRed', 'maidPink']) {
    assert.ok(meshNames(maid.gltf).includes(node), `maid ${node}`);
  }
  for (const node of ['Skin', 'Hair', 'Ear', 'Tail']) {
    assert.ok(!meshNames(maid.gltf).includes(node), `maid lacks ${node}`);
  }
  // Both files carry the same skeleton for joint-by-name skinning.
  const skinJoints = (g) => g.skins[0].joints.map((j) => g.nodes[j].name);
  assert.deepEqual(skinJoints(maid.gltf), skinJoints(base.gltf));
  const glb = maid.buf;
  const jsonLen = maid.jsonLen;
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
  // Pose naturalness: the tail carries a constant sideways
  // curl under its sway (not dead-straight between her legs
  // from the front), lying rolls sideways like the 2D
  // figure instead of tipping below the frame, and the
  // skirt-hem frills blend onto the thighs so they drape
  // when she sits instead of floating as a horizontal ring.
  assert.match(felis3dJs, /0\.60 \+ Math\.sin\(s\.t \* tailRate\)/);
  assert.match(felis3dJs, /1\.38 \* s\.lie/);
  const binOff = 20 + jsonLen + 8;
  const readAcc = (index) => {
    const acc = maid.gltf.accessors[index];
    const view = maid.gltf.bufferViews[acc.bufferView];
    const start = binOff + (view.byteOffset || 0)
      + (acc.byteOffset || 0);
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
    const size = { 5126: 4, 5123: 2, 5121: 1 }[acc.componentType];
    const rows = [];
    for (let i = 0; i < acc.count; i++) {
      const row = [];
      for (let k = 0; k < n; k++) {
        const at = start + (i * n + k) * size;
        row.push(size === 4 ? glb.readFloatLE(at)
          : size === 2 ? glb.readUInt16LE(at) : glb[at]);
      }
      rows.push(row);
    }
    return rows;
  };
  const maidWhite = maid.gltf.nodes.find((n) => n.name === 'maidWhite');
  const prim = maid.gltf.meshes[maidWhite.mesh].primitives[0];
  const pos = readAcc(prim.attributes.POSITION);
  const joints = readAcc(prim.attributes.JOINTS_0);
  const weights = readAcc(prim.attributes.WEIGHTS_0);
  const legJoints = new Set(['UpperLeg.L', 'UpperLeg.R']
    .map((name) => jointNames.indexOf(name)));
  let hemLegBlended = 0;
  pos.forEach((p, i) => {
    if (p[1] < 0.49 && joints[i].some(
      (j, k) => legJoints.has(j) && weights[i][k] > 60)) {
      hemLegBlended++;
    }
  });
  assert.ok(hemLegBlended > 500,
    `hem frills blended to thighs: ${hemLegBlended}`);
});
