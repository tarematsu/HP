// Illustration-based 3D Felis for the HomePanel Web panel.
//
// The model (public/felis/felis3d.glb) is modelled in Blender
// (scripts/build-felis3d.py) from the turnaround sprites: the
// illustration's proportions and colours, with face/hair/dress
// textures cropped from the illustration itself, so she holds up
// from the front, side, back, above and below. This module is a
// small self-contained WebGL1 renderer -- toon-step shading plus
// an inverted-hull outline to keep the illustration look, no
// library -- and a minimal GLB reader for the subset the build
// script exports (named node hierarchy, indexed triangles,
// base-colour textures/factors). It is lazy-imported by felis.js
// only when the user picks the 3D figure in settings, and the
// GLB is fetched once from the same origin; D1 reads/writes do
// not grow. Behaviour mirrors felis2d.js: felis.js drives the
// same state API (poses stand/sit/lie/sleep, stretch/wave,
// blink, gaze, mouth, walk swing, hop), and dragging her orbits
// the view so every angle can be checked by hand.

export const FELIS3D_MODEL = '/felis/felis3d.glb';
// BOOTH "Felis" (Ryuku Labo, item 5385176) base, bundled with
// the panel: its VN3 licence (ver.20250426) explicitly permits
// modification, redistribution of modified data, and embedding
// in software. scripts/convert-booth-felis.py keeps the FBX
// armature, skin weights and blink/mouth morphs, and
// scripts/build-felis-booth.py shapes the bust, repaints the
// outfit as a maid dress, adds 3D maid parts (headdress,
// apron panel, frills, bows, cuffs) skinned to the bones,
// and flattens textures to soft anime cel bands.
// Base body and outfits are separate GLBs sharing one
// skeleton (scripts/split-felis-outfits.py): the renderer
// loads felis-base.glb plus one outfit GLB and skins outfit
// meshes with the base model's animated bones, matching
// joints by name, so outfits swap without touching the body.
// Bundled outfits live in FELIS_OUTFIT_MODELS; outfits whose
// licence forbids redistribution (e.g. the VRoid dirndl pack,
// built by scripts/build-dirndl-outfit.py) are never bundled
// -- the panel loads those GLBs from the device's own storage
// via setOutfit(arrayBuffer). An outfit GLB may carry empty
// `hideBase:<nodeName>` marker nodes to hide base meshes it
// replaces (e.g. the base underwear under a simple outfit),
// so the two do not layer or z-fight. This renderer skins her on the
// GPU and drives the real bones (walk, poses, wave, stretch,
// head/ears/tail, blink and mouth morphs); toon-step shading
// with a lavender shadow tint, rim light and an inverted-hull
// outline stand in for lilToon. Hair and cat-ear materials
// are tinted gold so she matches Felis's blonde illustration.
export const FELIS_BASE_MODEL = '/felis/felis-base.glb';
export const FELIS_OUTFIT_MODELS = {
  maid: '/felis/felis-outfit-maid.glb',
};
export const FELIS_OUTFITS = ['maid', 'dirndl'];
export const FELIS_GOLD_TINT = [1.0, 0.76, 0.32, 1];
export const isHairOrEarMaterial = (name) =>
  /hair|(?<![a-z])ears?(?![a-z])|kami|mimi|nekomimi/i.test(name || '');
