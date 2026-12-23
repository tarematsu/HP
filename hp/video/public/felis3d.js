// 3D Felis for the HomePanel Web panel: a small
// self-contained WebGL1 renderer -- toon-step shading plus
// an inverted-hull outline, no library -- and a minimal GLB
// reader. Lazy-imported by felis.js; D1 reads/writes do not
// grow. Behaviour mirrors felis2d.js: felis.js drives the
// same state API (poses stand/sit, stretch/wave, blink,
// gaze, mouth, tickle); stroking her pets her, and she
// never rotates or turns her back (2026-12-22). Walking
// and lying / sleeping were removed the same day; she is
// framed from the thighs up, large in the centre stage.
//
// BOOTH "Felis" (Ryuku Labo, item 5385176) head, hair, cat
// ears and tail on the RINNE Sotai S body (rinne-official,
// item 6227959) below the neck, bundled with the panel: the
// Felis VN3 licence (ver.20250426) permits modification,
// redistribution of modified data, and embedding in software,
// and the RINNE terms permit free use, modification and
// redistribution (credit optional). scripts/build-felis-rinne.py
// transplants the body: Felis bone orientations (the measured
// animation axes below) keep their rolls while every body
// joint pivot moves to the RINNE position, skin weights ride
// along by bone name, and the lilToon-authored skin texture
// is retoned warm with a COLOR_0 AO bake.
// Clothing is an optional outfit layer (2026-12-22):
// setOutfit(id) lazy-loads /felis/outfit-<id>.glb, skinned
// on the same skeleton in the same bind space, and draws
// it over the base body; setOutfit(null) returns to the
// base body. Nothing outfit-related loads until picked.
// GPU and drives the real bones (walk, poses, wave, stretch,
// head/ears/tail, blink, mouth and smile morphs); toon-step
// shading with a warm pink shadow tint, rim light and an
// inverted-hull outline stand in for lilToon. Hair and
// cat-ear materials
// are tinted gold so she matches Felis's blonde illustration.
export const FELIS_BASE_MODEL = '/felis/felis-dress.glb';
// Outfit layers, fitted on the same skeleton / bind space
// as the base body. The panel's bottom outfit bar offers
// these plus the base body itself (setOutfit(null)). The
// first CC0 four (red dress, maid, sailor, miko) were
// removed 2026-12-23, as were the white witch and the
// pink maid later the same day.
export const FELIS_OUTFITS = [
  // BOOTH free outfits: licence bars redistribution, so
  // these are not bundled; the panel reads them from R2
  // as a paired device (see hp/cloud/src/outfit.ts).
  { id: 'winter', label: '冬服', url: '/v1/outfit/winter' },
  { id: 'wafuku', label: '和服', url: '/v1/outfit/wafuku' },
  { id: 'saint', label: '聖女', url: '/v1/outfit/saint' },
  { id: 'kedaruge', label: '気だるげ', url: '/v1/outfit/kedaruge' },
  { id: 'bunny-a', label: 'バニーA', url: '/v1/outfit/bunny-a' },
  { id: 'bunny-b', label: 'バニーB', url: '/v1/outfit/bunny-b' },
  { id: 'uchinoko', label: 'うちの子', url: '/v1/outfit/uchinoko' },
  { id: 'space', label: '宇宙', url: '/v1/outfit/space' },
  { id: 'swimsuit', label: '水着', url: '/v1/outfit/swimsuit' },
  // Sorushieru-body outfits, warp-fitted to the base.
  { id: 'seifuku', label: '制服', url: '/v1/outfit/seifuku' },
  { id: 'lethal', label: 'リーサル', url: '/v1/outfit/lethal' },
  // Wendy-body outfit, warp-fitted to the base.
  { id: 'mono-seifuku', label: 'モノクロ制服', url: '/v1/outfit/mono-seifuku' },
  // Colour variants of the CC0 outfits (recoloured
  // textures, same fitted geometry).
  { id: 'dress-blue', label: '青ドレス', url: '/felis/outfit-dress-blue.glb' },
  { id: 'sailor-black', label: '黒セーラー', url: '/felis/outfit-sailor-black.glb' },
];
export const felisOutfitUrl = (id) =>
  FELIS_OUTFITS.find((outfit) => outfit.id === id)?.url ?? null;
// null / '' / 'base' mean the base body; a known outfit id
// passes through; anything else is undefined (invalid).
export const normalizeFelisOutfit = (id) => {
  if (id === null || id === undefined || id === '' || id === 'base') {
    return null;
  }
  return felisOutfitUrl(id) ? id : undefined;
};
// Outfit cloth must never read see-through (2026-12-23
// user report). Some BOOTH outfits export every cloth
// material as BLEND with factor alpha 1 (winter): drawn
// without depth writes, back panels and inner layers
// overpaint the front and the outfit looks X-rayed.
// BLEND with an opaque factor is cloth, not translucency,
// so it becomes MASK cutout (opaque, depth-writing,
// outline kept). Genuinely translucent pieces carry a
// low factor alpha (glasses lenses 0.28-0.35) and stay
// BLEND. Base-body face decals are BLEND alpha 1 too,
// which is why this is applied to outfit layers only.
export const opaqueOutfitMaterial = (material) => {
  if (!material?.alphaBlend || (material.color?.[3] ?? 1) < 0.99) {
    return material;
  }
  return {
    ...material,
    alphaBlend: false,
    alphaTest: true,
    alphaCutoff: material.alphaCutoff ?? 0.45,
  };
};
export const FELIS_GOLD_TINT = [1.0, 0.76, 0.32, 1];
export const isHairOrEarMaterial = (name) =>
  /hair|(?<![a-z])ears?(?![a-z])|kami|mimi|nekomimi/i.test(name || '');
// Face feature layers (the transplanted Victoria face):
// flat decal-like primitives whose textures are mostly
// transparent. They must never get the inverted-hull
// outline -- the outline shader outputs a fixed alpha
// regardless of the texture alpha, so the hull read as
// solid black rectangles over the eyes and brows
// (2026-12-23). The face skin primitive keeps its outline.
export const isFaceDecalMaterial = (name) =>
  /^(mouth|eyewhite|eyeiris|eyeextra|eyeline|eyelash|brow|eyehighlight)$/i
    .test(name || '');
// Per-material gloss for the toon shader, as
// [specStrength, specExponent, rimStrength, sheenStrength,
// hairBand, pinkGloss]. One uniform per draw, no extra texture or
// pass, so the resident panel cost is a few ALU ops.
// Hair gets the strongest, tightest highlight plus an
// angel-ring band; skin only a faint sheen (the first
// tuning read too glossy / vinyl on the panel, so skin
// spec, rim and sheen were roughly halved 2026-12-22);
// the face/body texture (eyes, lips) a tighter sparkle;
// nails the tightest. Overall gloss came down another
// ~30% the same day (spec, rim, sheen and the angel
// ring together) once the unified chandelier lighting
// made the highlights answer from two lamps at once.
// 2026-12-23 the user asked for pink gloss here and there
// on the skin (and the body tone matched to the face), so
// skin/face/nail carry a pinkGloss term: a pink specular
// lobe + pink fresnel sheen in the shader, strongest on
// the body skin, faint on the face so features stay calm.
export const glossOfMaterial = (name) => {
  const n = (name || '').toLowerCase();
  if (/hair|ear|tail/.test(n)) return [0.22, 64, 0.20, 0.05, 0.14, 0];
  if (/nail/.test(n)) return [0.36, 96, 0.15, 0.04, 0, 0.7];
  if (/rinneskin|skin/.test(n)) return [0.09, 28, 0.16, 0.07, 0, 1];
  if (/body|face/.test(n)) return [0.13, 48, 0.15, 0.05, 0, 0.45];
  return [0.10, 42, 0.16, 0.04, 0, 0];
};
// Standing in the living room, sitting on the sofa, and
// sleeping in the bedroom bed (2026-12-22 room request):
// the sit/lie bone machinery stayed in the renderer, so
// these three poses are live again, driven by felis.js
// with the room camera in room3d.js.
export const FELIS3D_POSES = ['stand'];
// Thigh-up framing (2026-12-22, was knees-up): standing
// she fills the stage from mid-thigh (y~0.68 in
// normalised space, knee joint y~0.50, head top 1.64) so
// she reads larger and the lower legs fall below the
// frame. Sitting lowers the centre a touch so her head
// stays near the top. fovy is fixed at 0.52 in draw();
// the visible half-height at the subject plane is
// dist * tan(0.26).
export const FELIS_CAMERA = {
  standCenterY: 1.20, standDist: 1.98,
  // Sitting is full-body (2026-12-22): pull back and
  // centre lower so legs and feet stay in frame on the
  // chair/sofa instead of the thigh-up crop.
  sitCenterY: 0.70, sitDist: 2.95,
};
// Outline: a thin inverted hull whose colour is the
// surface's own colour darkened (lilToon-style coloured
// outline), not a uniform brown. A single mid-brown at
// alpha 0.5 blended over the dark night background sank
// to near-black against her blonde hair and pale skin,
// and the black CSS drop-shadow halo doubled it
// (2026-12-22, five variants photographed: current /
// pale-thin / none / coloured / coloured+rim; coloured
// won, rim boost washed the skin). Darkening per surface
// keeps hair lines golden and skin lines pink, so the
// silhouette separates without an inked edge. Width is
// in normalised model units. Thinned again 2026-12-22
// (width 0.0006 -> 0.00035, darken lifted, alpha lowered)
// after the coloured outline read well but still heavy:
// the line is now a whisper of the surface colour, and
// separation comes mostly from the unified lighting rim.
export const FELIS_OUTLINE = {
  width: 0.00035, darken: [0.84, 0.76, 0.74], alpha: 0.58,
};
// Unified room lighting (2026-12-22): Felis and the
// panel-bg.svg lounge share one assumed rig, so she sits
// in the room instead of being lit by a studio light of
// her own. The background paints two chandeliers above
// left and right (x 505 / 1415 of 1920, y ~150 of 1280)
// and the moon behind the arched window upper-right
// (x 1135, y 300); the shader mirrors exactly that: two
// warm chandelier keys from above-front left/right, and
// a cool moon rim from behind upper-right. Directions
// point from her toward each light, in model space
// (+x screen right, +y up, +z toward the viewer).
// panel.css body::after lays the same warm pools and
// moon glow over the background at those positions.
export const FELIS_LIGHT = {
  chandelierL: [-0.55, 0.78, 0.45],
  chandelierR: [0.55, 0.78, 0.45],
  moon: [0.45, 0.55, -0.70],
  warm: [1.0, 0.88, 0.70],
  moonColor: [0.72, 0.82, 1.0],
};
// Render resolution (2026-12-22): the canvas backing store
// used to be fixed at 480x702 while the stage displays at
// ~788x1152 on the Surface Go 3, so the whole figure was
// upscaled ~1.6x and the outline read as a jagged black
// edge. The backing store now follows the displayed size
// at up to 1.5x supersampling (2026-12-23 slimming: the
// stage grew to 112dvh and the canvas widened 1.8x, so
// 2x meant ~5.5Mpx at 30fps and the tablet GPU process
// sat at ~84% CPU; 1.5x with a 3.2Mpx cap cuts fill by
// ~40% while the outline stays smooth); sustained slow
// frames step the scale down further.
export const FELIS_RENDER = {
  // Pixel cap raised with the widened canvas below: most
  // of the extra width is transparent, so the figure
  // keeps its supersampling instead of paying for the
  // empty sides.
  supersample: 1.5, maxScale: 1.5, maxPixels: 3_200_000,
  anisotropy: 4,
};
// The 3D canvas is wider than the stage box (panel.css
// .felisCanvas3d, 180% wide centred): the stage used to
// clip her hand at its edge when she reached over a side
// panel, so the hand visibly cut off at an invisible
// boundary (2026-12-22 user). Widening only the canvas
// (same height, wider aspect) expands the horizontal
// field of view around the same figure, and the canvas
// sits above the cards, so a reaching hand now renders
// over the panel surface. Touch coordinates stay in
// stage space: the drag handlers measure against the
// stage box, not the canvas.
export const FELIS_CANVAS_WIDEN = 1.8;
// Arm joint polish (2026-12-22 user: the arm joints
// looked a little off). Measured on the rig by FK: the
// elbow angle itself was sound, but the forearm carried
// no pronation, so the palm faced backward in clasped
// poses, and the wrist wandered independently into a
// visible kink. Pronation couples to how far the
// forearm folds across her front (foreZ), the wrist
// extends a touch as the elbow folds and its wander is
// clamped to a natural range.
export function felisArmJointPolish(foreX, foreZ, handX) {
  const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return {
    foreY: clampN(-foreZ * 0.45, -0.40, 0.40),
    handX: clampN(handX
      + clampN(-foreX - 0.40, 0, 1) * 0.10, -0.38, 0.30),
  };
}
export function felisRenderSize(clientWidth, clientHeight,
  devicePixelRatio = 1, quality = 1) {
  const w = Math.floor(clientWidth) || 0;
  const h = Math.floor(clientHeight) || 0;
  if (w <= 0 || h <= 0) return { width: 480, height: 702, scale: 1 };
  const dpr = Math.max(1, devicePixelRatio || 1);
  let scale = Math.min(dpr * FELIS_RENDER.supersample,
    FELIS_RENDER.maxScale) * quality;
  scale = Math.min(scale,
    Math.sqrt(FELIS_RENDER.maxPixels / (w * h)));
  scale = Math.max(scale, 0.35);
  return {
    width: Math.max(2, Math.round(w * scale)),
    height: Math.max(2, Math.round(h * scale)),
    scale,
  };
}
// Resting smile. 0.55 read as not smiling, but 0.82 on
// top of the painted lip arc read as a fixed, uncanny
// grin (2026-12-22), so the resting value sits at a
// natural 0.5 and the painted arc went thin and shallow
// to match. Scene values in the tables below pull from
// here; speech brightens a little on top.
export const FELIS_SMILE_BASE = 0.5;
// Resting mouth: closed by default (2026-12-23 user:
// stop the half-open default; closed was not closed).
// The Victoria base shape showed a teeth slit at morph
// 0 and smile opened it further, so close-felis-mouth.py
// baked the closing into the base shape and took the
// opening out of smile; lip-sync opens from the closed
// lip line toward the unchanged full-open endpoint.
export const FELIS_MOUTH_BASE = 0;
// Expression presets (2026-12-22, user: richer expressions).
// Two signed morphs added by scripts/add-felis-expressions.py
// -- exprJoy (cheek/lower-lid raise, soft brow, corner lift;
// reversed = droop) and exprAlert (brow raise, wide eyes,
// pursed lips; reversed = V-brow, narrow lids) -- combine
// with smile/blink/mouth and a cheek-blush tint so each
// feeling reads differently instead of one smile at
// different strengths. Scene tables carry their own values;
// idle moments drift through the gentler presets.
export const FELIS_EXPRESSIONS = {
  neutral: { smile: 0.58, joy: 0.3, alert: 0, blush: 0.35, lid: 0.08 },
  joy: { smile: 0.9, joy: 1, alert: 0.15, blush: 0.55, lid: 0.22 },
  shy: { smile: 0.72, joy: 1.1, alert: -0.1, blush: 1, lid: 0.42 },
  ecstasy: { smile: 0.85, joy: 1.3, alert: -0.15, blush: 0.9, lid: 0.72 },
  pleasure: { smile: 0.92, joy: 0.95, alert: 0, blush: 0.5, lid: 0.3 },
  surprised: { smile: 0.15, joy: 0.1, alert: 1.2, blush: 0.25, lid: 0 },
  thinking: { smile: 0.32, joy: -0.2, alert: -0.85, blush: 0.1, lid: 0.12 },
  worried: { smile: 0.22, joy: -0.35, alert: 0.55, blush: 0.15, lid: 0.15 },
  sleepy: { smile: 0.25, joy: -0.8, alert: -0.25, blush: 0.1, lid: 0.62 },
  anger: { smile: -0.45, joy: -0.45, alert: -1.1, blush: 0.35, lid: 0.1 },
  sorrow: { smile: -0.3, joy: -0.85, alert: 0.35, blush: 0.1, lid: 0.38 },
};
const FELIS_IDLE_EXPRESSIONS = [
  'joy', 'shy', 'pleasure', 'thinking', 'ecstasy', 'neutral',
];
// Every pose has ten cute, feminine variations instead of
// one fixed stance: she drifts between them while she stays
// in a pose (slow crossfades, never a snap), picks a fresh
// one each time she enters the pose, and repositions in her
// sleep like a cat. Standing/sitting styles are offsets on
// the loose base animation; lying/sleeping styles are
// absolute joint targets (see the tables below).
export const FELIS_STAND_STYLES = [
  'relaxed', 'clasped-front', 'hands-behind', 'hand-on-hip',
  'arms-crossed', 'hands-at-chest', 'hand-to-cheek',
  'elbow-hold', 'pigeon-toed', 'contrapposto',
];
export const FELIS_SIT_STYLES = [
  'knees-together', 'ankles-crossed', 'mermaid', 'knee-hug',
  'both-knees-up', 'legs-extended', 'diamond', 'one-leg-out',
  'side-sit', 'perched',
];
export const FELIS_LIE_STYLES = [
  'cat-curl', 'sprawl', 'propped-elbow', 'arms-overhead',
  'cheek-pillow', 'knees-bent', 'figure-four', 'mermaid-lie',
  'pillow-hug', 'starfish',
];
export const FELIS_SLEEP_STYLES = [
  'cat-curl', 'hug-knees', 'sprawl', 'tight-ball',
  'loose-spoon', 'arms-by-head', 'supine-star', 'knee-pillow',
  'mermaid-sleep', 'diagonal-sprawl',
];
// The tail and each palm also have ten patterns of their
// own, picked and crossfaded independently of the pose
// patterns above: the tail curls up, stretches out, hooks
// at the tip or wags while she stands/sits/sleeps, and her
// fingers open flat, half-close, make a soft fist or a
// cat paw, each hand on its own clock.
export const FELIS_TAIL_STYLES = [
  'relaxed-sway', 'curled-up', 'tight-curl', 'stretched-out',
  'high-flag', 'low-drag', 'question-hook', 'side-wrap',
  'excited-wag', 'sleepy-slow',
];
export const FELIS_PALM_STYLES = [
  'relaxed', 'open-spread', 'flat-open', 'soft-fist', 'fist',
  'half-curl', 'cat-paw', 'one-point', 'pinky', 'cup',
];
// Bones the panel actually animates. Skin weights pointing
// at finer bones (hair strands, toes...) are remapped to
// their nearest animated ancestor at load. The core set
// (26, every tail segment included) fits even the WebGL1
// minimum uniform budget; finger bones join when the GPU
// reports room for them (see createFelis3D), so palms curl
// on real finger joints where the hardware allows and
// simply ride the hand where it does not.
export const FELIS_CORE_JOINTS = [
  'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Ear.L', 'Ear.R',
  'Shoulder.L', 'UpperArm.L', 'LowerArm.L', 'Hand.L',
  'Shoulder.R', 'UpperArm.R', 'LowerArm.R', 'Hand.R',
  'UpperLeg.L', 'LowerLeg.L', 'Foot.L',
  'UpperLeg.R', 'LowerLeg.R', 'Foot.R',
  'Tail_001', 'Tail_002', 'Tail_003', 'Tail_004', 'Tail_005',
];
const FINGER_NAMES = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
const FINGER_SEGMENTS = ['Proximal', 'Intermediate', 'Distal'];
export const FELIS_FINGER_JOINTS = ['L', 'R'].flatMap((side) =>
  FINGER_NAMES.flatMap((finger) =>
    FINGER_SEGMENTS.map((seg) => `${finger}${seg}.${side}`)));
export const FELIS_BOOTH_JOINTS = [
  ...FELIS_CORE_JOINTS, ...FELIS_FINGER_JOINTS,
];
// Hair strand chains (2026-12-22): root/mid/tip of every
// BOOTH hair chain, so the strands can lag and sway behind
// head/body motion on a spring instead of riding the head
// rigidly. Skipped segment weights remap to the nearest
// kept ancestor. The small set drops the mid segments for
// GPUs with a tighter uniform budget.
export const FELIS_HAIR_JOINTS = [
  'Ahoge_001', 'Ahoge_002',
  'FrontHair_001', 'FrontHair_002', 'FrontHair_003',
  'Hair_01_001.L', 'Hair_01_003.L', 'Hair_01_005.L',
  'Hair_01_001.R', 'Hair_01_003.R', 'Hair_01_005.R',
  'Hair_02_001.L', 'Hair_02_002.L', 'Hair_02_003.L',
  'Hair_02_001.R', 'Hair_02_002.R', 'Hair_02_003.R',
  'Hair_03_001.L', 'Hair_03_002.L', 'Hair_03_003.L',
  'Hair_03_001.R', 'Hair_03_002.R', 'Hair_03_003.R',
  'BackHair_001', 'BackHair_002', 'BackHair_003',
];
export const FELIS_HAIR_JOINTS_SMALL = FELIS_HAIR_JOINTS.filter(
  (name) => !/FrontHair_002|BackHair_002|Hair_0[23]_002/.test(name));
// Tickle zones a tap can land on (see felis.js tickleZone):
// each wriggles a little differently, none of them hops.
export const FELIS_TICKLE_ZONES = [
  'head', 'ear', 'cheek', 'neck', 'armpit', 'belly',
  'side', 'tail', 'hand',
];
// Body silhouette hit test (figure-relative 0..1): drags
// starting in the empty space around her do not orbit
// her. Same predicate as onFelisBody in felis.js; keep
// the half-widths in sync.
// Touch feel (2026-12-22): touch/swipe only pets her
// (tickle wriggle where the finger strokes). Rotation
// was removed the same day -- she basically never turns
// her back to the panel, and touching her never rotates
// her; the idle back-turn is gone too.
export const FELIS_DRAG = {
  petTravelPx: 42,
};
// Same zone boundaries as tickleZone in felis.js.
export function felisTickleZone(x, y) {
  const side = x < 0.5 ? -1 : 1;
  const centre = Math.abs(x - 0.5);
  let zone = 'side';
  if (y < 0.14) zone = centre > 0.12 ? 'ear' : 'head';
  else if (y < 0.30) zone = centre < 0.11 ? 'cheek' : 'head';
  else if (y < 0.37) {
    zone = centre < 0.07 ? 'neck'
      : centre > 0.16 ? 'armpit' : 'side';
  } else if (y < 0.44) zone = centre > 0.16 ? 'armpit' : 'side';
  else if (y < 0.66) zone = centre < 0.13 ? 'belly' : 'side';
  else zone = centre > 0.14 ? 'hand'
    : centre > 0.07 ? 'tail' : 'side';
  return { zone, side };
}
export function felisBodyHit(x, y) {
  if (y < 0.02 || y > 1) return false;
  const half = y < 0.16 ? 0.20
    : y < 0.37 ? 0.25
      : y < 0.75 ? 0.22 : 0.19;
  return Math.abs(x - 0.5) <= half;
}
export const FELIS3D_GESTURES = ['stretch', 'wave', 'panel',
  'sneeze', 'cough', 'scratch-ear', 'scratch-hair', 'scratch-body'];

// Panel play (2026-12-22): she reaches one hand out over
// the dashboard cards (left) or the chat column (right)
// -- the stage sits above the cards (z-index 10 over 1),
// so the hand literally overlays the panel -- traces a
// small circle on its surface as if playing with it,
// presses twice, then withdraws. Pure envelope so the
// timing stays testable: reach eases in over ~1.15s,
// holds while trace/press play, and melts back by 5.4s.
export const FELIS_PANEL_PLAY_SECONDS = 5.4;
export function felisPanelPlay(t) {
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { const u = clamp01(v); return u * u * (3 - 2 * u); };
  const bump = (a, b) => Math.sin(clamp01((t - a) / (b - a)) * Math.PI) ** 2;
  const reach = smooth(t / 1.15)
    * (1 - smooth((t - 4.1) / 1.3));
  const traceK = bump(1.35, 4.05);
  const angle = clamp01((t - 1.35) / 2.7) * Math.PI * 2;
  return {
    reach,
    traceX: Math.cos(angle) * traceK,
    traceY: Math.sin(angle) * traceK,
    // Two soft presses on the panel surface.
    press: Math.max(bump(1.65, 2.15), bump(2.95, 3.45)) * reach,
  };
}

// Sneeze / cough / scratch envelopes (2026-12-22):
// irregular idle motions with matching body movement.
// Pure so timing stays testable. bend/head are radians
// added to trunk/head pitch (+ = forward/down), mouth
// and lid are 0..1 morph floors, cover raises both
// hands toward her mouth, scratch is the 0..1 reach
// envelope for the scratching arm (oscillation rides
// on it in the pose code).
export function felisSneezeCough(t, kind = 'sneeze') {
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { const u = clamp01(v); return u * u * (3 - 2 * u); };
  const bump = (a, b) => Math.sin(clamp01((t - a) / (b - a)) * Math.PI) ** 2;
  if (kind === 'cough') {
    // Two short pulses, shoulders hunching, one hand
    // coming up to cover her mouth.
    const pulse = Math.max(bump(0.18, 0.52), bump(0.58, 0.95) * 0.85);
    const cover = smooth(t / 0.22) * (1 - smooth((t - 1.05) / 0.45));
    return { bend: 0.16 * pulse, head: 0.20 * pulse,
      mouth: 0.75 * pulse, lid: 0.85 * pulse,
      cover, scratch: 0, dip: 0.012 * pulse };
  }
  // Sneeze: wind-up inhale (head back, mouth opens,
  // eyes squeeze), then a fast forward burst, then a
  // small recovery shake.
  const wind = smooth(t / 0.5) * (1 - smooth((t - 0.55) / 0.18));
  const burst = bump(0.58, 1.02);
  const shake = bump(1.05, 1.45)
    * Math.sin((t - 1.05) * 26) * 0.25;
  const cover = smooth((t - 0.35) / 0.25)
    * (1 - smooth((t - 1.15) / 0.5));
  return { bend: -0.07 * wind + 0.30 * burst + 0.03 * shake,
    head: -0.16 * wind + 0.34 * burst + 0.05 * shake,
    mouth: Math.max(0.55 * wind, 0.95 * burst),
    lid: Math.max(0.9 * wind, burst),
    cover, scratch: 0, dip: 0.02 * burst };
}
export function felisScratch(t) {
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { const u = clamp01(v); return u * u * (3 - 2 * u); };
  // Reach in, scratch a few strokes, withdraw.
  const reach = smooth(t / 0.55) * (1 - smooth((t - 2.2) / 0.6));
  const stroke = reach * Math.sin(clamp01((t - 0.55) / 1.65)
    * Math.PI * 5) * smooth((t - 0.55) / 0.2)
    * (1 - smooth((t - 2.0) / 0.25));
  return { bend: 0.03 * reach, head: 0.05 * reach,
    mouth: 0, lid: 0.25 * reach, cover: 0,
    scratch: reach, stroke, dip: 0 };
}

// Physiotherapy-informed standing sway (2026-12-22, from a
// PT's gait analysis applied to standing micro-motion):
// pelvis motion is NOT centre-of-mass motion -- head, chest
// and arm positions move the CoM even when the pelvis is
// still, so pelvis translation and CoM translation are
// separate variables. Pelvis lateral shift and pelvis tilt
// are separate variables too, phase-offset from each other,
// and the head's lateral sway is cancelled by distributing
// counter-roll over lumbar spine / ribcage / neck / head
// instead of bending the neck alone. Force timing is offset
// from joint timing: the CoM lowest point, peak knee flexion
// and peak ground-reaction proxy peak at three different
// phases of the sway cycle, never together. Pure function
// so the phase relationships stay testable.
export function felisPhysioSway({ t = 0, shift = 0, headX = 0,
  chestLean = 0, armAsym = 0, gate = 1 } = {}) {
  const pelvisX = shift * 0.030;
  // Upper-body mass (head ~7%, chest/arms the rest of the
  // moving mass) drags the CoM sideways on its own; the
  // pelvis only carries part of the CoM shift.
  const comX = pelvisX * 0.58 + headX * 0.011
    + chestLean * 0.010 + armAsym * 0.006;
  // Pelvis tilt lags pelvis translation (~0.55 rad of the
  // slow sway cycle): she shifts, then the pelvis levels.
  const pelvisTilt = (Math.sin(t * 0.42 - 0.55) * 0.6
    + Math.sin(t * 0.17 + 0.75) * 0.4) * 0.052 * gate;
  // Counter-roll that keeps the head near level, shared
  // down the chain instead of taken at the neck alone.
  const counter = -pelvisTilt * 0.62;
  const roll = {
    spine: counter * 0.34,
    chest: counter * 0.38,
    neck: counter * 0.16,
    head: counter * 0.12,
  };
  // Three offset peaks on the sway cycle: CoM lowest,
  // then knee flexion, then ground-reaction proxy.
  const w = 0.42;
  const comDip = -(0.5 + 0.5 * Math.sin(w * t - 1.9)) * 0.0035 * gate;
  const kneeLoad = (0.5 + 0.5 * Math.sin(w * t - 1.2)) * gate;
  const grf = (0.5 + 0.5 * Math.sin(w * t - 0.5)) * gate;
  return { pelvisX, comX, pelvisTilt, roll, comDip, kneeLoad, grf };
}

