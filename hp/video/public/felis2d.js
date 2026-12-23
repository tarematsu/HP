// Full-body 2D Felis for the HomePanel Web panel: the
// front-facing illustration (2026-12-23) separated into
// 34 fine layers -- tail, back hair, legs, shoes, skirt,
// torso, arms, sleeves, strands, face, ears, bangs, locks,
// eyes, brows, mouth, ribbon -- each its own transparent PNG under
// /felis/layers/, transformed around its joint over an
// inpainted body-base underlay, Live2D-style:
// breathing, hair/skirt sway, blinking, gaze, mouth level,
// walking swing, talking nod, listening lean, tap tickle,
// and stretch/wave gestures. She always faces front
// (2026-12-23 user request: no background, front only);
// gaze reads through iris offset plus head squeeze/skew.
// Same-origin layers only, no library/WASM; the stage
// renders at 2.5x backing resolution with spring physics
// (hair, skirt, arms, tail, head lag) at up to 60fps,
// dropping to 30fps if a frame runs long. Paused while
// hidden; the flat composite covers layer loading and
// the procedural figure covers total load failure.
// felis.js owns behaviour and drives this state API.
// Layers are rebuilt by scripts/build-felis-layered.py.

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
const LAYER_DEF = Object.fromEntries(
  FELIS2D_LAYERS.map(([name, x, y, w, h, jx, jy]) =>
    [name, { x, y, w, h, joint: [jx, jy] }]));
// Depth of each layer in stage px for the +-30deg turn
// (2026-12-23 user request: keep a 3D read at 30deg up /
// down / left / right of front). Front parts travel with
// sin(yaw)*depth, back parts against it, so hair, face
// features, torso and tail separate like a real head/body
// turn instead of one flat card squeezing.
export const FELIS2D_TURN_DEG = 30;
const LAYER_DEPTH = {
  bodyBase: -2, tailUpper: -8, tail: -9,
  hairBackL: -4, hairBackR: -4, legL: -2, legR: -2,
  shoeL: -1, shoeR: -1, skirt: 1, torso: 4,
  armL: 3, armR: 3, sleeveL: 6, sleeveR: 6,
  strandL: 5, strandR: 5, foreL: 8, foreR: 8,
  chestBow: 8, face: 6, bangs: 6, lockL: 7, lockR: 7,
  earL: 0, earR: 0, eyeL: 6, eyeR: 6,
  irisL: 9, irisR: 9, browL: 6, browR: 6,
  mouth: 6, hairRibbon: 4,
};
// Overlay landmarks in sprite coordinates.
const SPRITE_EYES = [[0.384, 0.149], [0.503, 0.134]];
const SPRITE_MOUTH = [0.456, 0.171];

const W = 480;
const H = 702;
// Backing-store supersampling: the stage is displayed
// about 2.4x its logical size on the tablet, so a 480px
// canvas was the main source of blur. All drawing stays
// in logical coordinates under this transform.
export const FELIS2D_RENDER_SCALE = 2.5;
export const FELIS2D_FRAME_MS = 1000 / 60;
const SKIN = '#ffe9d2';
const SKIN_SHADE = '#f3c9a2';
const HAIR_DARK = '#c98f3d';
const CREAM = '#fff3d6';
const CREAM_SHADE = '#ecd9ae';
const OUTLINE = 'rgba(122,74,33,.38)';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function ease(cur, target, dt, rate) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

// Face parameters per expression/scene: eye openness,
// blush, brow angle, smile, head tilt, gaze height.
const EXPRESSIONS = {
  neutral: { eye: 1, blush: 0, brow: 0, smile: 0, tilt: 0, gazeY: 0 },
  joy: { eye: 0.72, blush: 0.7, brow: -0.4, smile: 1, tilt: 0.03, gazeY: 0 },
  pleasure: { eye: 0.65, blush: 0.8, brow: -0.4, smile: 1, tilt: 0.04, gazeY: 0 },
  greeting: { eye: 0.9, blush: 0.3, brow: -0.2, smile: 0.8, tilt: 0.02, gazeY: 0 },
  shy: { eye: 0.8, blush: 1, brow: 0.3, smile: 0.5, tilt: 0.06, gazeY: 0.25 },
  surprised: { eye: 1.15, blush: 0.2, brow: -1, smile: 0, tilt: -0.02, gazeY: -0.1 },
  worried: { eye: 0.9, blush: 0, brow: 1, smile: 0, tilt: 0.03, gazeY: 0.1 },
  sorrow: { eye: 0.75, blush: 0, brow: 0.8, smile: 0, tilt: 0.05, gazeY: 0.3 },
  sleepy: { eye: 0.45, blush: 0.2, brow: 0.1, smile: 0.2, tilt: 0.07, gazeY: 0.2 },
  thinking: { eye: 0.9, blush: 0, brow: 0.4, smile: 0.1, tilt: 0.08, gazeY: -0.2 },
  anger: { eye: 0.85, blush: 0.3, brow: -0.8, smile: 0, tilt: -0.03, gazeY: 0 },
  listening: { eye: 1, blush: 0.1, brow: -0.2, smile: 0.3, tilt: 0.05, gazeY: 0 },
  explaining: { eye: 0.95, blush: 0.1, brow: -0.2, smile: 0.5, tilt: 0.02, gazeY: 0 },
};

