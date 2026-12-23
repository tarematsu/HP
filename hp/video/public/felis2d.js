// Front-facing 2D Felis for the HomePanel Web panel,
// rigged with Iki (MIT, @ikijs/engine 0.14.0 vendored as
// /felis/iki-engine.mjs) following the 2026-12-23 manual:
// role-named full-canvas transparent PNG layers from
// See-through decomposition of the Muse avatar bust-up
// (768px source: face painted under the bangs, separate
// iris/lash/brow/mouth; ears+ribbon ride hair_front,
// ponytail rides hair_back, neck merged into body),
// imported by build-felis-seethrough-layers.py and
// auto-rigged by @ikijs/mcp auto_rig_from_layers into
// /felis/felis.iki (32 parameters, hair spring physics,
// 11 expressions, motions; folds none over 2303 poses).
// Rebuild: scripts/build-felis-seethrough-layers.py
// (layer composition + expression patch) then the MCP
// auto_rig step it prints. IkiMotion drives idle blink /
// breath / gaze-with-head-follow, expressions, motions
// and hair physics last, per the manual's frame order;
// felis.js owns behaviour and drives this state API
// (mouth, gaze, expression, gesture, tickle, moving).
// Same-origin assets only; D1 untouched. If WebGL2 or
// the model fetch fails, the flat composite sprite is
// drawn on a 2D context instead so she never vanishes.
import { IkiPlayer, IkiMotion } from './felis/iki-engine.mjs';