// Sagittal spine distribution (same source): a total trunk
// bend is shared over the segments with weights instead of
// hinging at one joint, and lumbar extension is capped so
// she never over-arches her lower back -- the excess moves
// up into the ribcage. The neck counter-bends a share so
// head angle stays separable from trunk angle and gaze.
export function felisSpineBend(total) {
  const lumbarCap = -0.055;
  let spine = total * 0.34;
  let chest = total * 0.66;
  if (spine < lumbarCap) {
    chest += spine - lumbarCap;
    spine = lumbarCap;
  }
  return { spine, chest, neck: -total * 0.14 };
}

// Standing/sitting style offsets in the renderer's measured
// bone axes (arm x- swings forward, arm z lowers/raises
// sideways -- mirrored per side -- elbow x- bends, forearm
// z+ left / z- right folds the hand across her front, thigh
// z flexes -- mirrored -- knee z bends -- mirrored -- foot
// z points the toes, footY yaws them). Missing keys are 0;
// the loose drift, breathing, talk/listen gestures and pose
// transitions all ride on top, so a style is a stance she
// inhabits rather than a frozen mannequin pose.
const STAND_STYLE_POSES = [
  { // relaxed: no longer hands hanging in empty air beside
    // her thighs (2026-12-22, read as floating) -- a loose
    // low clasp in front, one hand cupping the other, uneven
    // so it still reads relaxed rather than posed
    armLX: -0.13, armLZ: 0.05, foreLX: -0.38, foreLZ: 0.50,
    armRX: -0.17, armRZ: -0.03, foreRX: -0.48, foreRZ: -0.46,
    headZ: -0.04,
  },
  { // clasped-front: elbows at her sides, forearms angled
    // down and in so the hands actually meet low in front
    // of her thighs instead of reaching toward the viewer
    armLX: -0.16, armLZ: 0.04, foreLX: -0.46, foreLZ: 0.52,
    armRX: -0.16, armRZ: -0.04, foreRX: -0.54, foreRZ: -0.52,
    headZ: 0.05, chestX: 0.03,
  },
  { // hands-behind: hands genuinely clasped behind her
    // hips (the old values left them visible at her sides);
    // upper arms angle back, forearms fold in behind her,
    // elbows soft, chest open, leaning in a little
    armLX: 0.40, armLZ: 0.30, foreLX: 0.34, foreLZ: 0.95,
    armRX: 0.40, armRZ: -0.30, foreRX: 0.28, foreRZ: -0.95,
    chestX: -0.07, spineX: 0.05, headX: 0.06, headZ: -0.06,
    rootY: 0.006,
  },
  { // hand-on-hip: one hand planted on her waist (less
    // forward fold, so it lands on the hip instead of
    // hovering in front of her belly), the other hand
    // resting low across her front holding that wrist side
    armLX: -0.05, armLZ: -0.48, foreLX: -0.62, foreLZ: 0.70,
    armRX: -0.20, armRZ: -0.02, foreRX: -0.52, foreRZ: -0.58,
    hipsZ: 0.055, spineZ: -0.035, chestZ: -0.02, rootX: 0.014,
    kneeR: 0.10, footR: -0.12, headZ: 0.07,
  },
  { // arms-crossed: forearms folded higher so they lie
    // across her belly one over the other, hands reaching
    // toward the opposite elbows instead of floating low
    armLX: -0.15, armLZ: 0.05, foreLX: -0.95, foreLZ: 0.88,
    armRX: -0.15, armRZ: -0.05, foreRX: -0.86, foreRZ: -0.88,
    headZ: -0.05, chestX: 0.02,
  },
  { // hands-at-chest: clasped just in front of her sternum,
    // elbows down at her sides, hopeful little pose
    armLX: -0.36, armLZ: 0.02, foreLX: -1.52, foreLZ: 0.38,
    armRX: -0.36, armRZ: -0.02, foreRX: -1.60, foreRZ: -0.38,
    headX: 0.05, headZ: 0.08, rootY: 0.004,
  },
  { // hand-to-cheek: forearm folded right up so the hand
    // rests beside her cheek; the free hand holds the
    // raised elbow instead of hanging in the air
    armLX: -0.10, armLZ: -0.68, foreLX: -1.72, foreLZ: -0.28,
    armRX: -0.28, armRZ: 0.02, foreRX: -0.78, foreRZ: -0.92,
    headZ: 0.13, hipsZ: 0.03, rootX: 0.008,
  },
  { // elbow-hold: one hand reaching across her waist to
    // hold the other elbow, the held arm folded so its
    // hand rests against her front -- both hands anchored
    armLX: -0.22, armLZ: 0.04, foreLX: -0.52, foreLZ: 0.42,
    armRX: -0.30, armRZ: 0.06, foreRX: -0.72, foreRZ: -1.02,
    headX: 0.04, headZ: -0.09, spineZ: 0.02,
  },
  { // pigeon-toed: knees together, toes turned in a little,
    // hands overlapping low in front of her thighs
    armLX: -0.18, armLZ: 0.06, foreLX: -0.42, foreLZ: 0.46,
    armRX: -0.18, armRZ: -0.06, foreRX: -0.50, foreRZ: -0.46,
    thighLX: 0.07, thighRX: 0.07, kneeL: 0.06, kneeR: 0.06,
    footYL: -0.18, footYR: 0.18, headZ: 0.06,
  },
  { // contrapposto: hip cocked, one knee soft, hands
    // clasped behind her back so the weight shift reads
    // without either hand floating beside her thigh
    armLX: 0.38, armLZ: 0.28, foreLX: 0.30, foreLZ: 0.90,
    armRX: 0.46, armRZ: -0.24, foreRX: 0.24, foreRZ: -0.90,
    hipsZ: -0.065, spineZ: 0.04, chestZ: 0.025, rootX: -0.016,
    thighLZ: 0.08, kneeL: 0.14, footL: 0.12, headZ: -0.07,
  },
];

// Sitting offsets ride on the chair-sit base (thighs flexed,
// shins down, hands toward her lap); rootY lifts her when
// her feet come up onto the seat.
const SIT_STYLE_POSES = [
  { // knees-together: neat chair sit, hands resting on her
    // thighs, knees and ankles together, feet flat
    armLX: -0.10, foreLX: -0.34, foreLZ: 0.28,
    armRX: -0.10, foreRX: -0.40, foreRZ: -0.28,
    thighLX: -0.05, thighRX: 0.05, footYL: -0.06, footYR: 0.06,
    headZ: 0.04, rootY: -0.030,
  },
  { // ankles-crossed: chair sit with one ankle over the
    // other, hands gripping the seat edge beside her
    // hips. The crossing leg stays in FRONT (extra knee
    // bend lifts its ankle over, thighs barely adduct)
    // so the shins rest on each other instead of
    // interpenetrating (2026-12-22).
    armLX: 0.20, armLZ: -0.16, foreLX: -0.04,
    armRX: 0.20, armRZ: 0.16, foreRX: -0.10,
    thighLX: 0.02, thighRX: 0.04, kneeL: 0.24, kneeR: -0.04,
    footL: 0.16, footR: -0.06, footYL: -0.14, footYR: 0.10,
    hipsZ: 0.03, headZ: -0.05, rootY: -0.045,
  },
  { // mermaid: floor sit, both legs swept together to one
    // side with knees bent, one hand propping her up
    armLX: 0.42, armLZ: -0.24, foreLX: 0.08,
    armRX: 0.04, foreRX: -0.30, foreRZ: -0.34,
    thighLX: -0.52, thighRX: 0.58, thighLZ: 0.28, thighRZ: -0.28,
    kneeL: 0.85, kneeR: 0.95, footL: 0.40, footR: -0.40,
    thighYL: 1.35, thighYR: 1.35,
    hipsZ: -0.05, spineZ: 0.04, headZ: 0.09, rootX: -0.012,
    rootY: -0.31,
  },
  { // knee-hug: one foot up on the seat, knee pulled toward
    // her chest, arms wrapped around the shin
    armLX: -0.30, armLZ: -0.10, foreLX: -0.30, foreLZ: 0.30,
    armRX: -0.30, armRZ: 0.10, foreRX: -0.38, foreRZ: -0.30,
    thighLZ: 0.62, kneeL: 0.85, footL: 0.30, thighLX: 0.06,
    spineX: 0.12, chestX: 0.08, headX: 0.10, headZ: 0.06,
    rootY: -0.020,
  },
  { // both-knees-up: both feet up, knees hugged to her
    // chest, compact and cat-like
    armLX: -0.45, armLZ: -0.08, foreLX: -0.18, foreLZ: 0.42,
    armRX: -0.45, armRZ: 0.08, foreRX: -0.26, foreRZ: -0.42,
    thighLZ: 0.58, thighRZ: -0.58, kneeL: 0.95, kneeR: 0.95,
    footL: 0.35, footR: -0.35, thighLX: 0.08, thighRX: 0.08,
    spineX: 0.14, chestX: 0.10, headX: 0.12, rootY: -0.01,
  },
  { // legs-extended: floor sit, legs long in front with
    // soft knees, leaning back on hands behind her hips
    armLX: 0.44, armLZ: -0.14, foreLX: 0.10,
    armRX: 0.44, armRZ: 0.14, foreRX: 0.04,
    thighLZ: 0.14, thighRZ: -0.14, kneeL: -1.12, kneeR: -1.12,
    thighLX: 0.04, thighRX: 0.04,
    footL: -0.28, footR: 0.28, footYL: -0.10, footYR: 0.16,
    spineX: -0.08, chestX: -0.06, headX: -0.04, rootY: -0.38,
  },
  { // diamond: floor sit, soles together, knees fallen
    // open, hands resting on her ankles
    armLX: -0.12, foreLX: -0.28, foreLZ: 0.10,
    armRX: -0.12, foreRX: -0.36, foreRZ: -0.10,
    thighLX: -0.48, thighRX: -0.48, thighLZ: 0.34, thighRZ: -0.34,
    kneeL: 1.15, kneeR: 1.15, footL: 0.40, footR: -0.40,
    thighYL: 1.35, thighYR: -1.35,
    spineX: 0.10, headX: 0.06, rootY: -0.31,
  },
  { // one-leg-out: floor sit, one leg long, the other bent
    // with its foot planted, leaning on one hand
    armLX: 0.42, armLZ: -0.22, foreLX: 0.08,
    armRX: 0.02, foreRX: -0.28, foreRZ: -0.32,
    thighLZ: 0.12, kneeL: -1.10, footL: -0.24,
    thighRZ: -0.30, kneeR: 0.35, footR: -0.40, thighRX: 0.10,
    thighYR: -1.20,
    hipsZ: 0.05, spineZ: -0.04, headZ: -0.08, rootX: 0.010,
    rootY: -0.31,
  },
  { // side-sit: floor sit with both knees bent together to
    // the other side, hand propping, head tilted
    armLX: 0.02, foreLX: -0.26, foreLZ: 0.24,
    armRX: 0.42, armRZ: 0.24, foreRX: 0.06,
    thighLX: 0.58, thighRX: -0.52, thighLZ: 0.24, thighRZ: -0.24,
    kneeL: 0.95, kneeR: 0.85, footL: 0.40, footR: -0.40,
    thighYL: -1.35, thighYR: -1.35,
    hipsZ: 0.06, spineZ: -0.05, headZ: -0.10, rootX: 0.012,
    rootY: -0.31,
  },
  { // perched: on the seat edge, tiptoes, knees together,
    // hands gripping the edge beside her, chest up
    armLX: 0.18, armLZ: -0.12, foreLX: -0.04,
    armRX: 0.18, armRZ: 0.12, foreRX: -0.10,
    thighLZ: 0.14, thighRZ: -0.14, kneeL: 0.22, kneeR: 0.22,
    thighLX: -0.10, thighRX: 0.10,
    footL: 0.40, footR: -0.40, chestX: -0.05, headZ: 0.07,
    rootY: -0.045,
  },
];

// Lying/sleeping style joint targets in the renderer's
// measured bone axes. The whole figure rolls sideways (head
// left, feet right); her right side is the down side, so
// the right arm folds under her head as a pillow in the
// curled styles. rootX/rootY/scale/turn place the compact
// curled body in the middle of the stage instead of along
// its bottom edge, and turn is a pre-roll yaw so the curl
// reads in silhouette instead of only in depth. Lying awake
// is more open and propped up; sleeping curls deeper.
const LIE_STYLE_POSES = [
  { // cat-curl: hand pillow, knees drawn up, spine curled
    rootX: 0.50, rootY: 0.37, scale: 0.70, turn: 0.78, roll: 1.45, pitch: 0,
    hipsX: 0.22, spineX: 0.36, chestX: 0.30, neckX: 0.08,
    headX: 0.22, headZ: 0.10,
    armL: [-0.58, 1.02], foreL: [-1.28, 0.28],
    armR: [-0.18, 0.58], foreR: [-2.00, -0.38],
    thighL: 1.22, thighR: 0.98, kneeL: 1.78, kneeR: 1.52,
    footL: 0.38, footR: 0.28, tail: 0.95,
  },
  { // sprawl: arm folded loosely under her head (elbow
    // soft, never stretched straight), one leg long
    rootX: 0.49, rootY: 0.37, scale: 0.62, turn: 0.14, roll: 1.52, pitch: 0,
    hipsX: 0.04, spineX: -0.04, chestX: -0.02, neckX: 0.04,
    headX: 0.08, headZ: 0.16,
    armL: [-0.45, 1.05], foreL: [-0.75, 0.35],
    armR: [-0.18, 0.62], foreR: [-1.85, -0.30],
    thighL: 0.48, thighR: 0.14, kneeL: 0.88, kneeR: 0.28,
    footL: 0.30, footR: 0.18, tail: 0.55,
  },
  { // propped-elbow: head resting on her hand, legs
    // crossed at the knee, watching the room
    rootX: 0.47, rootY: 0.41, scale: 0.66, turn: 0.42, roll: 1.50, pitch: 0,
    hipsX: 0.08, spineX: 0.10, chestX: 0.06, neckX: -0.10,
    headX: -0.08, headZ: 0.22,
    armL: [-0.20, 1.15], foreL: [-0.55, 0.20],
    armR: [-0.35, 0.55], foreR: [-2.05, -0.15],
    thighL: 0.62, thighR: 0.30, kneeL: 1.05, kneeR: 0.55,
    footL: 0.34, footR: 0.20, tail: 0.70,
  },
  { // arms-overhead: both arms up past her head with
    // loosely bent elbows, hands flopped beside her hair,
    // one knee bent, a lazy full-body stretch
    rootX: 0.49, rootY: 0.37, scale: 0.62, turn: 0.10, roll: 1.52, pitch: -1.25,
    hipsX: 0.0, spineX: -0.08, chestX: -0.06, neckX: 0.02,
    headX: 0.02, headZ: -0.10,
    armL: [-0.15, -0.65], foreL: [-0.70, 0.30],
    armR: [-0.10, -0.85], foreR: [-0.80, -0.30],
    thighL: 0.55, thighR: 0.18, kneeL: 0.95, kneeR: 0.30,
    footL: 0.30, footR: 0.16, tail: 0.45,
  },
  { // cheek-pillow: both hands tucked under her cheek,
    // knees stacked and bent together
    rootX: 0.48, rootY: 0.38, scale: 0.68, turn: 0.66, roll: 1.48, pitch: 0,
    hipsX: 0.16, spineX: 0.26, chestX: 0.22, neckX: 0.06,
    headX: 0.18, headZ: 0.14,
    armL: [-0.66, 0.92], foreL: [-1.88, 0.24],
    armR: [-0.24, 0.55], foreR: [-2.02, -0.32],
    thighL: 0.95, thighR: 0.88, kneeL: 1.45, kneeR: 1.38,
    footL: 0.36, footR: 0.32, tail: 0.85,
  },
  { // knees-bent: on her back-ish, knees up, hands folded
    // on her belly
    rootX: 0.49, rootY: 0.39, scale: 0.64, turn: 0.06, roll: 1.52, pitch: -1.25,
    hipsX: 0.06, spineX: 0.04, chestX: 0.02, neckX: 0.08,
    headX: 0.12, headZ: 0.04,
    armL: [-0.40, 1.00], foreL: [-0.80, 0.45],
    armR: [-0.35, 0.95], foreR: [-0.90, -0.45],
    thighL: 1.05, thighR: 0.98, kneeL: 1.55, kneeR: 1.45,
    footL: 0.28, footR: 0.24, tail: 0.50,
  },
  { // figure-four: one ankle over the other knee, hands
    // behind her head
    rootX: 0.49, rootY: 0.38, scale: 0.63, turn: 0.18, roll: 1.52, pitch: -1.25,
    hipsX: 0.05, spineX: 0.0, chestX: -0.02, neckX: 0.04,
    headX: 0.06, headZ: -0.06,
    armL: [-0.20, 0.10], foreL: [-2.05, 0.10],
    armR: [-0.15, 0.35], foreR: [-2.05, -0.10],
    thighL: 1.35, thighR: 0.35, kneeL: 1.65, kneeR: 0.45,
    footL: 0.38, footR: 0.18, tail: 0.55,
  },
  { // mermaid-lie: legs together and bent to one side,
    // propped on one arm
    rootX: 0.48, rootY: 0.39, scale: 0.66, turn: 0.55, roll: 1.46, pitch: 0,
    hipsX: 0.12, spineX: 0.16, chestX: 0.10, neckX: -0.04,
    headX: 0.02, headZ: 0.18,
    armL: [-0.42, 1.10], foreL: [-0.85, 0.24],
    armR: [-0.30, 0.68], foreR: [-1.82, -0.26],
    thighL: 0.80, thighR: 0.72, kneeL: 1.35, kneeR: 1.28,
    footL: 0.42, footR: 0.38, tail: 0.90,
  },
  { // pillow-hug: arms wrapped forward hugging an invisible
    // pillow, knees drawn up to meet it
    rootX: 0.47, rootY: 0.38, scale: 0.68, turn: 0.60, roll: 1.44, pitch: 0,
    hipsX: 0.20, spineX: 0.32, chestX: 0.26, neckX: 0.10,
    headX: 0.24, headZ: -0.04,
    armL: [-0.92, 0.85], foreL: [-1.50, 0.42],
    armR: [-0.82, 0.70], foreR: [-1.60, -0.42],
    thighL: 1.15, thighR: 1.02, kneeL: 1.65, kneeR: 1.50,
    footL: 0.36, footR: 0.30, tail: 1.0,
  },
  { // starfish: arms and legs flung open, taking up the
    // whole stage
    rootX: 0.49, rootY: 0.37, scale: 0.60, turn: 0.04, roll: 1.52, pitch: -1.25,
    hipsX: 0.0, spineX: -0.05, chestX: -0.03, neckX: 0.03,
    headX: 0.05, headZ: 0.12,
    armL: [-0.20, 0.00], foreL: [-0.60, 0.35],
    armR: [-0.15, 0.10], foreR: [-0.70, -0.35],
    thighL: 0.38, thighR: 0.10, kneeL: 0.55, kneeR: 0.22,
    footL: 0.26, footR: 0.14, tail: 0.40,
  },
];

const SLEEP_STYLE_POSES = [
  { // cat-curl: hand pillow, knees drawn up, spine curled
    rootX: 0.50, rootY: 0.37, scale: 0.70, turn: 0.78, roll: 1.45, pitch: 0,
    hipsX: 0.22, spineX: 0.36, chestX: 0.30, neckX: 0.08,
    headX: 0.22, headZ: 0.10,
    armL: [-0.58, 1.02], foreL: [-1.28, 0.28],
    armR: [-0.18, 0.58], foreR: [-2.00, -0.38],
    thighL: 1.22, thighR: 0.98, kneeL: 1.78, kneeR: 1.52,
    footL: 0.38, footR: 0.28, tail: 0.95,
  },
  { // hug-knees: tighter fetal curl, both hands near her face
    rootX: 0.43, rootY: 0.39, scale: 0.68, turn: 0.72, roll: 1.40, pitch: 0,
    hipsX: 0.22, spineX: 0.34, chestX: 0.30, neckX: 0.10,
    headX: 0.24, headZ: -0.06,
    armL: [-0.72, 0.86], foreL: [-1.68, 0.26],
    armR: [-0.30, 0.42], foreR: [-2.02, -0.28],
    thighL: 1.42, thighR: 1.22, kneeL: 1.95, kneeR: 1.75,
    footL: 0.44, footR: 0.36, tail: 1.10,
  },
  { // sprawl: arm folded loosely under her head (elbow
    // soft, never stretched straight), one leg long
    rootX: 0.49, rootY: 0.37, scale: 0.62, turn: 0.14, roll: 1.52, pitch: 0,
    hipsX: 0.04, spineX: -0.04, chestX: -0.02, neckX: 0.04,
    headX: 0.08, headZ: 0.16,
    armL: [-0.45, 1.05], foreL: [-0.75, 0.35],
    armR: [-0.18, 0.62], foreR: [-1.85, -0.30],
    thighL: 0.48, thighR: 0.14, kneeL: 0.88, kneeR: 0.28,
    footL: 0.30, footR: 0.18, tail: 0.55,
  },
  { // tight-ball: the smallest possible cat, tail wrapped
    // right around her
    rootX: 0.45, rootY: 0.40, scale: 0.66, turn: 0.84, roll: 1.38, pitch: 0,
    hipsX: 0.26, spineX: 0.40, chestX: 0.34, neckX: 0.12,
    headX: 0.28, headZ: 0.02,
    armL: [-0.80, 0.80], foreL: [-1.90, 0.28],
    armR: [-0.36, 0.38], foreR: [-2.05, -0.30],
    thighL: 1.55, thighR: 1.35, kneeL: 2.05, kneeR: 1.88,
    footL: 0.46, footR: 0.40, tail: 1.25,
  },
  { // loose-spoon: gentle side curl, hands under her cheek,
    // knees softly stacked
    rootX: 0.48, rootY: 0.38, scale: 0.68, turn: 0.64, roll: 1.48, pitch: 0,
    hipsX: 0.14, spineX: 0.24, chestX: 0.20, neckX: 0.07,
    headX: 0.20, headZ: 0.12,
    armL: [-0.62, 0.95], foreL: [-1.86, 0.24],
    armR: [-0.22, 0.52], foreR: [-2.00, -0.32],
    thighL: 0.92, thighR: 0.82, kneeL: 1.42, kneeR: 1.30,
    footL: 0.35, footR: 0.30, tail: 0.88,
  },
  { // arms-by-head: on her back, arms folded up beside her
    // head, one knee bent
    rootX: 0.49, rootY: 0.38, scale: 0.63, turn: 0.08, roll: 1.52, pitch: -1.25,
    hipsX: 0.03, spineX: 0.0, chestX: -0.01, neckX: 0.05,
    headX: 0.10, headZ: -0.08,
    armL: [-0.18, 0.02], foreL: [-2.05, 0.10],
    armR: [-0.14, 0.28], foreR: [-2.05, -0.10],
    thighL: 0.60, thighR: 0.22, kneeL: 0.95, kneeR: 0.35,
    footL: 0.30, footR: 0.16, tail: 0.48,
  },
  { // supine-star: flung open on her back, deep asleep
    rootX: 0.49, rootY: 0.37, scale: 0.60, turn: 0.03, roll: 1.52, pitch: -1.25,
    hipsX: 0.0, spineX: -0.04, chestX: -0.02, neckX: 0.04,
    headX: 0.07, headZ: 0.10,
    armL: [-0.20, 0.00], foreL: [-0.60, 0.35],
    armR: [-0.15, 0.10], foreR: [-0.70, -0.35],
    thighL: 0.34, thighR: 0.08, kneeL: 0.50, kneeR: 0.20,
    footL: 0.25, footR: 0.13, tail: 0.42,
  },
  { // knee-pillow: hugging one raised knee like a bolster,
    // other leg long
    rootX: 0.47, rootY: 0.38, scale: 0.67, turn: 0.58, roll: 1.46, pitch: 0,
    hipsX: 0.18, spineX: 0.30, chestX: 0.24, neckX: 0.09,
    headX: 0.26, headZ: 0.06,
    armL: [-0.94, 0.82], foreL: [-1.56, 0.38],
    armR: [-0.76, 0.66], foreR: [-1.68, -0.38],
    thighL: 1.30, thighR: 0.42, kneeL: 1.80, kneeR: 0.55,
    footL: 0.40, footR: 0.20, tail: 0.95,
  },
  { // mermaid-sleep: legs together bent to one side, hands
    // tucked under her cheek
    rootX: 0.48, rootY: 0.39, scale: 0.67, turn: 0.68, roll: 1.44, pitch: 0,
    hipsX: 0.16, spineX: 0.26, chestX: 0.20, neckX: 0.07,
    headX: 0.20, headZ: 0.14,
    armL: [-0.64, 0.90], foreL: [-1.88, 0.22],
    armR: [-0.24, 0.50], foreR: [-2.02, -0.32],
    thighL: 0.85, thighR: 0.78, kneeL: 1.48, kneeR: 1.40,
    footL: 0.44, footR: 0.40, tail: 1.02,
  },
  { // diagonal-sprawl: opposite arm and leg flung out,
    // rolled a little further over
    rootX: 0.50, rootY: 0.36, scale: 0.61, turn: 0.22, roll: 1.52, pitch: -0.65,
    hipsX: 0.06, spineX: 0.02, chestX: 0.0, neckX: 0.05,
    headX: 0.12, headZ: -0.14,
    armL: [-0.44, 0.28], foreL: [-0.85, 0.16],
    armR: [-0.18, 0.82], foreR: [-0.95, -0.22],
    thighL: 0.25, thighR: 0.55, kneeL: 0.35, kneeR: 0.90,
    footL: 0.18, footR: 0.30, tail: 0.60,
  },
];

// Tail pattern parameters, blended like the pose styles
// and applied on top of the stride bounce / sleep wrap:
// lift pitches the whole tail up, curl is the sideways
// twist-curl at the base tapering along the segments
// (negative curls to the other side), tip adds
// extra hook at the last segments, swayAmp/swayRate drive
// the travelling sway wave, flick scales the occasional
// tip flick, and wrapScale says how much of the sleeping
// body-wrap survives this pattern (a stretched tail stays
// comparatively straight even asleep). The old fixed tail
// was roughly lift 0, curl 0.6, tip 0, amp 0.19, rate 1.9.
const TAIL_STYLE_POSES = [
  { // relaxed-sway: the everyday loose sideways flow
    lift: 0.0, curl: 0.58, tip: 0.05,
    swayAmp: 0.17, swayRate: 1.7, flick: 0.8, wrapScale: 0.9,
  },
  { // curled-up: lifted and curled, tip hooked over
    lift: 0.50, curl: 0.62, tip: 0.55,
    swayAmp: 0.10, swayRate: 1.3, flick: 0.5, wrapScale: 1.0,
  },
  { // tight-curl: rolled into a spiral beside her leg
    lift: 0.30, curl: 1.05, tip: 0.80,
    swayAmp: 0.05, swayRate: 0.9, flick: 0.3, wrapScale: 1.1,
  },
  { // stretched-out: long and straight behind her
    lift: 0.24, curl: 0.02, tip: -0.02,
    swayAmp: 0.07, swayRate: 1.1, flick: 0.6, wrapScale: 0.35,
  },
  { // high-flag: held high, waving slowly like a banner
    lift: 0.68, curl: 0.12, tip: 0.25,
    swayAmp: 0.14, swayRate: 1.5, flick: 0.7, wrapScale: 0.6,
  },
  { // low-drag: hanging low, only the tip stirring
    lift: -0.30, curl: 0.34, tip: 0.10,
    swayAmp: 0.05, swayRate: 0.8, flick: 1.1, wrapScale: 0.8,
  },
  { // question-hook: straight out, then the tip curls
    // over into a question mark
    lift: 0.22, curl: 0.10, tip: 1.00,
    swayAmp: 0.06, swayRate: 1.0, flick: 0.4, wrapScale: 0.55,
  },
  { // side-wrap: wrapped around toward the other leg
    lift: -0.06, curl: -0.85, tip: 0.30,
    swayAmp: 0.06, swayRate: 0.9, flick: 0.35, wrapScale: 1.0,
  },
  { // excited-wag: happy and lively, but the old
    // amp 0.30 / rate 3.4 summed over five segments into
    // a whip-like vibration (2026-12-22); keep it a wag.
    lift: 0.40, curl: 0.42, tip: 0.12,
    swayAmp: 0.16, swayRate: 2.2, flick: 0.8, wrapScale: 0.7,
  },
  { // sleepy-slow: barely moving, tip twitching in dreams
    lift: -0.14, curl: 0.72, tip: 0.22,
    swayAmp: 0.035, swayRate: 0.55, flick: 0.9, wrapScale: 1.05,
  },
];

