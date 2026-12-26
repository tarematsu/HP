// src/math.ts
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(x) {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

// src/parameter-store.ts
var ParameterStore = class {
  params = /* @__PURE__ */ new Map();
  values = /* @__PURE__ */ new Map();
  /**
   * Resting value per id: the declared default clamped into range, resolved
   * ONCE here so `reset()` is a straight copy and a malformed descriptor is
   * reported once rather than on every reset.
   */
  defaults = /* @__PURE__ */ new Map();
  constructor(parameters) {
    for (const param of parameters) {
      this.params.set(param.id, param);
      if (!Number.isFinite(param.default)) {
        console.error(
          `Iki: parameter "${param.id}" has a non-finite default; resting at the neutral in-range value instead`
        );
      }
      const base = Number.isFinite(param.default) ? param.default : 0;
      this.defaults.set(param.id, clamp(base, param.min, param.max));
    }
    for (const [id, value] of this.defaults) this.values.set(id, value);
  }
  /**
   * Set a parameter's value, clamped to its range. Unknown ids are ignored, as
   * are non-finite values: this is the boundary a host drives with live signals,
   * and `clamp` cannot filter NaN (`Math.max(min, Math.min(max, NaN))` is NaN),
   * so one bad lip-sync/gaze frame would otherwise poison every binding that
   * reads the parameter. A dropped write holds the last good pose.
   */
  set(id, value) {
    const param = this.params.get(id);
    if (!param) return;
    if (!Number.isFinite(value)) return;
    this.values.set(id, clamp(value, param.min, param.max));
  }
  /** Current value, or 0 if the id is unknown. */
  get(id) {
    return this.values.get(id) ?? 0;
  }
  /** Position of a parameter within its range, 0..1. */
  normalized(id) {
    const param = this.params.get(id);
    if (!param || param.max === param.min) return 0;
    return (this.get(id) - param.min) / (param.max - param.min);
  }
  /** Reset every parameter to its resting value (see `defaults`). */
  reset() {
    for (const [id, value] of this.defaults) this.values.set(id, value);
  }
  list() {
    return [...this.params.values()];
  }
};

// src/affine.ts
function translate(tx, ty) {
  return [1, 0, 0, 1, tx, ty];
}
function scale(sx, sy) {
  return [sx, 0, 0, sy, 0, 0];
}
function rotate(degrees) {
  const r = degrees * Math.PI / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}
function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5]
  ];
}
function toMat3(a) {
  return new Float32Array([a[0], a[1], 0, a[2], a[3], 0, a[4], a[5], 1]);
}

// src/warp.ts
function accumulateKeyformOffsets(keyforms, value, out) {
  const ks = keyforms;
  if (value <= ks[0].value) {
    const { offsets } = ks[0];
    for (let i = 0; i < offsets.length; i++) {
      out[i] += offsets[i];
    }
  } else if (value >= ks[ks.length - 1].value) {
    const { offsets } = ks[ks.length - 1];
    for (let i = 0; i < offsets.length; i++) {
      out[i] += offsets[i];
    }
  } else {
    let lo = ks[0];
    let hi = ks[1];
    for (let k = 1; k < ks.length - 1; k++) {
      if (ks[k].value <= value) {
        lo = ks[k];
        hi = ks[k + 1];
      }
    }
    const t = (value - lo.value) / (hi.value - lo.value);
    const loOff = lo.offsets;
    const hiOff = hi.offsets;
    for (let i = 0; i < loOff.length; i++) {
      out[i] += loOff[i] + (hiOff[i] - loOff[i]) * t;
    }
  }
}
function accumulate2DKeyformOffsets(valuesX, valuesY, keyforms2d, vx, vy, out) {
  const lastX = valuesX.length - 1;
  const lastY = valuesY.length - 1;
  let ix;
  let tx;
  if (vx <= valuesX[0]) {
    ix = 0;
    tx = 0;
  } else if (vx >= valuesX[lastX]) {
    ix = lastX - 1;
    tx = 1;
  } else {
    ix = 0;
    for (let k = 0; k < lastX - 1; k++) {
      if (valuesX[k + 1] <= vx) ix = k + 1;
    }
    tx = (vx - valuesX[ix]) / (valuesX[ix + 1] - valuesX[ix]);
  }
  let iy;
  let ty;
  if (vy <= valuesY[0]) {
    iy = 0;
    ty = 0;
  } else if (vy >= valuesY[lastY]) {
    iy = lastY - 1;
    ty = 1;
  } else {
    iy = 0;
    for (let k = 0; k < lastY - 1; k++) {
      if (valuesY[k + 1] <= vy) iy = k + 1;
    }
    ty = (vy - valuesY[iy]) / (valuesY[iy + 1] - valuesY[iy]);
  }
  const W = valuesX.length;
  const c00 = keyforms2d[iy * W + ix];
  const c10 = keyforms2d[iy * W + ix + 1];
  const c01 = keyforms2d[(iy + 1) * W + ix];
  const c11 = keyforms2d[(iy + 1) * W + ix + 1];
  const o00 = c00.offsets;
  const o10 = c10.offsets;
  const o01 = c01.offsets;
  const o11 = c11.offsets;
  for (let n = 0; n < o00.length; n++) {
    const top = o00[n] + (o10[n] - o00[n]) * tx;
    const bot = o01[n] + (o11[n] - o01[n]) * tx;
    out[n] += top + (bot - top) * ty;
  }
}
function applyWarps(rest, warps, params, out) {
  out.set(rest);
  if (!warps || warps.length === 0) return;
  for (const warp of warps) {
    accumulateKeyformOffsets(warp.keyforms, params.get(warp.parameter), out);
  }
}
function applyPartKeyforms(rest, warps, warp2d, params, out) {
  applyWarps(rest, warps, params, out);
  if (warp2d === void 0) return;
  accumulate2DKeyformOffsets(
    warp2d.valuesX,
    warp2d.valuesY,
    warp2d.keyforms2d,
    params.get(warp2d.parameter),
    params.get(warp2d.parameterY),
    out
  );
}

// src/warp-grid.ts
function deformWarpGrid(d, params) {
  const points = Float32Array.from(d.grid.points);
  for (const warp of d.warps ?? []) {
    accumulateKeyformOffsets(warp.keyforms, params.get(warp.parameter), points);
  }
  if (d.warp2d !== void 0) {
    accumulate2DKeyformOffsets(
      d.warp2d.valuesX,
      d.warp2d.valuesY,
      d.warp2d.keyforms2d,
      params.get(d.warp2d.parameter),
      params.get(d.warp2d.parameterY),
      points
    );
  }
  return points;
}
function transformGridPoints(points, affine, out = new Float32Array(points.length)) {
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    out[i] = affine[0] * x + affine[2] * y + affine[4];
    out[i + 1] = affine[1] * x + affine[3] * y + affine[5];
  }
  return out;
}
function bindPointToRestGrid(x, y, restGrid) {
  const { cols, rows, points } = restGrid;
  const stride = cols + 1;
  let col = cols - 1;
  for (let c = 0; c < cols; c++) {
    const xRight2 = points[(c + 1) * 2];
    if (x < xRight2) {
      col = c;
      break;
    }
  }
  const xLeft = points[col * 2];
  const xRight = points[(col + 1) * 2];
  const s = clamp((x - xLeft) / (xRight - xLeft), 0, 1);
  let row = rows - 1;
  for (let r = 0; r < rows; r++) {
    const yBottom2 = points[(r + 1) * stride * 2 + 1];
    if (y > yBottom2) {
      row = r;
      break;
    }
  }
  const yTop = points[row * stride * 2 + 1];
  const yBottom = points[(row + 1) * stride * 2 + 1];
  const t = clamp((yTop - y) / (yTop - yBottom), 0, 1);
  return { cell: row * cols + col, s, t };
}
function applyWarpToChild(localVerts, partAffine, restGrid, deformedGrid, out) {
  const n = localVerts.length / 2;
  for (let v = 0; v < n; v++) {
    const lx = localVerts[v * 2];
    const ly = localVerts[v * 2 + 1];
    const mx = partAffine[0] * lx + partAffine[2] * ly + partAffine[4];
    const my = partAffine[1] * lx + partAffine[3] * ly + partAffine[5];
    const binding = bindPointToRestGrid(mx, my, restGrid);
    const [sx, sy] = sampleWarpGrid(deformedGrid, binding);
    out[v * 2] = sx;
    out[v * 2 + 1] = sy;
  }
}
function sampleWarpGrid(grid, binding) {
  const { cols, points } = grid;
  const stride = cols + 1;
  const row = Math.floor(binding.cell / cols);
  const col = binding.cell % cols;
  const { s, t } = binding;
  const i00 = (row * stride + col) * 2;
  const i10 = (row * stride + col + 1) * 2;
  const i01 = ((row + 1) * stride + col) * 2;
  const i11 = ((row + 1) * stride + col + 1) * 2;
  const topX = points[i00] + (points[i10] - points[i00]) * s;
  const topY = points[i00 + 1] + (points[i10 + 1] - points[i00 + 1]) * s;
  const botX = points[i01] + (points[i11] - points[i01]) * s;
  const botY = points[i01 + 1] + (points[i11 + 1] - points[i01 + 1]) * s;
  return [topX + (botX - topX) * t, topY + (botY - topY) * t];
}
function warpRigidFrame(pivot, restGrid, localPoints) {
  const { cols, rows } = restGrid;
  const binding = bindPointToRestGrid(pivot.x, pivot.y, restGrid);
  const [px, py] = sampleWarpGrid({ cols, rows, points: localPoints }, binding);
  const stride = cols + 1;
  const row = Math.floor(binding.cell / cols);
  const col = binding.cell % cols;
  const { s, t } = binding;
  const i00 = (row * stride + col) * 2;
  const i10 = (row * stride + col + 1) * 2;
  const i01 = ((row + 1) * stride + col) * 2;
  const i11 = ((row + 1) * stride + col + 1) * 2;
  const rest = restGrid.points;
  const cellWidth = rest[(col + 1) * 2] - rest[col * 2];
  const cellHeight = rest[row * stride * 2 + 1] - rest[(row + 1) * stride * 2 + 1];
  const q = localPoints;
  const exX = lerp(q[i10] - q[i00], q[i11] - q[i01], t) / cellWidth;
  const exY = lerp(q[i10 + 1] - q[i00 + 1], q[i11 + 1] - q[i01 + 1], t) / cellWidth;
  const eyX = -lerp(q[i01] - q[i00], q[i11] - q[i10], s) / cellHeight;
  const eyY = -lerp(q[i01 + 1] - q[i00 + 1], q[i11 + 1] - q[i10 + 1], s) / cellHeight;
  const theta = Math.atan2(exY - eyX, exX + eyY);
  const c = Math.cos(theta);
  const sn = Math.sin(theta);
  return [
    c,
    sn,
    -sn,
    c,
    px - (c * pivot.x - sn * pivot.y),
    py - (sn * pivot.x + c * pivot.y)
  ];
}

// src/deform.ts
var IDENTITY_TRANSFORM = {
  x: 0,
  y: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1
};
function evaluateTransform(transform, bindings, params) {
  const base = transform ?? IDENTITY_TRANSFORM;
  const result = {
    x: base.x,
    y: base.y,
    rotation: base.rotation ?? 0,
    scaleX: base.scaleX ?? 1,
    scaleY: base.scaleY ?? 1,
    opacity: base.opacity ?? 1
  };
  for (const binding of bindings ?? []) {
    const t = params.normalized(binding.parameter);
    const value = binding.from + (binding.to - binding.from) * t;
    switch (binding.channel) {
      case "translateX":
        result.x += value;
        break;
      case "translateY":
        result.y += value;
        break;
      case "rotate":
        result.rotation += value;
        break;
      case "scaleX":
        result.scaleX += value;
        break;
      case "scaleY":
        result.scaleY += value;
        break;
      case "opacity":
        result.opacity *= value;
        break;
    }
  }
  return result;
}
function deformerLocalMatrix(d, params) {
  const t = evaluateTransform(d.transform, d.bindings, params);
  const trs = multiply(
    multiply(translate(t.x, t.y), rotate(t.rotation)),
    scale(t.scaleX, t.scaleY)
  );
  return multiply(
    multiply(translate(d.pivot.x, d.pivot.y), trs),
    translate(-d.pivot.x, -d.pivot.y)
  );
}
function resolveDeformers(deformers, params) {
  const byId = new Map(deformers.map((d) => [d.id, d]));
  const worlds = /* @__PURE__ */ new Map();
  const grids = /* @__PURE__ */ new Map();
  const localWarps = /* @__PURE__ */ new Map();
  function parentOf(d) {
    if (d.parent === void 0) return void 0;
    const parent = byId.get(d.parent);
    if (!parent) {
      throw new Error(
        `unresolved deformer parent "${d.parent}" \u2014 model not validated?`
      );
    }
    return parent;
  }
  function resolveWorld(d) {
    const cached = worlds.get(d.id);
    if (cached) return cached;
    const local = deformerLocalMatrix(d, params);
    const parent = parentOf(d);
    let world;
    if (parent === void 0) {
      world = local;
    } else if (parent.kind === "warp") {
      const warp = resolveWarp(parent);
      const ridden = multiply(
        warpRigidFrame(d.pivot, parent.grid, warp.localGrid),
        local
      );
      world = warp.parentWorld ? multiply(warp.parentWorld, ridden) : ridden;
    } else {
      world = multiply(resolveWorld(parent), local);
    }
    worlds.set(d.id, world);
    return world;
  }
  function resolveWarp(d) {
    const cached = localWarps.get(d.id);
    if (cached) return cached;
    const parent = parentOf(d);
    if (parent?.kind === "warp") {
      throw new Error(
        `warp deformer "${d.id}" hangs from warp "${parent.id}" \u2014 model not validated?`
      );
    }
    const parentWorld = parent && resolveWorld(parent);
    const localGrid = deformWarpGrid(d, params);
    grids.set(d.id, {
      cols: d.grid.cols,
      rows: d.grid.rows,
      points: parentWorld ? transformGridPoints(localGrid, parentWorld) : localGrid
    });
    const resolved = { localGrid, parentWorld };
    localWarps.set(d.id, resolved);
    return resolved;
  }
  for (const d of deformers) {
    if (d.kind === "warp") resolveWarp(d);
    else resolveWorld(d);
  }
  return { worlds, grids };
}

// src/occlusion.ts
function occlusionAmount(occlusion, value) {
  const { stops } = occlusion;
  const first = stops[0];
  if (value <= first.value) return first.amount;
  for (let i = 1; i < stops.length; i++) {
    const hi = stops[i];
    if (value <= hi.value) {
      const lo = stops[i - 1];
      const t = (value - lo.value) / (hi.value - lo.value);
      return lo.amount * (1 - t) + hi.amount * t;
    }
  }
  return stops[stops.length - 1].amount;
}

