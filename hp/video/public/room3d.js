// Furnished-flat room behind Felis (2026-12-22): the
// CC0 "Furnished Flat" from 3DAssets.dev's Bedroom and
// Living Room Furniture pack, baked by
// scripts/build-room.py into /felis/room.glb (12 material
// draws, ~40k triangles, uint16-quantized positions, int8
// normals, no textures). A tiny WebGL1 renderer on a
// full-screen canvas behind the panel; the camera eases
// between the living room (standing), the sofa (sitting)
// and the bedroom bed (sleeping) as felis.js changes her
// pose, so she lives in the room instead of in front of
// a painted backdrop. The painted panel-bg.svg stays as
// the fallback until the room loads (and if WebGL or the
// fetch fails). No D1 reads/writes grow: one static GLB.
export const ROOM_MODEL = '/felis/room.glb';
// Camera spots in room metres (floor y=0, back wall
// z=-2, bedroom left of x=-0.6, living room right of it;
// bed centre x=-3.05 z=-0.55, sofa centre x=2.4
// z=-1.35). Each spot keeps the furniture she uses
// centred behind her stage.
export const ROOM_VIEWS = {
  stand: { cam: [1.9, 1.5, 4.9], look: [1.9, 1.02, -1.2] },
  sit: { cam: [2.4, 1.32, 3.1], look: [2.4, 0.82, -1.35] },
  sleep: { cam: [-3.05, 1.72, 3.3], look: [-3.05, 0.5, -0.7] },
};
export const ROOM_FOVY = 0.82;
// Render cap: the room is a soft backdrop, so it renders
// below panel resolution and only while the camera is
// easing or drifting (20fps), keeping the resident
// tablet's GPU for Felis herself.
export const ROOM_RENDER = { maxScale: 1.1, maxPixels: 2_200_000 };

