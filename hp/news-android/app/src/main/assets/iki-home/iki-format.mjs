// src/animations.ts
var IDLE_MOTION_GROUP = "Idle";
var DEFAULT_FADE_SECONDS = 0.4;

// src/types.ts
var IKI_FORMAT_VERSION = 1;
var IKI_GENERATOR_LABEL_MAX = 128;

// src/parameters.ts
var StandardParameter = {
  /** Mouth open amount for lip-sync (0 closed .. 1 open). */
  MouthOpen: "ParamMouthOpenY",
  /** Mouth form / smile (-1 .. 1). */
  MouthForm: "ParamMouthForm",
  /** Left eye open (0 closed .. 1 open). Drive with the right eye for a blink. */
  EyeOpenLeft: "ParamEyeLOpen",
  /** Right eye open (0 closed .. 1 open). */
  EyeOpenRight: "ParamEyeROpen",
  /** Left eye's smile (0 .. 1): the shape the eye shuts into, from the
   *  downward curve of a resting shut eye at 0 to the upward arch of a
   *  laughing one at 1. An open eye looks the same at either. */
  EyeSmileLeft: "ParamEyeLSmile",
  /** Right eye's smile (0 .. 1). */
  EyeSmileRight: "ParamEyeRSmile",
  /** Eyeball gaze, horizontal (-1 .. 1). */
  EyeballX: "ParamEyeBallX",
  /** Eyeball gaze, vertical (-1 .. 1). */
  EyeballY: "ParamEyeBallY",
  /** Head angle, horizontal degrees. */
  AngleX: "ParamAngleX",
  /** Head angle, vertical degrees. */
  AngleY: "ParamAngleY",
  /** Head tilt / roll degrees. Positive tilts the top of the head toward the
   *  viewer's right (clockwise on screen), matching Live2D's ParamAngleZ so a
   *  host's head-tracking maps 1:1; note this is the opposite sense from the
   *  CCW-positive brow angles below. */
  AngleZ: "ParamAngleZ",
  /** Body turn, degrees (-10 .. 10). Positive turns the body toward the
   *  viewer's right, as AngleX does the head. */
  BodyAngleX: "ParamBodyAngleX",
  /** Body lean, degrees (-10 .. 10). Positive moves the upper body up, negative bows. */
  BodyAngleY: "ParamBodyAngleY",
  /** Body tilt, degrees (-10 .. 10). Positive tilts the top toward the viewer's
   *  right (clockwise on screen), as AngleZ does the head. */
  BodyAngleZ: "ParamBodyAngleZ",
  /** Idle breath (0 .. 1), cycled by the host. */
  Breath: "ParamBreath",
  /** Ambient sway (-1 .. 1): a slow zero-mean drift the idle writes for physics
   *  rigs to follow (the auto-rig's hair in idle). Not a wind: no bias. Stays
   *  procedural under a declared Idle group, as Breath does. */
  AmbientSway: "ParamAmbientSway",
  /** Left brow vertical raise/lower (-1 down .. 1 up). */
  BrowLeftY: "ParamBrowLY",
  /** Right brow vertical raise/lower (-1 down .. 1 up). */
  BrowRightY: "ParamBrowRY",
  /** Left brow tilt (-1 .. 1, CCW-positive). */
  BrowLeftAngle: "ParamBrowLAngle",
  /** Right brow tilt (-1 .. 1, CCW-positive). */
  BrowRightAngle: "ParamBrowRAngle",
  /** Cheek blush strength (0 .. 1), raised by an expression. */
  Cheek: "ParamCheek",
  /** The front hair's horizontal sway. Physics OUTPUT — driven by the spring, not set by the host. */
  HairSwayX: "ParamHairSwayX",
  /** The front hair's sway behind a head tilt. Physics OUTPUT — driven by the spring, not set by the host. */
  HairSwayZ: "ParamHairSwayZ",
  /** The back hair's sway behind the head turn, tilt and the ambient drift, one spring slower than the front hair's so the two layers swing out of phase. Physics OUTPUT — driven by the spring, not set by the host. */
  HairBackSway: "ParamHairBackSway",
  /** Left shoulder, degrees. Positive raises the arm outward (mirrored on the right). */
  ArmLeft: "ParamArmL",
  /** Right shoulder, degrees. Positive raises the arm outward (mirrored on the left). */
  ArmRight: "ParamArmR",
  /** Left elbow, degrees. Positive bends the forearm toward the body (the flexion of a hanging arm), negative a little outward (mirrored on the right). */
  ElbowLeft: "ParamElbowL",
  /** Right elbow, degrees. Positive bends the forearm toward the body (the flexion of a hanging arm), negative a little outward (mirrored on the left). */
  ElbowRight: "ParamElbowR",
  /** Left pose-forearm switch (0 .. 1): 0 the hanging forearm, 1 the drawn pose forearm, between them a crossfade of the two. Declared by auto-rigged models with a pose forearm. */
  ArmPoseLeft: "ParamArmPoseL",
  /** Right pose-forearm switch (0 .. 1): 0 the hanging forearm, 1 the drawn pose forearm, between them a crossfade of the two. Declared by auto-rigged models with a pose forearm. */
  ArmPoseRight: "ParamArmPoseR",
  /** Left pose forearm's own small rotation about the elbow, degrees. Positive tips the raised hand outward, away from the body (mirrored on the right). */
  ArmPoseAngleLeft: "ParamArmPoseAngleL",
  /** Right pose forearm's own small rotation about the elbow, degrees. Positive tips the raised hand outward, away from the body (mirrored on the left). */
  ArmPoseAngleRight: "ParamArmPoseAngleR"
};

// src/physics.ts
function physicsInputs(rig) {
  return rig.inputs ?? [rig.input];
}

// src/validate-primitives.ts
var IkiFormatError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "IkiFormatError";
  }
};
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function num(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new IkiFormatError(`${path} must be a finite number`);
  }
  return value;
}
function str(value, path) {
  if (typeof value !== "string" || value.length === 0) {
    throw new IkiFormatError(`${path} must be a non-empty string`);
  }
  return value;
}