export const FELIS2D_MODEL = '/felis/felis.iki';
export const FELIS2D_TURN_DEG = 30;
export const FELIS2D_RENDER_SCALE = 2.5;
// The canvas is wider than the stage (panel.css keeps
// this in sync: width 150%, left -25%), like the 3D
// canvas, so the ponytail reaching the model canvas's
// right edge is not cut off by the stage box. Same
// height and figure size, wider horizontal field.
export const FELIS2D_CANVAS_WIDEN = 1.5;
export const FELIS2D_FRAME_MS = 1000 / 60;
// felis.js expression/scene names -> Iki expression ids
// (11 declared in the model: the auto-rig 7 plus shy,
// wink, sleep, tsun patched in by build-felis-iki.py).
export const FELIS2D_EXPRESSIONS = {
  joy: 'laugh', smile: 'smile', shy: 'shy',
  surprised: 'surprised', worried: 'nervous',
  sorrow: 'sad', sleepy: 'sleep', thinking: 'relieved',
  anger: 'angry', wink: 'wink', tsun: 'tsun',
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const FELIS2D_PARTS = [
  'hair_back', 'arm_R', 'arm_L', 'body', 'face', 'brow_R', 'brow_L', 'eye_R', 'eye_L', 'iris_R', 'iris_L', 'lash_R', 'lash_L', 'nose', 'mouth', 'hair_front',
];

// Poses felis.js can ask for; stretch/wave are gestures
// layered over whichever pose she is in.
export const FELIS2D_POSES = ['stand'];
export const FELIS2D_GESTURES = ['stretch', 'wave'];

// Layer placement in normalized sprite coordinates:
// [name, x, y, w, h, jointX, jointY], back to front.
// Mirrors public/felis/layers/manifest.json.
export const FELIS2D_SPRITE = '/felis/felis-layered.png';
export const FELIS2D_VIEWS = { front: FELIS2D_SPRITE };
export const FELIS2D_LAYERS = [
  ['hair_back', 0.1875, 0.0312, 0.8125, 0.4775, 0.5938, 0.0312],
  ['arm_R', 0.1123, 0.2598, 0.2666, 0.249, 0.2456, 0.2598],
  ['arm_L', 0.5293, 0.2651, 0.2197, 0.2437, 0.6392, 0.2651],
  ['body', 0.1533, 0.207, 0.5967, 0.3018, 0.4517, 0.207],
  ['face', 0.3047, 0.1084, 0.2451, 0.1377, 0.4272, 0.1084],
  ['brow_R', 0.334, 0.1587, 0.0498, 0.0103, 0.3589, 0.1587],
  ['brow_L', 0.4395, 0.1475, 0.0674, 0.0059, 0.4731, 0.1475],
  ['eye_R', 0.3516, 0.1841, 0.0459, 0.0166, 0.3745, 0.1841],
  ['eye_L', 0.46, 0.1709, 0.0557, 0.0171, 0.4878, 0.1709],
  ['iris_R', 0.3633, 0.1836, 0.0342, 0.0161, 0.3804, 0.1836],
  ['iris_L', 0.4707, 0.1699, 0.0361, 0.0181, 0.4888, 0.1699],
  ['lash_R', 0.3213, 0.1733, 0.0762, 0.0298, 0.3594, 0.1733],
  ['lash_L', 0.4492, 0.1606, 0.085, 0.0288, 0.4917, 0.1606],
  ['nose', 0.4111, 0.1987, 0.0137, 0.0117, 0.418, 0.1987],
  ['mouth', 0.4072, 0.208, 0.0576, 0.0264, 0.436, 0.208],
  ['hair_front', 0.2236, 0.019, 0.4863, 0.2915, 0.4668, 0.019],
];
export function createFelis2D(canvas) {
  if (!canvas) return null;
  const s = {
    enabled: false, reduced: false, mouth: 0, mouthTarget: 0,
    talking: false, listening: false, moving: 0,
    expression: null, scene: null, sceneUntil: 0,
    gazeX: 0, gazeY: 0, gazeUntil: 0, tickleUntil: 0,
    ready: false, failed: false,
  };
  let player = null;
  let motion = null;
  let raf = 0;
  let lastBlink = 0;
  // Manual 5.6 bust springs + wind lag spring.
  const bustX = { x: 0, v: 0 };
  const bustY = { x: 0, v: 0 };
  const windLag = { x: 0, v: 0 };
  let lastFrame = 0;
  let prevBodyY = 0;
  const spring = (st, target, omega, zeta, dt) => {
    const a = omega * omega * (target - st.x)
      - 2 * zeta * omega * st.v;
    st.v += a * dt;
    st.x += st.v * dt;
    return st.x;
  };

  // Flat-composite fallback (2D context) if WebGL2/model
  // load fails; only reachable before a WebGL context
  // exists, since a canvas keeps its first context type.
  function drawFlat() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const scale = canvas.height / (2048 * 0.60);
      const w = 1024 * scale;
      ctx.drawImage(img, (canvas.width - w) / 2 + 64 * scale, 0, w, 2048 * scale);
    };
    img.src = FELIS2D_SPRITE;
  }

  async function init() {
    try {
      player = new IkiPlayer(canvas);
      const res = await fetch(FELIS2D_MODEL);
      if (!res.ok) throw new Error(`model ${res.status}`);
      const model = await res.json();
      const loaded = await player.load(model);
      if (loaded.failedTextures?.length) throw new Error('texture');
      motion = new IkiMotion(model,
        (id) => player.getParameter(id),
        (id, v) => player.setParameter(id, v));
      // Upper-body framing: top 60% of the 1024x2048 model
      // canvas (centre y-up). The widened canvas aspect
      // gives viewW ~1260 model px, so the whole figure
      // (hair left edge x64 to ponytail tip x1024) fits
      // with margin on both sides; centre x -32 keeps
      // her face near the stage centre.
      const viewH = 2048 * 0.60;
      const viewW = viewH * (canvas.width / canvas.height);
      player.setView({ x: -32, y: 1024 - viewH / 2, width: viewW, height: viewH });
      s.ready = true;
      if (s.enabled) start();
    } catch {
      s.failed = true;
      player = null;
      drawFlat();
    }
  }

  function frame(now) {
    raf = 0;
    if (!s.enabled || !s.ready) return;
    // Frame order (manual 5.1): motion composition, then
    // physics inside IkiMotion last, then host overrides
    // (mouth, gaze hold, moving swing) after update().
    motion.update(now);
    const t = now / 1000;
    const dt = lastFrame
      ? clamp((now - lastFrame) / 1000, 0.001, 0.05)
      : 1 / 60;
    lastFrame = now;
    // Idle trunk sway (manual 5.1) added after motion.
    const bodyX = player.getParameter('ParamBodyAngleX')
      + 2.0 * Math.sin(2 * Math.PI * t / 15.5345);
    player.setParameter('ParamBodyAngleX', bodyX);
    // Bust driver (manual 5.6): springs chase body
    // angle / vertical velocity, lagging the trunk.
    const bodyY = player.getParameter('ParamBodyAngleY');
    const viewVel = (bodyY - prevBodyY) / dt / 60;
    prevBodyY = bodyY;
    player.setParameter('ParamBustX', clamp(spring(
      bustX, clamp(-bodyX * 0.09, -1, 1), 8.5, 0.5, dt),
    -1, 1));
    player.setParameter('ParamBustY', clamp(spring(
      bustY, clamp(-viewVel * 1.5 - bodyY * 0.02, -1, 1),
      10.5, 0.45, dt), -1, 1));
    // Wind driver (manual 5.6): slow gust + flutter on
    // hair sway, added after physics has written them.
    const gust = clamp(0.42 + 0.30 * Math.sin(0.131 * t + 1.3)
      + 0.22 * Math.sin(0.047 * t)
      + 0.14 * Math.sin(0.53 * t), 0, 1);
    // Manual wind is a toggle, default off; here it is
    // an occasional breeze, so only gusts above the
    // midpoint drive the hair, at manual amplitudes.
    const breeze = clamp((gust - 0.5) * 1.6, 0, 1);
    const lagGust = spring(windLag, breeze, 1.4, 0.95, dt);
    const flutter = Math.sin(2 * Math.PI * 2.7 * t) * 0.55 * breeze
      + Math.sin(2 * Math.PI * 4.1 * t) * 0.22 * breeze;
    player.setParameter('ParamHairSwayX',
      player.getParameter('ParamHairSwayX')
      + 7 * breeze + flutter);
    player.setParameter('ParamHairBackSway',
      player.getParameter('ParamHairBackSway')
      + 5.5 * lagGust);
    player.setParameter('ParamHairSwayZ',
      player.getParameter('ParamHairSwayZ')
      + 1.4 * Math.sin(0.23 * t) * breeze);
    s.mouth += (s.mouthTarget - s.mouth) * 0.55;
    player.setParameter('ParamMouthOpenY',
      s.talking || s.mouth > 0.02 ? clamp(s.mouth, 0, 1) : 0);
    if (now < s.gazeUntil) motion.setGazeTarget(s.gazeX, -s.gazeY);
    if (s.moving) {
      const swing = Math.sin(t * 7) * 14;
      player.setParameter('ParamBodyAngleZ', Math.sin(t * 7) * 2.2);
    }
    if (s.listening) player.setParameter('ParamAngleZ',
      player.getParameter('ParamAngleZ') + 3);
    if (s.scene && t > s.sceneUntil) {
      s.scene = null;
      if (!s.expression) motion.stopExpression();
    }
    if (s.reduced) return;
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (!s.ready || raf) return;
    player.start();
    raf = requestAnimationFrame(frame);
  }
  init();

  const playExpr = (name) => {
    const id = FELIS2D_EXPRESSIONS[name];
    if (id && motion) motion.playExpression(id);
  };
  return {
    setEnabled(enabled) {
      s.enabled = enabled;
      if (enabled) start();
      else {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        player?.stop();
      }
    },
    setReduced(reduced) {
      s.reduced = reduced;
      if (s.enabled && !reduced) start();
      else if (s.ready) frame(performance.now());
    },
    setMouth(level) { s.mouthTarget = clamp(level, 0, 1); },
    blink() {
      // IdleMotion blinks on its own; an explicit blink
      // request closes the eyes briefly via expression-
      // free override on the next frames.
      const now = performance.now();
      if (now - lastBlink < 300 || !s.ready) return;
      lastBlink = now;
      player.setParameter('ParamEyeLOpen', 0);
      player.setParameter('ParamEyeROpen', 0);
    },
    gaze(x, y = 0) {
      s.gazeX = clamp(x, -1, 1);
      s.gazeY = clamp(y, -1, 1);
      s.gazeUntil = performance.now() + 2600;
      if (motion) motion.setGazeTarget(s.gazeX, -s.gazeY);
    },
    setMoving(dir = 0) { s.moving = dir ? Math.sign(dir) : 0; },
    setPose(pose) { pose = 'stand'; void pose; },
    gesture(name) {
      if (s.reduced || !motion) return;
      if (name === 'wave') motion.playMotion('Bounce', 0);
      else if (name === 'stretch') motion.playMotion('Tilt', 0);
    },
    setTalking(talking) { s.talking = talking; },
    setListening(listening) { s.listening = listening; },
    tickle() {
      if (s.reduced || !motion) return;
      motion.playMotion('Flinch', 0);
    },
    setScene(scene, holdS = 6) {
      s.scene = FELIS2D_EXPRESSIONS[scene] ? scene : null;
      s.sceneUntil = performance.now() / 1000 + clamp(holdS, 1, 30);
      if (s.scene) playExpr(s.scene);
    },
    clearScene() {
      s.scene = null;
      if (!s.expression) motion?.stopExpression();
    },
    setExpression(expression) {
      s.expression = FELIS2D_EXPRESSIONS[expression] ? expression : null;
      if (s.expression) playExpr(s.expression);
      else if (!s.scene) motion?.stopExpression();
    },
  };
}
