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
// squeeze. Same-origin sprites only, no library/WASM,
// 30fps, paused while hidden; the procedural figure below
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
export const FELIS2D_POSES = ['stand', 'sit', 'lie', 'sleep'];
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
    joint: [0.49, 0.20],
    poly: [[0.10, 0.10], [0.14, 0.04], [0.30, 0.01], [0.50, 0],
      [0.68, 0.01], [0.82, 0.05], [0.87, 0.11], [0.83, 0.185],
      [0.70, 0.215], [0.58, 0.20], [0.49, 0.215], [0.38, 0.20],
      [0.26, 0.215], [0.13, 0.19], [0.09, 0.15]],
  },
  // Arms split at the elbow, legs at the knee; polygons
  // overlap so bends never open a gap, and forearm/shin
  // transforms chain to the upper arm/thigh.
  armL: {
    joint: [0.205, 0.235],
    poly: [[0.22, 0.21], [0.12, 0.225], [0.09, 0.315], [0.13, 0.34],
      [0.145, 0.42], [0.25, 0.42], [0.26, 0.32], [0.26, 0.235]],
  },
  foreL: {
    joint: [0.19, 0.40],
    poly: [[0.13, 0.36], [0.25, 0.36], [0.235, 0.40], [0.24, 0.565],
      [0.175, 0.575], [0.145, 0.52], [0.15, 0.40]],
  },
  armR: {
    joint: [0.755, 0.235],
    poly: [[0.74, 0.21], [0.84, 0.225], [0.87, 0.315], [0.83, 0.34],
      [0.815, 0.42], [0.71, 0.42], [0.70, 0.32], [0.70, 0.235]],
  },
  foreR: {
    joint: [0.77, 0.40],
    poly: [[0.83, 0.36], [0.71, 0.36], [0.725, 0.40], [0.72, 0.565],
      [0.785, 0.575], [0.815, 0.52], [0.81, 0.40]],
  },
  skirt: {
    joint: [0.48, 0.36],
    poly: [[0.26, 0.345], [0.70, 0.345], [0.97, 0.575], [0.88, 0.605],
      [0.48, 0.615], [0.09, 0.605], [0.02, 0.575]],
  },
  legL: {
    joint: [0.285, 0.585],
    poly: [[0.20, 0.585], [0.37, 0.585], [0.375, 0.775], [0.195, 0.775],
      [0.19, 0.68]],
  },
  shinL: {
    joint: [0.285, 0.75],
    poly: [[0.195, 0.72], [0.375, 0.72], [0.39, 0.998], [0.175, 0.998]],
  },
  legR: {
    joint: [0.625, 0.585],
    poly: [[0.54, 0.585], [0.71, 0.585], [0.715, 0.775], [0.535, 0.775],
      [0.53, 0.68]],
  },
  shinR: {
    joint: [0.625, 0.75],
    poly: [[0.535, 0.72], [0.715, 0.72], [0.74, 0.998], [0.515, 0.998]],
  },
};
// Whole-limb outlines: torso is the sprite minus these
// (split parts overlap, so cannot be the cut-out); the
// skirt clip excludes the arms resting over it.
const SPRITE_LIMBS = [
  [[0.22,0.21],[0.12,0.225],[0.09,0.315],[0.13,0.34],[0.15,0.40],[0.145,0.52],[0.175,0.575],[0.24,0.565],[0.235,0.40],[0.26,0.32],[0.26,0.235]],
  [[0.74,0.21],[0.84,0.225],[0.87,0.315],[0.83,0.34],[0.81,0.40],[0.815,0.52],[0.785,0.575],[0.72,0.565],[0.725,0.40],[0.70,0.32],[0.70,0.235]],
  [[0.20,0.585],[0.37,0.585],[0.39,0.998],[0.175,0.998],[0.19,0.68]],
  [[0.54,0.585],[0.71,0.585],[0.74,0.998],[0.515,0.998],[0.53,0.68]],
];
// Overlay landmarks.
const SPRITE_EYES = [[0.405, 0.12], [0.59, 0.12]];
const SPRITE_MOUTH = [0.50, 0.155];

const W = 480;
const H = 702;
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

