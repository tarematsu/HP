import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import {
  completedSentences,
  CONVERSATION_BRIDGE_URL,
  FELIS2D_CROP_FRACTION,
  felis2dUpperSpot,
  FELIS_OUTFIT_IDS,
  FELIS_OUTFIT_STORAGE_KEY,
  gazeTargetForPoint,
  HUM_TUNES,
  humPlan,
  normalizeOutfitChoice,
  pickRandomOutfit,
  shouldChangeOutfit,
  FELIS_OUTFIT_CHANGE_MS,
  isQuietHour,
  nextPose,
  FELIS_STAGE_SPOTS,
  onFelisBody,
  pickIdleMotion,
  parseConversationMessage,
  shouldCuteSound,
  shouldHum,
  tickleZone,
  touchGesture,
  touchPart,
  utteranceToSend,
  voiceToneFor,
  FELIS_VOICE_CHOICES,
  normalizeVoiceChoice,
} from '../public/felis.js';
import {
  FELIS2D_FRAME_MS, FELIS2D_GESTURES, FELIS2D_LAYERS,
  FELIS2D_PARTS, FELIS2D_POSES, FELIS2D_RENDER_SCALE,
  FELIS2D_SPRITE, FELIS2D_VIEWS,
} from '../public/felis2d.js';

const html = await readFile(new URL('../public/panel.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/panel.css', import.meta.url), 'utf8');
const felisJs = await readFile(new URL('../public/felis.js', import.meta.url), 'utf8');
const felis2dJs = await readFile(new URL('../public/felis2d.js', import.meta.url), 'utf8');
const felis3dJs = await readFile(new URL('../public/felis3d.js', import.meta.url), 'utf8');
const ttsWorkerJs = await readFile(
  new URL('../public/felis-tts-worker.js', import.meta.url), 'utf8');
const room3dJs = await readFile(
  new URL('../public/room3d.js', import.meta.url), 'utf8');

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

test('quiet hours cover the night-shift sleep window', () => {
  assert.equal(isQuietHour(11), false);
  assert.equal(isQuietHour(12), true);
  assert.equal(isQuietHour(19), true);
  assert.equal(isQuietHour(20), false);
  assert.equal(isQuietHour(3), false);
});

