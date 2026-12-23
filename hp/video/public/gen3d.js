// Generated-3D comparison view (2026-12-24): three
// image-to-3D results side by side, slowly rotating.
// Self-contained WebGL1, no library: a minimal GLB
// reader for single-mesh static models (TRELLIS /
// Hunyuan3D white mesh / SF3D), normalized to the same
// height and foot line. Lazy-imported by felis.js only
// while FELIS_GEN3D_COMPARE is on; D1 does not grow.
export const GEN3D_MODELS = [
  { id: 'trellis', label: 'TRELLIS', url: '/felis/gen3d/trellis.glb' },
  { id: 'hunyuan', label: 'Hunyuan3D（形のみ）', url: '/felis/gen3d/hunyuan.glb', clay: true },
  { id: 'sf3d', label: 'SF3D', url: '/felis/gen3d/sf3d.glb', brighten: 1.35 },
];

const VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUv;
uniform mat4 uMvp; uniform mat4 uModel;
varying vec3 vNor; varying vec2 vUv;
void main() {
  vNor = mat3(uModel) * aNor;
  vUv = aUv;
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;
const FRAG = `
precision mediump float;
uniform sampler2D uTex; uniform float uUseTex;
uniform vec3 uClay; uniform float uBright;
varying vec3 vNor; varying vec2 vUv;
void main() {
  vec3 n = normalize(vNor);
  float diff = 0.55 + 0.45 * max(dot(n, normalize(vec3(0.4, 0.8, 0.6))), 0.0);
  vec3 base = uUseTex > 0.5 ? texture2D(uTex, vUv).rgb : uClay;
  gl_FragColor = vec4(base * diff * uBright, 1.0);
}`;

function parseGlb(buf) {
  const dv = new DataView(buf);
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(
    new Uint8Array(buf, 20, jsonLen)));
  const binOff = 20 + jsonLen + 8;
  const bin = new Uint8Array(buf, binOff,
    dv.getUint32(20 + jsonLen, true));
  const read = (i) => {
    const a = gltf.accessors[i];
    const bv = gltf.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const Type = { 5125: Uint32Array, 5123: Uint16Array,
      5126: Float32Array }[a.componentType];
    return new Type(bin.buffer, bin.byteOffset + start,
      a.count * n);
  };
  const prim = gltf.meshes[0].primitives[0];
  const pos = read(prim.attributes.POSITION);
  const idx = read(prim.indices);
  const uv = prim.attributes.TEXCOORD_0 !== undefined
    ? read(prim.attributes.TEXCOORD_0) : null;
  let nor = prim.attributes.NORMAL !== undefined
    ? read(prim.attributes.NORMAL) : null;
  if (!nor) {
    nor = new Float32Array(pos.length);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      const ux = pos[b * 3] - pos[a * 3];
      const uy = pos[b * 3 + 1] - pos[a * 3 + 1];
      const uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const vx = pos[c * 3] - pos[a * 3];
      const vy = pos[c * 3 + 1] - pos[a * 3 + 1];
      const vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) {
        nor[v * 3] += nx; nor[v * 3 + 1] += ny;
        nor[v * 3 + 2] += nz;
      }
    }
    for (let i = 0; i < nor.length; i += 3) {
      const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
      nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
    }
  }
  // Normalize: height 1, feet at y=0, centred on x/z.
  let min = [1e9, 1e9, 1e9]; let max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], pos[i + k]);
      max[k] = Math.max(max[k], pos[i + k]);
    }
  }
  const h = max[1] - min[1] || 1;
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[2] + max[2]) / 2;
  const npos = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    npos[i] = (pos[i] - cx) / h;
    npos[i + 1] = (pos[i + 1] - min[1]) / h;
    npos[i + 2] = (pos[i + 2] - cz) / h;
  }
  let image = null;
  const mat = gltf.materials?.[prim.material];
  const texIdx = mat?.pbrMetallicRoughness
    ?.baseColorTexture?.index;
  if (texIdx !== undefined && gltf.images?.length) {
    const img = gltf.images[gltf.textures[texIdx].source];
    const bv = gltf.bufferViews[img.bufferView];
    const bytes = bin.slice(bv.byteOffset || 0,
      (bv.byteOffset || 0) + bv.byteLength);
    image = new Blob([bytes], { type: img.mimeType });
  }
  return { pos: npos, nor, uv, idx, image };
}