export function createFelis2D(canvas) {
  const ctx = canvas?.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  canvas.width = W;
  canvas.height = H;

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
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      sprite = img;
      spriteTorso = maskedSprite([SPRITE_PARTS.head.poly,
        SPRITE_PARTS.skirt.poly, ...SPRITE_LIMBS]);
      spriteSkirt = maskedSprite(SPRITE_LIMBS.slice(0, 2));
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
      ? Math.sin(s.ticklePhase * Math.PI) : 0;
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
      * (1 - s.stretch * 0.75);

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
      ? Math.sin(s.ticklePhase * Math.PI) : 0;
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
    ctx.translate(240 + lie * 185 + Math.sin(lie * Math.PI) * 36,
      680 - lie * 24);
    ctx.rotate((sway * 0.011 + swing * 0.02 + s.listenAmp * 0.035)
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
    ell(0.49, 0.205, 0.06, 0.026, SKIN_SHADE);
    ell(0.49, 0.23, 0.14, 0.034, CREAM);
    ctx.beginPath();
    ctx.moveTo(0.27, 0.225);
    ctx.lineTo(0.69, 0.225);
    ctx.lineTo(0.70, 0.36);
    ctx.lineTo(0.26, 0.36);
    ctx.closePath();
    ctx.fillStyle = '#2b7f88';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.29, 0.35);
    ctx.lineTo(0.67, 0.35);
    ctx.lineTo(0.86, 0.58);
    ctx.quadraticCurveTo(0.48, 0.61, 0.11, 0.58);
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
    // chain: parent transform; img: masked variant.
    function part(name, rot, scaleX = 1, scaleY = 1, img = null,
      chain = null) {
      const { poly } = SPRITE_PARTS[name];
      ctx.save();
      if (chain) {
        jointTransform(SPRITE_PARTS[chain[0]], chain[1],
          chain[2] ?? 1, chain[3] ?? 1);
      }
      jointTransform(SPRITE_PARTS[name], rot, scaleX, scaleY);
      ctx.scale(215, 672);
      clipPoly(poly);
      ctx.drawImage(img || sprite, 0, 0, 1, 1);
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
    // Skirt sways with lag (masked variant, arms erased).
    part('skirt',
      (still ? 0 : Math.sin(t * 0.45 - 1.1) * 0.014) - swing * 0.03
        + lie * 0.06,
      1 + sit * 0.07, 1, spriteSkirt);
    // Torso: masked variant.
    ctx.save();
    ctx.scale(215, 672);
    ctx.drawImage(spriteTorso || sprite, 0, 0, 1, 1);
    ctx.restore();
    // Arms: sway/swing, lap when sitting, up for
    // tickle/stretch/wave, one raised to listen.
    // Elbow bend keeps a raised arm from reading as a
    // rigid plank: wave flutters the forearm, sitting
    // folds hands into her lap, listening raises a hand.
    const flutter = still ? 0 : Math.sin(t * 9);
    const armL = -swing * 0.16 - sit * 0.22 + lie * 0.08
      + hop * 0.35 + s.stretch * 2.0
      + (still ? 0 : Math.sin(t * 0.45 - 1) * 0.02) * (1 - lie);
    const armR = swing * 0.16 + sit * 0.22 - lie * 0.08
      - hop * 0.35 - s.stretch * 2.0
      - s.wave * 2.15 - s.listenAmp * 0.15
      + (still ? 0 : Math.sin(t * 0.45 + 1) * 0.02) * (1 - lie);
    const foreL = -0.06 - swing * 0.10 - sit * 0.38
      - hop * 0.15 - s.stretch * 0.35;
    const foreR = 0.06 + swing * 0.10 + sit * 0.38
      + hop * 0.15 + s.stretch * 0.35
      - s.wave * (0.45 - flutter * 0.35) - s.listenAmp * 2.3;
    part('foreL', foreL, 1, 1, null, ['armL', armL]);
    part('armL', armL);
    part('foreR', foreR, 1, 1, null, ['armR', armR]);
    part('armR', armR);
    // Head: gaze, nod, listening lean, hair lag.
    const nod = s.talking && !still
      ? Math.sin(t * 8.5) * 0.014 * (1 - lie) : 0;
    const headRot = (s.tilt + s.gazeX * 0.05) * (1 - lie * 0.6) + nod
      + (still ? 0 : Math.sin(t * 0.45 - 0.5) * 0.012) * (1 - lie)
      + s.listenAmp * 0.05 - s.stretch * 0.06 + lie * 0.12
      + s.hairLag * 0.006;
    ctx.save();
    const hj = SPRITE_PARTS.head.joint;
    ctx.translate(hj[0] * 215 + s.gazeX * 5 + s.listenAmp * 2,
      hj[1] * 672 + s.gazeY * 4 + breath * 1.1);
    ctx.rotate(headRot);
    ctx.translate(-hj[0] * 215, -hj[1] * 672);
    ctx.scale(215, 672);
    clipPoly(SPRITE_PARTS.head.poly);
    ctx.drawImage(sprite, 0, 0, 1, 1);
    ctx.restore();
    // Overlays in head space (same transform, no clip).
    ctx.save();
    ctx.translate(hj[0] * 215 + s.gazeX * 5 + s.listenAmp * 2,
      hj[1] * 672 + s.gazeY * 4 + breath * 1.1);
    ctx.rotate(headRot);
    ctx.translate(-hj[0] * 215, -hj[1] * 672);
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
    const mouth = s.mouth;
    if (sleepy > 0.5 && mouth < 0.07) {
      skinPatch(SPRITE_MOUTH[0], SPRITE_MOUTH[1], 0.034, 0.011);
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.002, 0.011,
        0.006 + Math.max(0, breath) * 0.003, '#b85c68');
    } else if (mouth >= 0.07) {
      skinPatch(SPRITE_MOUTH[0], SPRITE_MOUTH[1], 0.036, 0.012);
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + mouth * 0.004,
        0.012 + mouth * 0.014, 0.003 + mouth * 0.011, '#9c4250');
      ell(SPRITE_MOUTH[0], SPRITE_MOUTH[1] + 0.006 + mouth * 0.008,
        0.010 + mouth * 0.01, 0.003 + mouth * 0.006, '#d97b84');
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
    if (now - lastDraw < 33) return; // ~30fps is plenty
    const dt = clamp((now - last) / 1000, 0, 0.05) || 0.033;
    last = now;
    lastDraw = now;
    s.t += dt;
    s.mouth = ease(s.mouth, s.mouthTarget, dt, 18);
    s.gazeX = ease(s.gazeX, s.gazeTX, dt, 5);
    s.gazeY = ease(s.gazeY, s.gazeTY, dt, 5);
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
    // Facing: profile walking, back while idling upright,
    // front for poses/gestures/talking/listening.
    const upright = s.sitT === 0 && s.lieT === 0;
    const frontYaw = Math.round(s.yawTarget / 360) * 360;
    if (s.moving && upright) {
      s.yawTarget = frontYaw + 90;
      s.turnHoldUntil = 0;
    } else if (!upright || s.talking || s.listening
        || s.stretchT || s.waveT) {
      s.yawTarget = frontYaw;
      s.turnHoldUntil = 0;
      s.nextTurnAt = Math.max(s.nextTurnAt, s.t + 20);
    } else if (s.turnHoldUntil && s.t > s.turnHoldUntil
        && Math.abs(s.yawTarget - s.yaw) < 4) {
      s.yawTarget += 180;
      s.turnHoldUntil = 0;
      s.nextTurnAt = s.t + 35 + Math.random() * 45;
    } else if (!s.turnHoldUntil && s.t > s.nextTurnAt
        && Math.abs(s.yawTarget - s.yaw) < 4) {
      s.yawTarget += 180;
      s.turnHoldUntil = s.t + 4.5 + Math.random() * 2.5;
    }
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
    // Hair spring: chases the body sway/walk with lag.
    const hairTarget = Math.sin(s.t * 0.45 - 0.9) * 5
      - s.walkAmp * Math.sin(s.walkPhase) * 4;
    s.hairVel += ((hairTarget - s.hairLag) * 26 - s.hairVel * 6.5) * dt;
    s.hairLag += s.hairVel * dt;
    if (!document.hidden) draw();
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
        s.gazeX = s.gazeTX; s.gazeY = s.gazeTY; s.tilt = s.tiltT;
        drawIfStill();
      }
    },
    // Walking was removed 2026-12-22: she stays centred.
    setMoving() { s.moving = 0; },
    setPose(pose) {
      if (!FELIS2D_POSES.includes(pose)) return;
      // Lying / sleeping were removed 2026-12-22.
      if (pose === 'lie' || pose === 'sleep') pose = 'sit';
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
    // Scene pose libraries live in the 3D figure; the 2D
    // fallback keeps the same API and simply stays loose.
    setScene() {},
    clearScene() {},
  };
}