// src/validate-animations.ts
var EXPRESSION_BLENDS = /* @__PURE__ */ new Set([
  "add",
  "multiply",
  "overwrite"
]);
var INTERPOLATIONS = /* @__PURE__ */ new Set(["linear", "smooth"]);
var IDLE_PROCEDURAL = /* @__PURE__ */ new Set([
  StandardParameter.EyeOpenLeft,
  StandardParameter.EyeOpenRight,
  StandardParameter.Breath,
  StandardParameter.AmbientSway
]);
function parseDescription(value, path) {
  const description = str(value, path);
  if (description.trim() === "") {
    throw new IkiFormatError(`${path} must contain a non-whitespace character`);
  }
  return description;
}
function parseFadeSeconds(value, path) {
  const seconds = num(value, path);
  if (seconds < 0) {
    throw new IkiFormatError(`${path} must be >= 0`);
  }
  return seconds;
}
function parseExpressionParameter(value, path, declaredIds) {
  if (!isObject(value)) {
    throw new IkiFormatError(`${path} must be an object`);
  }
  const parameter = str(value.parameter, `${path}.parameter`);
  if (!declaredIds.has(parameter)) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  const result = {
    parameter,
    value: num(value.value, `${path}.value`)
  };
  if (value.blend !== void 0) {
    if (typeof value.blend !== "string" || !EXPRESSION_BLENDS.has(value.blend)) {
      throw new IkiFormatError(
        `${path}.blend must be one of ${[...EXPRESSION_BLENDS].join(", ")}`
      );
    }
    result.blend = value.blend;
  }
  return result;
}
function parseExpression(value, path, declaredIds) {
  if (!isObject(value)) {
    throw new IkiFormatError(`${path} must be an object`);
  }
  const expression = {
    id: str(value.id, `${path}.id`),
    description: parseDescription(value.description, `${path}.description`),
    parameters: []
  };
  if (value.fadeIn !== void 0) {
    expression.fadeIn = parseFadeSeconds(value.fadeIn, `${path}.fadeIn`);
  }
  if (value.fadeOut !== void 0) {
    expression.fadeOut = parseFadeSeconds(value.fadeOut, `${path}.fadeOut`);
  }
  if (!Array.isArray(value.parameters) || value.parameters.length === 0) {
    throw new IkiFormatError(`${path}.parameters must be a non-empty array`);
  }
  const seen = /* @__PURE__ */ new Set();
  expression.parameters = value.parameters.map((p, i) => {
    const at = `${path}.parameters[${i}]`;
    const parsed = parseExpressionParameter(p, at, declaredIds);
    if (seen.has(parsed.parameter)) {
      throw new IkiFormatError(
        `${at}.parameter "${parsed.parameter}" duplicates an earlier parameter in this expression`
      );
    }
    seen.add(parsed.parameter);
    return parsed;
  });
  return expression;
}
function parseExpressions(value, declaredIds) {
  if (!Array.isArray(value)) {
    throw new IkiFormatError("expressions must be an array");
  }
  const ids = /* @__PURE__ */ new Set();
  return value.map((e, i) => {
    const expression = parseExpression(e, `expressions[${i}]`, declaredIds);
    if (ids.has(expression.id)) {
      throw new IkiFormatError(
        `expressions[${i}].id "${expression.id}" duplicates an earlier expression id`
      );
    }
    ids.add(expression.id);
    return expression;
  });
}
function parseMotionKeys(value, path, duration) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new IkiFormatError(`${path} must be a non-empty array`);
  }
  let previous = -Infinity;
  return value.map((k, i) => {
    const at = `${path}[${i}]`;
    if (!Array.isArray(k) || k.length !== 2) {
      throw new IkiFormatError(`${at} must be a [t, value] pair`);
    }
    const t = num(k[0], `${at}[0]`);
    const v = num(k[1], `${at}[1]`);
    if (t < 0 || t > duration) {
      throw new IkiFormatError(`${at}[0] must be within [0, duration]`);
    }
    if (t <= previous) {
      throw new IkiFormatError(
        `${at}[0] must be greater than the previous key's t`
      );
    }
    previous = t;
    return [t, v];
  });
}
function parseMotionClip(value, path, declaredIds, idle) {
  if (!isObject(value)) {
    throw new IkiFormatError(`${path} must be an object`);
  }
  const description = parseDescription(
    value.description,
    `${path}.description`
  );
  const duration = num(value.duration, `${path}.duration`);
  if (duration <= 0) {
    throw new IkiFormatError(`${path}.duration must be > 0`);
  }
  const clip = { description, duration, curves: [] };
  for (const field of ["fadeIn", "fadeOut"]) {
    if (value[field] === void 0) continue;
    const seconds = parseFadeSeconds(value[field], `${path}.${field}`);
    if (seconds > duration) {
      throw new IkiFormatError(`${path}.${field} must not exceed duration`);
    }
    clip[field] = seconds;
  }
  if (!Array.isArray(value.curves) || value.curves.length === 0) {
    throw new IkiFormatError(`${path}.curves must be a non-empty array`);
  }
  const seen = /* @__PURE__ */ new Set();
  clip.curves = value.curves.map((c, i) => {
    const at = `${path}.curves[${i}]`;
    if (!isObject(c)) {
      throw new IkiFormatError(`${at} must be an object`);
    }
    const parameter = str(c.parameter, `${at}.parameter`);
    if (!declaredIds.has(parameter)) {
      throw new IkiFormatError(
        `${at}.parameter "${parameter}" is not a declared parameter`
      );
    }
    if (idle && IDLE_PROCEDURAL.has(parameter)) {
      throw new IkiFormatError(
        `${at}.parameter "${parameter}" stays procedural: an Idle clip may not animate blink, breath or the ambient sway`
      );
    }
    if (seen.has(parameter)) {
      throw new IkiFormatError(
        `${at}.parameter "${parameter}" duplicates an earlier curve in this clip`
      );
    }
    seen.add(parameter);
    const curve = {
      parameter,
      keys: parseMotionKeys(c.keys, `${at}.keys`, duration)
    };
    if (c.interpolation !== void 0) {
      if (typeof c.interpolation !== "string" || !INTERPOLATIONS.has(c.interpolation)) {
        throw new IkiFormatError(
          `${at}.interpolation must be one of ${[...INTERPOLATIONS].join(", ")}`
        );
      }
      curve.interpolation = c.interpolation;
    }
    return curve;
  });
  return clip;
}
function parseMotions(value, declaredIds) {
  if (!isObject(value)) {
    throw new IkiFormatError("motions must be an object");
  }
  return Object.fromEntries(
    Object.keys(value).map((group) => {
      const at = `motions[${JSON.stringify(group)}]`;
      if (group === "") {
        throw new IkiFormatError(`${at} group name must be non-empty`);
      }
      const clips = value[group];
      if (!Array.isArray(clips) || clips.length === 0) {
        throw new IkiFormatError(`${at} must be a non-empty array`);
      }
      const idle = group === IDLE_MOTION_GROUP;
      return [
        group,
        clips.map(
          (c, i) => parseMotionClip(c, `${at}[${i}]`, declaredIds, idle)
        )
      ];
    })
  );
}