const VERT = `
attribute vec3 aPos; attribute vec3 aNorm;
uniform mat4 uMvp; uniform mat4 uModel;
varying vec3 vNorm; varying vec3 vWorld;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNorm = normalize(mat3(uModel[0].xyz, uModel[1].xyz,
    uModel[2].xyz) * aNorm);
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;
const FRAG = `
precision highp float;
uniform vec4 uColor; uniform vec3 uCam; uniform float uNight;
varying vec3 vNorm; varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNorm);
  // Warm room light from above-front (the pendant and
  // lamps), a cool window fill from the left, and a
  // gentle floor bounce. Night (sleeping) dims and
  // cools the whole room.
  vec3 key = normalize(vec3(0.25, 0.85, 0.55));
  vec3 fill = normalize(vec3(-0.7, 0.35, 0.4));
  float diff = max(dot(n, key), 0.0);
  float fillD = max(dot(n, fill), 0.0);
  float bounce = max(-n.y, 0.0) * 0.12;
  vec3 base = pow(uColor.rgb, vec3(0.4545));
  vec3 col = base * (0.52 + 0.52 * diff + bounce)
    * vec3(1.03, 0.98, 0.9)
    + base * fillD * 0.16 * vec3(0.82, 0.9, 1.05);
  // Distance haze toward the back wall so the cards and
  // Felis keep separation from the furniture.
  float dist = length(uCam - vWorld);
  float haze = smoothstep(4.5, 9.0, dist) * 0.22;
  col = mix(col, vec3(0.13, 0.14, 0.18), haze);
  col *= mix(1.0, 0.42, uNight);
  col = mix(col, col * vec3(0.78, 0.86, 1.12), uNight * 0.7);
  gl_FragColor = vec4(col, 1.0);
}`;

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
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
function lookAt(cam, look) {
  const z = norm(sub(cam, look));
  const x = norm(cross([0, 1, 0], z));
  const y = cross(z, x);
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0] * cam[0] + x[1] * cam[1] + x[2] * cam[2]),
    -(y[0] * cam[0] + y[1] * cam[1] + y[2] * cam[2]),
    -(z[0] * cam[0] + z[1] * cam[1] + z[2] * cam[2]), 1,
  ];
}
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (t) => t * t * (3 - 2 * t);

export async function createRoom3D(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true })
    || canvas.getContext('experimental-webgl');
  if (!gl) return null;
  let json;
  let bin;
  try {
    const res = await fetch(ROOM_MODEL);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546c67) return null;
    const jsonLen = view.getUint32(12, true);
    json = JSON.parse(new TextDecoder().decode(
      new Uint8Array(buffer, 20, jsonLen)));
    const off = 20 + jsonLen;
    bin = new Uint8Array(buffer, off + 8,
      view.getUint32(off, true));
  } catch {
    return null;
  }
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
  for (const name of ['aPos', 'aNorm']) {
    loc[name] = gl.getAttribLocation(prog, name);
  }
  for (const name of ['uMvp', 'uModel', 'uColor', 'uCam', 'uNight']) {
    loc[name] = gl.getUniformLocation(prog, name);
  }
  const accessorBytes = (index) => {
    const acc = json.accessors[index];
    const bv = json.bufferViews[acc.bufferView];
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    return {
      acc,
      bytes: bin.subarray(start, start + bv.byteLength),
    };
  };
  const items = [];
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    // Node transform is the dequantization bounds:
    // translation = min corner, scale = span.
    const t = node.translation || [0, 0, 0];
    const s = node.scale || [1, 1, 1];
    const model = [
      s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0,
      t[0], t[1], t[2], 1];
    for (const prim of json.meshes[node.mesh].primitives) {
      const mk = (index) => {
        const { acc, bytes } = accessorBytes(index);
        const buf = gl.createBuffer();
        gl.bindBuffer(
          acc.type === 'SCALAR'
            ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER, buf);
        gl.bufferData(
          acc.type === 'SCALAR'
            ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER,
          bytes, gl.STATIC_DRAW);
        return { buf, acc };
      };
      const mat = json.materials[prim.material] || {};
      items.push({
        model,
        pos: mk(prim.attributes.POSITION),
        norm: mk(prim.attributes.NORMAL),
        idx: mk(prim.indices),
        color: mat.pbrMetallicRoughness?.baseColorFactor
          || [1, 1, 1, 1],
      });
    }
  }
  if (!items.length) return null;

  const state = {
    view: 'stand',
    from: ROOM_VIEWS.stand,
    to: ROOM_VIEWS.stand,
    t: 1,
    night: 0,
    nightTo: 0,
    raf: 0,
    last: 0,
    started: performance.now(),
  };
  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    let scale = Math.min(devicePixelRatio || 1, ROOM_RENDER.maxScale);
    scale = Math.min(scale,
      Math.sqrt(ROOM_RENDER.maxPixels / Math.max(1, w * h)));
    const width = Math.max(2, Math.round(w * scale));
    const height = Math.max(2, Math.round(h * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }
  function draw(now) {
    resize();
    const k = smooth(Math.min(1, state.t));
    const cam = lerp3(state.from.cam, state.to.cam, k);
    const look = lerp3(state.from.look, state.to.look, k);
    // Slow breathing drift, transform-only feel: a few
    // centimetres over a minute, never a shake.
    const drift = (now - state.started) / 1000;
    cam[0] += Math.sin(drift / 23) * 0.045;
    cam[1] += Math.sin(drift / 31 + 1.3) * 0.02;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.07, 0.08, 0.11, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    const vp = multiply(
      perspective(ROOM_FOVY, canvas.width / canvas.height, 0.1, 30),
      lookAt(cam, look));
    gl.uniform3f(loc.uCam, cam[0], cam[1], cam[2]);
    gl.uniform1f(loc.uNight, state.night);
    for (const item of items) {
      gl.uniformMatrix4fv(loc.uModel, false, item.model);
      gl.uniformMatrix4fv(loc.uMvp, false,
        multiply(vp, item.model));
      gl.uniform4fv(loc.uColor, item.color);
      gl.bindBuffer(gl.ARRAY_BUFFER, item.pos.buf);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3,
        gl.UNSIGNED_SHORT, true, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, item.norm.buf);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.BYTE, true, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.idx.buf);
      gl.drawElements(gl.TRIANGLES, item.idx.acc.count,
        gl.UNSIGNED_SHORT, 0);
    }
  }
  function step(now) {
    state.raf = requestAnimationFrame(step);
    if (document.hidden) return;
    if (now - state.last < 1000 / 20) return;
    const dt = Math.min(0.1, (now - state.last) / 1000 || 0.05);
    state.last = now;
    // Camera eases over ~3.2s between spots; night dims
    // over the same span.
    state.t = Math.min(1, state.t + dt / 3.2);
    state.night += (state.nightTo - state.night)
      * Math.min(1, dt / 1.6);
    draw(now);
  }
  draw(performance.now());
  state.raf = requestAnimationFrame(step);
  return {
    setView(view) {
      if (!ROOM_VIEWS[view] || view === state.view) return;
      const k = smooth(Math.min(1, state.t));
      state.from = {
        cam: lerp3(state.from.cam, state.to.cam, k),
        look: lerp3(state.from.look, state.to.look, k),
      };
      state.to = ROOM_VIEWS[view];
      state.view = view;
      state.t = 0;
      state.nightTo = view === 'sleep' ? 1 : 0;
    },
    getView() { return state.view; },
  };
}
