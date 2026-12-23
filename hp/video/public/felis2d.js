// Full-body 2D Felis for the HomePanel Web panel: the
// avatar illustration extended to a full body (balanced
// proportions), drawn part by part -- head, arms, skirt,
// legs clipped from the one sprite and transformed around
// their joints, torso as the remainder -- Live2D-style:
// breathing, hair/skirt sway, blinking, gaze, mouth level,
// walking swing, talking nod, listening lean, tap tickle,
// and free poses (stand/sit/lie/sleep + stretch/wave)
// blended continuously. A turnaround sheet (front/side/
// back/from-above/from-below) lets her walk in profile,
// turn her back while idling, and be seen from above or
// below on a strong gaze; view swaps hide in a rotation
// squeeze. Same-origin sprites only, no library/WASM;
// parts are pre-cut into cropped canvases at load and the
// stage renders at 2.5x backing resolution with spring
// physics (hair, skirt, arms, head lag) at up to 60fps,
// dropping to 30fps if a frame runs long. Paused while
// hidden; the procedural figure below
// covers pre-load and load failure. felis.js owns
// behaviour and drives this module's state API.

export const FELIS2D_PARTS = [
  'shadow', 'hairBack', 'legL', 'legR', 'shoeL', 'shoeR',
  'armL', 'armR', 'skirt', 'torso', 'sleeveL', 'sleeveR',
  'collar', 'chestBow', 'waistBow', 'neck', 'face', 'earL',
  'earR', 'eyeL', 'eyeR', 'browL', 'browR', 'nose', 'mouth',
  'blushL', 'blushR', 'bangs', 'lockL', 'lockR', 'hairRibbon',
];

// Poses felis.js can ask for; stretch/wave are gestures
// layered over whichever pose she is in.
export const FELIS2D_POSES = ['stand'];
export const FELIS2D_GESTURES = ['stretch', 'wave'];