// Palm pattern parameters per hand: curl per finger
// (0 = straight, 1 = full fist), spread splays the fingers
// apart, claw shifts the bend from the base joint to the
// outer joints (cat paw), and thumb is the thumb's own
// curl across the palm. Measured finger axes: curl is z
// (+left / -right, mirrored), spread is x (index -, ring
// and little +, same both hands), thumb opposition is x+.
const PALM_STYLE_POSES = [
  { // relaxed: naturally a little curled, never flat-stiff
    index: 0.28, middle: 0.32, ring: 0.36, little: 0.40,
    thumb: 0.30, spread: 0.10, claw: 0,
  },
  { // open-spread: fingers opened wide, a small paa
    index: 0.02, middle: 0.02, ring: 0.04, little: 0.06,
    thumb: 0.05, spread: 1.0, claw: 0,
  },
  { // flat-open: open with fingers neatly together
    index: 0.05, middle: 0.05, ring: 0.06, little: 0.08,
    thumb: 0.10, spread: -0.25, claw: 0,
  },
  { // soft-fist: loosely held, fingertips resting in
    index: 0.62, middle: 0.66, ring: 0.70, little: 0.74,
    thumb: 0.45, spread: 0, claw: 0,
  },
  { // fist: a proper little guu
    index: 0.95, middle: 0.98, ring: 1.0, little: 1.0,
    thumb: 0.70, spread: -0.1, claw: 0,
  },
  { // half-curl: halfway closed, thoughtful
    index: 0.48, middle: 0.50, ring: 0.54, little: 0.58,
    thumb: 0.38, spread: 0.15, claw: 0.15,
  },
  { // cat-paw: base joints open, outer joints hooked
    index: 0.55, middle: 0.58, ring: 0.60, little: 0.62,
    thumb: 0.35, spread: 0.45, claw: 1.0,
  },
  { // one-point: index out, the rest folded away
    index: 0.03, middle: 0.92, ring: 0.95, little: 0.97,
    thumb: 0.62, spread: 0, claw: 0,
  },
  { // pinky: little finger up, a tiny promise sign
    index: 0.90, middle: 0.94, ring: 0.96, little: 0.04,
    thumb: 0.58, spread: 0.2, claw: 0,
  },
  { // cup: the whole palm rounded like holding water
    index: 0.42, middle: 0.46, ring: 0.50, little: 0.55,
    thumb: 0.30, spread: -0.35, claw: 0.35,
  },
];


// Scene poses: pre-made pose libraries for the moments she
// actually finds herself in -- the four classic emotions
// (joy / anger / sorrow / pleasure) plus greeting,
// listening, explaining, surprise, shyness, thinking,
// sleepiness and worry. Ten poses are saved per scene;
// setScene() picks one (never the same twice in a row for
// that scene), crossfades it in over the loose base
// animation, holds it a few seconds and lets it melt away,
// so a line of dialogue comes with a body that matches it
// instead of the same talk gesture every time. Offsets use
// the same measured bone axes as the standing styles:
// arm [x forward-, z raise- left / raise+ right], forearm
// [x bend-, z across-front+ left / - right]; o carries
// head [x,z], chest/spine pitch, hip roll, root shift,
// ear perk/droop, tail lift/curl, palm pattern indices
// (into PALM_STYLE_POSES), a small bounce/sway, eyelid
// droop and shoulder shrug. Each scene base also carries
// a smile value for the smile morph (see pose()): joy
// 1.0 down through the neutral 0.55 to sorrow -0.55 and
// anger -0.7 (negative = pout, compressed 0.5x in the
// uniform so the mouth corners drop gently, not tear).
// Elbows stay loosely bent and
// hands stay out of her body via the guards below, exactly
// like every other layer.
const scenePose = (name, aL, fL, aR, fR, o = {}) => ({
  name,
  armLX: aL[0], armLZ: aL[1], foreLX: fL[0], foreLZ: fL[1],
  armRX: aR[0], armRZ: aR[1], foreRX: fR[0], foreRZ: fR[1],
  headX: o.h?.[0] ?? 0, headZ: o.h?.[1] ?? 0, headY: o.hy ?? 0,
  chestX: o.c ?? 0, spineX: o.sp ?? 0, hipsZ: o.hz ?? 0,
  rootX: o.rx ?? 0, rootY: o.ry ?? 0,
  ear: o.e ?? 0, tailLift: o.tl ?? 0, tailCurl: o.tc ?? 0,
  palmL: o.p?.[0] ?? 0, palmR: o.p?.[1] ?? 0,
  bounce: o.b ?? 0, sway: o.sw ?? 0, lid: o.lid ?? 0,
  shrug: o.sh ?? 0, kneeL: o.kn?.[0] ?? 0, kneeR: o.kn?.[1] ?? 0,
  footYL: o.ft?.[0] ?? 0, footYR: o.ft?.[1] ?? 0,
});
const SCENE_POSE_TABLES = {
  joy: { // 喜: bright, bouncy, ears and tail up
    base: { ear: 0.16, tailLift: 0.34, tailCurl: 0.10, bounce: 0.010,
      smile: 1.0, joy: 1, alert: 0.15, blush: 0.55 },
    poses: [
      scenePose('both-hands-up', [-0.15, -2.30], [-0.45, -0.75], [-0.15, 2.30], [-0.45, 0.75], { h: [-0.08, 0.05], c: -0.05, p: [1, 1], b: 0.016 }),
      scenePose('cheek-hands', [-0.10, -0.68], [-1.72, -0.30], [-0.10, 0.68], [-1.72, 0.30], { h: [0.02, 0.10], p: [1, 1], ft: [-0.14, 0.14] }),
      scenePose('chest-clasp', [-0.40, -0.05], [-1.32, 0.38], [-0.40, 0.05], [-1.32, -0.38], { h: [-0.04, -0.07], c: -0.03, p: [3, 3], sw: 0.010 }),
      scenePose('one-hand-wave', [-0.10, -2.25], [-0.55, -0.85], [-0.12, -0.04], [-0.35, -0.30], { h: [-0.05, 0.12], hz: 0.04, p: [1, 0] }),
      scenePose('fists-cheer', [-0.30, -0.35], [-1.05, 0.15], [-0.30, 0.35], [-1.05, -0.15], { h: [-0.06, 0], c: -0.04, p: [4, 4], b: 0.018 }),
      scenePose('open-palms', [-0.85, -0.35], [-0.35, -0.15], [-0.85, 0.35], [-0.35, 0.15], { h: [-0.03, -0.05], p: [1, 1], sw: 0.008 }),
      scenePose('lean-in-smile', [-0.35, -0.10], [-0.95, 0.30], [0.05, -0.05], [-0.25, -0.15], { h: [0.06, 0.09], c: 0.10, sp: 0.05, p: [2, 0] }),
      scenePose('hop-ready', [-0.20, -0.85], [-0.85, -0.55], [-0.20, 0.85], [-0.85, 0.55], { h: [-0.05, 0], kn: [0.16, 0.16], ry: -0.012, p: [1, 1], b: 0.020 }),
      scenePose('hands-behind-bounce', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.05, -0.08], c: -0.06, ft: [-0.16, 0.16] }),
      scenePose('point-up', [-0.25, -2.40], [-0.35, -0.55], [-0.18, 0.02], [-0.55, -0.42], { h: [-0.10, 0.06], p: [7, 3] }),
    ],
  },
  anger: { // 怒: a cute pout, never a threat -- fists, crossed
    // arms, foot tap, ears back, tail low and flicking
    base: { ear: -0.20, tailLift: -0.22, tailCurl: -0.10, smile: -0.5, joy: -0.45, alert: -1.1, blush: 0.35 },
    poses: [
      scenePose('arms-crossed-pout', [-0.15, 0.05], [-0.85, 0.78], [-0.15, -0.05], [-0.78, -0.78], { h: [0.08, -0.04], hy: 0.18, c: 0.03, p: [3, 3] }),
      scenePose('hands-on-hips', [-0.05, -0.45], [-0.60, 0.68], [-0.05, 0.45], [-0.60, -0.68], { h: [0.05, 0.03], c: -0.03, hz: 0.05, p: [4, 4] }),
      scenePose('fists-down', [0.10, 0.16], [-0.10, 0.05], [0.10, -0.16], [-0.10, -0.05], { h: [0.10, 0], c: 0.06, sp: 0.04, p: [4, 4], b: 0.006 }),
      scenePose('point-scold', [-1.00, -0.18], [-0.20, -0.10], [-0.05, 0.42], [-0.60, -0.68], { h: [0.04, -0.06], c: 0.05, p: [7, 4] }),
      scenePose('turn-away', [-0.15, 0.04], [-0.50, 0.50], [-0.15, -0.04], [-0.50, -0.50], { h: [0.02, 0.08], hy: 0.55, hz: -0.04, p: [3, 3] }),
      scenePose('cheek-puff-hands', [-0.10, -0.70], [-1.74, -0.28], [-0.10, 0.70], [-1.74, 0.28], { h: [0.09, 0], p: [4, 4] }),
      scenePose('foot-tap-hip', [-0.05, -0.45], [-0.60, 0.68], [0.05, -0.02], [-0.20, -0.10], { h: [0.03, 0.09], hz: 0.06, kn: [0.05, 0.20], ft: [0, 0.22], p: [4, 4] }),
      scenePose('lean-forward-glare', [-0.40, -0.20], [-0.80, 0.25], [-0.40, 0.20], [-0.80, -0.25], { h: [-0.02, 0], c: 0.14, sp: 0.08, p: [4, 4] }),
      scenePose('one-fist-chest', [-0.30, -0.08], [-1.10, 0.20], [0.08, -0.10], [-0.15, -0.05], { h: [0.07, -0.08], hy: -0.15, p: [4, 4] }),
      scenePose('stomp-ready', [-0.20, -0.30], [-0.70, -0.30], [-0.20, 0.30], [-0.70, 0.30], { h: [0.06, 0], kn: [0.22, 0.06], ry: -0.010, p: [4, 4], b: 0.008 }),
    ],
  },
  sorrow: { // 哀: small, drooped ears and tail, hands held close
    base: { ear: -0.24, tailLift: -0.34, tailCurl: 0.18, lid: 0.35,
      smile: -0.35, joy: -0.85, alert: 0.35, blush: 0.1 },
    poses: [
      scenePose('head-down-clasp', [-0.15, 0.03], [-0.52, 0.50], [-0.15, -0.03], [-0.52, -0.50], { h: [0.26, 0.03], c: 0.10, sp: 0.08, p: [3, 3] }),
      scenePose('elbow-hold', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.18, -0.10], hy: 0.22, p: [3, 3] }),
      scenePose('hands-to-mouth', [-0.40, -0.42], [-1.68, 0.20], [-0.40, 0.42], [-1.68, -0.20], { h: [0.20, 0], c: 0.08, p: [2, 2] }),
      scenePose('drooped-arms', [0.12, 0.14], [-0.05, -0.05], [0.12, -0.14], [-0.05, 0.05], { h: [0.24, -0.05], c: 0.09, sp: 0.07, sh: -0.06, p: [0, 0] }),
      scenePose('self-hug', [-0.20, 0.10], [-0.95, 0.85], [-0.20, -0.10], [-0.95, -0.85], { h: [0.22, 0.06], c: 0.12, sp: 0.09, p: [3, 3], sw: 0.006 }),
      scenePose('one-cheek-rest', [-0.10, -0.62], [-1.75, -0.35], [0.08, -0.08], [-0.12, -0.05], { h: [0.16, 0.16], hz: 0.04, p: [2, 0] }),
      scenePose('pigeon-toed-small', [-0.18, 0.05], [-0.45, 0.46], [-0.18, -0.05], [-0.45, -0.46], { h: [0.22, -0.04], kn: [0.10, 0.10], ft: [-0.20, 0.20], p: [3, 3] }),
      scenePose('turned-away', [-0.12, 0.04], [-0.48, 0.48], [-0.12, -0.04], [-0.48, -0.48], { h: [0.18, 0.05], hy: 0.48, p: [3, 3] }),
      scenePose('chest-hands', [-0.30, -0.02], [-1.18, 0.34], [-0.30, 0.02], [-1.18, -0.34], { h: [0.20, 0], c: 0.07, p: [2, 2] }),
      scenePose('sigh-lean', [-0.05, -0.18], [-0.30, -0.20], [-0.05, 0.18], [-0.30, 0.20], { h: [0.28, -0.07], c: 0.13, sp: 0.10, sh: -0.08, ry: -0.008, p: [0, 0] }),
    ],
  },
  pleasure: { // 楽: relaxed delight, swaying to the room
    base: { ear: 0.10, tailLift: 0.22, tailCurl: 0.16, sway: 0.012,
      smile: 0.98, joy: 0.95, alert: 0, blush: 0.5, lid: 0.3 },
    poses: [
      scenePose('sway-clasp', [-0.15, 0.02], [-0.50, 0.50], [-0.15, -0.02], [-0.50, -0.50], { h: [0.02, 0.10], p: [3, 3], ft: [-0.12, 0.12] }),
      scenePose('hands-behind-sway', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.03, -0.09], c: -0.05, sw: 0.016 }),
      scenePose('cheek-hands-sway', [-0.10, -0.68], [-1.72, -0.30], [-0.10, 0.68], [-1.72, 0.30], { h: [0.04, -0.08], p: [2, 2] }),
      scenePose('one-arm-up-sway', [-0.12, -2.35], [-0.05, -0.95], [-0.10, 0.02], [-0.40, -0.35], { h: [-0.04, 0.10], hz: 0.05, p: [1, 0] }),
      scenePose('open-palms-sway', [-0.50, -0.35], [-0.55, -0.20], [-0.50, 0.35], [-0.55, 0.20], { h: [0.02, 0.06], p: [1, 1], sw: 0.018 }),
      scenePose('contrapposto-relax', [-0.06, -0.04], [-0.20, -0.10], [0.08, -0.06], [-0.35, -0.20], { h: [0.02, -0.07], hz: -0.06, kn: [0.14, 0.03], p: [0, 0] }),
      scenePose('chest-hands-sway', [-0.40, -0.05], [-1.32, 0.38], [-0.40, 0.05], [-1.32, -0.38], { h: [0.05, 0.08], p: [3, 3] }),
      scenePose('toe-tap', [-0.18, 0.04], [-0.45, 0.44], [-0.18, -0.04], [-0.45, -0.44], { h: [0.03, -0.06], kn: [0.04, 0.18], ft: [-0.10, 0.18], b: 0.008 }),
      scenePose('stretch-pleasure', [-0.10, -2.35], [-0.05, -0.95], [-0.10, 2.35], [-0.05, 0.95], { h: [-0.10, 0.04], c: -0.06, p: [1, 1], ry: 0.010 }),
      scenePose('lean-cheek', [-0.10, -0.62], [-1.75, -0.35], [-0.20, 0.02], [-0.70, -0.55], { h: [0.06, 0.15], hz: 0.04, p: [2, 3] }),
    ],
  },
  greeting: { // 挨拶: wave, bow, welcome
    base: { ear: 0.14, tailLift: 0.28, tailCurl: 0.08, smile: 1.0, joy: 0.9, alert: 0.2, blush: 0.45 },
    poses: [
      scenePose('big-wave', [-0.10, -2.50], [-0.15, -0.90], [-0.12, -0.02], [-0.35, -0.30], { h: [-0.04, 0.10], p: [1, 0], b: 0.008 }),
      scenePose('small-wave', [-0.25, -2.10], [-0.25, -0.70], [-0.15, -0.02], [-0.45, -0.42], { h: [0.02, -0.08], p: [2, 3] }),
      scenePose('bow-clasp', [-0.15, 0.03], [-0.52, 0.50], [-0.15, -0.03], [-0.52, -0.50], { h: [0.24, 0], c: 0.18, sp: 0.14, p: [3, 3] }),
      scenePose('bow-hands-behind', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.20, 0.04], c: 0.15, sp: 0.11 }),
      scenePose('welcome-palms', [-0.85, -0.40], [-0.35, -0.15], [-0.85, 0.40], [-0.35, 0.15], { h: [-0.02, 0.05], c: 0.04, p: [1, 1] }),
      scenePose('lean-in-hello', [-0.35, -0.10], [-0.90, 0.30], [0.05, -0.04], [-0.25, -0.12], { h: [0.05, -0.10], c: 0.11, sp: 0.06, p: [2, 0] }),
      scenePose('both-hands-wave', [-0.12, -2.45], [-0.18, -0.80], [-0.12, 2.45], [-0.18, 0.80], { h: [-0.05, 0], p: [1, 1], b: 0.012 }),
      scenePose('cheek-hello', [-0.10, -0.38], [-1.62, -0.32], [-0.18, -0.02], [-0.50, -0.45], { h: [0.03, 0.13], hz: 0.04, p: [2, 3] }),
      scenePose('hop-hello', [-0.20, -1.00], [-0.80, -0.60], [-0.20, 1.00], [-0.80, 0.60], { h: [-0.04, -0.05], kn: [0.15, 0.15], ry: -0.010, p: [1, 1], b: 0.016 }),
      scenePose('nod-clasp', [-0.15, 0.02], [-0.50, 0.50], [-0.15, -0.02], [-0.50, -0.50], { h: [0.14, 0.06], c: 0.06, p: [3, 3], sw: 0.006 }),
    ],
  },
  listening: { // 聞く: leaned in, hands clasped, ear cocked
    base: { ear: 0.18, tailLift: 0.10, tailCurl: 0.22, smile: 0.85, joy: 0.55, alert: 0.3, blush: 0.3 },
    poses: [
      scenePose('waist-clasp-lean', [-0.20, -0.05], [-0.65, 0.60], [-0.20, 0.05], [-0.70, -0.60], { h: [0.06, 0.10], c: 0.10, p: [3, 3] }),
      scenePose('cheek-rest-listen', [-0.10, -0.62], [-1.75, -0.35], [-0.18, -0.02], [-0.55, -0.48], { h: [0.05, 0.16], c: 0.07, p: [2, 3] }),
      scenePose('hands-behind-lean', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.07, -0.08], c: 0.08, sp: 0.05 }),
      scenePose('chest-clasp-listen', [-0.40, -0.05], [-1.32, 0.38], [-0.40, 0.05], [-1.32, -0.38], { h: [0.04, 0.07], c: 0.09, p: [3, 3] }),
      scenePose('head-tilt-clasp', [-0.15, 0.02], [-0.50, 0.50], [-0.15, -0.02], [-0.50, -0.50], { h: [0.03, -0.16], c: 0.08, p: [3, 3] }),
      scenePose('elbow-hold-listen', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.05, 0.11], c: 0.08, hy: -0.12, p: [3, 3] }),
      scenePose('open-palm-listen', [-0.50, -0.25], [-0.55, -0.15], [-0.15, -0.02], [-0.45, -0.42], { h: [0.05, -0.06], c: 0.10, p: [2, 3] }),
      scenePose('nod-ready', [-0.18, 0.03], [-0.48, 0.46], [-0.18, -0.03], [-0.48, -0.46], { h: [0.10, 0.05], c: 0.09, p: [3, 3], ft: [-0.10, 0.10] }),
      scenePose('side-lean-listen', [-0.10, -0.20], [-0.40, -0.25], [-0.22, 0.02], [-0.70, -0.60], { h: [0.04, 0.18], hz: 0.05, c: 0.07, p: [0, 3] }),
      scenePose('mouth-cover-listen', [-0.35, -0.05], [-1.55, 0.38], [-0.15, -0.02], [-0.45, -0.42], { h: [0.06, -0.09], c: 0.09, p: [2, 3] }),
    ],
  },
  explaining: { // 説明: one hand counts, points, presents
    base: { ear: 0.08, tailLift: 0.14, tailCurl: 0.12, smile: 0.85, joy: 0.5, alert: 0.25, blush: 0.3 },
    poses: [
      scenePose('point-present', [-0.95, -0.20], [-0.25, -0.12], [-0.15, -0.02], [-0.45, -0.42], { h: [0.02, -0.06], c: 0.04, p: [7, 3] }),
      scenePose('open-palm-explain', [-0.55, -0.30], [-0.50, -0.15], [-0.20, 0.02], [-0.70, -0.55], { h: [0.03, 0.07], p: [2, 3] }),
      scenePose('both-palms-up', [-0.50, -0.35], [-0.55, -0.20], [-0.50, 0.35], [-0.55, 0.20], { h: [0.02, 0], c: 0.03, p: [9, 9] }),
      scenePose('count-fingers', [-0.35, -0.10], [-1.05, 0.20], [-0.40, 0.10], [-0.85, -0.35], { h: [0.10, 0.05], p: [7, 7] }),
      scenePose('chest-hand-explain', [-0.30, -0.02], [-1.18, 0.30], [-0.55, 0.25], [-0.50, 0.15], { h: [0.02, -0.08], p: [2, 2] }),
      scenePose('side-present', [-0.15, -0.02], [-0.45, 0.42], [-0.45, 0.85], [-0.45, 0.30], { h: [0.02, 0.10], hy: -0.20, p: [3, 2] }),
      scenePose('shrug-explain', [-0.05, -0.55], [-0.85, -0.45], [-0.05, 0.55], [-0.85, 0.45], { h: [0.03, -0.05], sh: 0.12, p: [1, 1] }),
      scenePose('lean-point', [-0.75, -0.12], [-0.28, -0.08], [0.05, -0.04], [-0.20, -0.10], { h: [0.05, 0.06], c: 0.12, sp: 0.06, p: [7, 0] }),
      scenePose('hands-apart-size', [-0.45, -0.55], [-0.60, -0.25], [-0.45, 0.55], [-0.60, 0.25], { h: [0.04, 0], p: [2, 2], sw: 0.006 }),
      scenePose('nod-explain', [-0.20, -0.05], [-0.80, 0.45], [-0.20, 0.05], [-0.85, -0.45], { h: [0.09, -0.07], c: 0.05, p: [3, 3] }),
    ],
  },
  surprised: { // 驚き: hands fly up, ears up, a little jump
    base: { ear: 0.24, tailLift: 0.42, tailCurl: -0.05, bounce: 0.010,
      smile: 0.5, joy: 0.1, alert: 1.2, blush: 0.25 },
    poses: [
      scenePose('hands-up', [-0.10, -2.25], [-0.55, -0.60], [-0.10, 2.25], [-0.55, 0.60], { h: [-0.08, 0], c: -0.05, p: [1, 1] }),
      scenePose('mouth-cover', [-0.40, -0.42], [-1.68, 0.20], [-0.40, 0.42], [-1.68, -0.20], { h: [-0.04, 0.05], p: [1, 1] }),
      scenePose('cheek-hands-startle', [-0.10, -0.70], [-1.74, -0.28], [-0.10, 0.70], [-1.74, 0.28], { h: [-0.06, -0.06], p: [1, 1], kn: [0.10, 0.10] }),
      scenePose('lean-back', [-0.30, -0.45], [-0.70, -0.35], [-0.30, 0.45], [-0.70, 0.35], { h: [-0.10, 0.04], c: -0.10, sp: -0.07, ry: 0.006, p: [1, 1] }),
      scenePose('one-hand-mouth', [-0.35, -0.05], [-1.58, 0.35], [-0.15, 0.30], [-0.65, 0.35], { h: [-0.03, -0.09], p: [1, 1] }),
      scenePose('ear-cover', [-0.05, -0.65], [-1.72, -0.20], [-0.05, 0.65], [-1.72, 0.20], { h: [0.02, 0], c: 0.04, p: [2, 2] }),
      scenePose('fists-chest-startle', [-0.30, -0.12], [-1.10, 0.18], [-0.30, 0.12], [-1.10, -0.18], { h: [-0.05, 0.07], kn: [0.14, 0.14], ry: -0.010, p: [4, 4] }),
      scenePose('point-shock', [-1.00, -0.18], [-0.20, -0.10], [-0.35, 0.05], [-1.55, -0.38], { h: [-0.04, -0.05], hy: 0.15, p: [7, 1] }),
      scenePose('shrug-startle', [-0.05, -0.60], [-0.90, -0.50], [-0.05, 0.60], [-0.90, 0.50], { h: [-0.06, 0.08], sh: 0.16, p: [1, 1] }),
      scenePose('hop-back', [-0.25, -0.80], [-0.60, -0.50], [-0.25, 0.80], [-0.60, 0.50], { h: [-0.08, -0.04], c: -0.07, kn: [0.18, 0.18], ry: -0.012, p: [1, 1], b: 0.018 }),
    ],
  },
  shy: { // 照れ: small, turned a little away, hands fidgeting
    base: { ear: -0.10, tailLift: -0.08, tailCurl: 0.42, lid: 0.18,
      smile: 0.95, joy: 1.1, alert: -0.1, blush: 1 },
    poses: [
      scenePose('cheek-hands-shy', [-0.10, -0.68], [-1.72, -0.30], [-0.10, 0.68], [-1.72, 0.30], { h: [0.12, 0.08], hy: 0.25, p: [2, 2], ft: [-0.16, 0.16] }),
      scenePose('elbow-hold-shy', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.14, -0.10], hy: 0.32, p: [3, 3] }),
      scenePose('hands-behind-shy', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.10, 0.09], hy: -0.28, c: 0.04, ft: [-0.18, 0.18] }),
      scenePose('mouth-cover-shy', [-0.40, -0.42], [-1.68, 0.20], [-0.40, 0.42], [-1.68, -0.20], { h: [0.13, -0.05], hy: 0.20, p: [2, 2] }),
      scenePose('low-clasp-fidget', [-0.15, 0.03], [-0.52, 0.52], [-0.15, -0.03], [-0.52, -0.52], { h: [0.15, 0.06], hy: -0.22, p: [3, 3], sw: 0.010 }),
      scenePose('one-cheek-shy', [-0.10, -0.62], [-1.75, -0.35], [-0.15, -0.02], [-0.45, -0.42], { h: [0.11, 0.15], hy: 0.18, hz: 0.04, p: [2, 3] }),
      scenePose('chest-clasp-shy', [-0.40, -0.05], [-1.32, 0.38], [-0.40, 0.05], [-1.32, -0.38], { h: [0.13, -0.07], hy: -0.18, c: 0.05, p: [3, 3] }),
      scenePose('pigeon-toed-shy', [-0.18, 0.05], [-0.45, 0.46], [-0.18, -0.05], [-0.45, -0.46], { h: [0.14, 0.04], kn: [0.10, 0.10], ft: [-0.22, 0.22], p: [3, 3] }),
      scenePose('hair-touch-shy', [-0.10, -0.55], [-1.75, -0.50], [-0.15, -0.02], [-0.48, -0.45], { h: [0.09, -0.12], hy: 0.24, p: [2, 3] }),
      scenePose('bow-shy', [-0.15, 0.03], [-0.52, 0.50], [-0.15, -0.03], [-0.52, -0.50], { h: [0.22, 0.05], hy: 0.15, c: 0.14, sp: 0.10, p: [3, 3] }),
    ],
  },
  thinking: { // 考え中: chin, cheek, crossed arms, gaze up
    base: { ear: 0.04, tailLift: 0.02, tailCurl: 0.30, smile: 0.5, joy: -0.2, alert: -0.85, blush: 0.1 },
    poses: [
      scenePose('chin-rest', [-0.20, -0.15], [-1.70, -0.25], [-0.25, -0.05], [-0.80, -0.75], { h: [0.06, 0.10], hy: 0.18, p: [3, 3] }),
      scenePose('cheek-think', [-0.10, -0.62], [-1.75, -0.35], [-0.15, 0.02], [-0.85, -0.78], { h: [0.05, 0.15], p: [2, 3] }),
      scenePose('arms-crossed-think', [-0.15, 0.05], [-0.85, 0.78], [-0.15, -0.05], [-0.78, -0.78], { h: [0.08, -0.07], hy: -0.20, p: [3, 3] }),
      scenePose('head-scratch', [-0.10, -0.55], [-1.75, -0.55], [-0.05, 0.40], [-0.60, -0.68], { h: [0.04, -0.12], hy: 0.15, p: [2, 4] }),
      scenePose('mouth-think', [-0.35, -0.05], [-1.58, 0.35], [-0.15, -0.02], [-0.50, -0.45], { h: [0.07, 0.06], hy: -0.15, p: [2, 3] }),
      scenePose('point-up-idea', [-0.25, -2.35], [-0.40, -0.55], [-0.18, 0.02], [-0.55, -0.42], { h: [-0.09, 0.05], p: [7, 3], b: 0.008 }),
      scenePose('elbow-hold-think', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.09, -0.10], hy: 0.25, p: [3, 3] }),
      scenePose('hands-behind-think', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.02, 0.09], hy: -0.30, c: 0.03, sw: 0.006 }),
      scenePose('chest-clasp-think', [-0.40, -0.05], [-1.32, 0.38], [-0.40, 0.05], [-1.32, -0.38], { h: [0.10, -0.05], hy: 0.20, p: [3, 3] }),
      scenePose('shrug-think', [-0.05, -0.52], [-0.85, -0.42], [-0.05, 0.52], [-0.85, 0.42], { h: [0.05, 0.08], sh: 0.10, hy: -0.18, p: [2, 2] }),
    ],
  },
  sleepy: { // 眠い: drooping, rubbing, yawning, swaying
    base: { ear: -0.22, tailLift: -0.30, tailCurl: 0.24, lid: 0.55, sway: 0.008,
      smile: 0.45, joy: -0.8, alert: -0.25, blush: 0.1 },
    poses: [
      scenePose('eye-rub', [-0.10, -0.68], [-1.78, -0.30], [0.08, -0.08], [-0.12, -0.05], { h: [0.16, 0.10], c: 0.07, p: [4, 0] }),
      scenePose('both-eye-rub', [-0.10, -0.68], [-1.78, -0.28], [-0.10, 0.68], [-1.78, 0.28], { h: [0.18, 0], c: 0.08, p: [4, 4] }),
      scenePose('yawn-cover', [-0.35, -0.05], [-1.58, 0.35], [0.10, -0.10], [-0.10, -0.05], { h: [0.10, -0.06], c: 0.05, p: [2, 0] }),
      scenePose('droop-stand', [0.12, 0.14], [-0.05, -0.05], [0.12, -0.14], [-0.05, 0.05], { h: [0.24, 0.06], c: 0.10, sp: 0.08, sh: -0.07, p: [0, 0] }),
      scenePose('cheek-pillow-stand', [-0.10, -0.62], [-1.75, -0.35], [-0.10, 0.62], [-1.75, 0.35], { h: [0.18, 0.14], hz: 0.05, p: [2, 2] }),
      scenePose('stretch-sleepy', [-0.10, -2.30], [-0.05, -0.95], [-0.10, 2.30], [-0.05, 0.95], { h: [-0.08, 0.04], c: -0.05, p: [1, 1], ry: 0.008 }),
      scenePose('self-hug-sleepy', [-0.20, 0.10], [-0.95, 0.85], [-0.20, -0.10], [-0.95, -0.85], { h: [0.20, -0.05], c: 0.10, sp: 0.08, p: [3, 3] }),
      scenePose('head-nod', [-0.15, 0.03], [-0.52, 0.50], [-0.15, -0.03], [-0.52, -0.50], { h: [0.30, 0.03], c: 0.12, sp: 0.09, p: [3, 3], b: 0.004 }),
      scenePose('elbow-hold-sleepy', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.20, -0.11], hy: 0.18, p: [3, 3] }),
      scenePose('hands-behind-sleepy', [0.42, 0.08], [0.25, 0.20], [0.42, -0.08], [0.20, -0.20], { h: [0.18, 0.07], c: 0.07, sp: 0.05, ft: [-0.14, 0.14] }),
    ],
  },
  worried: { // 心配: hands wrung, leaning in, checking
    base: { ear: -0.14, tailLift: -0.16, tailCurl: 0.34, lid: 0.15,
      smile: 0.25, joy: -0.35, alert: 0.55, blush: 0.15 },
    poses: [
      scenePose('hands-wrung', [-0.20, -0.02], [-0.70, 0.58], [-0.20, 0.02], [-0.75, -0.58], { h: [0.10, 0.06], c: 0.09, p: [3, 3], sw: 0.008 }),
      scenePose('chest-clasp-worried', [-0.30, 0], [-1.18, 0.36], [-0.30, 0], [-1.18, -0.36], { h: [0.09, -0.06], c: 0.07, p: [3, 3] }),
      scenePose('mouth-cover-worried', [-0.35, -0.05], [-1.56, 0.38], [-0.20, 0.02], [-0.75, -0.60], { h: [0.08, 0.05], c: 0.08, p: [2, 3] }),
      scenePose('lean-check', [-0.45, -0.20], [-0.65, -0.20], [-0.15, -0.02], [-0.50, -0.45], { h: [0.04, -0.08], hy: 0.20, c: 0.14, sp: 0.07, p: [2, 3] }),
      scenePose('elbow-hold-worried', [-0.05, 0], [-0.15, 0], [-0.30, 0.02], [-0.65, -0.95], { h: [0.11, -0.10], hy: -0.20, p: [3, 3] }),
      scenePose('self-hug-worried', [-0.20, 0.10], [-0.95, 0.85], [-0.20, -0.10], [-0.95, -0.85], { h: [0.13, 0.05], c: 0.10, sp: 0.07, p: [3, 3] }),
      scenePose('point-warning', [-1.00, -0.18], [-0.20, -0.10], [-0.30, 0.02], [-1.15, -0.36], { h: [0.05, -0.05], c: 0.08, p: [7, 3] }),
      scenePose('palms-down-calm', [-0.50, -0.30], [-0.45, -0.15], [-0.50, 0.30], [-0.45, 0.15], { h: [0.07, 0.04], c: 0.06, p: [2, 2] }),
      scenePose('cheek-worried', [-0.10, -0.62], [-1.75, -0.35], [-0.18, -0.02], [-0.60, -0.52], { h: [0.10, 0.14], hz: 0.04, p: [2, 3] }),
      scenePose('pigeon-worried', [-0.18, 0.05], [-0.50, 0.50], [-0.18, -0.05], [-0.50, -0.50], { h: [0.12, -0.04], kn: [0.10, 0.10], ft: [-0.20, 0.20], p: [3, 3], sw: 0.010 }),
    ],
  },
};
export const FELIS_SCENES = Object.keys(SCENE_POSE_TABLES);
export const FELIS_SCENE_POSE_NAMES = Object.fromEntries(
  Object.entries(SCENE_POSE_TABLES).map(([scene, table]) => [
    scene, table.poses.map((pose) => pose.name),
  ]));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