// src/view.ts
function checkedView(view) {
  const { x, y, width, height } = view;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error(`Iki: setView() needs a finite x and y, got ${x}, ${y}`);
  }
  if (!(Number.isFinite(width) && width > 0)) {
    throw new Error(
      `Iki: setView() needs a positive finite width, got ${width}`
    );
  }
  if (!(Number.isFinite(height) && height > 0)) {
    throw new Error(
      `Iki: setView() needs a positive finite height, got ${height}`
    );
  }
  return { x, y, width, height };
}
function projectView(viewportWidth, viewportHeight, view) {
  const fit = Math.min(
    viewportWidth / view.width,
    viewportHeight / view.height
  );
  return multiply(
    scale(fit * 2 / viewportWidth, fit * 2 / viewportHeight),
    translate(-view.x, -view.y)
  );
}

// src/player.ts
var MASK_ALPHA_CUTOFF = 0.5;
var IkiPlayer = class {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      // The whole pipeline is premultiplied-alpha: textures are uploaded
      // premultiplied, the fragment shader keeps them so, the blend function
      // is ONE / ONE_MINUS_SRC_ALPHA, and the page compositor reads the
      // framebuffer as premultiplied. Straight-alpha (`premultipliedAlpha: false`) cannot
      // be made consistent with SRC_ALPHA-style blending: semi-transparent
      // pixels over a transparent background come out premultiplied anyway
      // and composite too dark.
      premultipliedAlpha: true,
      // Stencil buffer backs clip masks (a part rendered only inside its masks'
      // coverage) and occlusion (a part hidden inside its occluders'). Granted by every modern browser; the load() guard reports if not.
      stencil: true
    });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl;
    this.stencilAvailable = gl.getContextAttributes()?.stencil ?? false;
    this.program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.uMatrix = getUniform(gl, this.program, "u_matrix");
    this.uColor = getUniform(gl, this.program, "u_color");
    this.uUseTexture = getUniform(gl, this.program, "u_useTexture");
    this.uTex = getUniform(gl, this.program, "u_tex");
    this.uUvOffset = getUniform(gl, this.program, "u_uvOffset");
    this.uUvScale = getUniform(gl, this.program, "u_uvScale");
    this.uUseMeshUv = getUniform(gl, this.program, "u_useMeshUv");
    this.uAlphaCutoff = getUniform(gl, this.program, "u_alphaCutoff");
    this.aPos = gl.getAttribLocation(this.program, "a_pos");
    this.aUv = gl.getAttribLocation(this.program, "a_uv");
    this.quad = createUnitQuad(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  canvas;
  gl;
  program;
  quad;
  uMatrix;
  uColor;
  uUseTexture;
  uTex;
  uUvOffset;
  uUvScale;
  uUseMeshUv;
  uAlphaCutoff;
  aPos;
  aUv;
  /** True when the context granted a stencil buffer; clipping and occlusion need it. */
  stencilAvailable;
  model;
  view;
  parts = [];
  params = new ParameterStore([]);
  rafId;
  /** Uploaded textures, index-aligned with `model.textures`; `null` = unusable. */
  textures = [];
  /**
   * Bumped by every `load`, `cancelLoad` and `destroy`; lets a stale async
   * load bail.
   */
  loadGeneration = 0;
  /** True from the moment `load()` is entered until it resolves or throws. */
  loadPending = false;
  /** Latches the un-awaited-load report, so a repeat caller says it once. */
  warnedLoadUnfinished = false;
  destroyed = false;
  /**
   * Engine-internal mesh buffers, keyed by the part's INDEX in `this.parts`
   * (NOT by part id — duplicate ids must not swap buffers).
   */
  partMeshes = /* @__PURE__ */ new Map();
  /**
   * Clip groups resolved once per `load()`: consumer part index (into `this.parts`)
   * → its mask part indices. A part absent from this map is unclipped.
   */
  partClipGroups = /* @__PURE__ */ new Map();
  /**
   * Occlusion resolved once per `load()`: occluded part index → its occluders'
   * part indices and its field. Empty for a model without the field, and then
   * the frame loop does no per-part lookup.
   */
  partOcclusions = /* @__PURE__ */ new Map();
  /**
   * Load a model and reset parameters to their defaults. All textures are
   * decoded and uploaded before the model is swapped in — the swap is atomic,
   * so you never see a partially-textured frame. `start()` may be called any
   * time, but nothing renders until the first `load()` resolves. For an
   * embedded `data:` atlas this is near-instant.
   *
   * Individual texture decode/upload failures are non-fatal: they are logged
   * via `console.error`, the affected parts are skipped, and `load()` still
   * resolves — the returned {@link IkiLoadResult} lists the indices of any
   * textures that failed, so a host can detect and report a partial load. The
   * model is assumed already validated by `@ikijs/format`.
   *
   * Mesh buffer allocation failure IS fatal (unlike per-texture skip) because
   * textures have an `IkiLoadResult.failedTextures` reporting surface and mesh
   * buffers have none — there is no partial-mesh concept in the format.
   *
   * AWAIT THIS before reading {@link getParameters}. The swap happens after
   * texture decoding, so an un-awaited `load()` leaves the parameter store
   * empty for the rest of the tick; `getParameters` reports that case rather
   * than letting a host conclude the model drives nothing.
   */
  async load(model) {
    this.loadPending = true;
    try {
      return await this.adoptModel(model);
    } finally {
      this.loadPending = false;
    }
  }
  /**
   * Supersede any in-flight {@link load} as a newer one would: it resolves
   * `{ superseded: true, failedTextures: [] }` and adopts nothing. The
   * installed model stays and keeps rendering. For a host whose next request
   * failed before it reached `load()` (its fetch errored), which would
   * otherwise let the older load land after it. A no-op with no load pending.
   */
  cancelLoad() {
    ++this.loadGeneration;
  }
  async adoptModel(model) {
    const { gl } = this;
    const generation = ++this.loadGeneration;
    const sources = model.textures ?? [];
    const decoded = await Promise.allSettled(
      sources.map((tex) => decodeTexture(tex.source))
    );
    if (generation !== this.loadGeneration || this.destroyed) {
      for (const result of decoded) {
        if (result.status === "fulfilled" && result.value) result.value.close();
      }
      return { failedTextures: [], superseded: true };
    }
    const maxTextureSizeRaw = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const maxTextureSize = typeof maxTextureSizeRaw === "number" ? maxTextureSizeRaw : void 0;
    if (maxTextureSize === void 0) {
      console.error("Iki: WebGL context lost during load()");
    }
    drainGlErrors(gl);
    const uploaded = decoded.map((result, i) => {
      if (result.status === "rejected") {
        console.error(`Iki: failed to decode textures[${i}]`, result.reason);
        return null;
      }
      const bitmap = result.value;
      if (!bitmap) return null;
      if (maxTextureSize !== void 0 && (bitmap.width > maxTextureSize || bitmap.height > maxTextureSize)) {
        console.error(
          `Iki: textures[${i}] is ${bitmap.width}x${bitmap.height}, over this device's ${maxTextureSize}px limit`
        );
        bitmap.close();
        return null;
      }
      const texture = gl.createTexture();
      if (!texture) {
        bitmap.close();
        console.error(`Iki: failed to allocate GL texture for textures[${i}]`);
        return null;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      drainGlErrors(gl);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bitmap
      );
      bitmap.close();
      const uploadError = gl.getError();
      if (uploadError !== gl.NO_ERROR) {
        gl.deleteTexture(texture);
        console.error(
          `Iki: failed to upload textures[${i}] (GL error 0x${uploadError.toString(16)})`
        );
        return null;
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return texture;
    });
    const nextParts = [...model.parts].sort((a, b) => a.order - b.order);
    const nextPartMeshes = /* @__PURE__ */ new Map();
    for (let i = 0; i < nextParts.length; i++) {
      const part = nextParts[i];
      if (!part.mesh) continue;
      const { mesh } = part;
      const currentPartBuffers = [];
      const positionBuf = gl.createBuffer();
      if (!positionBuf) {
        deletePartMeshBuffers(gl, nextPartMeshes);
        deleteUploadedTextures(gl, uploaded);
        throw new Error("Iki: failed to allocate mesh buffer");
      }
      currentPartBuffers.push(positionBuf);
      const uvBuf = gl.createBuffer();
      if (!uvBuf) {
        for (const b of currentPartBuffers) gl.deleteBuffer(b);
        deletePartMeshBuffers(gl, nextPartMeshes);
        deleteUploadedTextures(gl, uploaded);
        throw new Error("Iki: failed to allocate mesh buffer");
      }
      currentPartBuffers.push(uvBuf);
      const indexBuf = gl.createBuffer();
      if (!indexBuf) {
        for (const b of currentPartBuffers) gl.deleteBuffer(b);
        deletePartMeshBuffers(gl, nextPartMeshes);
        deleteUploadedTextures(gl, uploaded);
        throw new Error("Iki: failed to allocate mesh buffer");
      }
      const rest = new Float32Array(mesh.vertices);
      const warpDeformer = part.deformer !== void 0 ? model.deformers?.find(
        (d) => d.kind === "warp" && d.id === part.deformer
      ) : void 0;
      const isWarpChild = warpDeformer !== void 0;
      const hasWarps = (part.warps?.length ?? 0) > 0 || part.warp2d !== void 0;
      const dynamic = hasWarps || isWarpChild;
      const scratch = dynamic ? new Float32Array(mesh.vertices.length) : void 0;
      const local = isWarpChild ? new Float32Array(mesh.vertices.length) : void 0;
      drainGlErrors(gl);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        rest,
        dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW
      );
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(mesh.uvs),
        gl.STATIC_DRAW
      );
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
      gl.bufferData(
        gl.ELEMENT_ARRAY_BUFFER,
        new Uint16Array(mesh.indices),
        gl.STATIC_DRAW
      );
      const meshUploadError = gl.getError();
      if (meshUploadError !== gl.NO_ERROR) {
        for (const b of currentPartBuffers) gl.deleteBuffer(b);
        gl.deleteBuffer(indexBuf);
        deletePartMeshBuffers(gl, nextPartMeshes);
        deleteUploadedTextures(gl, uploaded);
        throw new Error(
          `Iki: failed to upload mesh buffers for part "${part.id}" (GL error 0x${meshUploadError.toString(16)})`
        );
      }
      nextPartMeshes.set(i, {
        position: positionBuf,
        uv: uvBuf,
        index: indexBuf,
        indexCount: mesh.indices.length,
        rest,
        scratch,
        warps: part.warps,
        warp2d: part.warp2d,
        warpDeformer,
        local
      });
    }
    const nextClipGroups = /* @__PURE__ */ new Map();
    const indexById = /* @__PURE__ */ new Map();
    for (let i = 0; i < nextParts.length; i++) {
      indexById.set(nextParts[i].id, i);
    }
    for (let i = 0; i < nextParts.length; i++) {
      const clip = nextParts[i].clip;
      if (!clip) continue;
      const maskIndices = clip.masks.map((maskId) => indexById.get(maskId)).filter((mi) => mi !== void 0);
      if (maskIndices.length > 0) nextClipGroups.set(i, maskIndices);
    }
    const nextOcclusions = /* @__PURE__ */ new Map();
    for (let i = 0; i < nextParts.length; i++) {
      const occlusion = nextParts[i].occlusion;
      if (!occlusion) continue;
      const occluders = occlusion.by.map((id) => indexById.get(id)).filter((oi) => oi !== void 0);
      if (occluders.length > 0) {
        nextOcclusions.set(i, { occluders, occlusion });
      }
    }
    if (nextClipGroups.size > 0 && !this.stencilAvailable) {
      console.error(
        "Iki: model uses clip masks but this WebGL2 context has no stencil buffer; rendering unclipped"
      );
    }
    if (nextOcclusions.size > 0 && !this.stencilAvailable) {
      console.error(
        "Iki: model uses occlusion but this WebGL2 context has no stencil buffer; rendering unhidden"
      );
    }
    deletePartMeshBuffers(gl, this.partMeshes);
    for (const texture of this.textures) {
      if (texture) gl.deleteTexture(texture);
    }
    this.model = model;
    this.params = new ParameterStore(model.parameters);
    this.parts = nextParts;
    this.partMeshes = nextPartMeshes;
    this.partClipGroups = nextClipGroups;
    this.partOcclusions = nextOcclusions;
    this.textures = uploaded;
    return {
      failedTextures: uploaded.flatMap((t, i) => t === null ? [i] : []),
      superseded: false
    };
  }
  /**
   * Start the render loop. Safe to call more than once, and a no-op after
   * {@link destroy} — the program and buffers the loop draws with are gone, so
   * restarting would only spray GL errors.
   */
  start() {
    if (this.rafId !== void 0 || this.destroyed) return;
    const loop = () => {
      this.renderFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }
  stop() {
    if (this.rafId === void 0) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = void 0;
  }
  /**
   * Set a parameter value (clamped to its range). Unknown ids and non-finite
   * values are ignored — see {@link ParameterStore.set}.
   */
  setParameter(id, value) {
    this.params.set(id, value);
  }
  /**
   * Frame the canvas on `view` (centre and size in model units) instead of the
   * model's box, which is the default. Pass a wider view for a full body whose
   * raised arms leave the box (how much room is the host's call: a combined
   * pose sets the reach), or a smaller one for a face crop. Parts clip at the
   * canvas's edge, never at the view. The view survives `load()`; `setView()`
   * with no argument restores the default. Throws on a non-finite centre or a
   * non-positive size.
   */
  setView(view) {
    this.view = view ? checkedView(view) : void 0;
  }
  /**
   * Current value of a parameter, or 0 for an unknown id.
   *
   * Hosts need this to avoid shadowing the engine's state: the motion drivers
   * read the live pose to compute the next one, and without a read accessor
   * every host has to keep its own mirror of what it last wrote — and keep that
   * mirror's clamping in step with {@link ParameterStore} by hand.
   */
  getParameter(id) {
    return this.params.get(id);
  }
  /**
   * The model's parameter descriptors, for building UI or host wiring.
   *
   * Empty until the first {@link load} resolves. Reaching it through an
   * un-awaited `load()` is the one mistake in this class that produces no
   * error and no motion: the caller gets `[]`, concludes the model has no
   * parameters, and drives nothing — so that case is reported instead of
   * being indistinguishable from a model that really declares none. A
   * reload is deliberately NOT reported: those parameters are stale rather
   * than absent, and warning there would fire on legitimate concurrent reads.
   */
  getParameters() {
    if (this.loadPending && this.model === void 0 && !this.warnedLoadUnfinished) {
      this.warnedLoadUnfinished = true;
      console.error(
        "Iki: getParameters() ran before load() finished, so it returned an empty list \u2014 await load() before reading parameters."
      );
    }
    return this.params.list();
  }
  destroy() {
    this.stop();
    this.destroyed = true;
    ++this.loadGeneration;
    const { gl } = this;
    for (const texture of this.textures) {
      if (texture) gl.deleteTexture(texture);
    }
    this.textures = [];
    deletePartMeshBuffers(gl, this.partMeshes);
    this.partMeshes = /* @__PURE__ */ new Map();
    gl.deleteBuffer(this.quad);
    gl.deleteProgram(this.program);
  }
  renderFrame() {
    const { gl, canvas } = this;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (!this.model) return;
    const { width: modelW, height: modelH } = this.model.canvas;
    const project = projectView(
      width,
      height,
      this.view ?? { x: 0, y: 0, width: modelW, height: modelH }
    );
    gl.useProgram(this.program);
    const resolved = this.model.deformers && this.model.deformers.length > 0 ? resolveDeformers(this.model.deformers, this.params) : void 0;
    const deformerWorlds = resolved?.worlds;
    const warpGrids = resolved?.grids;
    gl.uniform1f(this.uAlphaCutoff, 0);
    for (let index = 0; index < this.parts.length; index++) {
      const maskIndices = this.partClipGroups.get(index);
      if (maskIndices && this.stencilAvailable) {
        this.drawClipped(
          index,
          maskIndices,
          project,
          deformerWorlds,
          warpGrids
        );
      } else {
        const occlusion = this.partOcclusions.size > 0 ? this.partOcclusions.get(index) : void 0;
        const amount = occlusion && this.stencilAvailable ? occlusionAmount(
          occlusion.occlusion,
          this.params.get(occlusion.occlusion.parameter)
        ) : 0;
        if (occlusion && amount > 0) {
          this.drawOccluded(
            index,
            occlusion.occluders,
            amount,
            project,
            deformerWorlds,
            warpGrids
          );
        } else {
          this.drawPart(index, project, deformerWorlds, warpGrids);
        }
      }
    }
  }
  /**
   * Draw an occluded part: stencil the union of its occluders' coverage (as a
   * mask's, colour-free, at the half-opaque contour), then draw the part once
   * outside it at full strength and, when the amount is under 1, once inside
   * it at `1 − amount`. Each sample gets exactly one copy, so there is no seam
   * and nothing of the part shows through an occluder's translucent pixels.
   * Restores the same state as {@link drawClipped}.
   */
  drawOccluded(index, occluderIndices, amount, project, deformerWorlds, warpGrids) {
    const { gl } = this;
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.colorMask(false, false, false, false);
    gl.stencilMask(255);
    gl.stencilFunc(gl.ALWAYS, 1, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.uniform1f(this.uAlphaCutoff, MASK_ALPHA_CUTOFF);
    for (const occluderIndex of occluderIndices) {
      this.drawPart(occluderIndex, project, deformerWorlds, warpGrids);
    }
    gl.uniform1f(this.uAlphaCutoff, 0);
    gl.colorMask(true, true, true, true);
    gl.stencilMask(0);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.stencilFunc(gl.NOTEQUAL, 1, 255);
    this.drawPart(index, project, deformerWorlds, warpGrids);
    if (amount < 1) {
      gl.stencilFunc(gl.EQUAL, 1, 255);
      this.drawPart(index, project, deformerWorlds, warpGrids, 1 - amount);
    }
    gl.disable(gl.STENCIL_TEST);
    gl.stencilMask(255);
    gl.stencilFunc(gl.ALWAYS, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }
  /**
   * Draw a clipped part: stencil the union of its masks' alpha coverage, then
   * draw the part only where the stencil was written. The mask parts also draw
   * normally in their own `order` slot — this is an EXTRA, color-free pass over
   * the same per-frame deformed geometry. All stencil/colorMask state the pass
   * touches is restored before returning so later parts are unaffected.
   */
  drawClipped(index, maskIndices, project, deformerWorlds, warpGrids) {
    const { gl } = this;
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.colorMask(false, false, false, false);
    gl.stencilMask(255);
    gl.stencilFunc(gl.ALWAYS, 1, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.uniform1f(this.uAlphaCutoff, MASK_ALPHA_CUTOFF);
    for (const maskIndex of maskIndices) {
      this.drawPart(maskIndex, project, deformerWorlds, warpGrids);
    }
    gl.uniform1f(this.uAlphaCutoff, 0);
    gl.colorMask(true, true, true, true);
    gl.stencilMask(0);
    gl.stencilFunc(gl.EQUAL, 1, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    this.drawPart(index, project, deformerWorlds, warpGrids);
    gl.disable(gl.STENCIL_TEST);
    gl.stencilMask(255);
    gl.stencilFunc(gl.ALWAYS, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }
  /**
   * Draw a single part with its full per-part material + geometry state. Shared
   * by the normal pass, the stencil coverage-write passes (clip masks and
   * occluders), the masked consumer draw and the occluded draws — so every path
   * prepares the SAME complete uniform/texture/VBO state (the caller only sets
   * stencil/colorMask/u_alphaCutoff around it). `fade` scales the part's alpha
   * (an occluded part inside its coverage draws at `1 − amount`).
   */
  drawPart(index, project, deformerWorlds, warpGrids, fade = 1) {
    const { gl } = this;
    const part = this.parts[index];
    const texture = part.texture ? this.textures[part.texture.index] : void 0;
    if (part.texture && !texture) return;
    const t = this.evaluate(part);
    const warpChild = this.partMeshes.get(index)?.warpDeformer;
    let m;
    if (warpChild) {
      m = project;
    } else if (part.deformer !== void 0) {
      const dWorld = deformerWorlds.get(part.deformer);
      if (!dWorld) {
        throw new Error(
          `part "${part.id}" references unknown deformer "${part.deformer}"`
        );
      }
      m = multiply(multiply(project, dWorld), translate(t.x, t.y));
      m = multiply(m, rotate(t.rotation));
      m = multiply(m, scale(part.width * t.scaleX, part.height * t.scaleY));
    } else {
      m = multiply(project, translate(t.x, t.y));
      m = multiply(m, rotate(t.rotation));
      m = multiply(m, scale(part.width * t.scaleX, part.height * t.scaleY));
    }
    const [r, g, b, a] = part.color;
    gl.uniformMatrix3fv(this.uMatrix, false, toMat3(m));
    gl.uniform4f(this.uColor, r, g, b, a * t.opacity * fade);
    if (part.texture && texture) {
      const { uv } = part.texture;
      gl.uniform1i(this.uUseTexture, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(this.uTex, 0);
      gl.uniform2f(this.uUvOffset, uv.x, uv.y);
      gl.uniform2f(this.uUvScale, uv.width, uv.height);
    } else {
      gl.uniform1i(this.uUseTexture, 0);
    }
    if (part.mesh) {
      const pm = this.partMeshes.get(index);
      if (!pm) {
        throw new Error(`Iki: mesh buffers missing for part "${part.id}"`);
      }
      gl.uniform1i(this.uUseMeshUv, 1);
      if (pm.warpDeformer) {
        const warpDef = pm.warpDeformer;
        const grid = warpGrids.get(warpDef.id);
        applyPartKeyforms(pm.rest, pm.warps, pm.warp2d, this.params, pm.local);
        const trs = evaluateTransform(
          part.transform,
          part.bindings,
          this.params
        );
        const partAffine = multiply(
          multiply(translate(trs.x, trs.y), rotate(trs.rotation)),
          scale(part.width * trs.scaleX, part.height * trs.scaleY)
        );
        applyWarpToChild(
          pm.local,
          partAffine,
          warpDef.grid,
          grid,
          pm.scratch
        );
        gl.bindBuffer(gl.ARRAY_BUFFER, pm.position);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pm.scratch);
      } else if (pm.warps && pm.warps.length > 0 || pm.warp2d) {
        applyPartKeyforms(
          pm.rest,
          pm.warps,
          pm.warp2d,
          this.params,
          pm.scratch
        );
        gl.bindBuffer(gl.ARRAY_BUFFER, pm.position);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pm.scratch);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, pm.position);
      gl.enableVertexAttribArray(this.aPos);
      gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, pm.uv);
      gl.enableVertexAttribArray(this.aUv);
      gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pm.index);
      gl.drawElements(gl.TRIANGLES, pm.indexCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.uniform1i(this.uUseMeshUv, 0);
      gl.disableVertexAttribArray(this.aUv);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(this.aPos);
      gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  /** Resolve a part's effective transform from its base plus active bindings. */
  evaluate(part) {
    return evaluateTransform(part.transform, part.bindings, this.params);
  }
};
var VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
uniform mat3 u_matrix;
uniform vec2 u_uvOffset;
uniform vec2 u_uvScale;
uniform bool u_useMeshUv;
// centroid: the context is multisampled (antialias defaults on), and a pixel
// that a triangle only partly covers is otherwise shaded at its centre even
// when that lies outside the triangle \u2014 v_uv then extrapolates past the
// part's inset atlas rect into the neighbouring region's gutter, which holds
// ANOTHER part's extruded edge. One real model drew a 1 px cream line along
// its back hair's top edge from the body packed above it. Centroid moves the
// evaluation inside the covered samples, so v_uv stays inside the rect.
centroid out vec2 v_uv;
void main() {
  if (u_useMeshUv) {
    // Mesh path: UVs are already top-left atlas-space; pass straight through,
    // no flip (the only flip in the pipeline lives in the quad branch below).
    v_uv = a_uv;
  } else {
    // Quad path: a_pos corners are +/-0.5; lift to 0..1 (y-up), then map into
    // the atlas sub-rect with a single V flip so the result is top-left UVs.
    vec2 uvLocal = a_pos + 0.5;
    v_uv = vec2(
      u_uvOffset.x + uvLocal.x * u_uvScale.x,
      u_uvOffset.y + (1.0 - uvLocal.y) * u_uvScale.y
    );
  }
  vec3 p = u_matrix * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`;
var FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform vec4 u_color;
uniform bool u_useTexture;
uniform sampler2D u_tex;
uniform float u_alphaCutoff;
centroid in vec2 v_uv;
out vec4 outColor;
void main() {
  // Texels are premultiplied (see the upload); the untextured fill is opaque
  // white, premultiplied or not.
  vec4 base = u_useTexture ? texture(u_tex, v_uv) : vec4(1.0);
  vec4 tinted = base * u_color;
  // 0 for normal draws (no-op); raised during the stencil mask-write pass so
  // only opaque mask coverage marks the stencil (the transparent fringe is cut).
  if (tinted.a < u_alphaCutoff) discard;
  // The blend function and the canvas compositing contract (premultipliedAlpha:
  // true) both expect rgb already scaled by alpha. base.rgb is; the tint's own
  // alpha still has to scale it (base.a is already folded into base.rgb).
  outColor = vec4(tinted.rgb * u_color.a, tinted.a);
}`;
async function decodeTexture(source) {
  if (!source.startsWith("data:")) {
    console.warn(
      "Iki: external texture sources are unsupported in v1; skipping",
      source.slice(0, 32)
    );
    return null;
  }
  const blob = await (await fetch(source)).blob();
  return createImageBitmap(blob, {
    imageOrientation: "none",
    premultiplyAlpha: "premultiply"
  });
}
function createUnitQuad(gl) {
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("failed to allocate quad buffer");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
    gl.STATIC_DRAW
  );
  return buffer;
}
function drainGlErrors(gl) {
  for (let i = 0; i < 32 && gl.getError() !== gl.NO_ERROR; i++) {
  }
}
function deletePartMeshBuffers(gl, meshes) {
  for (const pm of meshes.values()) {
    gl.deleteBuffer(pm.position);
    gl.deleteBuffer(pm.uv);
    gl.deleteBuffer(pm.index);
  }
}
function deleteUploadedTextures(gl, textures) {
  for (const texture of textures) {
    if (texture) gl.deleteTexture(texture);
  }
}
function createProgram(gl, vertexSrc, fragmentSrc) {
  const program = gl.createProgram();
  if (!program) throw new Error("failed to allocate WebGL program");
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSrc));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`program link failed: ${log}`);
  }
  return program;
}
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("failed to allocate shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}
function getUniform(gl, program, name) {
  const loc = gl.getUniformLocation(program, name);
  if (!loc) throw new Error(`uniform not found: ${name}`);
  return loc;
}

// src/idle-motion.ts
import { StandardParameter } from "@ikijs/format";

// src/frame-clock.ts
var MAX_DT_MS = 100;
var FIXED_DT_S = 1 / 60;
var MAX_SUBSTEPS = 6;
var FixedStepClock = class {
  prevNowMs = void 0;
  accumulatorS = 0;
  /**
   * True until the first {@link advance}. Drivers seed their rest pose on that
   * frame and integrate nothing, so a model loaded mid-motion does not kick.
   */
  get isSeedFrame() {
    return this.prevNowMs === void 0;
  }
  /**
   * Time carried in the accumulator, in seconds: how far the frame's timestamp is
   * past the last whole sub-step. Drivers extrapolate their state by it so what
   * they emit is the state at the frame's time, not at the last sub-step.
   */
  get remainderS() {
    return this.accumulatorS;
  }
  /**
   * Fold `nowMs` into the accumulator and return how many {@link FIXED_DT_S}
   * sub-steps to run this frame. On the seed frame it only records the
   * timestamp and returns 0. A non-monotonic `nowMs` floors to 0 — no rewind.
   */
  advance(nowMs) {
    if (!Number.isFinite(nowMs)) return 0;
    if (this.prevNowMs === void 0) {
      this.prevNowMs = nowMs;
      return 0;
    }
    const dtMs = clamp(nowMs - this.prevNowMs, 0, MAX_DT_MS);
    this.prevNowMs = nowMs;
    this.accumulatorS += dtMs / 1e3;
    let steps = 0;
    while (this.accumulatorS >= FIXED_DT_S && steps < MAX_SUBSTEPS) {
      this.accumulatorS -= FIXED_DT_S;
      steps++;
    }
    return steps;
  }
};

// src/idle-motion.ts
var BLINK_INTERVAL_MIN_MS = 1500;
var BLINK_INTERVAL_MAX_MS = 6e3;
var BLINK_CLOSE_MS = 60;
var BLINK_HOLD_MS = 20;
var BLINK_OPEN_MS = 100;
var BLINK_DURATION_MS = BLINK_CLOSE_MS + BLINK_HOLD_MS + BLINK_OPEN_MS;
var DOUBLE_BLINK_P = 0.18;
var DOUBLE_BLINK_GAP_MS = 70;
var BROW_BLINK_DIP = 0.06;
var BREATH_IN_END = 0.4;
var BREATH_OUT_END = 0.88;
var BREATH_PERIOD_MIN_MS = 3200;
var BREATH_PERIOD_MAX_MS = 4600;
var BREATH_PITCH_DEG = 1;
var GAZE_RETARGET_MIN_MS = 800;
var GAZE_RETARGET_MAX_MS = 3300;
var GAZE_EYE_CONTACT_P = 0.4;
var GAZE_X_MAX = 0.8;
var GAZE_Y_MAX = 0.5;
var EYE_SPRING_OMEGA = 16;
var EYE_SPRING_ZETA = 0.9;
var HEAD_FOLLOW_X_DEG = 10;
var HEAD_FOLLOW_Y_DEG = 10;
var HEAD_NOISE_AMP_X_DEG = 6;
var HEAD_NOISE_AMP_Y_DEG = 4;
var HEAD_NOISE_AMP_Z_DEG = 4;
var HEAD_NOISE_RATE_X_HZ = 0.18;
var HEAD_NOISE_RATE_Y_HZ = 0.15;
var HEAD_NOISE_RATE_Z_HZ = 0.12;
var HEAD_SPRING_OMEGA = 7.4;
var HEAD_SPRING_ZETA = 0.72;
var HEAD_NOISE_EASE_IN_MS = 4e3;
var SPRING_SUBSTEP_MS = 8;
var AMBIENT_AMP_A = 0.6;
var AMBIENT_PERIOD_A_MS = 2900;
var AMBIENT_AMP_B = 0.4;
var AMBIENT_PERIOD_B_MS = 4300;
function blinkEnvelope(phase) {
  const ms = phase * BLINK_DURATION_MS;
  if (ms <= 0) return 1;
  if (ms < BLINK_CLOSE_MS) return 1 - smoothstep(ms / BLINK_CLOSE_MS);
  if (ms <= BLINK_CLOSE_MS + BLINK_HOLD_MS) return 0;
  if (ms < BLINK_DURATION_MS) {
    const t = (ms - BLINK_CLOSE_MS - BLINK_HOLD_MS) / BLINK_OPEN_MS;
    return 1 - (1 - t) * (1 - t);
  }
  return 1;
}
function breathEnvelope(phase) {
  if (phase < BREATH_IN_END) return smoothstep(phase / BREATH_IN_END);
  return 1 - smoothstep((phase - BREATH_IN_END) / (BREATH_OUT_END - BREATH_IN_END));
}
function drawSeed(rng) {
  return Math.floor(rng() * 4294967296) | 0;
}
function latticeValue(seed, i) {
  let h = Math.imul(i, 668265261) ^ seed;
  h = Math.imul(h ^ h >>> 15, 739982445);
  h = Math.imul(h ^ h >>> 12, 695872825);
  h ^= h >>> 15;
  return (h >>> 0) / 2147483648 - 1;
}
function valueNoise(seed, x) {
  const i = Math.floor(x);
  return lerp(
    latticeValue(seed, i),
    latticeValue(seed, i + 1),
    smoothstep(x - i)
  );
}
function fbm(seed, x) {
  return (valueNoise(seed, x) + 0.5 * valueNoise(seed ^ 1540483477, 2 * x)) / 1.5;
}
var Spring = class {
  constructor(omega, zeta) {
    this.omega = omega;
    this.zeta = zeta;
  }
  omega;
  zeta;
  value = 0;
  velocity = 0;
  /** Advance `dtMs` toward `target` by semi-implicit Euler in short slices. */
  step(target2, dtMs) {
    const slices = Math.ceil(dtMs / SPRING_SUBSTEP_MS);
    const h = dtMs / slices / 1e3;
    for (let s = 0; s < slices; s++) {
      const accel = this.omega * this.omega * (target2 - this.value) - 2 * this.zeta * this.omega * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
  }
};
function eyeSpring() {
  return new Spring(EYE_SPRING_OMEGA, EYE_SPRING_ZETA);
}
var IdleMotion = class {
  /**
   * Every parameter id {@link update} and `emitRestingPose` write, in write
   * order. Published so a host (or IkiMotion) can restore them after it
   * stops driving — keep in step with those two methods; the test suite
   * pins this list to the actual emissions.
   */
  drivenParameterIds;
  sink;
  rng;
  /** The declared brow Y ids the blink dip writes, with their resting values. */
  brows;
  // Internal clock: advances by clamped dt, NOT by raw wall-clock jumps.
  // This is the only clock blink/breath/gaze scheduling reads.
  clockMs = 0;
  prevNowMs = void 0;
  // Blink state
  nextBlinkAtMs;
  blinkStartMs = -1;
  // -1 means not currently blinking
  // Whether the blink scheduled (or running) is the second of a pair.
  blinkIsSecond = false;
  // Gaze state: the scheduled pick starts at eye contact, (0, 0), until the
  // first retarget. A host target, while set, replaces the pick as what the
  // eyes and head chase; the schedule keeps picking underneath it.
  eyeX = eyeSpring();
  eyeY = eyeSpring();
  gazeTargetX = 0;
  gazeTargetY = 0;
  nextGazeRetargetMs;
  hostGaze = void 0;
  // Breath state: the current cycle's start and length on the internal clock.
  breathStartMs = 0;
  breathPeriodMs;
  // Head state: one noise seed and one spring per axis (X turn, Y nod, Z roll).
  headSeedX;
  headSeedY;
  headSeedZ;
  headX = new Spring(HEAD_SPRING_OMEGA, HEAD_SPRING_ZETA);
  headY = new Spring(HEAD_SPRING_OMEGA, HEAD_SPRING_ZETA);
  headZ = new Spring(HEAD_SPRING_OMEGA, HEAD_SPRING_ZETA);
  constructor(sink, options) {
    this.sink = sink;
    this.rng = options?.rng ?? Math.random;
    this.brows = [StandardParameter.BrowLeftY, StandardParameter.BrowRightY].map((id) => options?.parameters?.find((p) => p.id === id)).filter((p) => p !== void 0).map((p) => ({ id: p.id, rest: clamp(p.default, p.min, p.max) }));
    this.drivenParameterIds = [
      StandardParameter.EyeOpenLeft,
      StandardParameter.EyeOpenRight,
      ...this.brows.map((b) => b.id),
      StandardParameter.Breath,
      StandardParameter.EyeballX,
      StandardParameter.EyeballY,
      StandardParameter.AngleX,
      StandardParameter.AngleY,
      StandardParameter.AngleZ,
      StandardParameter.AmbientSway
    ];
    this.nextBlinkAtMs = lerp(
      BLINK_INTERVAL_MIN_MS,
      BLINK_INTERVAL_MAX_MS,
      this.rng()
    );
    this.nextGazeRetargetMs = lerp(
      GAZE_RETARGET_MIN_MS,
      GAZE_RETARGET_MAX_MS,
      this.rng()
    );
    this.headSeedX = drawSeed(this.rng);
    this.headSeedY = drawSeed(this.rng);
    this.headSeedZ = drawSeed(this.rng);
    this.breathPeriodMs = this.drawBreathPeriod();
  }
  /**
   * Advance the idle animation to the given wall-clock timestamp (milliseconds).
   *
   * On the first call: record prevNowMs, emit the resting pose, and return —
   * no animation advance happens so there is no jump from time 0.
   *
   * On subsequent calls: compute dt = clamp(nowMs - prevNowMs, 0, MAX_DT_MS)
   * and advance the internal clock by dt. A non-monotonic nowMs produces a
   * negative raw delta that the clamp floors to 0 — no rewind.
   */
  update(nowMs) {
    if (!Number.isFinite(nowMs)) return;
    if (this.prevNowMs === void 0) {
      this.prevNowMs = nowMs;
      this.emitRestingPose();
      return;
    }
    const rawDt = nowMs - this.prevNowMs;
    const dt = clamp(rawDt, 0, MAX_DT_MS);
    this.prevNowMs = nowMs;
    this.clockMs += dt;
    const eyeVal = this.advanceBlink();
    this.sink(StandardParameter.EyeOpenLeft, eyeVal);
    this.sink(StandardParameter.EyeOpenRight, eyeVal);
    for (const { id, rest } of this.brows) {
      this.sink(id, rest + BROW_BLINK_DIP * (eyeVal - 1));
    }
    const breath = this.advanceBreath();
    this.advanceGaze(dt);
    this.sink(StandardParameter.Breath, breath);
    this.sink(StandardParameter.EyeballX, this.eyeX.value);
    this.sink(StandardParameter.EyeballY, this.eyeY.value);
    this.advanceHead(dt, breath);
    this.sink(StandardParameter.AngleX, this.headX.value);
    this.sink(StandardParameter.AngleY, this.headY.value);
    this.sink(StandardParameter.AngleZ, this.headZ.value);
    this.sink(StandardParameter.AmbientSway, this.ambientSway());
  }
  /**
   * Hold the gaze on (`x`, `y`), in EyeballX/Y units (+ is the viewer's right
   * and up), until {@link clearGazeTarget}: the eyes chase it on their stiff
   * springs and the head follows it on the turn and nod, as it follows a
   * scheduled pick. Each value is clamped to [-1, 1], so the follow can reach
   * past the scheduled picks' ±0.8 / ±0.5 box. A pair with a non-finite value
   * is ignored and changes nothing, the same boundary rule as
   * ParameterStore.set.
   *
   * The scheduled retargets keep running and drawing from the rng while a host
   * target is set, so the rng sequence does not depend on host calls.
   */
  setGazeTarget(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.hostGaze = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }
  /**
   * Drop the host target: the eyes and head turn back to the current
   * scheduled pick at once (a pointer leaving does not leave the eyes frozen
   * until the next retarget), and later picks drive them as before.
   */
  clearGazeTarget() {
    this.hostGaze = void 0;
  }
  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------
  emitRestingPose() {
    this.sink(StandardParameter.EyeOpenLeft, 1);
    this.sink(StandardParameter.EyeOpenRight, 1);
    for (const { id, rest } of this.brows) this.sink(id, rest);
    this.sink(StandardParameter.Breath, 0);
    this.sink(StandardParameter.EyeballX, 0);
    this.sink(StandardParameter.EyeballY, 0);
    this.sink(StandardParameter.AngleX, 0);
    this.sink(StandardParameter.AngleY, 0);
    this.sink(StandardParameter.AngleZ, 0);
    this.sink(StandardParameter.AmbientSway, 0);
  }
  /** Returns the current eye-open value (0..1) and advances blink state. */
  advanceBlink() {
    const { clockMs } = this;
    if (this.blinkStartMs >= 0) {
      const phase = (clockMs - this.blinkStartMs) / BLINK_DURATION_MS;
      if (phase >= 1) {
        this.blinkStartMs = -1;
        this.blinkIsSecond = !this.blinkIsSecond && this.rng() < DOUBLE_BLINK_P;
        this.nextBlinkAtMs = clockMs + (this.blinkIsSecond ? DOUBLE_BLINK_GAP_MS : lerp(BLINK_INTERVAL_MIN_MS, BLINK_INTERVAL_MAX_MS, this.rng()));
        return 1;
      }
      return blinkEnvelope(phase);
    }
    if (clockMs >= this.nextBlinkAtMs) {
      this.blinkStartMs = clockMs;
      return blinkEnvelope(0);
    }
    return 1;
  }
  /**
   * Returns the breath value (0..1), starting the next cycle, with a freshly
   * drawn length, once the current one has run out. One clamped dt (≤ 100 ms)
   * is far shorter than any cycle, so a step crosses at most one boundary.
   */
  advanceBreath() {
    if (this.clockMs - this.breathStartMs >= this.breathPeriodMs) {
      this.breathStartMs += this.breathPeriodMs;
      this.breathPeriodMs = this.drawBreathPeriod();
    }
    return breathEnvelope(
      (this.clockMs - this.breathStartMs) / this.breathPeriodMs
    );
  }
  drawBreathPeriod() {
    return lerp(BREATH_PERIOD_MIN_MS, BREATH_PERIOD_MAX_MS, this.rng());
  }
  /**
   * Step each head spring toward its axis noise at the internal clock, plus,
   * on the turn and nod, the gaze target scaled to degrees, and on the nod the
   * breath's lift. Only the noise fades in: the scheduled pick starts at
   * (0, 0), so it has no start value to lurch to, and its first jump is no
   * larger than any later one; the breath starts empty, at 0.
   */
  advanceHead(dt, breath) {
    const seconds = this.clockMs / 1e3;
    const easeIn = smoothstep(this.clockMs / HEAD_NOISE_EASE_IN_MS);
    this.headX.step(
      easeIn * HEAD_NOISE_AMP_X_DEG * fbm(this.headSeedX, seconds * HEAD_NOISE_RATE_X_HZ) + HEAD_FOLLOW_X_DEG * (this.hostGaze?.x ?? this.gazeTargetX),
      dt
    );
    this.headY.step(
      easeIn * HEAD_NOISE_AMP_Y_DEG * fbm(this.headSeedY, seconds * HEAD_NOISE_RATE_Y_HZ) + HEAD_FOLLOW_Y_DEG * (this.hostGaze?.y ?? this.gazeTargetY) + BREATH_PITCH_DEG * breath,
      dt
    );
    this.headZ.step(
      easeIn * HEAD_NOISE_AMP_Z_DEG * fbm(this.headSeedZ, seconds * HEAD_NOISE_RATE_Z_HZ),
      dt
    );
  }
  /** Ambient sway (-1..1), pure function of the internal clock. */
  ambientSway() {
    const t = 2 * Math.PI * this.clockMs;
    return AMBIENT_AMP_A * Math.sin(t / AMBIENT_PERIOD_A_MS) + AMBIENT_AMP_B * Math.sin(t / AMBIENT_PERIOD_B_MS);
  }
  /**
   * Step the eye springs toward the gaze target, the host's while set, else
   * the scheduled pick; retarget on the internal clock either way.
   */
  advanceGaze(dt) {
    if (this.clockMs >= this.nextGazeRetargetMs) {
      if (this.rng() < GAZE_EYE_CONTACT_P) {
        this.gazeTargetX = 0;
        this.gazeTargetY = 0;
      } else {
        this.gazeTargetX = lerp(-GAZE_X_MAX, GAZE_X_MAX, this.rng());
        this.gazeTargetY = lerp(-GAZE_Y_MAX, GAZE_Y_MAX, this.rng());
      }
      this.nextGazeRetargetMs = this.clockMs + lerp(GAZE_RETARGET_MIN_MS, GAZE_RETARGET_MAX_MS, this.rng());
    }
    this.eyeX.step(this.hostGaze?.x ?? this.gazeTargetX, dt);
    this.eyeY.step(this.hostGaze?.y ?? this.gazeTargetY, dt);
  }
};

// src/physics-motion.ts
import {
  physicsInputs
} from "@ikijs/format";
function signedNormalized(value, param) {
  const rest = clamp(param.default, param.min, param.max);
  const den = Math.max(Math.abs(param.max - rest), Math.abs(rest - param.min));
  if (den === 0) return 0;
  return clamp((value - rest) / den, -1, 1);
}
var PhysicsMotion = class {
  /** The output parameter of every rig, in rig order — what `emit` writes. */
  drivenParameterIds;
  /**
   * Per rig: how many times the finiteness guard reset its state or `emit`
   * replaced its non-finite product. Up to two per frame, so guard activations,
   * not repaired frames. A diagnostic; emitted values are unchanged.
   */
  resets;
  resetCounts;
  rigs;
  inputs;
  read;
  sink;
  params;
  // Integrator state, owned here — never stored in a ParameterStore.
  state;
  clock = new FixedStepClock();
  constructor(rigs, params, read, sink) {
    this.rigs = rigs;
    this.inputs = rigs.map(
      (rig) => physicsInputs(rig).map(({ parameter, weight: weight2, mode }) => ({
        parameter,
        weight: weight2,
        lag: mode === "lag"
      }))
    );
    this.read = read;
    this.sink = sink;
    this.params = new Map(params.map((p) => [p.id, p]));
    this.state = rigs.map(() => ({ x: 0, v: 0, lag: 0 }));
    this.drivenParameterIds = rigs.map((rig) => rig.output.parameter);
    this.resetCounts = rigs.map(() => 0);
    this.resets = this.resetCounts;
  }
  /**
   * Advance every rig to the given wall-clock timestamp (milliseconds).
   *
   * First call: seed each spring to rest AT its current target (so a model
   * loaded with a nonzero input does not kick: a lag input emits rest, a follow
   * input its value), emit that output, and return without integrating —
   * mirroring IdleMotion's first-frame behavior.
   *
   * A non-finite `nowMs` after that is a dropped frame: every rig re-emits its
   * last output from its stored state without reading its inputs.
   *
   * Subsequent calls: {@link FixedStepClock} folds the clamped frame delta into
   * its accumulator and returns how many {@link FIXED_DT_S} sub-steps are due;
   * the spring advances that many semi-implicit Euler steps, then each rig emits
   * its output once. The clock's dt clamp and sub-step cap plus the symplectic
   * integrator are what keep it stable across hitches.
   */
  update(nowMs) {
    if (this.clock.isSeedFrame) {
      this.clock.advance(nowMs);
      for (let i = 0; i < this.rigs.length; i++) {
        const st = this.state[i];
        const { target: target2, lag } = this.targetFor(i);
        st.x = target2;
        st.v = 0;
        st.lag = lag;
        this.emit(i, st);
      }
      return;
    }
    if (!Number.isFinite(nowMs)) {
      for (let i = 0; i < this.rigs.length; i++) this.emit(i, this.state[i]);
      return;
    }
    const steps = this.clock.advance(nowMs);
    const targets = this.rigs.map((_, i) => this.targetFor(i));
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < this.rigs.length; i++) {
        this.step(this.rigs[i], this.state[i], targets[i].target);
      }
    }
    for (let i = 0; i < this.rigs.length; i++) {
      const st = this.state[i];
      const { target: target2, lag } = targets[i];
      if (!Number.isFinite(st.x) || !Number.isFinite(st.v)) {
        st.x = Number.isFinite(target2) ? target2 : 0;
        st.v = 0;
        this.resetCounts[i]++;
      }
      st.lag = lag;
      this.emit(i, st);
    }
  }
  /**
   * Rig `index`'s spring target `T` = Σ signed-normalized input value × weight,
   * and `L`, the lag inputs' share of it. Reads each input once.
   */
  targetFor(index) {
    let target2 = 0;
    let lag = 0;
    for (const input of this.inputs[index]) {
      const param = this.params.get(input.parameter);
      const value = this.read(input.parameter);
      const share = (param ? signedNormalized(value, param) : 0) * input.weight;
      target2 += share;
      if (input.lag) lag += share;
    }
    return { target: target2, lag };
  }
  /** One semi-implicit (symplectic) Euler sub-step of FIXED_DT_S seconds. */
  step(rig, st, target2) {
    const accel = (rig.stiffness * (target2 - st.x) - rig.damping * st.v) / rig.mass;
    st.v += accel * FIXED_DT_S;
    st.x += st.v * FIXED_DT_S;
  }
  /** Write outputDefault + (x − L) * scale onto the output param via the sink. */
  emit(index, st) {
    const rig = this.rigs[index];
    const outParam = this.params.get(rig.output.parameter);
    const outDefault = outParam ? clamp(outParam.default, outParam.min, outParam.max) : 0;
    const x = st.x + st.v * this.clock.remainderS;
    const value = outDefault + (x - st.lag) * rig.output.scale;
    const finite = Number.isFinite(value);
    if (!finite) this.resetCounts[index]++;
    this.sink(rig.output.parameter, finite ? value : outDefault);
  }
};

// src/hair-chain-motion.ts
var DEG2RAD = Math.PI / 180;
var RAD2DEG = 180 / Math.PI;
var HairChainMotion = class {
  /** Every segment's output, chain by chain — what `emitSegment` writes. */
  drivenParameterIds;
  /**
   * Per segment, in `drivenParameterIds` order: how many times the finiteness
   * guard reset its state or `emitSegment` replaced its non-finite product. Up
   * to two per frame, so guard activations, not repaired frames. A diagnostic;
   * emitted values are unchanged.
   */
  resets;
  resetCounts;
  chainData;
  params;
  deformers;
  store;
  read;
  sink;
  clock = new FixedStepClock();
  constructor(chains, params, deformers, read, sink) {
    this.params = new Map(params.map((p) => [p.id, p]));
    this.deformers = deformers;
    this.store = new ParameterStore(params);
    this.read = read;
    this.sink = sink;
    this.chainData = chains.map((chain) => ({
      chain,
      restAnglesRad: chain.segments.map(
        (seg) => seg.restAngle !== void 0 ? seg.restAngle * DEG2RAD : 0
      ),
      state: chain.segments.map(() => ({ angle: 0, angularVelocity: 0 }))
    }));
    this.drivenParameterIds = chains.flatMap(
      (c) => c.segments.map((s) => s.output.parameter)
    );
    this.resetCounts = this.drivenParameterIds.map(() => 0);
    this.resets = this.resetCounts;
  }
  /**
   * Advance every chain to the given wall-clock timestamp (milliseconds).
   *
   * First call: seed every segment to θ=0/ω=0 (rest), emit the rest output
   * (outDefault + 0), and return without integrating — mirrors PhysicsMotion's
   * first-frame behavior so a model loaded in motion does not kick.
   *
   * Subsequent calls: dt = clamp(nowMs - prevNowMs, 0, MAX_DT_MS) → seconds into
   * accumulator. The per-frame world snapshot (anchor world angles) is taken ONCE
   * per update() — NOT per chain — so all chains share a consistent frame snapshot.
   * Fixed FIXED_DT_S sub-steps are run root→tip, capped at MAX_SUBSTEPS; leftover
   * time is carried to the next frame. Segments emit after substeps (even on zero
   * substeps) with a non-finite guard.
   */
  update(nowMs) {
    if (this.chainData.length === 0) return;
    if (this.clock.isSeedFrame) {
      this.clock.advance(nowMs);
      let flat2 = 0;
      for (const cd of this.chainData) {
        for (let i = 0; i < cd.chain.segments.length; i++) {
          cd.state[i].angle = 0;
          cd.state[i].angularVelocity = 0;
          this.emitSegment(flat2++, cd.chain.segments[i], cd.state[i]);
        }
      }
      return;
    }
    const steps = this.clock.advance(nowMs);
    for (const param of this.params.values()) {
      this.store.set(param.id, this.read(param.id));
    }
    const worldMap = resolveDeformers(this.deformers, this.store).worlds;
    const anchorAnglesRad = this.chainData.map(
      (cd) => this.anchorWorldAngleRad(worldMap, cd.chain.anchorDeformer)
    );
    for (let s = 0; s < steps; s++) {
      for (let c = 0; c < this.chainData.length; c++) {
        this.stepChain(this.chainData[c], anchorAnglesRad[c]);
      }
    }
    let flat = 0;
    for (const cd of this.chainData) {
      for (let i = 0; i < cd.chain.segments.length; i++) {
        const st = cd.state[i];
        if (!Number.isFinite(st.angle) || !Number.isFinite(st.angularVelocity)) {
          st.angle = 0;
          st.angularVelocity = 0;
          this.resetCounts[flat]++;
        }
        this.emitSegment(flat++, cd.chain.segments[i], st);
      }
    }
  }
  /**
   * Extract world rotation (radians) from the anchor's Affine tuple.
   * Affine = [a,b,c,d,e,f]; rotation column = (a,b) → atan2(b,a).
   *
   * If the anchor id is absent from the map, THROWS an internal Error — the
   * format validator guarantees the anchor exists, so absence is an invariant
   * break (mirrors resolveDeformers' throw on an unresolved parent).
   */
  anchorWorldAngleRad(worldMap, anchorId) {
    const world = worldMap.get(anchorId);
    if (!world) {
      throw new Error(
        `HairChainMotion: anchor deformer "${anchorId}" not found in resolved world map \u2014 model not validated?`
      );
    }
    return Math.atan2(world[1], world[0]);
  }
  /**
   * One fixed sub-step of FIXED_DT_S seconds for all segments in a chain.
   *
   * Segments are integrated ROOT→TIP so each segment can read its upstream
   * neighbor's current-substep state when computing the world angle Φ_i.
   * (The chain is causal root-to-tip; reversing the order would use stale θ
   * values from the previous substep for Φ_i computation.)
   *
   * Per-segment semi-implicit (symplectic) Euler:
   *   Φ_i = anchorWorldAngleRad + Σ_{j≤i}(restAngle_j + θ_j)
   *   α_i = (−stiffness_i·θ_i − strength·sin(Φ_i − gravityAngle_rad) − damping_i·ω_i) / mass_i
   *   ω_i += α_i · FIXED_DT_S   (velocity updated FIRST = semi-implicit)
   *   θ_i += ω_i · FIXED_DT_S   (position updated from NEW velocity)
   *
   * The spring term is −stiffness·θ (restoring θ→0); restAngle does NOT appear
   * in the spring term, only in Φ_i for the gravity torque.
   */
  stepChain(cd, anchorAngleRad) {
    const { chain, restAnglesRad, state } = cd;
    const gravityAngleRad = chain.gravity.angle * DEG2RAD;
    const strength = chain.gravity.strength;
    let worldAngleAccumRad = anchorAngleRad;
    for (let i = 0; i < chain.segments.length; i++) {
      const seg = chain.segments[i];
      const st = state[i];
      worldAngleAccumRad += restAnglesRad[i] + st.angle;
      const phi = worldAngleAccumRad;
      const alpha = (-seg.stiffness * st.angle - strength * Math.sin(phi - gravityAngleRad) - seg.damping * st.angularVelocity) / seg.mass;
      st.angularVelocity += alpha * FIXED_DT_S;
      st.angle += st.angularVelocity * FIXED_DT_S;
    }
  }
  /** Emit outDefault + (θ_i · RAD2DEG) · scale for one segment. */
  emitSegment(flat, seg, st) {
    const outParam = this.params.get(seg.output.parameter);
    const outDefault = outParam ? clamp(outParam.default, outParam.min, outParam.max) : 0;
    const value = outDefault + st.angle * RAD2DEG * seg.output.scale;
    const finite = Number.isFinite(value);
    if (!finite) this.resetCounts[flat]++;
    this.sink(seg.output.parameter, finite ? value : outDefault);
  }
};

// src/iki-motion.ts
import { StandardParameter as StandardParameter2 } from "@ikijs/format";

// src/clip-player.ts
import {
  DEFAULT_FADE_SECONDS,
  IDLE_MOTION_GROUP
} from "@ikijs/format";
function curveSlopes(keys) {
  const slopes = keys.map(() => 0);
  for (let i = 1; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i - 1];
    const [t1, v1] = keys[i];
    const [t2, v2] = keys[i + 1];
    const h0 = t1 - t0;
    const h1 = t2 - t1;
    const s0 = (v1 - v0) / h0;
    const s1 = (v2 - v1) / h1;
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    slopes[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), Math.abs(p) / 2);
  }
  return slopes;
}
function sampleCurve(keys, t, slopes) {
  const first = keys[0];
  if (t <= first[0]) return first[1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  let i = 1;
  while (keys[i][0] <= t) i++;
  const [t0, v0] = keys[i - 1];
  const [t1, v1] = keys[i];
  const h = t1 - t0;
  const u = (t - t0) / h;
  if (!slopes) return lerp(v0, v1, u);
  return lerp(v0, v1, smoothstep(u)) + h * u * (1 - u) * (slopes[i - 1] * (1 - u) - slopes[i] * u);
}
function fadeWeights(clip, t) {
  const fallback = Math.min(DEFAULT_FADE_SECONDS, clip.duration / 2);
  const fadeIn = clip.fadeIn ?? fallback;
  const fadeOut = clip.fadeOut ?? fallback;
  return {
    wIn: fadeIn > 0 ? smoothstep(t / fadeIn) : 1,
    wOut: fadeOut > 0 ? smoothstep((clip.duration - t) / fadeOut) : 1
  };
}
var ClipPlayer = class {
  /** True when the model declares the {@link IDLE_MOTION_GROUP} group. */
  hasIdleLoop;
  /** Every curve parameter across all groups, deduplicated, insertion-ordered. */
  parameterIds;
  motions;
  params;
  /** Key slopes of every `"smooth"` curve; a linear curve has no entry. */
  slopes;
  idleClips;
  idleLength;
  idleIndex = 0;
  /** Seconds into the current Idle clip. */
  idleTime = 0;
  slot = void 0;
  constructor(motions, parameters) {
    this.motions = motions ?? {};
    this.params = new Map(parameters.map((p) => [p.id, p]));
    this.hasIdleLoop = Object.hasOwn(this.motions, IDLE_MOTION_GROUP);
    this.idleClips = this.hasIdleLoop ? this.motions[IDLE_MOTION_GROUP] : [];
    this.idleLength = this.idleClips.reduce((sum, c) => sum + c.duration, 0);
    const curves = Object.values(this.motions).flatMap(
      (clips) => clips.flatMap((c) => c.curves)
    );
    this.parameterIds = [...new Set(curves.map((curve) => curve.parameter))];
    this.slopes = new Map(
      curves.filter((curve) => curve.interpolation !== "linear").map((curve) => [curve, curveSlopes(curve.keys)])
    );
  }
  /**
   * Start clip `index` of `group` at once, replacing any running one-shot.
   * Returns false, and changes nothing, for a group the model does not declare
   * or an index that is not an integer in range. Any group plays one-shot,
   * Idle included.
   */
  play(group, index) {
    if (!Object.hasOwn(this.motions, group)) return false;
    const clips = this.motions[group];
    if (!Number.isInteger(index) || index < 0 || index >= clips.length) {
      return false;
    }
    const from = this.slot?.last ?? /* @__PURE__ */ new Map();
    this.slot = { group, index, clip: clips[index], t: 0, from, last: from };
    return true;
  }
  /**
   * The one-shot in the slot, or null once it has ended. It ends in the
   * {@link applyOneShot} that carries it past its duration, so it is still
   * reported after a frame gap longer than the clip: the clip advances by the
   * dt it is given, which the caller clamps.
   */
  active() {
    return this.slot ? { group: this.slot.group, index: this.slot.index } : null;
  }
  /**
   * Advance `dtS` seconds and write into `frame`: the Idle loop layer, then
   * the one-shot slot over it.
   *
   * `frame` holds what earlier stages wrote this update. An id's base is its
   * frame value, else `rest(id)` — the parameter's resting value,
   * `clamp(default, min, max)`. The base is never the store's current value,
   * so a clip cannot accumulate across frames.
   */
  apply(dtS, frame, rest) {
    this.applyLoop(dtS, frame);
    this.applyOneShot(dtS, frame, rest);
  }
  /**
   * {@link apply}'s first layer alone, for a caller that writes a stage of
   * its own between the Idle loop and the one-shot.
   */
  applyLoop(dtS, frame) {
    if (this.hasIdleLoop) this.applyIdle(dtS, frame);
  }
  /** {@link apply}'s second layer alone; see {@link applyLoop}. */
  applyOneShot(dtS, frame, rest) {
    if (this.slot) this.applySlot(this.slot, dtS, frame, rest);
  }
  /**
   * The Idle clips play as one continuous loop, so their fades are ignored:
   * fading each clip at its seams would dip the pose toward rest on every
   * clip boundary.
   */
  applyIdle(dtS, frame) {
    const clips = this.idleClips;
    let clip = clips[this.idleIndex];
    this.idleTime += dtS;
    if (this.idleTime >= clip.duration) {
      this.idleTime %= this.idleLength;
      for (let step = 0; step < clips.length && this.idleTime >= clip.duration; step++) {
        this.idleTime -= clip.duration;
        this.idleIndex = (this.idleIndex + 1) % clips.length;
        clip = clips[this.idleIndex];
      }
    }
    for (const curve of clip.curves) {
      frame.set(curve.parameter, this.sample(curve, this.idleTime));
    }
  }
  applySlot(slot, dtS, frame, rest) {
    const { clip, from } = slot;
    const base = (id) => frame.get(id) ?? rest(id);
    slot.t += dtS;
    if (slot.t >= clip.duration) {
      const ids = new Set(clip.curves.map((curve) => curve.parameter));
      for (const id of from.keys()) ids.add(id);
      for (const id of ids) frame.set(id, base(id));
      this.slot = void 0;
      return;
    }
    const { wIn, wOut } = fadeWeights(clip, slot.t);
    const last = /* @__PURE__ */ new Map();
    const write = (id, sample) => {
      const b = base(id);
      const f = from.get(id) ?? b;
      const value = lerp(b, lerp(f, sample ?? b, wIn), wOut);
      frame.set(id, value);
      last.set(id, this.displayed(id, value));
    };
    for (const curve of clip.curves) {
      write(curve.parameter, this.sample(curve, slot.t));
    }
    for (const id of from.keys()) if (!last.has(id)) write(id, void 0);
    slot.last = last;
    if (wIn >= 1) from.clear();
  }
  /** The curve at `t`, smooth unless it is marked `"linear"`. */
  sample(curve, t) {
    return sampleCurve(curve.keys, t, this.slopes.get(curve));
  }
  /**
   * The clip stage's output for an id, clamped to the parameter's range as
   * the store clamps every write. A replacing clip fades in from this, not
   * the raw value — a curve past the max would otherwise sit still on screen
   * until the fade got back inside the range.
   */
  displayed(id, value) {
    const param = this.params.get(id);
    return param ? clamp(value, param.min, param.max) : value;
  }
};

// src/expression-player.ts
import {
  DEFAULT_FADE_SECONDS as DEFAULT_FADE_SECONDS2
} from "@ikijs/format";
var BASE = { scale: 1, offset: 0 };
function lineOf({ value, blend = "add" }) {
  switch (blend) {
    case "add":
      return { scale: 1, offset: value };
    case "multiply":
      return { scale: value, offset: 0 };
    case "overwrite":
      return { scale: 0, offset: value };
  }
}
function at({ scale: scale2, offset }, base) {
  return scale2 * base + offset;
}
function mix(a, b, t) {
  return t === 1 ? b : lerp(a, b, t);
}
var RELEASE = { expression: void 0, lines: /* @__PURE__ */ new Map() };
function weight({ seconds, elapsed }) {
  return elapsed >= seconds ? 1 : smoothstep(elapsed / seconds);
}
var ExpressionPlayer = class {
  /** Every expression parameter, deduplicated, insertion-ordered. */
  parameterIds;
  poses;
  params;
  /** Undefined while nothing is held. */
  fade = void 0;
  /**
   * The pose on screen when {@link fade} began, a line per id; empty once the
   * fade has finished, since the screen is then its target alone.
   */
  from = /* @__PURE__ */ new Map();
  /** Every id `from` or the fade drives: what each apply writes. */
  held = [];
  constructor(expressions, parameters) {
    const list = expressions ?? [];
    this.params = new Map(parameters.map((p) => [p.id, p]));
    this.poses = new Map(
      list.map((expression) => [
        expression.id,
        {
          expression,
          lines: new Map(
            expression.parameters.map((p) => [p.parameter, lineOf(p)])
          )
        }
      ])
    );
    this.parameterIds = [
      ...new Set(list.flatMap((e) => e.parameters.map((p) => p.parameter)))
    ];
  }
  /**
   * Fade expression `id` in over its `fadeIn`, from what is on screen: the
   * base, or the output of the expression it replaces, or of a stop still
   * fading out. Returns false, and changes nothing, for an expression id the
   * model does not declare; playing the expression already fading in or held
   * changes nothing and returns true.
   */
  play(id) {
    const pose = this.poses.get(id);
    if (!pose) return false;
    if (this.fade?.pose === pose) return true;
    this.begin(pose, pose.expression.fadeIn ?? DEFAULT_FADE_SECONDS2);
    return true;
  }
  /**
   * Fade back to base over the playing expression's `fadeOut`, from what is
   * on screen. Does nothing when nothing is playing or a stop is already
   * fading out.
   */
  stop() {
    const playing = this.fade?.pose.expression;
    if (!playing) return;
    this.begin(RELEASE, playing.fadeOut ?? DEFAULT_FADE_SECONDS2);
  }
  /**
   * Freeze what is on screen into {@link from}, at the weight the current
   * fade has reached, and start a fade from it toward `pose`. Folding keeps
   * this to one `from` and one fade however fast the plays come.
   *
   * {@link apply} clamps each end before it mixes, so each end folds in as
   * the screen showed it at the last apply's base ({@link pinned}): the new
   * fade starts on what was on screen, an end held at a range limit stays
   * there as the base moves, and the rest still follow the live base. Should
   * the base move so far that the old pose would have left the limit, the
   * start holds it instead: a little off, but continuous, and it fades out.
   */
  begin(pose, seconds) {
    if (this.fade) {
      const { lines } = this.fade.pose;
      const w = weight(this.fade);
      const from = /* @__PURE__ */ new Map();
      for (const { id, base } of this.held) {
        const a = this.pinned(id, this.from.get(id) ?? BASE, base);
        const b = this.pinned(id, lines.get(id) ?? BASE, base);
        from.set(id, {
          scale: mix(a.scale, b.scale, w),
          offset: mix(a.offset, b.offset, w)
        });
      }
      this.from = from;
    }
    this.fade = { pose, seconds, elapsed: 0 };
    this.held = [.../* @__PURE__ */ new Set([...this.from.keys(), ...pose.lines.keys()])].map(
      (id) => ({ id, base: NaN })
    );
  }
  /**
   * Advance `dtS` seconds and write every held id into `frame`: the pose on
   * screen when the fade began, lerped toward the fade's target by its
   * weight, each end clamped to the parameter's range. An id the target does
   * not drive goes to base.
   *
   * `frame` holds what earlier stages wrote this update. A parameter id's base
   * is its frame value, else `rest(id)` — the parameter's resting value,
   * `clamp(default, min, max)`. The base is never the store's current value,
   * so an `add` cannot accumulate across frames.
   */
  apply(dtS, frame, rest) {
    const fade = this.fade;
    if (!fade) return;
    fade.elapsed += dtS;
    const w = weight(fade);
    const { lines } = fade.pose;
    for (const held of this.held) {
      const { id } = held;
      const base = frame.get(id) ?? rest(id);
      held.base = base;
      const start = this.displayed(id, at(this.from.get(id) ?? BASE, base));
      const end = this.displayed(id, at(lines.get(id) ?? BASE, base));
      frame.set(id, mix(start, end, w));
    }
    if (w < 1) return;
    if (!fade.pose.expression) {
      this.fade = void 0;
      this.from.clear();
      this.held = [];
    } else if (this.from.size > 0) {
      this.from.clear();
      this.held = this.held.filter(({ id }) => lines.has(id));
    }
  }
  /**
   * A value as the screen shows it: clamped to the parameter's range, as the
   * store clamps every write; an id the model does not declare as is. A fade
   * mixes these, so it leaves a value held past the max from the max at once
   * instead of sitting there until the mix gets back inside the range.
   */
  displayed(id, value) {
    const param = this.params.get(id);
    return param ? clamp(value, param.min, param.max) : value;
  }
  /**
   * `line`, or, where its value at `base` is past the parameter's range, the
   * constant line at the limit it crossed: the line as the screen shows it
   * there. An id the model does not declare pins nothing, and nor does a NaN
   * base (no apply yet), which compares false both ways.
   */
  pinned(id, line, base) {
    const param = this.params.get(id);
    if (!param) return line;
    const value = at(line, base);
    if (value > param.max) return { scale: 0, offset: param.max };
    if (value < param.min) return { scale: 0, offset: param.min };
    return line;
  }
};

// src/iki-motion.ts
var HEAD_AND_GAZE = /* @__PURE__ */ new Set([
  StandardParameter2.AngleX,
  StandardParameter2.AngleY,
  StandardParameter2.AngleZ,
  StandardParameter2.EyeballX,
  StandardParameter2.EyeballY
]);
var GAZE_SETTLED = 1e-3;
var HostGaze = class {
  target = void 0;
  /** From the first update with a target until the eyes are back on base. */
  active = false;
  /** The springs carry the value (target held), else the offset from base. */
  absolute = false;
  x = eyeSpring();
  y = eyeSpring();
  apply(dtMs, frame, rest) {
    if (!this.target && !this.active) return;
    const baseX = frame.get(StandardParameter2.EyeballX) ?? rest(StandardParameter2.EyeballX);
    const baseY = frame.get(StandardParameter2.EyeballY) ?? rest(StandardParameter2.EyeballY);
    if (!this.active) {
      this.active = true;
      this.absolute = true;
      this.x.value = baseX;
      this.y.value = baseY;
    } else if (this.absolute !== (this.target !== void 0)) {
      const sign = this.absolute ? -1 : 1;
      this.x.value += sign * baseX;
      this.y.value += sign * baseY;
      this.absolute = !this.absolute;
    }
    if (this.target) {
      this.x.step(this.target.x, dtMs);
      this.y.step(this.target.y, dtMs);
      frame.set(StandardParameter2.EyeballX, this.x.value);
      frame.set(StandardParameter2.EyeballY, this.y.value);
      return;
    }
    this.x.step(0, dtMs);
    this.y.step(0, dtMs);
    const settled = (s) => Math.abs(s.value) < GAZE_SETTLED && Math.abs(s.velocity) < GAZE_SETTLED;
    if (settled(this.x) && settled(this.y)) {
      this.active = false;
      this.x.value = this.x.velocity = 0;
      this.y.value = this.y.velocity = 0;
      frame.set(StandardParameter2.EyeballX, baseX);
      frame.set(StandardParameter2.EyeballY, baseY);
      return;
    }
    frame.set(StandardParameter2.EyeballX, baseX + this.x.value);
    frame.set(StandardParameter2.EyeballY, baseY + this.y.value);
  }
};
var IkiMotion = class {
  /**
   * Everything {@link update} may write, deduplicated, in this order: idle ids
   * (without head and gaze when the model declares an `Idle` group, with
   * EyeballX/Y then listed after them for {@link setGazeTarget}), the curve
   * parameters of every motion group, expression parameters, rig outputs,
   * then chain-segment outputs. May name ids the model lacks (idle writes the
   * standard ids regardless, and the player silently drops writes to unknown
   * ids) — intersect with the model's parameters if you mirror into your own
   * store.
   */
  drivenParameterIds;
  sink;
  idle;
  clips;
  expressions;
  physics;
  chains;
  /** The host gaze's own eye stage; only under a declared Idle group. */
  hostGaze;
  /** Resting value per id; 0 for an undeclared id. */
  rest;
  /** This update's idle, clip and expression writes, in first-write order. */
  frame = /* @__PURE__ */ new Map();
  /** Bound once: `Map.forEach` hands it each entry without a tuple per id. */
  flush = (value, id) => this.sink(id, value);
  prevNowMs = void 0;
  constructor(model, read, sink) {
    const rigs = model.physics ?? [];
    const chains = model.physicsChains ?? [];
    const restPose = new ParameterStore(model.parameters);
    this.sink = sink;
    this.rest = (id) => restPose.get(id);
    this.clips = new ClipPlayer(model.motions, model.parameters);
    this.expressions = new ExpressionPlayer(
      model.expressions,
      model.parameters
    );
    const idleKeeps = this.clips.hasIdleLoop ? (id) => !HEAD_AND_GAZE.has(id) : () => true;
    this.idle = new IdleMotion(
      (id, value) => {
        if (idleKeeps(id)) this.frame.set(id, value);
      },
      { parameters: model.parameters }
    );
    this.hostGaze = this.clips.hasIdleLoop ? new HostGaze() : void 0;
    this.physics = new PhysicsMotion(rigs, model.parameters, read, sink);
    this.chains = new HairChainMotion(
      chains,
      model.parameters,
      model.deformers ?? [],
      read,
      sink
    );
    this.drivenParameterIds = [
      .../* @__PURE__ */ new Set([
        ...this.idle.drivenParameterIds.filter(idleKeeps),
        ...this.hostGaze ? [StandardParameter2.EyeballX, StandardParameter2.EyeballY] : [],
        ...this.clips.parameterIds,
        ...this.expressions.parameterIds,
        ...this.physics.drivenParameterIds,
        ...this.chains.drivenParameterIds
      ])
    ];
  }
  /**
   * Make expression `id` active, fading it in over its `fadeIn` from the
   * current pose: it replaces the active one and blends from that one's
   * current output, as {@link playMotion} does, so nothing dips toward base on
   * the way. Returns false, and changes nothing, for an id the model does not
   * declare. Playing the active id again changes nothing and returns true; an
   * expression never stacks on itself.
   */
  playExpression(id) {
    return this.expressions.play(id);
  }
  /** Fade the active expression, if any, back to base over its `fadeOut`. */
  stopExpression() {
    this.expressions.stop();
  }
  /**
   * Start clip `index` of motion group `group` at once. A running one-shot
   * stops, and the new clip fades in from the old one's last pose. Returns
   * false, and changes nothing, for a group the model does not declare or an
   * index that is not an integer in range. Any group plays one-shot, `Idle`
   * included; there is no queue.
   */
  playMotion(group, index) {
    return this.clips.play(group, index);
  }
  /**
   * The one-shot {@link playMotion} started, while it runs: null before any
   * and from the {@link update} that carries it past its duration on. It runs
   * on the clips' clock, which advances at most `MAX_DT_MS` per update, so
   * after a long frame gap it is still reported until it has really played
   * out. A rejected playMotion leaves it as it was. The engine only reports;
   * which clip may interrupt which is the host's call.
   */
  activeMotion() {
    return this.clips.active();
  }
  /**
   * Hold the gaze on (`x`, `y`), in EyeballX/Y units, until
   * {@link clearGazeTarget}. Each value is clamped to [-1, 1]; a pair with a
   * non-finite value is ignored and changes nothing.
   *
   * Without an `Idle` motion group the idle gaze holds it: the eyes go there
   * and the head follows on the turn and nod, as
   * {@link IdleMotion.setGazeTarget} describes.
   *
   * Under a declared `Idle` group the eyes go there on springs as stiff as
   * the idle eyes', and the head stays the Idle clips'. While a target is
   * set it wins over any EyeballX/Y the Idle clips animate; a one-shot or an
   * expression still composes over it, as over any base. With no target the
   * Idle clips' eyes play untouched.
   */
  setGazeTarget(x, y) {
    this.idle.setGazeTarget(x, y);
    if (this.hostGaze && Number.isFinite(x) && Number.isFinite(y)) {
      this.hostGaze.target = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
    }
  }
  /**
   * Drop the host gaze target; the idle's own gaze resumes. Under a declared
   * `Idle` group the eyes spring back to what the Idle clips write, else to
   * their resting values, and are left there: nothing of the target stays in
   * the store.
   */
  clearGazeTarget() {
    this.idle.clearGazeTarget();
    if (this.hostGaze) this.hostGaze.target = void 0;
  }
  /**
   * Advance everything to the same wall-clock timestamp (milliseconds), in
   * this order:
   *
   * 1. Idle writes blink, the declared brows' blink dip, breath, the ambient
   *    sway (and head and gaze, unless replaced) into this update's frame.
   * 2. The clip stage writes the `Idle` loop, then, under a declared `Idle`
   *    group, the host gaze's eyes ({@link setGazeTarget}), then the one-shot
   *    over both.
   * 3. The expression stage writes the active expression, fading in from the
   *    pose it replaced, or a stop fading back to base.
   * 4. The frame goes to `sink`, each id exactly once, in the order its first
   *    writer gave it: an expression on EyeOpenL is flushed in idle's slot.
   * 5. Physics, then chains. They read their inputs through `read`, so the
   *    springs lag the head this update put on screen (idle sway or clips),
   *    and a chain resolves its anchor from that same pose (which may include
   *    a physics output). Physics outputs are physics-owned: a clip or
   *    expression that writes one is overwritten here.
   *
   * The host writes the signals it owns (lip-sync MouthOpen, brows it drives
   * itself) AFTER update(); the last write wins. That is how lip-sync beats
   * an expression that opens the mouth, and how a host's brow beats idle's
   * blink dip. A host pointer goes through {@link setGazeTarget} instead, so
   * the head follows it (the eyes alone under an `Idle` group).
   *
   * The clips and expressions advance by `clamp(now − prev, 0, MAX_DT_MS)`,
   * 0 on the first update. A non-finite `nowMs` is a dropped frame: idle and
   * both players write nothing and do not advance (physics and chains re-emit
   * their outputs unchanged), and the next finite frame measures from the
   * last finite one, as IdleMotion does.
   */
  update(nowMs) {
    this.frame.clear();
    this.idle.update(nowMs);
    if (Number.isFinite(nowMs)) {
      const dtS = this.prevNowMs === void 0 ? 0 : clamp(nowMs - this.prevNowMs, 0, MAX_DT_MS) / 1e3;
      this.prevNowMs = nowMs;
      this.clips.applyLoop(dtS, this.frame);
      this.hostGaze?.apply(dtS * 1e3, this.frame, this.rest);
      this.clips.applyOneShot(dtS, this.frame, this.rest);
      this.expressions.apply(dtS, this.frame, this.rest);
    }
    this.frame.forEach(this.flush);
    this.physics.update(nowMs);
    this.chains.update(nowMs);
  }
};

// src/folds.ts
import {
  StandardParameter as P
} from "@ikijs/format";

// src/land.ts
var UNIT_QUAD = [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5];
function staticDeformers(model) {
  return (model.deformers ?? []).map(
    (d) => d.kind === "warp" ? { ...d, warps: void 0, warp2d: void 0 } : { ...d, bindings: void 0 }
  );
}
function placement(part, t) {
  return multiply(
    multiply(translate(t.x, t.y), rotate(t.rotation)),
    scale(part.width * t.scaleX, part.height * t.scaleY)
  );
}
function landedPart(part, vertices, deformers, worlds, store) {
  const warpDeformer = deformers.find(
    (d) => d.kind === "warp" && d.id === part.deformer
  );
  const frame = warpDeformer ? warpDeformer.parent : part.deformer;
  const placed = placement(
    part,
    evaluateTransform(part.transform, void 0, store)
  );
  const restPoints = transformGridPoints(
    vertices,
    frame === void 0 ? placed : multiply(worlds.get(frame), placed),
    new Float64Array(vertices.length)
  );
  return {
    part,
    warpDeformer,
    vertices: Float32Array.from(vertices),
    local: new Float32Array(vertices.length),
    landed: new Float32Array(vertices.length),
    restPoints
  };
}
function landPart(landing, store, { worlds, grids }) {
  const { part, warpDeformer, local, landed } = landing;
  applyPartKeyforms(landing.vertices, part.warps, part.warp2d, store, local);
  const placed = placement(
    part,
    evaluateTransform(part.transform, part.bindings, store)
  );
  if (warpDeformer) {
    const grid = grids.get(warpDeformer.id);
    applyWarpToChild(local, placed, warpDeformer.grid, grid, landed);
  } else if (part.deformer !== void 0) {
    const world = worlds.get(part.deformer);
    transformGridPoints(local, multiply(world, placed), landed);
  } else {
    transformGridPoints(local, placed, landed);
  }
  return landed;
}
function landParts(model, values, partIds) {
  const deformers = model.deformers ?? [];
  const restStore = new ParameterStore(model.parameters);
  const store = new ParameterStore(model.parameters);
  for (const [id, value] of Object.entries(values)) store.set(id, value);
  const { worlds } = resolveDeformers(staticDeformers(model), restStore);
  const resolved = resolveDeformers(deformers, store);
  const out = /* @__PURE__ */ new Map();
  for (const id of partIds) {
    const part = model.parts.find((p) => p.id === id);
    if (!part) continue;
    const landing = landedPart(
      part,
      part.mesh?.vertices ?? UNIT_QUAD,
      deformers,
      worlds,
      restStore
    );
    out.set(id, Float32Array.from(landPart(landing, store, resolved)));
  }
  return out;
}

// src/folds.ts
var FLIP = 0;
var COLLAPSE = 0.1;
var ANGLES = [
  P.AngleX,
  P.AngleY,
  P.AngleZ,
  P.BodyAngleX,
  P.BodyAngleY,
  P.BodyAngleZ
];
var CROSSES = [
  [P.EyeOpenLeft],
  [P.EyeOpenRight],
  [P.MouthOpen],
  [P.ArmLeft, P.ArmRight],
  [P.ElbowLeft, P.ElbowRight]
];
var EYE_SMILES = [
  [P.EyeOpenLeft, P.EyeSmileLeft],
  [P.EyeOpenRight, P.EyeSmileRight]
];
function foldPoses(model) {
  const byId = new Map(
    model.parameters.filter((p) => p.min !== p.max).map((p) => [p.id, p])
  );
  const declared = (ids) => ids.flatMap((id) => byId.get(id) ?? []);
  const poses = [];
  const names = /* @__PURE__ */ new Set();
  const add = (values) => {
    const key = JSON.stringify(
      Object.entries(values).sort(([a], [b]) => a < b ? -1 : 1)
    );
    if (names.has(key)) return;
    names.add(key);
    poses.push({ name: poseName(values), values });
  };
  add({});
  for (const p of byId.values()) {
    add({ [p.id]: p.min });
    add({ [p.id]: p.max });
  }
  const lattices = model.parts.flatMap((part) => part.warp2d ?? []);
  for (const { parameter, parameterY, valuesX, valuesY } of lattices) {
    if (!byId.has(parameter) || !byId.has(parameterY)) continue;
    for (const y of valuesY) {
      for (const x of valuesX) add({ [parameter]: x, [parameterY]: y });
    }
  }
  const angles = declared(ANGLES);
  if (angles.length === 0) return poses;
  const expand = (corners, groups) => {
    for (const group of groups) {
      corners = corners.flatMap(
        (values) => ["min", "max"].map((end) => {
          const next = { ...values };
          for (const p of group) next[p.id] = p[end];
          return next;
        })
      );
    }
    return corners;
  };
  const angleCorners = expand(
    [{}],
    angles.map((p) => [p])
  );
  for (const values of angleCorners) add(values);
  const crosses = CROSSES.map(declared).filter((g) => g.length > 0);
  for (const values of expand(angleCorners, crosses)) add(values);
  for (const [open, smile] of EYE_SMILES) {
    const openParam = byId.get(open);
    const smileParam = byId.get(smile);
    if (!openParam || !smileParam) continue;
    const joined = lattices.some(
      (w) => w.parameter === open && w.parameterY === smile || w.parameter === smile && w.parameterY === open
    );
    if (!joined) continue;
    for (const values of angleCorners) {
      add({ ...values, [open]: openParam.min, [smile]: smileParam.max });
    }
  }
  return poses;
}
function poseName(values) {
  const ids = Object.keys(values).sort();
  if (ids.length === 0) return "rest";
  return ids.map((id) => `${id}=${values[id]}`).join(" ");
}
function cornerAreas(points, cols, rows) {
  const stride = cols + 1;
  const out = new Float64Array(cols * rows * 4);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tl = r * stride + c;
      const [tr, bl, br] = [tl + 1, tl + stride, tl + stride + 1];
      const i = (r * cols + c) * 4;
      out[i] = doubledArea(points, bl, br, tl);
      out[i + 1] = doubledArea(points, br, tr, bl);
      out[i + 2] = doubledArea(points, tr, tl, br);
      out[i + 3] = doubledArea(points, tl, bl, tr);
    }
  }
  return out;
}
function doubledArea(points, p, q, s) {
  const ax = points[q * 2] - points[p * 2];
  const ay = points[q * 2 + 1] - points[p * 2 + 1];
  const bx = points[s * 2] - points[p * 2];
  const by = points[s * 2 + 1] - points[p * 2 + 1];
  return ax * by - ay * bx;
}
function triangleAreas(points, indices) {
  const out = new Float64Array(indices.length / 3);
  for (let t = 0; t < out.length; t++) {
    const i = t * 3;
    out[t] = doubledArea(points, indices[i], indices[i + 1], indices[i + 2]);
  }
  return out;
}
function keepLeast(sweep, areas, pose, expected) {
  const slot = expected(sweep.target) ? "expected" : "worst";
  for (let i = 0; i < areas.length; i++) {
    const rest = sweep.restAreas[i];
    if (Math.abs(rest) < sweep.tiny) continue;
    const ratio = areas[i] / rest;
    if (ratio < (sweep[slot]?.ratio ?? Infinity)) {
      sweep[slot] = { ratio, at: i, pose };
    }
  }
}
function partSweep(part, mesh, deformers, worlds, store) {
  const landing = landedPart(part, mesh.vertices, deformers, worlds, store);
  return {
    ...landing,
    target: { kind: "part", id: part.id },
    restAreas: triangleAreas(landing.restPoints, mesh.indices),
    tiny: 1e-9 * part.width * part.height,
    indices: mesh.indices
  };
}
function checkFolds(model, options = {}) {
  const poses = options.poses ?? foldPoses(model);
  const deformers = model.deformers ?? [];
  const restStore = new ParameterStore(model.parameters);
  const { worlds } = resolveDeformers(staticDeformers(model), restStore);
  const gridSweeps = [];
  for (const d of deformers) {
    if (d.kind !== "warp") continue;
    const { cols, rows, points } = d.grid;
    const width = points[cols * 2] - points[0];
    const height = points[1] - points[rows * (cols + 1) * 2 + 1];
    gridSweeps.push({
      deformer: d,
      target: { kind: "deformer", id: d.id },
      restAreas: cornerAreas(points, cols, rows),
      // The validator tolerates 1e-6 of jitter, which can zero a corner's area.
      tiny: 1e-9 * width * height
    });
  }
  const partSweeps = model.parts.flatMap(
    (part) => part.mesh ? [partSweep(part, part.mesh, deformers, worlds, restStore)] : []
  );
  for (const pose of poses) {
    const store = new ParameterStore(model.parameters);
    for (const [id, v] of Object.entries(pose.values)) store.set(id, v);
    const value = (id) => store.get(id);
    const expected = (target2) => options.expected?.(target2, pose, value) === true;
    for (const sweep of gridSweeps) {
      const { cols, rows } = sweep.deformer.grid;
      const areas = cornerAreas(
        deformWarpGrid(sweep.deformer, store),
        cols,
        rows
      );
      keepLeast(sweep, areas, pose, expected);
    }
    const resolved = resolveDeformers(deformers, store);
    for (const sweep of partSweeps) {
      const areas = triangleAreas(
        landPart(sweep, store, resolved),
        sweep.indices
      );
      keepLeast(sweep, areas, pose, expected);
    }
  }
  const targets = [
    ...gridSweeps.map((sweep) => {
      const { parent } = sweep.deformer;
      const world = parent === void 0 ? void 0 : worlds.get(parent);
      return foldTarget(
        sweep,
        (least) => cellHit(sweep.deformer, least, world)
      );
    }),
    ...partSweeps.map(
      (sweep) => foldTarget(sweep, (least) => triangleHit(sweep, least))
    )
  ];
  const offenders = targets.filter((t) => t.kind !== "ok").sort((a, b) => a.worst.ratio - b.worst.ratio);
  return {
    poses: poses.length,
    thresholds: { flip: FLIP, collapse: COLLAPSE },
    targets,
    offenders
  };
}
function foldTarget(sweep, hit) {
  const worst = sweep.worst && hit(sweep.worst);
  const expected = sweep.expected && hit(sweep.expected);
  return { target: sweep.target, kind: classify(worst), worst, expected };
}
function cellHit(d, least, parent) {
  const { cols, points } = d.grid;
  const cell = Math.floor(least.at / 4);
  const col = cell % cols;
  const row = Math.floor(cell / cols);
  const stride = cols + 1;
  let x = 0;
  let y = 0;
  for (const i of [
    row * stride + col,
    row * stride + col + 1,
    (row + 1) * stride + col,
    (row + 1) * stride + col + 1
  ]) {
    x += points[i * 2] / 4;
    y += points[i * 2 + 1] / 4;
  }
  const rest = parent ? {
    x: parent[0] * x + parent[2] * y + parent[4],
    y: parent[1] * x + parent[3] * y + parent[5]
  } : { x, y };
  return { ratio: least.ratio, where: { col, row }, pose: least.pose, rest };
}
function triangleHit(sweep, least) {
  const { indices, restPoints } = sweep;
  let x = 0;
  let y = 0;
  for (let k = 0; k < 3; k++) {
    const i = indices[least.at * 3 + k];
    x += restPoints[i * 2] / 3;
    y += restPoints[i * 2 + 1] / 3;
  }
  return {
    ratio: least.ratio,
    where: { triangle: least.at },
    pose: least.pose,
    rest: { x, y }
  };
}
function classify(worst) {
  if (worst === void 0) return "ok";
  if (worst.ratio <= FLIP) return "flip";
  if (worst.ratio < COLLAPSE) return "collapse";
  return "ok";
}

