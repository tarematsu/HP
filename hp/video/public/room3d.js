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
  // Eye heights (2026-12-22): viewer 170cm (eye ~1.60m
  // standing, ~1.22m seated), Felis 160cm (eye ~1.50m
  // standing, ~1.15m seated). Cameras sit at the
  // viewer's eye so the perspective matches.
  stand: { cam: [1.9, 1.6, 4.9], look: [1.9, 1.32, -1.2] },
  // Sitting across the dining table (2026-12-22): she
  // takes the far chair (x=3.0, z=0.2), the near bench
  // stays empty in the foreground for the user, as if
  // sitting opposite her. Camera is offset so she lands
  // right of centre with the table between.
  'sit-chair': { cam: [2.9, 1.22, 2.15], look: [2.95, 1.0, 0.1] },
  // Sofa sitting: framed on the three-seat sofa against
  // the back wall, she settles into its middle.
  'sit-sofa': { cam: [2.4, 1.58, 1.15], look: [2.4, 0.92, -1.35] },
  sleep: { cam: [-3.05, 1.6, 2.35], look: [-3.05, 0.52, -0.65] },
};
export const ROOM_FOVY = 0.82;
// Render cap: the room is a soft backdrop, so it renders
// below panel resolution and only while the camera is
// easing between spots (20fps); once settled it stops
// redrawing entirely (2026-12-23 slimming: the old loop
// repainted the full-screen noise/lighting shader at
// 20fps forever for a barely-visible drift, a large
// share of the tablet GPU load). A 1s size check covers
// window resizes while idle.
export const ROOM_RENDER = { maxScale: 0.85, maxPixels: 1_400_000 };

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
uniform float uKind; uniform vec2 uRes;
varying vec3 vNorm; varying vec3 vWorld;
// Material kinds for procedural surface detail (the
// source pack is flat colours, no textures):
// 0 plain, 1 wood, 2 fabric, 3 wall, 4 glass/metal.
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 surfaceDetail(vec3 base, vec3 n) {
  vec3 w = vWorld;
  if (uKind > 0.5 && uKind < 1.5) {
    // Wood grain: long streaks plus fine pore noise, so
    // tables and floor read as timber, not flat plastic.
    float grain = noise(vec2((w.x + w.z) * 6.0, w.y * 42.0))
      * 0.6 + noise(vec2(w.x * 26.0 + w.z * 18.0,
        w.y * 90.0)) * 0.4;
    float rings = sin((w.x * 3.0 + w.z * 5.0
      + grain * 2.2) * 6.2831);
    base *= 0.90 + grain * 0.16 + rings * 0.035;
    if (abs(n.y) > 0.8 && w.y < 0.09) {
      // Floor planks: seams every 0.42m, per-plank tint.
      float plank = floor((w.x + 4.66) / 0.42);
      float seam = smoothstep(0.0, 0.012,
        abs(fract((w.x + 4.66) / 0.42) - 0.5) * 0.42 - 0.198);
      base *= (0.92 + hash(vec2(plank, 3.0)) * 0.14)
        * (0.55 + 0.45 * seam);
    }
  } else if (uKind > 1.5 && uKind < 2.5) {
    // Fabric weave on sofas, bedding, rugs, cushions.
    float weave = sin(w.x * 260.0)
      * sin(w.y * 260.0 + w.z * 180.0);
    base *= 0.965 + weave * 0.035
      + noise(w.xz * 34.0 + w.yy * 20.0) * 0.05;
  } else if (uKind > 2.5 && uKind < 3.5) {
    // Plaster wall: barely-there mottling.
    base *= 0.97 + noise(w.xy * 7.0 + w.zz * 5.0) * 0.055;
  }
  return base;
}
vec3 pointLight(vec3 pos, vec3 colour, float power,
    vec3 n, vec3 base) {
  vec3 toL = pos - vWorld;
  float d = length(toL);
  float atten = power / (1.0 + d * d * 1.35);
  return base * colour
    * max(dot(n, toL / max(d, 0.001)), 0.0) * atten;
}
void main() {
  vec3 n = normalize(vNorm);
  vec3 base = surfaceDetail(pow(uColor.rgb, vec3(0.4545)), n);
  // One rig with Felis (felis3d.js FELIS_LIGHT): warm
  // lamps above-front, cool window fill, floor bounce.
  vec3 key = normalize(vec3(0.25, 0.85, 0.55));
  vec3 fill = normalize(vec3(-0.7, 0.35, 0.4));
  float diff = max(dot(n, key), 0.0);
  float fillD = max(dot(n, fill), 0.0);
  float bounce = max(-n.y, 0.0) * 0.12;
  vec3 col = base * (0.40 + 0.46 * diff + bounce)
    * vec3(1.04, 0.98, 0.89)
    + base * fillD * 0.15 * vec3(0.82, 0.9, 1.05);
  // The room's own lamps at their real positions: dining
  // pendant, arc floor lamp, living and bedroom table
  // lamps. Warm pools sell the evening room.
  float lampK = mix(1.0, 0.55, uNight);
  col += pointLight(vec3(2.3, 1.92, 0.95),
    vec3(1.0, 0.82, 0.58), 0.85 * lampK, n, base);
  col += pointLight(vec3(3.95, 1.68, -1.12),
    vec3(1.0, 0.84, 0.6), 0.6 * lampK, n, base);
  col += pointLight(vec3(-0.15, 1.06, -0.55),
    vec3(1.0, 0.85, 0.62), 0.42 * lampK, n, base);
  col += pointLight(vec3(-1.85, 1.02, -1.55),
    vec3(1.0, 0.84, 0.6), 0.5 * lampK, n, base);
  // Moonlight through the bedroom window, stronger at
  // night, matching the cool rim on Felis.
  vec3 moonDir = normalize(vec3(0.35, 0.55, 0.75));
  col += base * vec3(0.55, 0.68, 0.95)
    * max(dot(n, moonDir), 0.0) * (0.05 + uNight * 0.20);
  // Fake AO: contact darkening near floor and back wall.
  float ao = 0.82 + 0.18 * smoothstep(0.0, 0.55, vWorld.y);
  ao *= 0.88 + 0.12 * smoothstep(-2.0, -1.2, vWorld.z);
  col *= ao;
  float dist = length(uCam - vWorld);
  float haze = smoothstep(4.5, 9.0, dist) * 0.20;
  col = mix(col, vec3(0.13, 0.14, 0.18), haze);
  // Grade: saturation, warmth, corner vignette, night.
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.14) * vec3(1.03, 1.0, 0.96);
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= 1.0 - smoothstep(0.55, 1.25,
    length(uv - vec2(0.5, 0.46))) * 0.30;
  col *= mix(1.0, 0.40, uNight);
  col = mix(col, col * vec3(0.76, 0.85, 1.14), uNight * 0.7);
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
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false })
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
  for (const name of ['uMvp', 'uModel', 'uColor', 'uCam', 'uNight',
    'uKind', 'uRes']) {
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
        kind: /oak|walnut/.test(mat.name || '') ? 1
          : /linen|fabric|mustard|sage|clay/.test(mat.name || '') ? 2
          : /carcass/.test(mat.name || '') ? 3
          : /glass|metal|black/.test(mat.name || '') ? 4 : 0,
      });
    }
  }
  if (!items.length) return null;

  // Ceiling plane (the pack has none in the flat scene,
  // so the camera saw black above the 2.6m walls) with
  // two shallow beams, drawn with the room shader.
  const ceilGeo = (() => {
    const quads = [
      // ceiling slab, normal down
      [-4.66, 2.6, -2.06, 5.4, 2.6, -2.06, 5.4, 2.6, 2.3,
        -4.66, 2.6, 2.3],
      // beams across the living room and bedroom
      [-0.62, 2.44, -2.06, -0.5, 2.44, -2.06, -0.5, 2.44, 2.3,
        -0.62, 2.44, 2.3],
      [2.24, 2.44, -2.06, 2.36, 2.44, -2.06, 2.36, 2.44, 2.3,
        2.24, 2.44, 2.3],
    ];
    const pos = [];
    const norm = [];
    const idx = [];
    quads.forEach((q, qi) => {
      pos.push(...q);
      for (let i = 0; i < 4; i++) norm.push(0, -1, 0);
      const b = qi * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const mk = (data, type) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(type, buf);
      gl.bufferData(type, data, gl.STATIC_DRAW);
      return buf;
    };
    return {
      pos: mk(new Float32Array(pos), gl.ARRAY_BUFFER),
      norm: mk(new Float32Array(norm), gl.ARRAY_BUFFER),
      idx: mk(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER),
      count: idx.length,
    };
  })();
  // Lamp glow sprites: additive billboards at each lamp
  // head, so the lights visibly shine instead of only
  // pooling on surfaces.
  const glowProg = gl.createProgram();
  gl.attachShader(glowProg, compile(gl.VERTEX_SHADER, `
    attribute vec2 aCorner; uniform mat4 uVp;
    uniform vec3 uCentre; uniform vec3 uRight; uniform vec3 uUp;
    uniform float uSize; varying vec2 vUv;
    void main() {
      vUv = aCorner;
      vec3 w = uCentre + (uRight * aCorner.x
        + uUp * aCorner.y) * uSize;
      gl_Position = uVp * vec4(w, 1.0);
    }`));
  gl.attachShader(glowProg, compile(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform float uStrength; varying vec2 vUv;
    void main() {
      float d = length(vUv);
      float a = pow(max(0.0, 1.0 - d), 2.6) * uStrength;
      gl_FragColor = vec4(vec3(1.0, 0.83, 0.57) * a, a);
    }`));
  gl.linkProgram(glowProg);
  const glowLoc = {};
  for (const name of ['aCorner', 'uVp', 'uCentre', 'uRight',
    'uUp', 'uSize', 'uStrength']) {
    glowLoc[name] = name.startsWith('a')
      ? gl.getAttribLocation(glowProg, name)
      : gl.getUniformLocation(glowProg, name);
  }
  const glowQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, glowQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(
    [-1, -1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  const LAMPS = [
    { pos: [2.3, 1.92, 0.95], size: 0.85, strength: 0.5 },
    { pos: [3.95, 1.68, -1.12], size: 0.7, strength: 0.42 },
    { pos: [-0.15, 1.06, -0.55], size: 0.5, strength: 0.34 },
    { pos: [-1.85, 1.02, -1.55], size: 0.55, strength: 0.4 },
  ];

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
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    for (const item of items) {
      gl.uniformMatrix4fv(loc.uModel, false, item.model);
      gl.uniformMatrix4fv(loc.uMvp, false,
        multiply(vp, item.model));
      gl.uniform4fv(loc.uColor, item.color);
      gl.uniform1f(loc.uKind, item.kind);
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
    // Ceiling + beams (identity model, warm plaster).
    {
      const ident = [1, 0, 0, 0, 0, 1, 0, 0,
        0, 0, 1, 0, 0, 0, 0, 1];
      gl.uniformMatrix4fv(loc.uModel, false, ident);
      gl.uniformMatrix4fv(loc.uMvp, false, vp);
      gl.uniform4fv(loc.uColor, [0.92, 0.88, 0.8, 1]);
      gl.uniform1f(loc.uKind, 3);
      gl.bindBuffer(gl.ARRAY_BUFFER, ceilGeo.pos);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, ceilGeo.norm);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ceilGeo.idx);
      gl.drawElements(gl.TRIANGLES, ceilGeo.count,
        gl.UNSIGNED_SHORT, 0);
    }
    // Lamp glows, additive, depth-tested but not writing.
    if (gl.getProgramParameter(glowProg, gl.LINK_STATUS)) {
      gl.useProgram(glowProg);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      const fwd = norm(sub(look, cam));
      const right = norm(cross(fwd, [0, 1, 0]));
      const up = cross(right, fwd);
      gl.uniformMatrix4fv(glowLoc.uVp, false, vp);
      gl.uniform3fv(glowLoc.uRight, right);
      gl.uniform3fv(glowLoc.uUp, up);
      gl.bindBuffer(gl.ARRAY_BUFFER, glowQuad);
      gl.enableVertexAttribArray(glowLoc.aCorner);
      gl.vertexAttribPointer(glowLoc.aCorner, 2,
        gl.FLOAT, false, 0, 0);
      for (const lamp of LAMPS) {
        gl.uniform3fv(glowLoc.uCentre, lamp.pos);
        gl.uniform1f(glowLoc.uSize, lamp.size);
        gl.uniform1f(glowLoc.uStrength,
          lamp.strength * (1 - state.night * 0.45));
        gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
    }
  }
  function step(now) {
    state.raf = requestAnimationFrame(step);
    if (document.hidden) return;
    const easing = state.t < 1
      || Math.abs(state.nightTo - state.night) > 0.002;
    if (!easing) {
      // Settled: no repaint. Only watch for a resize
      // (checked 1/s, cheap) and redraw once if the
      // backing store no longer matches.
      if (now - state.last < 1000) return;
      state.last = now;
      const before = canvas.width * canvas.height;
      resize();
      if (canvas.width * canvas.height !== before) draw(now);
      return;
    }
    if (now - state.last < 1000 / 20) return;
    const dt = Math.min(0.1, (now - state.last) / 1000 || 0.05);
    state.last = now;
    // Camera eases over ~3.2s between spots; night dims
    // over the same span.
    state.t = Math.min(1, state.t + dt / 3.2);
    state.night += (state.nightTo - state.night)
      * Math.min(1, dt / 1.6);
    if (state.t >= 1
        && Math.abs(state.nightTo - state.night) <= 0.002) {
      state.night = state.nightTo;
    }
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
      state.last = 0;
      state.nightTo = view === 'sleep' ? 1 : 0;
    },
    getView() { return state.view; },
  };
}