// src/validate.ts
var TRANSFORM_CHANNELS = /* @__PURE__ */ new Set([
  "translateX",
  "translateY",
  "rotate",
  "scaleX",
  "scaleY",
  "opacity"
]);
var MATRIX_CHANNELS = /* @__PURE__ */ new Set([
  "translateX",
  "translateY",
  "rotate",
  "scaleX",
  "scaleY"
]);
function parseNumberArray(value, path) {
  if (!Array.isArray(value)) {
    throw new IkiFormatError(`${path} must be an array`);
  }
  const out = [];
  for (let i = 0; i < value.length; i++)
    out.push(num(value[i], `${path}[${i}]`));
  return out;
}
function parseMesh(value, path) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const vertices = parseNumberArray(value.vertices, `${path}.vertices`);
  const uvs = parseNumberArray(value.uvs, `${path}.uvs`);
  const indices = parseNumberArray(value.indices, `${path}.indices`);
  const componentCount = vertices.length;
  const vertexCount = componentCount / 2;
  if (componentCount % 2 !== 0) {
    throw new IkiFormatError(
      `${path}.vertices must have an even length (x,y pairs)`
    );
  }
  if (componentCount < 6) {
    throw new IkiFormatError(
      `${path}.vertices must describe at least 3 vertices`
    );
  }
  if (vertexCount > 65536) {
    throw new IkiFormatError(`${path}.vertices exceeds the 65536-vertex limit`);
  }
  if (uvs.length !== componentCount) {
    throw new IkiFormatError(`${path}.uvs length must equal vertices length`);
  }
  for (let i = 0; i < uvs.length; i++) {
    if (uvs[i] < 0 || uvs[i] > 1) {
      throw new IkiFormatError(`${path}.uvs[${i}] must be a number in 0..1`);
    }
  }
  if (indices.length === 0 || indices.length % 3 !== 0) {
    throw new IkiFormatError(
      `${path}.indices length must be a positive multiple of 3`
    );
  }
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    if (!Number.isInteger(v) || v < 0 || v > vertexCount - 1) {
      throw new IkiFormatError(`${path}.indices[${i}] ${v} is out of range`);
    }
  }
  return { vertices, uvs, indices };
}
function parseKeyform(value, path, componentCount) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const kfValue = num(value.value, `${path}.value`);
  const offsets = parseNumberArray(value.offsets, `${path}.offsets`);
  if (offsets.length !== componentCount) {
    throw new IkiFormatError(
      `${path}.offsets length must equal mesh vertices length`
    );
  }
  return { value: kfValue, offsets };
}
function parseWarp(value, path, paramDescriptors, componentCount) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const parameter = str(value.parameter, `${path}.parameter`);
  const descriptor = paramDescriptors.get(parameter);
  if (!descriptor) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  if (!Array.isArray(value.keyforms) || value.keyforms.length === 0) {
    throw new IkiFormatError(`${path}.keyforms must be a non-empty array`);
  }
  const keyforms = value.keyforms.map(
    (kf, i) => parseKeyform(kf, `${path}.keyforms[${i}]`, componentCount)
  );
  const { min, max } = descriptor;
  for (let i = 0; i < keyforms.length; i++) {
    const v = keyforms[i].value;
    if (v < min || v > max) {
      throw new IkiFormatError(
        `${path}.keyforms[${i}].value ${v} is outside parameter "${parameter}" range [${min},${max}]`
      );
    }
  }
  for (let i = 1; i < keyforms.length; i++) {
    if (keyforms[i].value <= keyforms[i - 1].value) {
      throw new IkiFormatError(
        `${path}.keyforms must be sorted ascending by value`
      );
    }
  }
  return { parameter, keyforms };
}
function parseGridKeyform(value, path, pointComponentCount) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const kfValue = num(value.value, `${path}.value`);
  const offsets = parseNumberArray(value.offsets, `${path}.offsets`);
  if (offsets.length !== pointComponentCount) {
    throw new IkiFormatError(
      `${path}.offsets length must equal grid.points length`
    );
  }
  return { value: kfValue, offsets };
}
function parseGridWarp(value, path, paramDescriptors, pointComponentCount) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const parameter = str(value.parameter, `${path}.parameter`);
  const descriptor = paramDescriptors.get(parameter);
  if (!descriptor) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  if (!Array.isArray(value.keyforms) || value.keyforms.length === 0) {
    throw new IkiFormatError(`${path}.keyforms must be a non-empty array`);
  }
  const keyforms = value.keyforms.map(
    (kf, i) => parseGridKeyform(kf, `${path}.keyforms[${i}]`, pointComponentCount)
  );
  const { min, max } = descriptor;
  for (let i = 0; i < keyforms.length; i++) {
    const v = keyforms[i].value;
    if (v < min || v > max) {
      throw new IkiFormatError(
        `${path}.keyforms[${i}].value ${v} is outside parameter "${parameter}" range [${min},${max}]`
      );
    }
  }
  for (let i = 1; i < keyforms.length; i++) {
    if (keyforms[i].value <= keyforms[i - 1].value) {
      throw new IkiFormatError(
        `${path}.keyforms must be sorted ascending by value`
      );
    }
  }
  return { parameter, keyforms };
}
function parseGrid2DWarp(value, path, paramDescriptors, pointComponentCount, counted) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  if (value.parameter === void 0 || value.parameterY === void 0 || value.valuesX === void 0 || value.valuesY === void 0 || value.keyforms2d === void 0) {
    throw new IkiFormatError(
      `${path} must declare parameter, parameterY, valuesX, valuesY, and keyforms2d`
    );
  }
  const parameter = str(value.parameter, `${path}.parameter`);
  const descriptorX = paramDescriptors.get(parameter);
  if (!descriptorX) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  const parameterY = str(value.parameterY, `${path}.parameterY`);
  const descriptorY = paramDescriptors.get(parameterY);
  if (!descriptorY) {
    throw new IkiFormatError(
      `${path}.parameterY "${parameterY}" is not a declared parameter`
    );
  }
  if (parameter === parameterY) {
    throw new IkiFormatError(
      `${path}.parameter and ${path}.parameterY must be different (a parameter cannot drive both axes)`
    );
  }
  const valuesX = parseNumberArray(value.valuesX, `${path}.valuesX`);
  if (valuesX.length < 2) {
    throw new IkiFormatError(
      `${path}.valuesX must have at least 2 entries (a 2D warp needs \u22652 stops per axis)`
    );
  }
  for (let i = 0; i < valuesX.length; i++) {
    const v = valuesX[i];
    if (v < descriptorX.min || v > descriptorX.max) {
      throw new IkiFormatError(
        `${path}.valuesX[${i}] ${v} is outside parameter "${parameter}" range [${descriptorX.min},${descriptorX.max}]`
      );
    }
  }
  for (let i = 1; i < valuesX.length; i++) {
    if (valuesX[i] <= valuesX[i - 1]) {
      throw new IkiFormatError(`${path}.valuesX must be strictly ascending`);
    }
  }
  const valuesY = parseNumberArray(value.valuesY, `${path}.valuesY`);
  if (valuesY.length < 2) {
    throw new IkiFormatError(
      `${path}.valuesY must have at least 2 entries (a 2D warp needs \u22652 stops per axis)`
    );
  }
  for (let i = 0; i < valuesY.length; i++) {
    const v = valuesY[i];
    if (v < descriptorY.min || v > descriptorY.max) {
      throw new IkiFormatError(
        `${path}.valuesY[${i}] ${v} is outside parameter "${parameterY}" range [${descriptorY.min},${descriptorY.max}]`
      );
    }
  }
  for (let i = 1; i < valuesY.length; i++) {
    if (valuesY[i] <= valuesY[i - 1]) {
      throw new IkiFormatError(`${path}.valuesY must be strictly ascending`);
    }
  }
  if (!Array.isArray(value.keyforms2d)) {
    throw new IkiFormatError(`${path}.keyforms2d must be an array`);
  }
  const expectedCount = valuesX.length * valuesY.length;
  if (value.keyforms2d.length !== expectedCount) {
    throw new IkiFormatError(
      `${path}.keyforms2d length ${value.keyforms2d.length} must equal valuesX.length * valuesY.length = ${expectedCount}`
    );
  }
  const keyforms2d = [];
  for (let k = 0; k < value.keyforms2d.length; k++) {
    const kf = value.keyforms2d[k];
    if (!isObject(kf)) {
      throw new IkiFormatError(`${path}.keyforms2d[${k}] must be an object`);
    }
    const offsets = parseNumberArray(
      kf.offsets,
      `${path}.keyforms2d[${k}].offsets`
    );
    if (offsets.length !== pointComponentCount) {
      throw new IkiFormatError(
        `${path}.keyforms2d[${k}].offsets length must equal ${counted} length`
      );
    }
    keyforms2d.push({ offsets });
  }
  return { parameter, parameterY, valuesX, valuesY, keyforms2d };
}
var GRID_REGULARITY_ERROR = "must be a regular axis-aligned grid (row 0 top / largest y, column 0 left / smallest x, strictly ordered, nonzero spacing)";
function checkGridRegularity(points, cols, rows, path) {
  const eps = 1e-6;
  const colX = [];
  for (let c = 0; c <= cols; c++) {
    colX.push(points[c * 2]);
  }
  const rowY = [];
  for (let r = 0; r <= rows; r++) {
    rowY.push(points[r * (cols + 1) * 2 + 1]);
  }
  for (let c = 1; c <= cols; c++) {
    if (colX[c] <= colX[c - 1]) {
      throw new IkiFormatError(`${path}.grid.points ${GRID_REGULARITY_ERROR}`);
    }
  }
  for (let r = 1; r <= rows; r++) {
    if (rowY[r] >= rowY[r - 1]) {
      throw new IkiFormatError(`${path}.grid.points ${GRID_REGULARITY_ERROR}`);
    }
  }
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const idx = (r * (cols + 1) + c) * 2;
      const px = points[idx];
      const py = points[idx + 1];
      if (Math.abs(px - colX[c]) > eps || Math.abs(py - rowY[r]) > eps) {
        throw new IkiFormatError(
          `${path}.grid.points ${GRID_REGULARITY_ERROR}`
        );
      }
    }
  }
}
function parseWarpDeformer(value, path, paramDescriptors) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const id = str(value.id, `${path}.id`);
  const parent = value.parent === void 0 ? void 0 : str(value.parent, `${path}.parent`);
  const grid = value.grid;
  if (!isObject(grid)) {
    throw new IkiFormatError(`${path}.grid must be an object`);
  }
  const colsRaw = grid.cols;
  if (!Number.isInteger(colsRaw) || colsRaw <= 0) {
    throw new IkiFormatError(`${path}.grid.cols must be a positive integer`);
  }
  const cols = colsRaw;
  const rowsRaw = grid.rows;
  if (!Number.isInteger(rowsRaw) || rowsRaw <= 0) {
    throw new IkiFormatError(`${path}.grid.rows must be a positive integer`);
  }
  const rows = rowsRaw;
  const points = parseNumberArray(grid.points, `${path}.grid.points`);
  const expected = 2 * (cols + 1) * (rows + 1);
  if (points.length !== expected) {
    throw new IkiFormatError(
      `${path}.grid.points length ${points.length} must equal 2*(cols+1)*(rows+1) = ${expected}`
    );
  }
  checkGridRegularity(points, cols, rows, path);
  if (Array.isArray(value.warps) && value.warps.length > 0 && value.warp2d !== void 0) {
    throw new IkiFormatError(
      `${path}: a warp deformer declares only one of warps (1D) or warp2d (2D), not both`
    );
  }
  let warps;
  if (value.warps !== void 0) {
    if (!Array.isArray(value.warps)) {
      throw new IkiFormatError(`${path}.warps must be an array`);
    }
    warps = value.warps.map(
      (w, i) => parseGridWarp(w, `${path}.warps[${i}]`, paramDescriptors, points.length)
    );
    const seen = /* @__PURE__ */ new Map();
    warps.forEach((w, i) => {
      const first = seen.get(w.parameter);
      if (first !== void 0) {
        throw new IkiFormatError(
          `${path}.warps[${i}].parameter "${w.parameter}" is already driven by warps[${first}] (one grid warp per parameter)`
        );
      }
      seen.set(w.parameter, i);
    });
  }
  let warp2d;
  if (value.warp2d !== void 0) {
    warp2d = parseGrid2DWarp(
      value.warp2d,
      `${path}.warp2d`,
      paramDescriptors,
      points.length,
      "grid.points"
    );
    if (warps !== void 0 && warps.length === 0) {
      warps = void 0;
    }
  }
  return {
    kind: "warp",
    id,
    parent,
    grid: { cols, rows, points },
    warps,
    warp2d
  };
}
function parseColor(value, path) {
  if (!Array.isArray(value) || value.length !== 4) {
    throw new IkiFormatError(`${path} must be an array of 4 numbers (RGBA)`);
  }
  for (let i = 0; i < 4; i++) {
    const channel = value[i];
    if (typeof channel !== "number" || !Number.isFinite(channel) || channel < 0 || channel > 1) {
      throw new IkiFormatError(`${path}[${i}] must be a number in 0..1`);
    }
  }
  return [value[0], value[1], value[2], value[3]];
}
function parseUvField(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new IkiFormatError(`${path} must be a number in 0..1`);
  }
  return value;
}
var UV_EPSILON = 1e-9;
function parseUvRect(value, path) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const x = parseUvField(value.x, `${path}.x`);
  const y = parseUvField(value.y, `${path}.y`);
  const width = parseUvField(value.width, `${path}.width`);
  const height = parseUvField(value.height, `${path}.height`);
  if (x + width > 1 + UV_EPSILON || y + height > 1 + UV_EPSILON) {
    throw new IkiFormatError(`${path} exceeds atlas bounds`);
  }
  return { x, y, width, height };
}
function parseTexture(value, path) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const source = str(value.source, `${path}.source`);
  if (!source.startsWith("data:image/")) {
    throw new IkiFormatError(
      `${path}.source must be a data:image/ URI (external sources are not supported yet)`
    );
  }
  return { source };
}
function parseParameter(value, path) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  return {
    id: str(value.id, `${path}.id`),
    name: value.name === void 0 ? void 0 : str(value.name, `${path}.name`),
    min: num(value.min, `${path}.min`),
    max: num(value.max, `${path}.max`),
    default: num(value.default, `${path}.default`)
  };
}
function parseBinding(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const channel = value.channel;
  if (typeof channel !== "string" || !TRANSFORM_CHANNELS.has(channel)) {
    throw new IkiFormatError(
      `${path}.channel must be one of ${[...TRANSFORM_CHANNELS].join(", ")}`
    );
  }
  const parameter = str(value.parameter, `${path}.parameter`);
  if (!validParameters.has(parameter)) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  return {
    parameter,
    channel,
    from: num(value.from, `${path}.from`),
    to: num(value.to, `${path}.to`)
  };
}
function parsePhysicsInput(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const parameter = str(value.parameter, `${path}.parameter`);
  if (!validParameters.has(parameter)) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  const input = {
    parameter,
    weight: num(value.weight, `${path}.weight`)
  };
  const mode = value.mode;
  if (mode !== void 0) {
    if (mode !== "follow" && mode !== "lag") {
      throw new IkiFormatError(`${path}.mode must be "follow" or "lag"`);
    }
    input.mode = mode;
  }
  return input;
}
function parsePhysics(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const id = str(value.id, `${path}.id`);
  if (value.input !== void 0 && value.inputs !== void 0) {
    throw new IkiFormatError(
      `${path}: a physics rig declares only one of input or inputs, not both`
    );
  }
  if (value.input === void 0 && value.inputs === void 0) {
    throw new IkiFormatError(
      `${path}: a physics rig must declare input or inputs`
    );
  }
  let drivers;
  if (value.inputs !== void 0) {
    if (!Array.isArray(value.inputs) || value.inputs.length === 0) {
      throw new IkiFormatError(`${path}.inputs must be a non-empty array`);
    }
    const inputs = value.inputs.map(
      (entry, j) => parsePhysicsInput(entry, `${path}.inputs[${j}]`, validParameters)
    );
    const seen = /* @__PURE__ */ new Map();
    inputs.forEach((entry, j) => {
      const first = seen.get(entry.parameter);
      if (first !== void 0) {
        throw new IkiFormatError(
          `${path}.inputs[${j}].parameter "${entry.parameter}" duplicates inputs[${first}]`
        );
      }
      seen.set(entry.parameter, j);
    });
    drivers = { inputs };
  } else {
    drivers = {
      input: parsePhysicsInput(value.input, `${path}.input`, validParameters)
    };
  }
  if (!isObject(value.output)) {
    throw new IkiFormatError(`${path}.output must be an object`);
  }
  const outputParameter = str(
    value.output.parameter,
    `${path}.output.parameter`
  );
  if (!validParameters.has(outputParameter)) {
    throw new IkiFormatError(
      `${path}.output.parameter "${outputParameter}" is not a declared parameter`
    );
  }
  const scale = num(value.output.scale, `${path}.output.scale`);
  const mass = num(value.mass, `${path}.mass`);
  const stiffness = num(value.stiffness, `${path}.stiffness`);
  const damping = num(value.damping, `${path}.damping`);
  if (mass <= 0) throw new IkiFormatError(`${path}.mass must be > 0`);
  if (stiffness <= 0) throw new IkiFormatError(`${path}.stiffness must be > 0`);
  if (damping < 0) throw new IkiFormatError(`${path}.damping must be >= 0`);
  const rig = {
    id,
    ...drivers,
    output: { parameter: outputParameter, scale },
    mass,
    stiffness,
    damping
  };
  physicsInputs(rig).forEach((entry, j) => {
    if (entry.parameter === outputParameter) {
      const label = rig.inputs ? `inputs[${j}]` : "input";
      throw new IkiFormatError(
        `${path}: ${label}.parameter and output.parameter must differ (anti-feedback)`
      );
    }
  });
  return rig;
}
function parsePhysicsChainSegment(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  if (!isObject(value.output)) {
    throw new IkiFormatError(`${path}.output must be an object`);
  }
  const outputParameter = str(
    value.output.parameter,
    `${path}.output.parameter`
  );
  if (!validParameters.has(outputParameter)) {
    throw new IkiFormatError(
      `${path}.output.parameter "${outputParameter}" is not a declared parameter`
    );
  }
  const scale = num(value.output.scale, `${path}.output.scale`);
  const restAngle = value.restAngle === void 0 ? void 0 : num(value.restAngle, `${path}.restAngle`);
  const mass = num(value.mass, `${path}.mass`);
  const stiffness = num(value.stiffness, `${path}.stiffness`);
  const damping = num(value.damping, `${path}.damping`);
  if (mass <= 0) throw new IkiFormatError(`${path}.mass must be > 0`);
  if (stiffness < 0) throw new IkiFormatError(`${path}.stiffness must be >= 0`);
  if (damping < 0) throw new IkiFormatError(`${path}.damping must be >= 0`);
  return {
    output: { parameter: outputParameter, scale },
    restAngle,
    mass,
    stiffness,
    damping
  };
}
function parsePhysicsChain(value, path, validParameters, matrixDeformerIds) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const id = str(value.id, `${path}.id`);
  if (!isObject(value.gravity)) {
    throw new IkiFormatError(`${path}.gravity must be an object`);
  }
  const gravityAngle = num(value.gravity.angle, `${path}.gravity.angle`);
  const gravityStrength = num(
    value.gravity.strength,
    `${path}.gravity.strength`
  );
  if (gravityStrength < 0) {
    throw new IkiFormatError(`${path}.gravity.strength must be >= 0`);
  }
  const anchorDeformer = str(value.anchorDeformer, `${path}.anchorDeformer`);
  if (!matrixDeformerIds.has(anchorDeformer)) {
    throw new IkiFormatError(
      `${path}.anchorDeformer "${anchorDeformer}" must reference a declared matrix deformer`
    );
  }
  if (!Array.isArray(value.segments)) {
    throw new IkiFormatError(`${path}.segments must be an array`);
  }
  if (value.segments.length < 1) {
    throw new IkiFormatError(`${path}.segments must be non-empty`);
  }
  const segments = value.segments.map(
    (s, i) => parsePhysicsChainSegment(s, `${path}.segments[${i}]`, validParameters)
  );
  return {
    id,
    anchorDeformer,
    gravity: { angle: gravityAngle, strength: gravityStrength },
    segments
  };
}
function parseTransform(value, path) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  return {
    x: num(value.x, `${path}.x`),
    y: num(value.y, `${path}.y`),
    rotation: value.rotation === void 0 ? void 0 : num(value.rotation, `${path}.rotation`),
    scaleX: value.scaleX === void 0 ? void 0 : num(value.scaleX, `${path}.scaleX`),
    scaleY: value.scaleY === void 0 ? void 0 : num(value.scaleY, `${path}.scaleY`),
    opacity: value.opacity === void 0 ? void 0 : num(value.opacity, `${path}.opacity`)
  };
}
function parseDeformerBinding(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const channel = value.channel;
  if (channel === "opacity") {
    throw new IkiFormatError(
      `${path}.channel "opacity" is not supported on a deformer`
    );
  }
  if (typeof channel !== "string" || !MATRIX_CHANNELS.has(channel)) {
    throw new IkiFormatError(
      `${path}.channel must be one of ${[...MATRIX_CHANNELS].join(", ")}`
    );
  }
  const parameter = str(value.parameter, `${path}.parameter`);
  if (!validParameters.has(parameter)) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  return {
    parameter,
    channel,
    from: num(value.from, `${path}.from`),
    to: num(value.to, `${path}.to`)
  };
}
function parseDeformer(value, path, validParameters) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const id = str(value.id, `${path}.id`);
  const pivot = value.pivot;
  if (!isObject(pivot)) {
    throw new IkiFormatError(`${path}.pivot must be an object`);
  }
  let transform;
  if (value.transform !== void 0) {
    if (!isObject(value.transform)) {
      throw new IkiFormatError(`${path}.transform must be an object`);
    }
    if (value.transform.opacity !== void 0) {
      throw new IkiFormatError(
        `${path}.transform.opacity is not supported on a deformer (matrix-only)`
      );
    }
    const raw = parseTransform(value.transform, `${path}.transform`);
    const { opacity: _opacity, ...rest } = raw;
    transform = rest;
  }
  const bindings = value.bindings;
  if (bindings !== void 0 && !Array.isArray(bindings)) {
    throw new IkiFormatError(`${path}.bindings must be an array`);
  }
  return {
    id,
    parent: value.parent === void 0 ? void 0 : str(value.parent, `${path}.parent`),
    pivot: {
      x: num(pivot.x, `${path}.pivot.x`),
      y: num(pivot.y, `${path}.pivot.y`)
    },
    transform,
    bindings: bindings?.map(
      (b, i) => parseDeformerBinding(b, `${path}.bindings[${i}]`, validParameters)
    )
  };
}
function parseOcclusion(value, path, paramDescriptors) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  if (!Array.isArray(value.by) || value.by.length === 0) {
    throw new IkiFormatError(`${path}.by must be a non-empty array`);
  }
  const by = value.by.map((id, j) => str(id, `${path}.by[${j}]`));
  const parameter = str(value.parameter, `${path}.parameter`);
  const descriptor = paramDescriptors.get(parameter);
  if (!descriptor) {
    throw new IkiFormatError(
      `${path}.parameter "${parameter}" is not a declared parameter`
    );
  }
  if (!Array.isArray(value.stops) || value.stops.length === 0) {
    throw new IkiFormatError(`${path}.stops must be a non-empty array`);
  }
  const { min, max } = descriptor;
  const stops = value.stops.map((stop, k) => {
    const at = `${path}.stops[${k}]`;
    if (!isObject(stop)) throw new IkiFormatError(`${at} must be an object`);
    const v = num(stop.value, `${at}.value`);
    if (v < min || v > max) {
      throw new IkiFormatError(
        `${at}.value ${v} is outside parameter "${parameter}" range [${min},${max}]`
      );
    }
    const amount = num(stop.amount, `${at}.amount`);
    if (amount < 0 || amount > 1) {
      throw new IkiFormatError(`${at}.amount must be a number in 0..1`);
    }
    return { value: v, amount };
  });
  for (let k = 1; k < stops.length; k++) {
    if (stops[k].value <= stops[k - 1].value) {
      throw new IkiFormatError(
        `${path}.stops[${k}].value must be strictly ascending`
      );
    }
  }
  return { by, parameter, stops };
}
function parsePart(value, path, validParameters, paramDescriptors, texturesCount) {
  if (!isObject(value)) throw new IkiFormatError(`${path} must be an object`);
  const transform = value.transform;
  if (!isObject(transform)) {
    throw new IkiFormatError(`${path}.transform must be an object`);
  }
  const bindings = value.bindings;
  if (bindings !== void 0 && !Array.isArray(bindings)) {
    throw new IkiFormatError(`${path}.bindings must be an array`);
  }
  let texture;
  if (value.texture !== void 0) {
    if (!isObject(value.texture)) {
      throw new IkiFormatError(`${path}.texture must be an object`);
    }
    const rawIndex = value.texture.index;
    if (typeof rawIndex !== "number" || !Number.isInteger(rawIndex) || rawIndex < 0 || rawIndex >= texturesCount) {
      throw new IkiFormatError(
        `${path}.texture.index ${rawIndex ?? "(missing)"} is not a declared texture`
      );
    }
    texture = {
      index: rawIndex,
      uv: parseUvRect(value.texture.uv, `${path}.texture.uv`)
    };
  }
  let mesh;
  if (value.mesh !== void 0) {
    mesh = parseMesh(value.mesh, `${path}.mesh`);
  }
  const componentCount = mesh ? mesh.vertices.length : 0;
  let warps;
  if (value.warps !== void 0) {
    if (!Array.isArray(value.warps)) {
      throw new IkiFormatError(`${path}.warps must be an array`);
    }
    if (mesh === void 0) {
      throw new IkiFormatError(`${path}.warps requires a mesh`);
    }
    warps = value.warps.map(
      (w, i) => parseWarp(w, `${path}.warps[${i}]`, paramDescriptors, componentCount)
    );
  }
  let warp2d;
  if (value.warp2d !== void 0) {
    if (mesh === void 0) {
      throw new IkiFormatError(`${path}.warp2d requires a mesh`);
    }
    warp2d = parseGrid2DWarp(
      value.warp2d,
      `${path}.warp2d`,
      paramDescriptors,
      componentCount,
      "mesh.vertices"
    );
  }
  let clip;
  if (value.clip !== void 0) {
    if (!isObject(value.clip)) {
      throw new IkiFormatError(`${path}.clip must be an object`);
    }
    const masks = value.clip.masks;
    if (!Array.isArray(masks)) {
      throw new IkiFormatError(`${path}.clip.masks must be an array`);
    }
    if (masks.length === 0) {
      throw new IkiFormatError(`${path}.clip.masks must not be empty`);
    }
    clip = {
      masks: masks.map((m, j) => str(m, `${path}.clip.masks[${j}]`))
    };
  }
  const occlusion = {};
  if (value.occlusion !== void 0) {
    occlusion.occlusion = parseOcclusion(
      value.occlusion,
      `${path}.occlusion`,
      paramDescriptors
    );
  }
  return {
    id: str(value.id, `${path}.id`),
    color: parseColor(value.color, `${path}.color`),
    width: num(value.width, `${path}.width`),
    height: num(value.height, `${path}.height`),
    transform: parseTransform(transform, `${path}.transform`),
    order: num(value.order, `${path}.order`),
    bindings: bindings?.map(
      (b, i) => parseBinding(b, `${path}.bindings[${i}]`, validParameters)
    ),
    texture,
    deformer: value.deformer === void 0 ? void 0 : str(value.deformer, `${path}.deformer`),
    mesh,
    warps,
    // Added only when declared, so a part without it gains no key.
    ...warp2d ? { warp2d } : {},
    clip,
    ...occlusion
  };
}
function parseIkiGenerator(input, path = "generator") {
  if (!isObject(input)) throw new IkiFormatError(`${path} must be an object`);
  const label = (key) => {
    const value = str(input[key], `${path}.${key}`);
    if (value.length > IKI_GENERATOR_LABEL_MAX) {
      throw new IkiFormatError(
        `${path}.${key} must be at most ${IKI_GENERATOR_LABEL_MAX} characters`
      );
    }
    if (value.trim() === "") {
      throw new IkiFormatError(`${path}.${key} must not be blank`);
    }
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(
      value
    )) {
      throw new IkiFormatError(
        `${path}.${key} must not contain a control character`
      );
    }
    return value;
  };
  const generator = { tool: label("tool") };
  if (input.rigger !== void 0) generator.rigger = label("rigger");
  if (input.plugin !== void 0) generator.plugin = label("plugin");
  return generator;
}
function parseIkiModel(input) {
  if (!isObject(input)) throw new IkiFormatError("model must be an object");
  const version = num(input.version, "version");
  if (version !== IKI_FORMAT_VERSION) {
    throw new IkiFormatError(
      `unsupported version ${version}; expected ${IKI_FORMAT_VERSION}`
    );
  }
  if (!isObject(input.canvas)) {
    throw new IkiFormatError("canvas must be an object");
  }
  const canvasWidth = num(input.canvas.width, "canvas.width");
  const canvasHeight = num(input.canvas.height, "canvas.height");
  if (canvasWidth <= 0) {
    throw new IkiFormatError("canvas.width must be > 0");
  }
  if (canvasHeight <= 0) {
    throw new IkiFormatError("canvas.height must be > 0");
  }
  if (!Array.isArray(input.parameters)) {
    throw new IkiFormatError("parameters must be an array");
  }
  if (!Array.isArray(input.parts)) {
    throw new IkiFormatError("parts must be an array");
  }
  const parameters = input.parameters.map(
    (p, i) => parseParameter(p, `parameters[${i}]`)
  );
  const declaredIds = /* @__PURE__ */ new Set();
  const paramDescriptors = /* @__PURE__ */ new Map();
  for (const param of parameters) {
    if (declaredIds.has(param.id)) {
      throw new IkiFormatError(`duplicate parameter id "${param.id}"`);
    }
    declaredIds.add(param.id);
    paramDescriptors.set(param.id, { min: param.min, max: param.max });
  }
  let textures;
  if (input.textures !== void 0) {
    if (!Array.isArray(input.textures)) {
      throw new IkiFormatError("textures must be an array");
    }
    textures = input.textures.map((t, i) => parseTexture(t, `textures[${i}]`));
  }
  const texturesCount = textures?.length ?? 0;
  const parts = input.parts.map(
    (p, i) => parsePart(p, `parts[${i}]`, declaredIds, paramDescriptors, texturesCount)
  );
  const partIndexById = /* @__PURE__ */ new Map();
  for (let i = 0; i < parts.length; i++) {
    const { id } = parts[i];
    const prev = partIndexById.get(id);
    if (prev !== void 0) {
      throw new IkiFormatError(
        `parts[${i}].id "${id}" collides with parts[${prev}].id`
      );
    }
    partIndexById.set(id, i);
  }
  let deformers;
  if (input.deformers !== void 0) {
    if (!Array.isArray(input.deformers)) {
      throw new IkiFormatError("deformers must be an array");
    }
    deformers = input.deformers.map((d, i) => {
      const path = `deformers[${i}]`;
      if (!isObject(d)) throw new IkiFormatError(`${path} must be an object`);
      const kind = d.kind;
      if (kind === "warp") return parseWarpDeformer(d, path, paramDescriptors);
      if (kind === void 0 || kind === "matrix")
        return parseDeformer(d, path, declaredIds);
      throw new IkiFormatError(
        `${path}.kind "${kind}" is not a known deformer kind`
      );
    });
  }
  const deformerIds = /* @__PURE__ */ new Set();
  if (deformers) {
    for (let i = 0; i < deformers.length; i++) {
      const { id } = deformers[i];
      if (deformerIds.has(id)) {
        throw new IkiFormatError(
          `deformers[${i}].id "${id}" collides with a previous deformer id`
        );
      }
      const partIdx = parts.findIndex((p) => p.id === id);
      if (partIdx !== -1) {
        throw new IkiFormatError(
          `deformers[${i}].id "${id}" collides with parts[${partIdx}].id`
        );
      }
      deformerIds.add(id);
    }
  }
  if (deformers) {
    for (let i = 0; i < deformers.length; i++) {
      const { id, parent } = deformers[i];
      if (parent === void 0) continue;
      if (parent === id) {
        throw new IkiFormatError(
          `deformers[${i}].parent "${parent}" is a self-reference`
        );
      }
      if (!deformerIds.has(parent)) {
        throw new IkiFormatError(
          `deformers[${i}].parent "${parent}" is not a declared deformer`
        );
      }
    }
    const parentOf = /* @__PURE__ */ new Map();
    for (const d of deformers) {
      if (d.parent !== void 0) parentOf.set(d.id, d.parent);
    }
    for (const d of deformers) {
      const visited = /* @__PURE__ */ new Set();
      let cur = d.id;
      while (cur !== void 0) {
        if (visited.has(cur)) {
          throw new IkiFormatError(
            `deformers contain a cycle involving "${cur}"`
          );
        }
        visited.add(cur);
        cur = parentOf.get(cur);
      }
    }
    const deformerById = /* @__PURE__ */ new Map();
    for (const d of deformers) {
      deformerById.set(d.id, d);
    }
    for (let i = 0; i < deformers.length; i++) {
      const d = deformers[i];
      if (d.parent === void 0) continue;
      const parent = deformerById.get(d.parent);
      if (parent?.kind !== "warp") continue;
      if (d.kind === "warp") {
        throw new IkiFormatError(
          `deformers[${i}].parent "${d.parent}" must be a matrix deformer (warp deformers cannot be nested under a warp deformer)`
        );
      }
      const { cols, rows, points } = parent.grid;
      const xMin = points[0];
      const xMax = points[2 * cols];
      const yMax = points[1];
      const yMin = points[rows * (cols + 1) * 2 + 1];
      const { x, y } = d.pivot;
      if (x < xMin || x > xMax || y < yMin || y > yMax) {
        throw new IkiFormatError(
          `deformers[${i}].pivot (${x}, ${y}) lies outside its warp parent "${d.parent}" rest grid x ${xMin}..${xMax}, y ${yMin}..${yMax}`
        );
      }
    }
  }
  const warpDeformerIds = /* @__PURE__ */ new Set();
  const matrixDeformerIds = /* @__PURE__ */ new Set();
  if (deformers) {
    for (const d of deformers) {
      if (d.kind === "warp") {
        warpDeformerIds.add(d.id);
      } else {
        matrixDeformerIds.add(d.id);
      }
    }
  }
  for (let i = 0; i < parts.length; i++) {
    const ref = parts[i].deformer;
    if (ref !== void 0 && !deformerIds.has(ref)) {
      throw new IkiFormatError(
        `parts[${i}].deformer "${ref}" is not a declared deformer`
      );
    }
    if (ref !== void 0 && warpDeformerIds.has(ref) && parts[i].mesh === void 0) {
      throw new IkiFormatError(
        `parts[${i}].deformer "${ref}" is a warp deformer and requires parts[${i}].mesh`
      );
    }
  }
  for (let i = 0; i < parts.length; i++) {
    const { clip } = parts[i];
    if (clip === void 0) continue;
    const seen = /* @__PURE__ */ new Set();
    for (let j = 0; j < clip.masks.length; j++) {
      const maskId = clip.masks[j];
      const at = `parts[${i}].clip.masks[${j}]`;
      if (maskId === parts[i].id) {
        throw new IkiFormatError(`${at} "${maskId}" cannot clip itself`);
      }
      if (seen.has(maskId)) {
        throw new IkiFormatError(
          `${at} "${maskId}" is a duplicate mask reference`
        );
      }
      seen.add(maskId);
      const maskIdx = partIndexById.get(maskId);
      if (maskIdx === void 0) {
        throw new IkiFormatError(`${at} "${maskId}" is not a declared part`);
      }
      if (parts[maskIdx].mesh === void 0) {
        throw new IkiFormatError(
          `${at} "${maskId}" must reference a part with a mesh`
        );
      }
      if (parts[maskIdx].clip !== void 0) {
        throw new IkiFormatError(
          `${at} "${maskId}" is itself clipped; nested masks are not supported`
        );
      }
    }
  }
  let physics;
  if (input.physics !== void 0) {
    if (!Array.isArray(input.physics)) {
      throw new IkiFormatError("physics must be an array");
    }
    physics = input.physics.map(
      (p, i) => parsePhysics(p, `physics[${i}]`, declaredIds)
    );
  }
  let physicsChains;
  if (input.physicsChains !== void 0) {
    if (!Array.isArray(input.physicsChains)) {
      throw new IkiFormatError("physicsChains must be an array");
    }
    physicsChains = input.physicsChains.map(
      (c, i) => parsePhysicsChain(
        c,
        `physicsChains[${i}]`,
        declaredIds,
        matrixDeformerIds
      )
    );
  }
  const seenOutputs = /* @__PURE__ */ new Set();
  {
    const physicsInputIds = new Set(
      (physics ?? []).flatMap((r) => physicsInputs(r).map((p) => p.parameter))
    );
    const seenIds = /* @__PURE__ */ new Set();
    for (let i = 0; i < (physics ?? []).length; i++) {
      const rig = physics[i];
      if (seenIds.has(rig.id)) {
        throw new IkiFormatError(
          `physics[${i}].id "${rig.id}" duplicates an earlier physics rig id`
        );
      }
      seenIds.add(rig.id);
      const outId = rig.output.parameter;
      if (seenOutputs.has(outId)) {
        throw new IkiFormatError(
          `physics[${i}].output.parameter "${outId}" is already an output of another physics rig`
        );
      }
      seenOutputs.add(outId);
      if (physicsInputIds.has(outId)) {
        throw new IkiFormatError(
          `physics[${i}].output.parameter "${outId}" is used as a physics input (feedback loops are not supported)`
        );
      }
    }
    for (let i = 0; i < (physicsChains ?? []).length; i++) {
      const chain = physicsChains[i];
      if (seenIds.has(chain.id)) {
        throw new IkiFormatError(
          `physicsChains[${i}].id "${chain.id}" duplicates an earlier physics rig id`
        );
      }
      seenIds.add(chain.id);
      for (let j = 0; j < chain.segments.length; j++) {
        const outId = chain.segments[j].output.parameter;
        if (seenOutputs.has(outId)) {
          throw new IkiFormatError(
            `physicsChains[${i}].segments[${j}].output.parameter "${outId}" is already an output of another physics rig`
          );
        }
        seenOutputs.add(outId);
        if (physicsInputIds.has(outId)) {
          throw new IkiFormatError(
            `physicsChains[${i}].segments[${j}].output.parameter "${outId}" is used as a physics input (feedback loops are not supported)`
          );
        }
      }
    }
  }
  if (physicsChains && deformers) {
    const deformerParentOf = /* @__PURE__ */ new Map();
    const deformerBindingParams = /* @__PURE__ */ new Map();
    for (const d of deformers) {
      if (d.parent !== void 0) deformerParentOf.set(d.id, d.parent);
      if (d.kind === "warp") {
        const params = /* @__PURE__ */ new Set();
        for (const w of d.warps ?? []) params.add(w.parameter);
        if (d.warp2d) {
          params.add(d.warp2d.parameter);
          params.add(d.warp2d.parameterY);
        }
        deformerBindingParams.set(d.id, params);
      } else if (d.bindings) {
        deformerBindingParams.set(
          d.id,
          new Set(d.bindings.map((b) => b.parameter))
        );
      }
    }
    for (let i = 0; i < physicsChains.length; i++) {
      const chain = physicsChains[i];
      const anchorChainParams = /* @__PURE__ */ new Set();
      let cur = chain.anchorDeformer;
      while (cur !== void 0) {
        const bParams = deformerBindingParams.get(cur);
        if (bParams) {
          for (const p of bParams) anchorChainParams.add(p);
        }
        cur = deformerParentOf.get(cur);
      }
      for (let j = 0; j < chain.segments.length; j++) {
        const outId = chain.segments[j].output.parameter;
        if (anchorChainParams.has(outId)) {
          throw new IkiFormatError(
            `physicsChains[${i}].segments[${j}].output.parameter "${outId}" feeds its own anchor deformer chain (feedback)`
          );
        }
      }
    }
  }
  {
    const clipMaskOf = /* @__PURE__ */ new Map();
    parts.forEach((p, k) => {
      for (const maskId of p.clip?.masks ?? []) {
        if (!clipMaskOf.has(maskId)) clipMaskOf.set(maskId, k);
      }
    });
    for (let i = 0; i < parts.length; i++) {
      const { occlusion } = parts[i];
      if (occlusion === void 0) continue;
      const base = `parts[${i}].occlusion`;
      if (parts[i].clip !== void 0) {
        throw new IkiFormatError(
          `${base} cannot be combined with parts[${i}].clip`
        );
      }
      const clipperIdx = clipMaskOf.get(parts[i].id);
      if (clipperIdx !== void 0) {
        throw new IkiFormatError(
          `${base} cannot be declared on a clip mask (parts[${clipperIdx}].clip uses it)`
        );
      }
      if (seenOutputs.has(occlusion.parameter)) {
        throw new IkiFormatError(
          `${base}.parameter "${occlusion.parameter}" is a physics output; an occlusion amount cannot be keyed on one`
        );
      }
      const seen = /* @__PURE__ */ new Set();
      for (let j = 0; j < occlusion.by.length; j++) {
        const byId = occlusion.by[j];
        const at = `${base}.by[${j}]`;
        if (byId === parts[i].id) {
          throw new IkiFormatError(`${at} "${byId}" cannot occlude itself`);
        }
        if (seen.has(byId)) {
          throw new IkiFormatError(
            `${at} "${byId}" is a duplicate occluder reference`
          );
        }
        seen.add(byId);
        const byIdx = partIndexById.get(byId);
        if (byIdx === void 0) {
          throw new IkiFormatError(`${at} "${byId}" is not a declared part`);
        }
        if (parts[byIdx].mesh === void 0) {
          throw new IkiFormatError(
            `${at} "${byId}" must reference a part with a mesh`
          );
        }
        if (parts[byIdx].clip !== void 0) {
          throw new IkiFormatError(
            `${at} "${byId}" is clipped; a clipped part cannot occlude`
          );
        }
        if (parts[byIdx].occlusion !== void 0) {
          throw new IkiFormatError(
            `${at} "${byId}" is itself occluded; an occluder cannot be occluded`
          );
        }
      }
    }
  }
  const animations = {};
  if (input.expressions !== void 0) {
    animations.expressions = parseExpressions(input.expressions, declaredIds);
  }
  if (input.motions !== void 0) {
    animations.motions = parseMotions(input.motions, declaredIds);
  }
  return {
    version,
    name: str(input.name, "name"),
    ...input.generator !== void 0 ? { generator: parseIkiGenerator(input.generator) } : {},
    canvas: { width: canvasWidth, height: canvasHeight },
    parameters,
    textures,
    parts,
    deformers,
    physics,
    physicsChains,
    ...animations
  };
}
function loadIkiModel(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new IkiFormatError(
      `invalid JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  return parseIkiModel(parsed);
}
export {
  DEFAULT_FADE_SECONDS,
  IDLE_MOTION_GROUP,
  IKI_FORMAT_VERSION,
  IKI_GENERATOR_LABEL_MAX,
  IkiFormatError,
  StandardParameter,
  loadIkiModel,
  parseIkiGenerator,
  parseIkiModel,
  physicsInputs
};
//# sourceMappingURL=index.mjs.map