export async function createGen3DCompare(canvas) {
  const gl = canvas.getContext('webgl',
    { alpha: true, antialias: true });
  if (!gl) return null;
  gl.getExtension('OES_element_index_uint');
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const loc = {};
  for (const n of ['aPos', 'aNor', 'aUv']) {
    loc[n] = gl.getAttribLocation(prog, n);
  }
  for (const n of ['uMvp', 'uModel', 'uTex', 'uUseTex',
    'uClay', 'uBright']) {
    loc[n] = gl.getUniformLocation(prog, n);
  }
  const buffer = (data, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  };
  const models = [];
  for (const spec of GEN3D_MODELS) {
    try {
      const res = await fetch(spec.url);
      if (!res.ok) continue;
      const m = parseGlb(await res.arrayBuffer());
      let tex = null;
      if (m.image) {
        const bmp = await createImageBitmap(m.image);
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,
          gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,
          gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA,
          gl.UNSIGNED_BYTE, bmp);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      models.push({ spec, tex,
        pos: buffer(m.pos), nor: buffer(m.nor),
        uv: buffer(m.uv || new Float32Array(
          m.pos.length / 3 * 2)),
        idx: buffer(m.idx, gl.ELEMENT_ARRAY_BUFFER),
        count: m.idx.length,
        idxType: m.idx instanceof Uint32Array
          ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT });
    } catch { /* one model failing keeps the others */ }
  }
  if (!models.length) return null;

  let enabled = true;
  let raf = 0;
  let last = 0;
  const start = performance.now();
  const draw = (now) => {
    raf = requestAnimationFrame(draw);
    if (!enabled || document.hidden) return;
    if (now - last < 66) return; // ~15fps is plenty
    last = now;
    const w = canvas.width; const hgt = canvas.height;
    gl.viewport(0, 0, w, hgt);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const angle = (now - start) / 1000 * 0.35;
    const cellW = w / models.length;
    models.forEach((m, i) => {
      gl.viewport(Math.floor(i * cellW), 0,
        Math.ceil(cellW), hgt);
      const aspect = cellW / hgt;
      // Orthographic-ish framing: figure height 1 fills
      // 86% of the cell height, feet near the bottom.
      const f = 1.68;
      const proj = new Float32Array(16);
      proj[0] = f / aspect; proj[5] = f;
      proj[10] = -0.1; proj[14] = -0.5; proj[15] = 1;
      const cos = Math.cos(angle); const sin = Math.sin(angle);
      const model = new Float32Array([
        cos, 0, -sin, 0, 0, 1, 0, 0, sin, 0, cos, 0,
        0, -0.5, 0, 1]);
      const mvp = new Float32Array(16);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          mvp[c * 4 + r] = proj[r] * model[c * 4]
            + proj[4 + r] * model[c * 4 + 1]
            + proj[8 + r] * model[c * 4 + 2]
            + proj[12 + r] * model[c * 4 + 3];
        }
      }
      gl.uniformMatrix4fv(loc.uMvp, false, mvp);
      gl.uniformMatrix4fv(loc.uModel, false, model);
      gl.uniform1f(loc.uUseTex, m.tex ? 1 : 0);
      gl.uniform3f(loc.uClay, 0.92, 0.88, 0.84);
      gl.uniform1f(loc.uBright, m.spec.brighten || 1.05);
      if (m.tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, m.tex);
        gl.uniform1i(loc.uTex, 0);
      }
      const bind = (buf, name, size) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc[name]);
        gl.vertexAttribPointer(loc[name], size,
          gl.FLOAT, false, 0, 0);
      };
      bind(m.pos, 'aPos', 3);
      bind(m.nor, 'aNor', 3);
      bind(m.uv, 'aUv', 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.drawElements(gl.TRIANGLES, m.count, m.idxType, 0);
    });
  };
  raf = requestAnimationFrame(draw);
  return {
    setEnabled(v) { enabled = Boolean(v); },
    setReduced() {}, setPose() {}, setScene() {},
    setListening() {}, setMoving() {}, setTalking() {},
    setExpression() {}, blink() {}, gaze() {},
    setMouth() {}, gesture() {}, tickle() {},
    consumeDrag() { return false; },
    destroy() { cancelAnimationFrame(raf); },
  };
}
