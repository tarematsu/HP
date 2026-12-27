/*! fflate
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
function Je(t, e) {
  const n = [0];
  for (let i = 1; i < t.length; i++) n.push(n.at(-1) + Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]));
  const s = Math.max(0, Math.min(1, e)) * n.at(-1);
  let r = 1;
  for (; r < t.length - 1 && n[r] < s; ) r++;
  const o = (s - n[r - 1]) / Math.max(1e-9, n[r] - n[r - 1]);
  return t[r - 1].map((i, u) => i + (t[r][u] - i) * o);
}
const It = (t) => t.slice(1).reduce((e, n, s) => e + Math.hypot(n[0] - t[s][0], n[1] - t[s][1]), 0);
function Kn(t, e) {
  let n = 0;
  const s = It(t), r = [];
  for (let i = 1; i < t.length; i++) {
    const u = t[i - 1], v = t[i], y = v[0] - u[0], m = v[1] - u[1], c = Math.hypot(y, m);
    for (let h = 1; h < e.length; h++) {
      const f = e[h - 1], l = e[h], d = l[0] - f[0], p = l[1] - f[1], b = y * p - m * d;
      if (Math.abs(b) < 1e-9) continue;
      const a = ((f[0] - u[0]) * p - (f[1] - u[1]) * d) / b, g = ((f[0] - u[0]) * m - (f[1] - u[1]) * y) / b;
      a >= -1e-8 && a <= 1 + 1e-8 && g >= -1e-8 && g <= 1 + 1e-8 && r.push((n + a * c) / s);
    }
    n += c;
  }
  const o = r.filter((i, u) => r.findIndex((v) => Math.abs(i - v) < 1e-7) === u);
  if (o.length !== 1) throw new RangeError("Each tier must cross every column exactly once");
  return o[0];
}
function Tn(t) {
  const e = !!(t.seams?.length || t.tiers?.length), n = t.seams?.length || (t.columns ?? 8), s = t.seams?.length ? t.seams : Array.from({ length: n }, (m, c) => [Je(t.waist, c / (n - 1)), Je(t.hem, c / (n - 1))]);
  if (e && s.some((m) => It(m) < 1)) throw new RangeError("Columns must have nonzero source length");
  const r = s.map((m) => [0, ...t.tiers?.length ? t.tiers.map((c) => Kn(m, c)) : [0.5], 1]);
  for (const m of r) if (m.some((c, h) => h > 0 && c - m[h - 1] < 1e-3)) throw new RangeError("Tier intersections must be ordered from waist to hem, with nonzero links");
  const o = r[0].length - 1, i = e ? Math.max(2, Math.ceil(((t.rows ?? 5) - 1) / o)) : 0, u = e ? o * i + 1 : t.rows ?? 5, v = new Float64Array(u * n * 2), y = [];
  for (let m = 0; m < n; m++) {
    y[m] = [];
    for (let c = 0; c < u; c++) {
      const h = e ? Math.min(o - 1, Math.floor(c / i)) : 0, f = e ? (c - h * i) / i : c / (u - 1), l = e ? r[m][h] + (r[m][h + 1] - r[m][h]) * f : f;
      y[m].push(l), v.set(Je(s[m], l), (c * n + m) * 2);
    }
  }
  if (e) for (let m = 0; m < u - 1; m++) for (let c = 0; c < n - 1; c++) {
    const h = (m * n + c) * 2, f = h + 2, l = h + n * 2, d = l + 2, p = (b, a, g) => (v[a] - v[b]) * (v[g + 1] - v[b + 1]) - (v[a + 1] - v[b + 1]) * (v[g] - v[b]);
    if (p(h, f, d) <= 1e-6 || p(h, d, l) <= 1e-6) throw new RangeError("Columns must be ordered left to right without crossing");
  }
  return { custom: e, cols: n, rows: u, rest: v, seams: s, joints: r, fractions: y, lengths: s.map(It), top: s.map((m) => m[0]) };
}
const pe = (t, e, n) => {
  (typeof t != "number" || !Number.isFinite(t)) && n.push(`${e}: expected a finite number`);
}, Me = (t, e, n) => {
  pe(t, e, n), typeof t == "number" && t <= 0 && n.push(`${e}: must be positive`);
}, Ne = (t, e, n) => {
  pe(t, e, n), typeof t == "number" && t < 0 && n.push(`${e}: must be nonnegative`);
}, Qn = (t, e, n) => {
  Ne(t, e, n), typeof t == "number" && (!Number.isInteger(t) || t > 8) && n.push(`${e}: expected an integer from 0 to 8`);
}, Re = (t, e, n) => {
  Me(t, e, n), typeof t == "number" && !Number.isInteger(t) && n.push(`${e}: expected an integer`);
}, at = (t, e, n) => {
  pe(t, e, n), typeof t == "number" && !Number.isInteger(t) && n.push(`${e}: expected an integer`);
}, bt = (t, e, n) => {
  (typeof t != "string" || !t.trim()) && n.push(`${e}: expected a non-empty string`);
}, Oe = (t, e = 0, n = 1 / 0) => (s, r, o) => {
  if (!Array.isArray(s)) {
    o.push(`${r}: expected an array`);
    return;
  }
  (s.length < e || s.length > n) && o.push(`${r}: expected ${e}..${n} items`), s.forEach((i, u) => t(i, `${r}[${u}]`, o));
}, ye = Oe(pe, 2, 2), Ae = (t, e, n) => {
  ye(t, e, n), Array.isArray(t) && t.length === 2 && t[0] >= t[1] && n.push(`${e}: start must be less than end`);
}, de = (t, e = []) => (n, s, r) => {
  if (!n || typeof n != "object" || Array.isArray(n)) {
    r.push(`${s}: expected an object`);
    return;
  }
  const o = n;
  for (const [i, u] of Object.entries(t))
    o[i] === void 0 && e.includes(i) || u(o[i], `${s}.${i}`, r);
}, mt = { cx: pe, cy: pe, rx: Me, ry: Me }, Pe = de(mt), Qe = Oe(ye, 3), ze = Oe(ye, 2), et = (t, e, n) => {
  pe(t, e, n), typeof t == "number" && (t < 0 || t > 1) && n.push(`${e}: must be between 0 and 1`);
}, es = (t) => de({
  version: (e, n, s) => {
    e !== 1 && s.push(`${n}: only version 1 is supported`);
  },
  image: de({ width: Re, height: Re }),
  head: de({
    ...mt,
    shiftX: pe,
    shiftY: pe,
    pivotX: pe,
    pivotY: pe,
    maxRoll: pe,
    weightBand: Ae,
    turnBand: Ae,
    weightOutline: Qe,
    weightFeather: Me
  }, ["weightOutline", "weightFeather"]),
  body: de({
    pivotX: pe,
    pivotY: pe,
    maxRoll: pe,
    breathBand: Ae,
    rollBand: Ae,
    chest: Pe,
    shoulders: Oe(Pe),
    hip: de({ shift: pe, band: Ae })
  }, ["hip"]),
  face: de({
    nose: Pe,
    mouth: Pe,
    eyeA: Pe,
    eyeB: Pe,
    earL: Pe,
    earR: Pe,
    brow: de({ ...mt, band: Ae }),
    jaw: de({ ...mt, band: Ae })
  }),
  buns: de({ bunL: Pe, bunR: Pe }, ["bunL", "bunR"]),
  eyes: Oe(de({
    opening: Qe,
    roi: Qe,
    x0: pe,
    x1: pe,
    top: Oe(pe, 24, 24),
    bot: Oe(pe, 24, 24)
  }, t ? ["x0", "x1", "top", "bot"] : []), 2, 2),
  mouth: de({
    cx: pe,
    cy: pe,
    angle: pe,
    halfLen: Me,
    bow: pe,
    area: de({ ...mt, angle: pe })
  }),
  cheeks: Oe(ye, 2, 2),
  strands: Oe(de({ name: bt, nodes: ze, sigma: Me, k: Me, max: Me })),
  accessories: Oe(de({
    name: bt,
    pivot: ye,
    tip: ye,
    split: et,
    box: Oe(at, 4, 4),
    color: de({ redness: et, minRed: pe })
  })),
  hand: de({
    outline: Qe,
    jaw: ze,
    jawRange: Ae,
    background: Qe,
    elbow: ye,
    wrist: ye,
    knuckle: ye,
    contact: ye,
    forearmShare: et,
    armBand: Ae,
    wristBand: Ae,
    handBand: Ae,
    fingerXBand: Ae,
    fingerYBand: Ae,
    pinBand: Ae
  }),
  cloth: Oe(de({
    name: bt,
    outline: Qe,
    waist: ze,
    hem: ze,
    columns: Re,
    rows: Re,
    stiffness: Me,
    damping: Me,
    max: Me,
    tierGain: Me,
    highModeDamping: Me,
    responseGain: Me,
    swing: Me,
    follow: et,
    cohesion: Qn,
    wind: Ne,
    behind: (e, n, s) => {
      typeof e != "boolean" && s.push(`${n}: expected a boolean`);
    },
    parent: bt,
    scale: Me,
    seams: Oe(ze, 0, 64),
    tiers: Oe(ze, 0, 8)
  }, ["tierGain", "highModeDamping", "seams", "tiers", "responseGain", "columns", "rows", "stiffness", "damping", "max", "swing", "follow", "cohesion", "wind", "behind", "parent", "scale"])),
  legs: de({
    spine: et,
    bob: Ne,
    twist: Ne,
    pelvis: ye,
    shift: Ne,
    tilt: Ne,
    bend: Ne,
    band: Ae,
    split: ze,
    left: de({ hip: ye, knee: ye, ankle: ye }),
    right: de({ hip: ye, knee: ye, ankle: ye })
  }, ["spine", "bob", "twist"]),
  arms: de({
    swing: Ne,
    bend: Ne,
    inward: et,
    left: de({ shoulder: ye, elbow: ye, wrist: ye, split: ze }),
    right: de({ shoulder: ye, elbow: ye, wrist: ye, split: ze })
  }, ["swing", "bend", "inward"]),
  mesh: de({
    baseCell: Re,
    fine: de({
      x0: at,
      x1: at,
      y0: at,
      y1: at,
      cell: Re
    }),
    handCell: Re,
    tasselCell: Re,
    eyeBallCell: Re,
    eyeCell: Re,
    spriteCell: Re,
    clothCell: Re
  }, ["clothCell"]),
  view: de({ padTop: pe, padSide: pe, gazeCenter: ye, irisTravel: Me }, ["gazeCenter", "irisTravel"])
}, ["buns", "strands", "accessories", "hand", "cloth", "legs", "arms"]);
function Ln(t, e = {}) {
  const n = [];
  if (es(e.draft ?? !1)(t, "rig", n), n.length) return n;
  const s = t;
  s.eyes.forEach((o, i) => {
    const u = ["x0", "x1", "top", "bot"];
    if (!(e.draft && u.every((v) => o[v] === void 0))) {
      if (u.some((v) => o[v] === void 0)) {
        n.push(`rig.eyes[${i}]: supply all x0/x1/top/bot fields or omit all in a draft`);
        return;
      }
      o.x0 >= o.x1 && n.push(`rig.eyes[${i}].x1: must exceed x0`), o.top.some((v, y) => v > o.bot[y]) && n.push(`rig.eyes[${i}].top: must not exceed bottom curve`);
    }
  }), (s.mesh.fine.x0 >= s.mesh.fine.x1 || s.mesh.fine.y0 >= s.mesh.fine.y1) && n.push("rig.mesh.fine: rectangle must have positive area"), (s.view.padTop <= -1 || s.view.padTop >= 1 || s.view.padSide <= -0.5) && n.push("rig.view: margins must leave a positive viewport");
  for (const [o, i] of (s.strands ?? []).entries())
    i.nodes.some((u, v) => v > 0 && u[0] === i.nodes[v - 1][0] && u[1] === i.nodes[v - 1][1]) && n.push(`rig.strands[${o}].nodes: consecutive nodes must differ`);
  for (const [o, i] of (s.accessories ?? []).entries())
    (i.box[0] < 0 || i.box[1] < 0 || i.box[2] > s.image.width || i.box[3] > s.image.height) && n.push(`rig.accessories[${o}].box: rectangle must stay inside the image`), (i.split <= 0 || i.split >= 1) && n.push(`rig.accessories[${o}].split: must be strictly between 0 and 1`), i.pivot.every((u, v) => u === i.tip[v]) && n.push(`rig.accessories[${o}].tip: must differ from pivot`), (i.box[0] >= i.box[2] || i.box[1] >= i.box[3]) && n.push(`rig.accessories[${o}].box: rectangle must have positive area`);
  const r = /* @__PURE__ */ new Set();
  if (s.legs) {
    (s.legs.twist ?? 0) > 15 && n.push("rig.legs.twist: must be between 0 and 15 degrees");
    const o = s.legs;
    for (const i of ["left", "right"]) {
      const u = o[i];
      o.band[0] < u.hip[1] && u.hip[1] < u.knee[1] && u.knee[1] < u.ankle[1] || n.push(`rig.legs.${i}: require band start < hip y < knee y < ankle y`);
    }
    o.split.some((i, u) => u > 0 && i[1] <= o.split[u - 1][1]) && n.push("rig.legs.split: y coordinates must increase");
  }
  if (s.arms) {
    (s.arms.swing ?? 4) > 10 && n.push("rig.arms.swing: must be between 0 and 10 degrees"), (s.arms.bend ?? 6) > 12 && n.push("rig.arms.bend: must be between 0 and 12 degrees");
    for (const o of ["left", "right"]) {
      const i = s.arms[o], u = `rig.arms.${o}`;
      i.shoulder[1] < i.elbow[1] && i.elbow[1] < i.wrist[1] || n.push(`${u}: require shoulder y < elbow y < wrist y`);
      for (const [v, y] of Object.entries({ shoulder: [i.shoulder], elbow: [i.elbow], wrist: [i.wrist], split: i.split }))
        y.some(([m, c]) => m < 0 || c < 0 || m >= s.image.width || c >= s.image.height) && n.push(`${u}.${v}: points must stay inside the image`);
      if (i.split.some((v, y) => y > 0 && v[1] <= i.split[y - 1][1]))
        n.push(`${u}.split: y coordinates must increase`);
      else {
        const v = (y) => {
          let m = 0;
          for (; m < i.split.length - 2 && y > i.split[m + 1][1]; ) m++;
          const c = i.split[m], h = i.split[m + 1], f = Math.max(0, Math.min(1, (y - c[1]) / (h[1] - c[1])));
          return c[0] + (h[0] - c[0]) * f;
        };
        [i.elbow, i.wrist].some(([y, m]) => o === "left" ? v(m) <= y : v(m) >= y) && n.push(`${u}.split: must lie on the body side of elbow and wrist`);
      }
    }
  }
  for (const [o, i] of (s.cloth ?? []).entries()) {
    if ((!/^[A-Za-z0-9_-]+$/.test(i.name) || r.has(i.name)) && n.push(`rig.cloth[${o}].name: must be a unique layer-safe name`), i.parent !== void 0 && !r.has(i.parent) && n.push(`rig.cloth[${o}].parent: must name an earlier cloth entry`), ((i.columns ?? 2) < 2 || (i.rows ?? 2) < 2) && n.push(`rig.cloth[${o}]: columns and rows must be at least 2`), i.seams?.length === 1 && n.push(`rig.cloth[${o}].seams: at least two columns required`), i.seams?.length || i.tiers?.length) {
      i.seams?.some((u) => u.some((v, y) => y > 0 && v[1] <= u[y - 1][1])) && n.push(`rig.cloth[${o}].seams: y must increase from waist to hem`);
      try {
        Tn(i);
      } catch (u) {
        n.push(`rig.cloth[${o}]: ${u instanceof Error ? u.message : String(u)}`);
      }
    }
    r.add(i.name);
  }
  return n;
}
function Vt(t) {
  const e = Ln(t);
  if (e.length) throw new Error(`Invalid rig:
${e.join(`
`)}`);
  return structuredClone(t);
}
const Fn = /* @__PURE__ */ new WeakMap();
function ts(t, e) {
  Fn.set(t, e);
}
function ns(t) {
  return t && Fn.get(t);
}
const ss = (t, e, n) => {
  const s = Math.min(1, Math.max(0, (n - t) / (e - t)));
  return s * s * (3 - 2 * s);
}, rs = 16;
function kn(t) {
  const e = t?.weightOutline;
  if (!Array.isArray(e) || e.length < 3) return null;
  const n = Number.isFinite(t.weightFeather) && t.weightFeather > 0 ? t.weightFeather : rs;
  function s(r, o) {
    let i = !1, u = 1 / 0;
    for (let v = 0, y = e.length - 1; v < e.length; y = v++) {
      const [m, c] = e[y], [h, f] = e[v];
      c > o != f > o && r < m + (o - c) * (h - m) / (f - c) && (i = !i);
      const l = h - m, d = f - c, p = Math.min(1, Math.max(0, ((r - m) * l + (o - c) * d) / (l * l + d * d || 1)));
      u = Math.min(u, Math.hypot(r - m - l * p, o - c - d * p));
    }
    return i ? 0 : u;
  }
  return (r, o) => 1 - ss(0, n, s(r, o));
}
const tt = (t, e, n) => Math.max(e, Math.min(n, t)), $e = (t, e, n) => {
  const s = tt((n - t) / (e - t), 0, 1);
  return s * s * (3 - 2 * s);
}, Ot = (t, e) => Math.hypot(t[0] - e[0], t[1] - e[1]), vt = (t, e, n) => {
  const s = t[0] - e[0], r = t[1] - e[1], o = Math.cos(n), i = Math.sin(n);
  return [e[0] + s * o - r * i, e[1] + s * i + r * o];
};
function nn(t, e, n, s) {
  const r = Ot(t, e), o = Ot(n, s), i = (e[0] - t[0]) / r, u = (e[1] - t[1]) / r, v = (s[0] - n[0]) / o, y = (s[1] - n[1]) / o, m = o / r, c = [
    v * m * i + y * u,
    v * m * u - y * i,
    y * m * i - v * u,
    y * m * u + v * i
  ];
  return [...c, n[0] - c[0] * t[0] - c[1] * t[1], n[1] - c[2] * t[0] - c[3] * t[1]];
}
const sn = (t, e) => [e[0] * t[0] + e[1] * t[1] + e[4], e[2] * t[0] + e[3] * t[1] + e[5]], Ft = Object.freeze({ spine: 0.7, bob: 2, twist: 0 });
function os(t, e, n = null) {
  if (!t) return null;
  const s = [t.left, t.right].map((R, D) => {
    const k = Ot(R.hip, R.knee), E = Ot(R.knee, R.ankle), L = Math.min(k, E) * 0.05, F = Math.hypot(k, L), P = Math.hypot(E, L), Y = R.ankle[0] - R.hip[0], O = R.ankle[1] - R.hip[1], G = Y * (R.knee[1] - R.hip[1]) - O * (R.knee[0] - R.hip[0]);
    return { ...R, u: F, v: P, depth: L, lateral: G / Math.hypot(Y, O), side: Math.sign(G) || (D ? 1 : -1) };
  }), r = kn(n), o = (t.twist ?? 0) > 0, i = (t.twist ?? 0) * Math.PI / 180, u = Math.max(1, ...s.map((R) => Math.abs(R.hip[0] - t.pelvis[0]) * 1.35)), v = Math.max(e.chest.rx, ...e.shoulders.map((R) => Math.abs(R.cx - e.chest.cx) + R.rx)), y = [0, 0], m = [0, 0];
  let c = 0;
  const h = (R, D, k, E) => {
    const L = R - D, F = Math.max(0, 1 - (L / k) ** 2);
    return L * (Math.cos(E) - 1) + k * 0.75 * F * F * Math.sin(E);
  }, f = [0, 0, 0], l = [0, 0, 0];
  let d = 0, p = 0, b = 0, a = 0, g;
  function M(R, D) {
    const k = tt(R.weightShift ?? 0, -1, 1), E = Math.min(Math.max(D, 0), 0.05), L = m[0], F = o ? i * tt(0.4 * k + (E ? 0.6 * Math.tanh((k - b) / E) : 0), -1, 1) : 0;
    if (!E)
      o && (y.fill(F), m.fill(0), c = 0), f.fill(k), l.fill(0), d = 0, p = 0;
    else {
      const P = (t.bob ?? Ft.bob) * Math.min(1, Math.abs(k - b) / E / 1.5), Y = Math.ceil(E * 240), O = E / Y;
      for (let G = 0; G < Y; G++) {
        for (let q = 0; q < 3; q++) {
          const te = q ? f[q - 1] : k;
          l[q] += (576 * (te - f[q]) - 2 * 0.9 * 24 * l[q]) * O, f[q] += l[q] * O;
        }
        if (o) for (let q = 0; q < 2; q++) {
          const te = q ? y[0] : F;
          m[q] += (196 * (te - y[q]) - 2 * 0.95 * 14 * m[q]) * O, y[q] += m[q] * O;
        }
        p += (576 * (P - d) - 2 * 0.9 * 24 * p) * O, d += p * O;
      }
    }
    o && E && (c = (m[0] - L) / E), b = k, a++;
  }
  const x = Math.min(...s.map((R) => R.ankle[1]));
  let A, _, H;
  function oe(R) {
    const D = tt(R.weightShift ?? 0, -1, 1), k = tt(R.bodyAngleX ?? 0, -10, 10);
    if (D === A && k === _ && a === g) return H;
    A = D, _ = k, g = a;
    const E = -t.tilt * D, L = t.shift * D + k / 10 * (e.hip?.shift ?? t.shift), F = o ? a ? y[0] : i * 0.4 * D : 0, P = o ? -(1 - (t.spine ?? Ft.spine)) * (a ? y[1] : F) : 0, Y = (C) => {
      const V = vt(C, t.pelvis, E);
      return o && (V[0] += h(C[0], t.pelvis[0], u, F)), V[0] += L, V;
    }, O = s.map((C) => Y(C.hip)), G = s.map((C, V) => C.lateral + C.side * t.bend * Math.max(0, V ? -D : D) ** 2), q = D * D + (k / 10) ** 2, te = t.bend ** 2 / Math.min(...s.map((C) => C.u + C.v)) * q, ne = (C) => (C + Math.hypot(C, te)) / 2;
    let Q = d + t.bend ** 2 / Math.min(...s.map((C) => C.u + C.v)) * D * D;
    for (let C = 0; C < s.length; C++) {
      const V = s[C], w = O[C], T = w[0] - V.ankle[0], S = Math.sqrt(Math.max(0, V.u * V.u - G[C] ** 2)) + Math.sqrt(Math.max(0, V.v * V.v - G[C] ** 2)), j = V.ankle[1] - Math.sqrt(Math.max(0, S * S - T * T)) - w[1];
      Q += ne(j - Q);
    }
    const re = s.map((C, V) => {
      const w = [O[V][0], O[V][1] + Q], T = C.ankle;
      if (!D && !k && !d && !F) return {
        hip: C.hip,
        knee: C.knee,
        ankle: T,
        hip3: [...C.hip, 0],
        knee3: [...C.knee, C.depth],
        ankle3: [...T, 0],
        upper: [1, 0, 0, 1, 0, 0],
        lower: [1, 0, 0, 1, 0, 0]
      };
      const S = T[0] - w[0], j = T[1] - w[1], N = Math.hypot(S, j), U = (C.u * C.u - C.v * C.v + N * N) / (2 * N), z = Math.sqrt(Math.max(0, C.u * C.u - U * U)), W = [
        w[0] + S / N * U - j / N * G[V],
        w[1] + j / N * U + S / N * G[V]
      ], ee = Math.sqrt(Math.max(0, z * z - G[V] ** 2));
      return {
        hip: w,
        knee: W,
        ankle: T,
        hip3: [...w, 0],
        knee3: [...W, ee],
        ankle3: [...T, 0],
        upper: nn(C.hip, C.knee, w, W),
        lower: nn(C.knee, C.ankle, W, T)
      };
    });
    return H = {
      ws: D,
      bx: k,
      angle: E,
      shift: L,
      drop: Q,
      bones: re,
      ...o && { twist: { pelvis: F, shoulder: P, head: 0, acceleration: c } },
      trunk: { spine: f[0], chest: f[1], head: f[2], bob: d }
    }, H;
  }
  function X(R) {
    const D = t.split;
    let k = 0;
    for (; k < D.length - 2 && R > D[k + 1][1]; ) k++;
    const E = D[k], L = D[k + 1], F = tt((R - E[1]) / (L[1] - E[1]), 0, 1);
    return E[0] + (L[0] - E[0]) * F;
  }
  function K(R, D) {
    const k = D >= t.split[0][1] ? +(R >= X(D)) : $e(X(D) - 4, X(D) + 4, R), E = s.map((L) => ({
      leg: $e(t.band[0], L.hip[1], D),
      shin: $e(L.knee[1] - 45, L.knee[1] + 45, D),
      pin: 1 - $e(L.ankle[1] - 55, L.ankle[1], D)
    }));
    return r ? { right: k, perBone: E, headSide: r(R, D) } : { right: k, perBone: E };
  }
  function B(R, D, k, E, L) {
    const F = oe(L);
    if (!F.ws && !F.bx && !F.trunk.chest && !F.trunk.head && !d && !F.twist?.pelvis && !F.twist?.shoulder) return;
    const P = [t.pelvis[0] + F.shift, t.pelvis[1] + F.drop], Y = 1 - $e(Math.min(e.chest.cy, t.pelvis[1] - 1), t.pelvis[1], k), O = 1 - $e(...t.band, k), G = t.spine ?? Ft.spine, q = t.tilt * (1 - G) * F.trunk.chest, te = t.shift * (1.12 * F.trunk.chest - F.ws) + Math.sin(q) * Math.max(0, t.pelvis[1] - e.chest.cy), ne = (w) => {
      const T = vt(w, t.pelvis, F.angle);
      T[0] += F.shift, T[1] += F.drop;
      const S = vt(T, P, (q - F.angle) * O);
      return S[0] += te * Y, S;
    }, Q = ne(R), re = E.headSide ?? 1;
    if (n) {
      const w = (1 - $e(...n.weightBand, k)) * re, T = ne([n.pivotX, n.pivotY]), S = -t.tilt * (1 - G) * F.trunk.head * w, j = vt(Q, T, S);
      Q[0] = j[0] + t.shift * 1.12 * (F.trunk.head - F.trunk.chest) * w, Q[1] = j[1];
    }
    if (o) {
      const w = e.chest.cy + Math.max(40, (t.pelvis[1] - e.chest.cy) * 0.5), T = $e(e.chest.cy, w, k), S = F.twist.shoulder + (F.twist.pelvis - F.twist.shoulder) * T, j = e.chest.cx + (t.pelvis[0] - e.chest.cx) * T, N = v + (u - v) * T, U = n ? re === 1 ? $e(...n.weightBand, k) : 1 - (1 - $e(...n.weightBand, k)) * re : 1;
      Q[0] += h(D, j, N, S) * U;
    }
    let C = 0, V = 0;
    s.forEach((w, T) => {
      const S = F.bones[T], j = E.perBone[T], N = sn(R, S.upper), U = sn(R, S.lower), z = N[0] + (U[0] - N[0]) * j.shin, W = N[1] + (U[1] - N[1]) * j.shin, ee = T ? E.right : 1 - E.right;
      C += ((Q[0] - R[0]) * (1 - j.leg) + (z - R[0]) * j.leg) * j.pin * ee, V += ((Q[1] - R[1]) * (1 - j.leg) + (W - R[1]) * j.leg) * j.pin * ee;
    }), R[0] += C, R[1] += V;
  }
  function Z(R) {
    return 1 - $e(x - 55, x, R);
  }
  return { frame: oe, weights: K, apply: B, pin: Z, step: M };
}
const Ge = (t, e, n) => Math.max(e, Math.min(n, t)), it = (t, e = 0) => Number.isFinite(t) ? t : e, lt = (t, e, n) => {
  const s = Ge((n - t) / Math.max(1e-6, e - t), 0, 1);
  return s * s * (3 - 2 * s);
}, kt = (t, e, n) => {
  const s = t[0] - e[0], r = t[1] - e[1], o = Math.cos(n), i = Math.sin(n);
  return [e[0] + s * o - r * i, e[1] + s * i + r * o];
}, pt = Object.freeze({ swing: 4, bend: 6, inward: 0.4 });
function as(t, e, n = null) {
  if (!t) return null;
  const s = Ge(it(t.swing, pt.swing), 0, 10) * Math.PI / 180, r = Ge(it(t.bend, pt.bend), 0, 12) * Math.PI / 180, o = Ge(it(t.inward, pt.inward), 0, 1), i = [t.left, t.right];
  function u(c, h) {
    let f = 0;
    for (; f < c.length - 2 && h > c[f + 1][1]; ) f++;
    const l = c[f], d = c[f + 1], p = Ge((h - l[1]) / Math.max(1e-6, d[1] - l[1]), 0, 1);
    return l[0] + (d[0] - l[0]) * p;
  }
  function v(c, h) {
    return i.map((f, l) => {
      const d = Math.max(1, f.elbow[1] - f.shoulder[1]), p = Math.max(1, f.wrist[1] - f.elbow[1]), b = Math.max(1, Math.min(d, p, e.chest.ry) * 0.2), a = u(f.split, h), g = l ? c - a : a - c, M = +(g >= 0), x = lt(-b, b, g), A = lt(f.split[0][1] - b, f.split[0][1], h);
      return {
        arm: (x + (M - x) * A) * lt(f.shoulder[1], f.shoulder[1] + d * 0.55, h) * (1 - lt(f.split.at(-1)[1], f.split.at(-1)[1] + b, h)),
        forearm: lt(f.elbow[1] - b, f.elbow[1] + b, h)
      };
    });
  }
  function y(c, h = (f) => [...f]) {
    return i.map((f, l) => {
      const d = l ? "R" : "L", p = l ? -1 : 1, b = Ge(it(c[`armSwing${d}`]), -1, 1);
      return {
        shoulder: h(f.shoulder),
        elbow: h(f.elbow),
        swing: p * s * b * (b < 0 ? o : 1),
        // Flex inward; negative values never hyper-extend the elbow.
        bend: -p * r * Ge(it(c[`elbowBend${d}`]), 0, 1)
      };
    });
  }
  function m(c, h, f, l, d, p = y(d)) {
    const b = [...c];
    p.forEach((a, g) => {
      if (!l[g].arm || !a.swing && !a.bend) return;
      const M = a.swing ? kt(b, a.shoulder, a.swing) : b, x = a.swing ? kt(a.elbow, a.shoulder, a.swing) : a.elbow, A = a.bend ? kt(M, x, a.bend) : M;
      c[0] += (M[0] - b[0] + (A[0] - M[0]) * l[g].forearm) * l[g].arm, c[1] += (M[1] - b[1] + (A[1] - M[1]) * l[g].forearm) * l[g].arm;
    });
  }
  return { weights: v, frame: y, apply: m };
}
const wt = [
  { id: "angleX", label: "Face angle X", min: -30, max: 30, def: 0, group: "Head and body" },
  { id: "angleY", label: "Face angle Y", min: -30, max: 30, def: 0, group: "Head and body" },
  { id: "angleZ", label: "Face roll", min: -30, max: 30, def: 0, group: "Head and body" },
  { id: "bodyAngleX", label: "Body angle X", min: -10, max: 10, def: 0, group: "Head and body" },
  { id: "bodyAngleZ", label: "Body roll", min: -10, max: 10, def: 0, group: "Head and body" },
  { id: "breath", label: "Breath", min: 0, max: 1, def: 0, group: "Head and body" },
  { id: "eyeLOpen", label: "Left eye open", min: 0, max: 1.25, def: 1, group: "Eyes and brows" },
  { id: "eyeROpen", label: "Right eye open", min: 0, max: 1.25, def: 1, group: "Eyes and brows" },
  { id: "eyeSmile", label: "Eye smile", min: 0, max: 1, def: 0, group: "Eyes and brows" },
  { id: "gazeX", label: "Gaze X", min: -1, max: 1, def: 0, group: "Eyes and brows" },
  { id: "gazeY", label: "Gaze Y", min: -1, max: 1, def: 0, group: "Eyes and brows" },
  { id: "browY", label: "Brow Y", min: -1, max: 1, def: 0, group: "Eyes and brows" },
  { id: "browAngle", label: "Brow angle", min: -1, max: 1, def: 0, group: "Eyes and brows" },
  { id: "mouthOpen", label: "Mouth open", min: 0, max: 1, def: 0, group: "Mouth and cheeks" },
  { id: "mouthForm", label: "Mouth form (i to o)", min: -1, max: 1, def: 0, group: "Mouth and cheeks" },
  { id: "blush", label: "Blush", min: 0, max: 1, def: 0, group: "Mouth and cheeks" },
  { id: "armAngle", label: "Arm angle", min: -10, max: 10, def: 0, group: "Hand" },
  { id: "handAngle", label: "Wrist angle", min: -10, max: 10, def: 0, group: "Hand" },
  { id: "fingerTap", label: "Finger tap", min: 0, max: 1, def: 0, group: "Hand" },
  { id: "weightShift", label: "Weight shift", min: -1, max: 1, def: 0, group: "Legs" },
  ...["L", "R"].flatMap((t) => [
    { id: `armSwing${t}`, label: `Arm swing ${t}`, min: -1, max: 1, def: 0, group: "Arms" },
    { id: `elbowBend${t}`, label: `Elbow bend ${t}`, min: 0, max: 1, def: 0, group: "Arms" }
  ])
];
function is(t) {
  const e = { w: t.image.width, h: t.image.height }, n = (w, T, S) => S ? Math.exp(-(((w - S.cx) / S.rx) ** 2 + ((T - S.cy) / S.ry) ** 2)) : 0, s = 24, r = t.eyes;
  function o(w, T) {
    const S = Math.min(1, Math.max(0, T)) * (s - 1), j = Math.min(Math.floor(S), s - 2), N = S - j;
    return w[j] + (w[j + 1] - w[j]) * N;
  }
  function i(w, T, S, j) {
    T = Math.min(1, Math.max(0, T));
    const N = o(w.top, T), U = o(w.bot, T), z = 1 - S, W = 4 * T * (1 - T), ee = o(w.bot, 0.5) - o(w.top, 0.5), ie = w.top[0] + (w.top[s - 1] - w.top[0]) * T - 0.3 * ee * W, J = Math.max(N, U + 1 + (ie - U - 1) * j);
    return [(J - N) * Math.max(z, -0.07), z > 0 ? (J - U) * z * j : 0];
  }
  const u = [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]], v = 5;
  function y(w, T, S, j) {
    let N = 0, U = 0;
    for (const [ie, J] of u) {
      const [se, he] = i(w, (T + ie * v - w.x0) / (w.x1 - w.x0), S, j);
      N += se * J / 9, U += he * J / 9;
    }
    const z = Math.min(1, Math.max(0, (T - w.x0) / (w.x1 - w.x0))), W = o(w.top, z), ee = o(w.bot, z);
    return { top: W, bot: ee, b: 1 - S, lid: W + N, bc: ee + U };
  }
  function m(w, T, S, j, N, U) {
    const z = y(w, S, N, U);
    return T === "lash" ? z.lid - (z.top - j) * (1 - 0.3 * Math.min(1, Math.max(0, z.b))) : T === "low" ? j + (z.bc - z.bot) : T === "crease" ? j + (z.lid - z.top) * 0.22 : j;
  }
  function c(w, T, S) {
    const j = Math.min(1, Math.max(0, 1 - T));
    return w === "low" ? 1 - Math.min(1, j * S * 1.2) : w === "crease" ? 1 - 0.45 * j : 1;
  }
  const h = t.mouth, f = t.cheeks, l = t.head, d = t.body, p = os(t.legs, d, l), b = as(t.arms, d, t.legs), a = (w, T, S) => {
    const j = Math.min(1, Math.max(0, (S - w) / (T - w)));
    return j * j * (3 - 2 * j);
  }, g = kn(l) ?? (() => 1);
  function M(w, T) {
    return (1 - a(...l.weightBand, T)) * g(w, T);
  }
  function x(w, T) {
    return (1 - a(...l.turnBand, T)) * g(w, T);
  }
  const A = t.strands ?? [];
  function _(w, T, S) {
    let j = 1 / 0, N = 0;
    const U = S.length - 1;
    for (let z = 0; z < U; z++) {
      const [W, ee] = S[z], [ie, J] = S[z + 1], se = ie - W, he = J - ee, le = Math.min(1, Math.max(0, ((w - W) * se + (T - ee) * he) / (se * se + he * he))), we = Math.hypot(w - W - se * le, T - ee - he * le);
      we < j && (j = we, N = (z + le) / U);
    }
    return [j, N];
  }
  function H(w, T, S) {
    if (S < 0.02) return [];
    const j = [];
    let N = 0;
    A.forEach((z, W) => {
      const [ee, ie] = _(w, T, z.nodes), J = Math.exp(-((ee / z.sigma) ** 2));
      J < 0.02 || (j.push([W, J, ie]), N += J);
    });
    const U = Math.max(1, N);
    return j.map(([z, W, ee]) => [z, S * W / U * a(0.04, 0.55, ee), ee]);
  }
  function oe(w, T, S = 1) {
    return {
      head: M(w, T),
      turn: x(w, T),
      strands: H(w, T, S),
      bunL: n(w, T, t.buns?.bunL),
      bunR: n(w, T, t.buns?.bunR),
      brow: n(w, T, t.face.brow) * (1 - a(...t.face.brow.band, T)),
      // chin below the mouth line drops a little when the mouth opens
      jaw: n(w, T, t.face.jaw) * a(...t.face.jaw.band, T),
      // per-feature depth for head turns (nose sticks out most, ears sit at the back)
      nose: n(w, T, t.face.nose),
      mouth: n(w, T, t.face.mouth),
      eyeA: n(w, T, t.face.eyeA),
      eyeB: n(w, T, t.face.eyeB),
      earR: n(w, T, t.face.earR),
      earL: n(w, T, t.face.earL),
      chest: n(w, T, d.chest),
      breath: 1 - a(...d.breathBand, T),
      shoulder: d.shoulders.reduce((j, N) => j + n(w, T, N), 0),
      ...p && { legs: p.weights(w, T) },
      ...b && { arms: b.weights(w, T) }
    };
  }
  function X(w, T, S, j) {
    const N = (w - l.cx) / l.rx, U = (T - l.cy) / l.ry, z = 1 - N * N - U * U;
    if (z <= 0) return [0, 0];
    const W = a(0, 0.84, z);
    return [S * l.shiftX * W, -j * l.shiftY * W];
  }
  function K(w, T, S, j) {
    const N = Math.cos(j), U = Math.sin(j), z = w[0] - T, W = w[1] - S;
    w[0] = T + z * N - W * U, w[1] = S + z * U + W * N;
  }
  function B(w, T, S, j = T) {
    const N = X(w[0], w[1], S.angleX / 30, S.angleY / 30);
    w[0] += N[0] * j, w[1] += N[1] * j, !(T <= 0) && K(w, l.pivotX, l.pivotY, -S.angleZ / 30 * l.maxRoll * T);
  }
  function Z(w, T, S, j = 0, N = 1, U = 0, z) {
    p && p.apply(w, w[0], T, z ?? p.weights(w[0], T), S);
    const W = w[0], ee = w[1], ie = S.breath;
    w[1] -= ie * (5 * N + 4 * U), w[0] += (w[0] - d.chest.cx) * 0.012 * ie * j;
    const J = d.hip;
    if (p || (w[0] += S.bodyAngleX / 10 * (J ? J.shift * (1 - a(...J.band, T)) : 7 + 9 * j)), K(w, d.pivotX, d.pivotY, -S.bodyAngleZ / 10 * d.maxRoll * (1 - a(...d.rollBand, T))), p) {
      const se = p.pin(T);
      w[0] = W + (w[0] - W) * se, w[1] = ee + (w[1] - ee) * se;
    }
  }
  let R, D;
  function k(w) {
    const T = p?.frame(w);
    R && R[0] === w.angleX && R[1] === w.angleY && R[2] === w.angleZ && R[3] === w.bodyAngleX && R[4] === w.bodyAngleZ && R[5] === w.breath && R[6] === w.armSwingL && R[7] === w.armSwingR && R[8] === w.elbowBendL && R[9] === w.elbowBendR && R[10] === T || (R = [
      w.angleX,
      w.angleY,
      w.angleZ,
      w.bodyAngleX,
      w.bodyAngleZ,
      w.breath,
      w.armSwingL,
      w.armSwingR,
      w.elbowBendL,
      w.elbowBendR,
      T
    ], D = b.frame(w, (S) => {
      const j = [0.5, 0.5], N = oe(S[0], S[1], 0);
      return j[0] = S[0], j[1] = S[1], B(j, N.head, w, N.turn), Z(j, S[1], w, N.chest, N.breath, N.shoulder, N.legs), j;
    }));
  }
  function E(w, T, S, j, N, U) {
    const z = U;
    if (z[0] = w, z[1] = T, p && !p.pin(T)) return z;
    const W = N.gain;
    for (const [J, se, he] of S.strands) {
      const le = N.strands?.[J];
      if (!le) continue;
      const we = he * 3, be = Math.min(2, Math.floor(we)), Te = we - be;
      z[0] += (le[be][0] + (le[be + 1][0] - le[be][0]) * Te) * se * W, z[1] += (le[be][1] + (le[be + 1][1] - le[be][1]) * Te) * se * W;
    }
    if (z[0] += (N.bunL[0] * S.bunL + N.bunR[0] * S.bunR) * W, z[1] += (N.bunL[1] * S.bunL + N.bunR[1] * S.bunR) * W, z[1] -= j.browY * 7 * S.brow, S.brow > 0.01) {
      const J = j.browAngle * 0.12 * S.brow;
      z[1] += (w - t.face.brow.cx) * Math.sin(J);
    }
    z[1] += j.mouthOpen * 3.5 * S.jaw;
    const ee = j.angleX / 30, ie = j.angleY / 30;
    return z[0] += ee * (8 * S.nose + 5 * S.mouth) + (w - t.face.eyeA.cx) * 0.12 * ee * S.eyeA - (w - t.face.eyeB.cx) * 0.12 * ee * S.eyeB - ee * 9 * S.earR + ee * 4 * S.earL - ee * 10 * (S.bunL + S.bunR), z[1] -= ie * (6 * S.nose + 3 * S.mouth), z[1] += (T - t.face.eyeA.cy) * -0.06 * Math.abs(ie) * S.eyeA + (T - t.face.eyeB.cy) * -0.06 * Math.abs(ie) * S.eyeB, B(z, S.head, j, S.turn), Z(z, T, j, S.chest, S.breath, S.shoulder, S.legs), b && S.arms.some((J) => J.arm > 0) && (k(j), b.apply(z, w, T, S.arms, j, D)), z;
  }
  const L = t.hand, F = L?.elbow ?? [0, 0], P = L?.wrist ?? [0, 0], Y = L?.knuckle ?? [0, 0], O = L?.contact ?? [0, 0], G = L?.forearmShare ?? 0;
  function q(w, T) {
    return L ? {
      arm: 1 - a(...L.armBand, T),
      wrist: 1 - a(...L.wristBand, T),
      hand: 1 - a(...L.handBand, T),
      finger: a(...L.fingerXBand, w) * (1 - a(...L.fingerYBand, T)),
      pinBottom: a(...L.pinBand, T)
    } : { arm: 0, wrist: 0, hand: 0, finger: 0, pinBottom: 0 };
  }
  const te = (w, T, S, j) => {
    const N = w[0] - T[0], U = w[1] - T[1];
    return [T[0] + N * S - U * j, T[1] + N * j + U * S];
  }, ne = (w) => Math.atan2(w[1], w[0]);
  function Q(w) {
    const T = [...O];
    B(T, M(...O), w, x(...O)), Z(T, O[1], w, 0, 1, 0);
    const S = [...F];
    Z(S, F[1], w, 0, 0, 0);
    const j = (ne([T[0] - S[0], T[1] - S[1]]) - ne([O[0] - F[0], O[1] - F[1]])) * G, N = Math.cos(j), U = Math.sin(j), z = (se) => {
      const he = te(se, F, N, U);
      return [he[0] + S[0] - F[0], he[1] + S[1] - F[1]];
    }, W = z(P), ee = z(O), ie = ne([T[0] - W[0], T[1] - W[1]]) - ne([ee[0] - W[0], ee[1] - W[1]]), J = Math.min(1.03, Math.max(0.97, Math.hypot(T[0] - W[0], T[1] - W[1]) / Math.hypot(ee[0] - W[0], ee[1] - W[1])));
    return { tr: z, w: W, b: ie, k: J };
  }
  function re(w, T, S, j, N, U) {
    let z = [w, T];
    z = te(z, Y, Math.cos(j.fingerTap * 0.07 * S.finger), Math.sin(j.fingerTap * 0.07 * S.finger));
    const W = -j.handAngle / 10 * 0.045 * S.wrist, ee = -j.armAngle / 10 * 0.015 * S.arm;
    z = te(z, P, Math.cos(W), Math.sin(W)), z = te(z, F, Math.cos(ee), Math.sin(ee)), z = N.tr(z);
    const ie = N.b * S.hand, J = 1 + (N.k - 1) * S.hand;
    return z = te(z, N.w, Math.cos(ie) * J, Math.sin(ie) * J), z[1] += (T - z[1]) * S.pinBottom, U[0] = z[0], U[1] = z[1], U;
  }
  const C = t.accessories ?? [];
  function V(w, T, S, j) {
    const N = oe(w.pivot[0], w.pivot[1]);
    return E(w.pivot[0], w.pivot[1], N, T, S, j);
  }
  return { legs: p, stepBody: (w, T) => p?.step(w, T), IMG: e, EYES: r, MOUTH: h, CHEEKS: f, STRANDS: A, TASSELS: C, headWeight: M, turnWeight: x, baseWeights: oe, deformBase: E, applyHead: B, applyBody: Z, handWeights: q, handFrame: Q, deformHand: re, eyePartY: m, eyePartAlpha: c, tasselAnchor: V };
}
function ls(t, e, n, s = !1) {
  const r = s ? Math.max(e, n) * 2 : 1, o = new Float32Array(t.length), i = Math.SQRT2;
  for (let u = 0; u < n; u++) for (let v = 0; v < e; v++) {
    const y = u * e + v;
    t[y] <= 3 || (o[y] = Math.min(
      v ? o[y - 1] + 1 : r,
      u ? o[y - e] + 1 : r,
      v && u ? o[y - e - 1] + i : r,
      u && v + 1 < e ? o[y - e + 1] + i : r
    ));
  }
  for (let u = n - 1; u >= 0; u--) for (let v = e - 1; v >= 0; v--) {
    const y = u * e + v;
    !t[y] || t[y] <= 3 || (o[y] = Math.min(
      o[y],
      v + 1 < e ? o[y + 1] + 1 : r,
      u + 1 < n ? o[y + e] + 1 : r,
      v && u + 1 < n ? o[y + e - 1] + i : r,
      v + 1 < e && u + 1 < n ? o[y + e + 1] + i : r
    ));
  }
  return o;
}
function _t(t, e, n) {
  return Math.exp(-(((t - n.cx) / n.rx) ** 2 + ((e - n.cy) / n.ry) ** 2));
}
function hs(t, e, n) {
  const s = ((t - n.head.cx) / n.head.rx) ** 2 + ((e - n.head.cy) / n.head.ry) ** 2;
  let r = n.head.rx * 0.8 * Math.sqrt(Math.max(0, 1 - s)) + n.body.chest.rx * 0.23 * _t(t, e, n.body.chest);
  r += n.face.nose.rx * 0.2 * _t(t, e, n.face.nose);
  for (const [o, i] of n.cheeks) r += n.head.rx * 0.012 * _t(t, e, { cx: o, cy: i, rx: n.head.rx * 0.3, ry: n.head.ry * 0.16 });
  return r;
}
function Tt(t, e, n, s) {
  const r = new Float32Array(t.length), o = new Float32Array(t.length), i = (u, v, y, m, c, h) => {
    for (let f = 0; f < m; f++) {
      const l = f * h;
      let d = 0, p = 0;
      for (let b = 0; b < Math.min(s, y - 1) + 1; b++)
        d += u[l + b * c], p++;
      for (let b = 0; b < y; b++) {
        v[l + b * c] = d / p;
        const a = b + s + 1, g = b - s;
        a < y && (d += u[l + a * c], p++), g >= 0 && (d -= u[l + g * c], p--);
      }
    }
  };
  return i(t, r, e, n, 1, e), i(r, o, n, e, e, 1), o;
}
function cs(t, e, n, s) {
  const r = Tt(t, n, s, 1), o = Tt(t, n, s, 6), i = new Float32Array(t.length);
  for (let y = 0; y < i.length; y++) i[y] = e[y] > 128 ? r[y] - o[y] : 0;
  const u = new Float32Array(t.length * 2), v = (y, m) => i[Math.max(0, Math.min(s - 1, m)) * n + Math.max(0, Math.min(n - 1, y))];
  for (let y = 0; y < s; y++) for (let m = 0; m < n; m++) {
    const c = y * n + m;
    e[c] <= 128 || (u[2 * c] = Math.max(-1, Math.min(1, -(v(m + 1, y) - v(m - 1, y)) * 4)), u[2 * c + 1] = Math.max(-1, Math.min(1, -(v(m, y + 1) - v(m, y - 1)) * 4)));
  }
  return u;
}
function us(t, e, n, s, r, o = !0, i) {
  const u = !!r && s[0] === 0 && s[1] === 0 && s[2] === r.image.width && s[3] === r.image.height, v = ls(t, e, n, u), y = new Float32Array(t.length), m = s[2] / e, c = s[3] / n, h = Math.min(m, c), f = Math.min(s[2], s[3]) * 0.08;
  for (let a = 0; a < n; a++) for (let g = 0; g < e; g++) {
    const M = a * e + g;
    y[M] = (o ? Math.sqrt(v[M] * h * f) * 0.55 : 0) + (r ? hs(s[0] + (g + 0.5) * m, s[1] + (a + 0.5) * c, r) : 0);
  }
  const l = Math.max(1, Math.round(Math.min(e, n) * 0.02));
  y.set(Tt(Tt(y, e, n, l), e, n, l));
  const d = i ? cs(i, t, e, n) : null, p = new Uint8Array(e * n * 4), b = (a, g) => y[Math.max(0, Math.min(n - 1, g)) * e + Math.max(0, Math.min(e - 1, a))];
  for (let a = 0; a < n; a++) for (let g = 0; g < e; g++) {
    const M = -(b(g + 2, a) - b(g - 2, a)) / (4 * m), x = -(b(g, a + 2) - b(g, a - 2)) / (4 * c), A = Math.hypot(M, x, 1), _ = (a * e + g) * 4, H = a * e + g;
    p[_] = Math.round((M / A * 0.5 + 0.5) * 255), p[_ + 1] = Math.round((x / A * 0.5 + 0.5) * 255), p[_ + 2] = Math.round(((d?.[2 * H] ?? 0) * 0.5 + 0.5) * 255), p[_ + 3] = Math.round(((d?.[2 * H + 1] ?? 0) * 0.5 + 0.5) * 255);
  }
  return p;
}
const rn = /* @__PURE__ */ new WeakMap();
function fs(t, e, n, s) {
  const r = JSON.stringify([e, n.head, n.body.chest, n.face.nose, n.cheeks, s]), o = rn.get(t);
  if (o?.key === r) return { ...o, computed: !1, ms: 0 };
  const i = performance.now(), u = Math.min(1, 512 / Math.max(t.width, t.height)), v = Math.max(1, Math.round(t.width * u)), y = Math.max(1, Math.round(t.height * u)), m = document.createElement("canvas");
  m.width = v, m.height = y;
  const c = m.getContext("2d", { willReadFrequently: !0 });
  c.drawImage(t, 0, 0, v, y);
  const h = c.getImageData(0, 0, v, y).data, f = new Uint8Array(v * y), l = new Float32Array(v * y);
  for (let p = 0; p < f.length; p++)
    f[p] = h[4 * p + 3], l[p] = (0.2126 * h[4 * p] + 0.7152 * h[4 * p + 1] + 0.0722 * h[4 * p + 2]) / 255;
  const d = { key: r, data: us(f, v, y, e, n, s, s ? l : void 0), width: v, height: y };
  return rn.set(t, d), { ...d, computed: !0, ms: performance.now() - i };
}
const ot = Object.freeze({
  enabled: !1,
  x: 0.2,
  y: 0.2,
  z: 0.45,
  color: 16777215,
  strength: 0.8,
  intensity: 0.8,
  ambient: 0.4,
  mode: "soft",
  shadow: !1,
  reach: 1.2,
  ambientColor: 15659256,
  softness: 0.45,
  specular: 0.12,
  rim: 0.3,
  detail: 0.4
}), on = {
  x: [0, 1],
  y: [0, 1],
  z: [0.1, 2],
  color: [0, 16777215],
  strength: [0, 1],
  intensity: [0, 2],
  ambient: [0, 1],
  reach: [0.2, 3],
  ambientColor: [0, 16777215],
  softness: [0, 1],
  specular: [0, 1],
  rim: [0, 1],
  detail: [0, 1]
}, ms = /* @__PURE__ */ new Set(["color", "ambientColor"]);
function ps(t) {
  if (!t || typeof t != "object" || Array.isArray(t)) return null;
  const e = t;
  if (Object.keys(e).length !== Object.keys(ot).length || Object.keys(e).some((s) => !(s in ot)) || ![!0, !1].includes(e.enabled) || ![!0, !1].includes(e.shadow) || !["soft", "cel"].includes(e.mode)) return null;
  const n = { ...ot, enabled: e.enabled, shadow: e.shadow, mode: e.mode };
  for (const s of Object.keys(on)) {
    const r = e[s], [o, i] = on[s];
    if (typeof r != "number" || !Number.isFinite(r) || ms.has(s) && !Number.isInteger(r)) return null;
    n[s] = Math.max(o, Math.min(i, r));
  }
  return n;
}
const xt = -0.1, ds = 0.9, gs = 1, ys = 1.06;
function bs(t, e) {
  return [(0.5 - t) * 0.12, (0.5 - e) * 0.12];
}
function vs(t, e, n, s) {
  const r = t * Math.PI / 180, o = e * Math.PI / 180, i = -n / 30 * s, u = Math.cos(r), v = Math.sin(r), y = Math.cos(o), m = Math.sin(o), c = Math.cos(i), h = Math.sin(i);
  return [
    c * u,
    h * u,
    -v,
    c * v * m - h * y,
    h * v * m + c * y,
    u * m,
    c * v * y + h * m,
    h * v * y - c * m,
    u * y
  ];
}
class ws {
  constructor(e, n) {
    this.gl = e, this.program = n(e, `#version 300 es
      out vec2 vUv;
      void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`, `#version 300 es
      precision highp float; in vec2 vUv; out vec4 o;
      uniform sampler2D uTex; uniform vec2 uStep; uniform vec2 uShift; uniform int uPass;
      float alphaAt(vec2 p) { if (any(lessThan(p, vec2(0))) || any(greaterThan(p, vec2(1)))) return 0.0; return texture(uTex, p).a; }
      void main() {
        if (uPass == 2) { o = texture(uTex, vUv); return; }
        vec2 p = vUv - uShift;
        float a = alphaAt(p) * 0.227027;
        a += (alphaAt(p + uStep * 1.384615) + alphaAt(p - uStep * 1.384615)) * 0.316216;
        a += (alphaAt(p + uStep * 3.230769) + alphaAt(p - uStep * 3.230769)) * 0.070270;
        o = uPass == 0 ? vec4(0, 0, 0, a) : vec4(vec3(0.035, 0.045, 0.065) * a * 0.28, a * 0.28);
      }`), this.vao = e.createVertexArray(), this.targets = [];
  }
  target(e, n) {
    const s = this.gl, r = s.createTexture(), o = s.createFramebuffer();
    if (s.bindTexture(s.TEXTURE_2D, r), s.texImage2D(s.TEXTURE_2D, 0, s.RGBA, e, n, 0, s.RGBA, s.UNSIGNED_BYTE, null), s.texParameteri(s.TEXTURE_2D, s.TEXTURE_MIN_FILTER, s.LINEAR), s.texParameteri(s.TEXTURE_2D, s.TEXTURE_MAG_FILTER, s.LINEAR), s.texParameteri(s.TEXTURE_2D, s.TEXTURE_WRAP_S, s.CLAMP_TO_EDGE), s.texParameteri(s.TEXTURE_2D, s.TEXTURE_WRAP_T, s.CLAMP_TO_EDGE), s.bindFramebuffer(s.FRAMEBUFFER, o), s.framebufferTexture2D(s.FRAMEBUFFER, s.COLOR_ATTACHMENT0, s.TEXTURE_2D, r, 0), s.checkFramebufferStatus(s.FRAMEBUFFER) !== s.FRAMEBUFFER_COMPLETE) throw new Error("Shadow framebuffer unavailable");
    return { texture: r, framebuffer: o };
  }
  begin(e, n) {
    const s = this.gl;
    (this.width !== e || this.height !== n) && (this.clearTargets(), this.width = e, this.height = n, this.targets = [this.target(e, n), this.target(Math.ceil(e / 2), Math.ceil(n / 2))]), s.bindFramebuffer(s.FRAMEBUFFER, this.targets[0].framebuffer), s.viewport(0, 0, e, n), s.clearColor(0, 0, 0, 0), s.clear(s.COLOR_BUFFER_BIT);
  }
  composite(e) {
    const n = this.gl, { prog: s, u: r } = this.program, o = this.width, i = this.height;
    n.useProgram(s), n.bindVertexArray(this.vao), n.activeTexture(n.TEXTURE0), n.uniform1i(r.uTex, 0), n.disable(n.BLEND), n.bindFramebuffer(n.FRAMEBUFFER, this.targets[1].framebuffer), n.viewport(0, 0, Math.ceil(o / 2), Math.ceil(i / 2)), n.bindTexture(n.TEXTURE_2D, this.targets[0].texture), n.uniform1i(r.uPass, 0), n.uniform2f(r.uShift, 0, 0), n.uniform2f(r.uStep, 3 / o, 0), n.drawArrays(n.TRIANGLES, 0, 3), n.bindFramebuffer(n.FRAMEBUFFER, null), n.viewport(0, 0, o, i), n.clearColor(0, 0, 0, 0), n.clear(n.COLOR_BUFFER_BIT), n.enable(n.BLEND), n.bindTexture(n.TEXTURE_2D, this.targets[1].texture);
    const u = bs(e.x, e.y);
    n.uniform1i(r.uPass, 1), n.uniform2f(r.uShift, u[0], -u[1]), n.uniform2f(r.uStep, 0, 3 / i), n.drawArrays(n.TRIANGLES, 0, 3), n.bindTexture(n.TEXTURE_2D, this.targets[0].texture), n.uniform1i(r.uPass, 2), n.drawArrays(n.TRIANGLES, 0, 3), n.bindVertexArray(null);
  }
  clearTargets() {
    for (const e of this.targets)
      this.gl.deleteTexture(e.texture), this.gl.deleteFramebuffer(e.framebuffer);
    this.targets = [];
  }
  destroy() {
    this.clearTargets(), this.gl.deleteProgram(this.program.prog), this.gl.deleteVertexArray(this.vao);
  }
}
function an(t) {
  if (t == null) return null;
  if (typeof t != "object") throw new Error("viewport must be an object with scale, x and y, or null");
  const { scale: e, x: n, y: s } = (
    /** @type {Record<string, unknown>} */
    t
  );
  if (typeof e != "number" || !Number.isFinite(e) || e <= 0) throw new Error("viewport.scale must be a positive finite number");
  if (typeof n != "number" || !Number.isFinite(n) || typeof s != "number" || !Number.isFinite(s)) throw new Error("viewport.x and viewport.y must be finite numbers");
  return { scale: e, x: n, y: s };
}
function xs(t, e, n, s, r, o, i) {
  if (i) {
    const m = n > 0 ? t / n : 1, c = i.scale * m;
    return { s: c, ox: -i.x * c, oy: -i.y * c };
  }
  const u = (o === "cover" ? Math.max : Math.min)(t / (s.w * (1 + 2 * r.side)), e / (s.h * (1 + r.top))), v = (t - s.w * u) / 2, y = (e - s.h * u) / (o === "cover" ? 2 : 1);
  return { s: u, ox: v, oy: y };
}
function Ms(t, e) {
  const { IMG: n, EYES: s, MOUTH: r, CHEEKS: o } = t, i = `#version 300 es
  in vec2 aPos; in vec2 aUv;
  uniform vec2 uScale; uniform vec2 uOffset;
  out vec2 vUv;
  void main() { vUv = aUv; gl_Position = vec4(aPos * uScale + uOffset, 0.0, 1.0); }`, u = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler2D uTex;
  uniform vec4 uRect;        // layer rect in source px
  uniform int uFace;
  uniform float uAlpha;
  uniform vec4 uEyeBox[2];   // x0, x1, -, -
  uniform float uEyeTop[48]; // 2 eyes x EYE_N samples
  uniform float uEyeBot[48];
  uniform vec4 uEyeState[2]; // open, smile, ballX(px), ballY(px)
  uniform vec4 uMouth;       // cx, cy, angle, halfLen
  uniform vec4 uMouthState;  // open, form, bow, -
  uniform vec4 uCheeks;      // x0, y0, x1, y1
  uniform float uCheek;

  const int EYE_N = 24;
  float crv(int e, bool top, float u) {
    float f = clamp(u, 0.0, 1.0) * float(EYE_N - 1);
    int i = min(int(floor(f)), EYE_N - 2);
    float t = f - float(i);
    int k = e * EYE_N + i;
    return top ? mix(uEyeTop[k], uEyeTop[k + 1], t) : mix(uEyeBot[k], uEyeBot[k + 1], t);
  }

  // Upper lid line and lower lid line of eye e at column u, for the current open/smile state.
  // Must match eyeLids() in rig.js, which moves the lash meshes to the same lines.
  // Must match eyeLidsRaw() / eyeLids() in rig.js.
  vec2 eyeLidsRaw(int e, float u) {
    u = clamp(u, 0.0, 1.0);
    vec4 st = uEyeState[e];
    float top = crv(e, true, u), bot = crv(e, false, u);
    float b = 1.0 - st.x, smile = st.y, hump = 4.0 * u * (1.0 - u);
    float H = crv(e, false, 0.5) - crv(e, true, 0.5);
    float arc = mix(uEyeTop[e * EYE_N], uEyeTop[e * EYE_N + EYE_N - 1], u) - 0.3 * H * hump;
    float closed = max(top, bot + 1.0 + (arc - bot - 1.0) * smile);
    return vec2((closed - top) * max(b, -0.07), b > 0.0 ? (closed - bot) * b * smile : 0.0);
  }

  vec2 eyeLids(int e, float u, float top, float bot) {
    vec4 box = uEyeBox[e];
    float du = 5.0 / (box.y - box.x);
    vec2 raw = eyeLidsRaw(e, u);
    vec2 d = (eyeLidsRaw(e, u - 2.0 * du) + 2.0 * eyeLidsRaw(e, u - du) + 3.0 * raw
            + 2.0 * eyeLidsRaw(e, u + du) + eyeLidsRaw(e, u + 2.0 * du)) / 9.0;
    // for hiding the ball take whichever closes more: the smoothed lash can sit a little
    // above the raw lid near the corners, and the gap must show lid skin, not eye white
    return vec2(top + max(d.x, raw.x), bot + min(d.y, raw.y));
  }

  vec4 texAt(vec2 p) { return texture(uTex, (p - uRect.xy) / uRect.zw); }

  // Half-eye sprites share the open eye's rig curves. Use the middle of that
  // opening for gaze, tapering travel near the painted lids and corners.
  vec2 halfEyeUv(int e, vec2 p) {
    vec2 gaze = uEyeState[e].zw;
    vec2 box = uEyeBox[e].xy;
    float span = box.y - box.x;
    float u = (p.x - box.x) / span;
    if (all(equal(gaze, vec2(0.0))) || u <= 0.0 || u >= 1.0) return vUv;
    float top = crv(e, true, u), bottom = crv(e, false, u);
    float height = bottom - top;
    if (height < 2.0) return vUv;
    float v = (p.y - top) / height;
    float w = smoothstep(0.18, 0.34, v) * (1.0 - smoothstep(0.70, 0.85, v))
            * smoothstep(0.0, 0.23, min(u, 1.0 - u));
    if (w == 0.0) return vUv;
    float x = p.x - clamp(gaze.x * 0.8, -0.08 * span, 0.08 * span) * w;
    float sourceU = (x - box.x) / span;
    float dy = clamp(gaze.y / height, -0.05, 0.05) * w;
    float y = mix(crv(e, true, sourceU), crv(e, false, sourceU), v - dy);
    return (vec2(x, y) - uRect.xy) / uRect.zw;
  }

  // Eye white + iris layer: shown only between the lids (the lids cover it, it never squashes);
  // the iris slides inside the opening for the gaze.
  vec4 eyeBall(int e, vec2 p) {
    vec4 box = uEyeBox[e]; vec4 st = uEyeState[e];
    float u = clamp((p.x - box.x) / (box.y - box.x), 0.0, 1.0);
    float top = crv(e, true, u), bot = crv(e, false, u);
    vec2 lids = eyeLids(e, u, top, bot);
    float v = clamp((p.y - top) / max(bot - top, 1.0), 0.0, 1.0);
    float w = sqrt(4.0 * u * (1.0 - u)) * sqrt(4.0 * v * (1.0 - v));
    vec4 c = texAt(p - vec2(st.z, st.w) * w);
      // the lash covers ~2px of the ball's upper edge, so the cut can sit under it (no seam)
    return c * smoothstep(lids.x - 1.0, lids.x + 0.5, p.y) * (1.0 - smoothstep(lids.y - 0.9, lids.y + 0.6, p.y));
  }

  vec4 mouth(vec2 p, vec4 base) {
    float open = uMouthState.x;
    if (open < 0.01) return base;
    vec2 d = vec2(cos(uMouth.z), sin(uMouth.z)), n = vec2(-d.y, d.x);
    vec2 r = p - uMouth.xy;
    float s = dot(r, d) / uMouth.w, t = dot(r, n);
    float form = uMouthState.y;                       // -1 wide "i" .. +1 round "o"
    float wf = mix(0.78, 0.46, clamp(form * 0.5 + 0.5, 0.0, 1.0));
    float k = 1.0 - (s / wf) * (s / wf);
    if (k <= 0.0) return base;
    float line = uMouthState.z * (1.0 - s * s);
    float hk = pow(k, mix(0.55, 0.85, clamp(form, 0.0, 1.0)));
    float H = mix(20.0, 26.0, clamp(form, 0.0, 1.0));
    float up = line - 0.6 - open * 2.5 * hk;
    float lo = line + open * H * hk;
    float cov = smoothstep(-0.7, 0.7, t - up) * smoothstep(-0.7, 0.7, lo - t);
    if (cov <= 0.0) return base;
    float tv = clamp((t - up) / max(lo - up, 1.0), 0.0, 1.0);
    vec3 col = mix(vec3(0.24, 0.05, 0.08), vec3(0.48, 0.15, 0.19), tv);
    float tongue = smoothstep(0.5, 0.78, tv) * (1.0 - smoothstep(0.45, 0.8, abs(s) / wf));
    col = mix(col, vec3(0.86, 0.44, 0.47), tongue * 0.9);
    float teeth = (1.0 - smoothstep(0.12, 0.22, tv)) * smoothstep(0.25, 0.45, open) * (1.0 - smoothstep(0.55, 0.85, abs(s) / wf));
    col = mix(col, vec3(0.99, 0.96, 0.94), teeth);
    float rim = 1.0 - smoothstep(0.6, 1.8, lo - t);
    col = mix(col, vec3(0.36, 0.09, 0.11), rim * 0.85);
    return vec4(mix(base.rgb, col, cov), 1.0);
  }

  void main() {
    vec2 p = uRect.xy + vUv * uRect.zw;
    vec2 materialUv = vUv;
    vec4 c;
    if (uFace == 1) {
      c = mouth(p, texAt(p));
      float blush = exp(-dot((p - uCheeks.xy) / vec2(48.0, 22.0), (p - uCheeks.xy) / vec2(48.0, 22.0)))
                  + exp(-dot((p - uCheeks.zw) / vec2(40.0, 20.0), (p - uCheeks.zw) / vec2(40.0, 20.0)));
      c.rgb = mix(c.rgb, c.rgb * vec3(1.0, 0.62, 0.64) , clamp(blush * uCheek * 0.55, 0.0, 1.0) * c.a);
    } else if (uFace >= 4) {
      materialUv = halfEyeUv(uFace - 4, p);
      c = texture(uTex, materialUv);
    } else if (uFace >= 2) {
      c = eyeBall(uFace - 2, p);
    } else {
      c = texAt(p);
    }
    outColor = c * uAlpha;
  }`, v = i.replace("out vec2 vUv;", "in float aHeadWeight; out float vHeadWeight; out vec2 vScreen; out vec2 vUv;").replace("vUv = aUv;", "vHeadWeight = aHeadWeight; vScreen = vec2((aPos.x * uScale.x + uOffset.x + 1.0) * 0.5, (1.0 - aPos.y * uScale.y - uOffset.y) * 0.5); vUv = aUv;"), y = u.replace("uniform sampler2D uTex;", `uniform sampler2D uTex;
    uniform sampler2D uNormal; in float vHeadWeight; in vec2 vScreen;
    uniform mat3 uHeadRotation; uniform vec3 uLight; uniform vec3 uLightColor; uniform vec3 uAmbientColor;
    uniform vec4 uLighting; uniform vec4 uSurface; uniform float uAspect; uniform int uCel;`).replace("outColor = c * uAlpha;", `
      // RG hold the smooth surface normal, BA the painting's relief (see lighting/normals.ts).
      vec4 encoded = texture(uNormal, materialUv);
      vec2 base = encoded.rg * 2.0 - 1.0;
      vec3 n = vec3(base, sqrt(max(0.0, 1.0 - dot(base, base))));
      n = normalize(n + vec3((encoded.ba * 2.0 - 1.0) * uSurface.w * ${ds.toFixed(3)}, 0.0));
      n = normalize(mix(n, uHeadRotation * n, vHeadWeight));
      vec2 toLight = (uLight.xy - vScreen) * vec2(uAspect, 1.0);
      vec3 light = normalize(vec3(toLight, uLight.z));
      float ndl = dot(n, light);
      float diffuse;
      if (uCel == 1) {
        float w = 0.01 + uSurface.x * 0.08;
        diffuse = 0.2 + 0.45 * smoothstep(${xt.toFixed(3)} - w, ${xt.toFixed(3)} + w, ndl) + 0.35 * smoothstep(0.55 - w, 0.55 + w, ndl);
      } else {
        float s = 0.05 + uSurface.x * 0.5;
        diffuse = smoothstep(${xt.toFixed(3)} - s, ${xt.toFixed(3)} + s, ndl) * (0.35 + 0.65 * max(0.0, ndl));
      }
      float reach = dot(toLight, toLight) / (uLighting.w * uLighting.w);
      float attenuation = 1.0 / (1.0 + reach);
      vec3 radiance = uLightColor * uLighting.y * attenuation;
      // A light close to the surface may brighten a little, but must not bleach painted colours.
      vec3 irradiance = min(uAmbientColor * uLighting.z + radiance * diffuse, vec3(${ys.toFixed(3)}));
      // Painted shadows are deeper versions of the base colour, not grey: multiply by the colour
      // itself as the surface turns away from the light.
      vec3 albedo = c.rgb / max(c.a, 1e-4);
      float dark = 1.0 - clamp(dot(irradiance, vec3(0.3333)), 0.0, 1.0);
      vec3 shaded = c.rgb * mix(vec3(1.0), albedo, dark * ${gs.toFixed(3)}) * irradiance;
      float specular = pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 60.0) * uSurface.y;
      if (uCel == 1) specular = smoothstep(0.3, 0.35, specular) * uSurface.y;
      vec2 side = length(n.xy) > 0.001 ? normalize(n.xy) : vec2(0.0);
      float rim = pow(1.0 - max(n.z, 0.0), 4.0) * smoothstep(-0.2, 0.7, dot(side, normalize(toLight + vec2(1e-4)))) * uSurface.z;
      shaded += radiance * (specular * max(0.0, ndl) + rim) * c.a;
      // Strength blends between the original painting and the relit result; alpha is unchanged.
      c.rgb = clamp(mix(c.rgb, shaded, uLighting.x), vec3(0.0), vec3(c.a));
      outColor = c * uAlpha;`), m = `#version 300 es
  in vec2 aPos; uniform vec2 uScale; uniform vec2 uOffset;
  void main() { gl_Position = vec4(aPos * uScale + uOffset, 0.0, 1.0); gl_PointSize = 7.0; }`, c = `#version 300 es
  precision mediump float; uniform vec4 uColor; out vec4 o; void main() { o = uColor; }`;
  function h(p, b, a) {
    const g = p.createProgram();
    for (const [A, _] of [[p.VERTEX_SHADER, b], [p.FRAGMENT_SHADER, a]]) {
      const H = p.createShader(A);
      if (p.shaderSource(H, _), p.compileShader(H), !p.getShaderParameter(H, p.COMPILE_STATUS)) throw new Error(p.getShaderInfoLog(H));
      p.attachShader(g, H), p.deleteShader(H);
    }
    if (p.bindAttribLocation(g, 0, "aPos"), p.bindAttribLocation(g, 1, "aUv"), p.bindAttribLocation(g, 2, "aHeadWeight"), p.linkProgram(g), !p.getProgramParameter(g, p.LINK_STATUS)) throw new Error(p.getProgramInfoLog(g));
    const M = {}, x = p.getProgramParameter(g, p.ACTIVE_UNIFORMS);
    for (let A = 0; A < x; A++) {
      const _ = p.getActiveUniform(g, A).name.replace("[0]", "");
      M[_] = p.getUniformLocation(g, _);
    }
    return { prog: g, u: M };
  }
  function f(p, b, a, g) {
    const M = [p];
    let x = p;
    for (; x < p + b - 0.5; ) {
      const A = g && x >= g.from && x < g.to ? g.cell : a;
      x = Math.min(p + b, x + A), M.push(x);
    }
    return M;
  }
  function l(p, b, a, g, M = null) {
    const [x, A, _, H] = p, oe = f(x, _, b, M && { from: M.x0, to: M.x1, cell: M.cell }), X = f(A, H, b, M && { from: M.y0, to: M.y1, cell: M.cell }), K = oe.length - 1, B = X.length - 1, Z = (K + 1) * (B + 1), R = new Float32Array(Z * 2), D = new Float32Array(Z * 2);
    for (let P = 0; P <= B; P++) for (let Y = 0; Y <= K; Y++) {
      const O = P * (K + 1) + Y;
      R[O * 2] = oe[Y], R[O * 2 + 1] = X[P], D[O * 2] = (oe[Y] - x) / _, D[O * 2 + 1] = (X[P] - A) / H;
    }
    const k = [], E = [], L = a.length / g, F = g === 1 ? 0 : 1;
    for (let P = 0; P < B; P++) for (let Y = 0; Y < K; Y++) {
      const O = Math.floor(oe[Y] - x) * F - 2, G = Math.ceil(oe[Y + 1] - x) * F + 2, q = Math.floor(X[P] - A) * F - 2, te = Math.ceil(X[P + 1] - A) * F + 2;
      let ne = !1;
      for (let w = Math.max(0, q); w < Math.min(L, te) && !ne; w += 1)
        for (let T = Math.max(0, O); T < Math.min(g, G); T += 1)
          if (a[w * g + T] > 3) {
            ne = !0;
            break;
          }
      if (!ne) continue;
      const Q = P * (K + 1) + Y, re = Q + 1, C = Q + K + 1, V = C + 1;
      k.push(Q, re, C, re, V, C), E.push(Q, re, Q, C, re, C), Y === K - 1 && E.push(re, V), P === B - 1 && E.push(C, V);
    }
    return { rect: p, cols: K, rows: B, rest: R, uv: D, pos: new Float32Array(R), tris: new Uint32Array(k), lines: new Uint32Array(E) };
  }
  class d {
    // padTop / padSide: margin around the image, as a share of its height / width. A negative
    // padTop pushes the top of the image above the canvas (hides a cut-off top edge).
    // viewport: { scale, x, y } shows that part of the source image instead (see view.js).
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{ padTop?: number, padSide?: number, fit?: 'contain' | 'cover', viewport?: import('./view.js').Viewport | null }} [options]
     */
    constructor(b, { padTop: a = 0, padSide: g = 0, fit: M = "contain", viewport: x = null } = {}) {
      this.pad = { top: a, side: g }, this.fit = M, this.viewport = an(x);
      const A = b.getContext("webgl2", { premultipliedAlpha: !0, antialias: !0, alpha: !0, preserveDrawingBuffer: !0 });
      if (!A) throw new Error("WebGL2 is not available");
      this.gl = A, this.canvas = b, this.main = h(A, i, u), this.line = h(A, m, c), this.layers = [], this.lighting = ot, this.lightingStats = { normalMs: 0, computedLayers: 0, cachedLayers: 0 }, A.enable(A.BLEND), A.blendFunc(A.ONE, A.ONE_MINUS_SRC_ALPHA);
    }
    texture(b) {
      const a = this.gl, g = a.createTexture();
      return a.bindTexture(a.TEXTURE_2D, g), a.pixelStorei(a.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !0), a.texImage2D(a.TEXTURE_2D, 0, a.RGBA, a.RGBA, a.UNSIGNED_BYTE, b), a.generateMipmap(a.TEXTURE_2D), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MIN_FILTER, a.LINEAR_MIPMAP_LINEAR), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MAG_FILTER, a.LINEAR), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_WRAP_S, a.CLAMP_TO_EDGE), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_WRAP_T, a.CLAMP_TO_EDGE), g;
    }
    addLayer(b, a, g, M = {}) {
      const x = this.gl, A = x.createVertexArray();
      x.bindVertexArray(A);
      const _ = x.createBuffer();
      x.bindBuffer(x.ARRAY_BUFFER, _), x.bufferData(x.ARRAY_BUFFER, g.pos, x.DYNAMIC_DRAW);
      for (const R of [this.main, this.line]) {
        const D = x.getAttribLocation(R.prog, "aPos");
        x.enableVertexAttribArray(D), x.vertexAttribPointer(D, 2, x.FLOAT, !1, 0, 0);
      }
      const H = x.createBuffer();
      x.bindBuffer(x.ARRAY_BUFFER, H), x.bufferData(x.ARRAY_BUFFER, g.uv, x.STATIC_DRAW);
      const oe = x.getAttribLocation(this.main.prog, "aUv");
      x.enableVertexAttribArray(oe), x.vertexAttribPointer(oe, 2, x.FLOAT, !1, 0, 0);
      const X = x.createBuffer();
      x.bindBuffer(x.ELEMENT_ARRAY_BUFFER, X), x.bufferData(x.ELEMENT_ARRAY_BUFFER, g.tris, x.STATIC_DRAW), x.bindVertexArray(null);
      const K = x.createBuffer();
      x.bindBuffer(x.ELEMENT_ARRAY_BUFFER, K), x.bufferData(x.ELEMENT_ARRAY_BUFFER, g.lines, x.STATIC_DRAW);
      let B = M.face ? 1 : 0;
      M.eyeBall !== void 0 && (B = 2 + M.eyeBall), M.halfEye !== void 0 && (B = 4 + M.halfEye);
      const Z = { name: b, image: a, mesh: g, tex: this.texture(a), vao: A, posBuf: _, uvBuf: H, triBuf: X, lineBuf: K, visible: !0, faceMode: B, color: M.color || [1, 1, 1, 1] };
      return this.layers.push(Z), Z;
    }
    destroy() {
      const b = this.gl;
      for (const a of this.layers) {
        b.deleteTexture(a.tex), a.normal && b.deleteTexture(a.normal), a.headBuf && b.deleteBuffer(a.headBuf), b.deleteVertexArray(a.vao);
        for (const g of [a.posBuf, a.uvBuf, a.triBuf, a.lineBuf]) b.deleteBuffer(g);
      }
      b.deleteProgram(this.main.prog), b.deleteProgram(this.line.prog), this.lit && b.deleteProgram(this.lit.prog), this.shadow?.destroy(), this.layers.length = 0;
    }
    setLighting(b) {
      if (this.lighting = ps({ ...ot, ...b }) ?? ot, !this.lighting.enabled) return;
      const a = this.gl;
      this.lit || (this.lit = h(a, v, y));
      for (const g of this.layers) {
        if (g.normal || g.overlay) continue;
        const M = fs(g.image, g.mesh.rect, e, !/^(eye|mouth)/.test(g.name));
        this.lightingStats.normalMs += M.ms, this.lightingStats[M.computed ? "computedLayers" : "cachedLayers"]++, g.normal = a.createTexture(), a.activeTexture(a.TEXTURE0), a.bindTexture(a.TEXTURE_2D, g.normal), a.pixelStorei(a.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !1), a.texImage2D(a.TEXTURE_2D, 0, a.RGBA, M.width, M.height, 0, a.RGBA, a.UNSIGNED_BYTE, M.data), a.generateMipmap(a.TEXTURE_2D), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MIN_FILTER, a.LINEAR_MIPMAP_LINEAR), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_MAG_FILTER, a.LINEAR), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_WRAP_S, a.CLAMP_TO_EDGE), a.texParameteri(a.TEXTURE_2D, a.TEXTURE_WRAP_T, a.CLAMP_TO_EDGE);
        const x = new Float32Array(g.mesh.rest.length / 2);
        for (let A = 0; A < x.length; A++) x[A] = t.headWeight(g.mesh.rest[A * 2], g.mesh.rest[A * 2 + 1]);
        g.headBuf = a.createBuffer(), a.bindVertexArray(g.vao), a.bindBuffer(a.ARRAY_BUFFER, g.headBuf), a.bufferData(a.ARRAY_BUFFER, x, a.STATIC_DRAW), a.enableVertexAttribArray(2), a.vertexAttribPointer(2, 1, a.FLOAT, !1, 0, 0);
      }
      a.bindVertexArray(null), this.lighting.shadow && !this.shadow && (this.shadow = new ws(a, h));
    }
    resize() {
      const b = this.canvas, a = Math.min(window.devicePixelRatio || 1, 2), g = Math.round(b.clientWidth * a), M = Math.round(b.clientHeight * a);
      (b.width !== g || b.height !== M) && (b.width = g, b.height = M);
      const { s: x, ox: A, oy: _ } = xs(g, M, b.clientWidth, n, this.pad, this.fit, this.viewport);
      this.scale = [2 * x / g, -2 * x / M], this.offset = [-1 + 2 * A / g, 1 - 2 * _ / M], this.pxScale = x, this.pxOff = [A, _];
    }
    // Takes effect from the next draw; null restores the configured fit and padding.
    setViewport(b) {
      this.viewport = an(b);
    }
    draw(b) {
      const a = this.gl;
      this.resize(), a.viewport(0, 0, this.canvas.width, this.canvas.height), a.clearColor(0, 0, 0, 0), a.clear(a.COLOR_BUFFER_BIT);
      const g = this.lighting.enabled, M = g && this.lighting.shadow;
      M && this.shadow.begin(this.canvas.width, this.canvas.height);
      const x = g ? this.lit : this.main;
      if (this.current = x, a.useProgram(x.prog), g) {
        const A = this.lighting;
        a.uniform1i(x.u.uNormal, 1), a.uniform3f(x.u.uLight, A.x, A.y, A.z), a.uniform3f(x.u.uLightColor, (A.color >> 16 & 255) / 255, (A.color >> 8 & 255) / 255, (A.color & 255) / 255), a.uniform3f(x.u.uAmbientColor, (A.ambientColor >> 16 & 255) / 255, (A.ambientColor >> 8 & 255) / 255, (A.ambientColor & 255) / 255), a.uniform4f(x.u.uLighting, A.strength, A.intensity, A.ambient, A.reach), a.uniform4f(x.u.uSurface, A.softness, A.specular, A.rim, A.detail), a.uniform1f(x.u.uAspect, this.canvas.width / this.canvas.height), a.uniform1i(x.u.uCel, A.mode === "cel" ? 1 : 0), a.uniformMatrix3fv(x.u.uHeadRotation, !1, vs(b.angleX ?? 0, b.angleY ?? 0, b.angleZ ?? 0, e.head.maxRoll));
      }
      a.uniform2fv(x.u.uScale, this.scale), a.uniform2fv(x.u.uOffset, this.offset), a.uniform1i(x.u.uTex, 0), a.uniform4fv(x.u.uEyeBox, s.flatMap((A) => [A.x0, A.x1, 0, 0])), a.uniform1fv(x.u.uEyeTop, s.flatMap((A) => A.top)), a.uniform1fv(x.u.uEyeBot, s.flatMap((A) => A.bot)), a.uniform4fv(x.u.uEyeState, b.eyes), a.uniform4f(x.u.uMouth, r.cx, r.cy, r.angle, r.halfLen), a.uniform4f(x.u.uMouthState, b.mouthOpen, b.mouthForm, r.bow, 0), a.uniform4f(x.u.uCheeks, o[0][0], o[0][1], o[1][0], o[1][1]), a.uniform1f(x.u.uCheek, b.cheek), a.activeTexture(a.TEXTURE0);
      for (const A of this.layers)
        !A.visible || A.overlay || this.drawLayer(A, A.alpha ?? 1);
      if (this.original && b.originalAlpha > 0 && this.drawLayer(this.original, b.originalAlpha), M && this.shadow.composite(this.lighting), b.showMesh) {
        const A = this.line;
        a.useProgram(A.prog), a.uniform2fv(A.u.uScale, this.scale), a.uniform2fv(A.u.uOffset, this.offset);
        for (const _ of this.layers)
          !_.visible || _.overlay || (a.bindVertexArray(_.vao), a.bindBuffer(a.ELEMENT_ARRAY_BUFFER, _.lineBuf), a.uniform4fv(A.u.uColor, _.color), a.drawElements(a.LINES, _.mesh.lines.length, a.UNSIGNED_INT, 0), a.bindBuffer(a.ELEMENT_ARRAY_BUFFER, _.triBuf));
        b.joints?.length && this.drawPoints(b.joints), a.bindVertexArray(null);
      }
    }
    drawLayer(b, a) {
      const g = this.gl, M = this.current;
      g.useProgram(M.prog), g.bindVertexArray(b.vao), g.bindBuffer(g.ARRAY_BUFFER, b.posBuf), g.bufferSubData(g.ARRAY_BUFFER, 0, b.mesh.pos), this.lighting.enabled && (g.activeTexture(g.TEXTURE1), g.bindTexture(g.TEXTURE_2D, b.normal), g.activeTexture(g.TEXTURE0)), g.bindTexture(g.TEXTURE_2D, b.tex), g.uniform4fv(M.u.uRect, b.mesh.rect), g.uniform1i(M.u.uFace, b.faceMode), g.uniform1f(M.u.uAlpha, a), g.drawElements(g.TRIANGLES, b.mesh.tris.length, g.UNSIGNED_INT, 0);
    }
    drawPoints(b) {
      const a = this.gl, g = this.line;
      if (!this.pointBuf) {
        this.pointBuf = a.createBuffer(), this.pointVao = a.createVertexArray(), a.bindVertexArray(this.pointVao), a.bindBuffer(a.ARRAY_BUFFER, this.pointBuf);
        const M = a.getAttribLocation(g.prog, "aPos");
        a.enableVertexAttribArray(M), a.vertexAttribPointer(M, 2, a.FLOAT, !1, 0, 0);
      }
      a.bindVertexArray(this.pointVao), a.bindBuffer(a.ARRAY_BUFFER, this.pointBuf), a.bufferData(a.ARRAY_BUFFER, new Float32Array(b.flat()), a.DYNAMIC_DRAW), a.uniform4f(g.u.uColor, 1, 0.85, 0.2, 1), a.drawArrays(a.POINTS, 0, b.length);
    }
    // canvas CSS px -> source image px
    toImage(b, a) {
      if (!this.pxOff) return null;
      const g = this.canvas.width / this.canvas.clientWidth;
      return [(b * g - this.pxOff[0]) / this.pxScale, (a * g - this.pxOff[1]) / this.pxScale];
    }
  }
  return { Renderer: d, buildGrid: l };
}
function As(t, e) {
  const { applyHead: n, applyBody: s, TASSELS: r, tasselAnchor: o } = t, i = (e.strands ?? []).map((a) => {
    if (a.nodes.length === 4) return a;
    const g = Array.from({ length: 4 }, (M, x) => {
      const A = x / 3 * (a.nodes.length - 1), _ = Math.min(a.nodes.length - 2, Math.floor(A)), H = A - _;
      return [0, 1].map((oe) => a.nodes[_][oe] + (a.nodes[_ + 1][oe] - a.nodes[_][oe]) * H);
    });
    return { ...a, nodes: g };
  }), u = [0, 300, 200, 140], v = 0.9, y = 7, m = { stiff: 1.7, damp: 1.6, couple: 0.85, reach: 0.9, bind: 4 }, c = Math.min(6, i.filter((a) => a.name.startsWith("bang")).length), h = { freq: 0.7, zeta: 0.22, hang: 0.85, inertia: 0.32, wind: 0.03, max: 0.55, smooth: 6 }, f = (a, g) => [a[0] * Math.cos(g) - a[1] * Math.sin(g), a[0] * Math.sin(g) + a[1] * Math.cos(g)], l = (a, g) => {
    const M = Math.hypot(a[0], a[1]);
    if (M < 1e-6) return a;
    const x = g * Math.tanh(M / g) / M;
    return [a[0] * x, a[1] * x];
  }, d = Object.fromEntries(Object.entries(e.buns ?? {}).map(([a, g]) => [a, { at: [g.cx, g.cy], k: 260, c: 11, hang: 3, max: 4 }])), p = (a, g) => {
    const M = Math.hypot(a[0], a[1]);
    M > g && (a[0] *= g / M, a[1] *= g / M);
  };
  class b {
    constructor() {
      this.gain = 1, this.out = { gain: 1, bunL: [0, 0], bunR: [0, 0] }, this.hair = {};
      for (const g of Object.keys(d))
        this.hair[g] = { p: null, v: [0, 0] }, this.out[g] = [0, 0];
      this.strands = i.map(() => ({ p: null, v: [[0, 0], [0, 0], [0, 0], [0, 0]] })), this.out.strands = i.map(() => [[0, 0], [0, 0], [0, 0], [0, 0]]), this.chains = r.map((g) => {
        const M = g.tip[0] - g.pivot[0], x = g.tip[1] - g.pivot[1], A = Math.hypot(M, x), _ = [M / A, x / A];
        return { t: g, dir: _, L1: A * g.split, L2: A * (1 - g.split), pts: null, prev: null, phi: [0, 0], anchor: [0, 0] };
      }), this.time = 0;
    }
    hairAnchor(g, M) {
      const x = [g[0], g[1]];
      return n(x, 1, M), s(x, g[1], M), x;
    }
    step(g, M) {
      t.stepBody?.(g, M);
      const x = Math.max(1, Math.ceil(M / (1 / 240))), A = Math.min(M, 0.05) / x, _ = -g.angleZ / 30 * e.head.maxRoll - g.bodyAngleZ / 10 * e.body.maxRoll, H = this.gain;
      i.forEach((X, K) => {
        const B = this.strands[K], Z = this.out.strands[K], R = X.nodes.map((k) => this.hairAnchor(k, g));
        B.p || (B.p = R.map((k) => [...k]));
        const D = K * 1.7;
        for (let k = 0; k < x; k++) {
          const E = this.time + k * A;
          for (let L = 1; L < 4; L++) {
            const F = Math.hypot(X.nodes[L][0] - X.nodes[0][0], X.nodes[L][1] - X.nodes[0][1]), P = (Math.sin(E * 1.3) * 0.5 + Math.sin(E * 3.1) * 0.3 + Math.sin(E * 4.7 + D) * 0.2) * X.max * 0.1 * L / 3, Y = [B.p[L - 1][0] - R[L - 1][0], B.p[L - 1][1] - R[L - 1][1]], O = R[L][0] + Y[0] * v * m.couple - Math.sin(_) * F * 0.12 + P, G = R[L][1] + Y[1] * v * m.couple, q = u[L] * X.k * m.stiff / Math.max(0.35, H), te = y * m.damp * Math.sqrt(m.stiff) / Math.max(0.5, Math.sqrt(H)), ne = B.v[L], Q = B.p[L];
            ne[0] += (q * (O - Q[0]) - te * ne[0]) * A, ne[1] += (q * (G - Q[1]) - te * ne[1]) * A, Q[0] += ne[0] * A, Q[1] += ne[1] * A;
          }
          B.p[0] = [...R[0]];
        }
        for (let k = 0; k < 4; k++) {
          const E = [B.p[k][0] - R[k][0], B.p[k][1] - R[k][1]];
          Z[k] = l(E, Math.max(0.5, X.max * m.reach * Math.max(1, H) * k / 3));
        }
      });
      for (const [X, K] of Object.entries(d)) {
        const B = this.hair[X], Z = this.hairAnchor(K.at, g), R = Math.sin(this.time * 1.3 + K.at[0] * 0.01) * 0.6 + Math.sin(this.time * 2.9 + K.at[1] * 0.02) * 0.4, D = Z[0] - Math.sin(_) * K.hang + R * K.max * 0.12, k = Z[1];
        B.p || (B.p = [D, k]);
        const E = K.k / Math.max(0.35, H), L = K.c / Math.max(0.5, Math.sqrt(H));
        for (let P = 0; P < x; P++)
          B.v[0] += (E * (D - B.p[0]) - L * B.v[0]) * A, B.v[1] += (E * (k - B.p[1]) - L * B.v[1]) * A, B.p[0] += B.v[0] * A, B.p[1] += B.v[1] * A;
        const F = [B.p[0] - Z[0], B.p[1] - Z[1]];
        p(F, K.max * Math.max(1, H)), this.out[X] = F;
      }
      this.out.gain = 1;
      const oe = this.out.strands;
      for (let X = 0; X < m.bind; X++) for (let K = 1; K < 4; K++) {
        const B = oe.slice(0, c).map((Z) => [...Z[K]]);
        for (let Z = 0; Z < c; Z++) {
          const R = B[Math.max(0, Z - 1)], D = B[Math.min(c - 1, Z + 1)];
          for (const k of [0, 1]) oe[Z][K][k] = B[Z][k] * 0.5 + (R[k] + D[k]) * 0.25;
        }
      }
      for (const X of this.chains) {
        const K = o(X.t, g, this.out, [0, 0]);
        X.st || (X.st = { th: [0, 0], w: [0, 0], pos: [...K], vel: [0, 0], acc: [0, 0] });
        const B = X.st, Z = h, R = [(K[0] - B.pos[0]) / Math.max(M, 1e-3), (K[1] - B.pos[1]) / Math.max(M, 1e-3)], D = 1 - Math.exp(-M * Z.smooth), k = [(R[0] - B.vel[0]) / Math.max(M, 1e-3), (R[1] - B.vel[1]) / Math.max(M, 1e-3)];
        B.acc = [B.acc[0] + (k[0] - B.acc[0]) * D, B.acc[1] + (k[1] - B.acc[1]) * D], B.vel = [B.vel[0] + (R[0] - B.vel[0]) * D, B.vel[1] + (R[1] - B.vel[1]) * D], B.pos = [...K];
        const E = [-X.dir[1], X.dir[0]], L = -(B.acc[0] * E[0] + B.acc[1] * E[1]) / (X.L1 + X.L2) * Z.inertia, F = (Math.sin(this.time * 0.9 + X.t.pivot[0]) * 0.6 + Math.sin(this.time * 0.37 + X.t.pivot[1]) * 0.4) * Z.wind, P = -_ * Z.hang + F, Y = 2 * Math.PI * Z.freq / Math.sqrt(Math.max(0.4, H)), O = Y * 1.35;
        for (let ne = 0; ne < x; ne++) {
          const Q = -Y * Y * (B.th[0] - P) - 2 * Z.zeta * Y * B.w[0] + L;
          B.w[0] += Q * A, B.th[0] += B.w[0] * A;
          const re = -O * O * (B.th[1] - B.th[0]) - 2 * Z.zeta * O * B.w[1] + L * 0.4 + Q * 0.5;
          B.w[1] += re * A, B.th[1] += B.w[1] * A;
        }
        B.th[0] = Math.max(-0.55, Math.min(Z.max, B.th[0])), B.th[1] = Math.max(-0.55 * 1.4, Math.min(Z.max * 1.4, B.th[1])), X.phi = [B.th[0], B.th[1]];
        const G = f(X.dir, B.th[0]), q = f(X.dir, B.th[1]), te = [K[0] + G[0] * X.L1, K[1] + G[1] * X.L1];
        X.pts = [[...K], te, [te[0] + q[0] * X.L2, te[1] + q[1] * X.L2]], X.anchor = K;
      }
      return this.time += M, this.out;
    }
  }
  return { Physics: b };
}
const _n = (t, e) => t.reduce((n, s, r) => n + s * e[r], 0);
function Es(t, e) {
  const n = e.length, s = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let u = 0; u <= i; u++) {
    let v = t[i][u];
    for (let y = 0; y < u; y++) v -= s[i][y] * s[u][y];
    s[i][u] = i === u ? Math.sqrt(Math.max(1e-18, v)) : v / s[u][u];
  }
  const r = [], o = [];
  for (let i = 0; i < n; i++) r[i] = (e[i] - _n(s[i].slice(0, i), r)) / s[i][i];
  for (let i = n - 1; i >= 0; i--) {
    let u = r[i];
    for (let v = i + 1; v < n; v++) u -= s[v][i] * o[v];
    o[i] = u / s[i][i];
  }
  return o;
}
function Ss(t) {
  const e = t.map((r) => [...r]), n = e.length, s = e.map((r, o) => e.map((i, u) => +(o === u)));
  for (let r = 0; r < 100 * n * n; r++) {
    let o = 0, i = 1, u = 0;
    for (let l = 0; l < n; l++) for (let d = l + 1; d < n; d++) Math.abs(e[l][d]) > u && (u = Math.abs(e[l][d]), o = l, i = d);
    if (u < 1e-12) break;
    const v = 0.5 * Math.atan2(2 * e[o][i], e[i][i] - e[o][o]), y = Math.cos(v), m = Math.sin(v), c = e[o][o], h = e[i][i], f = e[o][i];
    for (let l = 0; l < n; l++) if (l !== o && l !== i) {
      const d = e[l][o], p = e[l][i];
      e[l][o] = e[o][l] = y * d - m * p, e[l][i] = e[i][l] = m * d + y * p;
    }
    e[o][o] = y * y * c - 2 * m * y * f + m * m * h, e[i][i] = m * m * c + 2 * m * y * f + y * y * h, e[o][i] = e[i][o] = 0;
    for (let l = 0; l < n; l++) {
      const d = s[l][o], p = s[l][i];
      s[l][o] = y * d - m * p, s[l][i] = m * d + y * p;
    }
  }
  return { values: e.map((r, o) => r[o]), vectors: s };
}
function Os(t, e, n, s = 1) {
  const r = t.map((c, h) => t.slice(h).reduce((f, l) => f + l, 0)), o = t.map((c, h) => t.map((f, l) => r[Math.max(h, l)] * c * f)), i = t.map((c, h) => e * r[h] * c), u = i.map(Math.sqrt), v = Ss(o.map((c, h) => c.map((f, l) => f / u[h] / u[l]))), y = v.values.indexOf(Math.max(...v.values)), m = t.map((c, h) => t.map((f, l) => u[h] * u[l] * v.values.reduce((d, p, b) => d + v.vectors[h][b] * v.vectors[l][b] * 2 * n * Math.sqrt(p) * (b === y ? 1 : s), 0)));
  return { lengths: t, mass: r, coefficient: o, stiffness: i, damping: m, frequencies: v.values.map((c) => 1 / Math.sqrt(c) / (2 * Math.PI)).sort((c, h) => c - h), angles: t.map(() => 0), velocities: t.map(() => 0) };
}
function Rt(t, e = t.angles, n = t.velocities) {
  let s = t.stiffness.reduce((r, o, i) => r + o * (1 - Math.cos(e[i])), 0);
  for (let r = 0; r < e.length; r++) for (let o = 0; o < e.length; o++) s += 0.5 * t.coefficient[r][o] * Math.cos(e[r] - e[o]) * n[r] * n[o];
  return s;
}
function Ts(t, e, n = 0, s = 1) {
  const r = t.angles, o = t.velocities, i = t.coefficient.map((m, c) => m.map((h, f) => h * Math.cos(r[c] - r[f]))), u = r.map((m, c) => _n(i[c], o) + e * (-t.stiffness[c] * s * Math.sin(m) - n * t.mass[c] * t.lengths[c] * Math.cos(m) - t.coefficient[c].reduce((h, f, l) => h + f * Math.sin(m - r[l]) * o[l] * o[l], 0)));
  let v = Es(i.map((m, c) => m.map((h, f) => h + e * t.damping[c][f])), u), y = r.map((m, c) => m + e * v[c]);
  if (n === 0 && s === 1) {
    const m = Rt(t), c = Rt(t, y, v.map(() => 0)), h = Rt(t, y, v);
    if (h > m)
      if (c > m)
        y = [...r], v = o.map((f) => f * 0.999);
      else {
        const f = Math.sqrt(Math.max(0, (m - c) / Math.max(1e-30, h - c)));
        v = v.map((l) => l * f);
      }
  }
  t.angles = y, t.velocities = v;
}
const Rn = Object.freeze({
  responseGain: 1,
  swing: 1,
  stiffness: 1,
  damping: 1,
  follow: 0.85,
  cohesion: 3,
  wind: 0.05,
  max: 20
}), Bn = Object.freeze({ tierGain: 1, highModeDamping: 1 });
function Ls(t) {
  if (!t || typeof t != "object" || Array.isArray(t)) throw new TypeError("Expected cloth tuning");
  for (const [e, n] of Object.entries(t)) {
    if (!Object.hasOwn(Rn, e) && !Object.hasOwn(Bn, e)) throw new RangeError(`Unknown cloth tuning: ${e}`);
    if (typeof n != "number" || !Number.isFinite(n)) throw new RangeError(`${e}: expected a finite number`);
    if (["tierGain", "highModeDamping", "responseGain", "swing", "stiffness", "damping", "max"].includes(e) && n <= 0) throw new RangeError(`${e}: must be positive`);
    if (["follow", "wind"].includes(e) && (n < 0 || e === "follow" && n > 1)) throw new RangeError(`${e}: out of range`);
    if (e === "cohesion" && (!Number.isInteger(n) || n < 0 || n > 8)) throw new RangeError("cohesion: expected an integer from 0 to 8");
  }
}
function ln(t, e) {
  const n = [0];
  for (let r = 1; r < t.length; r++)
    n.push(n[r - 1] + Math.hypot(t[r][0] - t[r - 1][0], t[r][1] - t[r - 1][1]));
  const s = n.at(-1);
  return Array.from({ length: e }, (r, o) => {
    const i = s * o / (e - 1);
    let u = 1;
    for (; u < t.length - 1 && n[u] < i; ) u++;
    const v = (i - n[u - 1]) / Math.max(1e-9, n[u] - n[u - 1]);
    return [0, 1].map((y) => t[u - 1][y] + (t[u][y] - t[u - 1][y]) * v);
  });
}
function Fs(t, e) {
  const { baseWeights: n, deformBase: s } = t, r = { bounceHz: 2.6, zeta: 0.25 }, o = e.legs ? 0.8 / ((Math.hypot(...e.legs.left.ankle.map((h, f) => h - e.legs.left.hip[f])) + Math.hypot(...e.legs.right.ankle.map((h, f) => h - e.legs.right.hip[f]))) / 2) : 1.6 / e.image.height, i = 0.8, u = (e.cloth ?? []).map((h) => {
    const f = Tn(h), l = f.custom ? f.cols : h.columns ?? 8, d = f.custom ? f.rows : h.rows ?? 5, p = ln(h.waist, l), b = ln(h.hem, l), a = new Float64Array(d * l * 2);
    for (let M = 0; M < d; M++) for (let x = 0; x < l; x++) {
      const A = M / (d - 1), _ = (M * l + x) * 2;
      a[_] = p[x][0] + (b[x][0] - p[x][0]) * A, a[_ + 1] = p[x][1] + (b[x][1] - p[x][1]) * A;
    }
    f.custom && a.set(f.rest);
    const g = Array.from({ length: l }, (M, x) => {
      const A = x * 2, _ = ((d - 1) * l + x) * 2;
      return !f.custom && Math.hypot(a[_] - a[A], a[_ + 1] - a[A + 1]) <= 1;
    });
    return {
      grid: f,
      pinned: g,
      pendulums: (
        /** @type {ReturnType<typeof pendulumSystem>[]} */
        []
      ),
      systemKey: null,
      c: h,
      gravity: 9.80665 / (h.scale === void 0 ? o : h.scale / 1e3),
      tuning: Object.fromEntries(Object.entries({ ...Rn, ...Bn }).map(([M, x]) => [M, h[M] ?? x])),
      cols: l,
      rows: d,
      rest: a,
      top: f.custom ? f.top : p,
      weights: (f.custom ? f.top : p).map(([M, x]) => n(M, x, 0)),
      target: new Float64Array(a.length),
      previous: null,
      pivotVelocity: new Float64Array(l * 2),
      angle: new Float64Array(l),
      angularVelocity: new Float64Array(l),
      lowerAngle: new Float64Array(l),
      lowerAngularVelocity: new Float64Array(l),
      bounce: new Float64Array(l),
      bounceVelocity: new Float64Array(l),
      out: Float64Array.from(a),
      physicalOut: Float64Array.from(a),
      parent: null,
      parentLoc: null,
      meshes: []
    };
  }), v = Object.fromEntries(u.map((h) => [h.c.name, h]));
  function y(h, f, l) {
    const d = h.grid.custom || h.pinned.some(Boolean);
    let p = null;
    for (let b = 0; b < h.rows - 1; b++) for (let a = 0; a < h.cols - 1; a++) {
      const g = [(b * h.cols + a) * 2, (b * h.cols + a + 1) * 2, ((b + 1) * h.cols + a + 1) * 2, ((b + 1) * h.cols + a) * 2], [M, x, A, _, H, oe, X, K] = g.flatMap((D) => [h.rest[D], h.rest[D + 1]]);
      let B = 0.5, Z = 0.5;
      for (let D = 0; D < 10; D++) {
        const k = M * (1 - B) * (1 - Z) + A * B * (1 - Z) + H * B * Z + X * (1 - B) * Z - f, E = x * (1 - B) * (1 - Z) + _ * B * (1 - Z) + oe * B * Z + K * (1 - B) * Z - l, L = (A - M) * (1 - Z) + (H - X) * Z, F = (_ - x) * (1 - Z) + (oe - K) * Z, P = (X - M) * (1 - B) + (H - A) * B, Y = (K - x) * (1 - B) + (oe - _) * B, O = L * Y - F * P;
        if (Math.abs(O) < 1e-9) break;
        B -= (k * Y - E * P) / O, Z -= (L * E - F * k) / O;
      }
      let R = Math.max(0, -B, B - 1) + Math.max(0, -Z, Z - 1);
      if (d) {
        const D = Math.max(0, Math.min(1, B)), k = Math.max(0, Math.min(1, Z)), E = M * (1 - D) * (1 - k) + A * D * (1 - k) + H * D * k + X * (1 - D) * k, L = x * (1 - D) * (1 - k) + _ * D * (1 - k) + oe * D * k + K * (1 - D) * k;
        R = Math.hypot(E - f, L - l);
      }
      (!p || R < p.miss) && (p = { q: g, s: B, t: Z, miss: R });
    }
    if (p.s = Math.min(d ? 1 : 4, Math.max(d ? 0 : -3, p.s)), p.t = Math.min(d ? 1 : 4, Math.max(d ? 0 : -3, p.t)), d) {
      const b = [0, 0];
      m(h.rest, p, b), p.offset = [f - b[0], l - b[1]];
    }
    return p;
  }
  function m(h, f, l) {
    const { q: d, s: p, t: b } = f, a = [(1 - p) * (1 - b), p * (1 - b), p * b, (1 - p) * b];
    l[0] = f.offset?.[0] ?? 0, l[1] = f.offset?.[1] ?? 0;
    for (let g = 0; g < 4; g++)
      l[0] += h[d[g]] * a[g], l[1] += h[d[g] + 1] * a[g];
    return l;
  }
  for (const h of u) h.c.parent && (h.parent = v[h.c.parent], h.parentLoc = h.top.map(([f, l]) => y(h.parent, f, l)));
  class c {
    constructor() {
      this.gain = 1, this.time = 0;
    }
    setTuning(f, l) {
      if (Ls(l), f !== null && !Object.hasOwn(v, f)) throw new RangeError(`Unknown cloth: ${f}`);
      for (const d of u) (f === null || d.c.name === f) && Object.assign(d.tuning, l);
    }
    /** Skin a layer mesh (rest/pos arrays in source px) to the named garment. */
    attach(f, l) {
      const d = v[f], p = [];
      for (let b = 0; b < l.rest.length; b += 2) p.push(y(d, l.rest[b], l.rest[b + 1]));
      d.meshes.push({ mesh: l, locs: p });
    }
    step(f, l, d) {
      if (l < 0) return;
      const p = Math.min(l, 0.05), b = Math.max(1, Math.ceil(p * 240)), a = p / b, g = [0, 0];
      for (const M of u) {
        const { cols: x, rows: A, rest: _, target: H, out: oe, angle: X, angularVelocity: K, lowerAngle: B, lowerAngularVelocity: Z, bounce: R, bounceVelocity: D } = M, { stiffness: k, damping: E, max: L, swing: F, follow: P, cohesion: Y, wind: O, responseGain: G, tierGain: q, highModeDamping: te } = M.tuning, ne = this.gain * (G ?? 1), Q = new Float64Array(x * 2), re = new Float64Array(x * 2), C = new Float64Array(x * 2);
        for (let S = 0; S < x; S++) {
          M.parent ? m(M.parent.physicalOut, M.parentLoc[S], g) : s(M.top[S][0], M.top[S][1], M.weights[S], f, d, g), Q[S * 2] = g[0], Q[S * 2 + 1] = g[1], M.parent && m(M.parent.out, M.parentLoc[S], g), re[S * 2] = g[0], re[S * 2 + 1] = g[1];
          for (let j = 0; j < 2; j++) {
            const N = S * 2 + j, U = M.previous && p > 0 ? (Q[N] - M.previous[N]) / p : 0;
            C[N] = p > 0 ? (U - M.pivotVelocity[N]) / p : 0, M.pivotVelocity[N] = U;
          }
          for (let j = 0; j < A; j++) {
            const N = (j * x + S) * 2;
            H[N] = _[N] + g[0] - M.top[S][0], H[N + 1] = _[N + 1] + g[1] - M.top[S][1];
          }
        }
        M.previous = Q;
        const V = F * Math.sqrt(k), w = 2 * Math.PI * r.bounceHz;
        if (M.grid.custom) {
          const S = `${V}:${E}:${te}`;
          if (M.systemKey !== S) {
            const W = M.pendulums;
            M.pendulums = M.grid.lengths.map((ee, ie) => {
              const J = M.grid.joints[ie], se = Os(J.slice(1).map((he, le) => (he - J[le]) * ee * i), M.gravity * V ** 2, r.zeta * E, te);
              return W[ie] && (se.angles = W[ie].angles, se.velocities = W[ie].velocities), se;
            }), M.systemKey = S;
          }
          const j = Math.max(...M.pendulums.flatMap((W) => W.frequencies)), N = Math.max(b, Math.ceil(p * j * 32)), U = p / N;
          for (let W = 0; W < N; W++) {
            const ee = this.time + (W + 1) * U, ie = (Math.sin(ee * 1.1) * 0.6 + Math.sin(ee * 2.3) * 0.4) * L * O;
            for (let J = 0; J < x; J++) {
              const se = C[J * 2 + 1], he = Math.max(M.gravity * 0.1, M.gravity - se), le = Math.max(-8 * M.gravity, Math.min(8 * M.gravity, C[J * 2])) - he * ie / M.grid.lengths[J];
              Ts(M.pendulums[J], U, le, he / M.gravity), D[J] += (-(w ** 2) * R[J] - 2 * w * D[J] - se * 0.15) * U, R[J] += D[J] * U;
            }
          }
          for (let W = 0; p > 0 && W < Y; W++) for (const ee of ["angles", "velocities"]) {
            const ie = M.pendulums.map((J) => [...J[ee]]);
            M.pendulums.forEach((J, se) => {
              J[ee] = ie[se].map((he, le) => 0.5 * he + 0.25 * (ie[Math.max(0, se - 1)][le] + ie[Math.min(x - 1, se + 1)][le]));
            });
          }
          const z = (W, ee, ie, J = 1) => {
            for (let se = 0; se < x; se++) {
              const he = M.grid.joints[se], le = M.grid.seams[se], we = M.grid.lengths[se], be = L * 0.1 * Math.tanh(R[se] * ie / (L * 0.1)), Te = 2 * Math.asin(Math.min(0.95, (L - Math.abs(be)) / (2 * we))), $ = M.pendulums[se].angles[0], I = M.pendulums[se].angles.map((ue) => {
                const fe = J === 1 ? ue : $ + (ue - $) * J;
                return Te * Math.tanh(fe * ie / Te);
              }), ae = [Array.from(ee.slice(se * 2, se * 2 + 2))];
              for (let ue = 0; ue < I.length; ue++) {
                const fe = Je(le, he[ue]), me = Je(le, he[ue + 1]), ve = me[0] - fe[0], xe = me[1] - fe[1], Ee = I[ue];
                ae.push([ae[ue][0] + ve * Math.cos(Ee) + xe * Math.sin(Ee), ae[ue][1] - ve * Math.sin(Ee) + xe * Math.cos(Ee)]);
              }
              for (let ue = 0; ue < A; ue++) {
                const fe = M.grid.fractions[se][ue];
                let me = 0;
                for (; me < I.length - 1 && fe > he[me + 1] + 1e-9; ) me++;
                const ve = Je(le, he[me]), xe = Je(le, fe), Ee = (fe - he[me]) / (he[me + 1] - he[me]), _e = I[me] * (1 - 0.1 * (1 - P) * (1 - Ee)), Le = xe[0] - ve[0], ce = xe[1] - ve[1], Ce = (ue * x + se) * 2;
                W[Ce] = ae[me][0] + Le * Math.cos(_e) + ce * Math.sin(_e), W[Ce + 1] = ae[me][1] - Le * Math.sin(_e) + ce * Math.cos(_e) + be * fe;
              }
            }
          };
          z(M.physicalOut, Q, 1), z(oe, re, ne, q);
          continue;
        }
        for (let S = 0; S < b; S++) {
          const j = this.time + (S + 1) * a, N = (Math.sin(j * 1.1) * 0.6 + Math.sin(j * 2.3) * 0.4) * L * O;
          for (let U = 0; U < x; U++) {
            if (M.pinned[U]) continue;
            const z = U * 2, W = ((A - 1) * x + U) * 2, ee = Math.max(1, Math.hypot(_[W] - _[z], _[W + 1] - _[z + 1])), ie = Math.max(M.gravity * 0.1, M.gravity - C[z + 1]), J = i * ee / 2, se = ie / J * V * V, he = Math.sqrt(se), le = r.zeta * E, we = he * Math.sqrt(2 - Math.SQRT2), be = he * Math.sqrt(2 + Math.SQRT2), Te = 2 * le * we * be / (we + be), $ = 2 * le / (we + be), I = X[U] - B[U], ae = Math.cos(I), ue = Math.sin(I), fe = K[U], me = Z[U], ve = (Math.max(-8 * M.gravity, Math.min(8 * M.gravity, C[z])) - ie * N / ee) / J, xe = Te * (2 * fe + ae * me) + $ * 2 * se * fe, Ee = Te * (ae * fe + me) + $ * se * me, _e = -2 * se * Math.sin(X[U]) - ue * me * me - 2 * ve * Math.cos(X[U]) - xe, Le = -se * Math.sin(B[U]) + ue * fe * fe - ve * Math.cos(B[U]) - Ee, ce = 2 - ae * ae;
            K[U] += (_e - ae * Le) / ce * a, Z[U] += (2 * Le - ae * _e) / ce * a, X[U] += K[U] * a, B[U] += Z[U] * a, D[U] += (-w * w * R[U] - 2 * w * D[U] - C[z + 1] * 0.15) * a, R[U] += D[U] * a;
          }
        }
        for (let S = 0; p > 0 && S < Y; S++) for (const j of [X, K, B, Z]) {
          const N = j.slice();
          for (let U = 0; U < x; U++) j[U] = M.pinned[U] ? 0 : N[U] * 0.5 + (N[Math.max(0, U - 1)] + N[Math.min(x - 1, U + 1)]) * 0.25;
        }
        const T = (S, j, N) => {
          for (let U = 0; U < x; U++) {
            const z = U * 2, W = ((A - 1) * x + U) * 2;
            if (M.pinned[U]) {
              for (let I = 0; I < A; I++) {
                const ae = (I * x + U) * 2;
                S[ae] = _[ae] + j[z] - _[z], S[ae + 1] = _[ae + 1] + j[z + 1] - _[z + 1];
              }
              continue;
            }
            const ee = Math.max(1, Math.hypot(_[W] - _[z], _[W + 1] - _[z + 1])), ie = L * 0.1 * Math.tanh(R[U] * N / (L * 0.1)), J = 2 * Math.asin(Math.min(0.95, (L - Math.abs(ie)) / (2 * ee))), se = J * Math.tanh(X[U] * N / J), he = J * Math.tanh(B[U] * N / J), le = 0.1 * (1 - P), we = (_[W] - _[z]) / 2, be = (_[W + 1] - _[z + 1]) / 2, Te = j[z] + we * Math.cos(se) + be * Math.sin(se), $ = j[z + 1] - we * Math.sin(se) + be * Math.cos(se);
            for (let I = 0; I < A; I++) {
              const ae = I / (A - 1), ue = (I * x + U) * 2, fe = ae <= 0.5, me = fe ? ae * 2 : (ae - 0.5) * 2, ve = (fe ? se : he) * (1 - le + le * me), xe = Math.cos(ve), Ee = Math.sin(ve), _e = we * me, Le = be * me;
              S[ue] = (fe ? j[z] : Te) + _e * xe + Le * Ee, S[ue + 1] = (fe ? j[z + 1] : $) - _e * Ee + Le * xe + ie * ae;
            }
          }
        };
        T(M.physicalOut, Q, 1), T(oe, re, ne);
      }
      this.time += p;
    }
    deform() {
      const f = [0, 0];
      for (const l of u) for (const { mesh: d, locs: p } of l.meshes)
        for (let b = 0; b < p.length; b++)
          m(l.out, p[b], f), d.pos[b * 2] = f[0], d.pos[b * 2 + 1] = f[1];
    }
    /** Grid nodes per garment, for debug overlays. */
    get grids() {
      return u.map((f) => ({ name: f.c.name, cols: f.cols, rows: f.rows, nodes: f.out }));
    }
  }
  return { Cloth: c, garments: u };
}
const ks = /* @__PURE__ */ new Set(["mouth_a", "mouth_a_half", "mouth_i", "mouth_o", "mouth_e", "mouth_u"]);
function _s(t, e) {
  const { baseWeights: n, deformBase: s, MOUTH: r } = t, o = (x, A, _) => {
    const H = Math.min(1, Math.max(0, (_ - x) / (A - x)));
    return H * H * (3 - 2 * H);
  }, i = e.mouth.area, u = {
    a: { sprite: "mouth_a", ref: 0.9, width: 1 },
    aHalf: { sprite: "mouth_a_half", ref: 0.55, width: 1 },
    i: { sprite: "mouth_i", ref: 0.55, width: 1 },
    e: { sprite: "mouth_a_half", ref: 0.65, width: 1.06 },
    o: { sprite: "mouth_o", ref: 0.75, width: 1 },
    u: { sprite: "mouth_o", ref: 0.75, width: 0.78 }
  }, v = 0.16, y = {
    angry: "mouth_angry",
    sad: "mouth_sad",
    smile: "mouth_smile",
    shy: "mouth_shy",
    halfLidded: "mouth_half_lidded"
  };
  function m(x, A) {
    const _ = (X, K, B) => X >= K - (A ? 0.07 : 0) && X < B + (A ? 0.07 : 0), H = [["i", -9, -0.55], ["e", -0.55, -0.2], ["a", -0.2, 0.35], ["o", 0.35, 0.75], ["u", 0.75, 9]], oe = A && H.find((X) => X[0] === A || A === "aHalf" && X[0] === "a");
    return oe && _(x, oe[1], oe[2]) ? oe[0] : H.find((X) => x >= X[1] && x < X[2])[0];
  }
  const c = 0.75, h = 0.3, f = 0.06, l = {
    sad: "eyes_sad",
    surprise: "eyes_surprise",
    angry: "eyes_angry",
    shy: "eyes_shy",
    halfLidded: "eyes_half_lidded"
  };
  function d(x, A, _ = null) {
    return _ && x >= h ? _ : x >= c ? null : x < h ? A >= 0.5 ? "eyes_smile" : "eyes_closed" : "eyes_half";
  }
  function p(x, A, _ = null) {
    if (x < v) return null;
    const H = m(A, _);
    return H === "a" ? x >= 0.6 ? "a" : "aHalf" : H;
  }
  function b(x) {
    return r.cy + (x - r.cx) * Math.tan(r.angle);
  }
  function a() {
    return i.cx;
  }
  function g(x, A) {
    const _ = Math.cos(-i.angle), H = Math.sin(-i.angle), oe = x - i.cx, X = A - i.cy, K = (oe * _ - X * H) / i.rx, B = (oe * H + X * _) / i.ry;
    return 1 - o(0.55, 0.95, Math.hypot(K, B));
  }
  function M(x, A, _, H, oe) {
    const X = /* @__PURE__ */ Object.create(null), K = (O) => /^eyes_(closed|smile)(?:_[01])?$/.test(O), B = (O) => K(O) ? 1 : O.startsWith("eyes_") ? 0 : ks.has(O) ? 3 : 2, Z = Object.entries(A.layers).sort((O, G) => B(O[0]) - B(G[0]));
    for (const [O, G] of Z) {
      const q = H(G, e.mesh.spriteCell, oe(_[O]), _[O].width), te = [], ne = [];
      for (let C = 0; C < q.rest.length / 2; C++) {
        const V = q.rest[C * 2], w = q.rest[C * 2 + 1];
        te.push(n(V, w, 0)), ne.push(O.startsWith("mouth") ? g(V, w) : 0);
      }
      const Q = O === "eyes_half_0" ? 0 : O === "eyes_half_1" ? 1 : void 0, re = x.addLayer(O, _[O], q, { color: [0.4, 1, 0.8, 0.6], halfEye: Q });
      re.visible = !1, X[O] = { mesh: q, W: te, inner: ne, layer: re };
    }
    const R = [0, 1].map((O) => !!(X[`eyes_closed_${O}`] && X[`eyes_half_${O}`])), D = { ...u };
    X.mouth_e && (D.e = { sprite: "mouth_e", ref: 0.65, width: 1 }), X.mouth_u && (D.u = { sprite: "mouth_u", ref: 0.75, width: 1 });
    const k = Object.values(D).some((O) => X[O.sprite]), E = (O, G) => (O === "eyes_smile" && !X[`eyes_smile_${G}`] && (O = "eyes_closed"), O === "open" || X[`${O}_${G}`] ? O : "open"), L = [0, 0];
    let F = null;
    const P = [0, 1].map(() => ({ cur: "open", prev: "open", t: 1 }));
    function Y(O, G, q, te, ne = 1) {
      const Q = O.mesh.rest, re = O.mesh.pos;
      for (let C = 0; C < O.W.length; C++) {
        let V = Q[C * 2], w = Q[C * 2 + 1];
        const T = O.inner[C];
        if (T > 0) {
          const S = b(V);
          w = S + (w - S) * (1 + (te - 1) * T), V = a() + (V - a()) * (1 + (ne - 1) * T);
        }
        s(V, w, O.W[C], G, q, L), re[C * 2] = L[0], re[C * 2 + 1] = L[1];
      }
    }
    return {
      /**
       * Show / hide and deform the sprites for this frame.
       * Returns which eyes are covered by a sprite, so the layered eye parts can be hidden, and
       * whether a drawing shows the mouth, so the shader mouth can be left out.
       * @param {string | { eyes?: string | null, blink?: boolean, mouth?: string | null } | null} mood
       * Built-in mood or explicit sprite names for a custom expression.
       */
      update(O, G, q = 1 / 60, te = null) {
        for (const S of Object.values(X)) S.layer.visible = !1;
        const ne = typeof te == "string" ? { eyes: l[te], mouth: y[te] } : te, Q = [!1, !1];
        [
          [O.eyeROpen, O.eyeSmile],
          [O.eyeLOpen, O.eyeSmileL ?? O.eyeSmile]
        ].forEach(([S, j], N) => {
          const U = P[N], z = ne?.eyes && X[`${ne.eyes}_${N}`] ? ne.eyes : null, W = E((z && ne.blink === !1 ? z : d(S, j, z)) ?? "open", N);
          W !== U.cur && (U.prev = U.cur, U.cur = W, U.t = 0), U.t = q > 0 ? Math.min(1, U.t + q / f) : 1;
          const ee = o(0, 1, U.t), ie = (se, he) => {
            if (se === "open" || he <= 1e-3) return;
            const le = X[`${se}_${N}`];
            le && (le.layer.visible = !0, le.layer.alpha = he, Y(le, O, G, 1));
          }, J = (se) => se === "open" ? -1 : K(se) ? 1 : 0;
          U.t >= 1 ? ie(U.cur, 1) : J(U.cur) > J(U.prev) ? (ie(U.prev, 1), ie(U.cur, ee)) : (ie(U.cur, 1), ie(U.prev, 1 - ee)), Q[N] = U.cur !== "open" && ee >= 0.999;
        });
        const re = p(O.mouthOpen, O.mouthForm, F);
        F = re;
        const C = re && D[re], V = C && X[C.sprite], w = ne?.mouth && X[ne.mouth], T = !!(w && (!V || O.mouthOpen < v + 0.04));
        if (T && (w.layer.visible = !0, w.layer.alpha = 1, Y(w, O, G, 1)), V && !(T && V === w)) {
          V.layer.visible = !0, V.layer.alpha = o(v, v + 0.04, O.mouthOpen);
          const S = Math.min(1.1, Math.max(0.5, O.mouthOpen / C.ref));
          Y(V, O, G, S, C.width);
        }
        return { eyes: Q, mouth: re, mouthDrawn: T && !(te === "angry" || te === "sad") || k && (!C || !!V) };
      },
      /** Whether each eye has the closed and half-closed drawings, so the layered eye stays open. */
      eyesDrawn: R
    };
  }
  return { createSprites: M, mouthShape: p, eyeSprite: d };
}
const hn = {
  angry: "angry",
  angryTalk: "angry",
  sad: "sad",
  sadTalk: "sad",
  surprise: "surprise",
  surprisedTalk: "surprise"
}, cn = {
  halfLidded: "halfLidded",
  jito: "halfLidded",
  shy: "shy",
  smile: "smile",
  happyTalk: "smile"
};
function Rs(t, e) {
  return t && t !== "neutral" ? hn[t] ?? null : (e && hn[e]) ?? null;
}
function Bs(t, e, n) {
  if (t) return { eyes: t.eyes, blink: t.blink, mouth: t.mouth };
  const s = e && e !== "neutral" ? e : n;
  return Object.hasOwn(cn, s) ? cn[s] : Rs(e, n);
}
function Us(t, e, n, s = 6) {
  let r = e, o = n, i = -1, u = -1;
  for (let m = 0; m < n; m++) {
    const c = m * e;
    for (let h = 0; h < e; h++)
      t[c + h] > 3 && (h < r && (r = h), h > i && (i = h), m < o && (o = m), m > u && (u = m));
  }
  if (i < 0) return null;
  const v = Math.max(0, r - s), y = Math.max(0, o - s);
  return [v, y, Math.min(e, i + 1 + s) - v, Math.min(n, u + 1 + s) - y];
}
function $s(t, e, n, s, r, o, i = 16, u, v, y) {
  const m = /* @__PURE__ */ new Map();
  for (const c of e.overlays) {
    const h = n[c.name];
    if (u !== void 0 && h.width !== u || v !== void 0 && h.height !== v)
      throw new Error(`overlay ${c.name}: image size does not match base.png`);
    const f = r(h), l = Us(f, h.width, h.height);
    if (!l) continue;
    const [d, p, b, a] = l, g = new Uint8Array(b * a);
    for (let _ = 0; _ < a; _++) g.set(f.subarray((p + _) * h.width + d, (p + _) * h.width + d + b), _ * b);
    const M = s(l, i, g, b), x = [];
    for (let _ = 0; _ < M.rest.length; _ += 2) {
      const H = o(M.rest[_], M.rest[_ + 1], 0);
      x.push({ ...H, brow: 0, jaw: 0 });
    }
    const A = t.addLayer(`overlay_${c.name}`, y(h, l), M);
    A.visible = !1, m.set(c.name, { mesh: M, weights: x, layer: A });
  }
  return {
    /** Shows the named overlays and hides the rest. Unknown names are ignored. */
    set(c) {
      const h = new Set(c);
      for (const [f, l] of m) l.layer.visible = h.has(f);
    },
    update(c, h, f, l) {
      for (const { mesh: d, weights: p, layer: b } of m.values())
        if (b.visible)
          for (let a = 0; a < p.length; a++)
            f(d.rest[a * 2], d.rest[a * 2 + 1], p[a], c, h, l), d.pos[a * 2] = l[0], d.pos[a * 2 + 1] = l[1];
    }
  };
}
function Zt(t) {
  if (!t || typeof t != "object" || Array.isArray(t)) throw new TypeError("lipSync: expected an object");
  const e = t, n = {};
  for (const s of ["granularity", "openness", "closeSpeed"]) {
    const r = e[s];
    if (r !== void 0) {
      if (typeof r != "number" || !Number.isFinite(r) || r < 0 || r > 1)
        throw new RangeError(`lipSync.${s}: expected 0–1`);
      n[s] = r;
    }
  }
  if (e.preset !== void 0) {
    if (!["calm", "default", "lively", "subtle", "big", "custom"].includes(e.preset))
      throw new RangeError("lipSync.preset: expected calm, default, lively, subtle, big or custom");
    n.preset = e.preset;
  }
  return n;
}
function un(t = {}, e = {
  granularity: 0.5,
  openness: 0.5,
  closeSpeed: 0.5
}) {
  const n = Zt(t);
  return {
    granularity: n.granularity ?? e.granularity,
    openness: n.openness ?? e.openness,
    closeSpeed: n.closeSpeed ?? e.closeSpeed
  };
}
const De = (t, e, n, s) => t === 0.5 ? n : t < 0.5 ? e + (n - e) * t * 2 : n + (s - n) * (t - 0.5) * 2;
function fn(t) {
  return {
    arm: De(t.granularity, 0.2, 0.6, 0.9),
    trigger: De(t.granularity, 0.65, 0.8, 0.95),
    relax: De(t.granularity, 1.5, 5, 12),
    range: De(t.granularity, 0.7, 0.3, 0.05),
    risePower: De(t.granularity, 0.05, 0.3, 0.8),
    openness: De(t.openness, 0.55, 1, 1.25),
    audioRelease: De(t.closeSpeed, 6, 32, 45),
    kanaRelease: De(t.closeSpeed, 6, 22, 45)
  };
}
const js = /* @__PURE__ */ new Set([
  "angleX",
  "angleY",
  "angleZ",
  "bodyAngleX",
  "bodyAngleZ",
  "armAngle",
  "handAngle",
  "gazeX",
  "gazeY"
]), Ht = {
  nod: {
    label: "Nod",
    dur: 1.7,
    tracks: {
      angleY: [[0, 0], [0.32, -13], [0.62, 2], [0.95, -9], [1.3, 1], [1.7, 0]],
      angleZ: [[0, 0], [0.4, -2], [1, -1], [1.7, 0]],
      bodyAngleX: [[0, 0], [0.5, -1.5], [1.7, 0]],
      eyeSmile: [[0, 0], [0.3, 0.45], [1.3, 0.45], [1.7, 0]],
      eyeOpen: [[0, 1], [0.3, 0.72], [1.3, 0.72], [1.7, 1]],
      mouthOpen: [[0, 0], [0.3, 0.12], [1.3, 0.12], [1.7, 0]],
      mouthForm: [[0, 0], [0.3, -0.6], [1.7, -0.3]]
    }
  },
  tilt: {
    label: "Head tilt",
    dur: 2.6,
    tracks: {
      angleZ: [[0, 0], [0.55, 17], [2, 15], [2.6, 0]],
      angleX: [[0, 0], [0.6, 8], [2, 7], [2.6, 0]],
      angleY: [[0, 0], [0.6, 4], [2.6, 0]],
      bodyAngleZ: [[0, 0], [0.8, 3], [2, 3], [2.6, 0]],
      gazeX: [[0, 0], [0.4, 0.5], [2.1, 0.4], [2.6, 0]],
      gazeY: [[0, 0], [0.4, 0.35], [2.1, 0.3], [2.6, 0]],
      browAngle: [[0, 0], [0.5, -0.7], [2.1, -0.6], [2.6, 0]],
      browY: [[0, 0], [0.5, 0.35], [2.1, 0.3], [2.6, 0]]
      // closed mouth: a barely open round mouth read as a squashed blob
    }
  },
  think: {
    label: "Thinking",
    dur: 3.6,
    tracks: {
      angleX: [[0, 0], [0.7, -11], [3, -9], [3.6, 0]],
      angleY: [[0, 0], [0.7, 9], [3, 8], [3.6, 0]],
      angleZ: [[0, 0], [0.8, 6], [3, 5], [3.6, 0]],
      gazeX: [[0, 0], [0.35, -0.8], [3.1, -0.7], [3.6, 0]],
      gazeY: [[0, 0], [0.35, 0.7], [3.1, 0.6], [3.6, 0]],
      handAngle: [[0, 0], [0.6, 3], [3, 3], [3.6, 0]],
      fingerTap: [
        [0, 0],
        [0.9, 0],
        [1.05, 1],
        [1.2, 0],
        [1.4, 1],
        [1.55, 0],
        [1.75, 1],
        [1.9, 0],
        [2.3, 0],
        [2.45, 1],
        [2.6, 0],
        [3.6, 0]
      ],
      browY: [[0, 0], [0.6, 0.25], [3, 0.2], [3.6, 0]],
      browAngle: [[0, 0], [0.6, -0.3], [3, -0.3], [3.6, 0]],
      mouthForm: [[0, 0], [0.6, 0.4], [3.6, 0]]
    }
  },
  giggle: {
    label: "Chuckle",
    dur: 2.2,
    tracks: {
      eyeOpen: [[0, 1], [0.2, 0], [1.8, 0], [2.2, 1]],
      eyeSmile: [[0, 0], [0.2, 1], [1.8, 1], [2.2, 0]],
      mouthOpen: [[0, 0], [0.2, 0.5], [0.45, 0.32], [0.7, 0.55], [0.95, 0.34], [1.2, 0.5], [1.8, 0.3], [2.1, 0]],
      mouthForm: [[0, 0], [0.2, -0.8], [2.2, -0.2]],
      blush: [[0, 0], [0.3, 0.7], [1.8, 0.7], [2.2, 0.1]],
      angleY: [[0, 0], [0.2, -5], [0.45, -1], [0.7, -6], [0.95, -2], [1.2, -5], [1.6, -2], [2.2, 0]],
      angleZ: [[0, 0], [0.3, -6], [1.8, -5], [2.2, 0]],
      bodyAngleZ: [[0, 0], [0.25, 2], [0.5, -1], [0.75, 2], [1, -1], [1.3, 1.5], [2.2, 0]],
      browY: [[0, 0], [0.3, 0.3], [1.8, 0.3], [2.2, 0]]
    }
  },
  surprise: {
    label: "Surprise",
    dur: 2,
    tracks: {
      angleY: [[0, 0], [0.12, 10], [0.5, 6], [1.5, 5], [2, 0]],
      angleX: [[0, 0], [0.12, -4], [2, 0]],
      bodyAngleX: [[0, 0], [0.15, -4], [1.5, -3], [2, 0]],
      eyeOpen: [[0, 1], [0.1, 1.25], [1.5, 1.2], [2, 1]],
      browY: [[0, 0], [0.1, 1], [1.5, 0.9], [2, 0]],
      mouthOpen: [[0, 0], [0.12, 0.6], [1.4, 0.45], [2, 0]],
      mouthForm: [[0, 0], [0.12, 0.6], [1.5, 0.55], [2, 0]],
      // o
      armAngle: [[0, 0], [0.15, -4], [1.5, -3], [2, 0]]
    }
  },
  shy: {
    label: "Shy",
    dur: 3.2,
    tracks: {
      angleX: [[0, 0], [0.6, 14], [2.6, 12], [3.2, 0]],
      angleY: [[0, 0], [0.6, -9], [2.6, -8], [3.2, 0]],
      angleZ: [[0, 0], [0.7, -8], [2.6, -7], [3.2, 0]],
      gazeX: [[0, 0], [0.3, 0.8], [1.6, 0.8], [1.9, -0.3], [2.2, 0.8], [2.8, 0.6], [3.2, 0]],
      gazeY: [[0, 0], [0.3, -0.5], [2.8, -0.4], [3.2, 0]],
      eyeOpen: [[0, 1], [0.5, 0.75], [2.7, 0.75], [3.2, 1]],
      eyeSmile: [[0, 0], [0.5, 0.5], [2.7, 0.5], [3.2, 0]],
      blush: [[0, 0], [0.8, 1], [2.7, 1], [3.2, 0]],
      browAngle: [[0, 0], [0.5, -0.6], [2.7, -0.5], [3.2, 0]],
      mouthForm: [[0, 0], [0.5, -0.4], [3.2, 0]],
      handAngle: [[0, 0], [0.8, 4], [2.6, 4], [3.2, 0]]
    }
  },
  no: {
    label: "Shake head",
    dur: 1.9,
    tracks: {
      angleX: [[0, 0], [0.2, 13], [0.45, -13], [0.7, 12], [0.95, -10], [1.2, 5], [1.5, 0]],
      angleY: [[0, 0], [0.2, -3], [1.3, -3], [1.9, 0]],
      bodyAngleX: [[0, 0], [0.3, 1.5], [0.6, -1.5], [0.9, 1], [1.3, 0]],
      eyeOpen: [[0, 1], [0.15, 0], [1.4, 0], [1.9, 1]],
      eyeSmile: [[0, 0], [0.15, 1], [1.4, 1], [1.9, 0]],
      // closed mouth while shaking the head
      browAngle: [[0, 0], [0.2, -0.5], [1.4, -0.5], [1.9, 0]]
    }
  },
  wink: {
    label: "Wink",
    dur: 2,
    tracks: {
      angleZ: [[0, 0], [0.35, -13], [1.5, -12], [2, 0]],
      angleX: [[0, 0], [0.35, 9], [1.5, 8], [2, 0]],
      bodyAngleZ: [[0, 0], [0.5, -2], [1.5, -2], [2, 0]],
      eyeOpenL: [[0, 1], [0.25, 1], [0.4, 0], [1.4, 0], [1.6, 1]],
      eyeSmileL: [[0, 0], [0.3, 1], [1.5, 1], [1.7, 0]],
      mouthOpen: [[0, 0], [2, 0]],
      // wink with a closed smile
      mouthForm: [[0, 0], [0.35, -0.8], [2, 0]],
      blush: [[0, 0], [0.4, 0.5], [1.6, 0.5], [2, 0]]
    }
  },
  greet: {
    label: "Greeting",
    dur: 2.6,
    tracks: {
      angleY: [[0, 0], [0.7, -18], [1.2, -17], [1.9, 2], [2.6, 0]],
      bodyAngleX: [[0, 0], [0.8, 2], [1.8, 0]],
      bodyAngleZ: [[0, 0], [0.8, 1.5], [2, 0]],
      armAngle: [[0, 0], [0.8, 3], [2, 0]],
      eyeOpen: [[0, 1], [0.5, 0], [1.4, 0], [1.8, 1]],
      eyeSmile: [[0, 0], [0.5, 1], [1.6, 1], [2.3, 0.4], [2.6, 0]],
      mouthOpen: [[0, 0], [1.6, 0], [1.8, 0.3], [2.3, 0.2], [2.6, 0]],
      mouthForm: [[0, 0], [1.6, -0.8], [2.6, -0.3]],
      blush: [[0, 0], [1.6, 0.3], [2.6, 0]]
    }
  }
}, Wt = {
  lookAround: {
    label: "Look around",
    dur: 5.2,
    idle: !0,
    tracks: {
      gazeX: [[0, 0], [0.25, -0.85], [1.5, -0.8], [1.8, 0.1], [2.1, 0.85], [3.4, 0.8], [3.7, 0], [5.2, 0]],
      gazeY: [[0, 0], [0.25, 0.15], [1.8, 0.25], [2.1, 0.1], [3.7, 0], [5.2, 0]],
      angleX: [[0, 0], [0.7, -20], [1.6, -18], [2.5, 19], [3.5, 17], [4.4, 0], [5.2, 0]],
      angleY: [[0, 0], [0.7, 3], [1.8, 5], [2.5, 3], [4.4, 0]],
      angleZ: [[0, 0], [0.8, 4], [1.8, 0], [2.6, -4], [4.4, 0]],
      bodyAngleX: [[0, 0], [1, -4], [2.8, 4], [4.6, 0]],
      bodyAngleZ: [[0, 0], [1, 1.5], [2.8, -1.5], [4.6, 0]],
      handAngle: [[0, 0], [1, -2], [2.8, 2], [4.6, 0]],
      browY: [[0, 0], [0.5, 0.35], [3.6, 0.3], [4.4, 0]],
      // curious: a quick inhale, held while looking, let out at the end
      breath: [[0, 0.2], [0.6, 0.85], [3.6, 0.7], [4.6, 0], [5.2, 0.1]]
    }
  },
  glance: {
    label: "Side glance",
    dur: 4.6,
    idle: !0,
    tracks: {
      gazeX: [[0, 0], [0.18, 0.9], [2.6, 0.85], [2.9, 0.15], [3.2, 0], [4.6, 0]],
      gazeY: [[0, 0], [0.18, 0.4], [2.6, 0.35], [3.2, 0]],
      angleX: [[0, 0], [0.6, 13], [2.6, 11], [3.6, 0]],
      angleY: [[0, 0], [0.6, 6], [2.6, 5], [3.6, 0]],
      angleZ: [[0, 0], [0.7, -5], [2.6, -4], [3.6, 0]],
      bodyAngleX: [[0, 0], [1, 2.5], [2.8, 2], [4, 0]],
      eyeOpen: [[0, 1], [0.3, 1.06], [2.5, 1.05], [2.8, 0.85], [3.4, 1]],
      browY: [[0, 0], [0.4, 0.4], [2.5, 0.35], [3.4, 0]],
      browAngle: [[0, 0], [0.4, -0.2], [2.5, -0.2], [3.4, 0]],
      breath: [[0, 0], [0.5, 0.6], [2.6, 0.55], [3.8, 0], [4.6, 0.3]]
    }
  },
  sway: {
    label: "Sway",
    dur: 7,
    idle: !0,
    tracks: {
      bodyAngleZ: [[0, 0], [1.6, 6], [3.4, -6], [5.2, 5], [7, 0]],
      bodyAngleX: [[0, 0], [1.6, 3], [3.4, -3], [5.2, 2.5], [7, 0]],
      angleZ: [[0, 0], [1.8, -10], [3.6, 10], [5.4, -8], [7, 0]],
      angleX: [[0, 0], [1.8, 6], [3.6, -6], [5.4, 5], [7, 0]],
      angleY: [[0, 0], [0.9, 3], [1.8, 0], [2.7, 3], [3.6, 0], [4.5, 3], [5.4, 0], [7, 0]],
      armAngle: [[0, 0], [1.6, 3], [3.4, -3], [5.2, 2], [7, 0]],
      handAngle: [[0, 0], [1.8, -4], [3.6, 4], [5.4, -3], [7, 0]],
      gazeX: [[0, 0], [1.8, -0.3], [3.6, 0.3], [5.4, -0.2], [7, 0]],
      eyeOpen: [[0, 1], [0.8, 0.82], [6.2, 0.82], [7, 1]],
      eyeSmile: [[0, 0], [0.8, 0.35], [6.2, 0.35], [7, 0]],
      // slow, even breaths in time with the sway
      breath: [[0, 0], [0.9, 1], [1.8, 0], [2.7, 1], [3.6, 0], [4.5, 1], [5.4, 0], [6.3, 0.8], [7, 0]]
    }
  },
  sigh: {
    label: "Sigh",
    dur: 5.6,
    idle: !0,
    tracks: {
      breath: [[0, 0], [1.3, 1.25], [1.9, 1.25], [3.6, 0], [5.6, 0]],
      angleY: [[0, 0], [1.3, 9], [1.9, 9], [3.3, -9], [4.6, -6], [5.6, 0]],
      angleZ: [[0, 0], [1.3, -3], [3.3, 5], [5.6, 0]],
      bodyAngleX: [[0, 0], [1.3, -2.5], [3.3, 2.5], [5.6, 0]],
      bodyAngleZ: [[0, 0], [1.9, 1], [3.3, -1.5], [5.6, 0]],
      armAngle: [[0, 0], [1.3, -2.5], [3.3, 2], [5.6, 0]],
      gazeY: [[0, 0], [1.2, 0.4], [2, 0.3], [3.2, -0.4], [4.8, -0.2], [5.6, 0]],
      eyeOpen: [[0, 1], [1, 0.95], [1.9, 0.6], [3.4, 0.6], [4.6, 0.78], [5.6, 1]],
      browY: [[0, 0], [1.3, 0.35], [3.2, -0.2], [5.6, 0]],
      browAngle: [[0, 0], [1.9, -0.4], [4.6, -0.35], [5.6, 0]]
    }
  },
  doze: {
    label: "Drowsy",
    dur: 7.2,
    idle: !0,
    tracks: {
      eyeOpen: [[0, 1], [1.8, 0.78], [3.2, 0.62], [4.5, 0.55], [4.75, 1.1], [5.6, 1.05], [7.2, 1]],
      angleY: [[0, 0], [1.8, -6], [3.2, -9], [4.5, -17], [4.75, 5], [5.6, 2], [7.2, 0]],
      angleZ: [[0, 0], [2, 4], [4.5, 10], [4.75, -2], [7.2, 0]],
      angleX: [[0, 0], [4.5, -4], [4.75, 3], [5.4, -6], [6.2, 5], [7.2, 0]],
      bodyAngleZ: [[0, 0], [4.5, 3], [4.8, -2], [7.2, 0]],
      bodyAngleX: [[0, 0], [4.5, 2], [4.8, -1.5], [7.2, 0]],
      armAngle: [[0, 0], [4.5, 3], [4.8, -2], [7.2, 0]],
      handAngle: [[0, 0], [4.5, 5], [4.8, -1], [7.2, 0]],
      gazeY: [[0, 0], [4.5, -0.4], [4.75, 0.2], [7.2, 0]],
      gazeX: [[0, 0], [4.8, 0], [5.3, -0.6], [6.1, 0.6], [6.8, 0]],
      browY: [[0, 0], [4.5, -0.35], [4.75, 0.8], [5.8, 0.3], [7.2, 0]],
      // long, slow, deepening breaths; a sharp inhale on waking
      breath: [[0, 0], [1.1, 0.7], [2.6, 0], [3.8, 0.6], [4.5, 0.2], [4.8, 1.1], [6, 0.2], [7.2, 0]]
    }
  },
  stretch: {
    label: "Stretch",
    dur: 6.2,
    idle: !0,
    tracks: {
      angleZ: [[0, 0], [1.3, -22], [2.3, -21], [3.8, 20], [4.8, 19], [6.2, 0]],
      angleY: [[0, 0], [1.3, 5], [2.3, 7], [3.1, -3], [3.8, 5], [4.8, 6], [6.2, 0]],
      angleX: [[0, 0], [1.3, -5], [3.8, 5], [6.2, 0]],
      bodyAngleZ: [[0, 0], [1.3, 4], [3.8, -4], [6.2, 0]],
      bodyAngleX: [[0, 0], [1.3, -2], [3.8, 2], [6.2, 0]],
      armAngle: [[0, 0], [1.3, 2], [3.8, -2], [6.2, 0]],
      eyeOpen: [[0, 1], [0.8, 0.62], [4.9, 0.62], [5.6, 1]],
      browAngle: [[0, 0], [1, -0.3], [4.9, -0.3], [5.8, 0]],
      breath: [[0, 0], [1.3, 1.1], [2.3, 0.9], [3.1, 0.2], [3.8, 1.1], [4.8, 0.9], [6.2, 0]]
    }
  },
  lean: {
    label: "Peek",
    dur: 4.8,
    idle: !0,
    tracks: {
      bodyAngleX: [[0, 0], [0.9, 6], [3.4, 6], [4.4, 0]],
      bodyAngleZ: [[0, 0], [0.9, -3], [3.4, -3], [4.4, 0]],
      angleX: [[0, 0], [0.9, 9], [2, 7], [2.6, 10], [3.4, 8], [4.4, 0]],
      angleY: [[0, 0], [0.9, -6], [3.4, -5], [4.4, 0]],
      angleZ: [[0, 0], [0.9, 10], [2.2, 12], [3.4, 9], [4.4, 0]],
      armAngle: [[0, 0], [0.9, -3], [3.4, -3], [4.4, 0]],
      handAngle: [[0, 0], [0.9, 3], [3.4, 3], [4.4, 0]],
      gazeY: [[0, 0], [0.6, 0.45], [3.4, 0.4], [4.2, 0]],
      gazeX: [[0, 0], [1.5, 0], [1.8, -0.3], [2.3, 0.2], [2.8, 0], [4.2, 0]],
      eyeOpen: [[0, 1], [0.6, 1.1], [3.4, 1.08], [4.2, 1]],
      browY: [[0, 0], [0.6, 0.45], [3.4, 0.4], [4.2, 0]],
      browAngle: [[0, 0], [0.6, -0.3], [3.4, -0.3], [4.2, 0]],
      blush: [[0, 0], [1.2, 0.25], [3.4, 0.25], [4.4, 0]],
      breath: [[0, 0], [0.8, 0.8], [3.4, 0.6], [4.4, 0], [4.8, 0.2]]
    }
  },
  hum: {
    label: "Listen",
    dur: 5.6,
    idle: !0,
    tracks: {
      angleY: [[0, 0], [0.45, -5], [0.9, 2], [1.35, -5], [1.8, 2], [2.25, -5], [2.7, 2], [3.15, -5], [3.6, 2], [4.05, -4], [4.8, 0]],
      angleZ: [[0, 0], [0.9, 8], [1.8, -8], [2.7, 8], [3.6, -8], [4.6, 0]],
      angleX: [[0, 0], [0.9, 4], [1.8, -4], [2.7, 4], [3.6, -4], [4.6, 0]],
      bodyAngleZ: [[0, 0], [0.9, -3], [1.8, 3], [2.7, -3], [3.6, 3], [4.6, 0]],
      bodyAngleX: [[0, 0], [1.8, 2], [3.6, -2], [4.8, 0]],
      handAngle: [[0, 0], [0.9, 3], [1.8, -3], [2.7, 3], [3.6, -3], [4.6, 0]],
      fingerTap: [[0, 0], [0.45, 1], [0.9, 0], [1.35, 1], [1.8, 0], [2.25, 1], [2.7, 0], [3.15, 1], [3.6, 0], [5.6, 0]],
      gazeX: [[0, 0], [0.9, 0.3], [1.8, -0.3], [2.7, 0.3], [3.6, -0.3], [4.6, 0]],
      eyeOpen: [[0, 1], [0.4, 0.72], [4.6, 0.72], [5.3, 1]],
      eyeSmile: [[0, 0], [0.4, 0.55], [4.6, 0.55], [5.3, 0]],
      blush: [[0, 0], [0.8, 0.3], [4.6, 0.3], [5.6, 0]],
      browY: [[0, 0], [0.5, 0.25], [4.6, 0.25], [5.4, 0]],
      breath: [[0, 0], [0.9, 0.9], [1.8, 0.2], [2.7, 0.9], [3.6, 0.2], [4.6, 0.8], [5.6, 0]]
    }
  },
  tap: {
    label: "Tap",
    dur: 5,
    idle: !0,
    tracks: {
      gazeX: [[0, 0], [0.3, -0.6], [2.2, -0.5], [2.5, -0.1], [2.8, -0.6], [4.2, -0.5], [4.7, 0]],
      gazeY: [[0, 0], [0.3, 0.55], [4.2, 0.5], [4.7, 0]],
      angleX: [[0, 0], [0.8, -11], [2.4, -9], [3, -12], [4.2, -10], [5, 0]],
      angleY: [[0, 0], [0.8, 8], [4.2, 7], [5, 0]],
      angleZ: [[0, 0], [0.8, 6], [2.4, 4], [3, 7], [4.2, 5], [5, 0]],
      bodyAngleX: [[0, 0], [1, -2], [4.2, -2], [5, 0]],
      handAngle: [[0, 0], [0.8, 3], [4.2, 3], [5, 0]],
      fingerTap: [
        [0, 0],
        [0.9, 0],
        [1.05, 1],
        [1.2, 0],
        [1.4, 1],
        [1.55, 0],
        [1.75, 1],
        [1.9, 0],
        [2.6, 0],
        [2.75, 1],
        [2.9, 0],
        [3.1, 1],
        [3.25, 0],
        [5, 0]
      ],
      browY: [[0, 0], [0.6, 0.3], [4.2, 0.25], [5, 0]],
      browAngle: [[0, 0], [0.6, -0.35], [4.2, -0.3], [5, 0]],
      eyeOpen: [[0, 1], [0.6, 0.9], [4.2, 0.9], [5, 1]],
      breath: [[0, 0], [0.8, 0.7], [2.2, 0.4], [3.2, 0.8], [4.4, 0], [5, 0.2]]
    }
  },
  readNote: {
    label: "Read script",
    dur: 2.6,
    idle: !0,
    tracks: {
      // a quick look down at the notes on the desk and back to the camera
      gazeY: [[0, 0], [0.2, -0.85], [1.5, -0.8], [1.75, 0], [2.6, 0]],
      gazeX: [[0, 0], [0.2, -0.15], [1.5, -0.1], [1.75, 0]],
      angleY: [[0, 0], [0.45, -9], [1.5, -8], [2, 1], [2.6, 0]],
      angleZ: [[0, 0], [0.5, 2], [1.6, 2], [2.6, 0]],
      eyeOpen: [[0, 1], [0.3, 0.78], [1.5, 0.78], [1.75, 1]],
      breath: [[0, 0.3], [0.8, 0.5], [1.8, 0.2], [2.6, 0.4]]
    }
  },
  waiting: {
    label: "Fidget",
    dur: 6.4,
    idle: !0,
    tracks: {
      // shifts her weight, checks the viewer, looks away, shifts back
      bodyAngleZ: [[0, 0], [0.9, 5], [2.4, 4], [3.3, -5], [5.2, -4], [6.4, 0]],
      bodyAngleX: [[0, 0], [0.9, 3], [3.3, -3], [5.2, -2], [6.4, 0]],
      angleZ: [[0, 0], [1, -6], [2.4, -4], [3.4, 6], [5.2, 5], [6.4, 0]],
      angleX: [[0, 0], [1.2, -8], [2.2, 2], [3.6, 12], [5, 10], [6.2, 0]],
      angleY: [[0, 0], [1.2, -3], [2.2, 2], [3.6, -2], [6.2, 0]],
      armAngle: [[0, 0], [0.9, 3], [3.3, -3], [5.2, -2], [6.4, 0]],
      handAngle: [[0, 0], [1.2, 3], [3.4, -3], [6.4, 0]],
      fingerTap: [[0, 0], [4.2, 0], [4.35, 1], [4.5, 0], [4.7, 1], [4.85, 0], [6.4, 0]],
      gazeX: [[0, 0], [0.9, -0.7], [1.9, -0.6], [2.1, 0], [2.7, 0], [2.9, 0.8], [5, 0.7], [5.4, 0], [6.4, 0]],
      gazeY: [[0, 0], [0.9, -0.2], [2.1, 0], [2.9, 0.3], [5.4, 0]],
      eyeOpen: [[0, 1], [2, 1], [2.2, 1.06], [2.8, 1.05], [3.1, 0.85], [5.4, 0.85], [6.2, 1]],
      browAngle: [[0, 0], [0.9, -0.35], [2, -0.35], [2.3, 0], [3.1, -0.4], [5.4, -0.35], [6.4, 0]],
      browY: [[0, 0], [2.2, 0.4], [2.8, 0.35], [3.2, 0], [6.4, 0]],
      breath: [[0, 0.3], [0.9, 0.8], [2, 0.3], [2.6, 0.9], [3.4, 0.2], [4.4, 0.8], [5.6, 0], [6.4, 0.2]]
    }
  },
  spaceOut: {
    label: "Daydream",
    dur: 7.4,
    idle: !0,
    tracks: {
      // gaze drifts up and away, breaths get slow and long, one slow blink
      gazeX: [[0, 0], [1.4, -0.55], [4.8, -0.6], [5.6, 0.1], [7, 0]],
      gazeY: [[0, 0], [1.4, 0.6], [4.8, 0.55], [5.6, 0], [7, 0]],
      angleX: [[0, 0], [2, -9], [4.8, -10], [6, 2], [7.4, 0]],
      angleY: [[0, 0], [2, 7], [4.8, 8], [6, -2], [7.4, 0]],
      angleZ: [[0, 0], [2, 9], [4.8, 11], [6, 2], [7.4, 0]],
      bodyAngleZ: [[0, 0], [2.2, 3], [4.8, 3.5], [6.4, 0]],
      bodyAngleX: [[0, 0], [2.2, -2], [4.8, -2], [6.4, 0]],
      handAngle: [[0, 0], [2.2, 4], [4.8, 5], [6.4, 0]],
      armAngle: [[0, 0], [2.2, 2], [4.8, 2], [6.4, 0]],
      eyeOpen: [[0, 1], [1.4, 0.8], [3, 0.8], [3.35, 0.56], [3.8, 0.8], [4.8, 0.8], [5.6, 1.04], [6.4, 1]],
      browY: [[0, 0], [1.6, 0.15], [4.8, 0.15], [5.6, 0.35], [6.6, 0]],
      breath: [[0, 0], [1.6, 0.9], [3.4, 0], [5, 0.9], [6.2, 0.1], [7.4, 0]]
    }
  }
};
function Ps(t, e) {
  if (e <= t[0][0]) return t[0][1];
  const n = t.length - 1;
  if (e >= t[n][0]) return t[n][1];
  let s = 0;
  for (; e > t[s + 1][0]; ) s++;
  const [r, o] = t[s], [i, u] = t[s + 1], v = (d) => d <= 0 || d >= n ? 0 : (t[d + 1][1] - t[d - 1][1]) / (t[d + 1][0] - t[d - 1][0]), y = i - r, m = (e - r) / y, c = v(s) * y, h = v(s + 1) * y, f = m * m, l = f * m;
  return (2 * l - 3 * f + 1) * o + (l - 2 * f + m) * c + (-2 * l + 3 * f) * u + (l - f) * h;
}
const nt = {
  a: { open: 0.9, form: 0, label: "あ" },
  i: { open: 0.5, form: -0.85, label: "い" },
  u: { open: 0.4, form: 0.9, label: "う" },
  e: { open: 0.62, form: -0.4, label: "え" },
  o: { open: 0.75, form: 0.6, label: "お" },
  n: { open: 0, form: null, label: "ん" }
  // closes with the previous shape
}, Xs = {
  a: "あかさたなはまやらわがざだばぱぁ",
  i: "いきしちにひみりぎじぢびぴぃ",
  u: "うくすつぬふむゆるぐずづぶぷぅゔ",
  e: "えけせてねへめれげぜでべぺぇ",
  o: "おこそとのほもよろをごぞどぼぽぉ"
}, Un = {};
for (const [t, e] of Object.entries(Xs)) for (const n of e) Un[n] = t;
const Ys = /* @__PURE__ */ new Set([..."まみむめもばびぶべぼぱぴぷぺぽ"]), Cs = /* @__PURE__ */ new Set([..."あいうえおぁぃぅぇぉ"]), mn = { ゃ: "a", ゅ: "u", ょ: "o" }, zs = /* @__PURE__ */ new Set([..."、。，．,.！？!? 　…"]), Is = (t) => t.replace(/[ァ-ヶ]/g, (e) => String.fromCharCode(e.charCodeAt(0) - 96));
function Ns(t, e = 0.14) {
  const n = [];
  for (const s of Is(t)) {
    const r = n[n.length - 1];
    if (mn[s] && r) {
      r.vowel = mn[s];
      continue;
    }
    if (s === "ー" && r) {
      r.dur += e;
      continue;
    }
    if (s === "っ") {
      n.push({ vowel: "n", dur: e * 0.8, onset: null });
      continue;
    }
    if (s === "ん") {
      n.push({ vowel: "n", dur: e, onset: null });
      continue;
    }
    if (zs.has(s)) {
      n.push({ vowel: "n", dur: e * 2.2, onset: null });
      continue;
    }
    const o = Un[s];
    o && n.push({ vowel: o, dur: e, onset: Ys.has(s) ? "lips" : Cs.has(s) ? null : "consonant" });
  }
  return n;
}
function Ds(t, e, n = 0.5) {
  if (n !== 0.5) return Vs(t, e, n);
  let s = 0;
  for (const r of t) {
    if (e < s + r.dur) {
      const o = (e - s) / r.dur, i = nt[r.vowel], u = r.onset === "lips" ? 0.05 : r.onset === "consonant" ? 0.45 : 1, v = o < 0.35 ? u + (1 - u) * (o / 0.35) : 1;
      return { open: i.open * v, form: i.form, vowel: r.vowel };
    }
    s += r.dur;
  }
  return null;
}
function Vs(t, e, n) {
  const s = n < 0.5 ? (0.5 - n) * 0.72 : 0;
  let r = 0, o = 0, i = null;
  for (const u of t) {
    let v = u.vowel;
    if (u.vowel === "n" ? s && u.dur <= 0.2 && i ? v = i : (o = 0, i = null) : ((!i || o >= s) && (i = u.vowel, o = 0), o += u.dur, s && (v = i)), e < r + u.dur) {
      const y = nt[v], m = u.onset === "lips" ? 0.05 : u.onset === "consonant" ? 0.45 : 1, c = n < 0.5 ? 1 - (1 - m) * n * 2 : m * (2 - n * 2), h = Math.min(u.dur * 0.35, 0.05), f = (e - r) / h;
      return { open: y.open * (f < 1 ? c + (1 - c) * f : 1), form: y.form, vowel: v };
    }
    r += u.dur;
  }
  return null;
}
const Bt = { ...Ht, ...Wt }, pn = { amp: 1, stiff: 1.8 }, Zs = /^(angle|bodyAngle|armAngle|handAngle)/, Hs = /* @__PURE__ */ new Set([
  "eyeOpen",
  "eyeOpenL",
  "eyeSmileL",
  "eyeSmile",
  "mouthOpen",
  "mouthForm",
  "blush",
  "browY",
  "browAngle"
]), Mt = (t, e, n) => {
  const s = Math.min(1, Math.max(0, (n - t) / (e - t)));
  return s * s * (3 - 2 * s);
};
function dn(t, e) {
  const n = Math.floor(t), s = t - n, r = (i) => {
    const u = Math.sin((i + e * 57.3) * 127.1) * 43758.5453;
    return u - Math.floor(u);
  }, o = s * s * (3 - 2 * s);
  return (r(n) * (1 - o) + r(n + 1) * o) * 2 - 1;
}
const Ie = (t, e) => dn(t, e) * 0.7 + dn(t * 2.3, e + 9) * 0.3, Se = (t, e, n) => Math.max(e, Math.min(n, t));
function st(t) {
  t.switchVowel = null, t.switchTime = t.switchWeight = t.switchGap = 0;
}
function Ws(t, e) {
  const { sample: n, confidence: s } = t;
  if (n && n === t.locked && s >= 0.55) {
    st(t);
    return;
  }
  if (!n || n === t.locked) {
    t.switchVowel && (t.switchGap += e) > 0.05 && st(t);
    return;
  }
  n !== t.switchVowel && (st(t), t.switchVowel = n), t.switchGap = 0, t.switchTime += e, t.switchWeight += e * s, t.switchTime >= 0.15 && t.switchWeight >= 0.45 * t.switchTime && (t.locked = n, st(t));
}
const Gt = {
  normal: { label: "Neutral", p: {} },
  smile: { label: "Smile", p: { eyeOpen: 0, eyeSmile: 1, blush: 0.35, browY: 0.2 } },
  shy: { label: "Blush", p: { eyeOpen: 0.78, eyeSmile: 0.5, blush: 1, browAngle: -0.5, browY: -0.1, glance: [0.7, 0.35] } },
  jito: { label: "Half-lidded", p: { eyeOpen: 0.5, browY: -0.5, browAngle: 0.6 } },
  surprise: { label: "Surprise", p: { eyeOpen: 1.22, browY: 1, mouthOpen: 0.6, mouthForm: 0.6 } },
  wink: { label: "Wink", p: { eyeOpenL: 0, eyeSmileL: 1, blush: 0.3 } },
  // talking faces for AITuber OnAir emotion tags: eyes stay mostly open (closed / ^^ eyes are
  // what a single image fakes worst, and they would stay shut for a whole sentence)
  happyTalk: { label: "happy", p: { eyeOpen: 0.8, eyeSmile: 0.45, blush: 0.35, browY: 0.25, mouthForm: -0.5 } },
  sadTalk: { label: "sad", p: { eyeOpen: 0.78, browAngle: -0.8, browY: -0.2, mouthForm: 0.3, glance: [0, -0.35] } },
  angryTalk: { label: "angry", p: { eyeOpen: 0.72, browAngle: 0.85, browY: -0.55, mouthForm: 0.2 } },
  surprisedTalk: { label: "surprised", p: { eyeOpen: 1.18, browY: 0.9, mouthForm: 0.9 } },
  relaxedTalk: { label: "relaxed", p: { eyeOpen: 0.82, eyeSmile: 0.35, blush: 0.15, browY: 0.1 } }
}, gn = {
  happy: ["happyTalk", "nod"],
  sad: ["sadTalk", "sigh"],
  angry: ["angryTalk", "no"],
  surprised: ["surprisedTalk", "surprise"],
  relaxed: ["relaxedTalk", "sway"],
  neutral: ["normal", null]
}, Gs = {
  gazeX: [260, 0.9],
  gazeY: [260, 0.9],
  angleX: [55, 0.72],
  angleY: [55, 0.72],
  angleZ: [45, 0.75],
  bodyAngleX: [14, 0.9],
  bodyAngleZ: [12, 0.9],
  weightShift: [14, 0.9],
  armAngle: [20, 0.85],
  handAngle: [30, 0.8]
};
function qs(t) {
  const e = (t + 0.45) % 5, n = e < 2.5 ? -0.7 : 0.7, s = -n, r = e % 2.5;
  if (r >= 0.9) return s;
  const o = r / 0.9, i = o * o * o * (10 + o * (-15 + 6 * o));
  return n + (s - n) * i;
}
class Js {
  /** @param {number[]} gazeCenter @param {boolean} [planted] @param {import('../rig/types').Rig|null} [armRig] */
  constructor(e, n = !1, s = null) {
    this.armRig = s, this.armFollow = 0, this.armVelocity = 0, this.planted = n, this.mode = "auto", this.P = Object.fromEntries(wt.map((r) => [r.id, r.def])), this.manual = { ...this.P }, this.cur = { ...this.P }, this.vel = Object.fromEntries(wt.map((r) => [r.id, 0])), this.expr = "normal", this.exprMix = {}, this.t = 0, this.blink = { t: 0, start: 1.5, double: !1 }, this.gaze = { x: 0, y: 0, next: 0 }, this.tap = { next: 4, until: -1 }, this.pointer = null, this.faceCenter = [...e], this.lipOpen = null, this.lipForm = 0, this.speaking = !1, this.voice = 0, this.mouth = 0, this.vowel = "a", this.vowelForm = 0, this.lipSync = un(), this.lipMotion = fn(this.lipSync), this.syllableArmed = !0, this.vowelVoteTime = 0, this.voiceHints = null, this.voicePeak = 0, this.voiceTrough = 0, this.kana = null, this.lipHold = null, this.emotionUntil = 0, this.talkGain = 1, this.play = null, this.autoMotion = !0, this.nextAuto = 14, this.autoIdle = !0, this.nextIdle = 3, this.lastAuto = null, this.onMotion = null;
  }
  setExpression(e) {
    this.expr = e;
  }
  hasMotion(e) {
    return e in Bt;
  }
  // ---- speech (driven from outside, e.g. by the TTS audio analyser) ----
  setVoiceLevel(e) {
    this.voice = Math.min(1, Math.max(0, Number(e) || 0));
  }
  /** @param {VoiceVowel | null} vowel */
  setVoiceVowel(e, n = 1) {
    if (e === null) {
      this.voiceHints && !this.kana && !this.lipHold && (this.vowelForm = nt[this.vowel].form), this.voiceHints = null;
      return;
    }
    if (e !== "a" && e !== "i" && e !== "u" && e !== "e" && e !== "o") return;
    const s = this.voiceHints ??= {
      sample: null,
      confidence: 0,
      locked: null,
      votes: { a: 0, i: 0, u: 0, e: 0, o: 0 },
      switchVowel: null,
      switchTime: 0,
      switchWeight: 0,
      switchGap: 0
    };
    s.confidence = Number.isNaN(n) ? 0 : Se(n, 0, 1), s.sample = s.confidence >= 0.25 ? e : null;
  }
  getVoiceVowel() {
    return this.speaking && this.voice >= 0.035 && !this.kana && !this.lipHold ? this.voiceHints?.locked ?? null : null;
  }
  setLipSync(e) {
    this.lipSync = un(e, this.lipSync), this.lipMotion = fn(this.lipSync);
  }
  setSpeaking(e) {
    e !== this.speaking && (this.speaking = !!e, e || (this.emotionUntil = this.t + 1.2, this.voice = 0));
  }
  /** `playMotion: false` changes only the face (a caller that picks motions itself). */
  setEmotion(e, { playMotion: n = !0 } = {}) {
    const s = gn[e] ?? gn.neutral;
    this.expr = s[0], this.emotionUntil = 1 / 0, s[1] && n && this.playMotion(s[1]);
  }
  /** Mouth shapes from kana text, without audio (preview / tuning). */
  /** @param {string} text @param {{ speed?: number, loop?: boolean }} [options] */
  speakKana(e, { speed: n, loop: s = !1 } = {}) {
    this.lipHold = null;
    const r = Ns(e, n === void 0 ? 0.14 : 1 / Se(Number(n) || 7, 4, 12));
    this.kana = r.length ? { moras: r, t: 0, loop: s, duration: r.reduce((o, i) => o + i.dur, 0) } : null;
  }
  holdMouth(e) {
    this.kana = null, this.lipHold = Object.hasOwn(nt, e) ? e : null;
  }
  stopLipSync() {
    this.kana = null, this.lipHold = null, this.lipOpen = null, this.mouth = 0;
  }
  getLipSyncState() {
    return { active: this.kana !== null || this.lipHold !== null, open: this.P.mouthOpen, form: this.P.mouthForm };
  }
  // Mouth from the TTS loudness. A volume signal has no vowel information, so each syllable
  // (the voice dipping and rising again) gets one vowel at random, weighted towards a, and
  // keeps it until the next syllable: the drawn mouths must not change shape mid-syllable.
  // Syllables are found relative to the recent peak (not an absolute level), and the mouth
  // is scaled by where the voice sits between the recent trough and peak, so it closes in
  // the dip before each mora even when a loud voice never gets quiet.
  speechMouth(e) {
    if (this.kana || this.lipHold) {
      let f;
      if (this.lipHold ? f = nt[this.lipHold] : (this.kana.t += e, this.kana.loop && (this.kana.t %= this.kana.duration), f = Ds(this.kana.moras, this.kana.t, this.lipSync.granularity)), !f)
        return this.kana = null, this.mouth > 0.01 ? [this.mouth *= this.lipSync.closeSpeed === 0.5 ? 0.6 : Math.exp(-e * this.lipMotion.kanaRelease), this.vowelForm] : null;
      const l = this.lipMotion.openness === 1 ? f.open : Math.min(1, f.open * this.lipMotion.openness), d = l > this.mouth ? 1 - Math.exp(-e * 30) : 1 - Math.exp(-e * this.lipMotion.kanaRelease);
      return this.mouth += (l - this.mouth) * d, f.form !== null && (this.vowelForm = f.form), [this.mouth, this.vowelForm];
    }
    const n = this.speaking ? this.voice : 0, s = 1 - Math.exp(-e * this.lipMotion.relax);
    this.voicePeak = n > this.voicePeak ? n : this.voicePeak + (n - this.voicePeak) * s, this.voiceTrough = n < this.voiceTrough ? n : this.voiceTrough + (n - this.voiceTrough) * s;
    const r = Math.max(this.voicePeak, 0.05), o = this.voiceHints;
    if (n < r * this.lipMotion.arm)
      this.syllableArmed = !0, this.vowelVoteTime = 0, o && n <= 0.075 && st(o);
    else if (this.syllableArmed && n > r * this.lipMotion.trigger && n > 0.1) {
      this.syllableArmed = !1;
      const f = Math.random();
      this.vowel = f < 0.4 ? "a" : f < 0.58 ? "o" : f < 0.74 ? "e" : f < 0.88 ? "i" : "u", this.vowelVoteTime = 0.12, o && (o.votes = { a: 0, i: 0, u: 0, e: 0, o: 0 }, st(o));
    }
    if (this.vowelVoteTime > 0) {
      if (this.vowelVoteTime = Math.max(0, this.vowelVoteTime - e), o) {
        o.sample && (o.votes[o.sample] += o.confidence);
        const [[f, l], [, d]] = Object.entries(o.votes).sort((p, b) => b[1] - p[1]);
        l > 0 && (this.vowelVoteTime === 0 || l >= 1.45 && l - d >= 0.45) && (o.locked = /** @type {VoiceVowel} */
        f, this.vowelVoteTime = 0);
      }
    } else o && n > 0.075 && Ws(o, e);
    o && (o.sample = null);
    const i = this.voicePeak - this.voiceTrough, u = i < r * this.lipMotion.range ? 1 : Math.max(0, (n - this.voiceTrough) / i), v = nt[o?.locked ?? this.vowel ?? "a"], y = Math.min(1, Math.pow(n, 0.7) * 1.15) * Math.pow(u, this.lipMotion.risePower), m = this.speaking ? Math.min(0.95, y) * (0.45 + 0.55 * v.open / 0.9) : 0, c = this.lipMotion.openness === 1 ? m : Math.min(1, m * this.lipMotion.openness), h = c > this.mouth ? 1 - Math.exp(-e * 40) : 1 - Math.exp(-e * this.lipMotion.audioRelease);
    return this.mouth += (c - this.mouth) * h, this.speaking && (this.vowelForm = v.form), this.speaking || this.mouth > 0.01 ? [this.mouth, this.vowelForm] : null;
  }
  // Breathing: inhale ~40% of the cycle, a slower exhale, a short pause at the bottom,
  // and a period that drifts between ~3.2 and 4.6 s so it never looks metronomic.
  breathValue(e) {
    this.breathPhase = (this.breathPhase ?? 0) + e / (this.breathPeriod ?? 3.8), this.breathPhase >= 1 && (this.breathPhase -= 1, this.breathPeriod = 3.2 + Math.random() * 1.4);
    const n = this.breathPhase;
    return n < 0.4 ? Mt(0, 0.4, n) : n < 0.88 ? 1 - Mt(0.4, 0.88, n) : 0;
  }
  // pick one at random, never the one that just played
  playRandom(e) {
    const n = e.filter((s) => s !== this.lastAuto);
    this.playMotion(n[Math.floor(Math.random() * n.length)]);
  }
  playMotion(e) {
    this.lastAuto = e, this.play = { id: e, t: 0 }, this.onMotion?.(e);
  }
  blinkValue(e) {
    const n = this.blink;
    if (n.t += e, n.t < n.start) return 1;
    const s = (n.t - n.start) / 0.17;
    return s >= 1 ? (n.double ? (n.double = !1, n.start = n.t + 0.07) : (n.start = n.t + 1.8 + Math.random() * 4.2, n.double = Math.random() < 0.18), 1) : s < 0.45 ? 1 - s / 0.45 : (s - 0.45) / 0.55;
  }
  update(e) {
    this.t += e;
    const n = this.t, s = {};
    for (const l of wt) s[l.id] = l.def;
    if (this.mode === "manual")
      Object.assign(s, this.manual);
    else if (this.mode === "auto") {
      if (s.angleX = Ie(n * 0.18, 1) * 10 + this.gaze.x * 11, s.angleY = Ie(n * 0.15, 2) * 6 - 1 + this.gaze.y * 7, s.angleZ = Ie(n * 0.12, 3) * 10, s.bodyAngleX = Ie(n * 0.1, 4) * 5 * (this.planted ? 0.35 : 1), s.bodyAngleZ = Ie(n * 0.09, 5) * 4 * (this.planted ? 0.35 : 1), s.weightShift = this.planted ? qs(n) : 0.7 * Math.sin(n * Math.PI * 2 / 5), s.armAngle = Ie(n * 0.14, 6) * 5, s.handAngle = Ie(n * 0.21, 7) * 5, n > this.gaze.next) {
        const l = Math.random();
        this.gaze.x = l < 0.45 ? 0 : (Math.random() * 2 - 1) * 0.8, this.gaze.y = l < 0.45 ? 0 : (Math.random() * 2 - 1) * 0.5, this.gaze.next = n + 0.8 + Math.random() * 2.5;
      }
      if (s.gazeX = this.gaze.x + s.angleX / 60, s.gazeY = this.gaze.y + s.angleY / 60, n > this.tap.next && (this.tap.until = n + 1.1, this.tap.next = n + 5 + Math.random() * 6), this.speaking) {
        this.nextIdle = Math.max(this.nextIdle, n + 2.5), this.nextAuto = Math.max(this.nextAuto, n + 6);
        const l = this.talkGain;
        this.talkNod = (this.talkNod ?? 0) + (this.voice * 7 * l - (this.talkNod ?? 0)) * Math.min(1, e * 6), s.angleY -= this.talkNod, s.angleX += Ie(n * 0.6, 11) * 5 * l, s.angleZ += Ie(n * 0.5, 12) * 4 * l;
      }
      !this.speaking && n > this.emotionUntil && (this.expr = "normal", this.emotionUntil = 1 / 0), this.speaking || (!this.play && this.autoMotion && n > this.nextAuto ? (this.playRandom(Object.keys(Ht).filter((l) => l !== "surprise")), this.nextAuto = n + 15 + Math.random() * 10, this.nextIdle = Math.max(this.nextIdle, n + 5)) : !this.play && this.autoIdle && n > this.nextIdle && (this.playRandom(Object.keys(Wt)), this.nextIdle = n + 5 + Math.random() * 5));
    } else if (this.mode === "mouse" && this.pointer) {
      const l = (this.pointer[0] - this.faceCenter[0]) / 500, d = (this.pointer[1] - this.faceCenter[1]) / 500;
      s.angleX = Se(l * 30, -30, 30), s.angleY = Se(-d * 30, -30, 30), s.angleZ = Se(-l * d * 25, -12, 12), s.bodyAngleX = Se(l * 10, -10, 10) * 0.6, s.gazeX = Se(l * 1.4, -1, 1), s.gazeY = Se(-d * 1.4, -1, 1), s.handAngle = Se(l * 4, -5, 5);
    }
    this.mode !== "manual" && (s.breath = this.breathValue(e), n < this.tap.until && (s.fingerTap = Math.max(0, Math.sin((this.tap.until - n) * Math.PI * 3.6)) ** 2));
    let r = null, o = 0;
    if (this.play) {
      const l = Bt[this.play.id];
      if (this.play.t += e, this.play.t >= l.dur)
        this.play = null, this.onMotion?.(null);
      else {
        r = {};
        for (const [d, p] of Object.entries(l.tracks))
          r[d] = Ps(p, this.play.t) * (l.idle && Zs.test(d) ? pn.amp : 1);
        o = Mt(0, 0.15, this.play.t) * (1 - Mt(l.dur - 0.25, l.dur, this.play.t));
        for (const [d, p] of Object.entries(r))
          js.has(d) ? s[d] += p : d === "breath" ? s[d] += (p - s[d]) * o : Hs.has(d) || (s[d] = Math.max(s[d], Math.max(0, p)));
      }
    }
    if (this.mode !== "manual" && (s.angleY += s.breath * 1.6), this.armRig?.arms && this.mode !== "manual") {
      const { arms: l, body: d, legs: p } = this.armRig, b = -s.bodyAngleZ / 10 * d.maxRoll + (p ? p.tilt * (1 - (p.spine ?? 0.7)) * s.weightShift : 0), a = Se(e, 0, 0.05), g = Math.ceil(a * 240);
      for (let A = 0; A < g; A++) {
        const _ = a / g;
        this.armVelocity += (100 * (-b * 0.65 - this.armFollow) - 18 * this.armVelocity) * _, this.armFollow += this.armVelocity * _;
      }
      const M = (l.swing ?? pt.swing) * Math.PI / 180, x = l.inward ?? pt.inward;
      for (const [A, _] of [["L", 1], ["R", -1]]) {
        const H = _ * this.armFollow, oe = M * (H < 0 ? x : 1);
        s[`armSwing${A}`] = Se((oe > 0 ? H / oe : 0) + (s.breath - 0.5) * 0.06, -1, 1), s[`elbowBend${A}`] = s.breath * 0.025;
      }
    }
    const i = Gt[this.expr].p, u = ["eyeOpen", "eyeOpenL", "eyeSmileL", "eyeSmile", "mouthOpen", "mouthForm", "blush", "browY", "browAngle", "gx", "gy"], v = {
      eyeOpen: i.eyeOpen ?? 1,
      eyeOpenL: i.eyeOpenL ?? i.eyeOpen ?? 1,
      eyeSmileL: i.eyeSmileL ?? i.eyeSmile ?? 0,
      eyeSmile: i.eyeSmile ?? 0,
      mouthOpen: i.mouthOpen ?? 0,
      mouthForm: i.mouthForm ?? 0,
      blush: i.blush ?? 0,
      browY: i.browY ?? 0,
      browAngle: i.browAngle ?? 0,
      gx: i.glance?.[0] ?? 0,
      gy: i.glance?.[1] ?? 0
    }, y = 1 - Math.exp(-e * 9);
    for (const l of u)
      this.exprMix[l] === void 0 && (this.exprMix[l] = v[l]), this.exprMix[l] += (v[l] - this.exprMix[l]) * y;
    const m = this.exprMix, c = {};
    for (const l of wt) {
      const d = l.id;
      if (this.mode === "manual" && !r) {
        c[d] = s[d], this.cur[d] = s[d], this.vel[d] = 0;
        continue;
      }
      let [p, b] = Gs[d] ?? [120, 0.95];
      r && /^angle|^body/.test(d) && (Bt[this.play?.id ?? ""]?.idle ? (p *= pn.stiff, b = 0.8) : /^angle/.test(d) && (p *= 4.5, b = 0.75));
      const a = 2 * Math.sqrt(p) * b;
      this.vel[d] += (p * (s[d] - this.cur[d]) - a * this.vel[d]) * e, this.cur[d] += this.vel[d] * e, c[d] = this.cur[d];
    }
    let h = 1;
    if (this.mode !== "manual" ? (h = this.blinkValue(e), c.eyeROpen = m.eyeOpen * h, c.eyeLOpen = m.eyeOpenL * h, c.eyeSmile = m.eyeSmile, c.eyeSmileL = m.eyeSmileL, c.mouthOpen = m.mouthOpen, c.mouthForm = m.mouthForm, c.blush = m.blush, c.browY = m.browY + (c.angleY > 0 ? c.angleY / 60 : 0) - (1 - h) * 0.18, c.browAngle = m.browAngle, c.gazeX = Se(c.gazeX + m.gx, -1, 1), c.gazeY = Se(c.gazeY + m.gy, -1, 1)) : c.eyeSmileL = c.eyeSmile, r) {
      const l = (p, b) => {
        c[p] += (b - c[p]) * o;
      }, d = (p) => Math.min(1.3, Math.max(0, p));
      "eyeOpen" in r && (l("eyeROpen", d(r.eyeOpen) * h), "eyeOpenL" in r || l("eyeLOpen", d(r.eyeOpen) * h)), "eyeOpenL" in r && l("eyeLOpen", d(r.eyeOpenL) * h), "eyeSmile" in r && (l("eyeSmile", r.eyeSmile), "eyeSmileL" in r || l("eyeSmileL", r.eyeSmile)), "eyeSmileL" in r && l("eyeSmileL", r.eyeSmileL);
      for (const p of ["mouthOpen", "mouthForm", "blush", "browY", "browAngle"])
        p in r && l(p, p === "mouthOpen" || p === "blush" ? Math.max(0, r[p]) : r[p]);
    }
    const f = this.speechMouth(e);
    return f ? (this.lipOpen = f[0], this.lipForm = f[1]) : this.lipOpen !== null && !this.speaking && !this.kana && (this.lipOpen = null), this.lipOpen !== null && (c.mouthOpen = Math.max(c.mouthOpen * 0.3, this.lipOpen), c.mouthForm = Se(this.lipForm, -1, 1)), this.P = c, c;
  }
}
const Ke = {
  neutral: "normal",
  smile: "smile",
  shy: "shy",
  surprise: "surprise",
  halfLidded: "jito",
  angry: "angryTalk",
  sad: "sadTalk",
  wink: "wink"
}, Ks = { sad: { pitch: -6, gy: -0.45 } }, ht = (t, e, n) => Math.max(e, Math.min(n, t)), ct = Object.freeze({ eyeOpen: 1, eyeOpenL: 1, eyeSmile: 0, eyeSmileL: 0, blush: 0, browY: 0, browAngle: 0, mouthOpen: 0, mouthForm: 0, gx: 0, gy: 0, pitch: 0 });
function Qs(t, e = {}, n = []) {
  const s = n instanceof Map ? n.get(t) : n.find((u) => u.name === t);
  if (s && !Object.hasOwn(Ke, t)) {
    const u = s.parameters ?? {};
    return {
      eyeOpen: u.eyeOpen ?? 1,
      eyeOpenL: u.eyeOpenL ?? u.eyeOpen ?? 1,
      eyeSmile: u.eyeSmile ?? 0,
      eyeSmileL: u.eyeSmileL ?? u.eyeSmile ?? 0,
      blush: u.blush ?? 0,
      browY: u.browY ?? 0,
      browAngle: u.browAngle ?? 0,
      mouthOpen: u.mouthOpen ?? 0,
      mouthForm: u.mouthForm ?? 0,
      gx: u.gazeX ?? 0,
      gy: u.gazeY ?? 0,
      pitch: u.pitch ?? 0
    };
  }
  const r = Gt[Ke[t]]?.p ?? {}, o = Ks[t] ?? {}, i = t === "neutral" ? void 0 : e[t]?.mouthOpen;
  return {
    eyeOpen: r.eyeOpen ?? 1,
    eyeOpenL: r.eyeOpenL ?? r.eyeOpen ?? 1,
    eyeSmile: r.eyeSmile ?? 0,
    eyeSmileL: r.eyeSmileL ?? r.eyeSmile ?? 0,
    blush: r.blush ?? 0,
    browY: r.browY ?? 0,
    browAngle: r.browAngle ?? 0,
    mouthOpen: i ?? r.mouthOpen ?? 0,
    mouthForm: r.mouthForm ?? 0,
    gx: r.glance?.[0] ?? 0,
    gy: o.gy ?? r.glance?.[1] ?? 0,
    pitch: o.pitch ?? 0
  };
}
function er(t, e) {
  const n = { ...t };
  return n.eyeROpen = (t.eyeROpen ?? 1) * e.eyeOpen, n.eyeLOpen = (t.eyeLOpen ?? 1) * e.eyeOpenL, n.eyeSmile = Math.max(t.eyeSmile ?? 0, e.eyeSmile), n.eyeSmileL = Math.max(t.eyeSmileL ?? t.eyeSmile ?? 0, e.eyeSmileL), n.blush = Math.max(t.blush ?? 0, e.blush), n.browY = ht((t.browY ?? 0) + e.browY, -1, 1), n.browAngle = ht((t.browAngle ?? 0) + e.browAngle, -1, 1), n.mouthOpen = Math.max(t.mouthOpen ?? 0, e.mouthOpen), e.mouthOpen > (t.mouthOpen ?? 0) && (n.mouthForm = e.mouthForm), n.gazeX = ht((t.gazeX ?? 0) + e.gx, -1, 1), n.gazeY = ht((t.gazeY ?? 0) + e.gy, -1, 1), n.angleY = ht((t.angleY ?? 0) + e.pitch, -30, 30), n;
}
class tr {
  /** @type {string} */
  name = "neutral";
  mix = { ...ct };
  /**
   * @param {Record<string, { mouthOpen?: number }>} [settings] parsed per-expression settings
   * @param {import('./custom-expressions').CustomExpression[]} [customExpressions]
   */
  constructor(e = {}, n = []) {
    this.settings = e, this.customExpressions = new Map(n.map((s) => [s.name, s]));
  }
  /** @param {string} name */
  set(e) {
    this.name = Object.hasOwn(Ke, e) || this.customExpressions.has(e) ? e : "neutral";
  }
  get activeCustom() {
    return this.customExpressions.get(this.name) ?? null;
  }
  /** True while an expression is shown or still fading out. */
  get active() {
    return this.name !== "neutral" || Object.keys(ct).some((e) => Math.abs(this.mix[e] - ct[e]) > 1e-3);
  }
  apply(e, n) {
    if (!this.active)
      return this.mix = { ...ct }, e;
    const s = Qs(this.name, this.settings, this.customExpressions), r = 1 - Math.exp(-Math.max(0, n) * 12);
    for (const o of Object.keys(ct)) this.mix[o] += (s[o] - this.mix[o]) * r;
    return er(e, this.mix);
  }
}
const nr = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/, sr = /^eyes_[A-Za-z0-9_-]{1,58}$/, rr = /^mouth_[A-Za-z0-9_-]{1,58}$/, yn = 64, bn = {
  eyeOpen: [0, 1.3],
  eyeOpenL: [0, 1.3],
  eyeSmile: [0, 1],
  eyeSmileL: [0, 1],
  blush: [0, 1],
  browY: [-1, 1],
  browAngle: [-1, 1],
  mouthOpen: [0, 1],
  mouthForm: [-1, 1],
  gazeX: [-1, 1],
  gazeY: [-1, 1],
  pitch: [-30, 30]
};
function or(t) {
  return typeof t == "string" && nr.test(t) && !Object.hasOwn(Ke, t) && !Object.hasOwn(Object.prototype, t) && t !== "prototype";
}
function $n(t, e) {
  if (!t || typeof t != "object" || Array.isArray(t)) throw new TypeError(`${e}: expected an object`);
  const n = Object.getPrototypeOf(t);
  if (n !== Object.prototype && n !== null) throw new TypeError(`${e}: expected a plain object`);
  return t;
}
function ar(t, e) {
  const n = $n(t, e), s = {};
  for (const r of Object.keys(bn)) {
    if (!Object.hasOwn(n, r)) continue;
    const o = n[r], [i, u] = bn[r];
    if (typeof o != "number" || !Number.isFinite(o) || o < i || o > u)
      throw new RangeError(`${e}.${r}: expected a number from ${i} to ${u}`);
    s[r] = o;
  }
  return s;
}
function jn(t) {
  if (!Array.isArray(t) || t.length > yn)
    throw new TypeError(`expected an array of up to ${yn} expressions`);
  const e = /* @__PURE__ */ new Set();
  return Array.from(t, (n, s) => {
    const r = `[${s}]`, { name: o, label: i, eyes: u, blink: v, mouth: y, parameters: m, overlays: c } = $n(n, r);
    if (!or(o)) throw new TypeError(`${r}.name: invalid or reserved expression ID`);
    if (e.has(o)) throw new TypeError(`${r}.name: duplicate expression ID "${o}"`);
    e.add(o);
    const h = { name: o };
    if (i !== void 0) {
      if (typeof i != "string" || !i.trim() || i.trim().length > 64)
        throw new TypeError(`${r}.label: expected 1–64 characters`);
      h.label = i.trim();
    }
    if (u !== void 0) {
      if (typeof u != "string" || !sr.test(u)) throw new TypeError(`${r}.eyes: invalid eye sprite name`);
      h.eyes = u;
    }
    if (v !== void 0) {
      if (typeof v != "boolean") throw new TypeError(`${r}.blink: expected a boolean`);
      h.blink = v;
    }
    if (y !== void 0) {
      if (typeof y != "string" || !rr.test(y)) throw new TypeError(`${r}.mouth: invalid mouth sprite name`);
      h.mouth = y;
    }
    if (m !== void 0 && (h.parameters = ar(m, `${r}.parameters`)), c !== void 0) {
      if (!Array.isArray(c) || c.length > 16)
        throw new TypeError(`${r}.overlays: expected an array of up to 16 overlay names`);
      const f = Array.from(c, (l) => {
        if (typeof l != "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(l))
          throw new TypeError(`${r}.overlays: invalid overlay name`);
        return l;
      });
      if (new Set(f).size !== f.length) throw new TypeError(`${r}.overlays: duplicate overlay name`);
      h.overlays = f;
    }
    return h;
  });
}
const vn = (t) => !!t && typeof t == "object" && !Array.isArray(t);
function qt(t) {
  if (!vn(t)) throw new TypeError("expressions: expected an object");
  const e = {};
  for (const [n, s] of Object.entries(t)) {
    if (n === "neutral" || !Object.hasOwn(Ke, n)) continue;
    if (!vn(s)) throw new TypeError(`expressions.${n}: expected an object`);
    const r = {}, o = s.mouthOpen;
    if (o !== void 0) {
      if (typeof o != "number" || !Number.isFinite(o) || o < 0 || o > 1)
        throw new RangeError(`expressions.${n}.mouthOpen: expected 0–1`);
      r.mouthOpen = o;
    }
    e[n] = r;
  }
  return e;
}
function ir(t = {}, e = {}) {
  const n = {};
  for (const s of /* @__PURE__ */ new Set([...Object.keys(t), ...Object.keys(e)]))
    n[s] = { ...t[s], ...e[s] };
  return n;
}
const wn = ["ball", "low", "crease", "lash"], Ut = /* @__PURE__ */ new Map(), $t = /* @__PURE__ */ new Map();
async function lr(t) {
  return $t.has(t) || $t.set(t, fetch(t).then((e) => {
    if (!e.ok) throw new Error(`failed to load ${t}`);
    return e.json();
  })), $t.get(t);
}
function hr(t) {
  if (Ut.has(t)) return Ut.get(t);
  const e = Pn(t);
  return Ut.set(t, e), e;
}
function Pn(t, e = t) {
  return new Promise((n, s) => {
    const r = new Image();
    r.onload = () => n(r), r.onerror = () => s(new Error(`failed to load ${e}`)), r.src = t;
  });
}
function jt(t, e) {
  const n = /* @__PURE__ */ new Set();
  let s = !1;
  return {
    async load(r, o) {
      if (!t) return hr(e(r, o));
      const i = t.readBytes(r);
      if (typeof createImageBitmap != "function") {
        let y = "";
        for (let m = 0; m < i.length; m += 32768)
          y += String.fromCharCode(...i.subarray(m, m + 32768));
        return Pn("data:image/png;base64," + btoa(y), r);
      }
      const u = new Blob([new Uint8Array(i)], { type: "image/png" }), v = await createImageBitmap(u, {
        imageOrientation: "from-image",
        premultiplyAlpha: "premultiply"
      });
      return s ? v.close() : n.add(v), v;
    },
    dispose() {
      s = !0;
      for (const r of n) r.close();
      n.clear();
    }
  };
}
function Xn(t, e) {
  const n = document.createElement("canvas");
  n.width = t.width, n.height = t.height;
  const s = n.getContext("2d");
  s.drawImage(t, 0, 0);
  const r = s.getImageData(0, 0, n.width, n.height).data, o = new Uint8Array(n.width * n.height);
  for (let i = 0; i < o.length; i++) o[i] = r[i * 4 + e];
  return o;
}
const He = (t) => Xn(t, 3);
function cr(t, [e, n, s, r]) {
  const o = document.createElement("canvas");
  return o.width = s, o.height = r, o.getContext("2d").drawImage(t, e, n, s, r, 0, 0, s, r), o;
}
function ur(t, e) {
  const [n, s] = t.t.pivot, r = t.dir, o = t.pts, i = (f, l, d) => {
    const p = Math.min(1, Math.max(0, (d - f) / (l - f)));
    return p * p * (3 - 2 * p);
  }, u = Math.cos(t.phi[0]), v = Math.sin(t.phi[0]), y = Math.cos(t.phi[1]), m = Math.sin(t.phi[1]), c = e.rest, h = e.pos;
  for (let f = 0; f < c.length; f += 2) {
    const l = c[f] - n, d = c[f + 1] - s, p = l * r[0] + d * r[1], b = o[0][0] + l * u - d * v, a = o[0][1] + l * v + d * u, g = l - r[0] * t.L1, M = d - r[1] * t.L1, x = o[1][0] + g * y - M * m, A = o[1][1] + g * m + M * y, _ = i(t.L1 * 0.55, t.L1 * 1.35, p);
    h[f] = b + (x - b) * _, h[f + 1] = a + (A - a) * _;
  }
}
async function fr(t, e) {
  if (!e.assets && e.assetsBase === void 0)
    throw new Error("createMeshAvatar requires assets or assetsBase.");
  const n = (e.assetsBase ?? "").replace(/\/?$/, "/"), s = (c, h) => {
    if (e.assets) {
      if (!e.assets[c]) throw new Error(`Missing project asset: ${c}`);
      return e.assets[c];
    }
    return `${n}${c}${h === void 0 ? "" : `?b=${h}`}`;
  }, r = ns(e.assets), o = (c) => r ? r.readJson(c) : lr(s(c)), i = jt(r, s), u = jt(r, s), v = jt(r, s), y = { metadata: o, required: i, spriteImages: u, overlayImages: v, archive: r, disposeResources: m, renderer: null };
  function m() {
    try {
      y.renderer?.destroy();
    } finally {
      i.dispose(), u.dispose(), v.dispose();
    }
  }
  try {
    return await mr(t, e, y);
  } catch (c) {
    throw m(), c;
  }
}
async function mr(t, e, n) {
  const { metadata: s, required: r, spriteImages: o, overlayImages: i, archive: u, disposeResources: v } = n, y = e.customExpressions === void 0 ? [] : jn(e.customExpressions), m = e.rig, c = is(m), {
    IMG: h,
    EYES: f,
    baseWeights: l,
    deformBase: d,
    eyePartY: p,
    eyePartAlpha: b,
    handWeights: a,
    handFrame: g,
    deformHand: M,
    TASSELS: x
  } = c, { Renderer: A, buildGrid: _ } = Ms(c, m), { Physics: H } = As(c, m), { Cloth: oe } = Fs(c, m), X = m.cloth ?? [], { createSprites: K } = _s(c, m), B = await s("layers.json"), Z = [X.length ? "base_cloth" : "base", ...m.hand ? ["hand"] : [], ...x.map(($) => $.name), ...X.map(($) => `cloth_${$.name}`), ...[0, 1].flatMap(($) => wn.map((I) => `eye${$}_${I}`)), "hairmask"], R = Object.fromEntries(await Promise.all(Z.map(async ($) => [$, await r.load(`${$}.png`, B.build)])));
  X.length && (R.base = R.base_cloth);
  const D = Xn(R.hairmask, 0), k = ($, I) => D[Math.min(h.h - 1, Math.max(0, Math.round(I))) * h.w + Math.min(h.w - 1, Math.max(0, Math.round($)))] / 255, E = new A(t, { padTop: e.padTop ?? m.view.padTop, padSide: e.padSide ?? m.view.padSide, fit: e.fit, viewport: e.viewport });
  n.renderer = E;
  const L = { base: [0, 0, h.w, h.h], ...B.layers }, F = new oe(), P = ($) => {
    const I = `cloth_${$.name}`, ae = _(L[I], m.mesh.clothCell ?? 8, He(R[I]), R[I].width);
    F.attach($.name, ae), E.addLayer(I, R[I], ae);
  };
  X.filter(($) => $.behind).forEach(P);
  const Y = _(L.base, m.mesh.baseCell, He(R.base), R.base.width, m.mesh.fine), O = [];
  for (let $ = 0; $ < Y.rest.length / 2; $++) {
    const I = Y.rest[$ * 2], ae = Y.rest[$ * 2 + 1];
    O.push(l(I, ae, k(I, ae)));
  }
  E.addLayer("base", R.base, Y, { face: !0 });
  const G = [];
  f.forEach(($, I) => {
    for (const ae of wn) {
      const ue = `eye${I}_${ae}`, fe = _(L[ue], ae === "ball" ? m.mesh.eyeBallCell : m.mesh.eyeCell, He(R[ue]), R[ue].width), me = [];
      for (let xe = 0; xe < fe.rest.length / 2; xe++) me.push(l(fe.rest[xe * 2], fe.rest[xe * 2 + 1], 0));
      const ve = E.addLayer(ue, R[ue], fe, { eyeBall: ae === "ball" ? I : void 0 });
      G.push({ e: $, eye: I, part: ae, mesh: fe, W: me, layer: ve });
    }
  });
  let q = null;
  try {
    {
      const $ = await s("sprites/sprites.json"), I = Object.fromEntries(await Promise.all(Object.keys($.layers).map(async (ae) => [ae, await o.load(`sprites/${ae}.png`, $.build)])));
      q = K(E, $, I, _, He);
    }
  } catch ($) {
    o.dispose(), console.warn("eye / mouth sprites not loaded:", $);
  }
  X.filter(($) => !$.behind).forEach(P);
  let te = null;
  try {
    const $ = await s("overlays/overlays.json"), I = Object.fromEntries(await Promise.all($.overlays.map(async (ae) => [ae.name, await i.load(`overlays/${ae.file}`)])));
    te = $s(E, $, I, _, He, l, m.mesh.spriteCell, h.w, h.h, cr);
  } catch ($) {
    i.dispose(), (u ? u.has("overlays/overlays.json") : e.assets?.["overlays/overlays.json"]) && console.warn("overlay layers not loaded:", $);
  }
  const ne = x.map(($) => {
    const I = _(L[$.name], m.mesh.tasselCell, He(R[$.name]), R[$.name].width);
    return E.addLayer($.name, R[$.name], I);
  }), Q = m.hand ? _(L.hand, m.mesh.handCell, He(R.hand), R.hand.width) : { rest: [], pos: [] }, re = [];
  for (let $ = 0; $ < Q.rest.length / 2; $++) re.push(a(Q.rest[$ * 2], Q.rest[$ * 2 + 1]));
  m.hand && E.addLayer("hand", R.hand, Q);
  const C = new H(), V = new Js(m.view.gazeCenter ?? [m.head.cx, m.head.cy], !!m.legs, m.arms ? m : null);
  e.lipSync !== void 0 && V.setLipSync(e.lipSync);
  const w = /* @__PURE__ */ new Set();
  V.onMotion = ($) => {
    for (const I of w) I($);
  };
  let T = {}, S = 1, j = {}, N = {};
  const U = new tr(
    e.expressions === void 0 ? void 0 : qt(e.expressions),
    y
  ), z = Object.freeze([
    ...Object.entries(Ke).map(([$, I]) => ({
      id: $,
      label: Gt[I].label.replace(/^[a-z]/, (ae) => ae.toUpperCase()),
      custom: !1
    })),
    ...y.map(({ name: $, label: I }) => ({ id: $, label: I ?? $, custom: !0 }))
  ]);
  let W = [];
  const ee = () => te?.set([.../* @__PURE__ */ new Set([...W, ...U.activeCustom?.overlays ?? []])]);
  let ie = !0;
  const J = [0, 0];
  function se($) {
    const I = { ...V.update($) };
    for (const [fe, me] of Object.entries(T)) {
      const ve = S * (j[fe] ?? 1);
      I[fe] = ve === 1 ? me : (I[fe] ?? 0) + (me - (I[fe] ?? 0)) * ve;
    }
    V.lipOpen !== null && (I.mouthOpen = V.P.mouthOpen, (!e.preserveMouthForm || T.mouthForm === void 0 || V.speaking && V.voiceHints?.locked) && (I.mouthForm = V.P.mouthForm));
    const ae = U.apply(I, $), ue = ie ? ae : I;
    return ie && U.activeCustom && V.lipOpen !== null && (ue.mouthOpen = I.mouthOpen, ue.mouthForm = I.mouthForm), N = ue, ue;
  }
  function he($) {
    const I = se($), ae = C.step(I, $), ue = Y.pos, fe = Y.rest;
    for (let ce = 0; ce < O.length; ce++)
      d(fe[ce * 2], fe[ce * 2 + 1], O[ce], I, ae, J), ue[ce * 2] = J[0], ue[ce * 2 + 1] = J[1];
    const me = (ce, Ce) => q?.eyesDrawn[Ce] ? 1 : ce;
    for (const ce of G) {
      const Ce = me(ce.eye === 0 ? I.eyeROpen : I.eyeLOpen, ce.eye), Kt = ce.eye === 0 ? I.eyeSmile : I.eyeSmileL ?? I.eyeSmile;
      ce.layer.alpha = b(ce.part, Ce, Kt);
      const Qt = ce.mesh.rest, en = ce.mesh.pos;
      for (let Ze = 0; Ze < ce.W.length; Ze++) {
        const tn = Qt[Ze * 2], Jn = Qt[Ze * 2 + 1];
        d(tn, p(ce.e, ce.part, tn, Jn, Ce, Kt), ce.W[Ze], I, ae, J), en[Ze * 2] = J[0], en[Ze * 2 + 1] = J[1];
      }
    }
    const ve = q?.update(I, ae, $, Bs(U.activeCustom, U.name, V.mode === "manual" ? null : V.expr));
    if (ve) for (const ce of G) ve.eyes[ce.eye] && (ce.layer.alpha = 0);
    te?.update(I, ae, d, J);
    const xe = Q.pos, Ee = Q.rest, _e = g(I);
    for (let ce = 0; ce < re.length; ce++)
      M(Ee[ce * 2], Ee[ce * 2 + 1], re[ce], I, _e, J), xe[ce * 2] = J[0], xe[ce * 2 + 1] = J[1];
    C.chains.forEach((ce, Ce) => ur(ce, ne[Ce].mesh)), X.length && (F.step(I, $, ae), F.deform());
    const Le = m.view.irisTravel ?? 7;
    E.draw({
      angleX: I.angleX,
      angleY: I.angleY,
      angleZ: I.angleZ,
      eyes: [
        me(I.eyeROpen, 0),
        I.eyeSmile,
        I.gazeX * Le,
        -I.gazeY * Le * 0.6,
        me(I.eyeLOpen, 1),
        I.eyeSmileL ?? I.eyeSmile,
        I.gazeX * Le * 0.85,
        -I.gazeY * Le * 0.6
      ],
      // with sprites the drawn mouths replace the shader-painted one
      mouthOpen: ve?.mouthDrawn ? 0 : I.mouthOpen,
      mouthForm: I.mouthForm,
      cheek: I.blush,
      showMesh: !1,
      originalAlpha: 0,
      joints: []
    });
  }
  let le = 0, we = performance.now(), be = !1;
  const Te = ($) => {
    const I = Math.min(0.05, ($ - we) / 1e3);
    we = $, he(I), le = requestAnimationFrame(Te);
  };
  return e.manual || (le = requestAnimationFrame(Te)), {
    motions: [
      ...Object.entries(Ht).map(([$, I]) => ({ id: $, label: I.label, idle: !1 })),
      ...Object.entries(Wt).map(([$, I]) => ({ id: $, label: I.label, idle: !0 }))
    ],
    expressions: z,
    setParameters($, I = 1, ae = {}) {
      T = { ...$ }, S = Math.min(1, Math.max(0, Number(I) || 0)), j = Object.fromEntries(Object.entries(ae ?? {}).map(([ue, fe]) => [ue, Math.min(1, Math.max(0, Number(fe) || 0))]));
    },
    getParameters() {
      return { ...N };
    },
    /** 0..1 loudness of the voice being played (e.g. normalised RMS). */
    setVoiceLevel($) {
      V.setVoiceLevel($);
    },
    setVoiceVowel($, I) {
      V.setVoiceVowel($, I);
    },
    getVoiceVowel() {
      return V.getVoiceVowel();
    },
    /** Partial mouth-movement settings; omitted fields retain their current values. */
    setLipSync($) {
      V.setLipSync($);
    },
    /** true while TTS audio is playing: idle motions pause and the head nods along. */
    setSpeaking($) {
      V.setSpeaking($);
    },
    /** AITuber OnAir emotion tag: happy / sad / angry / surprised / relaxed / neutral (or null). */
    setEmotion($, I) {
      V.setEmotion($, I);
    },
    /** Live expression layered over tracking (see OVERLAY_EXPRESSIONS); 'neutral' clears it. */
    // parameters:false selects drawn expression sprites without changing numeric parameters.
    setExpression($, { parameters: I = !0 } = {}) {
      U.set($), ie = I, y.length && ee();
    },
    /** Show the named overlay layers (built/overlays/overlays.json) and hide the others. */
    setOverlays($) {
      if (!y.length) {
        te?.set($);
        return;
      }
      W = [...$], ee();
    },
    /**
     * @overload
     * @param {{ includeCustom: true }} options
     * @returns {{ name: string, active: boolean }}
     */
    /**
     * @overload
     * @returns {{ name: keyof typeof OVERLAY_EXPRESSIONS, active: boolean }}
     */
    /** @param {{ includeCustom?: boolean }} [options] */
    getExpression({ includeCustom: $ = !1 } = {}) {
      return { name: $ || !U.activeCustom ? U.name : "neutral", active: U.active };
    },
    /** How much the head moves with the voice while speaking (1 = default, calmer below). */
    setTalkGain($) {
      V.talkGain = Math.max(0, Number($) || 0);
    },
    /** Play a motion or idle motion by id (see `motions`). */
    play($) {
      V.hasMotion($) && V.playMotion($);
    },
    /** Move the mouth through the vowels of kana text (no audio; for previews). */
    speakKana($, I) {
      V.speakKana(String($ ?? ""), I);
    },
    holdMouth($) {
      V.holdMouth($);
    },
    stopLipSync() {
      V.stopLipSync();
    },
    getLipSyncState() {
      return V.getLipSyncState();
    },
    setAutoIdle($) {
      V.autoIdle = !!$;
    },
    setLighting($) {
      E.setLighting($);
    },
    /** Show { scale, x, y } of the source image from the next frame; null restores the configured fit and padding. */
    setViewport($) {
      E.setViewport($);
    },
    getLightingStats() {
      return { ...E.lightingStats };
    },
    setAutoMotion($) {
      V.autoMotion = !!$;
    },
    /** Hair / tassel sway multiplier (1 = default). */
    setSwayGain($) {
      C.gain = $, F.gain = $;
    },
    setClothTuning($, I) {
      F.setTuning($, I);
    },
    /** Called with the motion id when a motion starts and with null when it ends. */
    onMotion($) {
      return w.add($), () => w.delete($);
    },
    /** Advance the simulation by `sec` and draw (for tests / hidden tabs). */
    advance($, I = 60) {
      if (!be)
        if ($ === 0) he(0);
        else for (let ae = 0; ae < Math.round($ * I); ae++) he(1 / I);
    },
    /** Update motion and lip sync without drawing a hidden preview. */
    advanceParameters($) {
      be || se($);
    },
    destroy() {
      be || (be = !0, cancelAnimationFrame(le), w.clear(), v());
    }
  };
}
const pr = Object.keys(Ke);
async function dr(t, e) {
  return fr(t, { ...e, rig: Vt(e.rig) });
}
const Lt = (t, e = 0, n = 1) => Math.min(n, Math.max(e, t)), ut = 512, Be = 10, At = 125, Et = 25, Xe = 135, ft = (t) => ({ level: t, vowel: null, confidence: 0 });
function Yn(t, e = 1) {
  if (!t.length) return 0;
  let n = 0;
  for (const r of t) n += r * r;
  const s = (Math.sqrt(n / t.length) - 8e-3) * Lt(Number.isFinite(e) ? e : 0, 0, 10) * 5;
  return Number.isFinite(s) ? Lt(s) : 0;
}
function gr({ gain: t = 1 } = {}) {
  const e = new Float64Array(ut), n = new Float64Array(ut), s = new Float64Array(ut), r = new Float64Array(ut), o = new Float64Array(Be + 1), i = new Float64Array(Be + 1), u = new Float64Array(Xe * Be), v = new Float64Array(Xe * Be), y = new Float64Array(Xe), m = new Float64Array(Xe), c = new Float64Array(Xe + 1);
  let h = new Float64Array(0), f = 1, l = 0, d = 0, p = 0, b = 0, a = 0, g = !1;
  function M(k) {
    d = k, f = Math.max(1, Math.min(Math.round(k / 8e3), Math.floor(k / 7200))), l = k / f;
    const E = 6 * f;
    h = new Float64Array(2 * E + 1);
    const L = 0.43 / f;
    let F = 0;
    for (let P = -E; P <= E; P++) {
      const Y = (P === 0 ? 2 * L : Math.sin(2 * Math.PI * L * P) / (Math.PI * P)) * (0.5 + 0.5 * Math.cos(Math.PI * P / E));
      h[P + E] = Y, F += Y;
    }
    for (let P = 0; P < h.length; P++) h[P] /= F;
    for (let P = 0; P < Xe; P++) {
      const Y = 2 * Math.PI * (At + P * Et) / l;
      y[P] = 2 * Math.cos(Y);
      for (let O = 0; O < Be; O++)
        u[P * Be + O] = Math.cos(Y * (O + 1)), v[P * Be + O] = Math.sin(Y * (O + 1));
    }
  }
  function x(k) {
    const E = Math.min(ut, Math.floor((k.length - h.length) / f) + 1);
    if (E < 105) return 0;
    let L = 0;
    const F = k.length - h.length - (E - 1) * f;
    for (let P = 0; P < E; P++) {
      let Y = 0;
      const O = F + P * f;
      for (let G = 0; G < h.length; G++) Y += k[O + G] * h[G];
      e[P] = Y, L += Y;
    }
    L /= E;
    for (let P = 0; P < E; P++) e[P] -= L;
    return E;
  }
  function A(k, E) {
    const L = Math.max(2, Math.floor(l / 425)), F = Math.min(Math.floor(l / 55), Math.floor(E * 0.52));
    let P = 0, Y = 0, O = 0, G = 0;
    for (let q = L; q <= F; q++) {
      let te = 0, ne = 0, Q = 0;
      for (let C = q; C < E; C++) {
        const V = k[C], w = k[C - q];
        te += V * w, ne += V * V, Q += w * w;
      }
      const re = te / (Math.sqrt(ne * Q) || 1);
      if (P > Y && P >= re && P > O) {
        O = P;
        const C = 0.5 * (Y - re) / (Y - 2 * P + re);
        if (G = q - 1 + C, O >= 0.84) break;
      }
      Y = P, P = re;
    }
    return a = O, G;
  }
  function _(k) {
    const E = A(e, k);
    if (a >= 0.48) return l / E;
    let L = e[0];
    const F = 1 - Math.exp(-2 * Math.PI * 680 / l);
    for (let Y = 0; Y < k; Y++)
      L += F * (e[Y] - L), s[Y] = L;
    const P = A(s, k);
    return a < 0.66 ? 0 : H(P, k) >= 0.32 ? l / P : 0;
  }
  function H(k, E) {
    let L = 0, F = 0, P = 0;
    const Y = Math.ceil(k), O = Y - k;
    for (let G = Y; G < E; G++) {
      const q = e[G - Y], te = e[G - Y + 1], ne = e[G], Q = q + (te - q) * O;
      L += ne * Q, F += ne * ne, P += Q * Q;
    }
    return L / (Math.sqrt(F * P) || 1);
  }
  function oe(k) {
    if (p !== k) {
      p = k;
      for (let F = 0; F < k; F++) n[F] = 0.5 - 0.5 * Math.cos(2 * Math.PI * F / (k - 1));
    }
    let E = e[0];
    for (let F = 0; F < k; F++) {
      const P = e[F];
      s[F] = P * n[F], r[F] = (P - 0.7 * E) * n[F], E = P;
    }
    for (let F = 0; F <= Be; F++) {
      let P = 0;
      for (let Y = F; Y < k; Y++) P += r[Y] * r[Y - F];
      o[F] = P;
    }
    i.fill(0);
    let L = o[0] * 1.0001;
    if (L < 1e-9) return !1;
    for (let F = 1; F <= Be; F++) {
      let P = o[F];
      for (let O = 1; O < F; O++) P += i[O] * o[F - O];
      const Y = Lt(-P / L, -0.999, 0.999);
      for (let O = 1; O * 2 <= F; O++) {
        const G = F - O, q = i[O], te = i[G];
        i[O] = q + Y * te, i[G] = te + Y * q;
      }
      if (i[F] = Y, L *= 1 - Y * Y, F === 2 && L < 1e-3 * o[0]) return !1;
    }
    for (let F = 0; F < Xe; F++) {
      let P = 1, Y = 0;
      for (let O = 0; O < Be; O++)
        P += i[O + 1] * u[F * Be + O], Y += i[O + 1] * v[F * Be + O];
      m[F] = -Math.log(P * P + Y * Y + 1e-12);
    }
    return !0;
  }
  function X(k, E) {
    let L = 0, F = 0;
    for (let P = 0; P < E; P++) {
      const Y = s[P] + k * L - F;
      F = L, L = Y;
    }
    return Math.max(0, L * L + F * F - k * L * F);
  }
  function K(k, E) {
    const L = l / k, F = H(L, E), P = H(2 * L, E), Y = 2 * Math.PI * k / l;
    let O = 0, G = 0, q = 0, te = 0, ne = X(2 * Math.cos(Y * 0.5), E);
    for (let re = 1; re * k < 2900; re++) {
      const C = X(2 * Math.cos(Y * re), E), V = X(2 * Math.cos(Y * (re + 0.5)), E);
      O += C, G += 0.5 * (ne + V);
      const w = C - Math.max(ne, V);
      w > q ? (te = q, q = w) : te = Math.max(te, w), ne = V;
    }
    const Q = F >= 0.65 ? F >= 0.82 || P >= 0.33 : F >= 0.52 && P >= 0.75;
    return g = O > 2.55 * G && Q, F >= 0.44 && O > 1.35 * G && te > 4e-3 * q;
  }
  function B(k) {
    for (let E = 0; E < Xe; E++)
      c[E + 1] = c[E] + X(y[E], k);
  }
  function Z(k, E) {
    const L = Math.max(0, Math.ceil((k * b - At) / Et)), F = Math.min(Xe, Math.ceil((E * b - At) / Et));
    return 10 * Math.log10(Math.max(0, c[F] - c[L]) / Math.max(1, F - L) + 1e-15);
  }
  function R(k, E) {
    let L = -1 / 0;
    for (let F = k + 60; F <= E - 60; F += 30) L = Math.max(L, Z(F - 60, F + 60));
    return L;
  }
  function D(k) {
    let E = 0, L = 0, F = !1;
    for (let ee = 1; ee < Xe - 1; ee++) {
      const ie = m[ee - 1], J = m[ee], se = m[ee + 1];
      if (J <= ie || J < se) continue;
      const he = 0.5 * (ie - se) / (ie - 2 * J + se), le = (At + (ee + he) * Et) / b;
      !E && le >= 155 && le <= 1080 ? E = le : !L && le >= Math.max(680, E + 180) && le <= 1810 && (L = le), le >= 1700 && le <= 3300 && (F = !0);
    }
    const P = Z(0, 430), Y = Z(430, 700) - P, O = Z(700, 1050) - P, G = Z(1050, 1550) - P, q = Z(1550, 2150) - P, te = Z(2150, 3300) - P, ne = R(1850, 3130) - P, Q = R(730, 1550) - P, re = ne - (Z(1480, 1800) - P), C = Q - ne, V = E >= 650 && E <= 1050 && L > 1130 && L < 1665 && O > -12, w = E >= 390 && E < 630 && L >= 690 && L <= 1140 && C > 7, T = E >= 180 && E < 445 && L >= 1050 && (L < 1670 && G > O - 1 || L >= 1600 && q > O + 3 && q > te + 3), S = F && E <= 620 && re > 8 && C < 0;
    if (!g && !V && !w && !T && !S) return ft(k);
    if (E >= 645 && O > -15 && (L > 1075 || O > 2 || C > 8 && O > Y + 3) || O > -12 && C > 13 && O > Y + 1.5 && (E >= 540 || L > 680 && L < 885 || !E))
      return { level: k, vowel: "a", confidence: 0.85 };
    const j = L >= 1050 && L < 1665 && (G > Math.max(Y - 4, q + 2) && C > -1 || G > O - 3 && C > 2 && re < 7), N = L >= 1590 && E <= 407 && O < -20 && q > O + 2 && q > te + 2 && re < 7;
    if ((j || N) && E > 0 && E < 445) return { level: k, vowel: "u", confidence: 0.82 };
    const U = re >= 5.2 && (ne > -28.4 || re > 7.5), z = ne > -26.5 && re >= 2.8 && C < 2.4 && E > 0 && E <= 300;
    if (F && (U || z) && C < 5 && (E > 0 && E <= 333 && (Y < -8.5 || C < -13 && re > 16) || E <= 385 && C < -15 && re > 13 && O < -11))
      return { level: k, vowel: "i", confidence: z && !U ? 0.68 : 0.84 };
    if (E >= 350 && E < 650 && L > 0 && L < 1150 && C > 4.7 && (Y > -10 || O - G > 5)) return { level: k, vowel: "o", confidence: 0.82 };
    if (E >= 315 && E <= 395 && O < -22 && Y < -9 && ne < -20 && re < 9.5 && C > -7.5) return { level: k, vowel: "u", confidence: 0.74 };
    if (F && E >= 325 && E < 640 && Y > -13 && O < Y - 3 && C < 10.5 && (re > 5 || Y - O > 11 && ne > -24 || C < -1 && ne > -10))
      return { level: k, vowel: "e", confidence: 0.78 };
    const W = E >= 340 && (!L || L < 1060 || Y > -6) || !E && Y > -15 || L > 0 && L < 845 || Y > -12 && O - G > 6.5 && O > -23 && E >= 307;
    return C > 5 && (Y > -17 || O > -18) && O - G > 3.7 && W ? { level: k, vowel: "o", confidence: 0.74 } : E > 0 && E < 451 && Y > -17 && (C > 4.9 && (Q > -26 || L > 0) || L >= 1050 && re < 6) ? { level: k, vowel: "u", confidence: 0.7 } : ft(k);
  }
  return {
    reset() {
      b = 0;
    },
    analyze(k, E) {
      const L = Yn(k, t);
      if (!(L > 0.025) || !Number.isFinite(E) || E < 8e3) return ft(L);
      d !== E && M(E);
      const F = x(k);
      if (!F) return ft(L);
      const P = _(F);
      if (!P || !oe(F) || !K(P, F)) return ft(L);
      const Y = Lt(1 + (P - 145) * 85e-5, 0.93, 1.12);
      return b = b ? b + 0.06 * (Y - b) : Y, B(F), D(L);
    }
  };
}
const xn = /* @__PURE__ */ new WeakMap();
function yr(t, e, n = {}) {
  const s = "context" in e ? e : void 0, r = "getAudioTracks" in e ? e : void 0, o = !s && !r ? e : void 0, i = o ? xn.get(o) : void 0, u = s?.context ?? i?.input.context;
  if (n.context && u && n.context !== u)
    throw new TypeError("The source belongs to a different audio context.");
  const v = !u && !n.context ? new AudioContext() : void 0, y = u ?? n.context ?? v, m = n.connectToDestination ?? !!o, c = {};
  let h = i, f, l, d = !1;
  try {
    if (l = y.createAnalyser(), l.fftSize = 2048, o && !h && (h = { input: y.createMediaElementSource(o), monitoring: !1, users: /* @__PURE__ */ new Set(), audible: /* @__PURE__ */ new Set() }, xn.set(o, h)), f = s ?? h?.input ?? y.createMediaStreamSource(r), f.connect(l), d = !0, h) {
      const X = m || h.audible.size > 0;
      X !== h.monitoring && (X ? f.connect(y.destination) : f.disconnect(y.destination), h.monitoring = X), h.users.add(c), m && h.audible.add(c);
    } else m && l.connect(y.destination);
  } catch (X) {
    throw d && f?.disconnect(l), l?.disconnect(), (!o || !h) && v?.close().catch(() => {
    }), X;
  }
  let p = n.gain ?? 1, b = n.detectVowels ?? !0, a, g = !1, M = -1 / 0;
  const x = new Float32Array(l.fftSize), A = gr(), _ = () => {
    a !== void 0 && cancelAnimationFrame(a), a = void 0, M = -1 / 0, A.reset(), t.setSpeaking(!1), t.setVoiceLevel(0), t.setVoiceVowel(null);
  }, H = (X) => {
    if (a = void 0, g || o && (o.paused || o.ended)) return;
    l.getFloatTimeDomainData(x);
    const K = Yn(x, p);
    if (K >= (X < M ? 0.035 : 0.075) && (M = X + 180), t.setSpeaking(X < M), t.setVoiceLevel(K), b && K > 0.025) {
      const B = A.analyze(x, y.sampleRate);
      B.vowel !== null && t.setVoiceVowel(B.vowel, B.confidence);
    }
    !g && (!o || !o.paused && !o.ended) && (a = requestAnimationFrame(H));
  }, oe = () => {
    g || (!s && y.state === "suspended" && y.resume().catch(() => {
    }), a === void 0 && (a = requestAnimationFrame(H)));
  };
  return o?.addEventListener("play", oe), o?.addEventListener("pause", _), o?.addEventListener("ended", _), b || t.setVoiceVowel(null), (!o || !o.paused && !o.ended) && oe(), {
    setGain(X) {
      p = X;
    },
    setDetectVowels(X) {
      g || b === X || (b = X, A.reset(), X || t.setVoiceVowel(null));
    },
    disconnect() {
      if (!g) {
        g = !0, o?.removeEventListener("play", oe), o?.removeEventListener("pause", _), o?.removeEventListener("ended", _);
        try {
          try {
            f.disconnect(l);
          } catch {
          }
          l.disconnect(), h ? (h.users.delete(c), h.audible.delete(c), h.users.size && !h.audible.size && h.monitoring && (f.disconnect(y.destination), h.monitoring = !1)) : v?.state !== "closed" && v?.close().catch(() => {
          });
        } finally {
          _();
        }
      }
    }
  };
}
function gt(t) {
  if (!t || typeof t != "object" || Array.isArray(t))
    throw new Error("avatar.json: expected an object");
  const e = t, n = [];
  e.format !== "mesh-avatar" && n.push('avatar.json.format: expected "mesh-avatar"'), e.version !== 1 && n.push(`avatar.json.version: unsupported version ${JSON.stringify(e.version) ?? "missing"} (expected 1)`), (typeof e.name != "string" || !e.name.trim()) && n.push("avatar.json.name: expected a non-empty string");
  const s = { format: "mesh-avatar", version: 1, name: e.name };
  for (const r of ["author", "license", "thumbnail", "source"])
    e[r] !== void 0 && (typeof e[r] != "string" ? n.push(`avatar.json.${r}: expected a string`) : s[r] = e[r]);
  if (e.studio !== void 0) {
    const r = e.studio;
    !r || typeof r != "object" || Array.isArray(r) || !("version" in r) || typeof r.version != "string" || !r.version.trim() ? n.push("avatar.json.studio.version: expected a non-empty string") : s.studio = { version: r.version };
  }
  if (e.lipSync !== void 0)
    try {
      s.lipSync = Zt(e.lipSync);
    } catch (r) {
      n.push(`avatar.json.lipSync: ${r instanceof Error ? r.message : String(r)}`);
    }
  if (e.expressions !== void 0)
    try {
      s.expressions = qt(e.expressions);
    } catch (r) {
      n.push(`avatar.json.expressions: ${r instanceof Error ? r.message : String(r)}`);
    }
  if (e.customExpressions !== void 0)
    try {
      s.customExpressions = jn(e.customExpressions);
    } catch (r) {
      n.push(`avatar.json.customExpressions: ${r instanceof Error ? r.message : String(r)}`);
    }
  if (n.length) throw new Error(n.join(`