// src/physics-check.ts
import {
  physicsInputs as physicsInputs2
} from "@ikijs/format";

// src/physics-runs.ts
var FRAME_MS = FIXED_DT_S * 1e3 * (1 + 1e-9);
var STEP_FRAMES = 300;
var IDLE_FRAMES = 1800;
var IDLE_SEED = 1;
var MIN_TURN = 1e-9;
function run(model, store, rigs, chains, frames, excite) {
  const raw = /* @__PURE__ */ new Map();
  const read = (id) => store.get(id);
  const sink = (id, value) => {
    let trace = raw.get(id);
    if (trace === void 0) raw.set(id, trace = []);
    trace.push(value);
    store.set(id, value);
  };
  const { parameters } = model;
  const drivers = [
    new PhysicsMotion(rigs, parameters, read, sink),
    new HairChainMotion(chains, parameters, model.deformers ?? [], read, sink)
  ];
  for (let frame = 0; frame <= frames; frame++) {
    const nowMs = frame * FRAME_MS;
    excite(frame, nowMs);
    for (const driver of drivers) driver.update(nowMs);
  }
  const readings = /* @__PURE__ */ new Map();
  for (const driver of drivers) {
    driver.drivenParameterIds.forEach((id, i) => {
      const param = parameters.find((p) => p.id === id);
      readings.set(id, readTrace(raw.get(id), param, driver.resets[i]));
    });
  }
  return readings;
}
function readTrace(raw, param, resets) {
  const rest = clamp(param.default, param.min, param.max);
  const reading = {
    peak: 0,
    at: 0,
    final: rest,
    values: [],
    lo: rest,
    hi: rest,
    pinned: { frames: 0, end: "max" },
    resets
  };
  const seen = /* @__PURE__ */ new Set([rest]);
  let outside = 0;
  let end = "max";
  raw.forEach((value, frame) => {
    const held = clamp(value, param.min, param.max);
    if (Math.abs(held - rest) > Math.abs(reading.peak)) {
      reading.peak = held - rest;
      reading.at = frame * FIXED_DT_S;
    }
    if (!seen.has(held)) {
      seen.add(held);
      reading.values.push(held);
    }
    reading.lo = Math.min(reading.lo, held);
    reading.hi = Math.max(reading.hi, held);
    reading.final = held;
    if (value >= param.min && value <= param.max) {
      outside = 0;
      return;
    }
    const side = value < param.min ? "min" : "max";
    if (outside === 0 || side !== end) {
      outside = 0;
      end = side;
    }
    outside++;
    if (outside > reading.pinned.frames) {
      reading.pinned = { frames: outside, end };
    }
  });
  return reading;
}
function farEnd(param) {
  if (param.min === param.max) return void 0;
  const rest = clamp(param.default, param.min, param.max);
  return param.max - rest >= rest - param.min ? param.max : param.min;
}
function stepRun(model, rigs, chains, values) {
  const store = new ParameterStore(model.parameters);
  return run(model, store, rigs, chains, STEP_FRAMES, (frame) => {
    if (frame !== 1) return;
    for (const [id, v] of Object.entries(values)) store.set(id, v);
  });
}
function idleRun(model) {
  const store = new ParameterStore(model.parameters);
  const idle = new IdleMotion((id, v) => store.set(id, v), {
    rng: lcg(IDLE_SEED),
    parameters: model.parameters
  });
  return run(
    model,
    store,
    model.physics ?? [],
    model.physicsChains ?? [],
    IDLE_FRAMES,
    (_, nowMs) => idle.update(nowMs)
  );
}
function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223 >>> 0;
    return state / 2 ** 32;
  };
}
function anchorInputs(model, chain) {
  const store = new ParameterStore(model.parameters);
  const angle = () => {
    const { worlds } = resolveDeformers(model.deformers ?? [], store);
    const world = worlds.get(chain.anchorDeformer);
    return Math.atan2(world[1], world[0]);
  };
  const rest = angle();
  const found = [];
  for (const p of model.parameters) {
    const probes = new Set(
      [p.max, p.min, ...stopsOf(model, p.id)].map(
        (v) => clamp(v, p.min, p.max)
      )
    );
    probes.delete(store.get(p.id));
    let most = 0;
    let best;
    for (const value of probes) {
      store.set(p.id, value);
      const d = angle() - rest;
      const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      if (turn <= most + MIN_TURN) continue;
      [most, best] = [turn, { parameter: p.id, value }];
    }
    store.reset();
    if (best) found.push(best);
  }
  return found;
}
function stopsOf(model, parameter) {
  const stops = /* @__PURE__ */ new Set();
  for (const d of model.deformers ?? []) {
    if (d.kind !== "warp") continue;
    for (const w of d.warps ?? []) {
      if (w.parameter !== parameter) continue;
      for (const k of w.keyforms) stops.add(k.value);
    }
    const { warp2d } = d;
    if (warp2d?.parameter === parameter) {
      for (const v of warp2d.valuesX) stops.add(v);
    }
    if (warp2d?.parameterY === parameter) {
      for (const v of warp2d.valuesY) stops.add(v);
    }
  }
  return [...stops].sort((a, b) => a - b);
}