export const FELIS3D_POSES = ['stand', 'sit', 'lie', 'sleep'];
// Bones the panel actually animates. Skin weights pointing
// at finer bones (fingers, hair strands, toes...) are
// remapped to their nearest animated ancestor at load, so
// 24 joint matrices fit a WebGL1 uniform array.
export const FELIS_BOOTH_JOINTS = [
  'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Ear.L', 'Ear.R',
  'Shoulder.L', 'UpperArm.L', 'LowerArm.L', 'Hand.L',
  'Shoulder.R', 'UpperArm.R', 'LowerArm.R', 'Hand.R',
  'UpperLeg.L', 'LowerLeg.L', 'Foot.L',
  'UpperLeg.R', 'LowerLeg.R', 'Foot.R',
  'Tail_001', 'Tail_003', 'Tail_005',
];
export const FELIS3D_GESTURES = ['stretch', 'wave'];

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
function parseGlb(buffer) {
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
      const values = new Float32Array(bin.buffer,
        bin.byteOffset + (valView.byteOffset || 0),
        sparse.count * n);
      for (let i = 0; i < sparse.count; i++) {
        for (let k = 0; k < n; k++) {
          out[indices[i] * n + k] = values[i * n + k];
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
    const essential = FELIS_BOOTH_JOINTS
      .map((name) => (json.nodes || [])
        .findIndex((node) => node.name === name))
      .filter((i) => i >= 0);
    const essentialIndex = new Map(essential.map((node, i) => [node, i]));
    const remap = joints.map((node) => {
      let cur = node;
      while (!essentialIndex.has(cur) && parentOf.has(cur)) {
        cur = parentOf.get(cur);
      }
      return essentialIndex.get(cur) ?? 0;
    });
    const ibmAcc = json.accessors[json.skins[0].inverseBindMatrices];
    const ibmView = json.bufferViews[ibmAcc.bufferView];
    const ibmAll = new Float32Array(bin.buffer,
      bin.byteOffset + (ibmView.byteOffset || 0)
      + (ibmAcc.byteOffset || 0), ibmAcc.count * 16);
    const jointOfNode = new Map(joints.map((node, i) => [node, i]));
    skin = {
      nodes: essential,
      inverseBind: essential.map((node) => Array.from(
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
const VERT = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec2 aUv;
attribute vec4 aJoint; attribute vec4 aWeight;
attribute vec3 aBlink; attribute vec3 aMouth;
uniform mat4 uMvp; uniform mat4 uModel; uniform float uOutline;
uniform mat4 uJoints[24]; uniform float uSkin;
uniform float uBlink; uniform float uMouth;
varying vec3 vNorm; varying vec3 vWorld; varying vec2 vUv;
void main() {
  vec3 p = aPos + aBlink * uBlink + aMouth * uMouth;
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
  gl_Position = uMvp * vec4(p, 1.0);
}`;
const FRAG = `
precision mediump float;
uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex;
uniform vec3 uCam; uniform float uOutlinePass; uniform float uAlphaTest;
varying vec3 vNorm; varying vec3 vWorld; varying vec2 vUv;
void main() {
  if (uOutlinePass > 0.5) { gl_FragColor = vec4(0.30, 0.20, 0.16, 1.0); return; }
  vec4 base = uColor;
  if (uUseTex > 0.5) base *= texture2D(uTex, vUv);
  else base.rgb = pow(base.rgb, vec3(0.4545));
  if (uAlphaTest > 0.5 && base.a < 0.5) discard;
  // lilToon stand-in: half-lambert wrapped light, two cel
  // steps, shadows tinted lavender instead of grey, plus a
  // soft warm rim so hair and frills separate from the panel.
  vec3 n = normalize(vNorm);
  vec3 light = normalize(vec3(0.45, 0.8, 0.65));
  float diff = dot(n, light) * 0.5 + 0.5;
  float stepShade = diff > 0.68 ? 1.0 : diff > 0.42 ? 0.90 : 0.78;
  vec3 shadowTint = mix(vec3(0.84, 0.82, 0.98), vec3(1.0), stepShade);
  vec3 viewDir = normalize(uCam - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0) * 0.22;
  vec3 col = base.rgb * stepShade * shadowTint
    + rim * vec3(1.0, 0.92, 0.85);
  gl_FragColor = vec4(col, base.a);
}`;

const NO_OUTLINE = /^(faceShell|lid|mouth|headBase)/;

export async function createFelis3D(canvas, kind = 'illustration', options = {}) {
  const imported = kind === 'booth';
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true })
    || canvas.getContext('experimental-webgl');
  if (!gl) return null;
  let model;
  let outfitModel = null;
  try {
    const res = await fetch(imported ? FELIS_BASE_MODEL : FELIS3D_MODEL);
    if (!res.ok) return null;
    model = parseGlb(await res.arrayBuffer());
    if (imported) {
      const outfitBuffer = options.outfitBuffer
        || await (await fetch(FELIS_OUTFIT_MODELS.maid)).arrayBuffer();
      outfitModel = parseGlb(outfitBuffer);
    }
  } catch {
    return null;
  }
  const bitmaps = await Promise.all(model.images.map((p) => p.catch(() => null)));
  const outfitBitmaps = outfitModel
    ? await Promise.all(outfitModel.images.map((p) => p.catch(() => null)))
    : [];

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const loc = {};
  for (const name of ['aPos', 'aNorm', 'aUv', 'aJoint', 'aWeight',
    'aBlink', 'aMouth']) loc[name] = gl.getAttribLocation(prog, name);
  for (const name of ['uMvp', 'uModel', 'uOutline', 'uTex', 'uColor',
    'uUseTex', 'uCam', 'uOutlinePass', 'uAlphaTest', 'uSkin',
    'uBlink', 'uMouth']) loc[name] = gl.getUniformLocation(prog, name);
  loc.uJoints = gl.getUniformLocation(prog, 'uJoints[0]');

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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  });
  const textures = makeTextures(bitmaps);
  let outfitTextures = makeTextures(outfitBitmaps);

  // Upload every primitive once; draw list is flat with node refs.
  // Base and outfit are separate GLBs on the same skeleton:
  // outfit items skin with the base model's joint matrices
  // (parseGlb remaps joints by name into the same 24 slots).
  const drawItems = [];
  let outfitItems = [];
  const byName = new Map();
  const addItems = (source, sourceTextures, target, registerNames) => {
    const walk = (nodeIndex, parent) => {
      const node = source.nodes[nodeIndex];
      node.parent = parent;
      node.animT = [0, 0, 0];
      node.animQ = [0, 0, 0, 1];
      node.animS = [1, 1, 1];
      if (registerNames && node.name) byName.set(node.name, node);
      if (node.mesh !== undefined) {
        for (const prim of source.meshes[node.mesh]) {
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
            joint: mk(prim.joint || new Float32Array(verts * 4), 4),
            weight: mk(prim.weight || new Float32Array(verts * 4), 4),
            blink: mk(prim.blink || new Float32Array(verts * 3), 3),
            mouth: mk(prim.mouth || new Float32Array(verts * 3), 3),
            skinned: Boolean(prim.joint && prim.weight),
            idx,
            count: prim.index.length,
            indexType: prim.index instanceof Uint32Array
              ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
            material: prim.material,
            tex: prim.material.texture >= 0
              ? sourceTextures[prim.material.texture] : null,
            // Outline on both figures now (lilToon stand-in);
            // the illustration keeps its face-shell exceptions.
            outline: imported || !NO_OUTLINE.test(node.name),
          });
        }
      }
      for (const child of node.children) walk(child, node);
    };
    for (const rootIndex of source.roots) walk(rootIndex, null);
  };
  const applyOutfitVisibility = (source) => {
    const hidden = new Set((source?.nodes || [])
      .map((n) => n.name || '')
      .filter((name) => name.startsWith('hideBase:'))
      .map((name) => name.slice('hideBase:'.length)));
    for (const item of drawItems) {
      item.hidden = hidden.has(item.node.name);
    }
  };
  addItems(model, textures, drawItems, true);
  if (outfitModel) addItems(outfitModel, outfitTextures, outfitItems, false);
  applyOutfitVisibility(outfitModel);
  if (gl.getExtension('OES_element_index_uint') === null
      && [...drawItems, ...outfitItems].some((d) => d.indexType === gl.UNSIGNED_INT)) return null;

  // The BOOTH avatar arrives at its own scale/origin, skinned
  // in bind space (front -z; skinning turns her to face +z).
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
    mouth: 0, mouthTarget: 0, talking: false, listening: false,
    blinkPhase: 9, gazeX: 0, gazeY: 0, gazeTX: 0, gazeTY: 0, tilt: 0, tiltT: 0,
    moving: 0, walkPhase: 0, hopT: 9,
    gesture: null, gestureT: 9,
    yaw: 0, yawTarget: 0, pitch: 0, pitchTarget: 0,
    orbitYaw: null, orbitPitch: null, nextTurnAt: 18, turnUntil: 0,
    dragMoved: false,
  };

  // Drag to orbit (check her from every side); a plain tap still
  // talks -- felis.js asks consumeDrag() before treating a click
  // as a tap.
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, moved: false };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) {
      s.orbitYaw = (s.orbitYaw ?? s.yaw) + dx * 0.012;
      s.orbitPitch = clamp((s.orbitPitch ?? s.pitch) + dy * 0.008, -0.9, 0.9);
      drag.x = event.clientX;
      drag.y = event.clientY;
      draw();
    }
  });
  const endDrag = () => {
    if (drag?.moved) {
      s.dragMoved = true;
      // Ease back to facing front a few seconds after release.
      s.turnUntil = s.t + 4;
      s.yawTarget = Math.round(s.orbitYaw / (Math.PI * 2)) * Math.PI * 2;
      s.pitchTarget = 0;
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function pose(dt) {
    const ease = (cur, target, rate) => lerp(cur, target, 1 - Math.exp(-rate * dt));
    s.sit = ease(s.sit, s.sitT, 3.2);
    s.lie = ease(s.lie, s.lieT, 2.6);
    s.sleepy = ease(s.sleepy, s.sleepyT, 2.6);
    s.mouth = ease(s.mouth, s.mouthTarget, 18);
    s.gazeX = ease(s.gazeX, s.gazeTX, 6);
    s.gazeY = ease(s.gazeY, s.gazeTY, 6);
    s.tilt = ease(s.tilt, s.tiltT, 6);
    if (s.moving) s.walkPhase += dt * 7.5;
    s.hopT += dt;
    s.gestureT += dt;
    s.blinkPhase += dt * 6;

    // Occasional slow turn to show her back/side while idle, and
    // a gentle camera pitch so above/below angles show too.
    if (!s.reduced && !drag && s.orbitYaw === null
        && s.pose === 'stand' && !s.moving && !s.talking && !s.listening) {
      if (s.t > s.nextTurnAt) {
        s.yawTarget += Math.PI * (Math.random() < 0.5 ? 1 : 2);
        s.pitchTarget = (Math.random() - 0.5) * 0.55;
        s.turnUntil = s.t + 3.2;
        s.nextTurnAt = s.t + 16 + Math.random() * 22;
      } else if (s.t > s.turnUntil && s.pitchTarget !== 0) {
        s.pitchTarget = 0;
      }
    }
    if (drag?.moved) {
      s.yaw = s.orbitYaw;
      s.pitch = s.orbitPitch;
    } else {
      if (s.orbitYaw !== null && s.t > s.turnUntil) {
        s.orbitYaw = null;
        s.orbitPitch = null;
      }
      const baseYaw = s.moving ? s.moving * 1.15
        + Math.round(s.yawTarget / (Math.PI * 2)) * Math.PI * 2
        : s.yawTarget;
      s.yaw = ease(s.yaw, baseYaw, s.moving ? 5 : 1.6);
      s.pitch = ease(s.pitch, s.pitchTarget, 1.6);
    }

    const blink = s.sleepy > 0.5 ? 1
      : s.blinkPhase < 1 ? Math.sin(s.blinkPhase * Math.PI) : 0;
    s.blinkVal = blink;
    if (imported) {
      // BOOTH rig: drive the real bones. Axes measured from
      // the model: arms lower with UpperArm z (+L/-R) and
      // raise overhead the other way, swing forward with x-,
      // elbows bend x-; thighs swing forward with z-, knees
      // bend z+; head looks down x+, turns y- toward gaze.
      const swing = s.moving ? Math.sin(s.walkPhase) : 0;
      const idle = Math.sin(s.t * 1.15) * 0.03;
      const hopK = s.hopT < 0.55
        ? Math.sin(s.hopT / 0.55 * Math.PI) : 0;
      let armLX = -swing * 0.5 + idle - 0.22 * s.sit;
      let armRX = swing * 0.5 - idle - 0.22 * s.sit;
      // Lying rolls her sideways (below), so arms tuck along
      // the body instead of spreading -- a spread arm would
      // stick straight up once rolled.
      let armLZ = 1.22 + 0.15 * s.lie - 0.55 * hopK;
      let armRZ = -1.22 - 0.15 * s.lie + 0.55 * hopK;
      let foreLX = -0.28 - 0.25 * s.sit;
      let foreRX = -0.28 - 0.25 * s.sit;
      let foreLZ = 0;
      let foreRZ = 0;
      if (s.gesture === 'wave' && s.gestureT < 2.4) {
        const k = Math.min(1, s.gestureT * 4, (2.4 - s.gestureT) * 3);
        armLZ = lerp(armLZ, -2.05, k);
        foreLX = lerp(foreLX, -0.2, k);
        foreLZ = Math.sin(s.t * 9) * 0.35 * k;
      }
      if (s.gesture === 'stretch' && s.gestureT < 2.2) {
        const k = Math.sin(Math.min(1, s.gestureT / 2.2) * Math.PI);
        armLZ = lerp(armLZ, -2.25, k);
        armRZ = lerp(armRZ, 2.25, k);
        foreLX = lerp(foreLX, -0.12, k);
        foreRX = lerp(foreRX, -0.12, k);
      }
      if (s.listening) {
        armLX = armRX = -0.38;
        foreLX = foreRX = -0.95;
      }
      if (s.talking) {
        armLX += Math.sin(s.t * 3.1) * 0.07;
        armRX += Math.sin(s.t * 3.1 + 1.4) * 0.07;
        foreLX += Math.sin(s.t * 4.3) * 0.10;
        foreRX += Math.sin(s.t * 4.3 + 0.9) * 0.10;
      }
      setAnim('UpperArm.L', null, [armLX, 0, armLZ], null);
      setAnim('UpperArm.R', null, [armRX, 0, armRZ], null);
      setAnim('LowerArm.L', null, [foreLX, 0, foreLZ], null);
      setAnim('LowerArm.R', null, [foreRX, 0, foreRZ], null);
      setAnim('Hand.L', null,
        [s.gesture === 'wave' ? Math.sin(s.t * 9) * 0.3
          : Math.sin(s.t * 1.3) * 0.06, 0, 0], null);
      setAnim('Hand.R', null,
        [Math.sin(s.t * 1.3 + 1) * 0.06, 0, 0], null);
      setAnim('Shoulder.L', null,
        [0, 0, 0.05 + (s.listening ? 0.10 : 0)], null);
      setAnim('Shoulder.R', null,
        [0, 0, -0.05 - (s.listening ? 0.10 : 0)], null);

      const kneeL = s.moving
        ? Math.max(0, Math.sin(s.walkPhase - 0.7)) * 0.75 : 0;
      const kneeR = s.moving
        ? Math.max(0, Math.sin(s.walkPhase + Math.PI - 0.7)) * 0.75 : 0;
      setAnim('UpperLeg.L', null,
        [0, 0, -swing * 0.55 - 1.35 * s.sit - 0.06 * s.lie
          - 0.35 * hopK], null);
      setAnim('UpperLeg.R', null,
        [0, 0, swing * 0.55 - 1.35 * s.sit + 0.04 * s.lie
          - 0.35 * hopK], null);
      setAnim('LowerLeg.L', null,
        [0, 0, kneeL + 1.32 * s.sit + 0.12 * s.sleepy
          + 0.45 * hopK], null);
      setAnim('LowerLeg.R', null,
        [0, 0, kneeR + 1.32 * s.sit + 0.18 * s.sleepy
          + 0.45 * hopK], null);
      setAnim('Foot.L', null, [0, 0, -0.08 * s.sit], null);
      setAnim('Foot.R', null, [0, 0, -0.08 * s.sit], null);

      setAnim('Hips', null,
        [0, swing * 0.07, Math.sin(s.walkPhase) * 0.05 * (s.moving ? 1 : 0)
          + Math.sin(s.t * 0.6) * 0.012], null);
      setAnim('Spine', null,
        [0.05 * s.sit + Math.sin(s.t * 1.15) * 0.012, 0, 0], null);
      setAnim('Chest', null,
        [0.08 * s.sit + (s.listening ? 0.14 : 0)
          + (s.talking ? Math.sin(s.t * 5.2) * 0.025 : 0)
          + Math.sin(s.t * 1.15) * 0.018,
          -s.gazeX * 0.16, s.tilt * 0.6], null);
      setAnim('Neck', null,
        [-s.gazeY * 0.10 + 0.05 * s.sleepy, -s.gazeX * 0.18, 0], null);
      setAnim('Head', null,
        [-s.gazeY * 0.30 + 0.20 * s.sleepy
          + (s.talking ? Math.sin(s.t * 5.2 + 0.6) * 0.04 : 0)
          + Math.sin(s.t * 0.45) * 0.015,
          -s.gazeX * 0.55, -s.tilt * 1.5
          + Math.sin(s.t * 0.45) * 0.02], null);
      // Ear twitch every few seconds, alternating sides;
      // tail sways, slower and smaller while sleeping.
      const twitchCycle = s.t % 7;
      const twitch = !s.reduced && twitchCycle < 0.32
        ? Math.sin(twitchCycle / 0.32 * Math.PI) * 0.32 : 0;
      const twitchLeft = Math.floor(s.t / 7) % 2 === 0;
      setAnim('Ear.L', null, [0, 0, twitchLeft ? twitch : 0], null);
      setAnim('Ear.R', null, [0, 0, twitchLeft ? 0 : -twitch], null);
      const tailAmp = s.sleepy > 0.5 ? 0.05 : 0.16;
      const tailRate = s.sleepy > 0.5 ? 0.7 : 1.7;
      // A constant sideways curl under the sway: without it
      // the tail hangs dead-straight between her legs from
      // the front; biased, it flows out beside one leg and
      // the tip hooks, cat-like, in every pose.
      setAnim('Tail_001', null,
        [0, 0.60 + Math.sin(s.t * tailRate) * tailAmp, 0], null);
      setAnim('Tail_003', null,
        [0, 0.46 + Math.sin(s.t * tailRate - 0.7) * tailAmp, 0], null);
      setAnim('Tail_005', null,
        [0, 0.42 + Math.sin(s.t * tailRate - 1.4) * tailAmp * 1.2, 0], null);
      return;
    }
    const breathe = Math.sin(s.t * 1.15) * 0.006;
    const hop = s.hopT < 0.55 ? Math.sin(s.hopT / 0.55 * Math.PI) * 0.07 : 0;
    const walkBob = s.moving ? Math.abs(Math.sin(s.walkPhase)) * 0.022 : 0;
    const rootY = -0.30 * s.sit - 0.72 * s.lie + hop + walkBob;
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

  function draw() {
    const w = canvas.width;
    const h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const aspect = w / h;
    const camY = 0.82 + Math.sin(s.pitch) * 2.95;
    const camZ = Math.cos(s.pitch) * 2.95;
    const view = multiply(
      compose([0, 0, 0], quatEuler(s.pitch, 0, 0), [1, 1, 1]),
      compose([0, -camY, -camZ], [0, 0, 0, 1], [1, 1, 1]));
    const proj = perspective(0.52, aspect, 0.1, 20);
    const vp = multiply(proj, view);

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
      const jointData = new Float32Array(24 * 16);
      model.skin.nodes.forEach((nodeIndex, i) => {
        const joint = multiply(worldOf(model.nodes[nodeIndex]),
          model.skin.inverseBind[i]);
        jointData.set(joint, i * 16);
      });
      gl.uniformMatrix4fv(loc.uJoints, false, jointData);
    }
    gl.uniform1f(loc.uBlink, s.blinkVal || 0);
    gl.uniform1f(loc.uMouth, clamp(s.mouth, 0, 1));
    for (const pass of [1, 0]) {
      gl.uniform1f(loc.uOutlinePass, pass);
      gl.uniform1f(loc.uOutline,
        pass ? (imported ? 0.0016 : 0.0038) : 0);
      if (pass) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
      } else {
        gl.disable(gl.CULL_FACE);
      }
      for (const item of [...drawItems, ...outfitItems]) {
        if (item.hidden) continue;
        if (pass && !item.outline) continue;
        let world = nodeWorld(item.node);
        if (imported) {
          // Whole-figure placement (sit drops, lie/sleep tip
          // back, yaw follows walk/turns); limbs, head, ears
          // and tail move on the real bones via skinning.
          const hop = s.hopT < 0.55
            ? Math.sin(s.hopT / 0.55 * Math.PI) * 0.07 : 0;
          // Lying/sleeping rolls her sideways like the 2D
          // figure (head left, feet right, shrunk to fit the
          // tall canvas); tipping her back around the feet
          // origin dropped the whole body below the frame.
          const lieScale = 1 - 0.36 * s.lie;
          const rootPose = compose(
            [0.52 * s.lie, -0.38 * s.sit - 0.02 * s.lie + hop
              + (s.moving ? Math.abs(Math.sin(s.walkPhase)) * 0.022 : 0), 0],
            quatEuler(0, s.yaw, 1.38 * s.lie + s.tilt),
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
        gl.uniform1f(loc.uAlphaTest, item.material.alphaTest ? 1 : 0);
        for (const [name, attr] of [['aPos', item.pos], ['aNorm', item.norm],
          ['aUv', item.uv], ['aJoint', item.joint],
          ['aWeight', item.weight], ['aBlink', item.blink],
          ['aMouth', item.mouth]]) {
          gl.bindBuffer(gl.ARRAY_BUFFER, attr.buf);
          gl.enableVertexAttribArray(loc[name]);
          gl.vertexAttribPointer(loc[name], attr.itemSize, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.idx);
        gl.drawElements(gl.TRIANGLES, item.count, item.indexType, 0);
      }
    }
  }

  function step(now) {
    if (!s.enabled) return;
    s.raf = requestAnimationFrame(step);
    if (document.hidden) { s.last = now; return; }
    if (now - s.last < 1000 / 30) return;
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
      if (s.reduced) { s.mouth = s.mouthTarget; pose(0.033); draw(); }
    },
    blink() { if (!s.reduced) s.blinkPhase = 0; },
    gaze(x, y = 0, tilt = 0) {
      s.gazeTX = clamp(x, -1, 1);
      s.gazeTY = clamp(y, -1, 1);
      s.tiltT = clamp(tilt, -0.12, 0.12);
      if (s.reduced) {
        s.gazeX = s.gazeTX; s.gazeY = s.gazeTY; s.tilt = s.tiltT;
        pose(0.033); draw();
      }
    },
    setMoving(direction) { s.moving = direction; },
    setPose(name) {
      if (!FELIS3D_POSES.includes(name)) return;
      s.pose = name;
      s.sitT = name === 'sit' ? 1 : 0;
      s.lieT = name === 'lie' || name === 'sleep' ? 1 : 0;
      s.sleepyT = name === 'sleep' ? 1 : 0;
      if (s.reduced) {
        s.sit = s.sitT; s.lie = s.lieT; s.sleepy = s.sleepyT;
        pose(0.033); draw();
      }
    },
    gesture(name) {
      if (s.reduced || !FELIS3D_GESTURES.includes(name)) return;
      s.gesture = name;
      s.gestureT = 0;
    },
    setTalking(talking) { s.talking = talking; },
    setListening(listening) { s.listening = listening; },
    hop() { if (!s.reduced) s.hopT = 0; },
    // Swap the outfit GLB on the same base body. Pass an
    // ArrayBuffer for a device-local outfit file (licences
    // that forbid redistribution), or null for the bundled
    // maid outfit. Joint names must match the base skeleton.
    async setOutfit(buffer) {
      if (!imported) return false;
      try {
        const buf = buffer
          || await (await fetch(FELIS_OUTFIT_MODELS.maid)).arrayBuffer();
        const parsed = parseGlb(buf);
        const bm = await Promise.all(
          parsed.images.map((p) => p.catch(() => null)));
        const tex = makeTextures(bm);
        for (const item of outfitItems) {
          for (const attr of [item.pos, item.norm, item.uv, item.joint,
            item.weight, item.blink, item.mouth]) {
            gl.deleteBuffer(attr.buf);
          }
          gl.deleteBuffer(item.idx);
        }
        for (const t of outfitTextures) if (t) gl.deleteTexture(t);
        outfitItems = [];
        outfitTextures = tex;
        addItems(parsed, tex, outfitItems, false);
        applyOutfitVisibility(parsed);
        for (const item of outfitItems) delete item.posData;
        draw();
        return outfitItems.length > 0;
      } catch {
        return false;
      }
    },
    consumeDrag() {
      const moved = s.dragMoved;
      s.dragMoved = false;
      return moved;
    },
    // Verification hook: force a view angle and draw one frame.
    setView(yaw, pitch) {
      s.orbitYaw = yaw;
      s.orbitPitch = pitch;
      s.yaw = yaw;
      s.pitch = pitch;
      pose(0.001);
      s.yaw = yaw;
      s.pitch = pitch;
      draw();
    },
  };
}
