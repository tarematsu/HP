// Front-facing 2D Felis for the HomePanel Web panel,
// rigged with Iki (MIT, @ikijs/engine 0.14.0 vendored as
// /felis/iki-engine.mjs) following the 2026-12-23 manual:
// role-named full-canvas transparent PNG layers
// (face, eye_L/R, brow, mouth, hair_front/back/side,
// body, arm_L/R, neck as customPart; ears ride
// hair_front, tail rides hair_back, ponytail+ribbon
// ride hair_side_L) cut by build-felis-role-layers.py and
// auto-rigged by @ikijs/mcp auto_rig_from_layers into
// /felis/felis.iki (32 parameters, hair spring physics,
// expressions, motions; folds none over 2163 poses,
// probe: face +-18px at ParamAngleX +-30, -12/+18px at
// ParamAngleY +-30). Rebuild: scripts/build-felis-iki.py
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
  'hair_back', 'neck', 'body', 'arm_R', 'arm_L', 'hair_side_L', 'face', 'eye_R', 'eye_L', 'brow_R', 'brow_L', 'mouth', 'hair_side_R', 'hair_front',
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
  ['hair_back', 0.1729, 0.2061, 0.7637, 0.5518, 0.4271, 0.1146],
  ['neck', 0.3643, 0.2134, 0.1123, 0.0532, 0.4271, 0.2292],
  ['body', 0.0234, 0.2295, 0.8223, 0.7578, 0.4375, 0.3958],
  ['arm_R', 0.042, 0.2749, 0.2627, 0.2759, 0.2708, 0.2812],
  ['arm_L', 0.5127, 0.2612, 0.1641, 0.3125, 0.6042, 0.2812],
  ['hair_side_L', 0.4414, 0.0327, 0.5586, 0.5747, 0.5729, 0.0938],
  ['face', 0.291, 0.1304, 0.2363, 0.104, 0.4083, 0.1823],
  ['eye_R', 0.3047, 0.166, 0.0879, 0.0273, 0.349, 0.1797],
  ['eye_L', 0.4268, 0.1582, 0.0801, 0.0273, 0.4688, 0.1719],
  ['brow_R', 0.3027, 0.1567, 0.0918, 0.0093, 0.349, 0.1615],
  ['brow_L', 0.4219, 0.1445, 0.0938, 0.0132, 0.4688, 0.1547],
  ['mouth', 0.3877, 0.1982, 0.0625, 0.0146, 0.4188, 0.2057],
  ['hair_side_R', 0.1875, 0.1343, 0.1299, 0.2065, 0.2812, 0.1146],
  ['hair_front', 0.2041, 0.0186, 0.3672, 0.1538, 0.4062, 0.0833],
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
      // canvas (centre y-up), width matched to the stage
      // aspect so she is not stretched.
      const viewH = 2048 * 0.60;
      const viewW = viewH * (canvas.width / canvas.height);
      player.setView({ x: -64, y: 1024 - viewH / 2, width: viewW, height: viewH });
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
      player.setParameter('ParamArmL', swing);
      player.setParameter('ParamArmR', -swing);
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