export function createFelis2D(canvas) {
  const ctx = canvas?.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  canvas.width = W * FELIS2D_RENDER_SCALE;
  canvas.height = H * FELIS2D_RENDER_SCALE;
  ctx.setTransform(FELIS2D_RENDER_SCALE, 0, 0,
    FELIS2D_RENDER_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Flat composite first (instant paint), then the 34
  // separated layers; once every layer has arrived the
  // part animation takes over seamlessly (same pixels).
  let sprite = null;
  const layerImgs = {};
  let layersReady = 0;
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => { sprite = img; draw(); };
    img.onerror = () => { sprite = null; };
    img.src = FELIS2D_SPRITE;
    for (const [name] of FELIS2D_LAYERS) {
      const layerImg = new Image();
      layerImg.onload = () => {
        layerImgs[name] = layerImg;
        layersReady += 1;
        draw();
      };
      layerImg.src = `/felis/layers/${name}.png`;
    }
  }

  const s = {
    enabled: false,
    reduced: false,
    t: 0,
    mouth: 0,
    mouthTarget: 0,
    blinkPhase: 1, // >=1: eyes open
    gazeX: 0, gazeY: 0, gazeTX: 0, gazeTY: 0,
    tilt: 0, tiltT: 0,
    moving: 0,
    walkPhase: 0,
    walkAmp: 0,
    talking: false,
    listening: false,
    listenAmp: 0,
    ticklePhase: 1, tickleSide: 1,
    hairLag: 0,
    hairVel: 0,
    // Live2D-style secondary motion: springs that chase
    // the body/head with lag and overshoot.
    headX: 0, headY: 0,
    skirtLag: 0, skirtVel: 0,
    armLagL: 0, armVelL: 0, armLagR: 0, armVelR: 0,
    bodyLean: 0, bodyVel: 0,
    // Expression/scene face (setExpression/setScene):
    // eased parameters, not a sprite swap.
    expression: null, scene: null, sceneUntil: 0,
    exprEye: 1, exprBlush: 0, exprBrow: 0, exprSmile: 0,
    exprTilt: 0, exprGazeY: 0,
    // Pose blend amounts (0..1) and their targets; sleep is
    // lie + sleepy. Gestures hold briefly, then release.
    pose: 'stand',
    sit: 0, sitT: 0,
    lie: 0, lieT: 0,
    sleepy: 0, sleepyT: 0,
    stretch: 0, stretchT: 0, stretchUntil: 0,
    wave: 0, waveT: 0, waveUntil: 0,
  };
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let frameMs = FELIS2D_FRAME_MS;
  let drawMsEma = 0;

  // --- shape helpers -----------------------------------------
  function ell(x, y, rx, ry, fill, rot = 0, stroke = false) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function capsule(x1, y1, x2, y2, width, fill) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = fill;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  function grad(x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [at, color] of stops) g.addColorStop(at, color);
    return g;
  }
  function bow(x, y, scale, rot, sway) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot + sway * 0.05);
    ctx.scale(scale, scale);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(dir * 26, -22, dir * 52, -14, dir * 48, 4);
      ctx.bezierCurveTo(dir * 44, 20, dir * 18, 16, 0, 4);
      ctx.closePath();
      ctx.fillStyle = grad(0, -20, 0, 20, [[0, '#fff8e2'], [1, CREAM_SHADE]]);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Ribbon tails.
      ctx.beginPath();
      ctx.moveTo(dir * 6, 8);
      ctx.quadraticCurveTo(dir * 22, 34 + sway * 4, dir * 14, 58);
      ctx.lineTo(dir * 2, 50);
      ctx.quadraticCurveTo(dir * 4, 28, dir * 2, 10);
      ctx.closePath();
      ctx.fillStyle = CREAM;
      ctx.fill();
      ctx.stroke();
    }
    ell(0, 2, 10, 9, '#f7e3b2', 0, true);
    ctx.restore();
  }

  function drawProcedural() {
    const t = s.t;
    const still = s.reduced;
    const sit = s.sit;
    const lie = s.lie;
    const sleepy = s.sleepy;
    // Sleeping breath is slower and a little deeper.
    const breath = still ? 0
      : Math.sin(t * (Math.PI * 2 / (5.6 + sleepy * 3.4)))
        * (1 + sleepy * 0.5);
    const sway = still ? 0 : Math.sin(t * 0.45) * (1 - lie * 0.8);
    const walk = s.walkAmp * (1 - sit) * (1 - lie);
    const swing = Math.sin(s.walkPhase) * walk;
    const hop = s.ticklePhase < 1
      ? Math.sin(s.ticklePhase * Math.PI) * 0.5 : 0;
    const bob = (still ? 0 : Math.abs(Math.cos(s.walkPhase)) * 5 * walk)
      + breath * 1.6;
    const bodyY = -bob * (1 - lie);
    const bodyRot = sway * 0.011 + swing * 0.02
      + s.listenAmp * 0.035
      + hop * s.tickleSide * 0.03
      + hop * Math.sin(s.t * 21) * 0.012;
    const hairSway = s.hairLag + swing * 7;
    const skirtSway = (still ? 0 : Math.sin(t * 0.45 - 1.1) * 4)
      - swing * 9;
    const blinkOpen = s.blinkPhase < 1
      ? 1 - Math.sin(s.blinkPhase * Math.PI) * 0.95 : 1;
    // Sleep closes the eyes; a stretch squeezes them shut.
    const eyeOpen = blinkOpen * (1 - sleepy * 0.94)
      * (1 - s.stretch * 0.75) * s.exprEye;
    // Slow weight shift, counter-phased with the sway so
    // she never reads as a rigid cut-out rocking in place.
    const weightShift = still ? 0
      : Math.sin(t * 0.32 + 1.2) * 2.4 + s.bodyLean;

    ctx.clearRect(0, 0, W, H);

    // Ground shadow (stretches out under her when she
    // sits or lies down).
    ell(240 + lie * 6, 672,
      118 + sit * 34 + lie * 74,
      15 + lie * 3, 'rgba(0,0,0,.30)');

    ctx.save();
    // Pose transform, anchored at the ground point: sitting
    // squashes her down toward the floor, lying reclines
    // the whole figure along it (head to the left, feet
    // trailing right, scaled to fit the
    // stage width). Blending the amounts animates the
    // change of pose itself.
    ctx.translate(240 + lie * 160, 668 - lie * 26);
    ctx.rotate(bodyRot * (1 - lie) - lie * 1.38);
    const poseScale = 1 - lie * 0.36;
    ctx.scale(poseScale * (1 + sit * 0.05),
      poseScale * (1 - sit * 0.19 + s.stretch * 0.025));
    ctx.translate(-240, -668 + bodyY);

    // Cushion under her when sitting, pillow under her
    // head when lying: small props that sell the pose.
    if (sit > 0.02) {
      ctx.save();
      ctx.globalAlpha = sit;
      ell(240, 658, 150, 20, CREAM_SHADE, 0, true);
      ell(240, 652, 138, 16, CREAM);
      ctx.restore();
    }
    if (lie > 0.02) {
      ctx.save();
      ctx.globalAlpha = lie;
      ell(240, 92, 128, 58, CREAM, 0, true);
      ell(240, 84, 112, 46, '#fff8e2');
      ctx.restore();
    }

    // --- back hair: a wavy mass behind the whole body ------
    const hairGrad = grad(0, 40, 0, 470,
      [[0, '#f8dc96'], [0.55, '#eebd63'], [1, '#dd9f45']]);
    ctx.beginPath();
    ctx.moveTo(240, 42);
    ctx.bezierCurveTo(140, 42, 102, 130, 112, 235);
    ctx.bezierCurveTo(118, 320, 104, 390, 128, 448);
    // Wavy hem of the back hair.
    for (let i = 0; i < 6; i += 1) {
      const x0 = 128 + i * 37;
      const dip = 448 + ((i % 2) ? 16 : -4) + hairSway * (i - 2.5) * 0.35;
      ctx.quadraticCurveTo(x0 + 18, dip + 22, x0 + 37, 446);
    }
    ctx.bezierCurveTo(376, 390, 362, 320, 368, 235);
    ctx.bezierCurveTo(378, 130, 340, 42, 240, 42);
    ctx.closePath();
    ctx.fillStyle = hairGrad;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Curl shading down both sides.
    ctx.strokeStyle = 'rgba(185,127,53,.45)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        const y = 250 + i * 62;
        const x = 240 + dir * (112 - i * 6) + hairSway * (0.4 + i * 0.3);
        ctx.beginPath();
        ctx.arc(x, y, 21, dir > 0 ? -0.4 : Math.PI - 2.2,
          dir > 0 ? 2.4 : Math.PI + 0.6);
        ctx.stroke();
      }
    }

    // --- legs and shoes ------------------------------------
    // Sitting bends the knees up and out with feet planted
    // wide; lying keeps the legs long and lets them trail.
    for (const dir of [-1, 1]) {
      const phase = dir < 0 ? swing : -swing;
      const hipX = 240 + dir * 34;
      const standFootX = 240 + dir * 40 + phase * 30;
      const footX = standFootX + (240 + dir * 96 - standFootX) * sit;
      const lift = Math.max(0, phase) * 16 * walk + hop * 3;
      const footY = 640 - lift + sit * 20;
      const standKneeX = (hipX + standFootX) / 2 + dir * 3;
      const kneeX = standKneeX + (240 + dir * 120 - standKneeX) * sit;
      const kneeY = 572 - lift * 0.4 - sit * 16;
      capsule(hipX, 492, kneeX, kneeY, 34, SKIN);
      capsule(kneeX, kneeY, footX, footY - 14, 27, SKIN);
      // Sock.
      capsule(footX - (footX - kneeX) * 0.16, footY - 52,
        footX, footY - 12, 29, '#fffaf0');
      // Shoe: rounded toe, strap and a small heel.
      ctx.save();
      ctx.translate(footX, footY);
      ctx.rotate(phase * 0.12 * walk);
      ctx.beginPath();
      ctx.moveTo(-24, 8);
      ctx.bezierCurveTo(-26, -8, -10, -16, 4, -14);
      ctx.bezierCurveTo(26, -11, 34, 0, 32, 9);
      ctx.quadraticCurveTo(0, 15, -24, 8);
      ctx.closePath();
      ctx.fillStyle = grad(0, -16, 0, 14, [[0, '#a9713f'], [1, '#7c4c24']]);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
      capsule(-13, -13, 13, -13, 6, '#8a5a33');
      ell(0, -15, 5, 4, CREAM);
      ctx.restore();
    }

    // --- arms (behind the skirt, sleeves over them) --------
    const armPose = [];
    for (const dir of [-1, 1]) {
      const phase = dir < 0 ? -swing : swing;
      const shoulderX = 240 + dir * 82;
      const shoulderY = 322 + breath * 1.2;
      // Idle arms hang with a soft sway; walking swings them,
      // a tickle or a stretch throws both up, listening raises
      // one a little, waving lifts her right arm and flutters
      // the forearm, sitting folds both hands into her lap,
      // and lying lets them rest along her body.
      const waveArm = dir > 0 ? s.wave : 0;
      // Hop/listening pull the arms up and in; stretch and
      // wave throw them up and out.
      const raiseIn = hop * 2.1
        + (dir > 0 ? s.listenAmp * 0.35 : 0);
      const raiseOut = s.stretch * 2.0 + waveArm * 1.9;
      const raise = raiseIn + raiseOut;
      const angle = dir * (0.32 - raiseIn + raiseOut
        - sit * 0.14 + lie * 0.1)
        + phase * 0.38
        + (still ? 0 : Math.sin(t * 0.45 + dir) * 0.03) * (1 - lie);
      const elbowX = shoulderX + Math.sin(angle) * 74;
      const elbowY = shoulderY + Math.cos(angle) * 74;
      const fore = angle + dir * (0.16 - raise * 0.35 - sit * 0.62)
        + phase * 0.18
        + waveArm * (still ? 0 : Math.sin(t * 9) * 0.38);
      const handX = elbowX + Math.sin(fore) * 66;
      const handY = elbowY + Math.cos(fore) * 66;
      capsule(shoulderX, shoulderY + 16, elbowX, elbowY, 30, SKIN);
      capsule(elbowX, elbowY, handX, handY, 25, SKIN);
      ell(handX, handY, 15, 16, SKIN, 0, true);
      armPose.push({ shoulderX, shoulderY, dir });
    }

    // --- dress: skirt, torso, sleeves ----------------------
    // Sitting spreads the skirt over her bent knees and
    // drops the hem toward the floor.
    const waistY = 408 + breath * 1.4;
    const hemY = 512 + sit * 26;
    const hemHalf = 112 + sit * 42;
    ctx.beginPath();
    ctx.moveTo(196, waistY);
    ctx.bezierCurveTo(158 - sit * 18, 448, 136 - sit * 30, 482,
      240 - hemHalf + skirtSway, hemY);
    for (let i = 0; i < 7; i += 1) {
      const x0 = 240 - hemHalf + skirtSway + i * (hemHalf * 2 / 7);
      const wave = ((i % 2) ? 9 : -3) + skirtSway * (i - 3) * 0.22;
      ctx.quadraticCurveTo(x0 + hemHalf / 7, hemY + 16 + wave,
        x0 + hemHalf * 2 / 7, hemY + wave * 0.4);
    }
    ctx.bezierCurveTo(344 + sit * 30, 482, 322 + sit * 18, 448, 284, waistY);
    ctx.closePath();
    ctx.fillStyle = grad(0, waistY, 0, hemY + 16,
      [[0, '#35928c'], [1, '#1e6b72']]);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Skirt fold shading + lace hem.
    ctx.strokeStyle = 'rgba(24,90,99,.5)';
    ctx.lineWidth = 6;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(240 + i * 22, waistY + 14);
      ctx.quadraticCurveTo(240 + i * (34 + sit * 12) + skirtSway * 0.5, 468,
        240 + i * (44 + sit * 17) + skirtSway, hemY - 4);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,250,240,.92)';
    for (let i = 0; i < 14; i += 1) {
      const x = 240 - hemHalf + 12 + skirtSway
        + i * ((hemHalf * 2 - 24) / 13);
      ell(x, hemY + 6 + Math.sin(i * 1.7) * 3, 8, 6, 'rgba(255,250,240,.92)');
    }

    // Torso with the avatar's cream vertical stripes.
    ctx.beginPath();
    ctx.moveTo(182, 300);
    ctx.bezierCurveTo(196, 352, 198, 386, 196, waistY + 4);
    ctx.lineTo(284, waistY + 4);
    ctx.bezierCurveTo(282, 386, 284, 352, 298, 300);
    ctx.bezierCurveTo(268, 284, 212, 284, 182, 300);
    ctx.closePath();
    ctx.fillStyle = grad(0, 284, 0, waistY,
      [[0, '#3a9a94'], [1, '#26737c']]);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,243,214,.9)';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(240 + dir * 34, 306);
      ctx.lineTo(240 + dir * 48, 306);
      ctx.lineTo(240 + dir * 42, waistY);
      ctx.lineTo(240 + dir * 30, waistY);
      ctx.closePath();
      ctx.fill();
    }
    // Waist belt and bow.
    capsule(198, waistY + 2, 282, waistY + 2, 15, CREAM);
    bow(240, waistY + 8, 0.62, 0, skirtSway * 0.06);

    // Puff sleeves over the shoulders.
    for (const { shoulderX, shoulderY, dir } of armPose) {
      ell(shoulderX + dir * 8, shoulderY + 12, 42, 46,
        grad(0, shoulderY - 34, 0, shoulderY + 58,
          [[0, '#3f9f98'], [1, '#226d75']]), dir * 0.25, true);
      ell(shoulderX + dir * 14, shoulderY + 48, 30, 13, CREAM,
        dir * 0.25, true);
    }

    // --- head group -----------------------------------------
    const nod = s.talking && !still
      ? Math.sin(t * 8.5) * 0.014 * (1 - lie) : 0;
    const headRot = (s.tilt + s.gazeX * 0.035) * (1 - lie * 0.6) + nod
      + (still ? 0 : Math.sin(t * 0.45 - 0.5) * 0.012) * (1 - lie)
      + s.listenAmp * 0.05 - s.stretch * 0.06 + lie * 0.12;
    const headX = s.gazeX * 6 + s.listenAmp * 4;
    const headY = s.gazeY * 3 + breath * 1.1;

    // Neck and collar sit under the head.
    capsule(240, 258, 240, 306, 34, SKIN_SHADE);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(240, 292);
      ctx.bezierCurveTo(240 + dir * 52, 282, 240 + dir * 78, 300,
        240 + dir * 66, 330);
      ctx.bezierCurveTo(240 + dir * 40, 344, 240 + dir * 12, 330, 240, 314);
      ctx.closePath();
      ctx.fillStyle = grad(0, 282, 0, 344, [[0, '#fff8e2'], [1, CREAM_SHADE]]);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    bow(240, 338, 0.78, 0, sway * 0.4);

    ctx.save();
    ctx.translate(240 + headX, 282 + headY);
    ctx.rotate(headRot);
    ctx.translate(-240, -282);

    // Ears.
    ell(140, 196, 17, 24, SKIN, 0, true);
    ell(340, 196, 17, 24, SKIN, 0, true);

    // Face: wide forehead, soft pointed chin.
    ctx.beginPath();
    ctx.moveTo(240, 78);
    ctx.bezierCurveTo(318, 78, 346, 132, 340, 196);
    ctx.bezierCurveTo(334, 252, 292, 292, 240, 296);
    ctx.bezierCurveTo(188, 292, 146, 252, 140, 196);
    ctx.bezierCurveTo(134, 132, 162, 78, 240, 78);
    ctx.closePath();
    ctx.fillStyle = grad(0, 78, 0, 296, [[0, '#fff1de'], [1, SKIN]]);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Blush.
    ell(176, 232, 24, 11, 'rgba(244,150,150,.38)');
    ell(304, 232, 24, 11, 'rgba(244,150,150,.38)');

    // Eyes: amber iris follows the gaze; the whole eye
    // squashes for a blink (Live2D ParamEyeLOpen style).
    for (const dir of [-1, 1]) {
      const ex = 240 + dir * 50;
      const ey = 198;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(1, Math.max(0.06, eyeOpen));
      ell(0, 0, 23, 29, '#ffffff');
      const irisX = s.gazeX * 6;
      const irisY = s.gazeY * 4;
      ell(irisX, irisY + 2, 16, 23,
        grad(0, -22, 0, 26, [[0, '#f9c74f'], [0.6, '#e8930c'], [1, '#b45f06']]));
      ell(irisX, irisY + 3, 7.5, 12, '#6b3410');
      ell(irisX - 5, irisY - 8, 5.5, 7, 'rgba(255,255,255,.95)');
      ell(irisX + 6, irisY + 10, 3, 4, 'rgba(255,255,255,.8)');
      ctx.restore();
      // Upper lash line, thicker at the outer corner; it
      // becomes the closed-eye curve during a blink.
      ctx.beginPath();
      ctx.moveTo(ex - 24, ey - 12 * eyeOpen);
      ctx.quadraticCurveTo(ex, ey - 34 * eyeOpen - 2,
        ex + 24, ey - 14 * eyeOpen);
      ctx.strokeStyle = '#7a4a21';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex - 17, ey + 24 * eyeOpen);
      ctx.quadraticCurveTo(ex, ey + 31 * eyeOpen, ex + 17, ey + 24 * eyeOpen);
      ctx.strokeStyle = 'rgba(185,127,53,.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Brow.
      ctx.beginPath();
      ctx.moveTo(ex - 20, ey - 48 + s.listenAmp * -3);
      ctx.quadraticCurveTo(ex, ey - 57, ex + 20, ey - 49);
      ctx.strokeStyle = 'rgba(160,105,45,.8)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Nose and mouth (mouth level drives the opening).
    ctx.beginPath();
    ctx.moveTo(243, 222);
    ctx.quadraticCurveTo(238, 232, 244, 235);
    ctx.strokeStyle = 'rgba(190,130,90,.7)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.stroke();
    const mouth = s.mouth;
    if (sleepy > 0.5 && mouth < 0.07) {
      // Small sleeping "o", opening a touch with the breath.
      ell(240, 254, 5, 4 + Math.max(0, breath) * 2.2, '#b85c68');
    } else if (mouth < 0.07) {
      ctx.beginPath();
      ctx.moveTo(224, 250);
      ctx.quadraticCurveTo(240, 262, 256, 250);
      ctx.strokeStyle = '#b85c68';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      ell(240, 252 + mouth * 4, 9 + mouth * 5, 4 + mouth * 13, '#9c4250');
      ell(240, 258 + mouth * 9, 6 + mouth * 3, 3 + mouth * 5, '#d97b84');
    }

    // Bangs: scalloped fringe with a centre parting feel.
    ctx.beginPath();
    ctx.moveTo(136, 190);
    ctx.bezierCurveTo(128, 92, 176, 48, 240, 46);
    ctx.bezierCurveTo(304, 48, 352, 92, 344, 190);
    const fringe = [344, 322, 300, 278, 256, 240, 224, 202, 180, 158, 136];
    const depths = [150, 168, 146, 166, 148, 158, 148, 166, 146, 168, 150];
    for (let i = 1; i < fringe.length; i += 1) {
      const x0 = fringe[i - 1];
      const x1 = fringe[i];
      ctx.quadraticCurveTo((x0 + x1) / 2, depths[i] + 26, x1, depths[i]);
    }
    ctx.closePath();
    ctx.fillStyle = grad(0, 42, 0, 190,
      [[0, '#f9e0a0'], [0.6, '#f0c268'], [1, '#e3a94e']]);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Hair shine band.
    ctx.beginPath();
    ctx.arc(240, 142, 78, Math.PI * 1.18, Math.PI * 1.82);
    ctx.strokeStyle = 'rgba(255,244,196,.55)';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.restore(); // head group

    // Side locks over the shoulders: one wavy strand per
    // side whose lower control points lag the sway more
    // than the roots (fake hair physics).
    for (const dir of [-1, 1]) {
      const lagAt = (f) => hairSway * f * f + headX * (1 - f * 0.7);
      const outer = [0.08, 0.35, 0.62, 0.88].map((f) => [
        240 + dir * (128 - f * 14) + lagAt(f), 178 + f * 252,
      ]);
      const inner = [0.88, 0.62, 0.35, 0.08].map((f) => [
        240 + dir * (92 - f * 10) + lagAt(f), 178 + f * 252,
      ]);
      ctx.beginPath();
      ctx.moveTo(outer[0][0], outer[0][1]);
      for (let i = 1; i < outer.length; i += 1) {
        const [x, y] = outer[i];
        const [px, py] = outer[i - 1];
        ctx.quadraticCurveTo(px + dir * 10, (py + y) / 2, x, y);
      }
      // Curling tip, then back up the inner edge.
      ctx.quadraticCurveTo(240 + dir * 96 + lagAt(1), 458,
        inner[0][0], inner[0][1]);
      for (let i = 1; i < inner.length; i += 1) {
        const [x, y] = inner[i];
        const [px, py] = inner[i - 1];
        ctx.quadraticCurveTo(px - dir * 8, (py + y) / 2, x, y);
      }
      ctx.quadraticCurveTo(240 + dir * 108, 158, outer[0][0], outer[0][1]);
      ctx.closePath();
      ctx.fillStyle = grad(0, 160, 0, 460,
        [[0, '#f3cd7c'], [0.6, '#eebd63'], [1, '#e0a44a']]);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Strand lines following the same lag.
      ctx.strokeStyle = 'rgba(185,127,53,.5)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (const inset of [16, 30]) {
        ctx.beginPath();
        ctx.moveTo(240 + dir * (122 - inset) + lagAt(0.1), 205);
        ctx.bezierCurveTo(
          240 + dir * (126 - inset) + lagAt(0.4), 290,
          240 + dir * (112 - inset) + lagAt(0.7), 360,
          240 + dir * (100 - inset) + lagAt(0.95), 428);
        ctx.stroke();
      }
    }

    // Cream ribbon on her left, swaying with the hair.
    bow(148 + hairSway * 0.25, 104, 1.05, -0.32, hairSway * 0.05);

    ctx.restore(); // body

    // Floating Zzz above her head while she sleeps, drawn
    // upright in stage space (her head rests at the left
    // end of the lying figure).
    if (sleepy > 0.35) {
      ctx.save();
      ctx.fillStyle = '#bcd6f5';
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i += 1) {
        const phase = still ? i / 3 : ((t * 0.16 + i / 3) % 1);
        ctx.globalAlpha = sleepy * Math.sin(phase * Math.PI) * 0.9;
        ctx.font = `700 ${22 + i * 11}px system-ui, sans-serif`;
        ctx.fillText('Z', 96 + phase * 34 + i * 8,
          528 - phase * 74 - i * 6);
      }
      ctx.restore();
    }
  }

  // --- layered illustration --------------------------------
  // Same state machine as the procedural figure, but every
  // part is a separated layer image rotated around its
  // joint over the inpainted body-base underlay.
  const SPRITE_W = 303; // 924x2048 sprite in stage pixels
  const SPRITE_H = 672;
  function drawIllustrated() {
    const t = s.t;
    const still = s.reduced;
    const sit = s.sit;
    const lie = s.lie;
    const sleepy = s.sleepy;
    const breath = still ? 0
      : Math.sin(t * (Math.PI * 2 / (5.6 + sleepy * 3.4)))
        * (1 + sleepy * 0.5);
    const sway = still ? 0 : Math.sin(t * 0.45) * (1 - lie * 0.8);
    const walk = s.walkAmp * (1 - sit) * (1 - lie);
    const swing = Math.sin(s.walkPhase) * walk;
    const hop = s.ticklePhase < 1
      ? Math.sin(s.ticklePhase * Math.PI) * 0.5 : 0;
    const bob = (still ? 0 : Math.abs(Math.cos(s.walkPhase)) * 5 * walk)
      + breath * 1.6;
    const bodyY = -bob * (1 - lie);
    const weightShift = still ? 0
      : Math.sin(t * 0.32 + 1.2) * 2.4 + s.bodyLean;
    const blinkOpen = s.blinkPhase < 1
      ? 1 - Math.sin(s.blinkPhase * Math.PI) * 0.95 : 1;
    const eyeOpen = blinkOpen * (1 - sleepy * 0.94)
      * (1 - s.stretch * 0.75) * s.exprEye;

    ctx.clearRect(0, 0, W, H);
    ell(240 + lie * 6, 672, 96 + sit * 40 + lie * 92,
      14 + lie * 3, 'rgba(0,0,0,.30)');
    if (sit > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp((sit - 0.2) / 0.8, 0, 1);
      ell(240, 666, 144, 19, CREAM_SHADE, 0, true);
      ell(240, 663, 131, 15, CREAM);
      ctx.restore();
    }
    if (lie > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp((lie - 0.4) / 0.6, 0, 1);
      ell(104, 620, 102, 34, CREAM, 0, true);
      ell(104, 612, 88, 27, '#fff8e2');
      ctx.restore();
    }

    ctx.save();
    // Whole-figure pose transform, anchored at the ground.
    ctx.translate(240 + weightShift * (1 - lie)
      + lie * 185 + Math.sin(lie * Math.PI) * 36,
      680 - lie * 24);
    ctx.rotate((sway * 0.013 + swing * 0.02 + s.listenAmp * 0.035
      + hop * s.tickleSide * 0.02)
      * (1 - lie) - lie * 1.38);
    const poseScale = 1 - lie * 0.42;
    // Body follows the head turn at about half angle:
    // foreshorten instead of staying a flat card.
    ctx.scale(poseScale * (1 + sit * 0.04)
        * (1 - Math.abs(s.headX) * 0.055),
      poseScale * (1 - sit * 0.17 + s.stretch * 0.02 + breath * 0.003)
        * (1 - Math.abs(s.headY) * 0.035));
    ctx.translate(-240, -680 + bodyY);
    // Sprite rect centred in the stage.
    ctx.translate((W - SPRITE_W) / 2, 8);

    // Until every layer arrives, the flat composite (same
    // pixels) stands in; then parts take over seamlessly.
    if (layersReady < FELIS2D_LAYERS.length) {
      if (sprite) ctx.drawImage(sprite, 0, 0, SPRITE_W, SPRITE_H);
      ctx.restore();
      return;
    }

    function jointTransform(def, rot, scaleX, scaleY) {
      ctx.translate(def.joint[0] * SPRITE_W, def.joint[1] * SPRITE_H);
      ctx.rotate(rot);
      ctx.scale(scaleX, scaleY);
      ctx.translate(-def.joint[0] * SPRITE_W, -def.joint[1] * SPRITE_H);
    }
    // Draw one layer; chain applies a parent joint first
    // (forearm follows upper arm, shoe follows leg).
    function part(name, rot = 0, scaleX = 1, scaleY = 1,
      chain = null, opts = null) {
      const def = LAYER_DEF[name];
      const img = layerImgs[name];
      if (!def || !img) return;
      ctx.save();
      // +-30deg turn parallax by layer depth.
      const depth = LAYER_DEPTH[name] || 0;
      const yaw = s.headX * FELIS2D_TURN_DEG * Math.PI / 180;
      const pitch = s.headY * FELIS2D_TURN_DEG * Math.PI / 180;
      ctx.translate(Math.sin(yaw) * depth,
        Math.sin(pitch) * depth * 0.72);
      if (chain) {
        jointTransform(LAYER_DEF[chain[0]], chain[1],
          chain[2] ?? 1, chain[3] ?? 1);
      }
      if (opts?.dx || opts?.dy) ctx.translate(opts.dx || 0, opts.dy || 0);
      jointTransform(def, rot, scaleX, scaleY);
      if (opts?.skew) ctx.transform(1, 0, opts.skew, 1, 0, 0);
      ctx.drawImage(img, def.x * SPRITE_W, def.y * SPRITE_H,
        def.w * SPRITE_W, def.h * SPRITE_H);
      ctx.restore();
    }

    const flutter = still ? 0 : Math.sin(t * 9);
    const talkGesture = s.talking && !still
      ? Math.sin(t * 2.7) * 0.045 + Math.sin(t * 4.3 + 1) * 0.02 : 0;
    const armL = -swing * 0.16 - sit * 0.22 + lie * 0.08
      + hop * 0.35 + s.stretch * 2.0 + s.armLagL + talkGesture
      + (still ? 0 : Math.sin(t * 0.45 - 1) * 0.02) * (1 - lie);
    const armR = swing * 0.16 + sit * 0.22 - lie * 0.08
      - hop * 0.35 - s.stretch * 2.0 + s.armLagR - talkGesture
      - s.wave * 2.15 - s.listenAmp * 0.15
      + (still ? 0 : Math.sin(t * 0.45 + 1) * 0.02) * (1 - lie);
    const foreL = -0.06 - swing * 0.10 - sit * 0.38
      - hop * 0.15 - s.stretch * 0.35 + s.armLagL * 1.6
      + talkGesture * 1.8;
    const foreR = 0.06 + swing * 0.10 + sit * 0.38
      + hop * 0.15 + s.stretch * 0.35 + s.armLagR * 1.6
      - talkGesture * 1.8
      - s.wave * (0.45 - flutter * 0.35) - s.listenAmp * 2.3;
    const hairSwing = still ? 0 : s.hairLag * 0.012;
    const tailSwing = still ? 0
      : Math.sin(t * 0.9) * 0.045 + s.hairLag * 0.02 + swing * 0.05;

    // Back to front, one separated layer at a time.
    part('bodyBase', 0, 1 + breath * 0.002, 1 + breath * 0.003);
    part('tailUpper', tailSwing * 0.7);
    part('tail', tailSwing);
    part('hairBackL', hairSwing + (still ? 0 : Math.sin(t * 0.8) * 0.008));
    part('hairBackR', hairSwing - (still ? 0 : Math.sin(t * 0.8 + 0.7) * 0.008));
    for (const [side, phase, sgn] of [['L', swing, 1], ['R', -swing, -1]]) {
      const thighRot = phase * 0.16 + sgn * sit * 0.26 - sgn * lie * 0.04;
      const thighScaleY = 1 - sit * 0.14;
      part(`leg${side}`, thighRot, 1, thighScaleY);
      part(`shoe${side}`, -phase * 0.10 + sgn * sit * 0.10, 1, 1,
        [`leg${side}`, thighRot, 1, thighScaleY]);
    }
    part('skirt', s.skirtLag - swing * 0.03 + lie * 0.06,
      1 + sit * 0.07 + Math.abs(s.skirtLag) * 0.25, 1,
      null, { skew: s.skirtLag * 0.45 });
    part('torso', 0, 1 + breath * 0.004, 1 + breath * 0.006,
      null, { dy: breath * 0.7 });
    part('armL', armL);
    part('armR', armR);
    part('sleeveL', armL * 0.55, 1, 1, ['armL', armL * 0.45]);
    part('sleeveR', armR * 0.55, 1, 1, ['armR', armR * 0.45]);
    part('strandL', hairSwing * 1.6
      + (still ? 0 : Math.sin(t * 1.1) * 0.01));
    part('strandR', hairSwing * 1.6
      - (still ? 0 : Math.sin(t * 1.1 + 0.9) * 0.01));
    part('foreL', foreL, 1, 1, ['armL', armL]);
    part('foreR', foreR, 1, 1, ['armR', armR]);
    part('chestBow', sway * 0.01, 1 + breath * 0.01, 1 + breath * 0.01,
      null, { dy: breath * 0.9 });

    // Head group: gaze with lag (eyes lead, head follows),
    // talking nod, listening lean, fake-3D turn via
    // squeeze + skew, expression tilt.
    const nod = s.talking && !still
      ? (Math.sin(t * 8.5) * 0.011 + Math.sin(t * 3.1) * 0.008)
        * (1 - lie) : 0;
    const headRot = (s.tilt + s.headX * 0.055 + s.exprTilt)
        * (1 - lie * 0.6) + nod
      + (still ? 0 : Math.sin(t * 0.45 - 0.5) * 0.012) * (1 - lie)
      + s.listenAmp * 0.05 - s.stretch * 0.06 + lie * 0.12
      + s.hairLag * 0.004;
    const hj = LAYER_DEF.face.joint;
    ctx.save();
    ctx.translate(hj[0] * SPRITE_W + s.headX * 7 + s.listenAmp * 2,
      hj[1] * SPRITE_H + s.headY * 6.5 + breath * 1.0);
    ctx.rotate(headRot);
    // 30deg foreshortening: cos(30)=0.866 for a plane;
    // 0.90/0.93 keeps the anime face readable while the
    // depth parallax above sells the turn.
    ctx.transform(1 - Math.abs(s.headX) * 0.10, s.headX * 0.018,
      s.headY * 0.012, 1 - Math.abs(s.headY) * 0.07, 0, 0);
    ctx.translate(-hj[0] * SPRITE_W, -hj[1] * SPRITE_H);

    part('face');
    part('bangs', hairSwing * 0.4);
    // Far lock compresses against the cheek, near lock
    // opens out, as in a real 30deg head turn.
    part('lockL', hairSwing + (still ? 0 : Math.sin(t * 0.9) * 0.006),
      1 - Math.max(0, s.headX) * 0.16 + Math.max(0, -s.headX) * 0.05);
    part('lockR', hairSwing - (still ? 0 : Math.sin(t * 0.9 + 0.7) * 0.006),
      1 - Math.max(0, -s.headX) * 0.16 + Math.max(0, s.headX) * 0.05);
    // Ears twitch on their own springs (tickle / listening).
    const earTwitch = hop * 0.12 + s.listenAmp * 0.05
      + (still ? 0 : Math.sin(t * 1.7) * 0.008);
    part('earL', -earTwitch);
    part('earR', earTwitch);
    // Eyes: separated layers squash for blink/expression
    // and shift with the gaze; brows follow expression.
    // Socket stays put (lashes/eye-white are painted);
    // only the separated painted iris travels. A drawn
    // ellipse over the eye read as a second iris and was
    // removed 2026-12-23. Far eye foreshortens more.
    const gazeDx = s.gazeX * 3.0;
    const gazeDy = s.gazeY * 2.0;
    for (const side of ['L', 'R']) {
      const far = side === 'L'
        ? Math.max(0, s.headX) : Math.max(0, -s.headX);
      const eyeScaleX = 1 - far * 0.22;
      part(`eye${side}`, 0, eyeScaleX, Math.max(0.08, eyeOpen));
      part(`iris${side}`, 0, eyeScaleX, Math.max(0.08, eyeOpen),
        null, { dx: gazeDx, dy: gazeDy });
      part(`brow${side}`, s.exprBrow * (side === 'L' ? -0.06 : 0.06),
        eyeScaleX, 1, null,
        { dy: -s.exprBrow * 1.6 + gazeDy * 0.4 });
    }
    // Mouth layer opens with the voice; a drawn inner
    // mouth appears once she is really talking.
    const mouth = s.mouth;
    part('mouth', 0, 1 + mouth * 0.25, 1 + mouth * 1.6);
    part('hairRibbon', hairSwing * 1.2
      + (still ? 0 : Math.sin(t * 1.3) * 0.012));

    // Face overlays in head space (normalized sprite xy).
    ctx.save();
    ctx.scale(SPRITE_W, SPRITE_H);
    if (eyeOpen < 0.98) {
      ctx.strokeStyle = 'rgba(150,100,55,.85)';
      ctx.lineWidth = 0.0035;
      ctx.lineCap = 'round';
      for (const [ex, ey] of SPRITE_EYES) {
        ctx.beginPath();
        ctx.moveTo(ex - 0.032, ey + 0.002);
        ctx.quadraticCurveTo(ex, ey + 0.011, ex + 0.032, ey + 0.002);
        ctx.stroke();
      }
    }
    if (s.exprBlush > 0.02) {
      ctx.save();
      ctx.globalAlpha = s.exprBlush * 0.5;
      ell(0.345, 0.157, 0.030, 0.010, '#f2a0a0');
      ell(0.565, 0.152, 0.030, 0.010, '#f2a0a0');
      ctx.restore();
    }
    if (sleepy > 0.5 && mouth < 0.07) {
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.002, 0.009,
        0.005 + Math.max(0, breath) * 0.003, '#b85c68');
    } else if (mouth >= 0.07) {
      const vowel = still ? 0.5
        : 0.5 + 0.5 * Math.sin(t * 6.3 + mouth * 4);
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + mouth * 0.004,
        0.009 + mouth * (0.007 + vowel * 0.007),
        0.003 + mouth * (0.012 - vowel * 0.005), '#9c4250');
      if (mouth > 0.35) {
        ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + mouth * 0.001,
          0.007 + mouth * 0.005, 0.0022, 'rgba(255,250,240,.9)');
      }
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.006 + mouth * 0.008,
        0.008 + mouth * 0.008, 0.003 + mouth * 0.005, '#d97b84');
    } else if (s.exprSmile > 0.05) {
      ctx.beginPath();
      ctx.moveTo(SPRITE_MOUTH[0] - 0.022, SPRITE_MOUTH[1] - 0.002);
      ctx.quadraticCurveTo(SPRITE_MOUTH[0],
        SPRITE_MOUTH[1] + 0.008 + s.exprSmile * 0.007,
        SPRITE_MOUTH[0] + 0.022, SPRITE_MOUTH[1] - 0.002);
      ctx.strokeStyle = 'rgba(160,90,90,.85)';
      ctx.lineWidth = 0.0032;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore(); // head group
    ctx.restore(); // sprite space + pose transform

    if (sleepy > 0.35) {
      ctx.save();
      ctx.fillStyle = '#bcd6f5';
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i += 1) {
        const phase = still ? i / 3 : ((t * 0.16 + i / 3) % 1);
        ctx.globalAlpha = sleepy * Math.sin(phase * Math.PI) * 0.9;
        ctx.font = `700 ${22 + i * 11}px system-ui, sans-serif`;
        ctx.fillText('Z', 96 + phase * 34 + i * 8,
          528 - phase * 74 - i * 6);
      }
      ctx.restore();
    }
  }

  function draw() {
    if (sprite || layersReady) drawIllustrated();
    else drawProcedural();
  }

  function step(now) {
    raf = 0;
    if (!s.enabled || s.reduced) return;
    raf = requestAnimationFrame(step);
    if (now - lastDraw < frameMs) return; // up to 60fps
    const dt = clamp((now - last) / 1000, 0, 0.05) || 0.033;
    last = now;
    lastDraw = now;
    s.t += dt;
    s.mouth = ease(s.mouth, s.mouthTarget, dt, 18);
    // Eyes lead, head follows with lag (Live2D gaze).
    s.gazeX = ease(s.gazeX, s.gazeTX, dt, 9);
    s.gazeY = ease(s.gazeY, s.gazeTY + s.exprGazeY, dt, 9);
    s.headX = ease(s.headX, s.gazeTX, dt, 3.6);
    s.headY = ease(s.headY, s.gazeTY + s.exprGazeY, dt, 3.6);
    s.tilt = ease(s.tilt, s.tiltT, dt, 5);
    s.listenAmp = ease(s.listenAmp, s.listening ? 1 : 0, dt, 6);
    // Pose changes take about a second: slow enough to read
    // as sitting down / lying down / getting up, never a snap.
    s.sit = ease(s.sit, s.sitT, dt, 2.6);
    s.lie = ease(s.lie, s.lieT, dt, 2.2);
    s.sleepy = ease(s.sleepy, s.sleepyT, dt, 1.6);
    if (s.stretchT && s.t > s.stretchUntil) s.stretchT = 0;
    if (s.waveT && s.t > s.waveUntil) s.waveT = 0;
    s.stretch = ease(s.stretch, s.stretchT, dt, 5);
    s.wave = ease(s.wave, s.waveT, dt, 6);
    s.walkAmp = ease(s.walkAmp,
      s.moving && s.sitT === 0 && s.lieT === 0 ? 1 : 0, dt, 4);
    if (s.walkAmp > 0.01) s.walkPhase += dt * 7.2;
    // Always front-facing (2026-12-23): walking reads
    // through leg/arm swing and bob, never a view swap.
    if (s.blinkPhase < 1) s.blinkPhase = Math.min(1, s.blinkPhase + dt / 0.19);
    if (s.ticklePhase < 1) {
      s.ticklePhase = Math.min(1, s.ticklePhase + dt / 1.1);
    }
    // Secondary-motion springs: hair, skirt and arms
    // chase the body sway / walk / tickle with lag and a
    // little overshoot, each at its own stiffness.
    const tickleKick = s.ticklePhase < 1
      ? Math.sin(s.ticklePhase * Math.PI) * s.tickleSide : 0;
    const spring = (pos, vel, target, stiff, damp) => {
      vel += ((target - pos) * stiff - vel * damp) * dt;
      return [pos + vel * dt, vel];
    };
    [s.hairLag, s.hairVel] = spring(s.hairLag, s.hairVel,
      Math.sin(s.t * 0.45 - 0.9) * 5
        - s.walkAmp * Math.sin(s.walkPhase) * 4
        - s.headX * 3 + tickleKick * 6, 26, 6.5);
    [s.skirtLag, s.skirtVel] = spring(s.skirtLag, s.skirtVel,
      Math.sin(s.t * 0.45 - 1.1) * 0.016
        - s.walkAmp * Math.sin(s.walkPhase) * 0.035
        + tickleKick * 0.03, 18, 5.2);
    [s.armLagL, s.armVelL] = spring(s.armLagL, s.armVelL,
      Math.sin(s.t * 0.45 - 1.4) * 0.018 - tickleKick * 0.05,
      14, 4.6);
    [s.armLagR, s.armVelR] = spring(s.armLagR, s.armVelR,
      Math.sin(s.t * 0.45 - 0.6) * 0.018 + tickleKick * 0.05,
      14, 4.6);
    [s.bodyLean, s.bodyVel] = spring(s.bodyLean, s.bodyVel,
      tickleKick * 5 - s.headX * 1.5, 10, 4.2);
    // Expression parameters ease toward the active face;
    // a scene expires back to neutral on its own.
    if (s.scene && s.t > s.sceneUntil) s.scene = null;
    const face = EXPRESSIONS[s.expression || s.scene]
      || EXPRESSIONS.neutral;
    s.exprEye = ease(s.exprEye, face.eye, dt, 7);
    s.exprBlush = ease(s.exprBlush, face.blush, dt, 5);
    s.exprBrow = ease(s.exprBrow, face.brow, dt, 7);
    s.exprSmile = ease(s.exprSmile, face.smile, dt, 7);
    s.exprTilt = ease(s.exprTilt, face.tilt, dt, 5);
    s.exprGazeY = ease(s.exprGazeY, face.gazeY, dt, 5);
    if (!document.hidden) {
      const drawStart = performance.now();
      draw();
      drawMsEma = drawMsEma * 0.9
        + (performance.now() - drawStart) * 0.1;
      // Adaptive rate: long frames drop to 30fps so the
      // tablet never falls behind; short frames restore 60.
      if (drawMsEma > 11) frameMs = 1000 / 30;
      else if (drawMsEma < 6) frameMs = FELIS2D_FRAME_MS;
    }
  }

  function start() {
    if (s.reduced) { draw(); return; }
    if (!raf) {
      last = performance.now();
      lastDraw = 0;
      raf = requestAnimationFrame(step);
    }
  }
  function drawIfStill() {
    if (s.enabled && s.reduced) draw();
  }

  draw(); // first frame even before she is shown
  return {
    setEnabled(enabled) {
      s.enabled = enabled;
      if (enabled) start();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    setReduced(reduced) {
      s.reduced = reduced;
      if (s.enabled) start();
    },
    setMouth(level) {
      s.mouthTarget = clamp(level, 0, 1);
      if (s.reduced) { s.mouth = s.mouthTarget; drawIfStill(); }
    },
    blink() { if (!s.reduced) s.blinkPhase = 0; },
    gaze(x, y = 0, tilt = 0) {
      s.gazeTX = clamp(x, -1, 1);
      s.gazeTY = clamp(y, -1, 1);
      s.tiltT = clamp(tilt, -0.12, 0.12);
      if (s.reduced) {
        s.gazeX = s.gazeTX; s.gazeY = s.gazeTY;
        s.headX = s.gazeTX; s.headY = s.gazeTY; s.tilt = s.tiltT;
        drawIfStill();
      }
    },
    // Walk toward the TV box / back: front-facing leg
    // and arm swing while the stage slides.
    setMoving(dir = 0) { s.moving = dir ? Math.sign(dir) : 0; },
    setPose(pose) {
      if (!FELIS2D_POSES.includes(pose)) return;
      // Lying / sleeping were removed 2026-12-22.
      pose = 'stand';
      s.pose = pose;
      s.sitT = pose === 'sit' ? 1 : 0;
      s.lieT = pose === 'lie' || pose === 'sleep' ? 1 : 0;
      s.sleepyT = pose === 'sleep' ? 1 : 0;
      if (s.reduced) {
        s.sit = s.sitT; s.lie = s.lieT; s.sleepy = s.sleepyT;
        drawIfStill();
      }
    },
    gesture(name) {
      if (s.reduced || !FELIS2D_GESTURES.includes(name)) return;
      if (name === 'stretch') {
        s.stretchT = 1;
        s.stretchUntil = s.t + 1.9;
      } else {
        s.waveT = 1;
        s.waveUntil = s.t + 2.4;
      }
    },
    setTalking(talking) { s.talking = talking; drawIfStill(); },
    setListening(listening) {
      s.listening = listening;
      if (s.reduced) { s.listenAmp = listening ? 1 : 0; drawIfStill(); }
    },
    tickle(zone = 'side', side = 1) {
      if (s.reduced) return;
      s.tickleSide = side < 0 ? -1 : 1;
      s.ticklePhase = 0;
    },
    // Scene/expression faces: eased parameters above.
    // A scene holds for a few seconds, then fades out;
    // an expression pins while its sentence plays.
    setScene(scene, holdS = 6) {
      s.scene = EXPRESSIONS[scene] ? scene : null;
      s.sceneUntil = s.t + clamp(holdS, 1, 30);
    },
    clearScene() { s.scene = null; },
    setExpression(expression) {
      s.expression = EXPRESSIONS[expression] ? expression : null;
      drawIfStill();
    },
  };
}