// --- tiny mat4 helpers (column-major, like WebGL) --------------
function identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return o;
}
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const o = new Array(16).fill(0);
  o[0] = f / aspect; o[5] = f;
  o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = 2 * far * near / (near - far);
  return o;
}
function compose(t, q, s) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
function quatAxis(ax, ay, az, angle) {
  const s = Math.sin(angle / 2);
  return [ax * s, ay * s, az * s, Math.cos(angle / 2)];
}
function quatMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const quatEuler = (x, y, z) => quatMul(
  quatAxis(0, 1, 0, y), quatMul(quatAxis(1, 0, 0, x), quatAxis(0, 0, 1, z)));

// --- minimal GLB reader -----------------------------------------
function parseGlb(buffer, jointNames = FELIS_CORE_JOINTS) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not glb');
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(
    new Uint8Array(buffer, 20, jsonLen)));
  let bin = null;
  let off = 20 + jsonLen;
  if (off < buffer.byteLength) {
    const binLen = view.getUint32(off, true);
    bin = new Uint8Array(buffer, off + 8, binLen);
  }
  const readAccessor = (index) => {
    const acc = json.accessors[index];
    if (acc.bufferView === undefined) {
      // Sparse-only accessor (morph deltas): zeros plus the
      // listed overrides.
      const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
      const out = new Float32Array(acc.count * n);
      const sparse = acc.sparse;
      const idxView = json.bufferViews[sparse.indices.bufferView];
      const idxComp = { 5123: Uint16Array, 5125: Uint32Array,
        5121: Uint8Array }[sparse.indices.componentType];
      const indices = new idxComp(bin.buffer,
        bin.byteOffset + (idxView.byteOffset || 0), sparse.count);
      const valView = json.bufferViews[sparse.values.bufferView];
      // Expression morphs store normalized int16 deltas
      // (full scale 4mm, scripts/add-felis-expressions.py);
      // older morphs are float32 metres.
      const int16 = acc.componentType === 5122;
      const values = new (int16 ? Int16Array : Float32Array)(
        bin.buffer, bin.byteOffset + (valView.byteOffset || 0),
        sparse.count * n);
      const scale = int16 ? 0.004 / 32767 : 1;
      for (let i = 0; i < sparse.count; i++) {
        for (let k = 0; k < n; k++) {
          out[indices[i] * n + k] = values[i * n + k] * scale;
        }
      }
      return out;
    }
    const bv = json.bufferViews[acc.bufferView];
    const comp = { 5126: Float32Array, 5123: Uint16Array,
      5125: Uint32Array, 5121: Uint8Array }[acc.componentType];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    if (!bv.byteStride || bv.byteStride === comp.BYTES_PER_ELEMENT * n) {
      const raw = new comp(bin.buffer, bin.byteOffset + start,
        acc.count * n);
      if (acc.normalized) {
        const scale = comp === Uint8Array ? 255 : 65535;
        return Float32Array.from(raw, (v) => v / scale);
      }
      return raw;
    }
    const out = new comp(acc.count * n);
    const src = new comp(bin.buffer, bin.byteOffset);
    const stride = bv.byteStride / comp.BYTES_PER_ELEMENT;
    const base = start / comp.BYTES_PER_ELEMENT;
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < n; k++) out[i * n + k] = src[base + i * stride + k];
    }
    return out;
  };
  const images = (json.images || []).map((img) => {
    const bv = json.bufferViews[img.bufferView];
    const bytes = bin.subarray(bv.byteOffset || 0,
      (bv.byteOffset || 0) + bv.byteLength);
    return createImageBitmap(new Blob([bytes], { type: img.mimeType }));
  });
  const materials = (json.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const base = pbr.baseColorFactor || [1, 1, 1, 1];
    const gold = isHairOrEarMaterial(m.name);
    return {
      name: m.name || '',
      // Gold hair / cat ears, per the user's Felis design.
      // A baked factor (the bundled model's pale gold) wins;
      // the tint is the fallback for untinted hair.
      color: gold && base[0] === 1 && base[1] === 1 && base[2] === 1
        ? [FELIS_GOLD_TINT[0], FELIS_GOLD_TINT[1], FELIS_GOLD_TINT[2], base[3]]
        : base,
      texture: pbr.baseColorTexture
        ? json.textures[pbr.baseColorTexture.index].source : -1,
      alphaTest: m.alphaMode === 'MASK',
      alphaCutoff: m.alphaCutoff ?? 0.5,
      // Translucent cloth (lace, veils) on outfit layers:
      // drawn after opaque items without writing depth.
      alphaBlend: m.alphaMode === 'BLEND',
      gloss: glossOfMaterial(m.name),
    };
  });
  const parentOf = new Map();
  (json.nodes || []).forEach((node, i) => {
    for (const child of node.children || []) parentOf.set(child, i);
  });
  // Remap every skin joint to its nearest animated ancestor.
  let skin = null;
  if (json.skins && json.skins.length) {
    const joints = json.skins[0].joints;
    // Essential joints keep their slot in jointNames (the
    // uJoints uniform array), not a compacted index: an
    // outfit GLB whose skin carries only the body joints
    // (no hair/finger bones) must still land its weights
    // on the same slots the base body animates. A joint
    // name that exists as a node but is not in this skin
    // has no inverse-bind matrix here, so it cannot be
    // essential for this model either.
    const essential = jointNames
      .map((name, slot) => ({
        slot,
        node: (json.nodes || [])
          .findIndex((node) => node.name === name),
      }))
      .filter(({ node }) => node >= 0 && joints.includes(node));
    const essentialIndex = new Map(
      essential.map(({ node, slot }) => [node, slot]));
    const remap = joints.map((node) => {
      let cur = node;
      while (!essentialIndex.has(cur) && parentOf.has(cur)) {
        cur = parentOf.get(cur);
      }
      return essentialIndex.get(cur) ?? essential[0]?.slot ?? 0;
    });
    const ibmAcc = json.accessors[json.skins[0].inverseBindMatrices];
    const ibmView = json.bufferViews[ibmAcc.bufferView];
    const ibmAll = new Float32Array(bin.buffer,
      bin.byteOffset + (ibmView.byteOffset || 0)
      + (ibmAcc.byteOffset || 0), ibmAcc.count * 16);
    const jointOfNode = new Map(joints.map((node, i) => [node, i]));
    skin = {
      nodes: essential.map(({ node }) => node),
      slots: essential.map(({ slot }) => slot),
      inverseBind: essential.map(({ node }) => Array.from(
        ibmAll.subarray(jointOfNode.get(node) * 16,
          jointOfNode.get(node) * 16 + 16))),
      remap,
    };
  }
  const meshes = (json.meshes || []).map((mesh) => mesh.primitives.map((p) => {
    const targetNames = mesh.extras?.targetNames || [];
    const morph = (pattern) => {
      const ti = targetNames.findIndex((name) => pattern.test(name));
      return ti >= 0 && p.targets && p.targets[ti]
        ? readAccessor(p.targets[ti].POSITION) : null;
    };
    const position = readAccessor(p.attributes.POSITION);
    const count = position.length / 3;
    return {
      position,
      normal: p.attributes.NORMAL !== undefined
        ? readAccessor(p.attributes.NORMAL)
        : new Float32Array(count * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)),
      uv: p.attributes.TEXCOORD_0 !== undefined
        ? readAccessor(p.attributes.TEXCOORD_0) : null,
      // Baked AO / cloth shading (bust valley, underband);
      // absent on most meshes, treated as white.
      color: p.attributes.COLOR_0 !== undefined
        ? readAccessor(p.attributes.COLOR_0) : null,
      // Imported avatars may be non-indexed; synthesise indices.
      index: p.indices !== undefined ? readAccessor(p.indices)
        : (count > 65535
          ? Uint32Array.from({ length: count }, (_, i) => i)
          : Uint16Array.from({ length: count }, (_, i) => i)),
      material: materials[p.material] || { color: [1, 1, 1, 1], texture: -1 },
      joint: p.attributes.JOINTS_0 !== undefined && skin
        ? Float32Array.from(readAccessor(p.attributes.JOINTS_0),
          (j) => skin.remap[j] ?? 0) : null,
      weight: p.attributes.WEIGHTS_0 !== undefined
        ? readAccessor(p.attributes.WEIGHTS_0) : null,
      blink: morph(/blink/i),
      mouth: morph(/v_aa|mouth/i),
      smile: morph(/smile/i),
      bust: morph(/bustOriginal/i),
      exprJoy: morph(/exprJoy/i),
      exprAlert: morph(/exprAlert/i),
    };
  }));
  const nodes = (json.nodes || []).map((n) => ({
    name: n.name || '',
    mesh: n.mesh,
    children: n.children || [],
    t: n.translation || [0, 0, 0],
    q: n.rotation || [0, 0, 0, 1],
    s: n.scale || [1, 1, 1],
  }));
  const roots = json.scenes[json.scene || 0].nodes;
  return { nodes, roots, meshes, images, skin };
}

// --- renderer -----------------------------------------------------
// The joint uniform array is sized to the GPU: core bones
// always, finger bones when MAX_VERTEX_UNIFORM_VECTORS
// leaves room (each mat4 costs 4 vec4 uniforms on top of
// the ~12 the rest of the shader uses).
const vertShader = (jointCount) => `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec2 aUv;
attribute vec4 aJoint; attribute vec4 aWeight;
attribute vec3 aBlink; attribute vec3 aMouth; attribute vec3 aSmile;
attribute vec3 aBust; attribute vec3 aExprJoy; attribute vec3 aExprAlert;
attribute vec3 aColor;
uniform mat4 uMvp; uniform mat4 uModel; uniform float uOutline;
uniform mat4 uJoints[${jointCount}]; uniform float uSkin;
uniform float uBlink; uniform float uMouth; uniform float uSmile;
uniform float uBust; uniform float uExprJoy; uniform float uExprAlert;
varying vec3 vNorm; varying vec3 vWorld; varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec3 p = aPos + aBlink * uBlink + aMouth * uMouth
    + aSmile * uSmile + aBust * uBust
    + aExprJoy * uExprJoy + aExprAlert * uExprAlert;
  vec3 n = aNorm;
  if (uSkin > 0.5) {
    mat4 skinMat = aWeight.x * uJoints[int(aJoint.x)]
      + aWeight.y * uJoints[int(aJoint.y)]
      + aWeight.z * uJoints[int(aJoint.z)]
      + aWeight.w * uJoints[int(aJoint.w)];
    p = (skinMat * vec4(p, 1.0)).xyz;
    n = mat3(skinMat[0].xyz, skinMat[1].xyz, skinMat[2].xyz) * n;
  }
  p += normalize(n) * uOutline;
  vec4 w = uModel * vec4(p, 1.0);
  vWorld = w.xyz;
  vNorm = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * n);
  vUv = aUv;
  vColor = aColor;
  gl_Position = uMvp * vec4(p, 1.0);
}`;
const glVec3 = (v) => `vec3(${v.map((n) => n.toFixed(2)).join(', ')})`;
const fragShader = (precision) => `
precision ${precision} float;
uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex;
uniform vec3 uCam; uniform float uOutlinePass; uniform float uAlphaTest;
uniform vec4 uOutlineStyle;
uniform vec4 uGloss; uniform float uHairBand; uniform float uBlush;
uniform float uPinkGloss;
varying vec3 vNorm; varying vec3 vWorld; varying vec2 vUv;
varying vec3 vColor;
void main() {
  if (uOutlinePass > 0.5) {
    vec4 ob = uColor;
    if (uUseTex > 0.5) ob *= texture2D(uTex, vUv);
    else ob.rgb = pow(ob.rgb, vec3(0.4545));
    ob.rgb *= vColor;
    if (uAlphaTest > 0.0 && ob.a < uAlphaTest) discard;
    // MASK cutout: mip averaging with the atlas's unused
    // transparent (black) texels drags sampled alpha below
    // 1 and darkens RGB with it; un-premultiply so the
    // surviving texels keep their authored colour.
    if (uAlphaTest > 0.0) ob.rgb /= max(ob.a, 0.35);
    gl_FragColor = vec4(ob.rgb * uOutlineStyle.rgb,
      uOutlineStyle.a);
    return;
  }
  vec4 base = uColor;
  if (uUseTex > 0.5) base *= texture2D(uTex, vUv);
  else base.rgb = pow(base.rgb, vec3(0.4545));
  base.rgb *= vColor;
  if (uAlphaTest > 0.0 && base.a < uAlphaTest) discard;
  // MASK is cutout only, never translucent: the BOOTH
  // outfit textures are PNG atlases whose unused regions
  // are transparent black, so mip averaging pulled the
  // sampled alpha under 1 across the cloth and the whole
  // outfit blended see-through (2026-12-23; the JPEG-
  // textured witch/winter outfits were unaffected).
  // Force opaque and un-premultiply the mip-darkened RGB.
  // BLEND pieces (glasses lenses) keep their alpha.
  if (uAlphaTest > 0.0) {
    base.rgb /= max(base.a, 0.35);
    base.a = 1.0;
  }
  // Cheek blush blooms with shy/joy/ecstasy (uBlush set
  // only on the face skin primitive; spots are the painted
  // blush UVs of the transplanted Victoria face, measured
  // on the cheek verts).
  if (uBlush > 0.001) {
    float blushD = min(
      length((vUv - vec2(0.335, 0.655)) / vec2(0.05, 0.04)),
      length((vUv - vec2(0.665, 0.655)) / vec2(0.05, 0.04)));
    float blushK = smoothstep(1.0, 0.15, blushD) * uBlush;
    base.rgb = mix(base.rgb, vec3(1.0, 0.52, 0.60), blushK * 0.42);
  }
  // lilToon stand-in under the room's own lighting (see
  // FELIS_LIGHT): half-lambert wrapped light from the two
  // chandeliers above-front left/right, two cel steps
  // blended with a continuous term (steps alone made
  // curved forms -- the bust especially -- read as flat
  // cloth). Lit surfaces lean warm chandelier gold, the
  // shadow side falls to cool moonlit ambient with a
  // pink lean (lilToon skin shadows lean pink; lavender
  // turned her grey), and the moon behind the window
  // upper-right rims her silhouette in pale blue, which
  // is what separates her from the dark lounge now that
  // the outline is only a whisper. The shadow side was
  // weakened 2026-12-22 (real-shadow feel too strong on
  // the panel): steps 0.88/0.74 -> 0.93/0.85, continuous
  // floor 0.68 -> 0.80, tint lifted toward 1.
  vec3 n = normalize(vNorm);
  vec3 keyL = normalize(${glVec3(FELIS_LIGHT.chandelierL)});
  vec3 keyR = normalize(${glVec3(FELIS_LIGHT.chandelierR)});
  vec3 moonDir = normalize(${glVec3(FELIS_LIGHT.moon)});
  float diffL = dot(n, keyL) * 0.5 + 0.5;
  float diffR = dot(n, keyR) * 0.5 + 0.5;
  // Both chandeliers together: top and front brightest,
  // either side still lit by its own lamp, undersides in
  // soft shadow -- the same falloff the background's
  // columns, curtains and floor are painted with.
  float diff = (diffL + diffR) * 0.5;
  float stepShade = diff > 0.68 ? 1.0 : diff > 0.42 ? 0.93 : 0.85;
  float shade = stepShade * 0.45 + (0.80 + 0.22 * diff) * 0.55;
  vec3 shadowTint = mix(vec3(0.96, 0.94, 1.02),
    vec3(1.04, 0.99, 0.92), diff);
  vec3 viewDir = normalize(uCam - vWorld);
  float ndv = max(dot(n, viewDir), 0.0);
  float fres = pow(1.0 - ndv, 3.0);
  // Warm rim where a chandelier grazes her edge, cool
  // moon rim on the back upper-right silhouette.
  float rimWarm = fres * uGloss.z
    * smoothstep(-0.1, 0.9, max(diffL, diffR));
  float rimMoon = pow(1.0 - ndv, 2.5)
    * smoothstep(-0.25, 0.85, dot(n, moonDir))
    * (0.06 + uGloss.z * 0.55);
  float ndh = max(max(dot(n, normalize(keyL + viewDir)),
    dot(n, normalize(keyR + viewDir))), 0.0);
  // Tight lobe for the sparkle plus a broad lobe for the
  // soft sheen skin and hair carry between highlights.
  float spec = pow(ndh, uGloss.y) * uGloss.x
    + pow(ndh, 8.0) * uGloss.w;
  // Angel ring: a soft band where hair normals tilt
  // partway toward the chandeliers, the anime hair shine.
  vec3 keyUp = normalize(keyL + keyR);
  float band = uHairBand
    * smoothstep(0.05, 0.45, n.y) * smoothstep(0.95, 0.55, n.y)
    * pow(ndv, 1.5) * max(dot(n, keyUp), 0.0);
  // Pink gloss (2026-12-23): skin answers the chandeliers
  // with a pink lobe instead of only warm gold -- a tight
  // sparkle, a broad sheen and a fresnel edge, so
  // shoulders, chest, arms and thighs catch pink shine
  // here and there as she moves. uPinkGloss is 0 for
  // hair/cloth/outfits, so only skin glows pink.
  float pinkGloss = uPinkGloss
    * (pow(ndh, 30.0) * 0.11 + pow(ndh, 6.0) * 0.045
      + fres * 0.055 * smoothstep(-0.1, 0.9, diff));
  vec3 col = base.rgb * shade * shadowTint
    + (rimWarm + spec) * ${glVec3(FELIS_LIGHT.warm)}
    + pinkGloss * vec3(1.0, 0.52, 0.62)
    + rimMoon * ${glVec3(FELIS_LIGHT.moonColor)}
    + band * vec3(1.0, 0.94, 0.78);
  gl_FragColor = vec4(col, base.a);
}`;

const NO_OUTLINE = /^(faceShell|lid|mouth|headBase)/;