`));
  return s;
}
function br(t) {
  return gt({ format: "mesh-avatar", version: 1, name: t });
}
const St = (t) => !!t && typeof t == "object" && !Array.isArray(t), We = (t, e) => Array.isArray(t) && t.length === e && t.every((n) => typeof n == "number" && Number.isFinite(n)), Pt = (t, e) => Object.hasOwn(t, e);
function vr(t) {
  const e = [];
  function n(f, l = !0) {
    if (!Pt(t, f)) {
      l && e.push(`${f}: missing file`);
      return;
    }
    const d = t[f];
    if (!(d instanceof Uint8Array)) {
      e.push(`${f}: JSON bytes are required`);
      return;
    }
    let p;
    try {
      p = JSON.parse(new TextDecoder("utf-8", { fatal: !0 }).decode(d));
    } catch {
      e.push(`${f}: invalid UTF-8 JSON`);
      return;
    }
    if (!St(p)) {
      e.push(`${f}: expected an object`);
      return;
    }
    return p;
  }
  function s(f, l, d = !0) {
    return f.version === 1 || d && f.version === void 0 ? !0 : (e.push(`${l}.version: unsupported version ${JSON.stringify(f.version) ?? "missing"} (expected 1)`), !1);
  }
  function r(f) {
    if (!Pt(t, f)) {
      e.push(`${f}: missing file`);
      return;
    }
    const l = t[f], d = l instanceof Uint8Array ? l.byteLength : l?.size;
    (!Number.isSafeInteger(d) || d <= 0) && e.push(`${f}: expected a non-empty file`);
  }
  function o(f, l, d, p) {
    if (!St(f)) {
      e.push(`${l}.layers: expected a layer rectangle map`);
      return;
    }
    for (const [b, a] of Object.entries(f)) {
      const g = `${l}.layers.${b}`;
      if (!/^[A-Za-z0-9_-]+$/.test(b)) {
        e.push(`${g}: expected a safe layer name (letters, digits, hyphens or underscores)`);
        continue;
      }
      !We(a, 4) || !a.every(Number.isInteger) || a[0] < 0 || a[1] < 0 || a[2] <= 0 || a[3] <= 0 ? e.push(`${g}: expected [x, y, width, height] with non-negative integer origins and positive integer dimensions`) : p && (a[0] + a[2] > p[0] || a[1] + a[3] > p[1]) && e.push(`${g}: rectangle must stay inside the image`), r(`${d}/${b}.png`);
    }
    return f;
  }
  function i(f, l) {
    (typeof f.build != "string" || !f.build.trim()) && e.push(`${l}.build: expected a non-empty string`);
  }
  const u = n("avatar.json", !1);
  if (u)
    try {
      gt(u);
    } catch (f) {
      e.push(f.message);
    }
  const v = n("rig.json");
  let y;
  if (v && s(v, "rig.json", !1)) {
    const f = Ln(v);
    e.push(...f.map((l) => `rig.json: ${l}`)), f.length || (y = v);
  }
  r("built/base.png"), r("built/hairmask.png"), y?.cloth?.length && r("built/base_cloth.png");
  const m = n("built/layers.json");
  if (m && s(m, "built/layers.json")) {
    i(m, "built/layers.json");
    let f;
    !We(m.size, 2) || !m.size.every((d) => Number.isInteger(d) && d > 0) ? e.push("built/layers.json.size: expected [width, height] with positive integer dimensions") : (f = m.size, y && (f[0] !== y.image.width || f[1] !== y.image.height) && e.push("built/layers.json.size: must match rig.json.image"));
    const l = o(m.layers, "built/layers.json", "built", f);
    if (y && l) {
      const d = [
        ...y.eyes.flatMap((p, b) => ["ball", "low", "crease", "lash"].map((a) => `eye${b}_${a}`)),
        ...y.hand ? ["hand"] : [],
        ...(y.accessories ?? []).map((p) => p.name),
        ...(y.cloth ?? []).map((p) => `cloth_${p.name}`)
      ];
      for (const p of d) Pt(l, p) || e.push(`built/layers.json.layers.${p}: missing required layer`);
    }
    !Array.isArray(m.eyes) || m.eyes.length !== 2 ? e.push("built/layers.json.eyes: expected two eye curves") : m.eyes.forEach((d, p) => {
      const b = `built/layers.json.eyes[${p}]`;
      if (!St(d)) {
        e.push(`${b}: expected an object`);
        return;
      }
      We([d.x0, d.x1], 2) && d.x0 < d.x1 || e.push(`${b}: expected finite x0 < x1`);
      for (const a of ["top", "bot"])
        We(d[a], 24) || e.push(`${b}.${a}: expected 24 finite numbers`);
      if (We(d.top, 24) && We(d.bot, 24) && d.top.some((a, g) => a > d.bot[g]) && e.push(`${b}.top: must not exceed bottom curve`), y) for (const a of ["x0", "x1", "top", "bot"]) {
        const g = d[a], M = y.eyes[p][a];
        (Array.isArray(M) ? We(g, M.length) && g.every((x, A) => x === M[A]) : g === M) || e.push(`${b}.${a}: must match rig.json.eyes[${p}].${a}`);
      }
    });
  }
  const c = n("built/sprites/sprites.json", !1);
  c && s(c, "built/sprites/sprites.json") && (i(c, "built/sprites/sprites.json"), o(c.layers, "built/sprites/sprites.json", "built/sprites", y ? [y.image.width, y.image.height] : void 0));
  const h = n("built/overlays/overlays.json", !1);
  if (h && s(h, "built/overlays/overlays.json"))
    if (!Array.isArray(h.overlays)) e.push("built/overlays/overlays.json.overlays: expected an array");
    else {
      const f = /* @__PURE__ */ new Set();
      for (const [l, d] of h.overlays.entries()) {
        const p = `built/overlays/overlays.json.overlays[${l}]`;
        if (!St(d) || typeof d.name != "string" || !/^[A-Za-z0-9_-]+$/.test(d.name) || typeof d.file != "string" || !/^[A-Za-z0-9_-]+\.png$/.test(d.file)) {
          e.push(`${p}: expected { name, file } with safe names`);
          continue;
        }
        f.has(d.name) && e.push(`${p}.name: duplicate overlay name`), f.add(d.name), r(`built/overlays/${d.file}`);
      }
    }
  return e;
}
var ke = Uint8Array, rt = Uint16Array, wr = Int32Array, Cn = new ke([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]), zn = new ke([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]), xr = new ke([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]), In = function(t, e) {
  for (var n = new rt(31), s = 0; s < 31; ++s)
    n[s] = e += 1 << t[s - 1];
  for (var r = new wr(n[30]), s = 1; s < 30; ++s)
    for (var o = n[s]; o < n[s + 1]; ++o)
      r[o] = o - n[s] << 5 | s;
  return { b: n, r };
}, Nn = In(Cn, 2), Dn = Nn.b, Mr = Nn.r;
Dn[28] = 258, Mr[258] = 28;
var Ar = In(zn, 0), Er = Ar.b, Nt = new rt(32768);
for (var ge = 0; ge < 32768; ++ge) {
  var Ve = (ge & 43690) >> 1 | (ge & 21845) << 1;
  Ve = (Ve & 52428) >> 2 | (Ve & 13107) << 2, Ve = (Ve & 61680) >> 4 | (Ve & 3855) << 4, Nt[ge] = ((Ve & 65280) >> 8 | (Ve & 255) << 8) >> 1;
}
var dt = (function(t, e, n) {
  for (var s = t.length, r = 0, o = new rt(e); r < s; ++r)
    t[r] && ++o[t[r] - 1];
  var i = new rt(e);
  for (r = 1; r < e; ++r)
    i[r] = i[r - 1] + o[r - 1] << 1;
  var u;
  if (n) {
    u = new rt(1 << e);
    var v = 15 - e;
    for (r = 0; r < s; ++r)
      if (t[r])
        for (var y = r << 4 | t[r], m = e - t[r], c = i[t[r] - 1]++ << m, h = c | (1 << m) - 1; c <= h; ++c)
          u[Nt[c] >> v] = y;
  } else
    for (u = new rt(s), r = 0; r < s; ++r)
      t[r] && (u[r] = Nt[i[t[r] - 1]++] >> 15 - t[r]);
  return u;
}), yt = new ke(288);
for (var ge = 0; ge < 144; ++ge)
  yt[ge] = 8;
for (var ge = 144; ge < 256; ++ge)
  yt[ge] = 9;
for (var ge = 256; ge < 280; ++ge)
  yt[ge] = 7;
for (var ge = 280; ge < 288; ++ge)
  yt[ge] = 8;
var Vn = new ke(32);
for (var ge = 0; ge < 32; ++ge)
  Vn[ge] = 5;
var Sr = /* @__PURE__ */ dt(yt, 9, 1), Or = /* @__PURE__ */ dt(Vn, 5, 1), Xt = function(t) {
  for (var e = t[0], n = 1; n < t.length; ++n)
    t[n] > e && (e = t[n]);
  return e;
}, je = function(t, e, n) {
  var s = e / 8 | 0;
  return (t[s] | t[s + 1] << 8) >> (e & 7) & n;
}, Yt = function(t, e) {
  var n = e / 8 | 0;
  return (t[n] | t[n + 1] << 8 | t[n + 2] << 16) >> (e & 7);
}, Tr = function(t) {
  return (t + 7) / 8 | 0;
}, Jt = function(t, e, n) {
  return (e == null || e < 0) && (e = 0), (n == null || n > t.length) && (n = t.length), new ke(t.subarray(e, n));
}, Lr = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
], Fe = function(t, e, n) {
  var s = new Error(e || Lr[t]);
  if (s.code = t, Error.captureStackTrace && Error.captureStackTrace(s, Fe), !n)
    throw s;
  return s;
}, Fr = function(t, e, n, s) {
  var r = t.length, o = s ? s.length : 0;
  if (!r || e.f && !e.l)
    return n || new ke(0);
  var i = !n, u = i || e.i != 2, v = e.i;
  i && (n = new ke(r * 3));
  var y = function(w) {
    var T = n.length;
    if (w > T) {
      var S = new ke(Math.max(T * 2, w));
      S.set(n), n = S;
    }
  }, m = e.f || 0, c = e.p || 0, h = e.b || 0, f = e.l, l = e.d, d = e.m, p = e.n, b = r * 8;
  do {
    if (!f) {
      m = je(t, c, 1);
      var a = je(t, c + 1, 3);
      if (c += 3, a)
        if (a == 1)
          f = Sr, l = Or, d = 9, p = 5;
        else if (a == 2) {
          var g = je(t, c, 31) + 257, M = je(t, c + 10, 15) + 4, x = g + je(t, c + 5, 31) + 1;
          c += 14;
          for (var A = new ke(x), _ = new ke(19), H = 0; H < M; ++H)
            _[xr[H]] = je(t, c + H * 3, 7);
          c += M * 3;
          for (var oe = Xt(_), X = (1 << oe) - 1, K = dt(_, oe, 1), H = 0; H < x; ) {
            var B = K[je(t, c, X)];
            c += B & 15;
            var Z = B >> 4;
            if (Z < 16)
              A[H++] = Z;
            else {
              var R = 0, D = 0;
              for (Z == 16 ? (D = 3 + je(t, c, 3), c += 2, R = A[H - 1]) : Z == 17 ? (D = 3 + je(t, c, 7), c += 3) : Z == 18 && (D = 11 + je(t, c, 127), c += 7); D--; )
                A[H++] = R;
            }
          }
          var k = A.subarray(0, g), E = A.subarray(g);
          d = Xt(k), p = Xt(E), f = dt(k, d, 1), l = dt(E, p, 1);
        } else
          Fe(1);
      else {
        var Z = Tr(c) + 4, L = t[Z - 4] | t[Z - 3] << 8, F = Z + L;
        if (F > r) {
          v && Fe(0);
          break;
        }
        u && y(h + L), n.set(t.subarray(Z, F), h), e.b = h += L, e.p = c = F * 8, e.f = m;
        continue;
      }
      if (c > b) {
        v && Fe(0);
        break;
      }
    }
    u && y(h + 131072);
    for (var P = (1 << d) - 1, Y = (1 << p) - 1, O = c; ; O = c) {
      var R = f[Yt(t, c) & P], G = R >> 4;
      if (c += R & 15, c > b) {
        v && Fe(0);
        break;
      }
      if (R || Fe(2), G < 256)
        n[h++] = G;
      else if (G == 256) {
        O = c, f = null;
        break;
      } else {
        var q = G - 254;
        if (G > 264) {
          var H = G - 257, te = Cn[H];
          q = je(t, c, (1 << te) - 1) + Dn[H], c += te;
        }
        var ne = l[Yt(t, c) & Y], Q = ne >> 4;
        ne || Fe(3), c += ne & 15;
        var E = Er[Q];
        if (Q > 3) {
          var te = zn[Q];
          E += Yt(t, c) & (1 << te) - 1, c += te;
        }
        if (c > b) {
          v && Fe(0);
          break;
        }
        u && y(h + 131072);
        var re = h + q;
        if (h < E) {
          var C = o - E, V = Math.min(E, re);
          for (C + h < 0 && Fe(3); h < V; ++h)
            n[h] = s[C + h];
        }
        for (; h < re; ++h)
          n[h] = n[h - E];
      }
    }
    e.l = f, e.p = O, e.b = h, e.f = m, f && (m = 1, e.m = d, e.d = l, e.n = p);
  } while (!m);
  return h != n.length && i ? Jt(n, 0, h) : n.subarray(0, h);
}, kr = /* @__PURE__ */ new ke(0), Ye = function(t, e) {
  return t[e] | t[e + 1] << 8;
}, Ue = function(t, e) {
  return (t[e] | t[e + 1] << 8 | t[e + 2] << 16 | t[e + 3] << 24) >>> 0;
}, Ct = function(t, e) {
  return Ue(t, e) + Ue(t, e + 4) * 4294967296;
};
function _r(t, e) {
  return Fr(t, { i: 2 }, e && e.out, e && e.dictionary);
}
var Dt = typeof TextDecoder < "u" && /* @__PURE__ */ new TextDecoder(), Rr = 0;
try {
  Dt.decode(kr, { stream: !0 }), Rr = 1;
} catch {
}
var Br = function(t) {
  for (var e = "", n = 0; ; ) {
    var s = t[n++], r = (s > 127) + (s > 223) + (s > 239);
    if (n + r > t.length)
      return { s: e, r: Jt(t, n - 1) };
    r ? r == 3 ? (s = ((s & 15) << 18 | (t[n++] & 63) << 12 | (t[n++] & 63) << 6 | t[n++] & 63) - 65536, e += String.fromCharCode(55296 | s >> 10, 56320 | s & 1023)) : r & 1 ? e += String.fromCharCode((s & 31) << 6 | t[n++] & 63) : e += String.fromCharCode((s & 15) << 12 | (t[n++] & 63) << 6 | t[n++] & 63) : e += String.fromCharCode(s);
  }
};
function Ur(t, e) {
  if (e) {
    for (var n = "", s = 0; s < t.length; s += 16384)
      n += String.fromCharCode.apply(null, t.subarray(s, s + 16384));
    return n;
  } else {
    if (Dt)
      return Dt.decode(t);
    var r = Br(t), o = r.s, n = r.r;
    return n.length && Fe(8), o;
  }
}
var $r = function(t, e) {
  return e + 30 + Ye(t, e + 26) + Ye(t, e + 28);
}, jr = function(t, e, n) {
  var s = Ye(t, e + 28), r = Ye(t, e + 30), o = Ur(t.subarray(e + 46, e + 46 + s), !(Ye(t, e + 8) & 2048)), i = e + 46 + s, u = Pr(t, i, r, n, Ue(t, e + 20), Ue(t, e + 24), Ue(t, e + 42)), v = u[0], y = u[1], m = u[2];
  return [Ye(t, e + 10), v, y, o, i + r + Ye(t, e + 32), m];
}, Pr = function(t, e, n, s, r, o, i) {
  var u = r == 4294967295, v = o == 4294967295, y = i == 4294967295, m = e + n, c = u + v + y;
  if (s && c) {
    for (; e + 4 < m; e += 4 + Ye(t, e + 2))
      if (Ye(t, e) == 1)
        return [
          u ? Ct(t, e + 4 + 8 * v) : r,
          v ? Ct(t, e + 4) : o,
          y ? Ct(t, e + 4 + 8 * (v + u)) : i,
          1
        ];
    s < 2 && Fe(13);
  }
  return [r, o, i, 0];
};
function Xr(t, e) {
  for (var n = {}, s = t.length - 22; Ue(t, s) != 101010256; --s)
    (!s || t.length - s > 65558) && Fe(13);
  var r = Ye(t, s + 8);
  if (!r)
    return {};
  var o = Ue(t, s + 16), i = Ue(t, s - 20) == 117853008;
  if (i) {
    var u = Ue(t, s - 12);
    i = Ue(t, u) == 101075792, i && (r = Ue(t, u + 32), o = Ue(t, u + 48));
  }
  for (var v = e && e.filter, y = 0; y < r; ++y) {
    var m = jr(t, o, i), c = m[0], h = m[1], f = m[2], l = m[3], d = m[4], p = m[5], b = $r(t, p);
    o = d, (!v || v({
      name: l,
      size: h,
      originalSize: f,
      compression: c
    })) && (c ? c == 8 ? n[l] = _r(t.subarray(b, b + h), { out: new ke(f) }) : Fe(14, "unknown compression type " + c) : n[l] = Jt(t, b, b + h));
  }
  return n;
}
const Mn = 200, An = 64 * 1024 * 1024, En = new TextDecoder("utf-8", { fatal: !0 });
function Zn(t) {
  if (!t || t.startsWith("/") || /^[A-Za-z]:/.test(t) || t.includes("\\") || t.includes("\0") || t.split("/").includes(".."))
    throw new Error(`ZIP entry ${JSON.stringify(t)}: path must be relative, without .. or backslashes`);
}
function Yr(t) {
  const e = new DataView(t.buffer, t.byteOffset, t.byteLength), n = (h = "(archive)") => {
    throw new Error(`ZIP entry ${JSON.stringify(h)}: invalid or truncated ZIP`);
  }, s = (h) => h >= 0 && h + 2 <= t.length ? e.getUint16(h, !0) : n(), r = (h) => h >= 0 && h + 4 <= t.length ? e.getUint32(h, !0) : n();
  let o = t.length - 22;
  for (; o >= Math.max(0, t.length - 65557) && !(r(o) === 101010256 && o + 22 + s(o + 20) === t.length); o--)
    ;
  (o < 0 || o < t.length - 65557) && n(), (s(o + 4) || s(o + 6) || s(o + 8) !== s(o + 10)) && n();
  const i = s(o + 10), u = r(o + 16), v = u + r(o + 12);
  v !== o && n();
  const y = [], m = /* @__PURE__ */ new Set();
  let c = u;
  for (let h = 0; h < i; h++) {
    (c + 46 > v || r(c) !== 33639248) && n();
    const f = s(c + 28), l = c + 46 + f + s(c + 30) + s(c + 32);
    l > v && n();
    let d;
    try {
      d = En.decode(t.subarray(c + 46, c + 46 + f));
    } catch {
      throw new Error("ZIP entry (invalid UTF-8 name): invalid filename");
    }
    if (Zn(d), h >= Mn) throw new Error(`ZIP entry ${JSON.stringify(d)}: more than ${Mn} entries`);
    if (m.has(d)) throw new Error(`ZIP entry ${JSON.stringify(d)}: duplicate entry`);
    m.add(d);
    const p = r(c + 24), b = r(c + 20), a = r(c + 42);
    if (p > An || b > An) throw new Error(`ZIP entry ${JSON.stringify(d)}: exceeds 64 MB`);
    if (s(c + 10) !== 0) throw new Error(`ZIP entry ${JSON.stringify(d)}: expected stored compression (method 0)`);
    if (s(c + 8) & 1) throw new Error(`ZIP entry ${JSON.stringify(d)}: encrypted entries are not supported`);
    (b !== p || a + 30 > u || r(a) !== 67324752) && n(d);
    const g = a + 30 + s(a + 26) + s(a + 28);
    (g + p > u || s(a + 8) !== 0 || s(a + 6) !== s(c + 8)) && n(d);
    let M;
    try {
      M = En.decode(t.subarray(a + 30, a + 30 + s(a + 26)));
    } catch {
      n(d);
    }
    M !== d && n(d), y.push({ name: d, offset: a, start: g, size: p, central: c }), c = l;
  }
  return c !== v && n(), { files: y };
}
function Cr(t) {
  const e = t instanceof Uint8Array ? t : new Uint8Array(t), n = Yr(e), s = Xr(e, { filter: (o) => o.name !== "__proto__" }), r = /* @__PURE__ */ Object.create(null);
  for (const o of n.files) {
    const i = o.name === "__proto__" ? e.slice(o.start, o.start + o.size) : s[o.name];
    if (!(i instanceof Uint8Array) || i.length !== o.size) throw new Error(`ZIP entry ${JSON.stringify(o.name)}: invalid size`);
    r[o.name] = i;
  }
  return r;
}
const zr = (t) => JSON.parse(new TextDecoder("utf-8", { fatal: !0 }).decode(t));
function qe(t, e) {
  try {
    return zr(t);
  } catch {
    throw new Error(`${e}: invalid UTF-8 JSON`);
  }
}
function Hn(t, e, n, s) {
  return [
    "layers.json",
    "base.png",
    "hairmask.png",
    ...s?.cloth?.length ? ["base_cloth.png"] : [],
    ...Object.keys(t?.layers ?? {}).map((r) => `${r}.png`),
    ...e ? ["sprites/sprites.json", ...Object.keys(e.layers ?? {}).map((r) => `sprites/${r}.png`)] : [],
    // malformed entries are left to validateAvatarFiles, which reports them
    ...n ? ["overlays/overlays.json", ...(Array.isArray(n.overlays) ? n.overlays : []).flatMap((r) => typeof r?.file == "string" ? [`overlays/${r.file}`] : [])] : []
  ];
}
function Wn(t) {
  const e = vr(t);
  if (e.length) throw new Error(e.join(`