// src/physics-check.ts
var DISPLACEMENT_PX = 1;
var PINNED_FRAMES = 60;
var TOLERANCE = 1e-9;
function checkPhysics(model) {
  const idle = idleRun(model);
  const displace = displacer(model);
  const idleExcitation = (output) => {
    const reading = idle.get(output.id);
    return {
      name: "the idle",
      reading,
      displacementPx: displace(output, reading.values)
    };
  };
  const param = (id) => model.parameters.find((p) => p.id === id);
  const springs = (model.physics ?? []).map((rig) => {
    const inputs = physicsInputs2(rig).map((i) => param(i.parameter));
    const ids = inputs.map((p) => p.id);
    const output = param(rig.output.parameter);
    const ranged = inputs.flatMap((input) => {
      const far = farEnd(input);
      return far === void 0 ? [] : [{ [input.id]: far }];
    });
    const settings = ranged.length === 0 ? [{}] : ranged;
    const steps = settings.map((values) => {
      const reading = stepRun(model, [rig], [], values).get(output.id);
      const setting = inputs.length === 1 ? [] : Object.entries(values).map(([id, v]) => `${id}=${v}`);
      return {
        name: ["the step", ...setting].join(" "),
        reading,
        displacementPx: displace(output, reading.values),
        values
      };
    });
    const atIdle = idleExcitation(output);
    const clean = steps.filter((s) => !unstableWhy(output, [s]));
    return target(model, {
      rig: { kind: "spring", id: rig.id },
      input: ids,
      output,
      step: mostMoving(clean.length > 0 ? clean : steps),
      idle: atIdle,
      unstable: springWhy(rig) ?? unstableWhy(output, [...steps, atIdle]),
      inert: ranged.length === 0 ? `${ids.join(", ")} ${ids.length === 1 ? "has" : "have"} no range` : void 0
    });
  });
  const chains = (model.physicsChains ?? []).flatMap((chain) => {
    const candidates = anchorInputs(model, chain);
    const settings = candidates.length === 0 ? [{}] : candidates.map((c) => ({ [c.parameter]: c.value }));
    const runs = settings.map((values) => ({
      values,
      readings: stepRun(model, [], [chain], values)
    }));
    return chain.segments.map((segment, i) => {
      const output = param(segment.output.parameter);
      const steps = runs.map(({ values, readings }) => {
        const reading = readings.get(output.id);
        const setting = Object.entries(values).map(([id, v]) => `${id}=${v}`);
        return {
          name: ["the step", ...setting].join(" "),
          reading,
          displacementPx: displace(output, reading.values),
          values
        };
      });
      const atIdle = idleExcitation(output);
      const clean = steps.filter((s) => !unstableWhy(output, [s]));
      return target(model, {
        rig: { kind: "chain", id: chain.id, segment: i },
        input: candidates.map((c) => c.parameter),
        output,
        step: mostMoving(clean.length > 0 ? clean : steps),
        idle: atIdle,
        unstable: unstableWhy(output, [...steps, atIdle]),
        inert: candidates.length === 0 ? `nothing turns anchor ${chain.anchorDeformer}` : void 0
      });
    });
  });
  const targets = [...springs, ...chains];
  return {
    thresholds: {
      displacementPx: DISPLACEMENT_PX,
      pinnedFrames: PINNED_FRAMES
    },
    targets,
    offenders: [
      ...targets.filter((t) => t.kind === "unstable"),
      ...targets.filter((t) => t.kind === "frozen")
    ]
  };
}
function target(model, t) {
  const { step, idle, output } = t;
  const drives = drivesOf(model, output.id);
  const px = Math.floor(step.displacementPx * 10) / 10;
  const still = step.displacementPx < DISPLACEMENT_PX ? `moves ${px.toFixed(1)} model px over ${step.name}` : void 0;
  const frozen = drives.length === 0 ? "drives nothing" : t.inert ?? still;
  const { peak, at: at2, final } = step.reading;
  return {
    rig: t.rig,
    input: t.input,
    output: output.id,
    drives,
    kind: t.unstable ? "unstable" : frozen ? "frozen" : "ok",
    why: t.unstable ?? frozen,
    step: {
      values: step.values,
      peak,
      at: at2,
      final,
      displacementPx: step.displacementPx
    },
    idle: {
      peak: Math.abs(idle.reading.peak),
      at: idle.reading.at,
      displacementPx: idle.displacementPx
    }
  };
}
function mostMoving(steps) {
  return steps.reduce((best, s) => {
    if (s.displacementPx !== best.displacementPx) {
      return s.displacementPx > best.displacementPx ? s : best;
    }
    return Math.abs(s.reading.peak) > Math.abs(best.reading.peak) ? s : best;
  });
}
function drivesOf(model, output) {
  const parts = model.parts.filter(
    (p) => [
      ...(p.bindings ?? []).map((b) => b.parameter),
      ...(p.warps ?? []).map((w) => w.parameter),
      p.warp2d?.parameter,
      p.warp2d?.parameterY
    ].includes(output)
  );
  const deformers = (model.deformers ?? []).filter(
    (d) => (d.kind === "warp" ? [
      ...(d.warps ?? []).map((w) => w.parameter),
      d.warp2d?.parameter,
      d.warp2d?.parameterY
    ] : (d.bindings ?? []).map((b) => b.parameter)).includes(output)
  );
  return [
    ...parts.map((p) => ({ kind: "part", id: p.id })),
    ...deformers.map((d) => ({ kind: "deformer", id: d.id }))
  ];
}
function springStepRadius({ mass, stiffness, damping }) {
  const k = FIXED_DT_S * FIXED_DT_S * stiffness / mass;
  const c = FIXED_DT_S * damping / mass;
  const trace = 2 - k - c;
  const det = 1 - c;
  const disc = trace * trace - 4 * det;
  const radius = disc >= 0 ? (Math.abs(trace) + Math.sqrt(disc)) / 2 : Math.sqrt(det);
  return { radius, k };
}
function springWhy(rig) {
  const { radius, k } = springStepRadius(rig);
  if (radius > 1 + TOLERANCE) {
    let digits = 2;
    while (Number(radius.toFixed(digits)) <= 1) digits++;
    return `spring step map radius ${radius.toFixed(digits)} over 1 at 1/60 s`;
  }
  if (rig.damping === 0 && k >= 4 - TOLERANCE) {
    return `spring on its undamped boundary, dt\xB2k/m ${k.toFixed(2)}`;
  }
  return void 0;
}
function unstableWhy(output, excitations) {
  for (const { name, reading } of excitations) {
    const n = reading.resets;
    if (n === 0) continue;
    return `finiteness guard reset it ${n} time${n === 1 ? "" : "s"} in ${name}`;
  }
  for (const { name, reading } of excitations) {
    const { frames, end } = reading.pinned;
    if (frames < PINNED_FRAMES) continue;
    return `pinned at ${output.id} ${end} ${output[end]} for ${frames} frames of ${name}`;
  }
  return void 0;
}
function displacer(model) {
  const deformers = model.deformers ?? [];
  const store = new ParameterStore(model.parameters);
  const { worlds } = resolveDeformers(staticDeformers(model), store);
  const landings = model.parts.map(
    (part) => landedPart(
      part,
      part.mesh?.vertices ?? UNIT_QUAD,
      deformers,
      worlds,
      store
    )
  );
  const atRest = resolveDeformers(deformers, store);
  const baselines = landings.map(
    (l) => Float32Array.from(landPart(l, store, atRest))
  );
  return (output, values) => {
    let most = 0;
    const affected = affectedParts(model, output.id);
    for (const value of values) {
      store.set(output.id, value);
      const resolved = resolveDeformers(deformers, store);
      landings.forEach((landing, i) => {
        if (!affected.has(landing.part)) return;
        const landed = landPart(landing, store, resolved);
        most = Math.max(most, farthestSq(landed, baselines[i]));
      });
    }
    store.reset();
    for (const { companion, stops, indices } of companions(model, output.id)) {
      for (const stop of stops) {
        store.set(companion, stop);
        const atStop = resolveDeformers(deformers, store);
        const bases = indices.map(
          (i) => Float32Array.from(landPart(landings[i], store, atStop))
        );
        for (const value of values) {
          store.set(output.id, value);
          const resolved = resolveDeformers(deformers, store);
          indices.forEach((i, k) => {
            most = Math.max(
              most,
              farthestSq(landPart(landings[i], store, resolved), bases[k])
            );
          });
        }
        store.reset();
      }
    }
    return Math.sqrt(most);
  };
}
function farthestSq(landed, base) {
  let most = 0;
  for (let j = 0; j < landed.length; j += 2) {
    const dx = landed[j] - base[j];
    const dy = landed[j + 1] - base[j + 1];
    most = Math.max(most, dx * dx + dy * dy);
  }
  return most;
}
function companions(model, output) {
  const pairs = /* @__PURE__ */ new Map();
  model.parts.forEach((p, i) => {
    const w = p.warp2d;
    if (w === void 0) return;
    const [companion, stops] = w.parameter === output && w.parameterY !== output ? [w.parameterY, w.valuesY] : w.parameterY === output && w.parameter !== output ? [w.parameter, w.valuesX] : [void 0, []];
    if (companion === void 0) return;
    const pair = pairs.get(companion) ?? { stops: /* @__PURE__ */ new Set(), indices: [] };
    stops.forEach((v) => pair.stops.add(v));
    pair.indices.push(i);
    pairs.set(companion, pair);
  });
  return [...pairs].map(([companion, { stops, indices }]) => {
    const rest = model.parameters.find((q) => q.id === companion)?.default;
    return {
      companion,
      stops: [...stops].filter((v) => v !== rest).sort((a, b) => a - b),
      indices
    };
  });
}
function affectedParts(model, output) {
  const deformers = new Map((model.deformers ?? []).map((d) => [d.id, d]));
  const reads = (d) => (d.kind === "warp" ? [
    ...(d.warps ?? []).map((w) => w.parameter),
    d.warp2d?.parameter,
    d.warp2d?.parameterY
  ] : (d.bindings ?? []).map((b) => b.parameter)).includes(output);
  const hung = (id) => {
    for (let d = id && deformers.get(id); d; d = d.parent && deformers.get(d.parent)) {
      if (reads(d)) return true;
    }
    return false;
  };
  return new Set(
    model.parts.filter(
      (p) => [
        ...(p.bindings ?? []).map((b) => b.parameter),
        ...(p.warps ?? []).map((w) => w.parameter),
        p.warp2d?.parameter,
        p.warp2d?.parameterY
      ].includes(output) || hung(p.deformer)
    )
  );
}
export {
  HairChainMotion,
  IdleMotion,
  IkiMotion,
  IkiPlayer,
  ParameterStore,
  PhysicsMotion,
  checkFolds,
  checkPhysics,
  foldPoses,
  landParts,
  multiply,
  occlusionAmount,
  rotate,
  scale,
  toMat3,
  translate
};
//# sourceMappingURL=index.mjs.map