export async function createFelis3D(canvas, kind = 'illustration') {
  const imported = true; // BOOTH Felis is the only figure
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true })
    || canvas.getContext('experimental-webgl');
  if (!gl) return null;
  // Finger and hair bones need uniform room (4 vec4 per
  // joint plus ~12 of camera/misc): core+hair+fingers (82)
  // at 352+, core+hair+proximal/intermediate fingers (72)
  // at 304+, core+hair (52) at 224+, core+small hair (46)
  // at 200+, core-only 26 below that -- the WebGL1 minimum
  // is 128, and the core set fits it. Hair outranks distal
  // fingers: strand sway reads at panel size, fingertip
  // curl mostly does not.
  const uniformVecs = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) || 128;
  const hairJoints = uniformVecs >= 224 ? FELIS_HAIR_JOINTS
    : uniformVecs >= 200 ? FELIS_HAIR_JOINTS_SMALL : [];
  const fingerJoints = uniformVecs >= 352 ? FELIS_FINGER_JOINTS
    : uniformVecs >= 304
      ? FELIS_FINGER_JOINTS.filter((name) => !name.includes('Distal'))
      : [];
  const jointNames = [
    ...FELIS_CORE_JOINTS, ...hairJoints, ...fingerJoints,
  ];
  let model;
  try {
    const res = await fetch(FELIS_BASE_MODEL);
    if (!res.ok) return null;
    model = parseGlb(await res.arrayBuffer(), jointNames);
  } catch {
    return null;
  }
  const bitmaps = await Promise.all(model.images.map((p) => p.catch(() => null)));

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog,
    compile(gl.VERTEX_SHADER, vertShader(jointNames.length)));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragShader(
      gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,
        gl.HIGH_FLOAT)?.precision > 0 ? 'highp' : 'mediump')));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const loc = {};
  for (const name of ['aPos', 'aNorm', 'aUv', 'aJoint', 'aWeight',
    'aBlink', 'aMouth', 'aSmile', 'aBust', 'aExprJoy',
    'aExprAlert', 'aColor']) {
    loc[name] = gl.getAttribLocation(prog, name);
  }
  for (const name of ['uMvp', 'uModel', 'uOutline', 'uTex', 'uColor',
    'uUseTex', 'uCam', 'uOutlinePass', 'uAlphaTest', 'uSkin',
    'uGloss', 'uHairBand', 'uOutlineStyle', 'uPinkGloss',
    'uBlink', 'uMouth', 'uSmile', 'uBust', 'uExprJoy',
    'uExprAlert', 'uBlush']) {
    loc[name] = gl.getUniformLocation(prog, name);
  }
  loc.uJoints = gl.getUniformLocation(prog, 'uJoints[0]');
  gl.uniform4f(loc.uOutlineStyle, ...FELIS_OUTLINE.darken,
    FELIS_OUTLINE.alpha);

  const makeTextures = (bitmaps) => bitmaps.map((bmp) => {
    if (!bmp) return null;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // WebGL1 mipmaps need power-of-two textures; imported
    // avatar textures are often NPOT, so fall back gracefully.
    const pot = (v) => (v & (v - 1)) === 0;
    const mip = pot(bmp.width) && pot(bmp.height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S,
      mip ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T,
      mip ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
      mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      gl.texParameterf(gl.TEXTURE_2D,
        aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(FELIS_RENDER.anisotropy,
          gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  });
  const textures = makeTextures(bitmaps);

  // Upload every primitive once; draw list is flat with node refs.
  const drawItems = [];
  const byName = new Map();
  const addItems = (source, sourceTextures, target, registerNames) => {
    const seenOutfitMeshes = new Set();
    const walk = (nodeIndex, parent) => {
      const node = source.nodes[nodeIndex];
      node.parent = parent;
      node.animT = [0, 0, 0];
      node.animQ = [0, 0, 0, 1];
      node.animS = [1, 1, 1];
      if (registerNames && node.name) byName.set(node.name, node);
      // Later BOOTH outfit GLBs keep the base body's part
      // nodes (Body/Ear/Hair/...) pointing at mesh indices
      // that no longer exist -- only the outfit mesh is in
      // the file -- and Body even aliases the outfit mesh.
      // Iterating an undefined mesh threw, the load was
      // swallowed, and every outfit from wafuku on looked
      // unresponsive (2026-12-23). Skip dangling refs and
      // draw each outfit mesh once.
      if (node.mesh !== undefined && source.meshes[node.mesh]
          && (registerNames || !seenOutfitMeshes.has(node.mesh))) {
        seenOutfitMeshes.add(node.mesh);
        for (const prim of source.meshes[node.mesh]) {
          // Outfit layers only (registerNames=false):
          // opaque-factor BLEND cloth becomes cutout so
          // it writes depth and cannot look see-through.
          const material = registerNames
            ? prim.material : opaqueOutfitMaterial(prim.material);
          const mk = (data, itemSize) => {
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            return { buf, itemSize };
          };
          const idx = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, prim.index, gl.STATIC_DRAW);
          const verts = prim.position.length / 3;
          target.push({
            node,
            posData: prim.position,
            pos: mk(prim.position, 3),
            norm: mk(prim.normal, 3),
            uv: mk(prim.uv || new Float32Array(verts * 2), 2),
            color: mk(prim.color
              ? Float32Array.from({ length: verts * 3 }, (_, i) =>
                  prim.color[Math.floor(i / 3)
                    * (prim.color.length / verts) + i % 3])
              : new Float32Array(verts * 3).fill(1), 3),
            joint: mk(prim.joint || new Float32Array(verts * 4), 4),
            weight: mk(prim.weight || new Float32Array(verts * 4), 4),
            blink: mk(prim.blink || new Float32Array(verts * 3), 3),
            mouth: mk(prim.mouth || new Float32Array(verts * 3), 3),
            smile: mk(prim.smile || new Float32Array(verts * 3), 3),
            bust: mk(prim.bust || new Float32Array(verts * 3), 3),
            exprJoy: mk(prim.exprJoy || new Float32Array(verts * 3), 3),
            exprAlert: mk(prim.exprAlert
              || new Float32Array(verts * 3), 3),
            // Blush rides only the face skin primitive
            // (material 'Body'); the transplanted face's
            // eye/mouth layers share the morphs but their
            // UVs would put blush on the iris.
            face: material.name === 'Body'
              && Boolean(prim.exprJoy),
            skinned: Boolean(prim.joint && prim.weight),
            // Which model's skin (inverse-bind matrices)
            // this item skins with: the base body's, or an
            // outfit layer's own. Joint world transforms
            // always come from the animated base skeleton.
            skin: prim.joint && prim.weight ? source.skin : null,
            idx,
            count: prim.index.length,
            indexType: prim.index instanceof Uint32Array
              ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
            material,
            tex: material.texture >= 0
              ? sourceTextures[material.texture] : null,
            // Outline on both figures now (lilToon stand-in);
            // the illustration keeps its face-shell exceptions.
            // Translucent cloth gets no outline shell: the
            // inverted hull would read as a solid rim around
            // lace/veil alpha. Face feature decals (eyes,
            // brows, lashes) likewise: their mostly-
            // transparent textures turned the hull into black
            // rectangles over the eyes and brows (2026-12-23).
            outline: (imported || !NO_OUTLINE.test(node.name))
              && !material.alphaBlend
              && !isFaceDecalMaterial(material.name),
          });
        }
      }
      for (const child of node.children) walk(child, node);
    };
    for (const rootIndex of source.roots) walk(rootIndex, null);
  };
  addItems(model, textures, drawItems, true);
  if (gl.getExtension('OES_element_index_uint') === null
      && drawItems.some((d) => d.indexType === gl.UNSIGNED_INT)) return null;

  // Outfit layer (2026-12-22): one extra skinned model
  // drawn over the base body, lazy-loaded on first pick
  // and cached (GPU buffers + textures) for the session,
  // so switching back and forth never refetches. The
  // outfit shares the base skeleton and bind space, so it
  // reuses normalizeMat and the animated joint worlds;
  // only its own inverse-bind matrices differ (item.skin).
  // A failed load is evicted from the cache so a later
  // pick retries (e.g. the GLB lands after a deploy).
  let outfitId = null;
  let outfitItems = [];
  let visibleItems = drawItems;
  let outfitSeq = 0;
  const outfitCache = new Map();
  const loadOutfit = (id) => {
    if (outfitCache.has(id)) return outfitCache.get(id);
    const pending = (async () => {
      try {
        const token = localStorage.getItem('hp-panel-token') ?? '';
        const res = await fetch(felisOutfitUrl(id), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          console.warn('outfit load failed', id, res.status);
          return null;
        }
        const outfitModel = parseGlb(
          await res.arrayBuffer(), jointNames);
        const outfitBitmaps = await Promise.all(
          outfitModel.images.map((p) => p.catch(() => null)));
        const items = [];
        addItems(outfitModel, makeTextures(outfitBitmaps),
          items, false);
        // An outfit with no skinned primitive is a wrong
        // export (it would hang in bind pose while she
        // moves); refuse it and keep the current figure.
        if (!items.some((item) => item.skinned)) return null;
        if (gl.getExtension('OES_element_index_uint') === null
            && items.some(
              (d) => d.indexType === gl.UNSIGNED_INT)) return null;
        // Opaque cloth first, translucent pieces last.
        items.sort((a, b) => Number(a.material.alphaBlend)
          - Number(b.material.alphaBlend));
        for (const item of items) delete item.posData;
        return items;
      } catch (error) {
        console.warn('outfit load failed', id, error);
        return null;
      }
    })();
    outfitCache.set(id, pending);
    pending.then((items) => {
      if (!items && outfitCache.get(id) === pending) {
        outfitCache.delete(id);
      }
    });
    return pending;
  };

  // The avatar arrives at its own scale/origin, skinned in
  // bind space (skinning turns her to face the camera).
  // Normalise bind-pose bounds to the panel figure:
  // feet at y=0, height ~1.64, centred on x/z.
  let normalizeMat = identity();
  if (imported) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const item of drawItems) {
      const pos = item.posData;
      for (let i = 0; i < pos.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (pos[i + k] < min[k]) min[k] = pos[i + k];
          if (pos[i + k] > max[k]) max[k] = pos[i + k];
        }
      }
    }
    const height = Math.max(0.001, max[1] - min[1]);
    const sc = 1.64 / height;
    // Skinned bind space is x/z-mirrored against the scene.
    const flip = model.skin ? -1 : 1;
    normalizeMat = compose(
      [flip * -(min[0] + max[0]) / 2 * sc, -min[1] * sc,
        flip * -(min[2] + max[2]) / 2 * sc],
      [0, 0, 0, 1], [sc, sc, sc]);
    for (const item of drawItems) delete item.posData;
  }

  const nodeWorld = (node) => {
    const local = compose(
      [node.t[0] + node.animT[0], node.t[1] + node.animT[1],
        node.t[2] + node.animT[2]],
      quatMul(node.q, node.animQ),
      [node.s[0] * node.animS[0], node.s[1] * node.animS[1],
        node.s[2] * node.animS[2]]);
    return node.parent ? multiply(nodeWorld(node.parent), local) : local;
  };
  const setAnim = (name, t, e, s) => {
    const node = byName.get(name);
    if (!node) return;
    if (t) node.animT = t;
    if (e) node.animQ = quatEuler(e[0], e[1], e[2]);
    if (s) node.animS = s;
  };

  const s = {
    enabled: false, reduced: false, t: 0, last: 0, raf: 0,
    pose: 'stand', sit: 0, lie: 0, sleepy: 0,
    sitT: 0, lieT: 0, sleepyT: 0,
    mouth: FELIS_MOUTH_BASE, mouthTarget: 0, talking: false, listening: false,
    smile: FELIS_SMILE_BASE, smileOverride: null,
    exprJoy: 0.3, exprAlert: 0, blush: 0.35, exprOverride: null,
    idleExpr: null, idleExprUntil: 0, nextIdleExprAt: 9,
    blinkPhase: 9, gazeX: 0, gazeY: 0, gazeTX: 0, gazeTY: 0, tilt: 0, tiltT: 0,
    moving: 0, moveDir: 1, moveSpeed: 1,
    walkPhase: 0, moveBlend: 0,
    tickleT: 9, tickleZone: null, tickleSide: 1,
    hairX: 0, hairXV: 0, hairZ: 0, hairZV: 0,
    prevHeadX: 0, prevHeadY: 0, prevYaw: 0, prevRootY: 0,
    prevHeadVelX: 0, prevRootVelX: 0, prevRootX: 0,
    prevArmLX: 0, prevArmRX: 0, chestLag: 0, chestLagV: 0,
    tailAccel: 0, tailAccelV: 0,
    breathPhase: 0, rootX: 0, rootY: 0, headLagX: 0, headLagY: 0,
    headLagVX: 0, headLagVY: 0, sitVel: 0, lieVel: 0,
    talkEnergy: 0, doubleBlink: false, listenK: 0,
    foreLagL: -0.3, foreLagLV: 0, foreLagR: -0.3, foreLagRV: 0,
    foreLagZL: 0, foreLagZLV: 0, foreLagZR: 0, foreLagZRV: 0,
    handLagL: 0, handLagLV: 0, handLagR: 0, handLagRV: 0,
    idleAct: null, idleActT: 9, idleActDir: 1, nextIdleActAt: 7,
    gesture: null, gestureT: 9, gestureSide: 1,
    scene: null, sceneIndex: -1, sceneK: 0, sceneUntil: 0,
    sceneLast: {},
    standStyle: 0, standWeights: null, standWeightTargets: null,
    nextStandShiftAt: 20,
    sitStyle: 0, sitWeights: null, sitWeightTargets: null,
    nextSitShiftAt: 0,
    lieStyle: 0, lieWeights: null, lieWeightTargets: null,
    nextLieShiftAt: 0,
    sleepStyle: 0, sleepWeights: null, sleepWeightTargets: null,
    nextSleepShiftAt: 0,
    tailStyle: 0, tailWeights: null, tailWeightTargets: null,
    nextTailShiftAt: 14,
    palmLStyle: 0, palmLWeights: null, palmLWeightTargets: null,
    nextPalmLShiftAt: 6,
    palmRStyle: 0, palmRWeights: null, palmRWeightTargets: null,
    nextPalmRShiftAt: 11,
    sleepStirT: 9, sleepRootX: 0.42, sleepRootY: 0.38,
    sleepScale: 0.66, lieTurn: 0, lieRoll: 1.18, liePitch: 0, moveVel: 0, prevMoveBlend: 0,
    yaw: 0, yawTarget: 0, pitch: 0, pitchTarget: 0,
    orbitYaw: null, orbitPitch: null,
    orbitYawTarget: null, orbitPitchTarget: null,
    dragMoved: false,
    renderQuality: 1, slowFrames: 0,
  };

  // Pose-style state per category: current index, crossfade
  // weights and the next slow reposition time. Entering a
  // pose picks a fresh style; staying in it drifts to
  // another every so often, so she never holds one stance
  // for long. Reduced motion pins style 0.
  const STYLE_TABLES = {
    stand: STAND_STYLE_POSES, sit: SIT_STYLE_POSES,
    lie: LIE_STYLE_POSES, sleep: SLEEP_STYLE_POSES,
    tail: TAIL_STYLE_POSES,
    palmL: PALM_STYLE_POSES, palmR: PALM_STYLE_POSES,
  };
  for (const name of Object.keys(STYLE_TABLES)) {
    const weights = STYLE_TABLES[name].map((_, i) => (i === 0 ? 1 : 0));
    s[`${name}Weights`] = weights;
    s[`${name}WeightTargets`] = [...weights];
  }
  const pickStyle = (name, snap) => {
    const table = STYLE_TABLES[name];
    let next = s.reduced ? 0
      : Math.floor(Math.random() * table.length);
    if (!s.reduced && next === s[`${name}Style`]) {
      next = (next + 1) % table.length;
    }
    s[`${name}Style`] = next;
    s[`${name}WeightTargets`] = table.map(
      (_, i) => (i === next ? 1 : 0));
    if (snap) s[`${name}Weights`] = [...s[`${name}WeightTargets`]];
    return next;
  };
  // Weighted blend of a style table; missing offset keys
  // count as 0, array values blend per element.
  const blendStyles = (table, weights) => {
    const out = {};
    table.forEach((style, i) => {
      if (!weights[i]) return;
      for (const [key, value] of Object.entries(style)) {
        if (Array.isArray(value)) {
          out[key] = out[key] || [0, 0];
          out[key][0] += value[0] * weights[i];
          out[key][1] += value[1] * weights[i];
        } else {
          out[key] = (out[key] || 0) + value * weights[i];
        }
      }
    });
    return out;
  };

  // Touch: stroking her pets her (tickle wriggle along
  // the stroke); touching never rotates her. A plain
  // tap still talks; felis.js asks consumeDrag() before
  // treating a click as a tap, and a petting swipe
  // suppresses that click.
  let drag = null;
  // The canvas is wider than the stage and pointer-events
  // none (panel.css), so strokes land on the stage-sized
  // button and coordinates are measured against the stage
  // box -- the same space felisBodyHit/felisTickleZone
  // were authored in.
  const dragSurface = canvas.parentElement || canvas;
  dragSurface.addEventListener('pointerdown', (event) => {
    const rect = dragSurface.getBoundingClientRect();
    const hit = rect.width && rect.height && felisBodyHit(
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height);
    drag = hit ? {
      x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY,
      travel: 0, lastPetTravel: -FELIS_DRAG.petTravelPx,
      petted: false,
    } : null;
  });
  dragSurface.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.travel += Math.hypot(dx, dy);
    const rect = dragSurface.getBoundingClientRect();
    if (drag.travel - drag.lastPetTravel
        >= FELIS_DRAG.petTravelPx && rect.width && rect.height) {
      // Petting stroke: tickle wherever the finger is,
      // re-triggered as the stroke travels.
      drag.lastPetTravel = drag.travel;
      drag.petted = true;
      const { zone, side } = felisTickleZone(
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height);
      if (!s.reduced) {
        s.tickleZone = zone;
        s.tickleSide = side;
        s.tickleT = 0;
      }
    }
  });
  const endDrag = () => {
    if (drag?.petted) {
      // The stroke already tickled her; do not let the
      // trailing click also start a talk/listen cycle.
      s.dragMoved = true;
    }
    drag = null;
  };
  dragSurface.addEventListener('pointerup', endDrag);
  dragSurface.addEventListener('pointercancel', endDrag);

  function pose(dt) {
    const ease = (cur, target, rate) => lerp(cur, target, 1 - Math.exp(-rate * dt));
    // Scene pose envelope: crossfade in, hold, melt away.
    const sceneActive = s.scene && s.t < s.sceneUntil;
    s.sceneK = ease(s.sceneK, sceneActive ? 1 : 0,
      sceneActive ? 3.4 : 2.4);
    if (!sceneActive && s.sceneK < 0.01) s.scene = null;
    const sceneTable = s.scene ? SCENE_POSE_TABLES[s.scene] : null;
    const scenePose = sceneTable
      ? { ...sceneTable.poses[s.sceneIndex] } : null;
    if (scenePose) {
      // Scene-wide defaults (ear/tail/bounce/lid) apply
      // unless the saved pose sets its own value.
      for (const key of ['ear', 'tailLift', 'tailCurl',
        'bounce', 'sway', 'lid']) {
        scenePose[key] = scenePose[key] || sceneTable.base[key] || 0;
      }
    }
    const prevSit = s.sit;
    const prevLie = s.lie;
    s.sit = ease(s.sit, s.sitT, 2.3);
    s.lie = ease(s.lie, s.lieT, 1.9);
    // Transition velocity drives anticipation / follow-through:
    // leaning into a sit, bracing while lying down, pushing
    // up with the arms when standing back up.
    const vel = (cur, prev) => dt > 0
      ? clamp((cur - prev) / dt, -1.6, 1.6) : 0;
    s.sitVel = ease(s.sitVel, vel(s.sit, prevSit), 7);
    s.lieVel = ease(s.lieVel, vel(s.lie, prevLie), 7);
    // Speech-energy envelope: gestures and head nods ride the
    // voice level instead of running at a constant amplitude
    // through pauses.
    s.talkEnergy = ease(s.talkEnergy,
      s.talking ? clamp(0.35 + s.mouthTarget * 0.85, 0, 1) : 0,
      s.talking ? 9 : 3.5);
    s.sleepy = ease(s.sleepy, s.sleepyT, 2.6);
    // Smile morph: resting FELIS_SMILE_BASE (0.5), pulled
    // toward the scene value by the scene envelope, melted
    // toward a sleepy 0.25, and brightened a touch by
    // speech energy (cap 0.85, so even joy stays natural).
    // setSmile() pins it.
    if (s.smileOverride !== null) {
      s.smile = s.smileOverride;
    } else {
      const sceneSmile = sceneTable?.base.smile ?? FELIS_SMILE_BASE;
      let smileTarget = FELIS_SMILE_BASE
        + (sceneSmile - FELIS_SMILE_BASE) * s.sceneK;
      smileTarget = lerp(smileTarget, 0.25, s.sleepy);
      // A tickle makes her grin: the smile blooms with
      // the wriggle envelope and settles back after.
      const tickleSmile = s.reduced ? 0
        : Math.sin(clamp(s.tickleT / 1.1, 0, 1) * Math.PI) ** 2;
      const panelSmile = s.gesture === 'panel'
        ? felisPanelPlay(s.gestureT).reach : 0;
      smileTarget = Math.min(0.85,
        smileTarget + 0.08 * s.talkEnergy
        + 0.04 * tickleSmile + 0.10 * panelSmile);
      s.smile = ease(s.smile, smileTarget, 3.2);
    }
    // Expression morphs + blush: scene values ride the
    // scene envelope, idle moments drift through gentle
    // presets, petting blooms joy/blush, talking and
    // listening add a live edge, sleepiness droops her.
    // setExpression() pins a preset (verification).
    {
      const tickleK = s.reduced ? 0
        : Math.sin(clamp(s.tickleT / 1.1, 0, 1) * Math.PI) ** 2;
      let joyT = 0.3 + 0.12 * s.talkEnergy + 0.85 * tickleK;
      let alertT = (s.listening ? 0.3 : 0)
        + 0.1 * s.talkEnergy;
      let blushT = 0.35 + 0.55 * tickleK
        + 0.1 * s.talkEnergy;
      if (sceneTable) {
        const b = sceneTable.base;
        joyT = lerp(joyT, b.joy ?? 0, s.sceneK);
        alertT = lerp(alertT, b.alert ?? 0, s.sceneK);
        blushT = lerp(blushT, b.blush ?? 0.15, s.sceneK);
      } else if (!s.reduced && !s.talking && !s.listening
          && s.sleepy < 0.5) {
        // Idle micro-expressions: a feeling crosses her
        // face every so often and melts away on its own.
        if (s.t > s.nextIdleExprAt) {
          s.idleExpr = FELIS_IDLE_EXPRESSIONS[Math.floor(
            Math.random() * FELIS_IDLE_EXPRESSIONS.length)];
          s.idleExprUntil = s.t + 3.5 + Math.random() * 3;
          s.nextIdleExprAt = s.idleExprUntil
            + 12 + Math.random() * 18;
        }
        if (s.idleExpr && s.t < s.idleExprUntil) {
          const preset = FELIS_EXPRESSIONS[s.idleExpr];
          const fade = Math.min(1,
            (s.idleExprUntil - s.t) / 1.2);
          joyT = lerp(joyT, preset.joy, fade);
          alertT = lerp(alertT, preset.alert, fade);
          blushT = lerp(blushT, preset.blush, fade);
        }
      }
      joyT = lerp(joyT, -0.8, s.sleepy);
      alertT = lerp(alertT, -0.25, s.sleepy);
      blushT = lerp(blushT, 0.08, s.sleepy);
      if (s.exprOverride) {
        joyT = s.exprOverride.joy;
        alertT = s.exprOverride.alert;
        blushT = s.exprOverride.blush;
      }
      const rate = s.exprOverride ? 8 : 2.6;
      s.exprJoy = ease(s.exprJoy, joyT, rate);
      s.exprAlert = ease(s.exprAlert, alertT, rate);
      s.blush = ease(s.blush, blushT, rate);
    }
    // Pose styles crossfade slowly; while she stays in a
    // pose she drifts to another variation every so often
    // instead of holding one stance -- standing/sitting
    // shifts are quicker and only while free, sleep
    // repositions come with a small stir.
    s.sleepStirT += dt;
    for (const name of Object.keys(STYLE_TABLES)) {
      const weights = s[`${name}Weights`];
      const targets = s[`${name}WeightTargets`];
      // Tail and palms drift between patterns a little
      // faster than whole-body repositioning, still never
      // a snap.
      const rate = name === 'sleep' || name === 'lie' ? 0.45
        : name === 'tail' ? 0.55
        : name.startsWith('palm') ? 1.1 : 0.8;
      for (let i = 0; i < weights.length; i++) {
        weights[i] = ease(weights[i], targets[i], rate);
      }
    }
    // Tail and palm patterns re-roll on their own clocks,
    // independent of pose: the tail every quarter minute or
    // so, each hand more often and out of step, everything
    // much slower asleep.
    if (!s.reduced && s.t > s.nextTailShiftAt) {
      pickStyle('tail', false);
      s.nextTailShiftAt = s.t + (s.sleepy > 0.5
        ? 50 + Math.random() * 40 : 16 + Math.random() * 18);
    }
    for (const side of ['L', 'R']) {
      const key = `nextPalm${side}ShiftAt`;
      if (!s.reduced && s.t > s[key]) {
        pickStyle(`palm${side}`, false);
        s[key] = s.t + (s.sleepy > 0.5
          ? 40 + Math.random() * 35 : 9 + Math.random() * 12);
      }
    }
    if (!s.reduced && s.pose === 'sleep' && s.lie > 0.95
        && s.t > s.nextSleepShiftAt) {
      pickStyle('sleep', false);
      s.sleepStirT = 0;
      s.nextSleepShiftAt = s.t + 55 + Math.random() * 30;
    }
    if (!s.reduced && s.pose === 'lie' && s.lie > 0.95
        && !s.talking && s.t > s.nextLieShiftAt) {
      pickStyle('lie', false);
      s.sleepStirT = 0;
      s.nextLieShiftAt = s.t + 40 + Math.random() * 30;
    }
    const styleFree = !s.moving && !s.talking && !s.listening
      && !s.gesture;
    if (!s.reduced && styleFree && s.pose === 'stand'
        && s.sit < 0.05 && s.lie < 0.05
        && s.t > s.nextStandShiftAt) {
      pickStyle('stand', false);
      s.nextStandShiftAt = s.t + 24 + Math.random() * 22;
    }
    if (!s.reduced && styleFree && s.pose === 'sit'
        && s.sit > 0.95 && s.t > s.nextSitShiftAt) {
      pickStyle('sit', false);
      s.nextSitShiftAt = s.t + 34 + Math.random() * 26;
    }
    // Mouth follows playback frames (40ms): open fast,
    // close faster so it settles promptly when audio ends
    // -- back to the closed resting base.
    const mouthBase = FELIS_MOUTH_BASE;
    const mouthGoal = mouthBase
      + s.mouthTarget * (1 - mouthBase);
    s.mouth = ease(s.mouth, mouthGoal,
      mouthGoal < s.mouth ? 34 : 26);
    s.gazeX = ease(s.gazeX, s.gazeTX, 6);
    s.gazeY = ease(s.gazeY, s.gazeTY, 6);
    s.tilt = ease(s.tilt, s.tiltT, 6);
    if (s.moving) s.walkPhase += dt * 7.5 * s.moveSpeed;
    s.tickleT += dt;
    s.gestureT += dt;
    s.blinkPhase += dt * 4;

    // She never turns her back to the panel (2026-12-22):
    // no idle back-turn, no touch rotation. Walking to /
    // from the TV box (2026-12-23) turns her three-quarter
    // toward her travel direction; otherwise yaw eases
    // back to front (setView is a photography hook).
    if (s.orbitYawTarget === null) {
      s.yawTarget = s.moving ? s.moveDir * 1.12 : 0;
      s.pitchTarget = 0;
      s.yaw = ease(s.yaw, s.yawTarget, 3.2);
      s.pitch = ease(s.pitch, 0, 1.6);
    } else {
      s.yaw = s.orbitYaw;
      s.pitch = s.orbitPitch;
    }

    // Occasional double blink, like a real lid.
    if (s.blinkPhase >= 1 && s.doubleBlink) {
      s.blinkPhase = 0;
      s.doubleBlink = false;
    }
    // Blink closes faster than it opens, like a real lid.
    const blink = s.sleepy > 0.5 ? 1
      : s.blinkPhase < 0.35
        ? Math.sin(s.blinkPhase / 0.35 * Math.PI / 2)
        : s.blinkPhase < 1
          ? Math.cos((s.blinkPhase - 0.35) / 0.65 * Math.PI / 2)
          : 0;
    // Petting her head/cheek/ear narrows her eyes in
    // pleasure; other zones keep the normal blink.
    const petLid = s.reduced ? 0
      : Math.sin(clamp(s.tickleT / 1.1, 0, 1) * Math.PI) ** 2
        * (s.tickleZone === 'head' ? 0.225
          : s.tickleZone === 'cheek' ? 0.275
            : s.tickleZone === 'ear' ? 0.15 : 0);
    s.blinkVal = Math.max(blink, petLid, scenePose
      ? (scenePose.lid || 0) * s.sceneK : 0,
      // Joy/shy/ecstasy narrow the eyes from below; the
      // override preset carries its own lid value.
      s.exprOverride ? s.exprOverride.lid
        : clamp(s.exprJoy, 0, 1.3) * 0.28);
    if (imported) {
      // Felis/RINNE rig: drive the real bones. Axes measured by
      // rendering single-joint poses: arms lower with
      // UpperArm z (+L/-R), overhead at z ~-/+1.45 (further
      // wraps behind her back), swing forward with x-,
      // elbows bend x-; thigh forward is z+ on the left and
      // z- on the right (mirrored bones), knee flexion z-
      // left / z+ right, foot plantarflexion likewise
      // mirrored; head looks down x+ and turns y+ toward a
      // viewer-right gaze (gazeX/gazeY + = right/down, same
      // convention as felis2d.js; signs measured on the
      // tablet 2026-12-22, tap-look photos). Centre of
      // mass rides in
      // s.rootX/rootY: weight shifts over the stance leg,
      // bobbing twice per stride, lowest at double support.
      const bump = (t, a, b) => {
        const u = clamp((t - a) / (b - a), 0, 1);
        return Math.sin(u * Math.PI) ** 2;
      };
      const smooth = (t) => {
        const u = clamp(t, 0, 1);
        return u * u * (3 - 2 * u);
      };
      s.moveBlend = ease(s.moveBlend, s.moving ? 1 : 0, 4.5);
      s.moveVel = ease(s.moveVel,
        dt > 0 ? clamp((s.moveBlend - s.prevMoveBlend) / dt, -2, 2) : 0,
        6);
      s.prevMoveBlend = s.moveBlend;
      if (s.moveBlend > 0.01 && !s.moving)
        s.walkPhase += dt * 7.5 * s.moveSpeed;
      const mb = s.moveBlend * (1 - s.sit) * (1 - s.lie);
      // Blended lying/sleeping style targets: lying awake
      // uses the open lie styles, sleep the deeper sleep
      // styles, and falling asleep crossfades between the
      // two tables. Lying awake also curls a little less
      // deeply than sleep.
      const lieK = smooth(s.lie) * (0.82 + 0.18 * s.sleepy);
      const liePose = blendStyles(LIE_STYLE_POSES, s.lieWeights);
      const deepPose = blendStyles(SLEEP_STYLE_POSES, s.sleepWeights);
      const sleepPose = {};
      for (const key of Object.keys(deepPose)) {
        sleepPose[key] = Array.isArray(deepPose[key])
          ? deepPose[key].map((v, j) => lerp(
              liePose[key][j], v, s.sleepy))
          : lerp(liePose[key], deepPose[key], s.sleepy);
      }
      // Standing/sitting style offsets, faded by how much
      // of each pose she is in (and out entirely while
      // walking, so the gait stays clean).
      const standStyle = blendStyles(STAND_STYLE_POSES, s.standWeights);
      const sitStyle = blendStyles(SIT_STYLE_POSES, s.sitWeights);
      const standStyleK = (1 - s.sit) * (1 - s.lie) * (1 - s.moveBlend);
      const sitStyleK = s.sit * (1 - s.lie);
      const styleOff = (key) => (standStyle[key] || 0) * standStyleK
        + (sitStyle[key] || 0) * sitStyleK;
      // Scene offsets ride over the stance styles; lying,
      // sleeping and walking fade them out so the saved
      // scene poses never fight the sleep curl or the gait.
      const sceneK = scenePose
        ? s.sceneK * (1 - s.lie) * (1 - s.moveBlend) : 0;
      const sceneOff = (key) => (scenePose?.[key] || 0) * sceneK;
      const sceneArmK = sceneK * (s.gesture ? 0.30 : 1);
      const sceneArmOff = (key) => (scenePose?.[key] || 0) * sceneArmK;
      // Scene poses are authored as complete arm shapes, so
      // the stance style underneath must fade out while a
      // scene plays; adding both read as a waiter/shrug
      // pose in every sorrow scene (2026-12-22 audit).
      const armStyleOff = (key) => styleOff(key)
        * (1 - 0.85 * sceneK);
      const stir = bump(s.sleepStirT, 0, 3.4) * s.lie;
      s.sleepRootX = sleepPose.rootX;
      s.sleepRootY = sleepPose.rootY;
      s.sleepScale = sleepPose.scale;
      s.lieTurn = sleepPose.turn * smooth(s.lie);
      s.lieRoll = sleepPose.roll;
      // Supine styles pitch back around x before the
      // sideways roll, so she lies on her back (face and
      // belly up, knees rising toward the room) instead
      // of every lying pose reading as side-lying. The
      // +0.075 x offset centres the measured body bounds
      // (head was clipping the stage edge).
      s.liePitch = (sleepPose.pitch || 0) * smooth(s.lie);
      s.sleepRootX = sleepPose.rootX + 0.075;
      const p = s.walkPhase;
      const swing = Math.sin(p) * mb;
      s.breathPhase += dt * (s.sleepy > 0.5 ? 0.72
        : s.talking ? 1.45 : 1.12);
      const breath = Math.sin(s.breathPhase);
      const breathAmp = s.sleepy > 0.5 ? 1.7 : 1; // sigh added below
      // Slow idle weight shift, countered up the spine so
      // her head stays near still while her hips wander.
      const shift = (Math.sin(s.t * 0.42) * 0.6
        + Math.sin(s.t * 0.17 + 1.3) * 0.4)
        * (1 - mb) * (1 - 0.45 * s.sit) * (1 - s.lie);
      // Head follows the gaze on a spring, so a look change
      // overshoots a touch and settles instead of gliding
      // linearly (saccade + stabilisation).
      const spring = (cur, velocity, target) => {
        let x = cur;
        let v = velocity;
        const steps = Math.max(1, Math.ceil(dt / 0.033));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          v += ((target - x) * 58 - v * 11) * h;
          x += v * h;
        }
        return [x, v];
      };
      [s.headLagX, s.headLagVX] = spring(s.headLagX, s.headLagVX, s.gazeX);
      [s.headLagY, s.headLagVY] = spring(s.headLagY, s.headLagVY, s.gazeY);
      // Tickle (2026-12-22, replaces the tap hop): a tap
      // lands on a body zone and she wriggles a little --
      // small, brief, smiling, never bouncing up/down.
      // tickleK is the 1.1s envelope, tickleWig the little
      // shiver inside it; zone flags pick the body part.
      // Petting reaction at half strength (2026-12-22):
      // the whole envelope scales, so every zone, the
      // shiver and the hair feed halve together.
      const tickleK = s.reduced ? 0
        : bump(s.tickleT, 0, 1.1) * 0.5;
      // Local reactions only (2026-12-22): touching one
      // part must not shake her whole body, so the shiver
      // is small and only feeds the touched zone below.
      const tickleWig = tickleK
        * Math.sin(s.tickleT * 21) * 0.18;
      const tz = (zone) => (s.tickleZone === zone ? tickleK : 0);
      const tzHead = tz('head');
      const tzEar = tz('ear');
      const tzCheek = tz('cheek');
      const tzNeck = tz('neck');
      const tzArmpit = tz('armpit');
      const tzBelly = tz('belly');
      const tzSide = tz('side');
      const tzTail = tz('tail');
      const tzHand = tz('hand');
      const tickleSide = s.tickleSide;
      // Hair spring: strands lag behind head turns/tilts,
      // body sway and yaw, overshooting a touch and
      // settling -- driven by head angular velocity so a
      // still head means still hair (plus a breath of idle
      // drift). hairX sways sideways, hairZ front/back.
      const headVelX = dt > 0
        ? clamp((s.headLagX - s.prevHeadX) / dt, -3, 3) : 0;
      const headVelY = dt > 0
        ? clamp((s.headLagY - s.prevHeadY) / dt, -3, 3) : 0;
      const yawVel = dt > 0
        ? clamp((s.yaw - s.prevYaw) / dt, -3, 3) : 0;
      const rootVelY = dt > 0
        ? clamp((s.rootY - s.prevRootY) / dt, -2, 2) : 0;
      // Soft tissue (hair, tail, chest) is driven by the
      // acceleration of its base, not its position: a
      // damped oscillator fed by base acceleration lags,
      // overshoots and settles on its own.
      const rootVelX = dt > 0
        ? clamp((s.rootX - s.prevRootX) / dt, -2, 2) : 0;
      const headAccelX = dt > 0
        ? clamp((headVelX - s.prevHeadVelX) / dt, -14, 14) : 0;
      const rootAccelX = dt > 0
        ? clamp((rootVelX - s.prevRootVelX) / dt, -8, 8) : 0;
      s.prevHeadX = s.headLagX;
      s.prevHeadY = s.headLagY;
      s.prevYaw = s.yaw;
      s.prevRootY = s.rootY;
      s.prevRootX = s.rootX;
      s.prevHeadVelX = headVelX;
      s.prevRootVelX = rootVelX;
      const hairSpring = (cur, velocity, target) => {
        let x = cur;
        let v = velocity;
        const steps = Math.max(1, Math.ceil(dt / 0.033));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          v += ((target - x) * 34 - v * 5.2) * h;
          x += v * h;
        }
        return [clamp(x, -0.30, 0.30), v];
      };
      const hairIdle = s.reduced ? 0
        : Math.sin(s.t * 0.9 + 1.7) * 0.012
          + Math.sin(s.t * 0.53) * 0.010;
      [s.hairX, s.hairXV] = hairSpring(s.hairX, s.hairXV,
        clamp(headVelX * 0.16 - yawVel * 0.10
          - headAccelX * 0.010 - rootAccelX * 0.020
          + tickleWig * 0.03, -0.26, 0.26) + hairIdle);
      [s.hairZ, s.hairZV] = hairSpring(s.hairZ, s.hairZV,
        clamp(-headVelY * 0.14 + rootVelY * 0.10
          + tickleK * 0.03, -0.26, 0.26));
      // Loose micro-motion: layered incommensurate sines read
      // as unscripted drift -- never exactly repeating and
      // never mirroring between sides -- so hands, feet and
      // tail keep wandering a little instead of holding a
      // fixed pose between the big gestures. Sleep damps it
      // down to a murmur, reduced motion turns it off.
      const wob = (seed, rate = 1) => (Math.sin(s.t * 0.83 * rate + seed)
        + 0.62 * Math.sin(s.t * 1.61 * rate + seed * 1.71)
        + 0.34 * Math.sin(s.t * 2.87 * rate + seed * 2.33)) / 1.96;
      const loose = s.reduced ? 0 : 1 - 0.55 * s.sleepy;
      s.listenK = ease(s.listenK, s.listening ? 1 : 0, 3.5);
      // Idle micro-actions: now and then she glances aside,
      // shrugs, tilts her head, folds one arm up, shakes a
      // hand out, shuffles a foot or (sitting) sways her
      // knees -- small, slow, and only while free (never
      // mid-talk/listen/gesture).
      const idleFree = !s.reduced
        && (s.pose === 'stand' || s.pose === 'sit')
        && !s.moving && !s.talking && !s.listening && !s.gesture;
      if (!idleFree && s.idleAct) {
        s.idleAct = null;
        s.nextIdleActAt = s.t + 8 + Math.random() * 10;
      }
      if (idleFree && !s.idleAct && s.t > s.nextIdleActAt) {
        const acts = s.pose === 'sit'
          ? ['armFold', 'armShake', 'legSway']
          : ['look', 'shrug', 'tilt', 'armFold', 'armShake',
            'footShuffle'];
        s.idleAct = acts[Math.floor(Math.random() * acts.length)];
        s.idleActDir = Math.random() < 0.5 ? -1 : 1;
        s.idleActT = 0;
      }
      if (s.idleAct) {
        s.idleActT += dt;
        if (s.idleActT > 2.6) {
          s.idleAct = null;
          s.nextIdleActAt = s.t + 8 + Math.random() * 10;
        }
      }
      const actK = s.idleAct
        ? smooth(s.idleActT / 0.6)
          * (1 - smooth((s.idleActT - 1.9) / 0.7)) : 0;
      const actLook = s.idleAct === 'look' ? actK * s.idleActDir : 0;
      const actShrug = s.idleAct === 'shrug' ? actK : 0;
      const actTilt = s.idleAct === 'tilt' ? actK * s.idleActDir : 0;
      const actArmFold = s.idleAct === 'armFold' ? actK : 0;
      const actArmShake = s.idleAct === 'armShake' ? actK : 0;
      const actLegSway = s.idleAct === 'legSway' ? actK : 0;
      const actFoot = s.idleAct === 'footShuffle' ? actK : 0;
      const actLeft = s.idleActDir < 0;
      // Panel play envelope + which side she reaches to
      // (-1 viewer-left cards, +1 viewer-right chat).
      const panelPlay = s.gesture === 'panel'
        ? felisPanelPlay(s.gestureT)
        : { reach: 0, traceX: 0, traceY: 0, press: 0 };
      const panelK = panelPlay.reach;
      const panelSide = s.gestureSide < 0 ? -1 : 1;
      // Sitting foot-tap (feet alternate) and a slow sleeping
      // sigh ride the same idle clock.
      const footTap = s.sit > 0.7 && !s.talking
        ? Math.pow(Math.max(0, Math.sin(s.t * 2.2)), 6) * s.sit : 0;
      const footTapR = s.sit > 0.7 && !s.talking
        ? Math.pow(Math.max(0, Math.sin(s.t * 2.2 + Math.PI)), 6)
          * s.sit * 0.7 : 0;
      const sigh = s.sleepy > 0.5
        ? Math.pow(Math.max(0, Math.sin(s.t * 0.23)), 8) : 0;

      // Physio layer: CoM translation (root) is separated
      // from pelvis translation/tilt; head/chest/arm mass
      // moves the CoM even when the pelvis is still.
      const physioGate = (1 - mb) * (1 - 0.5 * s.sit)
        * (1 - s.lie) * (s.reduced ? 0 : 1);
      const physio = felisPhysioSway({
        t: s.t, shift, headX: s.headLagX,
        chestLean: s.gazeX * 0.5 + panelSide * panelK,
        armAsym: styleOff('armLZ') + styleOff('armRZ')
          + sceneArmOff('armLZ') + sceneArmOff('armRZ'),
        gate: physioGate,
      });
      s.rootX = physio.comX + Math.sin(p) * 0.020 * mb
        + styleOff('rootX') + sceneOff('rootX')
        + Math.sin(s.t * 1.9) * sceneOff('sway')
        // Tickle wriggle is sideways only: a tap never
        // bounces her up or down in the knees-up frame.
        - tickleSide * tzSide * 0.003
        // Leaning her weight toward the panel she plays
        // with (the stage itself also slides that way).
        + panelSide * panelK * 0.020;
      s.rootY = (0.002 - 0.013 * (0.5 - 0.5 * Math.cos(2 * p))
          - 0.003) * mb
        + breath * 0.0022 * breathAmp * (1 - mb)
        + physio.comDip
        + styleOff('rootY') + sceneOff('rootY')
        + Math.abs(Math.sin(s.t * 3.4)) * sceneOff('bounce');

      const idle = Math.sin(s.t * 1.15) * 0.03;
      // Arms lag the stride a beat (follow-through), and reach
      // for balance while sitting down / lying down, pushing
      // back when standing up (sitVel negative). At rest they
      // are never quite still or symmetric: each side drifts
      // on its own slow noise -- forward hang, outward flare
      // and elbow bend all wander, and the walk swing
      // amplitude breathes per side -- so she reads as loosely
      // held together rather than posed and fixed.
      const swingLag = Math.sin(p - 0.35) * mb;
      // Standing free, her hands rest somewhere (clasped
      // front/behind, on a hip or elbow -- see the stand
      // styles), so the arm drift calms to a micro-motion
      // that keeps the contact instead of pulling clasped
      // hands apart into mid-air (2026-12-22).
      const restK = s.pose === 'stand' && !s.moving
        && !s.talking && !s.listening && !s.gesture
        && s.sit < 0.05 && s.lie < 0.05 ? 0.42 : 1;
      const driftLX = wob(1.3, 0.55) * 0.060 * loose * restK;
      const driftRX = wob(4.1, 0.50) * 0.060 * loose * restK;
      const driftLZ = wob(2.2, 0.42) * 0.048 * loose * restK;
      const driftRZ = wob(5.6, 0.47) * 0.048 * loose * restK;
      const swingAmpL = 0.36 * (1 + wob(0.7, 0.23) * 0.22);
      const swingAmpR = 0.36 * (1 + wob(3.9, 0.19) * 0.22);
      let armLX = -swingLag * swingAmpL + idle + driftLX
        - 0.20 * s.sit
        - 0.30 * s.sitVel - 0.22 * s.lieVel;
      let armRX = swingLag * swingAmpR - idle + driftRX
        - 0.20 * s.sit
        - 0.30 * s.sitVel - 0.22 * s.lieVel;
      // Lying rolls her sideways (below), so arms tuck along
      // the body instead of spreading -- a spread arm would
      // stick straight up once rolled. The resting flare is
      // deliberately uneven (1.35 vs 1.38) under the drift:
      // hands hang beside her thighs, just touching or just
      // clear of them as the drift wanders, not held out on
      // a diagonal (the old 1.20/1.24 read as a posed
      // A-pose with a hand's breadth of air at the thigh).
      // While she sits down, lies down or stands back up
      // the arms flare out clear of her torso, so the
      // hands travel around her body instead of sweeping
      // through her belly/thighs mid-transition.
      const transitFlare = 0.34 * Math.min(1,
        Math.abs(s.sitVel) + Math.abs(s.lieVel));
      let armLZ = 1.35 + driftLZ + 0.10 * s.lie
        - transitFlare + breath * 0.018 * breathAmp;
      let armRZ = -1.38 + driftRZ - 0.10 * s.lie
        + transitFlare - breath * 0.018 * breathAmp;
      // Elbows keep a soft, wandering bend as the default
      // (she basically never stretches an arm straight,
      // and never the same both sides), bend more as the
      // arm swings forward, and hands rest toward her
      // thighs when sitting. Forearm roll drifts too, so
      // the hands turn over idly.
      let foreLX = -0.40 + wob(6.3, 0.60) * 0.11 * loose * restK
        - 0.28 * Math.max(0, -swingLag)
        - 0.18 * s.sit - 0.18 * s.sitVel;
      let foreRX = -0.36 + wob(8.9, 0.53) * 0.11 * loose * restK
        - 0.28 * Math.max(0, swingLag)
        - 0.18 * s.sit - 0.18 * s.sitVel;
      let foreLZ = wob(7.7, 0.80) * 0.10 * loose * restK;
      let foreRZ = wob(9.4, 0.74) * 0.10 * loose * restK;
      // The current standing/sitting variation inhabits the
      // arms; gestures, listening and talking layer over it.
      armLX += armStyleOff('armLX');
      armLZ += armStyleOff('armLZ');
      armRX += armStyleOff('armRX');
      armRZ += armStyleOff('armRZ');
      foreLX += armStyleOff('foreLX');
      foreLZ += armStyleOff('foreLZ');
      foreRX += armStyleOff('foreRX');
      foreRZ += armStyleOff('foreRZ');
      // Petting arms, by zone (small; elbows stay loosely
      // bent, hands carried forward/out so they never sink
      // into her body, separation guard below still applies):
      // head -- shoulders melt down; ear -- that hand rises
      // toward the ear; cheek -- that hand rises toward her
      // cheek; neck -- both shoulders shrug up as she
      // shrinks; armpit -- that arm clamps down to guard it
      // while the far hand crosses her belly; belly -- both
      // hands drift in to guard her tummy; side -- near arm
      // presses down guarding her flank; tail -- hands clasp
      // low in front, pleased; hand -- she offers that hand
      // forward toward the touch.
      if (tickleK > 0.001) {
        const near = tickleSide < 0;
        if (tzEar > 0 || tzCheek > 0) {
          const k = Math.max(tzEar, tzCheek);
          if (near) {
            armLX -= 0.26 * k; foreLX -= 0.50 * k;
            foreLZ += 0.26 * k; armLZ -= 0.06 * k;
          } else {
            armRX -= 0.26 * k; foreRX -= 0.50 * k;
            foreRZ -= 0.26 * k; armRZ += 0.06 * k;
          }
        }
        if (tzNeck > 0) {
          armLZ -= 0.08 * tzNeck; armRZ += 0.08 * tzNeck;
          foreLX -= 0.18 * tzNeck; foreRX -= 0.18 * tzNeck;
        }
        if (tzArmpit > 0) {
          if (near) {
            armLZ += 0.18 * tzArmpit; foreLX -= 0.26 * tzArmpit;
          } else {
            armRZ -= 0.18 * tzArmpit; foreRX -= 0.26 * tzArmpit;
          }
        }
        if (tzBelly > 0) {
          armLX -= 0.18 * tzBelly; armRX -= 0.18 * tzBelly;
          foreLX -= 0.32 * tzBelly; foreRX -= 0.32 * tzBelly;
          foreLZ += 0.26 * tzBelly; foreRZ -= 0.26 * tzBelly;
        }
        if (tzSide > 0) {
          if (near) {
            armLZ += 0.14 * tzSide; foreLX -= 0.28 * tzSide;
          } else {
            armRZ -= 0.14 * tzSide; foreRX -= 0.28 * tzSide;
          }
        }
        if (tzHand > 0) {
          // Offer the touched hand forward, elbow soft,
          // palm turning up toward the finger.
          if (near) {
            armLX -= 0.45 * tzHand; foreLX -= 0.22 * tzHand;
            armLZ -= 0.10 * tzHand; foreLZ -= 0.18 * tzHand;
          } else {
            armRX -= 0.45 * tzHand; foreRX -= 0.22 * tzHand;
            armRZ += 0.10 * tzHand; foreRZ += 0.18 * tzHand;
          }
        }
      }
      let stretchK = 0;
      if (s.gesture === 'wave' && s.gestureT < 2.6) {
        // Raise with a slight overshoot, wave from the
        // forearm, sway toward the raised hand, then lower.
        const up = smooth((s.gestureT - 0.16) / 0.45);
        const down = smooth((s.gestureT - 2.0) / 0.55);
        const k = up * (1 - down);
        // Anticipation: a small dip of the arm and knees
        // before the raise.
        const dip = bump(s.gestureT, 0, 0.34);
        armLZ += 0.16 * dip;
        s.rootY -= 0.008 * dip;
        const over = Math.sin(Math.min(1, s.gestureT / 0.45)
          * Math.PI) * 0.10 * (1 - down);
        armLZ = lerp(armLZ, -1.08 - over, k);
        // Wave from a loosely bent elbow, forearm flopping
        // beside her head -- never a straight arm up.
        foreLX = lerp(foreLX, -0.55, k);
        foreLZ = (-0.95 + Math.sin(s.gestureT * 10.5) * 0.30) * k
          * smooth((s.gestureT - 0.3) / 0.3);
        s.rootX += 0.012 * k;
      }
      if (s.gesture === 'stretch' && s.gestureT < 2.8) {
        stretchK = smooth(s.gestureT / 0.7)
          * (1 - smooth((s.gestureT - 2.0) / 0.75));
        armLZ = lerp(armLZ, -1.18, stretchK);
        armRZ = lerp(armRZ, 1.18, stretchK);
        // The stretch reads in the raised upper arms, back
        // and heels; elbows stay loosely bent with hands
        // flopped beside her hair, not locked straight.
        foreLX = lerp(foreLX, -0.55, stretchK);
        foreRX = lerp(foreRX, -0.50, stretchK);
        foreLZ = lerp(foreLZ, -0.95, stretchK);
        foreRZ = lerp(foreRZ, 0.95, stretchK);
        s.rootY += 0.016 * stretchK;
      }
      // Sneeze/cough/scratch (2026-12-22): envelope
      // drives trunk/head/mouth/lids below; arms cover
      // her mouth or reach to scratch ear/hair/body
      // with small strokes, elbows kept soft and hands
      // clear of the body surface.
      let motionEnv = null;
      if (s.gesture === 'sneeze' || s.gesture === 'cough') {
        motionEnv = felisSneezeCough(s.gestureT, s.gesture);
      } else if (s.gesture?.startsWith('scratch-')) {
        motionEnv = felisScratch(s.gestureT);
      }
      if (motionEnv) {
        s.mouth = Math.max(s.mouth, motionEnv.mouth);
        s.blinkVal = Math.max(s.blinkVal || 0, motionEnv.lid);
        s.rootY -= motionEnv.dip;
        const cover = motionEnv.cover;
        if (cover > 0.001) {
          armLX = lerp(armLX, -0.42, cover);
          armRX = lerp(armRX, -0.42, cover);
          armLZ = lerp(armLZ, -0.30, cover);
          armRZ = lerp(armRZ, 0.30, cover);
          foreLX = lerp(foreLX, -1.62, cover);
          foreRX = lerp(foreRX, -1.62, cover);
          foreLZ = lerp(foreLZ, 0.28, cover);
          foreRZ = lerp(foreRZ, -0.28, cover);
        }
        const sc = motionEnv.scratch;
        if (sc > 0.001) {
          const stroke = motionEnv.stroke || 0;
          // gestureSide -1 = viewer-left = her right arm.
          const left = s.gestureSide > 0;
          const setArm = (ax, az, fx, fz) => {
            if (left) {
              armLX = lerp(armLX, ax, sc); armLZ = lerp(armLZ, az, sc);
              foreLX = lerp(foreLX, fx, sc); foreLZ = lerp(foreLZ, fz, sc);
            } else {
              armRX = lerp(armRX, ax, sc); armRZ = lerp(armRZ, -az, sc);
              foreRX = lerp(foreRX, fx, sc); foreRZ = lerp(foreRZ, -fz, sc);
            }
          };
          if (s.gesture === 'scratch-ear') {
            // Upper arm out to the side, forearm up beside
            // her head, fingertips stroking at the ear.
            setArm(-0.18 + stroke * 0.05, -0.92,
              -1.95 + stroke * 0.16, -0.34 + stroke * 0.08);
          } else if (s.gesture === 'scratch-hair') {
            // Arm raised, forearm folded over the hair,
            // small raking strokes.
            setArm(-0.30 + stroke * 0.04, -1.28,
              -1.55 + stroke * 0.20, -0.55 + stroke * 0.10);
          } else {
            // Hand across her belly/side, rubbing strokes.
            setArm(-0.34 + stroke * 0.07, -0.18,
              -0.78 + stroke * 0.14, 0.72 + stroke * 0.10);
          }
        }
      }
      if (panelK > 0.001) {
        // Reach one hand out over the panel: upper arm
        // just below horizontal and carried forward (the
        // hand lands on the panel surface in front of
        // her, overlaying the card), elbow kept loosely
        // bent, forearm angled a touch outward so the
        // hand clears her hair/torso. While she plays,
        // the hand traces a small circle (traceX/Y ride
        // the forearm/upper arm) and presses twice
        // (press pushes the whole arm forward). The far
        // arm counterbalances low behind her.
        // She faces the viewer, so reaching to the
        // viewer-left cards uses her right arm and vice
        // versa. The reach is diagonal forward-down-out
        // rather than straight sideways: a fully sideways
        // arm ran off the canvas edge (photographed
        // 2026-12-22), while coming toward the viewer
        // keeps the hand in frame and reads as landing
        // on the panel surface in front of her.
        const trace = panelPlay;
        if (panelSide < 0) {
          armRZ = lerp(armRZ, -0.48 - trace.traceY * 0.07, panelK);
          armRX = lerp(armRX, -0.80 - trace.press * 0.10, panelK);
          foreRX = lerp(foreRX, -0.42 + trace.press * 0.07, panelK);
          foreRZ = lerp(foreRZ, 0.20 + trace.traceX * 0.11, panelK);
          armLX = lerp(armLX, 0.16, panelK * 0.7);
          foreLX = lerp(foreLX, -0.30, panelK * 0.7);
        } else {
          armLZ = lerp(armLZ, 0.48 + trace.traceY * 0.07, panelK);
          armLX = lerp(armLX, -0.80 - trace.press * 0.10, panelK);
          foreLX = lerp(foreLX, -0.42 + trace.press * 0.07, panelK);
          foreLZ = lerp(foreLZ, -0.20 - trace.traceX * 0.11, panelK);
          armRX = lerp(armRX, 0.16, panelK * 0.7);
          foreRX = lerp(foreRX, -0.30, panelK * 0.7);
        }
      }
      const stretchBend = stretchK
        * Math.sin(clamp((s.gestureT - 0.7) / 1.3, 0, 1) * Math.PI)
        * 0.05;
      // Arm fidgets: one forearm folds up toward her chest
      // for a moment, or a hand shakes itself out -- the
      // kind of unplanned motion that breaks a fixed pose.
      if (actArmFold > 0) {
        if (actLeft) {
          foreLX -= 0.88 * actArmFold;
          armLX -= 0.16 * actArmFold;
          armLZ += 0.10 * actArmFold;
        } else {
          foreRX -= 0.88 * actArmFold;
          armRX -= 0.16 * actArmFold;
          armRZ -= 0.10 * actArmFold;
        }
      }
      if (actArmShake > 0) {
        const shake = Math.sin(s.t * 11.5) * 0.17 * actArmShake;
        if (actLeft) {
          foreLX += shake;
          armLX += Math.sin(s.t * 11.5 + 1.1) * 0.05 * actArmShake;
        } else {
          foreRX += shake;
          armRX += Math.sin(s.t * 11.5 + 1.1) * 0.05 * actArmShake;
        }
      }
      if (s.listenK > 0.001) {
        // Lean in, hands loosely clasped in front. The clasp
        // is eased into (no snap), uneven between sides, and
        // keeps drifting / re-gripping on slow noise instead
        // of locking in one fixed position.
        const k = s.listenK;
        // Hands meet at waist height with elbows tucked in;
        // the earlier lower clasp read as holding her belly
        // with flared elbows in the recording.
        armLX = lerp(armLX, -0.20 + wob(11.1, 0.70) * 0.06, k);
        armRX = lerp(armRX, -0.18 + wob(12.7, 0.63) * 0.06, k);
        foreLX = lerp(foreLX, -0.62 + wob(13.3, 0.80) * 0.11, k);
        foreRX = lerp(foreRX, -0.70 + wob(14.9, 0.72) * 0.11, k);
        foreLZ = lerp(foreLZ, 0.62 + wob(15.1, 0.66) * 0.08, k);
        foreRZ = lerp(foreRZ, -0.62 + wob(16.3, 0.60) * 0.08, k);
        armLZ -= 0.22 * k;
        armRZ += 0.22 * k;
      }
      // Listening nods come as pulses, not a continuous bob.
      const nodPulse = s.listening
        ? Math.pow(Math.max(0, Math.sin(s.t * 2.6)), 6) : 0;
      if (s.talking) {
        // Layered-sine gestures scaled by speech energy:
        // hands rise and fall out of phase, with an occasional
        // one-hand emphasis on the louder beats, plus loose
        // noise so the rhythm never quite repeats.
        const energy = 0.30 + 0.70 * s.talkEnergy;
        // Talking lifts her hands to waist/chest height with
        // soft elbows first; gestures ride on that base
        // instead of straight arms hanging at her sides.
        const talkK = 0.35 + 0.45 * s.talkEnergy;
        armLX = lerp(armLX, -0.28, talkK);
        armRX = lerp(armRX, -0.18, talkK);
        foreLX = lerp(foreLX, -0.88, talkK);
        foreRX = lerp(foreRX, -0.80, talkK);
        const emph = Math.max(0, Math.sin(s.t * 0.85)) ** 3
          * s.talkEnergy;
        armLX += (Math.sin(s.t * 2.3) * 0.09 - emph * 0.22
          + wob(15.7, 1.4) * 0.05) * energy;
        armRX += (Math.sin(s.t * 2.3 + 1.7) * 0.09
          + wob(16.9, 1.25) * 0.05) * energy;
        foreLX += (Math.sin(s.t * 3.7 + 0.6) * 0.16
          - emph * 0.35 + wob(17.9, 1.7) * 0.09) * energy;
        foreRX += (Math.sin(s.t * 3.1 + 2.0) * 0.16
          + wob(19.1, 1.55) * 0.09) * energy;
        foreLZ += wob(20.3, 1.9) * 0.07 * energy;
        foreRZ += wob(21.7, 1.75) * 0.07 * energy;
      }
      if (sceneArmK > 0.001) {
        // The saved scene pose inhabits her arms; listening
        // and talking already layered under it, gestures
        // keep most of their arm (sceneArmK fades to 0.3).
        armLX += sceneArmOff('armLX');
        armLZ += sceneArmOff('armLZ');
        armRX += sceneArmOff('armRX');
        armRZ += sceneArmOff('armRZ');
        foreLX += sceneArmOff('foreLX');
        foreLZ += sceneArmOff('foreLZ');
        foreRX += sceneArmOff('foreRX');
        foreRZ += sceneArmOff('foreRZ');
      }
      if (lieK > 0.001) {
        // Curl into the chosen sleep style: pillow arm under
        // her head, upper arm draped or folded, with the
        // loose drift still wandering on top so she never
        // freezes into a mannequin pose. A repositioning
        // stir briefly lifts the upper hand and head.
        const k = lieK * (s.gesture ? 0.25 : 1);
        armLX = lerp(armLX, sleepPose.armL[0] + driftLX * 0.5
          - stir * 0.18, k);
        armLZ = lerp(armLZ, sleepPose.armL[1] + driftLZ * 0.5, k);
        armRX = lerp(armRX, sleepPose.armR[0] + driftRX * 0.5, k);
        armRZ = lerp(armRZ, sleepPose.armR[1] + driftRZ * 0.5, k);
        foreLX = lerp(foreLX, sleepPose.foreL[0]
          + wob(6.3, 0.60) * 0.05 * loose - stir * 0.22, k);
        foreLZ = lerp(foreLZ, sleepPose.foreL[1], k);
        foreRX = lerp(foreRX, sleepPose.foreR[0]
          + wob(8.9, 0.53) * 0.05 * loose, k);
        foreRZ = lerp(foreRZ, sleepPose.foreR[1], k);
      }
      // Forearms and hands trail their targets on soft,
      // underdamped springs, so every gesture, pose change
      // and gestures overshoot a little and settle with a flop
      // instead of stopping dead (follow-through). Wrists
      // also wander on their own noise between gestures.
      const flop = (cur, velocity, target, stiff, damp) => {
        let x = cur;
        let v = velocity;
        const steps = Math.max(1, Math.ceil(dt / 0.016));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          v += ((target - x) * stiff - v * damp) * h;
          x += v * h;
        }
        return [x, v];
      };
      [s.foreLagL, s.foreLagLV] = flop(s.foreLagL, s.foreLagLV,
        foreLX, 52, 9.5);
      [s.foreLagR, s.foreLagRV] = flop(s.foreLagR, s.foreLagRV,
        foreRX, 52, 9.5);
      // The elbow's bend plane (foreZ) trails on the same
      // spring: it used to snap instantly while foreX
      // lagged, so the elbow visibly re-aimed mid-gesture
      // (2026-12-22 joint polish).
      [s.foreLagZL, s.foreLagZLV] = flop(s.foreLagZL,
        s.foreLagZLV, foreLZ, 52, 9.5);
      [s.foreLagZR, s.foreLagZRV] = flop(s.foreLagZR,
        s.foreLagZRV, foreRZ, 52, 9.5);
      foreLZ = s.foreLagZL;
      foreRZ = s.foreLagZR;
      // Soft-elbow guard, applied last so no layer above
      // (style table, gesture, drift, spring overshoot) can
      // straighten or hyperextend an elbow, and no deep
      // fold can sink a hand into her chest or face: the
      // elbow always keeps a loose bend, roughly 20-120
      // degrees, in every pose and transition. The floor is
      // a loose bend, not a held one: a relaxed arm hangs
      // with roughly 25 degrees at the elbow, and forcing
      // more read as reaching forward in the audit renders.
      // Context exception (2026-12-22 audit): hands-behind,
      // seat-support and drooped arms are physically
      // impossible with a 20-degree floor -- the hand
      // floats in front of her thigh instead of reaching
      // behind her or down to the seat. When the upper arm
      // itself points back (armX > 0.15) or she is sitting
      // with the arm reaching down/back, the elbow may
      // nearly straighten; the loose-bend rule still holds
      // for every forward/raised arm.
      // Deep-fold cap eased from -2.08 to -1.92: past
      // ~110 degrees the elbow skinning pinched into a
      // sharp point (2026-12-22 joint polish).
      const softElbow = (v, armX = 0) => clamp(v, -1.92,
        armX > 0.15 ? 0.05 : (s.sit > 0.5 && armX > 0 ? -0.05 : -0.34));
      foreLX = softElbow(s.foreLagL, armLX);
      foreRX = softElbow(s.foreLagR, armRX);
      // Arm-separation guard, also applied last: when both
      // forearms fold across her front (clasped/crossed
      // styles, listening clasp, talking gestures, hands in
      // her lap) they used to cross in the same plane and
      // interpenetrate. Real arms pass one in front of the
      // other, so stagger the pair in depth and height --
      // left arm a little forward and higher, right a little
      // back and lower -- counter-rotate the forearms so
      // the hands meet instead of crossing past each other,
      // and flare the elbows out a touch. Raised arms (wave/stretch)
      // are exempt: they are already apart.
      const bothCross = Math.min(Math.max(0, foreLZ),
        Math.max(0, -foreRZ));
      const armsLow = clamp((armLZ - 0.1) / 0.8, 0, 1)
        * clamp((-armRZ - 0.1) / 0.8, 0, 1);
      const frontK = clamp(-armLX / 0.30, 0, 1)
        * clamp(-armRX / 0.30, 0, 1);
      const deepBoth = clamp((-foreLX - 1.20) / 0.50, 0, 1)
        * clamp((-foreRX - 1.20) / 0.50, 0, 1);
      const sep = clamp(Math.max(
        armsLow * frontK * clamp(Math.max(
          bothCross / 0.30, s.listenK,
          s.talking ? 0.60 : 0, tickleK, s.sit * 0.55), 0, 1),
        deepBoth * 0.40), 0, 1);
      if (sep > 0.001) {
        armLX -= 0.17 * sep;
        armRX += 0.10 * sep;
        armLZ -= 0.07 * sep;
        armRZ += 0.07 * sep;
        foreLX = softElbow(foreLX - 0.17 * sep, armLX);
        foreRX = softElbow(foreRX + 0.11 * sep, armRX);
        foreLZ -= 0.23 * sep;
        foreRZ += 0.12 * sep;
      }
      // Body-clearance guard, applied after every layer
      // above (2026-12-22 re-audit: hands still sank into
      // her belly, hips and thighs in clasped / crossed /
      // elbow-hold / hands-behind poses, measured on the
      // skinned mesh). A forearm folded across her front
      // with the elbow tucked at her waist travels in the
      // same depth plane as her torso, so the hand ends
      // up inside it; real arms clear the body by carrying
      // the upper arm a little forward and the elbow a
      // little out. The same goes for a deep fold (hand
      // toward chest/cheek) and for hands behind her,
      // which must pass outside her hips, not through
      // them. The left side clears a touch more than the
      // right so clasped hands stack in depth instead of
      // occupying the same plane. Raised arms (wave /
      // stretch, elbow already out and up) are exempt,
      // and a hand already resting on her hip (elbow well
      // out) is barely moved.
      const clearArm = (armX, armZ, foreX, foreZ, m, depthBias, soloK) => {
        const down = m * armZ; // ~1.35 hanging, ~0 raised out
        const across = m * foreZ; // + folds across her front
        const lowK = clamp((down - 0.55) / 0.55, 0, 1);
        const tuckedK = clamp((down - 0.85) / 0.50, 0, 1);
        let x = armX;
        let d = down;
        let a = across;
        // Folded across the front: carry it in front of
        // her belly/thighs, elbow out. Measured on the
        // skinned mesh, the forward carry only helps while
        // the forearm still angles down (clasp, listening);
        // once the elbow folds deep and the forearm lies
        // across her (arms crossed, hands at chest),
        // pitching the upper arm forward rotates the hand
        // back into her torso, so there the clearance
        // comes from flaring the elbow, reaching less far
        // across, and easing the upper arm back upright.
        const foldK = clamp((across - 0.12) / 0.55, 0, 1)
          * lowK * (0.35 + 0.65 * tuckedK);
        const shallowK = clamp((foreX + 1.35) / 0.50, 0, 1);
        x -= 0.42 * foldK * depthBias * shallowK;
        x += 0.18 * foldK * (1 - shallowK);
        // One arm reaching across her waist to hold the
        // other elbow (the other arm hangs): that hand
        // travels the full width of her belly and sinks in
        // halfway, so it reaches less far across and the
        // elbow flares further out instead.
        d -= 0.16 * soloK * foldK;
        a -= 0.38 * soloK * foldK;
        d -= (0.17 + 0.11 * (1 - shallowK)) * foldK;
        a -= (0.15 + 0.13 * (1 - shallowK)) * foldK;
        // Deep elbow fold: hand rises toward chest/face;
        // keep it off the surface it approaches.
        const deepK = clamp((-foreX - 1.05) / 0.55, 0, 1) * lowK;
        x -= 0.20 * deepK * depthBias * (1 - foldK);
        d -= 0.08 * deepK;
        // Mid fold with the hand low (talking / idle fold):
        // a smaller forward carry so the forearm does not
        // rest inside her waist.
        const midK = clamp((-foreX - 0.72) / 0.45, 0, 1)
          * lowK * (1 - deepK) * clamp(1 - across / 0.45, 0, 1);
        x -= 0.13 * midK * depthBias;
        d -= 0.05 * midK;
        // Hands behind her: elbows out and a little more
        // extension, so the hands pass outside her hips
        // and meet behind her instead of inside her.
        const behindK = clamp((armX - 0.16) / 0.26, 0, 1) * lowK;
        x += 0.14 * behindK;
        d -= 0.34 * behindK;
        a -= 0.14 * behindK;
        // A hanging arm keeps a whisper of flare so the
        // hand clears her thigh even at the inward extreme
        // of the loose drift (the armpit-tickle clamp may
        // still press it in, briefly and on purpose).
        if (foreX > -0.75 && across < 0.30 && armX < 0.16) {
          d = Math.min(d, 1.44 - 0.10 * (1 - tickleK));
        }
        return [x, m * d, m * a];
      };
      const soloL = clamp((foreLZ - 0.70) / 0.30, 0, 1)
        * clamp((0.25 + foreRZ) / 0.25, 0, 1);
      const soloR = clamp((-foreRZ - 0.70) / 0.30, 0, 1)
        * clamp((0.25 - foreLZ) / 0.25, 0, 1);
      [armLX, armLZ, foreLZ] = clearArm(
        armLX, armLZ, foreLX, foreLZ, 1, 1.18, soloL);
      [armRX, armRZ, foreRZ] = clearArm(
        armRX, armRZ, foreRX, foreRZ, -1, 0.82, soloR);
      // Lying/sleeping, both hands tuck toward her cheek in
      // the curled styles; stagger them the same way in the
      // rolled frame so one hand rests over the other
      // instead of through it.
      if (lieK > 0.001) {
        armLX -= 0.20 * lieK;
        armRX += 0.14 * lieK;
        foreLX = softElbow(foreLX - 0.16 * lieK, armLX);
        foreRX = softElbow(foreRX + 0.11 * lieK, armRX);
      }
      // Wrist wander kept small (2026-12-22 joint polish):
      // the old amplitude kinked the wrist against the
      // forearm at rest. The wave still flops freely.
      let handLX = s.gesture === 'wave'
        ? Math.sin(s.gestureT * 10.5 + 0.7) * 0.32
        : Math.sin(s.t * 1.3) * 0.035 + wob(17.1, 0.90) * 0.08 * loose;
      let handRX = Math.sin(s.t * 1.3 + 1) * 0.035
        + wob(18.6, 0.85) * 0.08 * loose;
      // Panel play: the reaching wrist flattens so the
      // palm/fingertips meet the panel surface.
      if (panelK > 0.001) {
        if (panelSide < 0) handRX = lerp(handRX, -0.30, panelK);
        else handLX = lerp(handLX, -0.30, panelK);
      }
      if (actArmShake > 0) {
        const wristShake = Math.sin(s.t * 13.5) * 0.32 * actArmShake;
        if (actLeft) handLX += wristShake;
        else handRX += wristShake;
      }
      [s.handLagL, s.handLagLV] = flop(s.handLagL, s.handLagLV,
        handLX, 68, 10);
      [s.handLagR, s.handLagRV] = flop(s.handLagR, s.handLagRV,
        handRX, 68, 10);
      // Joint polish last: forearm pronation coupled to
      // the fold across her front, wrist extension coupled
      // to the elbow fold (felisArmJointPolish).
      const polishL = felisArmJointPolish(foreLX, foreLZ, s.handLagL);
      const polishR = felisArmJointPolish(foreRX, foreRZ, s.handLagR);
      setAnim('UpperArm.L', null, [armLX, 0, armLZ], null);
      setAnim('UpperArm.R', null, [armRX, 0, armRZ], null);
      setAnim('LowerArm.L', null, [foreLX, polishL.foreY, foreLZ], null);
      setAnim('LowerArm.R', null, [foreRX, polishR.foreY, foreRZ], null);
      setAnim('Hand.L', null,
        [polishL.handX, wob(19.3, 0.7) * 0.05 * loose,
          wob(20.9, 0.8) * 0.06 * loose], null);
      setAnim('Hand.R', null,
        [polishR.handX, wob(22.1, 0.66) * 0.05 * loose,
          wob(23.5, 0.76) * 0.06 * loose], null);
      // Palms: each hand drifts between its ten patterns
      // (open, half-closed, soft fist, cat paw...) on its
      // own clock, with context layered over -- waving and
      // stretching open the hand, listening clasps it,
      // talking opens it a little, sleep relaxes it into a
      // gentle curl. Finger axes measured on the rig: curl
      // z (+left / -right), spread x (index -, ring/little
      // +, same both hands), thumb opposition x+. On GPUs
      // without uniform room for finger joints these
      // rotations simply have no skinned bone to move.
      const palmPose = (side) => {
        const pose = blendStyles(PALM_STYLE_POSES,
          s[`palm${side}Weights`]);
        const toward = (target, k) => {
          if (k <= 0.001) return;
          for (const key of Object.keys(target)) {
            pose[key] = lerp(pose[key] || 0, target[key], clamp(k, 0, 1));
          }
        };
        toward(PALM_STYLE_POSES[3], s.listenK * 0.75); // soft fist clasp
        if (scenePose) {
          toward(PALM_STYLE_POSES[
            side === 'L' ? scenePose.palmL : scenePose.palmR],
            sceneK * 0.85);
        }
        toward(PALM_STYLE_POSES[1], s.talking ? 0.30 * s.talkEnergy : 0);
        toward({ index: 0.45, middle: 0.48, ring: 0.52,
          little: 0.56, thumb: 0.40, spread: 0.05, claw: 0 },
          s.sleepy * 0.45);
        if (s.gesture === 'stretch' && s.gestureT < 2.8) {
          toward(PALM_STYLE_POSES[1], stretchK);
        }
        if (side === 'L' && s.gesture === 'wave' && s.gestureT < 2.6) {
          const k = smooth((s.gestureT - 0.16) / 0.45)
            * (1 - smooth((s.gestureT - 2.0) / 0.55));
          toward(PALM_STYLE_POSES[1], k);
        }
        if (actArmShake > 0 && (side === 'L') === actLeft) {
          toward(PALM_STYLE_POSES[1], actArmShake * 0.8);
        }
        // Panel play: index finger out to trace/press
        // the panel, the other fingers loosely curled;
        // the press curls everything a touch more.
        if (panelK > 0.001
            && (side === 'L') === (panelSide > 0)) {
          const pressCurl = panelPlay.press * 0.18;
          toward({ index: 0.06 + pressCurl,
            middle: 0.52 + pressCurl, ring: 0.58 + pressCurl,
            little: 0.62 + pressCurl, thumb: 0.30,
            spread: 0.35, claw: 0 }, panelK);
        }
        return pose;
      };
      const SPREAD_X = { index: -0.16, middle: -0.03,
        ring: 0.13, little: 0.22 };
      for (const side of ['L', 'R']) {
        const pose = palmPose(side);
        const curlSign = side === 'L' ? 1 : -1;
        const seedBase = side === 'L' ? 51.3 : 63.7;
        FINGER_NAMES.forEach((finger, fi) => {
          const key = finger.toLowerCase();
          const curl = clamp((pose[key] || 0)
            + wob(seedBase + fi * 1.37, 0.8) * 0.035 * loose, 0, 1.05);
          const claw = pose.claw || 0;
          const segCurl = finger === 'Thumb'
            ? [0.85, 0.70, 0.50]
            : [1.15 * (1 - 0.62 * claw),
              1.35 * (0.82 + 0.38 * claw),
              0.78 * (0.85 + 0.30 * claw)];
          FINGER_SEGMENTS.forEach((seg, si) => {
            const spreadX = si === 0
              ? (finger === 'Thumb'
                ? 0.38 * curl - 0.22 * (pose.spread || 0)
                : SPREAD_X[key] * (pose.spread || 0)
                  * (1 - curl * 0.7))
              : 0;
            setAnim(`${finger}${seg}.${side}`, null,
              [spreadX, 0, curlSign * segCurl[si] * curl], null);
          });
        });
      }
      const armVelL = dt > 0
        ? clamp((armLX - s.prevArmLX) / dt, -4, 4) : 0;
      const armVelR = dt > 0
        ? clamp((armRX - s.prevArmRX) / dt, -4, 4) : 0;
      s.prevArmLX = armLX;
      s.prevArmRX = armRX;
      // Scapular upward rotation shares arm elevation:
      // roughly a third of a raise is made at the shoulder
      // girdle, and protraction leads the swing forward.
      const girdleL = clamp((1.35 - armLZ) / 2.4, 0, 1);
      const girdleR = clamp((1.38 + armRZ) / 2.4, 0, 1);
      setAnim('Shoulder.L', null,
        [wob(24.7, 0.5) * 0.02 * loose
          + armLX * 0.16 + armVelL * 0.035,
          -girdleL * 0.22 - armVelL * 0.02,
          0.05 + s.listenK * 0.10 + actShrug * 0.14 + sceneOff('shrug')
          + breath * 0.02 * (breathAmp + sigh)
          + wob(25.9, 0.45) * 0.018 * loose
          - Math.max(0, -swingLag) * 0.05
          - girdleL * 0.30], null);
      setAnim('Shoulder.R', null,
        [wob(26.3, 0.46) * 0.02 * loose
          + armRX * 0.16 + armVelR * 0.035,
          girdleR * 0.22 + armVelR * 0.02,
          -0.05 - s.listenK * 0.10 - actShrug * 0.14 - sceneOff('shrug')
          - breath * 0.02 * (breathAmp + sigh)
          + wob(27.1, 0.41) * 0.018 * loose
          + Math.max(0, swingLag) * 0.05
          + girdleR * 0.30], null);

      // Gait: knee flexion peaks mid-swing as the leg
      // passes under her, with a small loading bend after
      // heel strike; feet dorsiflex for clearance and
      // plantarflex at toe-off. Phase p: left heel strike
      // at p=pi/2, left mid-swing at p=0.
      const knee = (phase) =>
        Math.pow(Math.max(0, Math.cos(phase - 0.15)), 1.8) * 0.78
        + 0.11 * Math.exp(-((phase - 2.1) ** 2) / 0.18);
      const kneeL = knee(p) * mb;
      const kneeR = knee(p + Math.PI) * mb;
      const footL = (-0.19 * Math.sin(p) + 0.03) * mb;
      const footR = (-0.19 * Math.sin(p + Math.PI) + 0.03) * mb;
      const crouch = 0;
      // Legs and feet stay loosely alive too: standing knees
      // keep a soft, uneven bend and the stance width
      // wanders, toes tap now and then, sitting knees sway
      // together/apart with alternating foot-taps, lying
      // legs scissor a touch, and an idle foot-shuffle lifts
      // one heel for a moment. All noise-driven, all small.
      const standK = (1 - mb) * (1 - s.sit) * (1 - s.lie);
      const kneeSoftL = (0.035 + 0.030 * wob(21.2, 0.40)
        + Math.max(0, -shift) * 0.11
        + physio.kneeLoad * Math.max(0, -shift) * 0.05)
        * standK * loose;
      const kneeSoftR = (0.028 + 0.030 * wob(22.8, 0.36)
        + Math.max(0, shift) * 0.11
        + physio.kneeLoad * Math.max(0, shift) * 0.05)
        * standK * loose;
      const stanceL = wob(24.1, 0.33) * 0.022 * standK * loose;
      const stanceR = wob(25.3, 0.30) * 0.022 * standK * loose;
      const toeTap = standK * loose
        * Math.pow(Math.max(0, Math.sin(s.t * 1.7 + 2.0)), 10);
      const kneeSway = (wob(26.7, 0.30) * 0.05
        + actLegSway * Math.sin(s.t * 1.9) * 0.07) * s.sit * loose;
      const shinSwayL = wob(27.9, 0.55) * 0.045 * s.sit * loose;
      const shinSwayR = wob(29.1, 0.50) * 0.045 * s.sit * loose;
      const lieScissor = wob(30.3, 0.25) * 0.035 * s.lie * loose;
      const shuffleLeg = actFoot * 0.10;
      const shuffleFoot = actFoot * 0.28;
      // A panel stroll, not a march: the recorded stride
      // scissored too wide for the small centre stage.
      // Sitting is uneven between sides, and lying blends
      // into the sleep style's drawn-up knees.
      let thighLZ = swing * 0.42 + 1.32 * s.sit
        + stanceL + kneeSway + lieScissor
        + (actLeft ? shuffleLeg : 0);
      let thighRZ = swing * 0.42 - 1.32 * s.sit
        - stanceR - kneeSway - lieScissor
        - (actLeft ? 0 : shuffleLeg);
      let kneeLZ = -kneeL - 1.30 * s.sit
        - kneeSoftL - shinSwayL
        - (actLeft ? actFoot * 0.16 : 0);
      let kneeRZ = kneeR + 1.30 * s.sit
        + kneeSoftR + shinSwayR
        + (actLeft ? 0 : actFoot * 0.16);
      let footLZ = footL + 0.10 * s.sit
        + 0.30 * stretchK - 0.18 * crouch - footTap * 0.22
        - toeTap * 0.16 - (actLeft ? shuffleFoot : 0)
        - physio.grf * Math.max(0, -shift) * 0.05 * standK;
      let footRZ = -footR - 0.08 * s.sit
        - 0.30 * stretchK + 0.18 * crouch
        + footTapR * 0.22
        + (actLeft ? 0 : shuffleFoot)
        + physio.grf * Math.max(0, shift) * 0.05 * standK;
      thighLZ += styleOff('thighLZ');
      thighRZ += styleOff('thighRZ');
      kneeLZ -= styleOff('kneeL') + sceneOff('kneeL');
      kneeRZ += styleOff('kneeR') + sceneOff('kneeR');
      footLZ += styleOff('footL');
      footRZ += styleOff('footR');
      if (lieK > 0.001) {
        thighLZ = lerp(thighLZ, sleepPose.thighL + lieScissor, lieK);
        thighRZ = lerp(thighRZ, -sleepPose.thighR - lieScissor, lieK);
        kneeLZ = lerp(kneeLZ, -sleepPose.kneeL - stir * 0.10, lieK);
        kneeRZ = lerp(kneeRZ, sleepPose.kneeR + stir * 0.08, lieK);
        footLZ = lerp(footLZ, sleepPose.footL, lieK);
        footRZ = lerp(footRZ, -sleepPose.footR, lieK);
      }
      setAnim('UpperLeg.L', null,
        [wob(31.5, 0.4) * 0.012 * loose + styleOff('thighLX'),
          styleOff('thighYL'), thighLZ], null);
      setAnim('UpperLeg.R', null,
        [wob(32.7, 0.38) * 0.012 * loose + styleOff('thighRX'),
          styleOff('thighYR'), thighRZ], null);
      setAnim('LowerLeg.L', null, [0, 0, kneeLZ], null);
      setAnim('LowerLeg.R', null, [0, 0, kneeRZ], null);
      setAnim('Foot.L', null,
        [Math.sin(p) * 0.05 * mb + shift * 0.02
          + wob(33.9, 0.60) * 0.035 * loose,
          0.10 * standK + wob(35.1, 0.5) * 0.03 * loose
            + styleOff('footYL') + sceneOff('footYL'),
          footLZ], null);
      setAnim('Foot.R', null,
        [-Math.sin(p) * 0.05 * mb - shift * 0.02
          + wob(36.3, 0.56) * 0.035 * loose,
          -0.10 * standK + wob(37.5, 0.47) * 0.03 * loose
            + styleOff('footYR') + sceneOff('footYR'),
          footRZ], null);

      // Chest soft tissue lags its base (breath + root
      // acceleration) on a damped spring.
      {
        const steps = Math.max(1, Math.ceil(dt / 0.033));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          s.chestLagV += ((breath - s.chestLag) * 26
            - s.chestLagV * 6.5
            - rootAccelX * 0.4) * h;
          s.chestLag += s.chestLagV * h;
        }
        s.chestLag = clamp(s.chestLag, -1.4, 1.4);
      }
      // Hips yaw/roll with the stride; chest counter-rotates
      // and the head stabilises against both.
      setAnim('Hips',
        [-(physio.pelvisX - physio.comX) / 1.4, 0, 0],
        [0.10 * s.sit + sleepPose.hipsX * lieK + styleOff('hipsX')
          + 0.05 * mb + 0.10 * s.sitVel,
          swing * 0.08,
          Math.sin(p) * 0.060 * mb + physio.pelvisTilt
            + Math.sin(s.t * 0.6) * 0.010
            + wob(44.7, 0.5) * 0.010 * loose
            + styleOff('hipsZ') + sceneOff('hipsZ')], null);
      // Sagittal trunk bend is distributed over segments
      // with weights (lumbar capped against over-arching,
      // excess moves to the ribcage) instead of hinging at
      // one joint; lying keeps its authored curl.
      const trunkBend = felisSpineBend(
        styleOff('spineX') + sceneOff('spineX')
        + styleOff('chestX') + sceneOff('chestX')
        + tzBelly * 0.05 + (motionEnv?.bend ?? 0)
        + (s.listening ? 0.10 : 0)
        - 0.22 * stretchK + 0.07 * mb
        + 0.11 * s.moveVel + 0.30 * s.sitVel
        + 0.18 * s.lieVel);
      const bendK = 1 - lieK;
      setAnim('Spine', null,
        [0.10 * s.sit + sleepPose.spineX * lieK
          + trunkBend.spine * bendK
          + tzNeck * 0.03 + tzSide * 0.02
          + breath * 0.010 * (breathAmp + sigh)
          + 0.10 * crouch,
          -swing * 0.04 - tickleSide * (tzArmpit + tzSide) * 0.05,
          physio.roll.spine + stretchBend * 0.6
            - tickleSide * tickleK * 0.045
            + styleOff('spineZ')], null);
      setAnim('Chest', null,
        [0.08 * s.sit + sleepPose.chestX * lieK
          + trunkBend.chest * bendK
          + nodPulse * 0.035
          + (s.talking
            ? Math.sin(s.t * 5.2) * 0.022 * s.talkEnergy : 0)
          + breath * 0.016 * (breathAmp + sigh)
          + 0.12 * crouch,
          s.gazeX * 0.14 - swing * 0.08 - actLook * 0.10
            + panelSide * panelK * 0.16,
          s.tilt * 0.6 + physio.roll.chest + stretchBend
            + wob(45.9, 0.45) * 0.009 * loose
            - Math.sin(p) * 0.030 * mb + styleOff('chestZ')],
        [1 + s.chestLag * 0.014 * (breathAmp + sigh), 1,
          1 + s.chestLag * 0.024 * (breathAmp + sigh)]);
      setAnim('Neck', null,
        [s.gazeY * 0.10 + trunkBend.neck * bendK
          + sleepPose.neckX * lieK
          + tzNeck * 0.12 + tzHead * 0.05 + tzHand * 0.06
          - breath * 0.008 * (breathAmp + sigh)
          - 0.03 * mb - 0.06 * s.sitVel - stir * 0.08,
          s.headLagX * 0.16 - actLook * 0.18
            + panelSide * panelK * 0.14,
          physio.roll.neck + actTilt * 0.05
            + sleepPose.headZ * 0.4 * lieK], null);
      setAnim('Head', null,
        [s.headLagY * 0.28 + sleepPose.headX * lieK
          + styleOff('headX') + sceneOff('headX')
          - 0.26 * stretchK - actShrug * 0.06 - stir * 0.16
          + (s.talking
            ? Math.sin(s.t * 5.2 + 0.6) * 0.035 * s.talkEnergy : 0)
          + nodPulse * 0.055
          + Math.sin(s.t * 0.45) * 0.015
          + Math.sin(2 * p) * 0.012 * mb
          + panelK * 0.12 + (motionEnv?.head ?? 0)
          + tzHead * 0.10 + tzCheek * 0.05
          + tzNeck * 0.13 + tzEar * 0.03 + tzHand * 0.06
          - 0.04 * mb - 0.08 * s.sitVel - 0.05 * s.lieVel,
          s.headLagX * 0.52 - swing * 0.03 - actLook * 0.42
            + panelSide * panelK * 0.34
            + sceneOff('headY')
            - tickleSide * (tzCheek * 0.13 + tzEar * 0.08
              + tzHand * 0.04),
          -s.tilt * 1.5 + Math.sin(s.t * 0.45) * 0.02
            + actTilt * 0.16 + sleepPose.headZ * lieK
            + (s.listening ? 0.06 : 0)
            + (s.talking
              ? Math.sin(s.t * 1.7) * 0.035 * s.talkEnergy : 0)
            + physio.roll.head - Math.sin(p) * 0.020 * mb
            + styleOff('headZ') + sceneOff('headZ')
            + tickleSide * (tzHead * 0.15 + tzCheek * 0.13
              + tzEar * 0.08 + tzNeck * 0.05 + tzSide * 0.03
              + tzHand * 0.04)], null);
      // Ear twitch every few seconds, alternating sides;
      // tail sways with a stride bounce while walking,
      // slower and smaller while sleeping.
      const twitchCycle = s.t % 7;
      const twitch = !s.reduced && twitchCycle < 0.32
        ? Math.sin(twitchCycle / 0.32 * Math.PI) * 0.32 : 0;
      const twitchLeft = Math.floor(s.t / 7) % 2 === 0;
      const earLag = actShrug * 0.10
        + tzHead * 0.12 + tzCheek * 0.06;
      // Petting an ear makes that ear flick happily
      // (fast, small); the other only echoes a little.
      const earFlick = tzEar
        * Math.sin(s.tickleT * 26) * 0.30;
      const earNearLeft = tickleSide < 0;
      setAnim('Ear.L', null,
        [earLag, 0, (twitchLeft ? twitch : 0) + actShrug * 0.08
          + sceneOff('ear')
          + (earNearLeft ? earFlick : earFlick * 0.25)], null);
      setAnim('Ear.R', null,
        [earLag, 0, (twitchLeft ? 0 : -twitch) - actShrug * 0.08
          - sceneOff('ear')
          - (earNearLeft ? earFlick * 0.25 : earFlick)], null);
      // Hair strands on the spring above: each chain segment
      // takes a growing share toward the tip, with its own
      // phase, so tips trail roots like real hair instead
      // of the whole wig rotating as one piece. Side chains
      // mirror; front/back chains mostly pitch. On GPUs
      // without hair joints these rotations simply have no
      // skinned bone to move (strands ride the head).
      const HAIR_CHAINS = [
        ['Ahoge_001', 'Ahoge_002'],
        ['FrontHair_001', 'FrontHair_002', 'FrontHair_003'],
        ['Hair_01_001.L', 'Hair_01_003.L', 'Hair_01_005.L'],
        ['Hair_01_001.R', 'Hair_01_003.R', 'Hair_01_005.R'],
        ['Hair_02_001.L', 'Hair_02_002.L', 'Hair_02_003.L'],
        ['Hair_02_001.R', 'Hair_02_002.R', 'Hair_02_003.R'],
        ['Hair_03_001.L', 'Hair_03_002.L', 'Hair_03_003.L'],
        ['Hair_03_001.R', 'Hair_03_002.R', 'Hair_03_003.R'],
        ['BackHair_001', 'BackHair_002', 'BackHair_003'],
      ];
      HAIR_CHAINS.forEach((chain, ci) => {
        const side = chain[0].endsWith('.L') ? 1
          : chain[0].endsWith('.R') ? -1 : 0;
        const front = chain[0].startsWith('Front') ? 1
          : chain[0].startsWith('Back') ? -1 : 0;
        chain.forEach((name, i) => {
          const u = (i + 1) / chain.length;
          const lag = Math.sin(s.t * 2.1 - u * 2.4 + ci * 1.37)
            * 0.016 * loose;
          setAnim(name, null, [
            (s.hairZ * (0.35 + 0.75 * u) * (front ? 1 : 0.7)
              + lag) * (front < 0 ? -1 : 1),
            s.hairX * 0.30 * u * (side || 1),
            s.hairX * (0.30 + 0.80 * u) * (side ? 1 : 0.55)
              + lag * 0.7,
          ], null);
        });
      });
      // The tail runs its own ten patterns, independent of
      // pose: curled up, stretched straight, hooked like a
      // question mark, wagging fast, dragging low... The
      // blended pattern sets lift/curl/tip-hook/sway, the
      // stride bounce and sleep wrap layer over it, and
      // sleep damps the sway whatever the pattern. Without
      // some sideways curl the tail would hang dead-straight
      // between her legs from the front; most patterns keep
      // a bias so it flows beside one leg, cat-like. Each
      // segment carries its own noise and the tip flicks
      // now and then, so it is never metronomic.
      const tailStyle = blendStyles(TAIL_STYLE_POSES, s.tailWeights);
      tailStyle.lift += sceneOff('tailLift')
        + tzTail * 0.30;
      tailStyle.curl += sceneOff('tailCurl');
      const tailAmp = tailStyle.swayAmp
        * (s.sleepy > 0.5 ? 0.35 : 1);
      const tailRate = tailStyle.swayRate
        * (s.sleepy > 0.5 ? 0.55 : 1);
      {
        const steps = Math.max(1, Math.ceil(dt / 0.033));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          s.tailAccelV += ((-rootAccelX * 0.05 - s.tailAccel) * 18
            - s.tailAccelV * 5.0) * h;
          s.tailAccel += s.tailAccelV * h;
        }
        s.tailAccel = clamp(s.tailAccel, -0.12, 0.12);
      }
      const tailBounce = Math.sin(2 * p - 0.8) * 0.07 * mb
        + s.tailAccel
        + wob(38.7, 1.1) * 0.025 * loose
        // Petting her tail: a happy wag rides the sway.
        + tzTail * Math.sin(s.tickleT * 11) * 0.10;
      const curlWander = wob(39.9, 0.30) * 0.11 * loose;
      const flick = Math.pow(
        Math.max(0, Math.sin(s.t * 0.53 + 1.2)), 10)
        * (s.sleepy > 0.5 ? 0.07 : 0.26)
        * tailStyle.flick * loose;
      // Asleep, the tail wraps around her curled body
      // instead of hanging straight behind her -- unless
      // the pattern is a stretched one, which keeps some
      // of its straightness (wrapScale).
      const tailWrap = sleepPose.tail * lieK * tailStyle.wrapScale;
      // Floor sitting: the tail curls along the floor
      // beside her instead of hanging through it.
      const floorSit = clamp((-styleOff('rootY') - 0.25) * 4, 0, 1)
        * s.sit * (1 - s.lie);
      // Per-segment shape. Measured tail axes: x bends the
      // tail sideways, y twists it (the bind tail curves
      // down her back, so twist is what swings the curve
      // out beside a leg -- that is the curl), and z
      // pitches it up (negative) or down/forward. Curl
      // tapers from base to tip, the tip hook concentrates
      // on the last segments, lift is shared along the
      // tail, and the sway wave travels outward.
      const TAIL_SEGS = ['Tail_001', 'Tail_002', 'Tail_003',
        'Tail_004', 'Tail_005'];
      TAIL_SEGS.forEach((name, i) => {
        const u = i / (TAIL_SEGS.length - 1); // 0 base .. 1 tip
        const curlK = 1 - 0.38 * u;
        const tipK = u * u;
        // Travelling wave with a longer phase lag and an
        // S-curve arch (base lifts, tip droops past it) so
        // even the stretched/high patterns bend like a
        // real tail instead of a tapered stick; each
        // segment also wanders on delayed noise.
        const sway = Math.sin(s.t * tailRate - u * 2.3) * tailAmp
          * (1 + tzTail * 0.9);
        const sway2 = Math.sin(s.t * tailRate * 0.57
          - u * 3.4 + 1.1) * tailAmp * 0.45;
        const arch = Math.sin(u * Math.PI) * 0.16
          * (0.4 + Math.abs(tailStyle.lift));
        // Segment rotations sum along the chain, so each
        // segment only carries a share of the sway/noise;
        // the old shares stacked into an excessive tip
        // vibration, worst in the excited-wag pattern.
        const target = [tailBounce * (1 - 0.12 * i)
              + sway * (0.20 + 0.55 * u) + sway2 * 0.70 * u
              + wob(41.1 + i * 1.2, 0.55 + i * 0.05)
                * (0.028 + 0.009 * i) * loose,
            (tailStyle.curl + floorSit * 1.30) * 0.42 * curlK
              + tailStyle.tip * 0.60 * tipK
              + curlWander * curlK + tailWrap * curlK
              + sway * 0.30 + sway2 * 0.20
              + wob(47.3 + i * 1.7, 0.45) * 0.035 * loose
              + flick * tipK,
            -(tailStyle.lift + floorSit * 2.30) * 0.34 * (1 - 0.45 * u)
              - arch + u * u * 0.22
              - tailStyle.tip * 0.38 * tipK
              - flick * 0.35 * tipK];
        // Low-pass the segment rotations so frame-time
        // jitter and the sharper noise components cannot
        // make the tail buzz; the slow sway passes through.
        if (!s.tailLag) s.tailLag = TAIL_SEGS.map(() => null);
        const lag = s.tailLag[i];
        if (!lag) {
          s.tailLag[i] = [...target];
        } else {
          const k = 1 - Math.exp(-13 * dt);
          for (let j = 0; j < 3; j++) {
            lag[j] += (target[j] - lag[j]) * k;
          }
        }
        setAnim(name, null, s.tailLag[i], null);
      });
      return;
    }
    const breathe = Math.sin(s.t * 1.15) * 0.006;
    const walkBob = s.moving
      ? Math.abs(Math.sin(s.walkPhase))
        * 0.022 * Math.min(1.7, s.moveSpeed) : 0;
    const rootY = -0.30 * s.sit - 0.72 * s.lie + walkBob;
    setAnim('root', [0, rootY, 0],
      [-Math.PI / 2 * 0.94 * s.lie, s.yaw, Math.sin(s.t * 0.6) * 0.012],
      [1, 1 + breathe, 1]);
    setAnim('torso', null,
      [0.10 * s.sit + (s.listening ? 0.16 : 0)
        + (s.talking ? Math.sin(s.t * 5.2) * 0.03 : 0),
        s.gazeX * 0.18, s.tilt], null);
    setAnim('hips', null, [0.06 * s.sit, 0, 0],
      [1 + 0.16 * s.sit, 1 - 0.10 * s.sit, 1 + 0.16 * s.sit]);
    setAnim('head', null,
      [-s.gazeY * 0.34 + 0.16 * s.sleepy
        + (s.talking ? Math.sin(s.t * 5.2 + 0.6) * 0.045 : 0),
        s.gazeX * 0.55, s.tilt * 1.6 + Math.sin(s.t * 0.45) * 0.02], null);

    const swing = s.moving ? Math.sin(s.walkPhase) * 0.55 : 0;
    const idleArm = Math.sin(s.t * 1.15) * 0.035;
    let armLX = swing + idleArm + 0.25 * s.sit;
    let armRX = -swing - idleArm + 0.25 * s.sit;
    let armLZ = 0.10 + 0.25 * s.lie;
    let armRZ = -0.10 - 0.25 * s.lie;
    let foreLX = -0.18 - 0.35 * s.sit;
    let foreRX = -0.18 - 0.35 * s.sit;
    if (s.gesture === 'wave' && s.gestureT < 2.4) {
      const k = Math.min(1, s.gestureT * 4, (2.4 - s.gestureT) * 3);
      armRZ = lerp(armRZ, -2.55, k);
      foreRX = lerp(foreRX, -0.25 + Math.sin(s.t * 9) * 0.45, k);
    }
    if (s.gesture === 'stretch' && s.gestureT < 2.2) {
      const k = Math.sin(Math.min(1, s.gestureT / 2.2) * Math.PI);
      armLZ = lerp(armLZ, 2.75, k);
      armRZ = lerp(armRZ, -2.75, k);
      foreLX = lerp(foreLX, -0.1, k);
      foreRX = lerp(foreRX, -0.1, k);
    }
    if (s.listening) { foreLX = -0.85; foreRX = -0.85; }
    setAnim('armL', null, [armLX, 0, armLZ], null);
    setAnim('armR', null, [armRX, 0, armRZ], null);
    setAnim('foreL', null, [foreLX, 0, 0.06], null);
    setAnim('foreR', null, [foreRX, 0, -0.06], null);

    const legSwing = s.moving ? Math.sin(s.walkPhase) * 0.6 : 0;
    setAnim('legL', null, [-legSwing - 1.45 * s.sit + 0.05 * s.lie, 0, 0.03], null);
    setAnim('legR', null, [legSwing - 1.45 * s.sit - 0.03 * s.lie, 0, -0.03], null);
    setAnim('shinL', null,
      [Math.max(0, -Math.sin(s.walkPhase)) * 0.7 * (s.moving ? 1 : 0)
        + 1.42 * s.sit + 0.10 * s.sleepy, 0, 0], null);
    setAnim('shinR', null,
      [Math.max(0, Math.sin(s.walkPhase)) * 0.7 * (s.moving ? 1 : 0)
        + 1.42 * s.sit + 0.16 * s.sleepy, 0, 0], null);

    for (const side of ['L', 'R']) {
      setAnim('lid' + side, null, null,
        [1, 0.06 + blink * 0.94, 1]);
    }
    const mouthOpen = clamp(s.mouth, 0, 1);
    setAnim('mouth', null, null,
      [0.55 + mouthOpen * 0.7, 0.25 + mouthOpen * 1.5, 1]);
  }

  // Soft contact shadow: an ellipse fan on the stage
  // floor, drawn with the same program (unskinned, flat
  // dark colour). Without it she floated -- the 2D figure
  // always had a ground shadow, the 3D one never did,
  // which is most of the chair-sit floating feel.
  const shadowGeo = (() => {
    const seg = 28;
    const pos = [0, 0, 0];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      pos.push(Math.cos(a), 0, Math.sin(a));
      if (i < seg) idx.push(0, i + 1, i + 2);
    }
    const verts = pos.length / 3;
    const mk = (data, itemSize) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { buf, itemSize };
    };
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(idx), gl.STATIC_DRAW);
    return {
      pos: mk(new Float32Array(pos), 3),
      norm: mk(new Float32Array(
        Array.from({ length: verts * 3 }, (_, i) => i % 3 === 1 ? 1 : 0)), 3),
      uv: mk(new Float32Array(verts * 2), 2),
      joint: mk(new Float32Array(verts * 4), 4),
      weight: mk(new Float32Array(verts * 4), 4),
      blink: mk(new Float32Array(verts * 3), 3),
      mouth: mk(new Float32Array(verts * 3), 3),
      smile: mk(new Float32Array(verts * 3), 3),
      bust: mk(new Float32Array(verts * 3), 3),
      exprJoy: mk(new Float32Array(verts * 3), 3),
      exprAlert: mk(new Float32Array(verts * 3), 3),
      color: mk(new Float32Array(verts * 3).fill(1), 3),
      idx: idxBuf, count: idx.length,
    };
  })();

  // Keep the backing store matched to the displayed size
  // (the canvas starts display:none, so clientWidth is 0
  // until the stage reveals her; checking here covers
  // reveal, window resizes and quality step-downs alike).
  function resizeCanvas() {
    const size = felisRenderSize(canvas.clientWidth,
      canvas.clientHeight, window.devicePixelRatio,
      s.renderQuality);
    if (canvas.width !== size.width
        || canvas.height !== size.height) {
      canvas.width = size.width;
      canvas.height = size.height;
    }
  }

  function draw() {
    resizeCanvas();
    const w = canvas.width;
    const h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const aspect = w / h;
    // Thigh-up framing; sitting eases the centre down so
    // she stays large. She always faces the panel.
    const camCenterY = lerp(FELIS_CAMERA.standCenterY,
      FELIS_CAMERA.sitCenterY, s.sit);
    const camDist = lerp(FELIS_CAMERA.standDist,
      FELIS_CAMERA.sitDist, s.sit);
    const camY = camCenterY + Math.sin(s.pitch) * camDist;
    const camZ = Math.cos(s.pitch) * camDist;
    const view = multiply(
      compose([0, 0, 0], quatEuler(s.pitch, 0, 0), [1, 1, 1]),
      compose([0, -camY, -camZ], [0, 0, 0, 1], [1, 1, 1]));
    const proj = perspective(0.52, aspect, 0.1, 20);
    const vp = multiply(proj, view);

    // Animated joint worlds from the base skeleton, by
    // jointNames slot. Each layer (base body, outfit)
    // uploads world * its own inverse-bind matrices, so
    // cloth skinned in the same bind space follows the
    // exact same pose even if its GLB carries only a
    // subset of the joints.
    let jointWorlds = null;
    let uploadedSkin = null;
    const uploadJoints = (skin) => {
      if (!skin || !jointWorlds || uploadedSkin === skin) return;
      const jointData = new Float32Array(jointNames.length * 16);
      skin.nodes.forEach((nodeIndex, i) => {
        const slot = skin.slots[i];
        if (!jointWorlds[slot]) return;
        jointData.set(multiply(jointWorlds[slot],
          skin.inverseBind[i]), slot * 16);
      });
      gl.uniformMatrix4fv(loc.uJoints, false, jointData);
      uploadedSkin = skin;
    };
    if (model.skin) {
      const worlds = new Map();
      const worldOf = (node) => {
        if (!worlds.has(node)) {
          const local = compose(
            [node.t[0] + node.animT[0], node.t[1] + node.animT[1],
              node.t[2] + node.animT[2]],
            quatMul(node.q, node.animQ),
            [node.s[0] * node.animS[0], node.s[1] * node.animS[1],
              node.s[2] * node.animS[2]]);
          worlds.set(node, node.parent
            ? multiply(worldOf(node.parent), local) : local);
        }
        return worlds.get(node);
      };
      jointWorlds = new Array(jointNames.length).fill(null);
      model.skin.nodes.forEach((nodeIndex, i) => {
        jointWorlds[model.skin.slots[i]] =
          worldOf(model.nodes[nodeIndex]);
      });
      uploadJoints(model.skin);
    }
    // Contact shadow under her, widening as she sits or
    // lies, shrinking and fading as she hops.
    {
      const hopLift = clamp(s.rootY * 6, 0, 0.55);
      const rx = lerp(lerp(0.30, 0.40, s.sit), 0.64, s.lie)
        * (1 - hopLift * 0.35);
      const rz = lerp(lerp(0.18, 0.26, s.sit), 0.30, s.lie)
        * (1 - hopLift * 0.35);
      const cx = lerp(s.rootX, 0, s.lie);
      const shadowModel = compose([cx, 0.001, 0.02],
        [0, 0, 0, 1], [rx, 1, rz]);
      gl.uniform1f(loc.uOutlinePass, 0);
      gl.uniform1f(loc.uOutline, 0);
      gl.uniform1f(loc.uSkin, 0);
      gl.uniformMatrix4fv(loc.uModel, false, shadowModel);
      gl.uniformMatrix4fv(loc.uMvp, false, multiply(vp, shadowModel));
      gl.uniform3f(loc.uCam, 0, camY, camZ);
      gl.uniform1f(loc.uUseTex, 0);
      gl.uniform4fv(loc.uColor,
        [0.012, 0.008, 0.02, 0.22 * (1 - hopLift * 0.7)]);
      gl.uniform1f(loc.uAlphaTest, 0);
      gl.uniform4f(loc.uGloss, 0, 1, 0, 0);
      gl.uniform1f(loc.uHairBand, 0);
      gl.uniform1f(loc.uPinkGloss, 0);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      for (const [name, attr] of [['aPos', shadowGeo.pos],
        ['aNorm', shadowGeo.norm], ['aUv', shadowGeo.uv],
        ['aJoint', shadowGeo.joint], ['aWeight', shadowGeo.weight],
        ['aBlink', shadowGeo.blink], ['aMouth', shadowGeo.mouth],
        ['aSmile', shadowGeo.smile], ['aBust', shadowGeo.bust],
        ['aExprJoy', shadowGeo.exprJoy],
        ['aExprAlert', shadowGeo.exprAlert],
        ['aColor', shadowGeo.color]]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, attr.buf);
        gl.enableVertexAttribArray(loc[name]);
        gl.vertexAttribPointer(loc[name], attr.itemSize,
          gl.FLOAT, false, 0, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shadowGeo.idx);
      gl.drawElements(gl.TRIANGLES, shadowGeo.count,
        gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
    }
    // Outfit worn: bust morph back to original size so
    // the fitted clothes match; base body keeps the
    // enlarged bust. Eased so switching is smooth.
    s.bustK = (s.bustK || 0)
      + ((outfitId ? 1 : 0) - (s.bustK || 0)) * 0.15;
    gl.uniform1f(loc.uBust, s.bustK);
    gl.uniform1f(loc.uBlink, s.blinkVal || 0);
    gl.uniform1f(loc.uMouth, clamp(s.mouth, 0, 1));
    // Negative smile (pout) compressed 0.5x.
    gl.uniform1f(loc.uSmile,
      s.smile >= 0 ? s.smile : s.smile * 0.5);
    gl.uniform1f(loc.uExprJoy, clamp(s.exprJoy, -1, 1.4));
    gl.uniform1f(loc.uExprAlert, clamp(s.exprAlert, -1.2, 1.4));
    for (const pass of [1, 0]) {
      gl.uniform1f(loc.uOutlinePass, pass);
      gl.uniform1f(loc.uOutline,
        pass ? FELIS_OUTLINE.width : 0);
      if (pass) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
      } else {
        gl.disable(gl.CULL_FACE);
      }
      for (const item of visibleItems) {
        if (item.hidden) continue;
        if (pass && !item.outline) continue;
        // Base body first, outfit over it; swap the joint
        // matrices when the layer changes.
        uploadJoints(item.skin);
        gl.depthMask(!(item.material.alphaBlend && !pass));
        let world = nodeWorld(item.node);
        if (imported) {
          // Whole-figure placement (sit drops, lie/sleep tip
          // back, yaw follows walk/turns); limbs, head, ears
          // and tail move on the real bones via skinning.
          const hop = 0; // rootY carries hop/walk CoM motion
          // Lying/sleeping rolls her sideways like the 2D
          // figure (head left, feet right). The curled body
          // is placed in the middle of the stage at a scale
          // that fits its compact length; the old placement
          // left a stiff plank along the bottom edge, and
          // sitting dropped her feet out of frame. A pre-roll
          // yaw (lieTurn) turns her front partly upward so
          // the fetal curl reads in silhouette.
          const sitScale = 1 - 0.08 * s.sit;
          const lieScale = lerp(sitScale, s.sleepScale, s.lie);
          const rootPose = compose(
            [lerp(s.rootX, s.sleepRootX, s.lie),
              lerp(-0.20 * s.sit + s.rootY, s.sleepRootY, s.lie), 0],
            quatMul(quatAxis(1, 0, 0, s.liePitch),
              quatMul(quatAxis(0, 0, 1, s.lieRoll * s.lie + s.tilt),
                quatAxis(0, 1, 0, s.yaw + s.lieTurn))),
            [lieScale,
              lieScale * (1 + Math.sin(s.t * 1.15) * 0.006),
              lieScale]);
          world = item.skinned
            ? multiply(rootPose, normalizeMat)
            : multiply(rootPose, multiply(normalizeMat, world));
        }
        gl.uniform1f(loc.uSkin, item.skinned ? 1 : 0);
        gl.uniformMatrix4fv(loc.uModel, false, world);
        gl.uniformMatrix4fv(loc.uMvp, false, multiply(vp, world));
        gl.uniform3f(loc.uCam, 0, camY, camZ);
        const tex = item.tex || null;
        gl.uniform1f(loc.uUseTex, tex ? 1 : 0);
        if (tex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(loc.uTex, 0);
        }
        gl.uniform4fv(loc.uColor, item.material.color);
        gl.uniform1f(loc.uAlphaTest, item.material.alphaTest
          ? (item.material.alphaCutoff ?? 0.5) : 0);
        const gloss = item.material.gloss || glossOfMaterial('');
        gl.uniform4f(loc.uGloss, gloss[0], gloss[1], gloss[2], gloss[3]);
        gl.uniform1f(loc.uHairBand, gloss[4]);
        gl.uniform1f(loc.uPinkGloss,
          pass ? 0 : (gloss[5] || 0));
        gl.uniform1f(loc.uBlush,
          item.face && !pass ? clamp(s.blush, 0, 1) : 0);
        for (const [name, attr] of [['aPos', item.pos], ['aNorm', item.norm],
          ['aUv', item.uv], ['aJoint', item.joint],
          ['aWeight', item.weight], ['aBlink', item.blink],
          ['aMouth', item.mouth], ['aSmile', item.smile],
          ['aBust', item.bust], ['aExprJoy', item.exprJoy],
          ['aExprAlert', item.exprAlert],
          ['aColor', item.color]]) {
          gl.bindBuffer(gl.ARRAY_BUFFER, attr.buf);
          gl.enableVertexAttribArray(loc[name]);
          gl.vertexAttribPointer(loc[name], attr.itemSize, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.idx);
        gl.drawElements(gl.TRIANGLES, item.count, item.indexType, 0);
      }
    }
    gl.depthMask(true);
  }

  function step(now) {
    if (!s.enabled) return;
    s.raf = requestAnimationFrame(step);
    if (document.hidden) { s.last = now; return; }
    if (now - s.last < 1000 / 30) return;
    // Adaptive quality: if frames keep missing the 30fps
    // budget by a wide margin, step the render scale down
    // (2x -> 1.7x -> 1.45x -> 1.2x -> 1x) instead of
    // stuttering; a resident panel must stay smooth.
    if (now - s.last > 55 && s.renderQuality > 0.5) {
      if (++s.slowFrames >= 45) {
        s.slowFrames = 0;
        s.renderQuality = Math.max(0.5, s.renderQuality * 0.85);
      }
    } else if (s.slowFrames > 0) {
      s.slowFrames -= 1;
    }
    const dt = Math.min(0.1, (now - s.last) / 1000 || 0.033);
    s.last = now;
    s.t += dt;
    pose(dt);
    draw();
  }
  function start() {
    if (!s.raf && s.enabled && !s.reduced) {
      s.last = performance.now();
      s.raf = requestAnimationFrame(step);
    }
  }
  pose(0.033);
  draw();

  return {
    setEnabled(enabled) {
      s.enabled = enabled;
      if (enabled) { start(); draw(); }
      else if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
    },
    setReduced(reduced) {
      s.reduced = reduced;
      if (s.enabled) { start(); pose(0.033); draw(); }
    },
    setMouth(level) {
      s.mouthTarget = clamp(level, 0, 1);
      if (s.reduced) { s.mouth = FELIS_MOUTH_BASE
        + s.mouthTarget * (1 - FELIS_MOUTH_BASE); pose(0.033); draw(); }
    },
    blink() {
      if (s.reduced) return;
      s.blinkPhase = 0;
      s.doubleBlink = Math.random() < 0.18;
    },
    gaze(x, y = 0, tilt = 0) {
      s.gazeTX = clamp(x, -1, 1);
      s.gazeTY = clamp(y, -1, 1);
      s.tiltT = clamp(tilt, -0.12, 0.12);
      if (s.reduced) {
        s.gazeX = s.gazeTX; s.gazeY = s.gazeTY; s.tilt = s.tiltT;
        pose(0.033); draw();
      }
    },
    // Walk/run across the panel (2026-12-23 tablet <->
    // TV-box linkage): dir -1 left / +1 right / 0 stop,
    // speed 1 = walk, ~2 = run back when called.
    setMoving(dir = 0, speed = 1) {
      s.moving = dir ? 1 : 0;
      if (dir) s.moveDir = dir < 0 ? -1 : 1;
      s.moveSpeed = Math.min(2.4, Math.max(0.4, speed || 1));
    },
    setPose(name) {
      // Standing only (2026-12-23); sit/sleep machinery
      // stays in the renderer but is no longer driven.
      name = 'stand';
      const wasLying = s.pose === 'lie' || s.pose === 'sleep';
      s.pose = name;
      s.sitT = name === 'sit' ? 1 : 0;
      s.lieT = name === 'lie' || name === 'sleep' ? 1 : 0;
      s.sleepyT = name === 'sleep' ? 1 : 0;
      if ((name === 'lie' || name === 'sleep') && !wasLying) {
        // Each time she lies down she settles into one of
        // the ten lying or sleeping variations.
        pickStyle(name, true);
        s.nextLieShiftAt = s.t + 40 + Math.random() * 30;
        s.nextSleepShiftAt = s.t + 55 + Math.random() * 30;
        s.sleepStirT = 9;
      } else if (name === 'sleep' && wasLying) {
        pickStyle('sleep', true);
        s.nextSleepShiftAt = s.t + 55 + Math.random() * 30;
      } else if (name === 'stand' || name === 'sit') {
        // A fresh stance each time she stands or sits; the
        // weights crossfade so the change is a drift, not
        // a snap.
        pickStyle(name, false);
        if (name === 'stand') {
          s.nextStandShiftAt = s.t + 24 + Math.random() * 22;
        } else {
          s.nextSitShiftAt = s.t + 34 + Math.random() * 26;
        }
      }
      if (s.reduced) {
        s.sit = s.sitT; s.lie = s.lieT; s.sleepy = s.sleepyT;
        pose(0.033); draw();
      }
    },
    // Outfit layer: dress / maid / sailor / miko, or null
    // (also '' / 'base') for the base body. Lazy-loads and
    // caches the outfit GLB; resolves true when the pick
    // is on her, false for an unknown id, a failed load
    // (current figure kept), or a pick superseded by a
    // newer one while loading.
    async setOutfit(id) {
      const next = normalizeFelisOutfit(id);
      if (next === undefined) return false;
      const seq = ++outfitSeq;
      if (next === outfitId) return true;
      if (!next) {
        outfitId = null;
        outfitItems = [];
        visibleItems = drawItems;
        draw();
        return true;
      }
      const items = await loadOutfit(next);
      if (seq !== outfitSeq) return false;
      if (!items) return false;
      outfitId = next;
      outfitItems = items;
      visibleItems = [...drawItems, ...outfitItems];
      draw();
      return true;
    },
    getOutfit() { return outfitId; },
    gesture(name, side = 1) {
      if (s.reduced || !FELIS3D_GESTURES.includes(name)) return;
      s.gesture = name;
      s.gestureT = 0;
      s.gestureSide = side < 0 ? -1 : 1;
      // Gestures face the panel (she never turns away).
      s.yawTarget = 0;
      s.pitchTarget = 0;
    },
    setTalking(talking) { s.talking = talking; },
    // Play one of the ten saved poses for a scene (joy,
    // anger, sorrow, pleasure, greeting, listening,
    // explaining, surprised, shy, thinking, sleepy,
    // worried): crossfades in, holds, melts away. A fresh
    // pose is picked each time, never the same twice in a
    // row for that scene. `index` forces one (verification).
    setScene(name, holdSeconds = 7, index = null) {
      const table = SCENE_POSE_TABLES[name];
      if (!table) return;
      let next = index ?? (s.reduced ? 0
        : Math.floor(Math.random() * table.poses.length));
      if (index === null && !s.reduced
          && next === s.sceneLast[name]) {
        next = (next + 1) % table.poses.length;
      }
      s.scene = name;
      s.sceneIndex = next;
      s.sceneLast[name] = next;
      s.sceneUntil = s.t + holdSeconds;
      if (s.reduced) { s.sceneK = 1; pose(0.033); draw(); }
    },
    clearScene() { s.sceneUntil = 0; },
    setListening(listening) { s.listening = listening; },
    // Tap tickle: zone is head/cheek/armpit/belly/side,
    // side -1 viewer-left / +1 viewer-right. Replaces the
    // old tap hop entirely -- she wriggles and grins in
    // place instead of bouncing.
    tickle(zone = 'side', side = 1, age = 0) {
      if (s.reduced) return;
      s.tickleZone = FELIS_TICKLE_ZONES.includes(zone)
        ? zone : 'side';
      s.tickleSide = side < 0 ? -1 : 1;
      s.tickleT = Math.max(0, age);
      if (age > 0) { pose(0.001); draw(); }
    },
    // Verification hook: pin the hair spring (side, front)
    // and draw one frame, for strand-sway photography.
    setHairSway(x, z) {
      s.hairX = clamp(x, -0.3, 0.3);
      s.hairZ = clamp(z, -0.3, 0.3);
      s.hairXV = 0;
      s.hairZV = 0;
      pose(0.001);
      s.hairX = clamp(x, -0.3, 0.3);
      s.hairZ = clamp(z, -0.3, 0.3);
      draw();
    },
    consumeDrag() {
      const moved = s.dragMoved;
      s.dragMoved = false;
      return moved;
    },
    // Verification hook: force one pose variation.
    setStyle(name, index) {
      const table = STYLE_TABLES[name];
      if (!table || index < 0 || index >= table.length) return;
      s[`${name}Style`] = index;
      s[`${name}Weights`] = table.map((_, i) => (i === index ? 1 : 0));
      s[`${name}WeightTargets`] = [...s[`${name}Weights`]];
    },
    // Verification hook: pin the smile morph (0 flat,
    // 0.5 resting, 1 full, negative pout); null releases
    // it back to the scene/sleep/talk drive.
    setSmile(value) {
      s.smileOverride = value === null || value === undefined
        ? null : clamp(value, -1, 1.05);
      if (s.smileOverride !== null) s.smile = s.smileOverride;
      pose(0.001);
      draw();
    },
    // Pin an expression preset (joy / shy / ecstasy /
    // surprised / thinking / worried / sleepy / anger /
    // sorrow / pleasure / neutral); null releases it back
    // to scene/idle/pet/talk drive.
    setExpression(name) {
      const preset = FELIS_EXPRESSIONS[name];
      s.exprOverride = preset || null;
      if (preset) {
        s.smileOverride = preset.smile;
        s.smile = preset.smile;
      } else {
        s.smileOverride = null;
      }
      pose(0.001);
      draw();
      return Boolean(preset);
    },
    // Verification hook: force a view angle and draw one frame.
    setView(yaw, pitch) {
      s.orbitYaw = yaw;
      s.orbitPitch = pitch;
      s.orbitYawTarget = null;
      s.orbitPitchTarget = null;
      s.yaw = yaw;
      s.pitch = pitch;
      pose(0.001);
      s.yaw = yaw;
      s.pitch = pitch;
      draw();
    },
  };
}