test('felis stage is fixed at centre, she stays in it', () => {
  // Home stage is pinned to the exact centre; walking
  // only happens on bridge presence transitions to/from
  // the TV box (2026-12-23), never as a wander scheduler.
  assert.doesNotMatch(felisJs, /function wander\(\)/);
  assert.match(felisJs, /figureApi\.setMoving\?\.\(dir, 1\)/);
  assert.match(felisJs, /type === 'presence'/);
  assert.doesNotMatch(felisJs, /FELIS_SPOTS|nextSpot/);
  assert.match(felisJs, /\(innerWidth - width\) \/ 2/);
  assert.match(felisJs, /--inner-x', '0px'/);
  assert.match(css, /#pairing \{[\s\S]*?left: \.8rem;[\s\S]*?bottom: \.8rem;[\s\S]*?z-index: 40;/);
});

test('fixed phrase voice is gone; conversation is free-form', () => {
  // No phrase bank, keyword replies, clip playback or Web
  // Speech API ear anywhere in the panel (removed
  // 2026-12-22 for the Gadget voice-call route).
  assert.doesNotMatch(felisJs, /FELIS_PHRASES|replyToUtterance|pickPhrase/);
  assert.doesNotMatch(felisJs, /SpeechRecognition|playClip|\.opus/);
  assert.doesNotMatch(html, /voiceEngine|felisEar|felisMute/);
  // Settings gear now reports the conversation bridge state.
  assert.match(html, /id="panelSettingsButton"/);
  assert.match(html, /id="conversationStatus"/);
  assert.match(css, /#panelSettingsButton \{[^}]*position: fixed;[^}]*right: [^;]+;[^}]*top: /s);
  assert.doesNotMatch(html, /data-figure=/);
  assert.doesNotMatch(felisJs, /indexedDB/);
  assert.match(html, /id="felis" class="figure-loading"/);
  assert.doesNotMatch(html, /modulepreload" href="\/felis3d\.js"/);
  assert.match(html, /rel="preload" as="image" href="\/felis\/felis-layered\.png"/);
  assert.match(felisJs, /export const FELIS_USE_3D = true;/);
  // Dress model (2026-12-24): dress is part of the GLB,
  // so the outfit layer/bar/random change stay off.
  assert.match(felisJs, /export const FELIS_OUTFIT_ENABLED = false;/);
  // Dual figure (2026-12-24): 3D + Live2D-style 2D side
  // by side, behaviour broadcast to both.
  assert.match(felisJs, /export const FELIS_DUAL_FIGURE = true;/);
  assert.match(css, /#felis\.mode3d\.mode2d \.felisCanvas3d/);
  assert.match(css, /#felis\.mode3d\.mode2d \.felisCanvas2d/);
  assert.match(css, /body:has\(#felis\.mode3d\) #outfitBar \{ display: none; \}/);
  // Upper body only (2026-12-23): the screen bottom cuts
  // the sprite at the crop fraction, legs below it, and
  // the width cap keeps the side cards readable.
  assert.equal(FELIS2D_CROP_FRACTION, 0.60);
  {
    const width = 613, height = 896, viewW = 1280, viewH = 800;
    const spot = felis2dUpperSpot(width, height, viewW, viewH);
    const visualTop = spot.y + (height / 2) * (1 - spot.scale);
    const cropBottom = visualTop
      + height * spot.scale * FELIS2D_CROP_FRACTION;
    assert.ok(Math.abs(cropBottom - viewH) < 1,
      `crop bottom ${cropBottom} != screen bottom ${viewH}`);
    assert.ok(visualTop > 0, `head clipped: top ${visualTop}`);
    assert.ok(width * spot.scale <= viewW * 0.60 + 1,
      'figure wider than the 60vw cap');
    assert.ok(spot.scale > (viewH * 0.97) / height,
      'upper body should be larger than the full-body fit');
  }
  assert.match(felis2dJs, /setMoving\(dir = 0\)/);
  assert.match(css, /body:has\(#felis\.mode2d\) #outfitBar \{ display: none; \}/);
  assert.match(css, /#felis\.figure-loading \.felisStage \{ visibility: hidden; \}/);
  assert.match(felisJs, /classList\.remove\('figure-loading'\)/);
  assert.doesNotMatch(felisJs, /fetch\(/);
  // Bust: enlarged on the base body, morph back to the
  // original size while an outfit is worn.
  assert.match(felis3dJs, /bustOriginal/);
  assert.match(felis3dJs, /outfitId \? 1 : 0/);
});

test('conversation bridge messages are validated', () => {
  assert.equal(CONVERSATION_BRIDGE_URL,
    'ws://127.0.0.1:17321/felis-conversation');
  assert.deepEqual(parseConversationMessage({ type: 'state', state: 'listening' }),
    { type: 'state', state: 'listening' });
  assert.deepEqual(
    parseConversationMessage('{"type":"transcript","text":"こんにちは","final":true}'),
    { type: 'transcript', text: 'こんにちは', final: true });
  assert.deepEqual(parseConversationMessage({ type: 'user', text: 'ただいま' }),
    { type: 'user', text: 'ただいま', final: true });
  assert.deepEqual(parseConversationMessage({ type: 'scene', scene: 'joy' }),
    { type: 'scene', scene: 'joy' });
  // Playback-frame mouth levels are clamped, delay capped.
  assert.deepEqual(
    parseConversationMessage({ type: 'mouth', level: 0.6, delayMs: 120 }),
    { type: 'mouth', level: 0.6, delayMs: 120 });
  assert.deepEqual(
    parseConversationMessage({ type: 'mouth', level: 2, delayMs: 9999 }),
    { type: 'mouth', level: 1, delayMs: 500 });
  assert.equal(parseConversationMessage({ type: 'mouth', level: 'x' }), null);
  assert.deepEqual(
    parseConversationMessage(
      { type: 'presence', where: 'leaving', dir: -1, ms: 3200 }),
    { type: 'presence', where: 'leaving', dir: -1, ms: 3200, run: false });
  assert.deepEqual(
    parseConversationMessage(
      { type: 'presence', where: 'returning', dir: 1, ms: 1600, run: true }),
    { type: 'presence', where: 'returning', dir: 1, ms: 1600, run: true });
  assert.equal(
    parseConversationMessage({ type: 'presence', where: 'mars' }), null);
  assert.equal(parseConversationMessage({ type: 'state', state: 'bogus' }), null);
  assert.equal(parseConversationMessage({ type: 'scene', scene: 'bogus' }), null);
  assert.equal(parseConversationMessage({ type: 'transcript', text: 42 }), null);
  assert.equal(parseConversationMessage('not json'), null);
  assert.equal(parseConversationMessage(null), null);
  // No talk button: Hey Muse wake word starts the call.
  // Bridge messages can also be injected as CustomEvents.
  assert.doesNotMatch(html, /class="felisTalk"/);
  assert.match(felisJs, /new WebSocket\(CONVERSATION_BRIDGE_URL\)/);
  assert.match(felisJs, /addEventListener\('felis-conversation'/);
  assert.doesNotMatch(felisJs, /type: 'talk'/);
  // No blue listening ring around the figure (2026-12-22).
  assert.doesNotMatch(css, /#felis\.listening \.felisFigure/);
});

test('live voice gates the mic and speaks a little faster', () => {
  // Queue start, playback start (actual duration) and
  // queue empty all notify the bridge, which gates the
  // mic so she does not recognize her own chibi voice.
  assert.match(felisJs, /type: 'speaking', active, ms:/);
  assert.match(felisJs, /notifySpeaking\(true, text\.length \* 220 \+ 2000\)/);
  assert.match(felisJs,
    /notifySpeaking\(true, buffer\.duration \* 1000 \+ 500\)/);
  assert.match(felisJs, /notifySpeaking\(false, 0\)/);
  assert.match(ttsWorkerJs, /clamp\(tone\?\.speed, 0\.8, 1\.6, 1\.3\)/);
});

test('front-facing felis is separated into fine layers', async () => {
  // Front only (2026-12-23): no side/back/top/bottom view
  // swaps; the illustration is 14 role-named full-canvas
  // transparent PNG layers (manual 3.1-3.3).
  assert.deepEqual(Object.keys(FELIS2D_VIEWS), ['front']);
  assert.equal(FELIS2D_VIEWS.front, FELIS2D_SPRITE);
  assert.equal(FELIS2D_LAYERS.length, 21);
  assert.deepEqual(FELIS2D_LAYERS.map(([name]) => name),
    FELIS2D_PARTS);
  let total = 0;
  for (const [name, x, y, w, h, jx, jy] of FELIS2D_LAYERS) {
    const { size } = await stat(new URL(
      `../public/felis/layers/${name}.png`, import.meta.url));
    assert.ok(size > 500 && size < 1_100_000,
      `${name}.png is ${size} bytes`);
    total += size;
    for (const v of [x, y, w, h, jx, jy]) {
      assert.ok(v >= -0.05 && v <= 1.05, `${name} coord ${v}`);
    }
  }
  // Lossless transparent PNG layers (2026-12-23): precision
  // over WebP size; cached after first load.
  assert.ok(total < 2_200_000, `layers are ${total} bytes`);
  const manifest = JSON.parse(await readFile(new URL(
    '../public/felis/layers/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.sprite, [1024, 2048]);
  assert.deepEqual(manifest.layers.map((l) => l.name), FELIS2D_PARTS);
  assert.doesNotMatch(felis2dJs, /yawTarget|pitchTarget|squeezeX/);
  // Iki rig (2026-12-23 manual): role layers auto-rigged
  // into felis.iki, +-30deg turn is ParamAngleX/Y.
  assert.match(felis2dJs, /FELIS2D_TURN_DEG = 30/);
  assert.match(felis2dJs, /IkiPlayer/);
  assert.match(felis2dJs, /IkiMotion/);
  assert.match(felis2dJs, /felis\.iki/);
  const model = JSON.parse(await readFile(new URL(
    '../public/felis/felis.iki', import.meta.url), 'utf8'));
  assert.deepEqual(model.canvas, { width: 1024, height: 2048 });
  assert.ok(model.parameters.some((q) => q.id === 'ParamAngleX'
    && q.min === -30 && q.max === 30));
  assert.equal(model.expressions.length, 11);
  assert.ok(model.physics.length >= 3);
  // Catgirl zip layers: separate iris/lash/lip set and
  // ponytail custom part; cheek/bust/bangs-lag added by
  // the manual enhancement, 5 physics chains.
  for (const id of ['ParamEyeBallX', 'ParamEyeBallY',
    'ParamEyeLSmile', 'ParamEyeRSmile', 'ParamCheek',
    'ParamBustX', 'ParamBustY', 'ParamBangsLagX',
    'ParamBangsLagY']) {
    assert.ok(model.parameters.some((q) => q.id === id),
      `missing ${id}`);
  }
  assert.equal(model.physics.length, 5);
  for (const id of ['ponytail', 'iris_L', 'iris_R', 'lip_upper', 'mouth_inner', 'cheek']) {
    assert.ok(model.parts.some((q) => q.id === id),
      `missing part ${id}`);
  }
  assert.match(felis2dJs, /ParamBustX/);
  assert.match(felis2dJs, /breeze/);
});

test('full-body 2d felis is the illustration, light and wired', async () => {
  assert.match(html, /<canvas class="felisCanvas2d"/);
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{[\s\S]*?display: block;/);
  // Bust-up WebP stays as the no-canvas fallback.
  assert.match(html, /<img src="\/felis\/felis\.webp"/);
  assert.match(css, /#felis\.mode2d \.felisStage img/);
  // The figure is the front-facing illustration separated
  // into layers; the flat composite covers layer loading.
  // No library, no external network; the procedural
  // figure covers total load failure.
  assert.equal(FELIS2D_SPRITE, '/felis/felis-layered.png');
  const sprite = await stat(
    new URL('../public/felis/felis-layered.png', import.meta.url));
  assert.ok(sprite.size < 2_200_000,
    `felis-layered.png is ${sprite.size} bytes`);
  assert.match(felis2dJs, /drawFlat/);
  const { size } = await stat(new URL('../public/felis2d.js', import.meta.url));
  // Layer table + Live2D physics/expressions.
  assert.ok(size < 20_000, `felis2d.js is ${size} bytes`);
  // High-res rendering: 2.5x backing store, up to 60fps
  // with adaptive drop, separated layers, springs.
  assert.equal(FELIS2D_RENDER_SCALE, 2.5);
  assert.ok(Math.abs(FELIS2D_FRAME_MS - 1000 / 60) < 0.01);
  assert.match(html, /class="felisCanvas2d" width="1800" height="1755"/);
  // Widened past the stage so the ponytail at the model
  // canvas's right edge is not cut off (2026-12-23).
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{[^}]*width: 150%;/s);
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{[^}]*left: -25%;/s);
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{[^}]*pointer-events: none;/s);
  assert.match(felis2dJs, /FELIS2D_CANVAS_WIDEN = 1\.5/);
  assert.match(felis2dJs, /FELIS2D_LAYERS/);
  assert.match(felis2dJs, /hair_side_L/);
  assert.match(felis2dJs, /setExpression/);
  assert.match(felis2dJs, /FELIS2D_EXPRESSIONS/);
  assert.match(felis2dJs, /ParamMouthOpenY/);
  assert.match(felis2dJs, /setGazeTarget/);
  assert.match(css, /#felis\.mode2d \.felisCanvas2d \{[\s\S]*?filter: none;/);
  assert.doesNotMatch(felis2dJs, /https?:\/\//);
  assert.match(felis2dJs, /fetch\(FELIS2D_MODEL\)/);
  // Upper body from the catgirl zip, with its landmarks.
  for (const part of ['hair_back', 'ponytail', 'body',
    'face', 'eye_R', 'eye_L', 'iris_R', 'iris_L',
    'lash_R', 'lash_L', 'nose', 'mouth_inner',
    'lip_upper', 'lip_lower', 'hair_side_R',
    'hair_side_L', 'hair_front']) {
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
  // Standing only (2026-12-23): quiet hours stand quietly,
  // awake she stands and gestures; no sit/sleep poses.
  for (let i = 0; i < 60; i += 1) {
    const next = nextPose({ quiet: true, current: 'stand' });
    assert.equal(next.pose, 'stand', JSON.stringify(next));
    assert.equal(next.gesture, undefined);
  }
  const seen = new Set();
  for (let i = 0; i < 400; i += 1) {
    const next = nextPose({ quiet: false, current: 'stand' });
    assert.ok(next.pose === undefined || next.pose === 'stand');
    seen.add(next.pose ?? (next.side === undefined
      ? `gesture:${next.gesture}`
      : `gesture:${next.gesture}:${next.side}`));
  }
  for (const name of ['stand', 'gesture:stretch',
    'gesture:wave', 'gesture:panel:-1', 'gesture:panel:1']) {
    assert.ok(seen.has(name), name);
  }
  assert.match(felisJs, /setScene/);
  // Stage spots: standing large, sit/sleep at room scale.
  assert.equal(FELIS_STAGE_SPOTS.stand.scale, 1);
  assert.ok(FELIS_STAGE_SPOTS['sit-chair'].scale < 1);
  // Across-table sit: tabletop occludes her lower body.
  assert.ok(FELIS_STAGE_SPOTS['sit-chair'].clipY > 0.5
    && FELIS_STAGE_SPOTS['sit-chair'].clipY < 0.75);
  assert.match(felisJs, /clipPath/);
  assert.ok(FELIS_STAGE_SPOTS['sit-sofa'].scale < 1);
  assert.ok(FELIS_STAGE_SPOTS.sleep.scale < 1);
  // Room background wiring: canvas, lazy module, views.
  assert.match(html, /id="roomCanvas"/);
  assert.match(felisJs, /createRoom3D/);
  assert.match(felisJs, /room3d\?\.setView\('stand'\)/);
  assert.match(css, /body\.room-on #roomCanvas/);
  // Reload must not flash the old painted background:
  // lounge hidden until room-failed, room fades in,
  // inline solid cover, no SVG preload.
  assert.match(css, /body\.room-failed::before \{ opacity: 1; \}/);
  assert.match(felisJs, /room-failed/);
  assert.match(html, /<body bgcolor="#0b111d">/);
  assert.doesNotMatch(html, /preload" as="image" href="\/panel-bg\.svg"/);
  // Wiring: scheduler, hold.
  assert.match(felisJs, /function poseTick\(\)/);
  assert.match(felisJs, /poseHoldUntil/);
  assert.match(felis2dJs, /setPose\(pose\)/);
  assert.match(felis2dJs, /gesture\(name\)/);
  assert.match(felis2dJs, /pose = 'stand'/);
  assert.match(css, /\.chatNamePlate \{/);
  assert.match(css, /#chatLog \{/);
  assert.match(felis2dJs, /fetch\(FELIS2D_MODEL\)/);
});

test('3d renderer is lazy-imported and jointed', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS3D_POSES, FELIS3D_GESTURES, FELIS_STAND_STYLES,
    FELIS_SIT_STYLES, FELIS_LIE_STYLES, FELIS_SLEEP_STYLES,
    FELIS_TAIL_STYLES, FELIS_PALM_STYLES,
    FELIS_SCENES, FELIS_SCENE_POSE_NAMES,
    FELIS_CAMERA, FELIS_OUTLINE, FELIS_LIGHT, glossOfMaterial,
    FELIS_SMILE_BASE,
  FELIS_MOUTH_BASE,
    FELIS_RENDER, felisRenderSize,
    FELIS_CANVAS_WIDEN, felisArmJointPolish } =
    await import('../public/felis3d.js');
  assert.deepEqual(FELIS3D_POSES, ['stand']);
  assert.deepEqual(FELIS3D_GESTURES, ['stretch', 'wave', 'panel',
    'sneeze', 'cough', 'scratch-ear', 'scratch-hair', 'scratch-body']);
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
  // Idle hands always rest somewhere (2026-12-22): no
  // stand style leaves a hand hanging in mid-air, and
  // the free-standing drift calms so clasped hands stay
  // clasped instead of being pulled apart.
  assert.match(felis3dJs, /const restK = s\.pose === 'stand'/);
  assert.doesNotMatch(felis3dJs,
    /relaxed: hands hanging by her thighs/);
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
  assert.match(css, /#felis\.mode3d \.felisCanvas3d \{[^}]*display: block;/);
  assert.match(felisJs, /import\('\..felis3d\.js'\)/);
  assert.doesNotMatch(felis3dJs, /https?:\/\//);
  assert.match(felis3dJs, /getContext\('webgl'/);
  // No rotation (2026-12-22): she basically never turns
  // her back, touch never rotates her; a plain tap still
  // talks (consumeDrag gate). setView stays a photography
  // hook only.
  assert.doesNotMatch(felis3dJs, /drag\.rotating|nextTurnAt/);
  assert.match(felisJs, /consumeDrag/);
  // Thigh-up framing (2026-12-22, was knees-up): the
  // visible span runs from mid-thigh (y~0.68) to above
  // the head top (1.64), so she reads larger.
  const halfSpan = FELIS_CAMERA.standDist * Math.tan(0.26);
  const frameBottom = FELIS_CAMERA.standCenterY - halfSpan;
  const frameTop = FELIS_CAMERA.standCenterY + halfSpan;
  assert.ok(frameBottom > 0.62 && frameBottom < 0.74,
    `frameBottom ${frameBottom}`);
  assert.ok(frameTop > 1.68 && frameTop < 1.80,
    `frameTop ${frameTop}`);
  assert.ok(FELIS_CAMERA.sitCenterY < FELIS_CAMERA.standCenterY);
  // Placement anchors the screen bottom at 84% of the
  // stage -- the top of her thighs -- so the panel shows
  // her from the upper thighs up (2026-12-22).
  assert.match(felisJs, /innerHeight - height \* 0\.84/);
  // Coloured outline: the surface colour darkened, not a
  // uniform brown that sinks to black over the night
  // background (2026-12-22 variant comparison), thinned
  // again the same day to a whisper of the surface colour.
  assert.ok(FELIS_OUTLINE.width <= 0.0004);
  assert.ok(FELIS_OUTLINE.darken.every((v) => v > 0.7 && v < 0.9));
  assert.ok(FELIS_OUTLINE.alpha > 0.5 && FELIS_OUTLINE.alpha < 0.7);
  // Unified room lighting: two warm chandeliers above-front
  // left/right plus the cool moon behind upper-right, the
  // same rig panel-bg.svg paints and panel.css glows over.
  assert.ok(FELIS_LIGHT.chandelierL[0] < 0
    && FELIS_LIGHT.chandelierR[0] > 0);
  assert.ok(FELIS_LIGHT.chandelierL[1] > 0.5
    && FELIS_LIGHT.chandelierR[1] > 0.5);
  assert.ok(FELIS_LIGHT.chandelierL[2] > 0
    && FELIS_LIGHT.chandelierR[2] > 0);
  assert.ok(FELIS_LIGHT.moon[0] > 0 && FELIS_LIGHT.moon[1] > 0
    && FELIS_LIGHT.moon[2] < 0);
  assert.ok(FELIS_LIGHT.warm[0] > FELIS_LIGHT.warm[2]);
  assert.ok(FELIS_LIGHT.moonColor[2] > FELIS_LIGHT.moonColor[0]);
  assert.match(felis3dJs, /rimMoon/);
  // Overall gloss stays restrained under the two-lamp rig.
  for (const name of ['hair', 'nail', 'skin', 'face', 'other']) {
    const [spec, , rim, sheen, band] = glossOfMaterial(name);
    assert.ok(spec <= 0.36 && rim <= 0.25 && sheen <= 0.07
      && band <= 0.22, name);
  }
  assert.match(css, /at 26% 12%/);
  assert.match(css, /at 74% 12%/);
  assert.match(css, /at 59% 23%/);
  // Render resolution follows the displayed size at up to
  // 1.5x supersampling (2026-12-23 slimming from 2x /
  // 5.5Mpx: stage growth made the tablet GPU saturate;
  // 1.5x / 3.2Mpx keeps the outline smooth for ~40%
  // less fill).
  assert.equal(FELIS_RENDER.supersample, 1.5);
  assert.ok(FELIS_RENDER.maxPixels <= 3_200_000);
  const tablet = felisRenderSize(788, 1152, 1);
  assert.equal(tablet.width, 1182);
  assert.equal(tablet.height, 1728);
  const phone = felisRenderSize(360, 527, 3);
  assert.ok(phone.scale <= FELIS_RENDER.maxScale);
  const huge = felisRenderSize(4000, 4000, 2);
  assert.ok(huge.width * huge.height
    <= FELIS_RENDER.maxPixels * 1.01);
  assert.deepEqual(felisRenderSize(0, 0, 1),
    { width: 480, height: 702, scale: 1 });
  // Room backdrop slimming (2026-12-23): capped below
  // panel resolution, no MSAA, and the loop stops
  // repainting once the camera settles instead of
  // running the full-screen shader at 20fps forever.
  assert.match(room3dJs, /maxScale: 0\.85, maxPixels: 1_400_000/);
  assert.match(room3dJs, /antialias: false/);
  assert.match(room3dJs, /const easing = state\.t < 1/);
  // Card glass blur stays light over the animated
  // canvases, and no CSS filter rides the 3D canvas.
  assert.doesNotMatch(css, /backdrop-filter: blur\(1[4-9]px\)/);
  assert.doesNotMatch(css, /backdrop-filter: blur\(2\dpx\)/);
  assert.match(css,
    /#felis\.mode3d \.felisCanvas3d \{[^}]*filter: none;/s);
  // Canvas wider than the stage (2026-12-22): a reaching
  // hand renders over the side panels instead of cutting
  // off at the stage edge; taps stay on the stage button.
  assert.equal(FELIS_CANVAS_WIDEN, 1.8);
  assert.match(css, /\.felisCanvas3d \{[^}]*width: 180%;/s);
  assert.match(css, /\.felisCanvas3d \{[^}]*left: -40%;/s);
  assert.match(css, /\.felisCanvas3d \{[^}]*pointer-events: none;/s);
  assert.match(felis3dJs, /dragSurface\.getBoundingClientRect/);
  // Arm joint polish: pronation couples to the fold across
  // her front, wrist extension to the elbow fold, both
  // clamped to natural ranges.
  const polish = felisArmJointPolish(-1.4, 0.5, 0);
  assert.ok(polish.foreY < -0.2 && polish.foreY >= -0.4);
  assert.ok(polish.handX > 0.05 && polish.handX <= 0.30);
  assert.ok(felisArmJointPolish(-0.3, 0, 0).foreY === 0);
  assert.ok(felisArmJointPolish(-1.9, -1.2, 0.5).handX <= 0.30);
  assert.match(felis3dJs, /foreLagZL/);
  assert.match(felis3dJs, /EXT_texture_filter_anisotropic/);
  assert.match(felis3dJs, /resizeCanvas\(\)/);
  assert.match(felis3dJs, /uOutlineStyle/);
  // Resting smile: 0.82 read as a fixed uncanny grin over
  // the painted lip arc, so it sits at a natural 0.5.
  assert.equal(FELIS_SMILE_BASE, 0.5);
  // Closed resting mouth (2026-12-23 user: stop the
  // half-open default); lip-sync opens from shut.
  assert.equal(FELIS_MOUTH_BASE, 0);
  // Tap tickle replaced the hop (2026-12-22): no hop state
  // or vertical bounce anywhere, zones wriggle in place.
  // Walking returned 2026-12-23 only for tablet <-> TV
  // presence travel (dir + speed, run when called).
  assert.doesNotMatch(felis3dJs, /hopT|hopCrouch|hopAir|hopLand/);
  assert.doesNotMatch(felisJs, /figureApi\.hop/);
  assert.match(felis3dJs, /FELIS_TICKLE_ZONES/);
  assert.match(felisJs, /tickleZone\(/);
  // Hair strands ride their own spring joints now.
  assert.match(felis3dJs, /FELIS_HAIR_JOINTS/);
  assert.match(felis3dJs, /hairSpring/);
  assert.match(felis3dJs, /FrontHair_001/);
  assert.match(felis3dJs, /setMoving\(dir = 0, speed = 1\)/);
  assert.match(felis3dJs, /s\.lieT = name === 'lie' \|\| name === 'sleep'/);
  // Shadow tint stands in for lilToon skin shading,
  // weakened 2026-12-22 (real-shadow feel too strong):
  // steps 0.93/0.85, floor 0.80, contact shadow alpha
  // 0.22. Under the unified rig the shadow side is cool
  // moonlit ambient and the lit side warm chandelier.
  assert.match(felis3dJs, /vec3\(0\.96, 0\.94, 1\.02\)/);
  assert.match(felis3dJs, /vec3\(1\.04, 0\.99, 0\.92\)/);
  assert.match(felis3dJs, /diff > 0\.42 \? 0\.93 : 0\.85/);
  assert.match(felis3dJs, /\(0\.80 \+ 0\.22 \* diff\)/);
  assert.match(felis3dJs, /0\.22 \* \(1 - hopLift \* 0\.7\)/);
});

test('booth felis base is bundled, outfit layer lazy', async () => {
  const felis3dJs = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  const { FELIS_BASE_MODEL,
    FELIS_GOLD_TINT, FELIS_BOOTH_JOINTS, FELIS_CORE_JOINTS,
    FELIS_FINGER_JOINTS,
    isHairOrEarMaterial,
    isFaceDecalMaterial } = await import('../public/felis3d.js');
  assert.equal(FELIS_BASE_MODEL, '/felis/felis-dress.glb');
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
  // body is bundled same-origin. Outfits are separate
  // lazy-loaded layers over it (see the outfit test below);
  // the base GLB itself still carries no clothing meshes.
  assert.match(felis3dJs, /setOutfit\(id\)/);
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
  // Richer expressions: signed joy/alert morphs + blush,
  // driven by scenes, idle presets, petting and talk.
  assert.match(felis3dJs, /aExprJoy/);
  assert.match(felis3dJs, /aExprAlert/);
  assert.match(felis3dJs, /FELIS_EXPRESSIONS/);
  assert.match(felis3dJs, /setExpression\(name\)/);
  assert.match(felis3dJs, /uBlush/);
  assert.match(felis3dJs, /outline: \(imported/);
  // Face decals (eyes/brows/lashes) get no outline hull:
  // the hull shader ignores texture alpha, so it read as
  // black rectangles over the eyes and brows (2026-12-23).
  for (const name of ['Mouth', 'EyeWhite', 'EyeIris',
    'EyeExtra', 'Eyeline', 'Eyelash', 'Brow',
    'EyeHighlight']) {
    assert.ok(isFaceDecalMaterial(name), name);
  }
  for (const name of ['Body', 'Hair', 'RinneSkin', 'Cloth', '']) {
    assert.ok(!isFaceDecalMaterial(name), name);
  }
  assert.match(felis3dJs,
    /!material\.alphaBlend\s*\n\s*&& !isFaceDecalMaterial\(material\.name\)/);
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
  // Dress GLB: same skeleton/morphs as the base body plus
  // the dress/hair strands, same-material meshes joined
  // for the tablet (16 objects, 25 primitives).
  const dress = await readGlb('felis-dress.glb');
  assert.ok(dress.buf.length < 4_000_000,
    `dress is ${dress.buf.length} bytes`);
  assert.equal(dress.gltf.skins[0].joints.length, 112);
  const dressMats = dress.gltf.materials.map((m) => m.name);
  for (const name of ['HairPeachPlain', 'HairShadowPlain',
    'HairLightPlain', 'DressCream', 'RibbonPeach']) {
    assert.ok(dressMats.includes(name), name);
  }
  const dressMorphs = new Set(dress.gltf.meshes.flatMap(
    (m) => m.extras?.targetNames ?? []));
  for (const name of ['vrc.eye_blink', 'vrc.v_aa', 'smile']) {
    assert.ok(dressMorphs.has(name), name);
  }
  const base = await readGlb('felis-base.glb');
  // HQ head/hair/ears/tail grew the lazy-loaded base to
  // ~1.33MB, and the subdivided shoulder shell (added
  // vertices for a smooth join) to ~1.48MB; the jaw-drop
  // mouth morph (scripts/refine-felis-mouth-jaw.py,
  // 1178 sparse verts) adds ~17KB, and the two signed
  // expression morphs (scripts/add-felis-expressions.py,
  // int16 sparse) ~16KB.  Torso/shoulder densification
  // (2026-12-23 user request, scripts/
  // densify-felis-torso-shoulder.py) then grew it to
  // ~1.80MB: the torso was far coarser than the
  // shoulder shell joined to it.  Inner-bust
  // densification (2026-12-23 user follow-up,
  // scripts/densify-felis-inner-bust.py) then grew
  // it to ~1.91MB: the medial slope was still the
  // coarsest torso surface (edges median 6.1mm vs
  // shoulder 3.6mm).  Budget keeps headroom
  // without letting it balloon.
  assert.ok(base.buf.length < 1_950_000,
    `base is ${base.buf.length} bytes`);
  assert.equal(base.gltf.extras?.hqHead, true);
  assert.equal(base.gltf.extras?.smileMorph, true);
  assert.equal(base.gltf.extras?.expressionMorphs, true);
  // Painted mouth (2026-12-22, scripts/paint-felis-mouth.py):
  // lip smile arc on the face sheet plus teeth/tongue bands
  // the interior verts sample via their remapped v, so the
  // smile reads closed and teeth show open.
  assert.equal(base.gltf.extras?.mouthPainted, true);
  // Soft repaint: thin shallow lip line inside the slit
  // corners, aligned with the mouth geometry.
  assert.equal(base.gltf.extras?.mouthSoft, true);
  // Mouth texture linked to the morph (2026-12-22,
  // scripts/link-felis-mouth-texture.py): painted arc
  // erased (it smeared sideways with the morph) and
  // interior UVs remapped from the v_aa delta, so the
  // interior painting moves exactly with the opening.
  assert.equal(base.gltf.extras?.mouthTextureLinked, true);
  // Mouth/jaw polish (2026-12-23,
  // scripts/polish-felis-mouth-jaw.py): small opening is a
  // wide oval not a dot, smile corner travel halved toward
  // the reference scale, chin rounded/forward.
  assert.equal(base.gltf.extras?.mouthJawPolished, true);
  // Cute face (2026-12-23, scripts/cute-felis-face.py):
  // fuller cheeks, bigger/lower eyes, vivid iris repaint,
  // stronger blush, flat face normals (no grey muzzle
  // band), warmed hair highlight bands.
  assert.equal(base.gltf.extras?.cuteFace, true);
  // Victoria face transplant (2026-12-23,
  // scripts/transplant-victoria-face.py): pixiv VRoid beta
  // AvatarSample_4 is CC0 per pixiv's FAQ and the file's
  // own metadata; only the face mesh (10 layered material
  // primitives, sparse morphs mapped to the renderer's
  // five channels) replaced the old head, hair/ears/tail/
  // body unchanged. Iris hue-shifted blue -> Felis pink.
  assert.equal(base.gltf.extras?.victoriaFace, true);
  // Mouth baked shut at morph 0 (2026-12-23,
  // scripts/close-felis-mouth.py): base shape closed by
  // -0.4 x v_aa, smile opening removed, full-open kept.
  assert.equal(base.gltf.extras?.mouthClosed, true);
  // Hair / cat ears shrunk to the smaller Victoria face
  // (2026-12-23, scripts/shrink-felis-hair-ears.py):
  // hair x0.84, ears x0.80 toward the head centre.
  assert.deepEqual(base.gltf.extras?.hairEarsShrunk?.['Hair.001'],
    [0.84, 0.9, 0.96, 0.86]);
  assert.deepEqual(base.gltf.extras?.hairEarsShrunk?.['Ear.001'],
    [0.8, 0.82, 0.85, 0.85]);
  // Second shrink + forward shift, blue iris, gold lashes
  // (2026-12-23, scripts/refine-felis-hair-eyes.py): hair
  // x0.90 / ears x0.90 toward the head centre then +z
  // forward, iris pink -> blue (Victoria's original),
  // grayscale lash layer repainted as a gold gradient.
  assert.deepEqual(
    base.gltf.extras?.hairEyesRefined?.geometry?.['Hair.001'],
    [0.9, 0.94, 0.94, 0.01]);
  assert.deepEqual(
    base.gltf.extras?.hairEyesRefined?.geometry?.['Ear.001'],
    [0.9, 0.92, 0.92, 0.008]);
  assert.equal(base.gltf.extras?.hairEyesRefined?.iris, 'blue');
  assert.equal(base.gltf.extras?.hairEyesRefined?.eyelash, 'gold');
  const lash = base.gltf.materials.find((m) => m.name === 'Eyelash');
  assert.deepEqual(
    lash.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
  // Pure-white single strands along the hair flow
  // (2026-12-23, scripts/add-white-hair-strands.py): tapered
  // ribbons projected onto the hair surface, skin copied from
  // the nearest hair vertex. The material name avoids
  // "hair"/"ear" so the gold tint never touches it.
  assert.equal(base.gltf.extras?.whiteStrands?.count, 7);
  assert.equal(base.gltf.extras?.whiteStrands?.lengthScale, 0.5);
  assert.equal(base.gltf.extras?.whiteStrands?.widthScale, 0.5);
  // White strands halved + bust enlarged front-and-low +
  // hair compressed/moved forward-down, ears down
  // (2026-12-23, scripts/adjust-felis-white-bust-hair.py).
  // The bustOriginal morph also undoes the enlargement,
  // so the outfit-worn shape is unchanged.
  assert.equal(base.gltf.extras?.whiteBustHairAdjusted?.hairYScale, 0.95);
  assert.equal(base.gltf.extras?.whiteBustHairAdjusted?.earDy, -0.01);
  assert.ok(base.gltf.extras?.whiteBustHairAdjusted?.bust
    ?.maxForwardMm > 10);
  // Bust smoothing redone root-to-tip only (2026-12-23,
  // scripts/redo-felis-bust-root-tip-smooth.py): the
  // whole-chest smoothing (polish-felis-bust-shape.py)
  // was rejected as a failure, so the pre-polish shape
  // was restored, symmetrize/point/widen reapplied, and
  // a narrow masked Taubin pass applied only on each
  // lobe's root-to-tip surface. Collarbone, sternum,
  // sides and underbust stay untouched and the pointed
  // apex is preserved (no slope fill / pull-back / AO).
  assert.equal(base.gltf.extras?.bustShapeSmoothed, undefined);
  assert.equal(
    base.gltf.extras?.bustRootTipSmoothed?.scope,
    'root-to-tip only');
  assert.equal(
    base.gltf.extras?.bustRootTipSmoothed
      ?.wholeChestSmoothingReverted, true);
  assert.equal(base.gltf.extras?.bustRootTipSmoothed?.iterations, 12);
  assert.ok(base.gltf.extras?.bustRootTipSmoothed?.maskedVerts < 500);
  assert.equal(
    base.gltf.extras?.bustRootTipSmoothed?.apexZAfter,
    base.gltf.extras?.bustRootTipSmoothed?.apexZBefore);
  const strand = base.gltf.materials.find(
    (m) => m.name === 'WhiteStrand');
  // Strand colour is now the white/hair midpoint (below),
  // not pure white.
  assert.deepEqual(
    strand.pbrMetallicRoughness.baseColorFactor,
    [0.9961, 0.8706, 0.749, 1]);
  assert.equal(strand.pbrMetallicRoughness.baseColorTexture,
    undefined);
  assert.equal(base.gltf.extras?.shoulderSubdivided, true);
  // Natural shoulder (2026-12-23,
  // scripts/natural-felis-shoulder.py): the deltoid ball
  // (radius ~1.52x the arm tube, flat top, abrupt shell
  // edge) read as a puff sleeve. Radial profile measured
  // against Vita (pixiv VRoid beta sample, sleeveless,
  // shoulder/arm radius ~1.2) shrinks it asymmetrically:
  // top flattened into a slope, underside lifted into an
  // armpit, gated by UpperArm weights so chest is intact.
  assert.equal(base.gltf.extras?.naturalShoulderVita, true);
  // Neck/shoulder holes filled (2026-12-23,
  // scripts/fill-felis-neck-shoulder.py): throat diamond,
  // shoulder socket + arm underside seam, torso side seam,
  // armpit loops and chest slit bridged with subdivided
  // strips (3 intermediate rows, skin weights interpolated
  // across the patch so it stretches instead of tearing).
  // Welded boundary edges 286 -> 4 (navel depression only).
  assert.equal(base.gltf.extras?.neckShoulderFilled?.newVerts, 513);
  assert.deepEqual(base.gltf.extras?.neckShoulderFilled?.rows,
    [0.25, 0.5, 0.75]);
  // Neck-to-face connection smoothed (2026-12-23,
  // scripts/smooth-felis-neck-face.py): the narrow neck
  // column ended in a flat cap below the jaw underside, so
  // from the side the head looked cut off. The column now
  // extends up into the head, flares under the jaw, the
  // throat front meets the jaw underside, and weights grade
  // toward Head so the join stretches instead of tearing.
  assert.equal(base.gltf.extras?.neckFaceSmooth, true);
  // Repaired same day (scripts/repair-felis-neck-face.py):
  // the +30mm raise/flare stuck out behind the head shell
  // as a fin beside the ear. Geometry restored from the
  // pre-smoothing reference and redone tapered inside the
  // shell (+20mm, back z inside the shell), elastic
  // Head-graded weights kept.
  assert.equal(base.gltf.extras?.neckFaceRepaired, true);
  // Light-blue eyes + neck curve (2026-12-23,
  // scripts/light-blue-eyes-curve-neck.py): dark navy iris
  // (median about 64,94,135, identical to Victoria's
  // original texture) lightened to a pale sky blue, pupil
  // kept dark. Neck geometry restored to the original
  // pre-smoothing shape, then only the throat front eased
  // forward (max 13mm) so chin -> jaw underside -> throat
  // is one concave curve; no raise, no flare.
  assert.deepEqual(
    base.gltf.extras?.lightBlueEyesCurveNeck?.irisMedianRgb,
    [120, 159, 185]);
  assert.equal(
    base.gltf.extras?.lightBlueEyesCurveNeck
      ?.neckRestoredOriginal, true);
  assert.equal(
    base.gltf.extras?.lightBlueEyesCurveNeck
      ?.neckFrontMaxDeltaMm, 13);
  // Hair/ears compressed + bust gap filled (2026-12-23,
  // scripts/compress-hair-ears-fill-bust-gap.py): hair and
  // cat ears y x0.96, ears 6mm forward. The last welded
  // boundary loop on Skin was a 4-vertex slit under the
  // bust centre (dark horizontal slit below the breasts);
  // filled with a bilinear patch (9 new interior verts,
  // weights/morph delta interpolated), boundary now 0.
  assert.equal(
    base.gltf.extras?.hairEarsCompressedBustGapFilled
      ?.hairYScale, 0.96);
  assert.equal(
    base.gltf.extras?.hairEarsCompressedBustGapFilled
      ?.earYScale, 0.96);
  assert.equal(
    base.gltf.extras?.hairEarsCompressedBustGapFilled
      ?.earDz, 0.006);
  assert.equal(
    base.gltf.extras?.hairEarsCompressedBustGapFilled
      ?.bustGapNewVerts, 9);
  // Bust symmetrized / pointed / widened (2026-12-23,
  // scripts/symmetrize-point-widen-bust.py): mirror-averaged,
  // each apex pulled to a single point, half-width 73.3 ->
  // about 77mm.
  const bustSym = base.gltf.extras?.bustSymmetrizedPointedWidened;
  assert.ok(bustSym?.mirrorMatched > 2000);
  assert.ok(bustSym.after.halfWidthMm > bustSym.before.halfWidthMm + 2);
  assert.ok(Math.abs(
    Math.abs(bustSym.after.left.apex[0])
    - Math.abs(bustSym.after.right.apex[0])) < 0.002);
  assert.ok(bustSym.after.left.apex[2] > bustSym.before.left.apex[2]);
  // Bust restored to pre-enlargement shape (2026-12-23 user
  // feedback, scripts/restore-felis-bust.py): apex back from
  // z 0.117 to the original 0.096, outfit shape preserved
  // through the bustOriginal morph.
  const bustRestored = base.gltf.extras?.bustRestored;
  assert.equal(bustRestored?.reference, 'a4d4676ac');
  assert.ok(bustRestored.apexAfter[2] < bustRestored.apexBefore[2] - 0.015);
  assert.ok(bustRestored.movedVerts > 1000);
  // Bowl bust (2026-12-23 user feedback, scripts/
  // make-felis-bowl-bust.py): incremental enlargement /
  // smoothing kept worsening the shape, so each lobe was
  // rebuilt as an analytic dome (chest-wall base + radial
  // profile, footprint radii x 37mm / y 54mm top / 47mm
  // bottom, height 40mm). Symmetric by construction
  // (|x| only), apex z about 0.112 on both sides, outfit
  // shape preserved through the bustOriginal morph.
  const bustBowl = base.gltf.extras?.bustBowl;
  assert.deepEqual(bustBowl?.centre, [0.038, 0.843]);
  assert.deepEqual(bustBowl?.radii, [0.0435, 0.047, 0.043]);
  assert.equal(bustBowl?.heightMm, 41);
  assert.ok(bustBowl.movedVerts > 300);
  assert.ok(Math.abs(
    bustBowl.apexAfter[0][2] - bustBowl.apexAfter[1][2]) < 0.001);
  assert.ok(bustBowl.apexAfter[0][2] > 0.108);
  assert.ok(Math.abs(
    Math.abs(bustBowl.apexAfter[0][0])
    - Math.abs(bustBowl.apexAfter[1][0])) < 0.001);
  // Bowl rounded from the front (2026-12-23 user feedback,
  // scripts/refine-felis-bowl-round.py): the tall oval
  // footprint (74 x 101mm) remapped to a near-circle
  // (82 x 90mm), centres moved 2mm outward so each lobe
  // comes out a little more to the side, apex z kept.
  const bustRound = base.gltf.extras?.bustBowlRounded;
  assert.deepEqual(bustRound?.footprintMm, [82, 90]);
  assert.ok(bustRound.to.centre[0] > bustRound.from.centre[0]);
  assert.ok(bustRound.to.radii[0] > bustRound.from.radii[0]);
  assert.ok(bustRound.to.radii[1] < bustRound.from.radii[1]);
  assert.ok(bustRound.movedVerts > 300);
  // Bowl valley lowered (2026-12-23 user feedback,
  // scripts/refine-felis-bowl-valley.py): the space
  // between the breasts stays at chest-wall /
  // collarbone level instead of being raised, and the
  // lobes bulge sideways to fill it. Centreline z at
  // bust height drops from about 0.095 to 0.082 while
  // the apex stays about 0.113.
  const bustValley = base.gltf.extras?.bustBowlValley;
  assert.equal(bustValley?.medialTaperMm, 14);
  assert.ok(bustValley.valleyAfterZ
    < bustValley.valleyBeforeZ - 0.01);
  assert.ok(bustValley.valleyAfterZ < 0.085);
  assert.ok(bustValley.to.centre[0]
    > bustValley.from.centre[0]);
  assert.ok(bustValley.to.radii[0]
    > bustValley.from.radii[0]);
  assert.ok(bustValley.apexAfter[0][2] > 0.108);
  // Valley lowered a little more (2026-12-23 user
  // follow-up "a little more",
  // scripts/refine-felis-bowl-valley-more.py): centres
  // and x radius move further out, the medial taper
  // narrows to 10mm so the inner slopes fill the space
  // from the sides, and a shallow centreline dip keeps
  // the valley floor at chest-wall level.
  const bustValleyMore = base.gltf.extras?.bustBowlValleyMore;
  assert.equal(bustValleyMore?.medialTaperMm, 10);
  assert.equal(bustValleyMore?.valleyDipMm, 4);
  assert.ok(bustValleyMore.valleyAfterZ < 0.085);
  assert.ok(bustValleyMore.to.centre[0]
    > bustValleyMore.from.centre[0]);
  assert.ok(bustValleyMore.to.radii[0]
    > bustValleyMore.from.radii[0]);
  assert.ok(bustValleyMore.maxMoveMm < 10);
  assert.ok(bustValleyMore.apexAfter[0][2] > 0.108);
  // Valley-more restored + under-root up (2026-12-23
  // user follow-up replying to the valley-more image:
  // "go back to this one, and on top of that shift the
  // root under the bust up",
  // scripts/restore-felis-bowl-valley-more-underroot.py):
  // everything after d7581497d (mid bulge, root restore,
  // further bulge + side fill, mid revert) is dropped,
  // then the lower root ring lifts up to 6mm in the
  // downward sector only. Valley floor and apex stay.
  for (const flag of ['bustBowlMidBulge',
    'bustBowlRootRestore', 'bustBowlUnderRootUp',
    'bustBowlMidMoreSideFill',
    'bustBowlMidBulgeReverted']) {
    assert.equal(base.gltf.extras?.[flag], undefined, flag);
  }
  const bustValleyMoreRestored = base.gltf.extras
    ?.bustBowlValleyMoreRestoredUnderRoot;
  assert.equal(bustValleyMoreRestored?.restoredFrom, 'd7581497d');
  assert.equal(bustValleyMoreRestored?.liftMm, 6);
  assert.ok(bustValleyMoreRestored.underRootYAfter
    > bustValleyMoreRestored.underRootYBefore + 0.003);
  assert.equal(bustValleyMoreRestored.valleyAfterZ,
    bustValleyMoreRestored.valleyBeforeZ);
  assert.ok(Math.abs(
    bustValleyMoreRestored.apexAfter[0][2]
    - bustValleyMoreRestored.apexBefore[0][2]) < 0.001);
  assert.ok(bustValleyMoreRestored.movedVerts > 50);
  assert.ok(bustValleyMoreRestored.maxMoveMm <= 6);
  // Side smoothing + root tucked inside the bust
  // (2026-12-23 user feedback: "fix the places that
  // are not smooth, like the sides; the root of the
  // bust should be inside the bust itself",
  // scripts/refine-felis-bowl-side-root-in.py): the
  // root ring is pulled toward each lobe centre at
  // chest-wall depth only, so the bulge keeps its
  // width and overhangs its root; long side-wall
  // edges are split and the side strip smoothed.
  const bustSideRoot = base.gltf.extras
    ?.bustBowlSideSmoothRootIn;
  assert.equal(bustSideRoot?.rootInMm, 5.5);
  assert.ok(bustSideRoot.rootWidthAfter
    < bustSideRoot.rootWidthBefore - 0.001);
  assert.ok(bustSideRoot.rootWidthAfter
    < bustSideRoot.bulgeWidthAfter - 0.002);
  assert.ok(Math.abs(bustSideRoot.bulgeWidthAfter
    - bustSideRoot.bulgeWidthBefore) < 0.001);
  assert.equal(bustSideRoot.valleyAfterZ,
    bustSideRoot.valleyBeforeZ);
  assert.ok(bustSideRoot.addedVerts > 50);
  assert.equal(bustSideRoot.boundaryAfter, 0);
  assert.ok(Math.abs(
    bustSideRoot.apexAfter[0][2]
    - bustSideRoot.apexBefore[0][2]) < 0.001);
  // Single yaeba (2026-12-23 user request,
  // scripts/add-felis-yaeba.py): a small tapered tooth
  // appended to the Mouth primitive on her left side,
  // root hidden behind the upper lip, tip peeking below
  // the lip line, morph deltas following the upper teeth
  // so it rises with them when the mouth opens.
  const yaeba = base.gltf.extras?.yaeba;
  // Torso/shoulder densification + join smoothing
  // (2026-12-23 user feedback: match vertex density
  // per area / spacing with other places, smooth the
  // shoulders and the joins that look like they
  // float, scripts/densify-felis-torso-shoulder.py):
  // edges over 10mm in the torso/shoulder band are
  // split in rounds, then weighted Taubin smoothing
  // runs light over the band and strong on the join
  // bands, apex protected.
  const densified = base.gltf.extras?.torsoShoulderDensified;
  assert.equal(densified?.edgeMaxMm, 10);
  assert.ok(densified.addedVerts > 1000);
  assert.ok(densified.bandAfter.p90Mm
    < densified.bandBefore.p90Mm - 2);
  assert.ok(densified.bandAfter.maxMm
    < densified.bandBefore.maxMm * 0.6);
  assert.equal(densified.boundaryAfter, 0);
  assert.ok(densified.joinVerts > 1000);
  assert.ok(Math.abs(
    densified.apexAfter[0][2] - densified.apexBefore[0][2]) < 0.001);
  // Under-root raised again, diagonal lower sides
  // included (2026-12-23 user follow-up: "shift the
  // root under the bust up a little; the diagonal
  // lower sides too",
  // scripts/refine-felis-bowl-underroot-diagonal-up.py):
  // second, smaller lift after the earlier 6mm one,
  // 4mm at the bottom of the root ring and 3.2mm on
  // the diagonal sectors, apex and valley unchanged.
  const underDiag = base.gltf.extras
    ?.bustBowlUnderRootDiagonalUp;
  assert.equal(underDiag?.liftBottomMm, 4);
  assert.equal(underDiag?.liftDiagonalMm, 3.2);
  assert.ok(underDiag.underRootYAfter
    > underDiag.underRootYBefore + 0.0015);
  assert.ok(underDiag.diagonalRootYAfter
    > underDiag.diagonalRootYBefore + 0.0015);
  assert.equal(underDiag.valleyAfterZ,
    underDiag.valleyBeforeZ);
  assert.ok(Math.abs(
    underDiag.apexAfter[0][2]
    - underDiag.apexBefore[0][2]) < 0.001);
  assert.ok(underDiag.movedVerts > 100);
  assert.ok(underDiag.maxMoveMm <= 4);
  // Edited joins faired, bowl untouched (2026-12-23
  // user follow-up: "the edited places look bumpy;
  // smooth them, but do not ruin the beautiful bust
  // shape", scripts/smooth-felis-edited-joins.py):
  // weighted Taubin over the root/under/side,
  // shoulder, armpit, neck-base and band-floor
  // joins, dome interior and valley at weight 0,
  // displacement capped, shading normals faired
  // with the same mask.
  const joins = base.gltf.extras?.editedJoinsSmoothed;
  assert.ok(joins?.joinVerts > 1000);
  assert.ok(joins.joinLapAfter.p90Mm
    < joins.joinLapBefore.p90Mm - 0.2);
  assert.ok(joins.normalLapAfter.p90Mm
    < joins.normalLapBefore.p90Mm * 0.6);
  assert.equal(joins.domeDispMaxMm, 0);
  assert.deepEqual(joins.apexAfter, joins.apexBefore);
  assert.equal(joins.valleyAfterZ, joins.valleyBeforeZ);
  assert.ok(joins.dispMaxMm <= joins.capMm);
  assert.equal(joins.boundaryAfter, 0);
  // Inner bust slopes faired a little more
  // (2026-12-23 user follow-up: "smooth it a
  // little more, especially the inner side",
  // scripts/smooth-felis-inner-bust-more.py):
  // strongest on the medial slope, apex core,
  // valley centreline and outer dome protected.
  const innerSmooth = base.gltf.extras
    ?.innerBustSmoothedMore;
  assert.ok(innerSmooth?.innerVerts > 100);
  assert.ok(innerSmooth.innerLapAfter.p90Mm
    < innerSmooth.innerLapBefore.p90Mm - 0.4);
  assert.ok(innerSmooth.normalLapAfter.p90Mm
    < innerSmooth.normalLapBefore.p90Mm * 0.5);
  assert.equal(innerSmooth.domeDispMaxMm, 0);
  assert.deepEqual(innerSmooth.apexAfter,
    innerSmooth.apexBefore);
  assert.equal(innerSmooth.valleyAfterZ,
    innerSmooth.valleyBeforeZ);
  assert.ok(innerSmooth.dispMaxMm
    <= innerSmooth.capMm);
  assert.equal(innerSmooth.boundaryAfter, 0);
  // Inner bust densified + faired further
  // (2026-12-23 user follow-up: "fair the inner
  // side even more; adding vertices would help",
  // scripts/densify-felis-inner-bust.py): edges
  // over 5mm on the medial slope split, then
  // Taubin fairing with apex/valley/dome protected.
  const innerDense = base.gltf.extras
    ?.innerBustDensified;
  assert.ok(innerDense?.addedVerts > 800);
  assert.ok(innerDense.innerEdgesAfter.medianMm
    < innerDense.innerEdgesBefore.medianMm - 2);
  assert.ok(innerDense.innerEdgesAfter.p90Mm < 5);
  assert.ok(innerDense.innerLapAfter.p90Mm
    < innerDense.innerLapBefore.p90Mm * 0.5);
  assert.ok(innerDense.normalLapAfter.p90Mm
    < innerDense.normalLapBefore.p90Mm * 0.5);
  assert.equal(innerDense.domeDispMaxMm, 0);
  assert.deepEqual(innerDense.apexAfter,
    innerDense.apexBefore);
  assert.equal(innerDense.valleyAfterZ,
    innerDense.valleyBeforeZ);
  assert.ok(innerDense.dispMaxMm <= innerDense.capMm);
  assert.equal(innerDense.boundaryAfter, 0);
  assert.equal(yaeba?.side, 'left');
  assert.equal(yaeba?.morphFollow, 'upperTeeth');
  assert.ok(yaeba.tipY < 0.985);
  assert.ok(yaeba.addedVerts > 20 && yaeba.addedVerts < 120);
  assert.ok(yaeba.addedTris > 50);
  // Yaeba moved a little inward (2026-12-23 user
  // feedback, scripts/move-felis-yaeba-inward.py):
  // centre x 0.0082 -> 0.0060, 0.5mm forward along
  // the lip curve, morph follow unchanged. Then a
  // little more inward (same day follow-up,
  // scripts/move-felis-yaeba-inward-more.py):
  // centre x 0.0060 -> 0.0044, 0.4mm more forward.
  assert.equal(yaeba.centreX, 0.0044);
  assert.ok(yaeba.movedInwardMm > 3 && yaeba.movedInwardMm < 5);
  assert.ok(yaeba.movedInwardMoreMm > 1
    && yaeba.movedInwardMoreMm < 3);
  // Face + hair + cat ears scaled as one set x1.05 about
  // the chin/neck junction (2026-12-23 user feedback,
  // scripts/scale-felis-head-set.py): proportions between
  // face, hair and ears unchanged, chin stays at the neck,
  // morph deltas scaled with the head.
  assert.equal(base.gltf.extras?.headSetScaled?.scale, 1.05);
  assert.deepEqual(base.gltf.extras?.headSetScaled?.meshes,
    ['Body', 'Hair.001', 'Ear.001', 'Hairpin']);
  assert.ok(base.gltf.extras?.headSetScaled?.bounds?.['Ear.001']
    ?.[1]?.[1] > 1.15);
  // Pink marks softened to the skin/pink midpoint
  // (2026-12-23 user request,
  // scripts/soften-felis-pink-marks.py): breast-tip
  // dots and crotch line blended halfway back to skin.
  const pinkSoft = base.gltf.extras?.pinkMarksSoftened;
  assert.equal(pinkSoft?.blendToSkin, 0.5);
  assert.deepEqual(pinkSoft?.skin, [254, 195, 177]);
  for (let i = 0; i < 3; i++) {
    for (let c = 0; c < 3; c++) {
      const mid = (pinkSoft.centresBefore[i][c]
        + pinkSoft.skin[c]) / 2;
      assert.ok(Math.abs(pinkSoft.centresAfter[i][c] - mid) <= 6,
        `pink centre ${i} channel ${c}`);
    }
  }
  // Cheek blush softened to the skin/pink midpoint and
  // hair + cat ears lowered a little (2026-12-23 user
  // requests, scripts/soften-cheek-lower-hair-ears.py):
  // blush centres blended halfway back to face skin,
  // Hair.001 / Ear.001 / Hairpin translated down 5mm.
  const cheekHair = base.gltf.extras
    ?.cheekSoftenedHairEarsLowered;
  assert.equal(cheekHair?.blendToSkin, 0.5);
  assert.deepEqual(cheekHair?.skin, [255, 238, 224]);
  for (let i = 0; i < 2; i++) {
    for (let c = 0; c < 3; c++) {
      const mid = (cheekHair.centresBefore[i][c]
        + cheekHair.skin[c]) / 2;
      assert.ok(Math.abs(cheekHair.centresAfter[i][c] - mid) <= 6,
        `cheek centre ${i} channel ${c}`);
    }
  }
  assert.equal(cheekHair?.downMm, 5);
  assert.deepEqual(cheekHair?.meshes,
    ['Hair.001', 'Ear.001', 'Hairpin']);
  assert.ok(cheekHair.bounds['Ear.001'][1][1] < 1.156);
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
  // Hair colour restored (2026-12-23 user correction,
  // scripts/revert-felis-hair-strand-tint.py): the gold
  // recolour was a mistaken instruction, so the original
  // pale peachy blonde texture/factor (median about
  // 254,189,127) is back. Only the single white strands
  // changed, to the midpoint between white and the hair
  // colour (about 254,222,191).
  assert.deepEqual(
    hair.pbrMetallicRoughness.baseColorFactor, [1.0, 0.88, 0.62, 1]);
  assert.equal(gltf.extras?.hairGold, undefined);
  assert.deepEqual(
    gltf.extras?.hairColourRestored?.hairMedianRgb,
    [254, 189, 127]);
  assert.deepEqual(
    gltf.extras?.hairColourRestored?.strandRgb,
    [254, 222, 191]);
  const whiteStrand = gltf.materials.find((m) => m.name === 'WhiteStrand');
  assert.deepEqual(
    whiteStrand.pbrMetallicRoughness.baseColorFactor,
    [0.9961, 0.8706, 0.749, 1]);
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
  // per scene (joy 1.0 .. anger -0.5 pout, resting 0.5;
  // the runtime cap keeps even joy natural).
  assert.ok(body.extras.targetNames.includes('smile'));
  for (const marker of [/aSmile/, /uSmile/, /setSmile\(value\)/,
    /smile: 1\.0/, /smile: -0\.5/, /smile: -0\.35/,
    /FELIS_SMILE_BASE = 0\.5/,
    /lerp\(smileTarget, 0\.25, s\.sleepy\)/,
    /0\.08 \* s\.talkEnergy/]) {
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
  // Sleep styles blend and reposition while asleep; she
  // never turns her back in any pose.
  for (const marker of [/SLEEP_STYLE_POSES/, /STAND_STYLE_POSES/,
    /SIT_STYLE_POSES/, /LIE_STYLE_POSES/, /pickStyle/,
    /nextSleepShiftAt/, /sleepStirT/,
    /never turns her back/]) {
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
  // Hands must not sink into her body either (2026-12-22
  // re-audit on the skinned mesh): a body-clearance guard
  // after every layer carries front-folded forearms in
  // front of her belly/thighs, flares elbows, routes
  // hands-behind outside her hips, and the tail segment
  // rotations are low-passed so they cannot buzz.
  for (const marker of [/clearArm/, /foldK/, /behindK/, /soloL/,
    /tailLag/]) {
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
  for (const marker of [/glossOfMaterial/, /uGloss/, /uHairBand/,
    /uPinkGloss/]) {
    assert.match(felis3dJs, marker);
  }
  // Skin gloss roughly halved (too glossy / vinyl), then
  // overall gloss down another ~30% under the two-lamp rig.
  // 2026-12-23: body tone matched to the face and pink
  // gloss added here and there on skin (user request), so
  // skin spec/rim/sheen rose again and pinkGloss (6th
  // element) is 1 on body skin, faint on the face, and 0
  // on hair/cloth so only skin glows pink.
  assert.match(felis3dJs,
    /rinneskin\|skin.*\[0\.09, 28, 0\.16, 0\.07, 0, 1\]/);
  assert.match(felis3dJs,
    /body\|face.*\[0\.13, 48, 0\.15, 0\.05, 0, 0\.45\]/);
  assert.match(felis3dJs, /hair\|ear\|tail.*0\.14, 0\]/);
  assert.equal(gltf.extras?.bodySkinMatchedToFace, true);
  const skin = gltf.nodes.find((n) => n.name === 'Skin');
  const skinPrim = gltf.meshes[skin.mesh].primitives[0];
  assert.ok(skinPrim.attributes.COLOR_0 !== undefined,
    'skin carries baked AO');
  assert.equal(gltf.extras?.rinneBody, true);
});

test('a tap anywhere turns her gaze toward that spot', () => {
  // Face at screen centre-ish on a 1920x1280 tablet.
  const face = [960, 384, 1920, 1280];
  assert.deepEqual(gazeTargetForPoint(960, 384, ...face),
    { x: 0, y: 0 }); // tap on her face: centre
  assert.equal(gazeTargetForPoint(0, 384, ...face).x, -1);
  assert.equal(gazeTargetForPoint(1920, 384, ...face).x, 1);
  assert.ok(gazeTargetForPoint(960, 0, ...face).y < -0.5);
  assert.equal(gazeTargetForPoint(960, 1280, ...face).y, 1);
  const corner = gazeTargetForPoint(1920, 0, ...face);
  assert.equal(corner.x, 1);
  assert.ok(corner.y < -0.5);
  // Wiring: pointerdown anywhere looks, without consuming
  // the tap (buttons / tickle click still fire).
  assert.match(felisJs, /addEventListener\('pointerdown'/);
  assert.match(felisJs, /lookAtPointer\(event, 6000\)/);
  assert.doesNotMatch(felisJs,
    /pointerdown'[\s\S]{0,200}preventDefault/);
});

test('tickle zones follow the tapped body part', () => {
  assert.deepEqual(tickleZone(0.5, 0.08), { zone: 'head', side: 1 });
  assert.deepEqual(tickleZone(0.44, 0.24), { zone: 'cheek', side: -1 });
  assert.deepEqual(tickleZone(0.72, 0.36), { zone: 'armpit', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.55), { zone: 'belly', side: 1 });
  assert.deepEqual(tickleZone(0.66, 0.08), { zone: 'ear', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.34), { zone: 'neck', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.8), { zone: 'side', side: 1 });
  assert.deepEqual(tickleZone(0.6, 0.8), { zone: 'tail', side: 1 });
  assert.deepEqual(tickleZone(0.2, 0.8), { zone: 'hand', side: -1 });
});

test('touch report names the place, reply must not', () => {
  // The place goes in on our side (injection + chat),
  // but her response must not mention or explain where
  // she was touched; the bridge adds that instruction
  // to the injected text (2026-12-22).
  assert.equal(touchPart(0.5, 0.05), '頭のてっぺん');
  assert.equal(touchPart(0.58, 0.10), '頭の右側');
  assert.equal(touchPart(0.5, 0.17), 'おでこ');
  assert.equal(touchPart(0.34, 0.05), '左の猫耳');
  assert.equal(touchPart(0.5, 0.40), '胸');
  assert.equal(touchPart(0.5, 0.60), 'お腹');
  assert.match(felisJs, /part: touchPart\(tapX, tapY\), action/);
  assert.match(felisJs, /reportTouch\(x, y, action\)/);
  // 5s cooldown only: consecutive petting still reacts.
  assert.match(felisJs, /now - lastTouchReport < 5_000/);
  // Petting reaction runs at half strength.
  assert.match(felis3dJs, /bump\(s\.tickleT, 0, 1\.1\) \* 0\.5/);
});


test('phantom touches never report as petting', () => {
  const base = {
    pointerType: 'touch', isTrusted: true,
    startOnBody: true, endOnBody: true,
    travelPx: 80, durationMs: 400,
  };
  assert.equal(touchGesture(base), '撫でた');
  assert.equal(touchGesture(
    { ...base, travelPx: 4, durationMs: 200 }), '触った');
  // Mouse / synthetic verification taps are not touching.
  assert.equal(touchGesture(
    { ...base, pointerType: 'mouse' }), null);
  assert.equal(touchGesture(
    { ...base, isTrusted: false }), null);
  // A drag that started off her, or ended off her, is not
  // petting even if it crosses her body.
  assert.equal(touchGesture(
    { ...base, startOnBody: false }), null);
  assert.equal(touchGesture(
    { ...base, endOnBody: false }), null);
  // A stale pointerdown cannot pair with a late pointerup.
  assert.equal(touchGesture(
    { ...base, durationMs: 30_000 }), null);
  // No dead zone: short strokes and slow presses on her
  // body still count (2026-12-22 no-reaction fix).
  assert.equal(touchGesture(
    { ...base, travelPx: 4, durationMs: 2_000 }), '触った');
  assert.equal(touchGesture(
    { ...base, travelPx: 25 }), '撫でた');
  // Wiring: reports come from the gated pointerup path,
  // matched by pointerId and cleared on cancel; the
  // click handler must not report (mouse/synthetic).
  assert.match(felisJs, /strokeStart\.id !== event\.pointerId/);
  assert.match(felisJs, /pointercancel/);
  assert.doesNotMatch(felisJs,
    /addEventListener\('click'[\s\S]{0,900}reportTouch\(/);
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

test('touch pets her and never rotates her', async () => {
  const { FELIS_DRAG, felisTickleZone } =
    await import('../public/felis3d.js');
  assert.deepEqual(Object.keys(FELIS_DRAG), ['petTravelPx']);
  assert.deepEqual(felisTickleZone(0.5, 0.08),
    { zone: 'head', side: 1 });
  assert.deepEqual(felisTickleZone(0.72, 0.36),
    { zone: 'armpit', side: 1 });
  const src = await readFile(
    new URL('../public/felis3d.js', import.meta.url), 'utf8');
  assert.match(src, /drag\.petted/);
  assert.doesNotMatch(src, /drag\.rotating|yawPerPx/);
});

test('panel play reaches, traces, presses and withdraws', async () => {
  const { felisPanelPlay, FELIS_PANEL_PLAY_SECONDS } =
    await import('../public/felis3d.js');
  assert.equal(FELIS_PANEL_PLAY_SECONDS, 5.4);
  // Starts and ends withdrawn, fully reached mid-play.
  assert.equal(felisPanelPlay(0).reach, 0);
  assert.ok(felisPanelPlay(2.6).reach > 0.99);
  assert.ok(felisPanelPlay(5.4).reach < 1e-9);
  // The trace actually moves in a circle while playing.
  const a = felisPanelPlay(1.8);
  const b = felisPanelPlay(3.2);
  assert.ok(Math.hypot(a.traceX - b.traceX,
    a.traceY - b.traceY) > 0.8);
  // Two presses, none while reaching or withdrawing.
  assert.ok(felisPanelPlay(1.9).press > 0.9);
  assert.ok(felisPanelPlay(3.2).press > 0.9);
  assert.equal(felisPanelPlay(0.4).press, 0);
  assert.ok(felisPanelPlay(5.0).press < 1e-9);
  // Wiring: stage slides toward the panel, it lights up.
  assert.match(felisJs, /panel-play-left/);
  assert.match(css, /body\.panel-play-left #chatCard/);
  assert.match(css, /body\.panel-play-right #weatherCard/);
});

test('physio sway separates pelvis, CoM and force timing', async () => {
  const { felisPhysioSway, felisSpineBend } =
    await import('../public/felis3d.js');
  // Pelvis still, head/chest/arm mass moves the CoM.
  const upper = felisPhysioSway({ t: 0, shift: 0, headX: 1,
    chestLean: 1, armAsym: 1 });
  assert.equal(upper.pelvisX, 0);
  assert.ok(upper.comX > 0.02);
  // Pelvis shift alone only partly moves the CoM.
  const pelvis = felisPhysioSway({ t: 0, shift: 1 });
  assert.ok(pelvis.comX < pelvis.pelvisX);
  assert.ok(pelvis.comX > pelvis.pelvisX * 0.5);
  // Counter-roll is distributed, neck takes a minority.
  const sway = felisPhysioSway({ t: 3, shift: 0.5 });
  const total = sway.roll.spine + sway.roll.chest
    + sway.roll.neck + sway.roll.head;
  assert.ok(Math.abs(total + sway.pelvisTilt * 0.62) < 1e-9);
  assert.ok(Math.abs(sway.roll.neck) < Math.abs(sway.roll.chest));
  assert.ok(Math.abs(sway.roll.head) < Math.abs(sway.roll.spine));
  // CoM dip, knee load and GRF peak at different phases.
  const peak = (key, sign = 1) => {
    let best = -Infinity;
    let at = 0;
    for (let t = 0; t < 30; t += 0.02) {
      const v = sign * felisPhysioSway({ t })[key];
      if (v > best) { best = v; at = t; }
    }
    return at;
  };
  const dipAt = peak('comDip', -1);
  const kneeAt = peak('kneeLoad');
  const grfAt = peak('grf');
  assert.ok(Math.abs(dipAt - kneeAt) > 0.8, `${dipAt} ${kneeAt}`);
  assert.ok(Math.abs(kneeAt - grfAt) > 0.8, `${kneeAt} ${grfAt}`);
  // Spine bend shares over segments; lumbar never over-arches.
  const bend = felisSpineBend(0.3);
  assert.ok(Math.abs(bend.spine + bend.chest - 0.3) < 1e-9);
  assert.ok(bend.chest > bend.spine);
  const arch = felisSpineBend(-0.4);
  assert.equal(arch.spine, -0.055);
  assert.ok(Math.abs(arch.spine + arch.chest + 0.4) < 1e-9);
  assert.ok(arch.neck > 0);
  // Wiring markers: girdle lead, accel-driven soft tissue.
  assert.match(felis3dJs, /felisPhysioSway\(/);
  assert.match(felis3dJs, /girdleL/);
  assert.match(felis3dJs, /headAccelX/);
  assert.match(felis3dJs, /s\.chestLag/);
  assert.match(felis3dJs, /s\.tailAccel/);
});

test('voice tone follows the feeling of the sentence', () => {
  assert.equal(voiceToneFor('今日は晴れだね。').emotion, 'neutral');
  assert.equal(voiceToneFor('今日は晴れだね。').speed, 1.3);
  assert.equal(voiceToneFor('やった、嬉しい！').emotion, 'joy');
  assert.equal(voiceToneFor('えへへ、照れるなあ。').emotion, 'shy');
  assert.equal(voiceToneFor('内緒だよ。').gain, 0.6);
  assert.equal(voiceToneFor('えっ、本当に？').emotion, 'surprised');
  assert.equal(voiceToneFor('無理しないで休んでね。').emotion, 'worried');
  assert.equal(voiceToneFor('おやすみ、眠いよ。').emotion, 'sleepy');
  // Sleepy is slower and lower than joy; every tone stays
  // inside the worker's intelligible clamps.
  const sleepy = voiceToneFor('おやすみ。');
  const joy = voiceToneFor('嬉しい！');
  assert.ok(sleepy.speed < joy.speed);
  assert.ok(sleepy.pitchShift < joy.pitchShift);
  assert.ok(sleepy.pitchRange < joy.pitchRange);
  for (const text of ['。', '嬉しい！', '眠い。', '内緒。']) {
    const tone = voiceToneFor(text);
    assert.ok(tone.speed >= 0.8 && tone.speed <= 1.6);
    assert.ok(Math.abs(tone.pitchShift) <= 0.15);
    assert.ok(tone.pitchRange >= 0.6 && tone.pitchRange <= 1.4);
  }
  // Worker forwards prosody instead of hardcoding it.
  assert.match(ttsWorkerJs, /pitchShift: clamp/);
  assert.match(ttsWorkerJs, /pitchRange: clamp/);
  assert.match(felisJs, /setExpression\?\.\(tone\.expression\)/);
});

test('completed sentences stream to realtime synthesis', () => {
  assert.deepEqual(completedSentences('こんにちは。今日は'),
    { sentences: ['こんにちは。'], rest: '今日は' });
  assert.deepEqual(completedSentences('まだ途中'),
    { sentences: [], rest: 'まだ途中' });
  assert.deepEqual(completedSentences('終わり', true),
    { sentences: ['終わり'], rest: '' });
  assert.deepEqual(
    completedSentences('一つ目！二つ目？三つ目').sentences,
    ['一つ目！', '二つ目？']);
});

test('occasional humming uses short original/traditional tunes, idle only', () => {
  assert.ok(HUM_TUNES.length >= 4);
  for (const tune of HUM_TUNES) {
    assert.ok(tune.length >= 8 && tune.length <= 16);
    for (const [midi, beats] of tune) {
      assert.ok(midi === 0 || (midi >= 69 && midi <= 84));
      assert.ok(beats > 0 && beats <= 2);
    }
  }
  const plan = humPlan(() => 0.5);
  assert.ok(plan.totalMs > 1200 && plan.totalMs < 6000);
  assert.ok(plan.notes.length >= 4 && plan.notes.length <= 8);
  assert.ok(plan.notes.every((n) => n.freq === 0
    || (n.freq > 300 && n.freq < 1200)));
  assert.equal(plan.notes[0].atMs, 0);
  // Sleep hours, calls, hidden pages and offline stay silent.
  const base = { hour: 22, state: 'idle', hidden: false, reduced: false };
  assert.equal(shouldHum(base), true);
  assert.equal(shouldHum({ ...base, hour: 13 }), false);
  assert.equal(shouldHum({ ...base, state: 'speaking' }), false);
  assert.equal(shouldHum({ ...base, state: 'listening' }), false);
  assert.equal(shouldHum({ ...base, state: 'offline' }), false);
  assert.equal(shouldHum({ ...base, hidden: true }), false);
  assert.equal(shouldHum({ ...base, reduced: true }), false);
  assert.equal(shouldHum({ ...base, present: false }), false);
  // Wiring: irregular timer, mic-gate notice, stop on call.
  assert.match(felisJs, /function humTick\(\)/);
  assert.match(felisJs, /type: 'speaking', active: true/);
  assert.match(felisJs, /if \(conversationState !== 'idle'\) stopHum\(\)/);
});

test('cute ear/tail sounds are throttled and idle-only', () => {
  const base = { hour: 22, state: 'idle', hidden: false,
    reduced: false, lastAt: 0, now: 100_000 };
  assert.equal(shouldCuteSound(base), true);
  assert.equal(shouldCuteSound({ ...base, now: 10_000 }), false);
  assert.equal(shouldCuteSound({ ...base, hour: 13 }), false);
  assert.equal(shouldCuteSound({ ...base, state: 'speaking' }), false);
  assert.match(felisJs, /function cuteSound\(kind\)/);
  assert.match(felisJs, /cuteSound\('tail'\)/);
  assert.match(felisJs, /type: 'env'/);
});

test('idle sneeze/cough/scratch motions', async () => {
  assert.equal(pickIdleMotion(() => 0.01), 'sneeze');
  assert.equal(pickIdleMotion(() => 0.30), 'cough');
  assert.equal(pickIdleMotion(() => 0.55), 'scratch-ear');
  assert.equal(pickIdleMotion(() => 0.99), 'scratch-body');
  const { felisSneezeCough, felisScratch } =
    await import('../public/felis3d.js');
  // Sneeze winds back, then bursts forward, eyes shut.
  assert.ok(felisSneezeCough(0.45).head < 0);
  assert.ok(felisSneezeCough(0.8).bend > 0.15);
  assert.ok(felisSneezeCough(0.8).lid > 0.8);
  assert.ok(Math.abs(felisSneezeCough(2.5).bend) < 1e-9);
  // Cough pulses smaller, hand covers mouth.
  assert.ok(felisSneezeCough(0.35, 'cough').bend > 0.05);
  assert.ok(felisSneezeCough(0.6, 'cough').cover > 0.8);
  // Scratch reaches, strokes both ways, withdraws.
  assert.equal(felisScratch(0).scratch, 0);
  assert.ok(felisScratch(1.2).scratch > 0.9);
  assert.equal(felisScratch(3.2).scratch, 0);
  assert.match(felisJs, /function idleMotionTick\(\)/);
  assert.match(felisJs, /はくしょん/);
});

test('outfit bar picks a lazy outfit layer over the base body', async () => {
  const { FELIS_OUTFITS, felisOutfitUrl, normalizeFelisOutfit } =
    await import('../public/felis3d.js');
  // Outfits fitted on the same skeleton; null means the
  // base body. BOOTH outfits are not bundled (licence
  // bars redistribution) and read from R2 paired-only.
  // The first CC0 four were removed 2026-12-23.
  assert.deepEqual(FELIS_OUTFITS.map((o) => o.id),
    ['winter',
     'wafuku', 'saint', 'kedaruge', 'bunny-a', 'bunny-b',
     'uchinoko', 'space', 'swimsuit', 'seifuku', 'lethal',
     'mono-seifuku', 'dress-blue', 'sailor-black']);
  assert.deepEqual(FELIS_OUTFITS.map((o) => o.url), [
    '/v1/outfit/winter',
    '/v1/outfit/wafuku', '/v1/outfit/saint',
    '/v1/outfit/kedaruge', '/v1/outfit/bunny-a',
    '/v1/outfit/bunny-b', '/v1/outfit/uchinoko',
    '/v1/outfit/space', '/v1/outfit/swimsuit',
    '/v1/outfit/seifuku', '/v1/outfit/lethal',
    '/v1/outfit/mono-seifuku',
    '/felis/outfit-dress-blue.glb',
    '/felis/outfit-sailor-black.glb',
  ]);
  assert.equal(felisOutfitUrl('maid-pink'), null);
  assert.equal(felisOutfitUrl('witch'), null);
  assert.equal(felisOutfitUrl('maid'), null);
  assert.equal(felisOutfitUrl('bogus'), null);
  assert.equal(normalizeFelisOutfit(null), null);
  assert.equal(normalizeFelisOutfit(''), null);
  assert.equal(normalizeFelisOutfit('base'), null);
  assert.equal(normalizeFelisOutfit('sailor-black'), 'sailor-black');
  assert.equal(normalizeFelisOutfit('sailor'), undefined);
  assert.equal(normalizeFelisOutfit('bogus'), undefined);
  assert.deepEqual(FELIS_OUTFIT_IDS,
    ['winter',
     'wafuku', 'saint', 'kedaruge', 'bunny-a', 'bunny-b',
     'uchinoko', 'space', 'swimsuit', 'seifuku', 'lethal',
     'mono-seifuku', 'dress-blue', 'sailor-black']);
  assert.equal(FELIS_OUTFIT_STORAGE_KEY, 'felis-outfit');
  assert.equal(normalizeOutfitChoice('mono-seifuku'), 'mono-seifuku');
  assert.equal(normalizeOutfitChoice('miko'), null);
  // Removed outfits saved in localStorage fall back to
  // the base body (2026-12-23 white witch / pink maid).
  assert.equal(normalizeOutfitChoice('witch'), null);
  assert.equal(normalizeOutfitChoice('maid-pink'), null);
  assert.equal(normalizeOutfitChoice(''), null);
  assert.equal(normalizeOutfitChoice('bogus'), null);
  assert.equal(normalizeOutfitChoice(null), null);
  // Buttons at the bottom: base body plus the outfits,
  // in order, with pressed state for the pick.
  const bar = html.match(/<nav id="outfitBar"[\s\S]*?<\/nav>/)[0];
  const buttons = [...bar.matchAll(
    /data-outfit="([^"]*)" aria-pressed="(\w+)">([^<]+)</g)]
    .map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(buttons, [
    ['', 'true', '素体'],
    ['winter', 'false', '冬服'],
    ['wafuku', 'false', '和服'],
    ['saint', 'false', '聖女'],
    ['kedaruge', 'false', '気だるげ'],
    ['bunny-a', 'false', 'バニーA'],
    ['bunny-b', 'false', 'バニーB'],
    ['uchinoko', 'false', 'うちの子'],
    ['space', 'false', '宇宙'],
    ['swimsuit', 'false', '水着'],
    ['seifuku', 'false', '制服'],
    ['lethal', 'false', 'リーサル'],
    ['mono-seifuku', 'false', 'モノクロ制服'],
    ['dress-blue', 'false', '青ドレス'],
    ['sailor-black', 'false', '黒セーラー'],
  ]);
  // Glass pill centred on the bottom edge, width capped
  // so it never reaches the reload button's corner;
  // hidden in the Tauri widget windows and while pairing.
  const barCss = css.match(/#outfitBar \{([^}]*)\}/)[1];
  assert.match(barCss, /position: fixed/);
  assert.match(barCss, /left: 50%/);
  assert.match(barCss, /bottom: \.8rem/);
  assert.match(barCss, /max-width: calc\(100vw - 9rem\)/);
  // Horizontally scrollable at natural button width, so
  // every outfit is reachable (2026-12-23).
  assert.match(barCss, /overflow-x: auto/);
  assert.match(css, /#outfitBar button \{[^}]*flex: 0 0 auto/);
  assert.match(felisJs, /scrollIntoView\(\{ block: 'nearest', inline: 'center' \}\)/);
  assert.match(barCss, /backdrop-filter: blur/);
  assert.match(css,
    /#outfitBar button\[aria-pressed="true"\] \{/);
  assert.match(css,
    /body:has\(#pairing:not\(\[hidden\]\)\) #outfitBar/);
  // Wiring: the pick persists in localStorage, restores
  // once the 3D figure is ready, and a failed load rolls
  // a fresh pick back to what she is wearing.
  assert.match(felisJs, /localStorage\.getItem\(FELIS_OUTFIT_STORAGE_KEY\)/);
  assert.match(felisJs, /localStorage\.setItem\(FELIS_OUTFIT_STORAGE_KEY, id\)/);
  assert.match(felisJs, /felis3d\.setOutfit\(id\)/);
  assert.match(felisJs, /applyOutfit\(outfitChoice, \{ instant: true \}\)/);
  assert.match(felisJs, /revertTo: outfitChoice/);
  assert.doesNotMatch(felisJs, /fetch\(/);
  // Bust: enlarged on the base body, morph back to the
  // original size while an outfit is worn.
  assert.match(felis3dJs, /bustOriginal/);
  assert.match(felis3dJs, /outfitId \? 1 : 0/);
  // Renderer: lazy fetch per outfit, cached for the
  // session, failures evicted for a later retry, drawn
  // over the base body with its own inverse-bind
  // matrices on the shared animated joint worlds. Joint
  // slots follow jointNames so a body-only outfit skin
  // still lands on the right bones.
  assert.match(felis3dJs, /fetch\(felisOutfitUrl\(id\), \{/);
  assert.match(felis3dJs, /outfitCache/);
  assert.match(felis3dJs, /outfitCache\.delete\(id\)/);
  assert.match(felis3dJs,
    /visibleItems = \[\.\.\.drawItems, \.\.\.outfitItems\]/);
  assert.match(felis3dJs, /uploadJoints\(item\.skin\)/);
  assert.match(felis3dJs, /skin\.slots\[i\]/);
  assert.match(felis3dJs, /getOutfit\(\) \{ return outfitId; \}/);
  // Dangling mesh refs on base-body part nodes in later
  // BOOTH outfit GLBs must not throw the whole load away
  // (wafuku onward looked unresponsive, 2026-12-23).
  assert.match(felis3dJs,
    /node\.mesh !== undefined && source\.meshes\[node\.mesh\]/);
  assert.match(felis3dJs, /seenOutfitMeshes/);
  // MASK cutout cloth renders opaque: mip averaging with
  // the PNG atlas's transparent unused regions pulled
  // sampled alpha under 1 and every later BOOTH outfit
  // blended see-through (2026-12-23). BLEND lenses keep
  // their alpha.
  assert.match(felis3dJs,
    /base\.rgb \/= max\(base\.a, 0\.35\);\s+base\.a = 1\.0;/);
  // BLEND cloth with an opaque factor (winter outfit:
  // every material BLEND alpha 1) becomes MASK cutout
  // on outfit layers only, so it writes depth and the
  // back panels stop X-raying through the front; low-
  // alpha lenses stay BLEND (2026-12-23 see-through fix).
  const { opaqueOutfitMaterial } =
    await import('../public/felis3d.js');
  const cloth = opaqueOutfitMaterial({
    name: 'winter-coat', alphaBlend: true,
    alphaTest: false, color: [1, 1, 1, 1],
  });
  assert.equal(cloth.alphaBlend, false);
  assert.equal(cloth.alphaTest, true);
  assert.equal(cloth.alphaCutoff, 0.45);
  const lens = { name: 'lens', alphaBlend: true,
    alphaTest: false, color: [0.85, 0.92, 1, 0.28] };
  assert.equal(opaqueOutfitMaterial(lens), lens);
  assert.match(felis3dJs,
    /registerNames\s*\? prim\.material : opaqueOutfitMaterial/);
  assert.match(felis3dJs, /uAlphaTest > 0\.0 && base\.a < uAlphaTest/);
  // Random outfit changes: walk off-screen, swap,
  // walk back; gated out of sleep hours / calls / away.
  assert.deepEqual(FELIS_OUTFIT_CHANGE_MS,
    [5 * 60_000, 10 * 60_000]);
  assert.notEqual(pickRandomOutfit('winter', () => 0), 'winter');
  assert.equal(pickRandomOutfit(null, () => 0), 'winter');
  assert.equal(shouldChangeOutfit({ hour: 9, state: 'idle',
    hidden: false, reduced: false }), true);
  assert.equal(shouldChangeOutfit({ hour: 13, state: 'idle',
    hidden: false, reduced: false }), false);
  assert.equal(shouldChangeOutfit({ hour: 9, state: 'speaking',
    hidden: false, reduced: false }), false);
  assert.equal(shouldChangeOutfit({ hour: 9, state: 'idle',
    hidden: false, reduced: false, present: false }), false);
  assert.match(felisJs, /async function walkOutfitChange/);
  assert.match(felisJs, /pickRandomOutfit\(outfitChoice\)/);
  assert.match(felisJs, /scheduleOutfitChange\(\);/);
  assert.doesNotMatch(felis3dJs, /https?:\/\//);
});

test('local ASR gate: only three-plus characters are sent', () => {
  assert.equal(utteranceToSend(''), null);
  assert.equal(utteranceToSend('うん'), null);
  assert.equal(utteranceToSend('はい。'), null);
  assert.equal(utteranceToSend('Help'), null);
  assert.equal(utteranceToSend('ただいま'), 'ただいま');
  assert.equal(utteranceToSend(' 今日は暑いね。 '), '今日は暑いね。');
  assert.equal(utteranceToSend(null), null);
});

test('voice choice: chibi default plus irodori female voices', () => {
  assert.equal(FELIS_VOICE_CHOICES[0].id, 'chibi');
  assert.equal(FELIS_VOICE_CHOICES.length, 11);
  for (const c of 'abcdefghij') {
    assert.equal(normalizeVoiceChoice(`felis-${c}`), `felis-${c}`);
    assert.match(html, new RegExp(`value="felis-${c}"`));
  }
  assert.equal(normalizeVoiceChoice('felis-z'), 'chibi');
  assert.equal(normalizeVoiceChoice(null), 'chibi');
  assert.match(html, /id="voiceChoiceSelect"/);
  // Irodori goes through the bridge; chibi stays the fallback.
  assert.match(felisJs, /type: 'tts', id, voice: voiceChoice, text/);
  assert.match(felisJs, /decodeAudioData\(wav\)/);
  assert.match(felisJs, /felisVoiceChoice/);
});
