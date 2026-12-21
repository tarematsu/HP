// Full-body 2D Felis for the HomePanel Web panel.
//
// A Live2D-style figure drawn procedurally on a 2D canvas:
// every part (back hair, side locks, bangs, ribbon, face,
// eyes, mouth, collar, bows, sleeves, arms, skirt, legs,
// shoes) is its own shape, posed each frame from a small
// state machine -- breathing, hair/skirt sway with lag,
// blinking, gaze, mouth level, walking arm/leg swing,
// talking nod, listening lean and a tap hop. No image
// download, no library, no WASM: the module is the asset,
// drawn into a small canvas at 30fps and paused while the
// page is hidden or the 3D figure is showing, so the 4GB
// Surface Go kiosk cost stays negligible. The bust-up WebP
// in panel.html remains the fallback when canvas 2D is
// unavailable.
//
// felis.js owns behaviour (wandering, speech, listening)
// and drives this module through the same state API as
// felis3d.js, so both figures react identically.
//
// Colours follow the avatar: blonde wavy hair with a cream
// side ribbon, amber eyes, teal dress with a cream collar,
// bows and lace hem.

export const FELIS2D_PARTS = [
  'shadow', 'hairBack', 'legL', 'legR', 'shoeL', 'shoeR',
  'armL', 'armR', 'skirt', 'torso', 'sleeveL', 'sleeveR',
  'collar', 'chestBow', 'waistBow', 'neck', 'face', 'earL',
  'earR', 'eyeL', 'eyeR', 'browL', 'browR', 'nose', 'mouth',
  'blushL', 'blushR', 'bangs', 'lockL', 'lockR', 'hairRibbon',
];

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
    hopPhase: 1,
    hairLag: 0,
    hairVel: 0,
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

  function draw() {
    const t = s.t;
    const still = s.reduced;
    const breath = still ? 0 : Math.sin(t * (Math.PI * 2 / 5.6));
    const sway = still ? 0 : Math.sin(t * 0.45);
    const walk = s.walkAmp;
    const swing = Math.sin(s.walkPhase) * walk;
    const hop = s.hopPhase < 1 ? Math.sin(s.hopPhase * Math.PI) : 0;
    const bob = (still ? 0 : Math.abs(Math.cos(s.walkPhase)) * 5 * walk)
      + breath * 1.6;
    const bodyY = -bob - hop * 26;
    const bodyRot = sway * 0.011 + swing * 0.02
      + s.listenAmp * 0.035;
    const hairSway = s.hairLag + swing * 7;
    const skirtSway = (still ? 0 : Math.sin(t * 0.45 - 1.1) * 4)
      - swing * 9;
    const eyeOpen = s.blinkPhase < 1
      ? 1 - Math.sin(s.blinkPhase * Math.PI) * 0.95 : 1;

    ctx.clearRect(0, 0, W, H);

    // Ground shadow (stays put while she hops/walks).
    ell(240, 672, 118 - hop * 22, 15 - hop * 3, 'rgba(0,0,0,.30)');

    ctx.save();
    ctx.translate(240, 668);
    ctx.rotate(bodyRot);
    ctx.translate(-240, -668 + bodyY);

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
    for (const dir of [-1, 1]) {
      const phase = dir < 0 ? swing : -swing;
      const hipX = 240 + dir * 34;
      const footX = 240 + dir * 40 + phase * 30;
      const lift = Math.max(0, phase) * 16 * walk + hop * 8;
      const footY = 640 - lift;
      const kneeX = (hipX + footX) / 2 + dir * 3;
      const kneeY = 572 - lift * 0.4;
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
      // a hop throws both up, listening raises one a little.
      const raise = hop * 2.1
        + (dir > 0 ? s.listenAmp * 0.35 : 0);
      const angle = dir * (0.32 - raise) + phase * 0.38
        + (still ? 0 : Math.sin(t * 0.45 + dir) * 0.03);
      const elbowX = shoulderX + Math.sin(angle) * 74;
      const elbowY = shoulderY + Math.cos(angle) * 74;
      const fore = angle + dir * (0.16 - raise * 0.35)
        + phase * 0.18;
      const handX = elbowX + Math.sin(fore) * 66;
      const handY = elbowY + Math.cos(fore) * 66;
      capsule(shoulderX, shoulderY + 16, elbowX, elbowY, 30, SKIN);
      capsule(elbowX, elbowY, handX, handY, 25, SKIN);
      ell(handX, handY, 15, 16, SKIN, 0, true);
      armPose.push({ shoulderX, shoulderY, dir });
    }

    // --- dress: skirt, torso, sleeves ----------------------
    const waistY = 408 + breath * 1.4;
    const hemY = 512;
    ctx.beginPath();
    ctx.moveTo(196, waistY);
    ctx.bezierCurveTo(158, 448, 136, 482, 128 + skirtSway, hemY);
    for (let i = 0; i < 7; i += 1) {
      const x0 = 128 + skirtSway + i * 32;
      const wave = ((i % 2) ? 9 : -3) + skirtSway * (i - 3) * 0.22;
      ctx.quadraticCurveTo(x0 + 16, hemY + 16 + wave, x0 + 32, hemY + wave * 0.4);
    }
    ctx.bezierCurveTo(344, 482, 322, 448, 284, waistY);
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
      ctx.quadraticCurveTo(240 + i * 34 + skirtSway * 0.5, 468,
        240 + i * 44 + skirtSway, hemY - 4);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,250,240,.92)';
    for (let i = 0; i < 14; i += 1) {
      const x = 140 + skirtSway + i * 15.4;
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
    const nod = s.talking && !still ? Math.sin(t * 8.5) * 0.014 : 0;
    const headRot = s.tilt + s.gazeX * 0.035 + nod
      + (still ? 0 : Math.sin(t * 0.45 - 0.5) * 0.012)
      + s.listenAmp * 0.05;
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
    if (mouth < 0.07) {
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
    s.walkAmp = ease(s.walkAmp, s.moving ? 1 : 0, dt, 4);
    if (s.walkAmp > 0.01) s.walkPhase += dt * 7.2;
    if (s.blinkPhase < 1) s.blinkPhase = Math.min(1, s.blinkPhase + dt / 0.19);
    if (s.hopPhase < 1) s.hopPhase = Math.min(1, s.hopPhase + dt / 0.45);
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
    setMoving(direction) { s.moving = direction; },
    setTalking(talking) { s.talking = talking; drawIfStill(); },
    setListening(listening) {
      s.listening = listening;
      if (s.reduced) { s.listenAmp = listening ? 1 : 0; drawIfStill(); }
    },
    hop() { if (!s.reduced) s.hopPhase = 0; },
  };
}