`));
}
function Gn(t) {
  return !!t && typeof t == "object" && "manifest" in t && "rig" in t && "assets" in t && "release" in t;
}
function zt(t) {
  const e = Cr(t);
  if (!Object.hasOwn(e, "avatar.json")) throw new Error("avatar.json: missing file in .mavatar archive");
  Wn(e);
  const n = gt(qe(e["avatar.json"], "avatar.json")), s = Vt(qe(e["rig.json"], "rig.json")), r = e["built/overlays/overlays.json"] ? qe(e["built/overlays/overlays.json"], "built/overlays/overlays.json") : void 0, o = Hn(
    qe(e["built/layers.json"], "built/layers.json"),
    e["built/sprites/sprites.json"] ? qe(e["built/sprites/sprites.json"], "built/sprites/sprites.json") : void 0,
    r,
    s
  ), i = {}, u = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
  let y = !1;
  function m(h) {
    if (y) throw new Error("Avatar package has been released");
    const f = u.get(h);
    if (!f) throw new Error(`Missing project asset: ${h}`);
    return f;
  }
  for (const h of new Set(o))
    u.set(h, e[`built/${h}`]), Object.defineProperty(i, h, {
      enumerable: !0,
      configurable: !0,
      get() {
        const f = v.get(h);
        if (f) return f;
        const l = h.endsWith(".json") ? "application/json" : "image/png", d = URL.createObjectURL(new Blob([new Uint8Array(m(h))], { type: l }));
        return v.set(h, d), d;
      }
    });
  ts(i, {
    has: (h) => u.has(h),
    readBytes: m,
    readJson: (h) => qe(m(h), h)
  });
  function c() {
    if (!y) {
      y = !0, u.clear();
      for (const h of v.values()) URL.revokeObjectURL(h);
      v.clear();
    }
  }
  return { manifest: n, rig: s, assets: i, release: c };
}
async function Ir(t, e = {}) {
  if (Gn(t)) return t;
  if (t instanceof Blob) return zt(await t.arrayBuffer());
  if (t instanceof ArrayBuffer || t instanceof Uint8Array) return zt(t);
  const n = new URL(t, typeof location > "u" ? void 0 : location.href);
  if (/\.mavatar$/i.test(n.pathname)) {
    const p = await fetch(n);
    if (!p.ok) throw new Error(`.mavatar: could not load (${p.status})`);
    return zt(await p.arrayBuffer());
  }
  n.pathname.endsWith("/") || (n.pathname += "/");
  const s = (p) => {
    const b = new URL(n);
    return b.pathname += p.split("/").map(encodeURIComponent).join("/"), e.version !== void 0 && b.searchParams.set("v", String(e.version)), b.href;
  }, r = {};
  async function o(p, b = !1) {
    const a = await fetch(s(p));
    if (b && (a.status === 404 || a.ok && a.headers.get("content-type")?.includes("text/html"))) return;
    if (!a.ok) throw new Error(`${p}: could not load (${a.status})`);
    const g = new Uint8Array(await a.arrayBuffer());
    return r[p] = g, qe(g, p);
  }
  const i = e.rigFile ?? "rig.json";
  Zn(i);
  const [u, v, y, m, c] = await Promise.all([
    o(i),
    o("built/layers.json"),
    o("avatar.json", !0),
    o("built/sprites/sprites.json", !0),
    o("built/overlays/overlays.json", !0)
  ]);
  Array.isArray(u?.eyes) && Array.isArray(v?.eyes) && (u.eyes = u.eyes.map((p, b) => {
    if (!p || typeof p != "object") return p;
    const a = { ...p };
    for (const g of ["x0", "x1", "top", "bot"]) a[g] === void 0 && (a[g] = v.eyes[b]?.[g]);
    return a;
  })), r["rig.json"] = new TextEncoder().encode(JSON.stringify(u));
  const h = Hn(v, m, c, u);
  for (const p of h) p.endsWith(".png") && (r[`built/${p}`] = { size: 1 });
  Wn(r);
  const f = Vt(u), l = Object.fromEntries(h.map((p) => [p, s(`built/${p}`)])), d = decodeURIComponent(n.pathname.split("/").filter(Boolean).at(-1) ?? "Avatar");
  return { manifest: y === void 0 ? br(d) : gt(y), rig: f, assets: l, release() {
  } };
}
async function Nr(t, e, n = {}) {
  const s = !Gn(e), r = await Ir(e);
  try {
    const o = n.lipSync === void 0 ? r.manifest.lipSync : { ...r.manifest.lipSync, ...Zt(n.lipSync) }, i = n.expressions === void 0 ? r.manifest.expressions : ir(r.manifest.expressions, qt(n.expressions)), u = await dr(t, {
      ...n,
      ...o === void 0 ? {} : { lipSync: o },
      ...i === void 0 ? {} : { expressions: i },
      customExpressions: n.customExpressions ?? r.manifest.customExpressions,
      rig: r.rig,
      assets: r.assets
    }), v = u.destroy.bind(u);
    let y = !1;
    return Object.assign(u, { package: r, destroy() {
      if (!y) {
        y = !0;
        try {
          v();
        } finally {
          s && r.release();
        }
      }
    } });
  } catch (o) {
    throw s && r.release(), o;
  }
}
const Dr = "https://shinshin86.github.io/mesh-avatar-studio/miko.mavatar", Vr = ["happy", "sad", "angry", "surprised", "relaxed", "neutral"];
function qn(t) {
  return t === null || t === "" ? "neutral" : pr.includes(t) ? t : void 0;
}
function Zr(t, e) {
  return qn(t) ?? e.find((n) => n.id === t)?.id;
}
function Hr(t) {
  return t === null || t === "" ? null : Vr.includes(t) ? t : void 0;
}
function Sn(t) {
  return t === null || t === "" ? "contain" : t === "contain" || t === "cover" ? t : void 0;
}
function Wr(t) {
  return t ? t.split(/\s+/).filter(Boolean) : [];
}
function Gr(t, e) {
  return Math.min(0.05, Math.max(1e-3, (t - e) / 1e3));
}
class qr {
  promise;
  #e;
  #t;
  #n = !0;
  /** Call when a load starts. */
  start() {
    this.#n && (this.#n = !1, this.promise = new Promise((e, n) => {
      this.#e = e, this.#t = n;
    }), this.promise.catch(() => {
    }));
  }
  resolve(e) {
    this.#n || (this.#n = !0, this.#e(e));
  }
  reject(e) {
    this.#n || (this.#n = !0, this.#t(e));
  }
}
const Jr = 4e3, Kr = 1e-3, Qr = ["nod", "giggle", "tilt", "surprise"];
function eo(t, e, n) {
  const s = Math.max(160, Math.max(n.width, n.height) * 0.5), r = (o) => Math.max(-1, Math.min(1, o));
  return {
    x: r((t - n.left - n.width * 0.5) / s),
    y: r((n.top + n.height * 0.5 - e) / s)
  };
}
function to(t, e) {
  return t !== "touch" && !e;
}
class no {
  #e = null;
  #t = { x: 0, y: 0 };
  #n = 0;
  #r = 0;
  #s = 0;
  #o = !1;
  move(e, n) {
    this.#t = e, this.#e = n;
  }
  release() {
    this.#e = null;
  }
  /** Clears the override only if tracking previously supplied parameters. */
  reset() {
    if (this.release(), this.#n = 0, this.#r = 0, this.#s = 0, this.#o)
      return this.#o = !1, "clear";
  }
  step(e, n) {
    if (this.#e === null && this.#s === 0) return;
    this.#e !== null && e - this.#e >= Jr && this.release();
    const s = 1 - Math.exp(-n * 9);
    return this.#n += (this.#t.x - this.#n) * s, this.#r += (this.#t.y - this.#r) * s, this.#s += ((this.#e === null ? 0 : 1) - this.#s) * s, this.#s <= Kr ? this.#e === null ? this.reset() : void 0 : (this.#o = !0, {
      parameters: {
        angleX: this.#n * 12,
        angleY: this.#r * 8,
        gazeX: this.#n * 0.7,
        gazeY: this.#r * 0.55
      },
      weight: this.#s
    });
  }
}
function so(t, e) {
  const n = Qr.filter((r) => t.some((o) => o.id === r));
  if (!n.length) return null;
  const s = e === null ? -1 : n.indexOf(e);
  return n[(s + 1) % n.length];
}
const ro = `
:host { display: block; position: relative; aspect-ratio: 1 / 1; }
:host([hidden]) { display: none; }
canvas { display: block; width: 100%; height: 100%; }
:host([interactive]) canvas { cursor: pointer; }
`, On = "(prefers-reduced-motion: reduce)", oo = typeof HTMLElement > "u" ? class {
} : HTMLElement;
class ao extends oo {
  static observedAttributes = [
    "src",
    "fit",
    "expression",
    "emotion",
    "paused",
    "no-idle",
    "label",
    "overlays",
    "follow-pointer",
    "interactive",
    "hidden"
  ];
  #e;
  #t = null;
  #n = new qr();
  #r = 0;
  #s = !1;
  #o = null;
  #d;
  #a = 0;
  #g = 0;
  #S = !0;
  #y = null;
  #b = null;
  #f = null;
  #O = !1;
  #h = null;
  #m = {};
  #T = /* @__PURE__ */ new Set();
  #c = new no();
  #i = null;
  #u;
  #v = null;
  constructor() {
    super();
    const e = this.attachShadow({ mode: "open" }), n = document.createElement("style");
    n.textContent = ro, this.#e = document.createElement("canvas"), this.#e.setAttribute("role", "img"), this.#e.setAttribute("aria-label", "Avatar"), e.append(n, this.#e), this.#n.start(), this.#e.addEventListener("webglcontextlost", (s) => {
      s.preventDefault(), this.#p();
    }), this.#e.addEventListener("webglcontextrestored", () => this.#w());
  }
  /** The loaded runtime avatar, or null while loading. Every `mesh-avatar` method is available on it. */
  get avatar() {
    return this.#t;
  }
  /** Resolves with the avatar once the current source has loaded. */
  get ready() {
    return this.#n.promise;
  }
  /** Loads a file, archive or URL without changing `src`. A changed `src` replaces this source. */
  load(e) {
    return this.#o = null, this.#d = e, this.#w(), this.ready;
  }
  get src() {
    return this.getAttribute("src") ?? "";
  }
  set src(e) {
    this.setAttribute("src", e);
  }
  get fit() {
    return Sn(this.getAttribute("fit")) ?? "contain";
  }
  set fit(e) {
    this.setAttribute("fit", e);
  }
  get expression() {
    return this.getAttribute("expression") ?? "neutral";
  }
  set expression(e) {
    this.setAttribute("expression", e);
  }
  get emotion() {
    return this.getAttribute("emotion");
  }
  set emotion(e) {
    e === null ? this.removeAttribute("emotion") : this.setAttribute("emotion", e);
  }
  get paused() {
    return this.hasAttribute("paused");
  }
  set paused(e) {
    this.toggleAttribute("paused", e);
  }
  get followPointer() {
    return this.hasAttribute("follow-pointer");
  }
  set followPointer(e) {
    this.toggleAttribute("follow-pointer", e);
  }
  get interactive() {
    return this.hasAttribute("interactive");
  }
  set interactive(e) {
    this.toggleAttribute("interactive", e);
  }
  /** Overlay layers to show, such as glasses (the avatar's built/overlays). Kept across loads. */
  get overlays() {
    return Wr(this.getAttribute("overlays"));
  }
  set overlays(e) {
    e.length ? this.setAttribute("overlays", e.join(" ")) : this.removeAttribute("overlays");
  }
  /** Mouth opening from the voice loudness, 0 to 1. Kept until the avatar loads. */
  setVoiceLevel(e) {
    this.#b = e, this.#t?.setVoiceLevel(e);
  }
  /** Supplies a vowel hint. Null switches back to loudness-only mouth shapes. */
  setVoiceVowel(e, n) {
    e !== null && e !== "a" && e !== "i" && e !== "u" && e !== "e" && e !== "o" || (this.#f = e === null ? null : { vowel: e, confidence: n }, this.#t?.setVoiceVowel(e, n));
  }
  /** Drives lip sync from audio, including across avatar loads. */
  connectAudio(e, n) {
    this.#h?.disconnect();
    const s = yr({
      setSpeaking: (o) => {
        this.#O = o, this.#t?.setSpeaking(o);
      },
      setVoiceLevel: (o) => this.setVoiceLevel(o),
      setVoiceVowel: (o, i) => this.setVoiceVowel(o, i)
    }, e, n), r = {
      ...s,
      disconnect: () => {
        this.#h === r && (this.#h = null), s.disconnect();
      }
    };
    return this.#h = r;
  }
  /** Explicit mouth-movement overrides, retained across loads. Assignment is a partial update. */
  get lipSync() {
    return { ...this.#m };
  }
  set lipSync(e) {
    this.setLipSync(e);
  }
  /** Partial overrides of the avatar's saved mouth-movement settings, retained across loads. */
  setLipSync(e) {
    const n = gt({ format: "mesh-avatar", version: 1, name: "Avatar", lipSync: e }).lipSync;
    this.#t?.setLipSync(n), this.#m = { ...this.#m, ...n };
  }
  /** Moves the mouth to Japanese text without audio. Waits for the avatar to load. */
  async speak(e, n) {
    (await this.ready).speakKana(e, n);
  }
  /** Plays a motion by id (see `avatar.motions`). Waits for the avatar to load. */
  async play(e) {
    (await this.ready).play(e);
  }
  connectedCallback() {
    this.#y ??= new IntersectionObserver((e) => {
      this.#S = e.at(-1)?.isIntersecting ?? !0, this.#l();
    }), this.#y.observe(this), document.addEventListener("visibilitychange", this.#l), !this.#t && !this.#s ? this.#F() : this.#l();
  }
  disconnectedCallback() {
    this.#y?.disconnect(), document.removeEventListener("visibilitychange", this.#l), this.#p(), queueMicrotask(() => {
      this.isConnected || (this.#h?.disconnect(), this.#k());
    });
  }
  attributeChangedCallback(e, n, s) {
    if (n !== s) {
      if (e === "src" || e === "fit")
        e === "src" && (this.#d = void 0), e === "fit" && Sn(s) === void 0 && this.#E(e, s), this.isConnected && this.#F();
      else if (e === "label")
        this.#e.setAttribute("aria-label", s || "Avatar");
      else if (e === "paused")
        this.#l();
      else if (e === "follow-pointer" || e === "hidden")
        this.#x();
      else if (e === "interactive")
        this.#$();
      else if (this.#t) {
        if (e === "expression" && this.#o && !qn(s)) return;
        this.#L(this.#t, e);
      }
    }
  }
  #L(e, n) {
    if (n === "expression") {
      const s = Zr(this.getAttribute("expression"), e.expressions);
      s ? e.setExpression(s) : this.#E(n, this.getAttribute(n));
    } else if (n === "emotion") {
      const s = Hr(this.getAttribute("emotion"));
      s !== void 0 ? e.setEmotion(s) : this.#E(n, this.getAttribute(n));
    } else n === "no-idle" ? e.setAutoIdle(!this.hasAttribute("no-idle")) : n === "overlays" && e.setOverlays(this.overlays);
  }
  #F() {
    if (this.#n.start(), this.#o) return;
    const e = this.#o = {};
    queueMicrotask(() => {
      this.#o === e && (this.#o = null, this.isConnected && this.#w());
    });
  }
  async #w(e = this.#d ?? (this.getAttribute("src") || Dr)) {
    const n = ++this.#r;
    this.#k(!1), this.#s = !0, this.#n.start();
    try {
      const s = await Nr(this.#e, e, { manual: !0, fit: this.fit });
      if (n !== this.#r) {
        s.destroy();
        return;
      }
      this.#s = !1, this.#t = s;
      for (const r of ["expression", "emotion", "no-idle", "overlays"])
        (r !== "emotion" || this.hasAttribute(r)) && this.#L(s, r);
      this.#O && s.setSpeaking(!0), this.#b !== null && s.setVoiceLevel(this.#b), this.#f && s.setVoiceVowel(this.#f.vowel, this.#f.confidence), s.setLipSync(this.#m), window.matchMedia?.(On).matches && s.setSwayGain(0.5), s.onMotion((r) => this.dispatchEvent(new CustomEvent("motion", { detail: { id: r } }))), s.advance(0), this.#n.resolve(s), this.dispatchEvent(new CustomEvent("load", { detail: { avatar: s } })), this.#l();
    } catch (s) {
      if (n !== this.#r) return;
      this.#s = !1, this.#n.reject(s), this.dispatchEvent(new CustomEvent("error", { detail: { error: s } }));
    }
  }
  /** Destroys the avatar. Without `cancel = false` it also abandons a load in progress. */
  #k(e = !0) {
    e && (this.#r++, this.#s = !1), this.#p(), this.#t?.destroy(), this.#t = null, this.#v = null;
  }
  #l = () => {
    const e = this.#t && this.isConnected && this.#S && !document.hidden && !this.paused;
    e && !this.#a ? (this.#g = performance.now(), this.#a = requestAnimationFrame(this.#_), this.#x()) : e || this.#p();
  };
  #_ = (e) => {
    const n = this.#a, s = Gr(e, this.#g);
    if (this.#g = e, this.#i) {
      const r = this.#u?.matches ? this.#c.reset() : this.#c.step(e, s);
      r === "clear" ? this.#t?.setParameters({}) : r && this.#t?.setParameters(r.parameters, r.weight);
    }
    this.#t?.advance(s, 1 / s), this.#a === n && (this.#a = requestAnimationFrame(this.#_));
  };
  #p() {
    cancelAnimationFrame(this.#a), this.#a = 0, this.#x();
  }
  #x() {
    if (!this.#a || this.hidden || !this.followPointer) {
      this.#i?.abort(), this.#i = null, this.#u = void 0, this.#R();
      return;
    }
    if (this.#i) return;
    this.#i = new AbortController();
    const { signal: e } = this.#i;
    this.#u = window.matchMedia?.(On), this.#u?.addEventListener?.("change", (n) => {
      n.matches && this.#R();
    }, { signal: e }), window.addEventListener("pointermove", this.#U, { signal: e, capture: !0, passive: !0 }), window.addEventListener("pointercancel", this.#M, { signal: e, capture: !0 }), window.addEventListener("blur", this.#M, { signal: e }), document.addEventListener("mouseleave", this.#M, { signal: e });
  }
  #U = (e) => {
    to(e.pointerType, this.#u?.matches ?? !1) && this.#c.move(eo(e.clientX, e.clientY, this.getBoundingClientRect()), performance.now());
  };
  #M = () => {
    this.#c.release();
  };
  #R() {
    this.#c.reset() === "clear" && this.#t?.setParameters({});
  }
  #$() {
    this.#e.setAttribute("role", this.interactive ? "button" : "img"), this.interactive ? (this.#e.tabIndex = 0, this.#e.addEventListener("click", this.#A), this.#e.addEventListener("keydown", this.#B)) : (this.#e.removeAttribute("tabindex"), this.#e.removeEventListener("click", this.#A), this.#e.removeEventListener("keydown", this.#B));
  }
  #B = (e) => {
    e.defaultPrevented || e.key !== "Enter" && e.key !== " " || (e.preventDefault(), e.repeat || this.#A());
  };
  #A = () => {
    const e = this.#t;
    if (!e || !this.isConnected || this.paused) return;
    const n = this.#v = so(e.motions, this.#v);
    this.dispatchEvent(new CustomEvent("interact", {
      detail: { motion: n, avatar: e },
      bubbles: !0,
      composed: !0,
      cancelable: !0
    })) && n !== null && this.#t === e && this.isConnected && e.play(n);
  };
  #E(e, n) {
    const s = `${e}=${n}`;
    this.#T.has(s) || (this.#T.add(s), console.warn(`<mesh-avatar> ignores ${e}="${n}".`));
  }
}
typeof customElements < "u" && !customElements.get("mesh-avatar") && customElements.define("mesh-avatar", ao);
export {
  Dr as DEFAULT_SRC,
  Vr as EMOTIONS,
  ao as MeshAvatarElement
};