// Sprite part polygons in normalized coordinates; parts
// are clipped from the one image and rotated around
// their joint, torso is whatever they do not cover.
export const FELIS2D_SPRITE = '/felis/felis-full.webp';
// Turnaround views from the same sheet, one scale, so her
// height matches whichever way she faces.
export const FELIS2D_VIEWS = {
  front: FELIS2D_SPRITE,
  side: '/felis/felis-side.webp',
  back: '/felis/felis-back.webp',
  top: '/felis/felis-top.webp',
  bottom: '/felis/felis-bottom.webp',
};
const SPRITE_PARTS = {
  head: {
    joint: [0.49, 0.19],
    poly: [[0.10, 0.10], [0.14, 0.04], [0.30, 0.01], [0.50, 0],
      [0.68, 0.01], [0.82, 0.05], [0.87, 0.11], [0.83, 0.185],
      [0.70, 0.205], [0.58, 0.19], [0.49, 0.205], [0.38, 0.19],
      [0.26, 0.205], [0.13, 0.185], [0.09, 0.15]],
  },
  // Arms split at the elbow, legs at the knee; polygons
  // overlap so bends never open a gap, and forearm/shin
  // transforms chain to the upper arm/thigh.
  armL: {
    joint: [0.205, 0.22],
    poly: [[0.22, 0.195], [0.12, 0.21], [0.09, 0.30], [0.13, 0.33],
      [0.145, 0.385], [0.25, 0.385], [0.26, 0.305], [0.26, 0.22]],
  },
  foreL: {
    joint: [0.19, 0.345],
    poly: [[0.13, 0.315], [0.25, 0.315], [0.235, 0.35], [0.24, 0.55],
      [0.175, 0.56], [0.145, 0.50], [0.15, 0.35]],
  },
  armR: {
    joint: [0.755, 0.22],
    poly: [[0.74, 0.195], [0.84, 0.21], [0.87, 0.30], [0.83, 0.33],
      [0.815, 0.385], [0.71, 0.385], [0.70, 0.305], [0.70, 0.22]],
  },
  foreR: {
    joint: [0.77, 0.345],
    poly: [[0.83, 0.315], [0.71, 0.315], [0.725, 0.35], [0.72, 0.55],
      [0.785, 0.56], [0.815, 0.50], [0.81, 0.35]],
  },
  skirt: {
    joint: [0.48, 0.335],
    poly: [[0.26, 0.325], [0.70, 0.325], [0.98, 0.545], [0.89, 0.575],
      [0.48, 0.585], [0.08, 0.575], [0.01, 0.545]],
  },
  legL: {
    joint: [0.285, 0.565],
    poly: [[0.20, 0.565], [0.37, 0.565], [0.375, 0.76], [0.195, 0.76],
      [0.19, 0.68]],
  },
  shinL: {
    joint: [0.285, 0.735],
    poly: [[0.195, 0.705], [0.375, 0.705], [0.39, 0.998], [0.175, 0.998]],
  },
  legR: {
    joint: [0.625, 0.565],
    poly: [[0.54, 0.565], [0.71, 0.565], [0.715, 0.76], [0.535, 0.76],
      [0.53, 0.68]],
  },
  shinR: {
    joint: [0.625, 0.735],
    poly: [[0.535, 0.705], [0.715, 0.705], [0.74, 0.998], [0.515, 0.998]],
  },
  // Side hair locks, drawn again over the head with spring
  // lag (the head underneath fills any gap they swing away
  // from) -- the classic Live2D hair-physics read.
  lockL: {
    joint: [0.20, 0.075],
    poly: [[0.24, 0.05], [0.13, 0.07], [0.085, 0.13], [0.10, 0.20],
      [0.16, 0.235], [0.25, 0.225], [0.29, 0.16], [0.28, 0.09]],
  },
  lockR: {
    joint: [0.76, 0.075],
    poly: [[0.72, 0.05], [0.83, 0.07], [0.875, 0.13], [0.86, 0.20],
      [0.80, 0.235], [0.71, 0.225], [0.67, 0.16], [0.68, 0.09]],
  },
};
// Whole-limb outlines: torso is the sprite minus these
// (split parts overlap, so cannot be the cut-out); the
// skirt clip excludes the arms resting over it.
const SPRITE_LIMBS = [
  [[0.22,0.195],[0.12,0.21],[0.09,0.30],[0.13,0.33],[0.15,0.35],[0.145,0.50],[0.175,0.56],[0.24,0.55],[0.235,0.35],[0.26,0.305],[0.26,0.22]],
  [[0.74,0.195],[0.84,0.21],[0.87,0.30],[0.83,0.33],[0.81,0.35],[0.815,0.50],[0.785,0.56],[0.72,0.55],[0.725,0.35],[0.70,0.305],[0.70,0.22]],
  [[0.20,0.565],[0.37,0.565],[0.39,0.998],[0.175,0.998],[0.19,0.68]],
  [[0.54,0.565],[0.71,0.565],[0.74,0.998],[0.515,0.998],[0.53,0.68]],
];
// Overlay landmarks.
const SPRITE_EYES = [[0.40, 0.117], [0.603, 0.117]];
const SPRITE_MOUTH = [0.50, 0.146];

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

  // The illustration sprite; the procedural figure covers
  // the frames before it arrives and any load failure.
  let sprite = null;
  // Turnaround views, loaded after the front sprite so
  // first paint never waits on them; a missing view just
  // keeps her front-facing.
  const viewSprites = {};
  // Masked variants baked at load (torso/skirt): an
  // evenodd clip cannot subtract a sticking-out polygon.
  let spriteTorso = null, spriteSkirt = null;
  // Pre-cut part canvases (cropped to each polygon's bbox)
  // so a frame draws small images instead of clipping the
  // whole 720x2249 sprite a dozen times -- what makes the
  // 2.5x backing store and 60fps affordable on the tablet.
  let partCanvases = null;
  function maskedSprite(exclude) {
    const c = document.createElement('canvas');
    c.width = sprite.width; c.height = sprite.height;
    const g = c.getContext('2d');
    g.drawImage(sprite, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    for (const poly of exclude) {
      poly.forEach(([x, y], i) => (i ? g.lineTo(x * c.width, y * c.height)
        : g.moveTo(x * c.width, y * c.height)));
      g.closePath();
    }
    g.fill();
    return c;
  }
  // Crop one polygon out of an image into its own canvas;
  // returns the canvas plus its normalized bbox so drawing
  // can place it back in sprite space.
  function cutPart(poly, img) {
    const xs = poly.map(([x]) => x), ys = poly.map(([, y]) => y);
    const x0 = Math.max(0, Math.min(...xs) - 0.004);
    const y0 = Math.max(0, Math.min(...ys) - 0.004);
    const x1 = Math.min(1, Math.max(...xs) + 0.004);
    const y1 = Math.min(1, Math.max(...ys) + 0.004);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((x1 - x0) * img.width));
    c.height = Math.max(1, Math.round((y1 - y0) * img.height));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -x0 * img.width, -y0 * img.height);
    g.globalCompositeOperation = 'destination-in';
    g.beginPath();
    poly.forEach(([x, y], i) => {
      const px = (x - x0) * img.width, py = (y - y0) * img.height;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    });
    g.closePath();
    g.fill();
    return { canvas: c, x0, y0, w: x1 - x0, h: y1 - y0 };
  }
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      sprite = img;
      spriteTorso = maskedSprite([SPRITE_PARTS.head.poly,
        SPRITE_PARTS.skirt.poly, ...SPRITE_LIMBS]);
      spriteSkirt = maskedSprite(SPRITE_LIMBS.slice(0, 2));
      partCanvases = {};
      for (const [name, partDef] of Object.entries(SPRITE_PARTS)) {
        partCanvases[name] = cutPart(partDef.poly,
          name === 'skirt' ? spriteSkirt : sprite);
      }
      partCanvases.torso = cutPart(
        [[0.07, 0.18], [0.93, 0.18], [0.93, 0.37], [0.07, 0.37]],
        spriteTorso);
      draw();
    };
    img.onerror = () => { sprite = null; };
    img.src = FELIS2D_SPRITE;
    for (const [view, path] of Object.entries(FELIS2D_VIEWS)) {
      if (view === 'front') continue;
      const viewImg = new Image();
      viewImg.onload = () => { viewSprites[view] = viewImg; };
      viewImg.src = path;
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
    // Facing: yaw 0 front, 90 profile (walking), 180 back;
    // pitch -1 seen from above, +1 from below. She turns
    // her back now and then while idling upright.
    yaw: 0, yawTarget: 0,
    pitch: 0,
    nextTurnAt: 30 + Math.random() * 40,
    turnHoldUntil: 0,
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

  // --- illustration sprite -----------------------------------
  // Same state machine as the procedural figure, but the
  // parts are clipped out of the full-body illustration.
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
    const blinkOpen = s.blinkPhase < 1
      ? 1 - Math.sin(s.blinkPhase * Math.PI) * 0.95 : 1;
    const eyeOpen = blinkOpen * (1 - sleepy * 0.94)
      * (1 - s.stretch * 0.75);

    ctx.clearRect(0, 0, W, H);
    ell(240 + lie * 6, 672, 84 + sit * 40 + lie * 92,
      14 + lie * 3, 'rgba(0,0,0,.30)');
    // Floor mat when sitting (feet plant in front of the
    // skirt, not on a cushion she stands on); mat and
    // pillow fade in late so neither floats ahead of her
    // mid-transition.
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
    // Whole-figure pose transform, anchored at the ground:
    // sitting squashes her toward the cushion, lying
    // reclines her along the floor (head left, feet right).
    // Sine bump keeps her head in canvas mid-recline.
    ctx.translate(240 + weightShift * (1 - lie)
      + lie * 185 + Math.sin(lie * Math.PI) * 36,
      680 - lie * 24);
    ctx.rotate((sway * 0.013 + swing * 0.02 + s.listenAmp * 0.035
      + hop * s.tickleSide * 0.02)
      * (1 - lie) - lie * 1.38);
    const poseScale = 1 - lie * 0.42;
    ctx.scale(poseScale * (1 + sit * 0.04),
      poseScale * (1 - sit * 0.17 + s.stretch * 0.02 + breath * 0.003));
    ctx.translate(-240, -680 + bodyY);
    // Sprite rect: the illustration's own proportions, so
    // she stands narrower than the procedural figure did.
    ctx.translate(132.5, 8);

    // Other angles (profile/back/above/below) as whole
  // turnaround sprites, swapped inside a rotation squeeze.
    const yawNorm = ((s.yaw % 360) + 360) % 360;
    const yawView = yawNorm < 45 || yawNorm >= 315 ? 'front'
      : yawNorm < 135 ? 'side' : yawNorm < 225 ? 'back' : 'side';
    const yawFlip = yawNorm >= 225 && yawNorm < 315 ? -1 : 1;
    const pitchView = s.pitch <= -0.5 ? 'top'
      : s.pitch >= 0.5 ? 'bottom' : null;
    const view = yawView !== 'front' ? yawView : (pitchView || 'front');
    const viewImg = view === 'front' ? sprite : viewSprites[view];
    if (viewImg && (view !== 'front' || Math.abs(s.pitch) > 0.08)) {
      const center = view === 'side' ? (yawFlip > 0 ? 90 : 270)
        : view === 'back' ? 180 : Math.round(s.yaw / 360) * 360;
      const offset = view === 'front' ? 0
        : Math.abs(((s.yaw - center + 540) % 360) - 180);
      const squeezeX = view === 'front' ? 1
        : 0.38 + 0.62 * Math.cos(offset * Math.PI / 90);
      const squeezeY = yawView === 'front'
        ? 1 - 0.18 * Math.sin(Math.PI * Math.min(1, Math.abs(s.pitch)))
        : 1;
      const viewH = (view === 'top' ? 672 * 0.86 : 672)
        * (1 + breath * 0.003);
      const viewW = viewH * viewImg.width / viewImg.height;
      ctx.save();
      ctx.translate(107.5, 672);
      ctx.scale(squeezeX * yawFlip, squeezeY);
      ctx.translate(-107.5, -672);
      const vx = 107.5 - viewW / 2;
      const vy = 672 - viewH;
      if (view === 'side' && walk > 0.02) {
        // Scissor the profile legs below the skirt hem so
        // walking in profile still steps; the upper body
        // drawn over the top hides the clip seam.
        const hipX = vx + viewW * 0.52;
        const hipY = vy + viewH * 0.58;
        // Both profile legs overlap, so draw the leg strip
        // twice: a darkened far leg and the near leg,
        // scissoring around the hip.
        for (const [phase, far] of [[-swing, true], [swing, false]]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(vx + viewW * 0.30, vy + viewH * 0.565,
            viewW * 0.52, viewH * 0.435);
          ctx.clip();
          if (far) ctx.filter = 'brightness(0.72)';
          ctx.translate(hipX, hipY);
          ctx.rotate(-phase * 0.20);
          ctx.translate(-hipX, -hipY);
          ctx.drawImage(viewImg, vx - (far ? 5 : 0), vy, viewW, viewH);
          ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(vx, vy, viewW, viewH * 0.615);
        ctx.clip();
        ctx.drawImage(viewImg, vx, vy, viewW, viewH);
        ctx.restore();
      } else {
        ctx.drawImage(viewImg, vx, vy, viewW, viewH);
      }
      ctx.restore();
      ctx.restore(); // sprite space + pose transform
      return;
    }

    // Underlay plugs gaps rotated parts leave behind.
    ctx.save();
    ctx.scale(215, 672);
    ell(0.49, 0.195, 0.06, 0.026, SKIN_SHADE);
    ell(0.49, 0.22, 0.14, 0.034, CREAM);
    ctx.beginPath();
    ctx.moveTo(0.27, 0.215);
    ctx.lineTo(0.69, 0.215);
    ctx.lineTo(0.70, 0.34);
    ctx.lineTo(0.26, 0.34);
    ctx.closePath();
    ctx.fillStyle = '#2b7f88';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.29, 0.33);
    ctx.lineTo(0.67, 0.33);
    ctx.lineTo(0.86, 0.55);
    ctx.quadraticCurveTo(0.48, 0.58, 0.11, 0.55);
    ctx.closePath();
    ctx.fillStyle = '#256f79';
    ctx.fill();
    ctx.restore();

    function clipPoly(poly) {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i += 1) {
        ctx.lineTo(poly[i][0], poly[i][1]);
      }
      ctx.closePath();
      ctx.clip();
    }
    // Part transforms run in sprite pixel space (rotation
    // would distort in normalized space); only the clip
    // polygon and the image itself are normalized.
    function jointTransform({ joint }, rot, scaleX, scaleY) {
      ctx.translate(joint[0] * 215, joint[1] * 672);
      ctx.rotate(rot);
      ctx.scale(scaleX, scaleY);
      ctx.translate(-joint[0] * 215, -joint[1] * 672);
    }
    // chain: parent transform. Parts draw from their
    // pre-cut canvases; opts adds skew/offset for physics.
    function part(name, rot, scaleX = 1, scaleY = 1, img = null,
      chain = null, opts = null) {
      ctx.save();
      if (chain) {
        jointTransform(SPRITE_PARTS[chain[0]], chain[1],
          chain[2] ?? 1, chain[3] ?? 1);
      }
      if (opts?.dx || opts?.dy) ctx.translate(opts.dx || 0, opts.dy || 0);
      jointTransform(SPRITE_PARTS[name], rot, scaleX, scaleY);
      if (opts?.skew) ctx.transform(1, 0, opts.skew, 1, 0, 0);
      const cut = partCanvases?.[name];
      if (cut && !img) {
        ctx.drawImage(cut.canvas, cut.x0 * 215, cut.y0 * 672,
          cut.w * 215, cut.h * 672);
      } else {
        ctx.scale(215, 672);
        clipPoly(SPRITE_PARTS[name].poly);
        ctx.drawImage(img || sprite, 0, 0, 1, 1);
      }
      ctx.restore();
    }

    // Legs: walk swing with knee flex; sitting thighs
    // spread/foreshorten, shins back toward vertical so
    // feet plant on the floor; lying legs trail.
    for (const [side, phase, sgn] of [['L', swing, 1], ['R', -swing, -1]]) {
      const thighRot = phase * 0.16 + sgn * sit * 0.26 - sgn * lie * 0.04;
      const thighScaleY = 1 - sit * 0.14;
      const kneeBend = -phase * 0.16 - sgn * sit * 0.22 + sgn * lie * 0.03;
      part(`shin${side}`, kneeBend, 1, 1 + sit * 0.08, null,
        [`leg${side}`, thighRot, 1, thighScaleY]);
      part(`leg${side}`, thighRot, 1, thighScaleY);
    }
    // Skirt: spring lag + hem skew (masked, arms erased).
    part('skirt',
      s.skirtLag - swing * 0.03 + lie * 0.06,
      1 + sit * 0.07 + Math.abs(s.skirtLag) * 0.25, 1,
      null, null, { skew: s.skirtLag * 0.45 });
    // Torso: masked variant, breathing around the waist
    // (chest rises a touch more than the shoulders).
    ctx.save();
    ctx.translate(0.49 * 215, 0.34 * 672);
    ctx.scale(1 + breath * 0.004, 1 + breath * 0.006);
    ctx.translate(-0.49 * 215, -0.34 * 672 + breath * 0.7);
    if (partCanvases?.torso) {
      const cut = partCanvases.torso;
      ctx.drawImage(cut.canvas, cut.x0 * 215, cut.y0 * 672,
        cut.w * 215, cut.h * 672);
    } else {
      ctx.scale(215, 672);
      ctx.drawImage(spriteTorso || sprite, 0, 0, 1, 1);
    }
    ctx.restore();
    // Arms: sway/swing, lap when sitting, up for
    // tickle/stretch/wave, one raised to listen.
    // Elbow bend keeps a raised arm from reading as a
    // rigid plank: wave flutters the forearm, sitting
    // folds hands into her lap, listening raises a hand.
    const flutter = still ? 0 : Math.sin(t * 9);
    // Small alternating hand gestures while she talks.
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
    part('foreL', foreL, 1, 1, null, ['armL', armL]);
    part('armL', armL);
    part('foreR', foreR, 1, 1, null, ['armR', armR]);
    part('armR', armR);
    // Head: gaze with lag (eyes lead, head follows),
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
    const hj = SPRITE_PARTS.head.joint;
    function headTransform() {
      ctx.translate(hj[0] * 215 + s.headX * 6.5 + s.listenAmp * 2,
        hj[1] * 672 + s.headY * 4.5 + breath * 1.0);
      ctx.rotate(headRot);
      // Angle X/Y: squeeze and skew read as turning.
      ctx.transform(1 - Math.abs(s.headX) * 0.045, s.headX * 0.02,
        s.headY * 0.014, 1 - Math.abs(s.headY) * 0.02, 0, 0);
      ctx.translate(-hj[0] * 215, -hj[1] * 672);
    }
    ctx.save();
    headTransform();
    if (partCanvases?.head) {
      const cut = partCanvases.head;
      ctx.drawImage(cut.canvas, cut.x0 * 215, cut.y0 * 672,
        cut.w * 215, cut.h * 672);
    } else {
      ctx.scale(215, 672);
      clipPoly(SPRITE_PARTS.head.poly);
      ctx.drawImage(sprite, 0, 0, 1, 1);
    }
    ctx.restore();
    // Hair locks swing over the head on their springs.
    ctx.save();
    headTransform();
    const lockSwing = still ? 0 : s.hairLag * 0.012;
    part('lockL', lockSwing + Math.sin(t * 0.9) * 0.006);
    part('lockR', lockSwing - Math.sin(t * 0.9 + 0.7) * 0.006);
    ctx.restore();
    // Face overlays in head space (same transform, no clip).
    ctx.save();
    headTransform();
    ctx.scale(215, 672);
    // Skin patches feather at the edge and match her
    // skin tone (a hard ellipse reads as a stuck-on oval).
    function skinPatch(cx, cy, rx, ry) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0.35, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,246,228,.96)');
      g.addColorStop(1, 'rgba(255,246,228,0)');
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }
    // Iris gaze: redraw the iris offset toward the look
    // target (eyes move before the head catches up).
    if (eyeOpen > 0.55 && (Math.abs(s.gazeX) > 0.04
        || Math.abs(s.gazeY) > 0.04)) {
      for (const [ex, ey] of SPRITE_EYES) {
        const ix = ex + s.gazeX * 0.0075;
        const iy = ey + s.gazeY * 0.004;
        ell(ix, iy, 0.0135, 0.0105, '#d98a1f');
        ell(ix, iy, 0.007, 0.0075, '#8a4d08');
        ell(ix - 0.004, iy - 0.004, 0.0032, 0.0032,
          'rgba(255,255,255,.95)');
      }
    }
    if (eyeOpen < 0.98) {
      for (const [ex, ey] of SPRITE_EYES) {
        skinPatch(ex, ey, 0.042, 0.014 * (1 - eyeOpen) + 0.003);
        ctx.beginPath();
        ctx.moveTo(ex - 0.036, ey + 0.003);
        ctx.quadraticCurveTo(ex, ey + 0.013, ex + 0.036, ey + 0.003);
        ctx.strokeStyle = 'rgba(122,74,33,.85)';
        ctx.lineWidth = 0.004;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    // Expression: blush and brows ease in/out.
    if (s.exprBlush > 0.02) {
      ctx.save();
      ctx.globalAlpha = s.exprBlush * 0.5;
      ell(0.375, 0.142, 0.032, 0.011, '#f2a0a0');
      ell(0.628, 0.142, 0.032, 0.011, '#f2a0a0');
      ctx.restore();
    }
    if (Math.abs(s.exprBrow) > 0.02) {
      ctx.save();
      ctx.strokeStyle = 'rgba(150,100,45,.8)';
      ctx.lineWidth = 0.0035;
      ctx.lineCap = 'round';
      for (const [ex, dir] of [[SPRITE_EYES[0][0], -1],
          [SPRITE_EYES[1][0], 1]]) {
        ctx.beginPath();
        ctx.moveTo(ex - 0.03, 0.098 - s.exprBrow * 0.004 * dir * dir);
        ctx.quadraticCurveTo(ex, 0.092 - s.exprBrow * 0.006,
          ex + 0.03, 0.098 + s.exprBrow * 0.008 * dir);
        ctx.stroke();
      }
      ctx.restore();
    }
    const mouth = s.mouth;
    if (sleepy > 0.5 && mouth < 0.07) {
      skinPatch(SPRITE_MOUTH[0], SPRITE_MOUTH[1], 0.034, 0.011);
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.002, 0.011,
        0.006 + Math.max(0, breath) * 0.003, '#b85c68');
    } else if (mouth >= 0.07) {
      // Vowel-ish morph: width/height trade off as she
      // talks instead of a plain scaling ellipse.
      const vowel = still ? 0.5
        : 0.5 + 0.5 * Math.sin(t * 6.3 + mouth * 4);
      skinPatch(SPRITE_MOUTH[0], SPRITE_MOUTH[1], 0.036, 0.012);
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + mouth * 0.004,
        0.010 + mouth * (0.008 + vowel * 0.008),
        0.003 + mouth * (0.013 - vowel * 0.005), '#9c4250');
      if (mouth > 0.35) {
        ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + mouth * 0.001,
          0.008 + mouth * 0.006, 0.0025, 'rgba(255,250,240,.9)');
      }
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.006 + mouth * 0.008,
        0.009 + mouth * 0.009, 0.003 + mouth * 0.006, '#d97b84');
    } else if (s.exprSmile > 0.05) {
      skinPatch(SPRITE_MOUTH[0], SPRITE_MOUTH[1], 0.034, 0.011);
      ctx.beginPath();
      ctx.moveTo(SPRITE_MOUTH[0] - 0.026, SPRITE_MOUTH[1] - 0.002);
      ctx.quadraticCurveTo(SPRITE_MOUTH[0],
        SPRITE_MOUTH[1] + 0.010 + s.exprSmile * 0.008,
        SPRITE_MOUTH[0] + 0.026, SPRITE_MOUTH[1] - 0.002);
      ctx.strokeStyle = 'rgba(150,80,80,.85)';
      ctx.lineWidth = 0.0035;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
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
    if (sprite) drawIllustrated();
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
    // Facing: basically always front (2026-12-22: no
    // idle back-turn, no rotation); profile only while
    // walking, which the panel no longer requests.
    const upright = s.sitT === 0 && s.lieT === 0;
    const frontYaw = Math.round(s.yawTarget / 360) * 360;
    s.yawTarget = s.moving && upright
      ? frontYaw + (s.moving < 0 ? -90 : 90) : frontYaw;
    s.turnHoldUntil = 0;
    const yawDiff = s.yawTarget - s.yaw;
    if (yawDiff) {
      const speed = Math.min(220, 40 + Math.abs(yawDiff) * 2.2);
      s.yaw += clamp(yawDiff, -speed * dt, speed * dt);
    }
    // Seen from above/below only on a strong, sustained
    // gaze while upright and facing front.
    const pitchTarget = upright && !s.moving && !s.talking
        && !s.listening && Math.abs(yawDiff) < 4
        && (((s.yaw % 360) + 360) % 360 < 45
          || ((s.yaw % 360) + 360) % 360 > 315)
      ? (s.gazeTY < -0.55 ? -1 : s.gazeTY > 0.55 ? 1 : 0) : 0;
    s.pitch = ease(s.pitch, pitchTarget, dt, 3);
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
    // Walk toward the TV box / back (2026-12-23): profile
    // view facing the travel direction, legs swinging.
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
