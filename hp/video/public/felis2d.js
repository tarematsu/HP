// Front-facing 2D Felis for the HomePanel Web panel,
// rigged with Iki (MIT, @ikijs/engine 0.14.0 vendored as
// /felis/iki-engine.mjs) following the 2026-12-23 manual:
// the 34 separated transparent-PNG layers are composed
// into role-named full-canvas layers (face, eye_L/R,
// iris, brow, mouth, hair_front/back/side, body, arm_L/R;
// ears+ribbon ride hair_front, tail rides hair_back,
// cream strands ride hair_side, chest bow rides body) and
// auto-rigged by @ikijs/mcp auto_rig_from_layers into
// /felis/felis.iki (25 parameters, hair spring physics,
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
  'bodyBase', 'tailUpper', 'tail', 'hairBackL',
  'hairBackR', 'legL', 'legR', 'shoeL',
  'shoeR', 'skirt', 'torso', 'armL',
  'armR', 'sleeveL', 'sleeveR', 'strandL',
  'strandR', 'foreL', 'foreR', 'chestBow',
  'face', 'bangs', 'lockL', 'lockR',
  'earL', 'earR', 'eyeL', 'eyeR', 'irisL', 'irisR',
  'browL', 'browR', 'mouth', 'hairRibbon',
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
  ['bodyBase', 0.1126, 0.1572, 0.6656, 0.8252, 0.5, 0.5939],
  ['tailUpper', 0.7673, 0.3887, 0.1483, 0.1309, 0.6582, 0.5939],
  ['tail', 0.5963, 0.5562, 0.3561, 0.1328, 0.6392, 0.599],
  ['hairBackL', 0.0779, 0.0537, 0.2944, 0.4253, 0.3165, 0.0863],
  ['hairBackR', 0.539, 0.0576, 0.3268, 0.4165, 0.6203, 0.0863],
  ['legL', 0.3182, 0.5918, 0.1483, 0.2734, 0.3924, 0.599],
  ['legR', 0.4827, 0.5918, 0.1429, 0.2734, 0.5506, 0.599],
  ['shoeL', 0.3095, 0.8403, 0.1569, 0.146, 0.3924, 0.8579],
  ['shoeR', 0.4762, 0.8403, 0.131, 0.146, 0.5506, 0.8579],
  ['skirt', 0.0541, 0.3481, 0.8117, 0.3184, 0.4684, 0.3604],
  ['torso', 0.2608, 0.2212, 0.421, 0.1616, 0.4684, 0.3655],
  ['armL', 0.2165, 0.2363, 0.1494, 0.1567, 0.3101, 0.2538],
  ['armR', 0.5714, 0.2363, 0.1483, 0.1567, 0.6266, 0.2538],
  ['sleeveL', 0.2165, 0.2363, 0.1807, 0.1211, 0.3101, 0.2589],
  ['sleeveR', 0.5455, 0.2363, 0.1872, 0.1211, 0.6266, 0.2589],
  ['strandL', 0.2543, 0.2568, 0.0736, 0.2578, 0.2911, 0.264],
  ['strandR', 0.5584, 0.1196, 0.0671, 0.4102, 0.5886, 0.1269],
  ['foreL', 0.0898, 0.3638, 0.2121, 0.166, 0.2532, 0.3807],
  ['foreR', 0.6407, 0.3633, 0.2121, 0.1719, 0.6835, 0.3807],
  ['chestBow', 0.3431, 0.2485, 0.2381, 0.0884, 0.462, 0.2792],
  ['face', 0.2987, 0.0688, 0.3009, 0.167, 0.4494, 0.1929],
  ['bangs', 0.2803, 0.0283, 0.3442, 0.1157, 0.4494, 0.0609],
  ['lockL', 0.2284, 0.0591, 0.1374, 0.2676, 0.3165, 0.0761],
  ['lockR', 0.5455, 0.0635, 0.1364, 0.2632, 0.5886, 0.0761],
  ['earL', 0.25, 0.043, 0.1223, 0.0757, 0.3101, 0.0914],
  ['earR', 0.5206, 0.0166, 0.0974, 0.0859, 0.5886, 0.0761],
  ['eyeL', 0.3344, 0.1177, 0.0779, 0.0396, 0.3734, 0.1401],
  ['eyeR', 0.4924, 0.1128, 0.0779, 0.0396, 0.5316, 0.135],
  ['irisL', 0.3669, 0.1401, 0.0509, 0.0161, 0.3835, 0.1492],
  ['irisR', 0.4675, 0.1265, 0.053, 0.0176, 0.5025, 0.134],
  ['browL', 0.3344, 0.1147, 0.0779, 0.0161, 0.3734, 0.1228],
  ['browR', 0.4924, 0.1094, 0.0779, 0.0166, 0.5316, 0.1178],
  ['mouth', 0.4199, 0.1602, 0.0725, 0.022, 0.4557, 0.1706],
  ['hairRibbon', 0.5465, 0.062, 0.1126, 0.082, 0.6329, 0.0914],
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
      const w = 924 * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, 0, w, 2048 * scale);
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
      // Upper-body framing: top 60% of the 924x2048 model
      // canvas (centre y-up), width matched to the stage
      // aspect so she is not stretched.
      const viewH = 2048 * 0.60;
      const viewW = viewH * (canvas.width / canvas.height);
      player.setView({ x: 0, y: 1024 - viewH / 2, width: viewW, height: viewH });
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
