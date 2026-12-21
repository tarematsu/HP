// Chibi 3D Felis for the HomePanel Web panel.
//
// A deformé two-head-tall Felis built procedurally from
// primitives (spheres, cones, tori) and rendered with a
// hand-rolled WebGL1 pipeline: no Three.js (~600KB to parse
// on the 4GB Surface Go), no model file to download, no
// WASM (the panel CSP forbids it anyway). The whole module
// is a few tens of KB and draws ~60 tiny meshes into a
// small canvas at 30fps, pausing while the page is hidden,
// so the kiosk cost stays negligible next to the dashboard.
//
// felis.js owns behaviour (wandering, speech, listening)
// and drives this module through a small state API: mouth
// level, blink, gaze, walking direction, talking/listening
// posture and a tap hop. When WebGL is unavailable the
// caller keeps the 2D WebP instead.
//
// Colours follow the 2D avatar: blonde wavy hair with a
// cream side ribbon, amber eyes, teal dress with a cream
// collar and bows.

// --- tiny mat4 (column-major, like WebGL) -------------------
function identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}
function translate(x, y, z) {
  const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m;
}
function scaleM(x, y, z) {
  const m = identity(); m[0] = x; m[5] = y; m[10] = z; return m;
}
function rotateX(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
function rotateY(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
function rotateZ(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Array(16).fill(0);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

// --- geometry builders ---------------------------------------
// Each returns { positions, normals, indices } with unit-ish
// dimensions; node scale shapes the final part.
function sphereGeometry(seg = 20, rings = 14, thetaStart = 0,
  thetaLength = Math.PI, phiStart = 0, phiLength = Math.PI * 2) {
  const positions = []; const normals = []; const indices = [];
  for (let r = 0; r <= rings; r += 1) {
    const theta = thetaStart + (r / rings) * thetaLength;
    const sinT = Math.sin(theta); const cosT = Math.cos(theta);
    for (let s = 0; s <= seg; s += 1) {
      const phi = phiStart + (s / seg) * phiLength;
      const x = sinT * Math.sin(phi);
      const y = cosT;
      const z = sinT * Math.cos(phi);
      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }
  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < seg; s += 1) {
      const a = r * (seg + 1) + s; const b = a + seg + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { positions, normals, indices };
}

// Open cone/cylinder: radiusTop at +0.5, radiusBottom at -0.5.
function coneGeometry(radiusTop, radiusBottom, seg = 24) {
  const positions = []; const normals = []; const indices = [];
  const slope = radiusBottom - radiusTop;
  for (let s = 0; s <= seg; s += 1) {
    const phi = (s / seg) * Math.PI * 2;
    const sin = Math.sin(phi); const cos = Math.cos(phi);
    const inv = 1 / Math.hypot(1, slope);
    positions.push(radiusTop * sin, 0.5, radiusTop * cos);
    normals.push(sin * inv, slope * inv, cos * inv);
    positions.push(radiusBottom * sin, -0.5, radiusBottom * cos);
    normals.push(sin * inv, slope * inv, cos * inv);
  }
  for (let s = 0; s < seg; s += 1) {
    const a = s * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return { positions, normals, indices };
}

// Torus around the Y axis (collar / waist / hem rings).
function torusGeometry(radius, tube, seg = 28, tubeSeg = 10) {
  const positions = []; const normals = []; const indices = [];
  for (let s = 0; s <= seg; s += 1) {
    const phi = (s / seg) * Math.PI * 2;
    const sin = Math.sin(phi); const cos = Math.cos(phi);
    for (let t = 0; t <= tubeSeg; t += 1) {
      const a = (t / tubeSeg) * Math.PI * 2;
      const ring = radius + tube * Math.cos(a);
      positions.push(ring * sin, tube * Math.sin(a), ring * cos);
      normals.push(Math.cos(a) * sin, Math.sin(a), Math.cos(a) * cos);
    }
  }
  for (let s = 0; s < seg; s += 1) {
    for (let t = 0; t < tubeSeg; t += 1) {
      const a = s * (tubeSeg + 1) + t; const b = a + tubeSeg + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { positions, normals, indices };
}

// Flat arc in the XY plane facing +Z (lashes, smile).
function arcGeometry(radius, tube, arc = Math.PI, seg = 16) {
  const positions = []; const normals = []; const indices = [];
  for (let s = 0; s <= seg; s += 1) {
    const a = (s / seg - 0.5) * arc;
    const cx = Math.sin(a) * radius; const cy = Math.cos(a) * radius;
    for (let t = 0; t <= 6; t += 1) {
      const b = (t / 6) * Math.PI * 2;
      positions.push(
        cx + Math.sin(a) * Math.cos(b) * tube,
        cy + Math.cos(a) * Math.cos(b) * tube,
        Math.sin(b) * tube,
      );
      normals.push(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b));
    }
  }
  for (let s = 0; s < seg; s += 1) {
    for (let t = 0; t < 6; t += 1) {
      const a = s * 7 + t; const b = a + 7;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { positions, normals, indices };
}

const GEO = {
  sphere: () => sphereGeometry(),
  hairCap: () => sphereGeometry(24, 10, 0, Math.PI * 0.46),
  hairBack: () => sphereGeometry(24, 14, 0, Math.PI * 0.88,
    Math.PI * 0.42, Math.PI * 1.16),
  skirt: () => coneGeometry(0.30, 0.50),
  torso: () => coneGeometry(0.27, 0.31),
  collar: () => torusGeometry(0.21, 0.075),
  waist: () => torusGeometry(0.315, 0.035),
  hem: () => torusGeometry(0.495, 0.028),
  lash: () => arcGeometry(0.095, 0.016, Math.PI * 0.95),
  smile: () => arcGeometry(0.045, 0.011, Math.PI * 0.8),
};

const C = {
  skin: [1.0, 0.93, 0.85],
  skinShade: [0.98, 0.85, 0.72],
  hair: [0.95, 0.74, 0.34],
  hairDark: [0.88, 0.63, 0.25],
  cream: [0.99, 0.94, 0.83],
  dress: [0.18, 0.56, 0.54],
  dressDark: [0.14, 0.45, 0.43],
  amber: [0.88, 0.60, 0.15],
  pupil: [0.36, 0.20, 0.07],
  lash: [0.42, 0.26, 0.12],
  white: [1, 1, 1],
  blush: [0.98, 0.62, 0.60],
  mouth: [0.72, 0.36, 0.41],
  shoe: [0.54, 0.35, 0.20],
};

// Scene node: geometry name + colour + local transform.
// Groups (no geometry) carry animation pivots.
function node(name, geo, color, pos, scale, rot, children = [], alpha = 1) {
  return { name, geo, color, pos, scale, rot, children, alpha };
}
const V = (x, y, z) => [x, y, z];

function eye(side) {
  const x = 0.165 * side;
  return node(side < 0 ? 'eyeL' : 'eyeR', null, null, V(x, 0.315, 0.395),
    V(1, 1, 1), V(0, 0.18 * side, 0), [
      node('iris', 'sphere', C.amber, V(0, 0, 0), V(0.082, 0.112, 0.038), V(0, 0, 0)),
      node('pupil', 'sphere', C.pupil, V(0, -0.008, 0.026), V(0.042, 0.066, 0.02), V(0, 0, 0)),
      node('highlight', 'sphere', C.white, V(0.028, 0.042, 0.042), V(0.021, 0.021, 0.012), V(0, 0, 0)),
      node('highlight2', 'sphere', C.white, V(-0.024, -0.04, 0.04), V(0.012, 0.012, 0.01), V(0, 0, 0)),
      node('lash', 'lash', C.lash, V(0, 0.012, 0.03), V(1, 1, 1), V(0, 0, 0)),
    ]);
}

function bow(name, pos, size, rotZ = 0) {
  return node(name, null, null, pos, V(size, size, size), V(0, 0, rotZ), [
    node('loopL', 'sphere', C.cream, V(-0.09, 0.01, 0), V(0.10, 0.055, 0.035), V(0, 0, 0.5)),
    node('loopR', 'sphere', C.cream, V(0.09, 0.01, 0), V(0.10, 0.055, 0.035), V(0, 0, -0.5)),
    node('knot', 'sphere', C.cream, V(0, 0, 0.015), V(0.038, 0.038, 0.03), V(0, 0, 0)),
    node('tailL', 'sphere', C.cream, V(-0.045, -0.085, -0.01), V(0.033, 0.068, 0.02), V(0, 0, 0.25)),
    node('tailR', 'sphere', C.cream, V(0.045, -0.085, -0.01), V(0.033, 0.068, 0.02), V(0, 0, -0.25)),
  ]);
}

function arm(side) {
  return node(side < 0 ? 'armL' : 'armR', null, null,
    V(0.29 * side, 1.10, 0), V(1, 1, 1), V(0, 0, 0.16 * side), [
      node('sleeve', 'sphere', C.dress, V(0.03 * side, -0.03, 0), V(0.115, 0.125, 0.115), V(0, 0, 0)),
      node('cuff', 'sphere', C.cream, V(0.045 * side, -0.14, 0), V(0.075, 0.05, 0.075), V(0, 0, 0)),
      node('forearm', 'sphere', C.skin, V(0.055 * side, -0.26, 0.01), V(0.052, 0.14, 0.052), V(0, 0, 0.06 * side)),
      node('hand', 'sphere', C.skin, V(0.065 * side, -0.40, 0.015), V(0.055, 0.06, 0.055), V(0, 0, 0)),
    ]);
}

function leg(side) {
  return node(side < 0 ? 'legL' : 'legR', null, null,
    V(0.15 * side, 0.54, 0), V(1, 1, 1), V(0, 0, 0), [
      node('thigh', 'sphere', C.skin, V(0, -0.16, 0), V(0.075, 0.19, 0.075), V(0, 0, 0)),
      node('sock', 'sphere', C.white, V(0, -0.36, 0), V(0.062, 0.11, 0.062), V(0, 0, 0)),
      node('shoe', 'sphere', C.shoe, V(0, -0.475, 0.045), V(0.075, 0.05, 0.115), V(0, 0, 0)),
    ]);
}

function sideLock(side) {
  const curls = [];
  const drops = [
    [0.44, 0.34, 0.06, 0.128], [0.48, 0.14, 0.04, 0.12],
    [0.455, -0.06, 0.05, 0.106], [0.48, -0.24, 0.02, 0.09],
    [0.435, -0.38, 0.03, 0.074],
  ];
  drops.forEach(([x, y, z, r], i) => {
    curls.push(node(`curl${i}`, 'sphere', i % 2 ? C.hairDark : C.hair,
      V(x * side, y, z), V(r, r * 1.12, r), V(0, 0, 0)));
  });
  return node(side < 0 ? 'lockL' : 'lockR', null, null,
    V(0, 0, 0), V(1, 1, 1), V(0, 0, 0), curls);
}

// The full chibi scene. Pure data, so tests can inspect it
// without a GL context. Origin at the feet, ~2 units tall:
// head diameter ~0.94, body ~1.08 (two-head proportions).
export function createChibiScene() {
  const head = node('head', null, null, V(0, 1.16, 0), V(1, 1, 1), V(0, 0, 0), [
    node('hairBack', 'hairBack', C.hairDark, V(0, 0.36, -0.055),
      V(0.53, 0.58, 0.51), V(0, 0, 0)),
    node('skull', 'sphere', C.skin, V(0, 0.34, 0), V(0.465, 0.44, 0.425), V(0, 0, 0)),
    node('earL', 'sphere', C.skin, V(-0.45, 0.28, 0), V(0.045, 0.07, 0.06), V(0, 0, 0)),
    node('earR', 'sphere', C.skin, V(0.45, 0.28, 0), V(0.045, 0.07, 0.06), V(0, 0, 0)),
    node('hairCap', 'hairCap', C.hair, V(0, 0.375, -0.015),
      V(0.50, 0.475, 0.465), V(0, 0, 0)),
    // Bangs tufts along the hairline.
    node('bangL', 'sphere', C.hair, V(-0.235, 0.565, 0.355), V(0.115, 0.14, 0.085), V(0.25, 0, 0.18)),
    node('bangC', 'sphere', C.hair, V(0, 0.59, 0.385), V(0.125, 0.15, 0.085), V(0.25, 0, 0)),
    node('bangR', 'sphere', C.hair, V(0.235, 0.565, 0.355), V(0.115, 0.14, 0.085), V(0.25, 0, -0.18)),
    sideLock(-1),
    sideLock(1),
    bow('hairRibbon', V(-0.40, 0.66, 0.20), 1.25, 0.35),
    node('browL', 'sphere', C.hairDark, V(-0.165, 0.475, 0.405), V(0.07, 0.014, 0.02), V(0, 0.15, 0.08)),
    node('browR', 'sphere', C.hairDark, V(0.165, 0.475, 0.405), V(0.07, 0.014, 0.02), V(0, -0.15, -0.08)),
    eye(-1),
    eye(1),
    node('nose', 'sphere', C.skinShade, V(0, 0.225, 0.43), V(0.018, 0.014, 0.014), V(0, 0, 0)),
    node('blushL', 'sphere', C.blush, V(-0.275, 0.20, 0.345), V(0.075, 0.04, 0.02), V(0, 0.5, 0), [], 0.55),
    node('blushR', 'sphere', C.blush, V(0.275, 0.20, 0.345), V(0.075, 0.04, 0.02), V(0, -0.5, 0), [], 0.55),
    node('smile', 'smile', C.mouth, V(0, 0.155, 0.42), V(1, -1, 1), V(0, 0, 0)),
    node('mouth', 'sphere', C.mouth, V(0, 0.125, 0.415), V(0.05, 0.01, 0.018), V(0, 0, 0)),
  ]);
  const body = node('body', null, null, V(0, 0, 0), V(1, 1, 1), V(0, 0, 0), [
    leg(-1),
    leg(1),
    node('skirt', 'skirt', C.dress, V(0, 0.70, 0), V(1, 0.52, 1), V(0, 0, 0)),
    node('hem', 'hem', C.cream, V(0, 0.455, 0), V(1, 1, 1), V(0, 0, 0)),
    node('torso', 'torso', C.dress, V(0, 1.02, 0), V(1, 0.34, 1), V(0, 0, 0)),
    node('waist', 'waist', C.cream, V(0, 0.90, 0), V(1, 1, 1), V(0, 0, 0)),
    bow('waistBow', V(0, 0.90, 0.32), 0.72),
    node('collar', 'collar', C.cream, V(0, 1.125, 0.01), V(1.05, 0.5, 1.05), V(0.18, 0, 0)),
    bow('chestBow', V(0, 1.06, 0.27), 0.8),
    node('neck', 'sphere', C.skin, V(0, 1.17, 0), V(0.09, 0.09, 0.09), V(0, 0, 0)),
    arm(-1),
    arm(1),
  ]);
  return node('root', null, null, V(0, 0, 0), V(1, 1, 1), V(0, 0, 0), [body, head]);
}

export function chibiPartNames(scene = createChibiScene()) {
  const names = [];
  const walk = (n) => { names.push(n.name); n.children.forEach(walk); };
  walk(scene);
  return names;
}

// --- renderer -------------------------------------------------
const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
uniform mat4 uMvp;
uniform mat4 uModel;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;
const FRAG = `
precision mediump float;
uniform vec3 uColor;
uniform float uAlpha;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(0.45, 0.75, 0.65));
  float diff = max(dot(n, lightDir), 0.0);
  float toon = floor(diff * 3.0) / 3.0;
  float shade = 0.66 + 0.34 * mix(diff, toon, 0.55);
  vec3 viewDir = normalize(vec3(0.0, 1.05, 4.6) - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0) * 0.22;
  vec3 col = uColor * shade + rim * vec3(1.0, 0.95, 0.85);
  gl_FragColor = vec4(col, uAlpha);
}`;

export function createFelis3D(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true, antialias: true, depth: true,
      powerPreference: 'low-power',
    }) || canvas.getContext('experimental-webgl');
  } catch { gl = null; }
  if (!gl) return null;

  const compile = (type, src) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const loc = {
    pos: gl.getAttribLocation(program, 'aPos'),
    normal: gl.getAttribLocation(program, 'aNormal'),
    mvp: gl.getUniformLocation(program, 'uMvp'),
    model: gl.getUniformLocation(program, 'uModel'),
    color: gl.getUniformLocation(program, 'uColor'),
    alpha: gl.getUniformLocation(program, 'uAlpha'),
  };

  const buffers = new Map();
  const bufferFor = (name) => {
    if (!buffers.has(name)) {
      const geo = GEO[name]();
      const make = (target, data, Type) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(target, buf);
        gl.bufferData(target, new Type(data), gl.STATIC_DRAW);
        return buf;
      };
      buffers.set(name, {
        pos: make(gl.ARRAY_BUFFER, geo.positions, Float32Array),
        normal: make(gl.ARRAY_BUFFER, geo.normals, Float32Array),
        index: make(gl.ELEMENT_ARRAY_BUFFER, geo.indices, Uint16Array),
        count: geo.indices.length,
      });
    }
    return buffers.get(name);
  };

  const scene = createChibiScene();
  const byName = new Map();
  const index = (n) => {
    if (!byName.has(n.name)) byName.set(n.name, n);
    n.children.forEach(index);
  };
  index(scene);
  const part = (name) => byName.get(name);

  const state = {
    enabled: true,
    reduced: false,
    mouth: 0, mouthTarget: 0,
    blinkPhase: 1, // >=1: eyes open
    gazeX: 0, gazeY: 0, gazeTX: 0, gazeTY: 0, tilt: 0, tiltT: 0,
    moving: 0, walkPhase: 0, facing: 0,
    talking: false, listening: false,
    hopPhase: 1,
  };
  let raf = 0;
  let lastFrame = 0;
  let lastTime = performance.now();
  let lost = false;

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    stop();
    api.onLost?.();
  });

  function drawNode(n, parent) {
    let m = multiply(parent, translate(n.pos[0], n.pos[1], n.pos[2]));
    if (n.rot[1]) m = multiply(m, rotateY(n.rot[1]));
    if (n.rot[0]) m = multiply(m, rotateX(n.rot[0]));
    if (n.rot[2]) m = multiply(m, rotateZ(n.rot[2]));
    m = multiply(m, scaleM(n.scale[0], n.scale[1], n.scale[2]));
    if (n.geo) {
      const buf = bufferFor(n.geo);
      gl.uniformMatrix4fv(loc.model, false, m);
      gl.uniformMatrix4fv(loc.mvp, false, multiply(viewProj, m));
      gl.uniform3fv(loc.color, n.color);
      gl.uniform1f(loc.alpha, n.alpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
      gl.enableVertexAttribArray(loc.pos);
      gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.normal);
      gl.enableVertexAttribArray(loc.normal);
      gl.vertexAttribPointer(loc.normal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.index);
      gl.drawElements(gl.TRIANGLES, buf.count, gl.UNSIGNED_SHORT, 0);
    }
    for (const child of n.children) drawNode(child, m);
  }

  let viewProj = identity();
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const aspect = canvas.width / canvas.height;
    viewProj = multiply(
      perspective(0.52, aspect, 0.1, 20),
      multiply(translate(0, -1.0, -4.55), rotateX(0.03)),
    );
  }

  const ease = (current, target, dt, rate = 7) =>
    current + (target - current) * Math.min(1, dt * rate);

  function pose(now, dt) {
    const t = now / 1000;
    const s = state;
    s.mouth = ease(s.mouth, s.mouthTarget, dt, 18);
    s.gazeX = ease(s.gazeX, s.gazeTX, dt, 5);
    s.gazeY = ease(s.gazeY, s.gazeTY, dt, 5);
    s.tilt = ease(s.tilt, s.tiltT, dt, 4);
    if (s.blinkPhase < 1) s.blinkPhase = Math.min(1, s.blinkPhase + dt / 0.19);
    if (s.hopPhase < 1) s.hopPhase = Math.min(1, s.hopPhase + dt / 0.45);
    const walking = s.moving !== 0 && !s.reduced;
    if (walking) s.walkPhase += dt * 7.5;
    s.facing = ease(s.facing, walking ? s.moving * 0.55 : 0, dt, 3.5);

    const breathe = s.reduced ? 0 : Math.sin(t * 1.15) * 0.006;
    const bob = walking ? Math.abs(Math.sin(s.walkPhase)) * 0.022 : 0;
    const hop = s.hopPhase < 1 ? Math.sin(s.hopPhase * Math.PI) * 0.11 : 0;
    const root = part('root');
    root.pos = [0, bob + hop, 0];
    root.scale = [1 + breathe, 1 - breathe * 0.6, 1];
    root.rot = [0, s.facing, walking ? Math.sin(s.walkPhase) * 0.035 : 0];

    const head = part('head');
    const nod = s.talking ? s.mouth * 0.055 : 0;
    const listenLean = s.listening ? 0.10 : 0;
    head.rot = [
      s.gazeY * 0.16 + nod + (s.reduced ? 0 : Math.sin(t * 0.7) * 0.012),
      s.gazeX * 0.38,
      s.tilt + listenLean + (s.reduced ? 0 : Math.sin(t * 0.53) * 0.02),
    ];

    const blink = s.blinkPhase < 1
      ? 1 - Math.sin(s.blinkPhase * Math.PI) * 0.92 : 1;
    for (const name of ['eyeL', 'eyeR']) {
      const eyeNode = part(name);
      eyeNode.scale = [1, Math.max(0.06, blink), 1];
      eyeNode.pos[0] = (name === 'eyeL' ? -0.165 : 0.165) + s.gazeX * 0.018;
      eyeNode.pos[1] = 0.315 - s.gazeY * 0.012;
    }
    const mouthNode = part('mouth');
    mouthNode.scale = [
      0.05 - s.mouth * 0.014,
      0.008 + s.mouth * 0.052,
      0.018,
    ];
    part('smile').alpha = 1 - Math.min(1, s.mouth * 2.2);

    const swing = walking ? Math.sin(s.walkPhase) : 0;
    part('legL').rot = [swing * 0.55, 0, 0];
    part('legR').rot = [-swing * 0.55, 0, 0];
    const hopArms = s.hopPhase < 1 ? Math.sin(s.hopPhase * Math.PI) : 0;
    part('armL').rot = [-swing * 0.45, 0, -0.16 - hopArms * 0.85];
    part('armR').rot = [swing * 0.45, 0, 0.16 + hopArms * 0.85];
    // Hair locks sway a touch behind the walk / idle breeze.
    const sway = s.reduced ? 0
      : Math.sin(t * 1.6) * 0.02 + (walking ? Math.sin(s.walkPhase) * 0.05 : 0);
    part('lockL').rot = [0, 0, sway];
    part('lockR').rot = [0, 0, sway];
    part('hairRibbon').rot = [0, 0, 0.35 + sway * 1.6];
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!state.enabled || lost || document.hidden) return;
    if (now - lastFrame < 33) return; // ~30fps is plenty here
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastFrame = now;
    lastTime = now;
    resize();
    pose(now, dt);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawNode(scene, identity());
  }
  function start() {
    if (!raf && !lost) {
      lastTime = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.enabled) start();
  });
  start();

  const api = {
    onLost: null,
    setEnabled(enabled) {
      state.enabled = enabled;
      if (enabled) start();
    },
    setReduced(reduced) { state.reduced = reduced; },
    setMouth(level) { state.mouthTarget = Math.max(0, Math.min(1, level)); },
    blink() { if (!state.reduced) state.blinkPhase = 0; },
    gaze(x, y = 0, tilt = 0) {
      state.gazeTX = Math.max(-1, Math.min(1, x));
      state.gazeTY = Math.max(-1, Math.min(1, y));
      state.tiltT = tilt;
    },
    setMoving(direction) { state.moving = direction; },
    setTalking(talking) { state.talking = talking; },
    setListening(listening) { state.listening = listening; },
    hop() { if (!state.reduced) state.hopPhase = 0; },
  };
  return api;
}
