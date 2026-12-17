var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// ../packages/sh-shared/index.mjs
function finiteNumber(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function positiveNumber(value, fallback) {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
function cleanSpotifyTitle(rawTitle) {
  const cleaned = String(rawTitle || "").replace(/\s*\|\s*Spotify\s*$/i, "").replace(/\s*-\s*song and lyrics by\s*/i, " \u2014 ").trim();
  const parts = cleaned.split(/\s+[\u2014\u2013]\s+/);
  const title = parts[0] || rawTitle || null;
  const artist = parts.length > 1 ? parts.slice(1).join(" \u2014 ") : null;
  const displayTitle = cleaned || rawTitle || null;
  return {
    title,
    artist,
    // Both casings are provided: collector call sites read `display_title`,
    // worker call sites read `displayTitle`.
    display_title: displayTitle,
    displayTitle
  };
}
var init_sh_shared = __esm({
  "../packages/sh-shared/index.mjs"() {
    __name(finiteNumber, "finiteNumber");
    __name(positiveNumber, "positiveNumber");
    __name(cleanSpotifyTitle, "cleanSpotifyTitle");
  }
});

// src/shared-utils.js
function jwtExpiryMs(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return 0;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return Number(JSON.parse(atob(padded)).exp || 0) * 1e3;
  } catch {
    return 0;
  }
}
function integer(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function positiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = integer(value);
  if (parsed == null || parsed <= 0) return fallback;
  return Math.min(parsed, maximum);
}
function text(value) {
  if (value === null || value === void 0) return null;
  const parsed = String(value).trim();
  return parsed || null;
}
function enabled(value) {
  return value === true || value === 1 || /^(1|true|yes|on)$/i.test(String(value || ""));
}
function chunks(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}
function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function enabledUnlessDisabled(value, fallback = true) {
  if (value == null || value === "") return fallback;
  return !["0", "false", "no", "off"].includes(String(value).trim().toLowerCase());
}
function boundedText(value, maximum = 500) {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed.slice(0, maximum) : null;
}
function safePositiveIntegerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function integerOrNull(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function booleanCode(value) {
  if (value === null || value === void 0) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value === 0 ? 0 : 1;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
function nonNegativeInteger(value, fallback = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(parsed, maximum);
}
var DAY_MS, MINUTE_MS, EMPTY_DEPENDENCIES, JSON_QUEUE_SEND_OPTIONS, PUBLIC_HEADERS, normalizeBearer;
var init_shared_utils = __esm({
  "src/shared-utils.js"() {
    init_sh_shared();
    DAY_MS = 864e5;
    MINUTE_MS = 6e4;
    EMPTY_DEPENDENCIES = Object.freeze({});
    JSON_QUEUE_SEND_OPTIONS = Object.freeze({ contentType: "json" });
    PUBLIC_HEADERS = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      vary: "accept-encoding"
    });
    normalizeBearer = /* @__PURE__ */ __name((value) => String(value || "").replace(/^Bearer\s+/i, "").trim(), "normalizeBearer");
    __name(jwtExpiryMs, "jwtExpiryMs");
    __name(integer, "integer");
    __name(positiveInteger, "positiveInteger");
    __name(text, "text");
    __name(enabled, "enabled");
    __name(chunks, "chunks");
    __name(objectValue, "objectValue");
    __name(enabledUnlessDisabled, "enabledUnlessDisabled");
    __name(boundedText, "boundedText");
    __name(safePositiveIntegerOrNull, "safePositiveIntegerOrNull");
    __name(integerOrNull, "integerOrNull");
    __name(booleanCode, "booleanCode");
    __name(nonNegativeInteger, "nonNegativeInteger");
  }
});

// src/collector-failure.js
function failureStateMemo(db) {
  return db && (typeof db === "object" || typeof db === "function") ? db : null;
}
function text2(value) {
  return String(value ?? "").trim();
}
function sanitizeFailureDetail(value) {
  return text2(value).replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]").replace(/authorization["'=:\s]+[A-Za-z0-9._~+/=-]+/gi, "authorization=[redacted]").replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[jwt-redacted]").replace(/\bre_[A-Za-z0-9_-]{12,}\b/g, "[api-key-redacted]").slice(0, 800);
}
function hasStatus(detail, status) {
  return new RegExp(`(?:status[=: ]*|HTTP\\s*|API\\s*)${status}\\b`, "i").test(detail);
}
function definition(code) {
  return DEFINITIONS[code] || DEFINITIONS.COLLECTOR_INTERNAL_ERROR;
}
function stageLabel(stage) {
  return STAGE_LABELS[stage] || stage || STAGE_LABELS.collector_unknown;
}
function diagnoseCollectorFailure(error, stage = "collector_unknown", at = Date.now()) {
  if (error?.diagnosis?.code) {
    return {
      ...error.diagnosis,
      at: finiteNumber(error.diagnosis.at) ?? at
    };
  }
  const detail = sanitizeFailureDetail(error?.message || error || "unknown error");
  const lower = detail.toLowerCase();
  let code = "COLLECTOR_INTERNAL_ERROR";
  if (/db binding (?:is )?missing|d1 binding/i.test(detail)) {
    code = "D1_BINDING_MISSING";
  } else if (/no such table|no such column|has no column named|migration required|SQLITE_SCHEMA/i.test(detail)) {
    code = "D1_SCHEMA_ERROR";
  } else if (stage.startsWith("d1_read_")) {
    code = "D1_READ_ERROR";
  } else if (stage.startsWith("d1_write_")) {
    code = "D1_WRITE_ERROR";
  } else if (/D1_ERROR|database error|SQLITE_BUSY|SQLITE_FULL|SQLITE_IOERR|D1 ingest failed/i.test(detail)) {
    code = /select|read|first\(|\.all\(|prepare.*select/i.test(lower) ? "D1_READ_ERROR" : "D1_WRITE_ERROR";
  } else if (stage === "sh_auth" || hasStatus(detail, 401) || hasStatus(detail, 403) || /authentication failed|session expired|guest token failed|guest login failed|guest verification failed|authentication backoff/i.test(detail)) {
    code = "STATIONHEAD_AUTH_ERROR";
  } else if (hasStatus(detail, 429)) {
    code = "STATIONHEAD_RATE_LIMIT";
  } else if (stage === "sh_channel_payload" || hasStatus(detail, 404) || hasStatus(detail, 410) || /invalid json|unexpected token|response shape|payload shape|missing required|仕様変更|schema changed/i.test(detail)) {
    code = "STATIONHEAD_API_CHANGED";
  } else if (/timeout|timed out|aborted|aborterror/i.test(detail)) {
    code = "STATIONHEAD_TIMEOUT";
  } else if (/(?:status[=: ]*|HTTP\s*|API\s*)5\d\d\b|Stationhead API 5\d\d/i.test(detail)) {
    code = "STATIONHEAD_UPSTREAM_ERROR";
  } else if (/fetch failed|network|dns|econn|socket|connection reset|connection refused/i.test(detail)) {
    code = "NETWORK_ERROR";
  } else if (/validation|expected object|required field|invalid channel/i.test(detail)) {
    code = "DATA_VALIDATION_ERROR";
  }
  const meta = definition(code);
  return {
    code,
    stage,
    stageLabel: stageLabel(stage),
    summary: meta.summary,
    detail,
    hint: meta.hint,
    at
  };
}
function asCollectorFailure(error, stage = "collector_unknown", at = Date.now()) {
  if (error instanceof CollectorFailure) return error;
  return new CollectorFailure(diagnoseCollectorFailure(error, stage, at), error);
}
async function recordCollectorFailure(env, error, stage = "collector_unknown", source = "worker", at = Date.now()) {
  const diagnosis = diagnoseCollectorFailure(error, stage, at);
  const eventAt = finiteNumber(diagnosis.at) ?? at;
  const firstAt = finiteNumber(diagnosis.firstAt) ?? eventAt;
  if (!env?.DB) return { diagnosis, recorded: false, recordError: "DB binding missing" };
  const memo = failureStateMemo(env.DB);
  if (memo) failureStateAbsentAt.delete(memo);
  try {
    await env.DB.prepare(`INSERT INTO sh_collector_failure_state (
        id,first_failure_at,last_failure_at,code,stage,summary,detail,hint,source,
        consecutive_failures,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,1,?)
      ON CONFLICT(id) DO UPDATE SET
        first_failure_at=MIN(sh_collector_failure_state.first_failure_at,excluded.first_failure_at),
        last_failure_at=excluded.last_failure_at,
        code=excluded.code,stage=excluded.stage,summary=excluded.summary,
        detail=excluded.detail,hint=excluded.hint,source=excluded.source,
        consecutive_failures=sh_collector_failure_state.consecutive_failures+1,
        updated_at=excluded.updated_at`).bind(
      STATE_ID,
      firstAt,
      eventAt,
      diagnosis.code,
      diagnosis.stage,
      diagnosis.summary,
      diagnosis.detail || null,
      diagnosis.hint || null,
      source,
      eventAt
    ).run();
    return { diagnosis, recorded: true };
  } catch (recordError) {
    return {
      diagnosis,
      recorded: false,
      recordError: sanitizeFailureDetail(recordError?.message || recordError)
    };
  }
}
async function clearCollectorFailure(env, now = Date.now()) {
  const db = env?.DB;
  if (!db) return false;
  const memo = failureStateMemo(db);
  const absentAt = memo ? failureStateAbsentAt.get(memo) : void 0;
  if (absentAt !== void 0 && now >= absentAt && now - absentAt < FAILURE_STATE_REVALIDATE_MS) {
    return false;
  }
  const row = await db.prepare(
    "SELECT 1 AS present FROM sh_collector_failure_state WHERE id=? LIMIT 1"
  ).bind(STATE_ID).first();
  if (!row) {
    if (memo) failureStateAbsentAt.set(memo, now);
    return false;
  }
  await db.prepare("DELETE FROM sh_collector_failure_state WHERE id=?").bind(STATE_ID).run();
  if (memo) failureStateAbsentAt.set(memo, now);
  return true;
}
var STATE_ID, FAILURE_STATE_REVALIDATE_MS, failureStateAbsentAt, DEFINITIONS, STAGE_LABELS, CollectorFailure;
var init_collector_failure = __esm({
  "src/collector-failure.js"() {
    init_shared_utils();
    STATE_ID = "stationhead";
    FAILURE_STATE_REVALIDATE_MS = 60 * 6e4;
    failureStateAbsentAt = /* @__PURE__ */ new WeakMap();
    __name(failureStateMemo, "failureStateMemo");
    DEFINITIONS = {
      D1_BINDING_MISSING: {
        summary: "Cloudflare D1\u306E\u30D0\u30A4\u30F3\u30C7\u30A3\u30F3\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093",
        hint: "Worker\u306ED1\u30D0\u30A4\u30F3\u30C7\u30A3\u30F3\u30B0\u540D\u304CDB\u306B\u306A\u3063\u3066\u3044\u308B\u304B\u3001\u30C7\u30D7\u30ED\u30A4\u8A2D\u5B9A\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      D1_SCHEMA_ERROR: {
        summary: "D1\u306E\u30C6\u30FC\u30D6\u30EB\u307E\u305F\u306F\u5217\u304C\u4E0D\u8DB3\u3057\u3066\u3044\u307E\u3059",
        hint: "\u672A\u9069\u7528\u306ED1\u30DE\u30A4\u30B0\u30EC\u30FC\u30B7\u30E7\u30F3\u304C\u306A\u3044\u304B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      D1_READ_ERROR: {
        summary: "D1\u304B\u3089\u5FC5\u8981\u306A\u72B6\u614B\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
        hint: "Cloudflare D1\u306E\u969C\u5BB3\u72B6\u6CC1\u3001DB\u30D0\u30A4\u30F3\u30C7\u30A3\u30F3\u30B0\u3001\u8AAD\u307F\u53D6\u308A\u30AF\u30A8\u30EA\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      D1_WRITE_ERROR: {
        summary: "\u53D6\u5F97\u3057\u305F\u30C7\u30FC\u30BF\u3092D1\u3078\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
        hint: "Cloudflare D1\u306E\u969C\u5BB3\u72B6\u6CC1\u3001\u5BB9\u91CF\u30FB\u5236\u9650\u3001\u66F8\u304D\u8FBC\u307F\u30AF\u30A8\u30EA\u3001\u30DE\u30A4\u30B0\u30EC\u30FC\u30B7\u30E7\u30F3\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      STATIONHEAD_AUTH_ERROR: {
        summary: "Stationhead\u306E\u8A8D\u8A3C\u307E\u305F\u306F\u30B2\u30B9\u30C8\u30BB\u30C3\u30B7\u30E7\u30F3\u53D6\u5F97\u306B\u5931\u6557\u3057\u307E\u3057\u305F",
        hint: "Stationhead\u306E\u8A8D\u8A3CAPI\u3001\u30C8\u30FC\u30AF\u30F3\u767A\u884C\u4ED5\u69D8\u3001app-version\u3001\u30A2\u30AF\u30BB\u30B9\u5236\u9650\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      STATIONHEAD_API_CHANGED: {
        summary: "Stationhead API\u306E\u30A8\u30F3\u30C9\u30DD\u30A4\u30F3\u30C8\u307E\u305F\u306F\u30EC\u30B9\u30DD\u30F3\u30B9\u5F62\u5F0F\u304C\u5909\u308F\u3063\u305F\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059",
        hint: "\u5BFE\u8C61\u30A8\u30F3\u30C9\u30DD\u30A4\u30F3\u30C8\u3001HTTP\u30B9\u30C6\u30FC\u30BF\u30B9\u3001JSON\u69CB\u9020\u3001\u5FC5\u9808\u9805\u76EE\u540D\u3092\u518D\u8ABF\u67FB\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      STATIONHEAD_RATE_LIMIT: {
        summary: "Stationhead API\u306E\u30A2\u30AF\u30BB\u30B9\u5236\u9650\u3092\u53D7\u3051\u307E\u3057\u305F",
        hint: "\u53CE\u96C6\u9593\u9694\u3068\u30EA\u30C8\u30E9\u30A4\u983B\u5EA6\u3092\u78BA\u8A8D\u3057\u3001429\u5FDC\u7B54\u304C\u7D9A\u304F\u5834\u5408\u306F\u547C\u3073\u51FA\u3057\u56DE\u6570\u3092\u6E1B\u3089\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      STATIONHEAD_UPSTREAM_ERROR: {
        summary: "Stationhead\u5074\u306E\u30B5\u30FC\u30D0\u30FC\u30A8\u30E9\u30FC\u3067\u53D6\u5F97\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
        hint: "Stationhead\u5074\u306E\u4E00\u6642\u969C\u5BB3\u306E\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u7D99\u7D9A\u3059\u308B\u5834\u5408\u306FAPI\u4ED5\u69D8\u3082\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      STATIONHEAD_TIMEOUT: {
        summary: "Stationhead API\u304C\u6642\u9593\u5185\u306B\u5FDC\u7B54\u3057\u307E\u305B\u3093\u3067\u3057\u305F",
        hint: "Stationhead\u5074\u306E\u5FDC\u7B54\u9045\u5EF6\u3001\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u3001REQUEST_TIMEOUT_MS\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      NETWORK_ERROR: {
        summary: "\u5916\u90E8API\u3078\u306E\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u63A5\u7D9A\u306B\u5931\u6557\u3057\u307E\u3057\u305F",
        hint: "Cloudflare Worker\u306E\u5916\u90E8\u901A\u4FE1\u3001DNS\u3001\u63A5\u7D9A\u5148\u306E\u7A3C\u50CD\u72B6\u6CC1\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      DATA_VALIDATION_ERROR: {
        summary: "\u53D6\u5F97\u30C7\u30FC\u30BF\u304C\u60F3\u5B9A\u3057\u3066\u3044\u308B\u69CB\u9020\u3092\u6E80\u305F\u3057\u3066\u3044\u307E\u305B\u3093",
        hint: "Stationhead\u306E\u30EC\u30B9\u30DD\u30F3\u30B9\u69CB\u9020\u5909\u66F4\u307E\u305F\u306F\u6B20\u640D\u30C7\u30FC\u30BF\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      },
      COLLECTOR_INTERNAL_ERROR: {
        summary: "\u53CE\u96C6\u51E6\u7406\u5185\u90E8\u3067\u4E88\u671F\u3057\u306A\u3044\u30A8\u30E9\u30FC\u304C\u767A\u751F\u3057\u307E\u3057\u305F",
        hint: "Worker\u30ED\u30B0\u3068\u76F4\u8FD1\u306E\u30B3\u30FC\u30C9\u5909\u66F4\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      }
    };
    STAGE_LABELS = {
      collector_start: "\u53CE\u96C6\u958B\u59CB",
      d1_read_auth_state: "D1\u304B\u3089\u8A8D\u8A3C\u72B6\u614B\u3092\u8AAD\u307F\u8FBC\u307F",
      d1_write_auth_state: "D1\u3078\u8A8D\u8A3C\u72B6\u614B\u3092\u66F8\u304D\u8FBC\u307F",
      d1_read_collector_state: "D1\u304B\u3089\u53CE\u96C6\u72B6\u614B\u3092\u8AAD\u307F\u8FBC\u307F",
      sh_auth: "Stationhead\u30B2\u30B9\u30C8\u8A8D\u8A3C",
      sh_channel_request: "Stationhead\u30C1\u30E3\u30F3\u30CD\u30EB\u60C5\u5831\u53D6\u5F97",
      sh_channel_payload: "Stationhead\u30C1\u30E3\u30F3\u30CD\u30EB\u5FDC\u7B54\u691C\u8A3C",
      d1_write_collector_heartbeat: "D1\u3078\u53CE\u96C6\u30CF\u30FC\u30C8\u30D3\u30FC\u30C8\u3092\u66F8\u304D\u8FBC\u307F",
      d1_write_snapshot: "D1\u3078\u30C1\u30E3\u30F3\u30CD\u30EB\u30B9\u30CA\u30C3\u30D7\u30B7\u30E7\u30C3\u30C8\u3092\u66F8\u304D\u8FBC\u307F",
      d1_write_queue: "D1\u3078\u518D\u751F\u30AD\u30E5\u30FC\u3092\u66F8\u304D\u8FBC\u307F",
      sh_chat_history: "Stationhead\u30B3\u30E1\u30F3\u30C8\u5C65\u6B74\u53D6\u5F97",
      d1_write_comments: "D1\u3078\u30B3\u30E1\u30F3\u30C8\u3092\u66F8\u304D\u8FBC\u307F",
      d1_write_track_metadata: "D1\u3078\u697D\u66F2\u30E1\u30BF\u30C7\u30FC\u30BF\u3092\u66F8\u304D\u8FBC\u307F",
      d1_write_collector_state: "D1\u3078\u53CE\u96C6\u7D50\u679C\u72B6\u614B\u3092\u66F8\u304D\u8FBC\u307F",
      collector_unknown: "\u53CE\u96C6\u51E6\u7406",
      stationhead_auth: "Stationhead\u30B2\u30B9\u30C8\u8A8D\u8A3C",
      stationhead_channel_request: "Stationhead\u30C1\u30E3\u30F3\u30CD\u30EB\u60C5\u5831\u53D6\u5F97",
      stationhead_channel_payload: "Stationhead\u30C1\u30E3\u30F3\u30CD\u30EB\u5FDC\u7B54\u691C\u8A3C",
      stationhead_chat_history: "Stationhead\u30B3\u30E1\u30F3\u30C8\u5C65\u6B74\u53D6\u5F97"
    };
    __name(text2, "text");
    __name(sanitizeFailureDetail, "sanitizeFailureDetail");
    __name(hasStatus, "hasStatus");
    __name(definition, "definition");
    __name(stageLabel, "stageLabel");
    __name(diagnoseCollectorFailure, "diagnoseCollectorFailure");
    CollectorFailure = class extends Error {
      static {
        __name(this, "CollectorFailure");
      }
      constructor(diagnosis, cause = null) {
        super(`${diagnosis.code} at ${diagnosis.stage}: ${diagnosis.detail || diagnosis.summary}`);
        this.name = "CollectorFailure";
        this.diagnosis = diagnosis;
        this.cause = cause || void 0;
      }
    };
    __name(asCollectorFailure, "asCollectorFailure");
    __name(recordCollectorFailure, "recordCollectorFailure");
    __name(clearCollectorFailure, "clearCollectorFailure");
  }
});

// src/sh-read-cache.js
function cacheable(input, init, now) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
  if (!raw || !String(raw).startsWith(PREFIX)) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.origin !== ORIGIN2) return null;
  const method = String(init?.method || input?.method || "GET").toUpperCase();
  const chat = method === "GET" && /\/station\/[^/]+\/chatHistory\/?$/i.test(url.pathname);
  const guest = method === "POST" && /\/station\/handle\/[^/]+\/guest\/?$/i.test(url.pathname);
  if (!chat && !guest) return null;
  let body = "";
  if (guest) {
    if (init?.body == null) {
      if (typeof Request === "function" && input instanceof Request) return null;
    } else if (typeof init.body === "string") body = init.body;
    else return null;
    if (body.trim() && body.trim() !== "{}") return null;
  }
  const headers = new Headers(init?.headers || input?.headers || void 0);
  return { minute: Math.floor(now / 6e4), key: [method, url.toString(), body, headers.get("sth-device-uid") || "", headers.get("authorization") || ""].join("\n") };
}
function responseFromSnapshot3(snapshot) {
  return new Response(snapshot.body, {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
async function responseSnapshot3(response) {
  return {
    body: NULL_BODY_STATUS.has(response.status) ? null : await response.clone().text(),
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()]
  };
}
function createShReadFetch(nativeFetch, nowFn = Date.now) {
  if (typeof nativeFetch !== "function") throw new TypeError("nativeFetch must be a function");
  const cache2 = /* @__PURE__ */ new Map();
  let minute = null;
  const wrapped = /* @__PURE__ */ __name(async (input, init = {}) => {
    const request = cacheable(input, init, Number(nowFn()) || Date.now());
    if (!request) return nativeFetch(input, init);
    if (minute !== request.minute) {
      cache2.clear();
      minute = request.minute;
    }
    const existing = cache2.get(request.key);
    if (existing) return responseFromSnapshot3(existing);
    const response = await nativeFetch(input, init);
    if (!response?.ok) return response;
    let snapshot;
    try {
      snapshot = await responseSnapshot3(response);
    } catch {
      return response;
    }
    if (minute !== request.minute) return response;
    while (cache2.size >= MAX) cache2.delete(cache2.keys().next().value);
    cache2.set(request.key, snapshot);
    return response;
  }, "wrapped");
  Object.defineProperty(wrapped, MARK, { value: true });
  return wrapped;
}
var ORIGIN2, PREFIX, MAX, MARK, NULL_BODY_STATUS;
var init_sh_read_cache = __esm({
  "src/sh-read-cache.js"() {
    ORIGIN2 = "https://production1.stationhead.com";
    PREFIX = `${ORIGIN2}/station/`;
    MAX = 32;
    MARK = /* @__PURE__ */ Symbol.for("sh-monitor.sh-read-cache");
    NULL_BODY_STATUS = /* @__PURE__ */ new Set([101, 204, 205, 304]);
    __name(cacheable, "cacheable");
    __name(responseFromSnapshot3, "responseFromSnapshot");
    __name(responseSnapshot3, "responseSnapshot");
    __name(createShReadFetch, "createShReadFetch");
    if (typeof globalThis.fetch === "function" && !globalThis.fetch[MARK]) globalThis.fetch = createShReadFetch(globalThis.fetch.bind(globalThis));
  }
});

// src/request-signal.js
function combinedAbortSignal(existingSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!existingSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([existingSignal, timeoutSignal]);
  }
  return existingSignal;
}
var init_request_signal = __esm({
  "src/request-signal.js"() {
    __name(combinedAbortSignal, "combinedAbortSignal");
  }
});

// src/track-metadata.js
function normalizedIsrc(value) {
  return String(value || "").trim().toUpperCase() || null;
}
function decodeHtmlEntities(value) {
  return String(value || "").replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16))).replace(/&#([0-9]+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10))).replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}
function htmlAttributeContent(html, property) {
  const source = String(html || "");
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const propertyFirst = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
  const contentFirst = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i");
  return decodeHtmlEntities(source.match(propertyFirst)?.[1] || source.match(contentFirst)?.[1] || "").trim() || null;
}
function spotifyPageMetadata(html) {
  const source = String(html || "");
  const rawTitle = decodeHtmlEntities(source.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
  if (!rawTitle) return null;
  const parsed = cleanSpotifyTitle(rawTitle);
  if (!parsed.title || !parsed.artist) return null;
  return {
    title: parsed.title,
    artist: parsed.artist,
    displayTitle: parsed.displayTitle,
    thumbnail_url: htmlAttributeContent(source, "og:image"),
    rawTitle
  };
}
async function fetchSpotifyPage(spotifyUrl, config2) {
  return fetch(spotifyUrl, {
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "Mozilla/5.0 (compatible; HomePanelMetadata/1.0)"
    },
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  }).then(async (response) => {
    if (!response.ok) return null;
    return spotifyPageMetadata(await response.text());
  }).catch(() => null);
}
async function fetchTrackMetadata(track, config2) {
  const spotifyId = String(track?.spotify_id || "").trim();
  if (!spotifyId) return null;
  const spotifyUrl = `https://open.spotify.com/track/${encodeURIComponent(spotifyId)}`;
  const spotify = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
    {
      headers: { accept: "application/json" },
      signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
    }
  ).then((response) => response.ok ? response.json() : null).catch(() => null);
  if (spotify?.title) {
    const parsed = cleanSpotifyTitle(spotify.title);
    const title = parsed.title;
    const artist = String(spotify.author_name || spotify.author || "").trim() || parsed.artist || null;
    if (title && artist) {
      return {
        spotify_id: spotifyId,
        isrc: normalizedIsrc(track?.isrc),
        spotify_url: spotifyUrl,
        title,
        artist,
        display_title: `${title} \u2014 ${artist}`,
        thumbnail_url: spotify.thumbnail_url || null,
        source: "spotify_oembed",
        fetched_at: Date.now(),
        raw: { spotify }
      };
    }
  }
  const page = await fetchSpotifyPage(spotifyUrl, config2);
  if (!page?.title || !page?.artist) return null;
  return {
    spotify_id: spotifyId,
    isrc: normalizedIsrc(track?.isrc),
    spotify_url: spotifyUrl,
    title: page.title,
    artist: page.artist,
    display_title: page.displayTitle || `${page.title} \u2014 ${page.artist}`,
    thumbnail_url: spotify?.thumbnail_url || page.thumbnail_url || null,
    // Keep the existing authoritative source class. raw.spotify_page records
    // that the public track page, rather than oEmbed, supplied the presentation.
    source: "spotify_oembed",
    fetched_at: Date.now(),
    raw: {
      spotify: spotify || null,
      spotify_page: { title: page.rawTitle, thumbnail_url: page.thumbnail_url || null }
    }
  };
}
var COMPLETE_CACHE_MS, RETRY_MS, FAILURE_RETRY_MS;
var init_track_metadata = __esm({
  "src/track-metadata.js"() {
    init_shared_utils();
    init_request_signal();
    COMPLETE_CACHE_MS = 6 * 60 * 60 * 1e3;
    RETRY_MS = 24 * 60 * 60 * 1e3;
    FAILURE_RETRY_MS = 15 * 60 * 1e3;
    __name(normalizedIsrc, "normalizedIsrc");
    __name(decodeHtmlEntities, "decodeHtmlEntities");
    __name(htmlAttributeContent, "htmlAttributeContent");
    __name(spotifyPageMetadata, "spotifyPageMetadata");
    __name(fetchSpotifyPage, "fetchSpotifyPage");
    __name(fetchTrackMetadata, "fetchTrackMetadata");
  }
});

// src/shared.js
var init_shared = __esm({
  "src/shared.js"() {
    init_sh_read_cache();
    init_shared_utils();
    init_track_metadata();
  }
});

// src/collector-config.js
function snapshotPersistenceIntervalMs(env) {
  const parsed = Number(env?.SNAPSHOT_PERSIST_INTERVAL_MS);
  if (!Number.isFinite(parsed) || parsed < MINUTE_MS) return MINUTE_MS;
  return Math.min(Math.trunc(parsed), 60 * MINUTE_MS);
}
function snapshotPersistenceDue(env, observedAt) {
  const interval = snapshotPersistenceIntervalMs(env);
  if (interval <= MINUTE_MS) return true;
  const timestamp2 = Number(observedAt);
  if (!Number.isFinite(timestamp2) || timestamp2 < 0) return true;
  return Math.floor(timestamp2 / interval) !== Math.floor((timestamp2 - MINUTE_MS) / interval);
}
function firstDefined() {
  for (let index = 0; index < arguments.length; index += 1) {
    const value = arguments[index];
    if (value !== void 0 && value !== null) return value;
  }
  return void 0;
}
function boundedNonNegativeInteger(value, fallback, maximum) {
  if (value == null || typeof value === "string" && value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.min(Math.trunc(parsed), maximum);
}
function configFromEnv(env) {
  return {
    channelAlias: env.CHANNEL_ALIAS || "buddies",
    chatLimit: boundedNonNegativeInteger(env.CHAT_LIMIT, 100, 100),
    appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
    collectorId: env.COLLECTOR_ID || "cloudflare-worker",
    metadataLimit: Math.min(positiveNumber(env.METADATA_LIMIT, 3), 10),
    metadataRefreshIntervalMs: Math.max(
      15 * 6e4,
      Math.min(positiveNumber(env.METADATA_REFRESH_INTERVAL_MS, 15 * 6e4), 7 * 24 * 60 * 6e4)
    ),
    requestTimeoutMs: Math.min(positiveNumber(env.REQUEST_TIMEOUT_MS, 15e3), 3e4),
    collectionSignal: env.__COLLECTION_ABORT_SIGNAL || env.__COLLECTION_FETCH_ABORT_SIGNAL || null,
    rawChannelPayload: env.__RAW_CHANNEL_PAYLOAD || null
  };
}
function shHeaders(state, config2) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    authorization: `Bearer ${state.authToken}`,
    "app-platform": "web",
    "app-version": config2.appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer: "https://www.stationhead.com/",
    "sth-device-uid": state.deviceUid,
    "user-agent": DEFAULT_USER_AGENT
  };
}
async function shJson(state, config2, path) {
  if (config2.rawChannelPayload && String(path).startsWith("/channels/alias/")) {
    return config2.rawChannelPayload;
  }
  const response = await fetch(`${API_BASE}${path}`, {
    headers: shHeaders(state, config2),
    signal: combinedAbortSignal(config2.collectionSignal, config2.requestTimeoutMs)
  });
  const refreshed = normalizeBearer(response.headers.get("authorization"));
  if (refreshed && refreshed !== state.authToken) {
    state.authToken = refreshed;
    state.tokenExpiresAt = jwtExpiryMs(refreshed);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    if (response.status === 401) {
      throw new Error(`Stationhead session expired (401). Refresh the Worker secrets. ${body.slice(0, 200)}`);
    }
    throw new Error(`Stationhead API ${response.status}: ${path}${body ? ` | ${body.slice(0, 300)}` : ""}`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new Error(`Stationhead API invalid JSON: ${path} | ${sanitizeFailureDetail(error?.message || error)}`);
  }
}
var API_BASE, STATIONHEAD_AUTH_PAGE_URL, DEFAULT_USER_AGENT;
var init_collector_config = __esm({
  "src/collector-config.js"() {
    init_shared();
    init_collector_failure();
    init_request_signal();
    init_shared_utils();
    __name(snapshotPersistenceIntervalMs, "snapshotPersistenceIntervalMs");
    __name(snapshotPersistenceDue, "snapshotPersistenceDue");
    API_BASE = "https://production1.stationhead.com";
    STATIONHEAD_AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
    DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
    __name(firstDefined, "firstDefined");
    __name(boundedNonNegativeInteger, "boundedNonNegativeInteger");
    __name(configFromEnv, "configFromEnv");
    __name(shHeaders, "shHeaders");
    __name(shJson, "shJson");
  }
});

// src/track-metadata-quality.js
function normalizedText(value) {
  return String(value ?? "").trim();
}
function looksLikeSpotifyTrackId(value) {
  return SPOTIFY_TRACK_ID_PATTERN.test(normalizedText(value));
}
function trackSpotifyIdValue(track) {
  const explicit = normalizedText(track?.spotify_id);
  if (explicit) return explicit;
  const title = normalizedText(track?.title);
  const artist = normalizedText(track?.artist);
  const displayTitle = normalizedText(track?.display_title);
  if (looksLikeSpotifyTrackId(title) && (!artist || artist === title || displayTitle === title)) return title;
  if (looksLikeSpotifyTrackId(artist) && (!title || title === artist || displayTitle === artist)) return artist;
  if (looksLikeSpotifyTrackId(displayTitle) && (!title || title === displayTitle) && (!artist || artist === displayTitle)) return displayTitle;
  return null;
}
function isSpotifyIdPlaceholder(value, spotifyId) {
  const text7 = normalizedText(value);
  const id = normalizedText(spotifyId);
  return Boolean(text7 && id && text7 === id);
}
function trackTitleValue(value) {
  const text7 = normalizedText(value);
  if (!text7) return null;
  return TITLE_PLACEHOLDERS.has(text7.normalize("NFKC").toLowerCase()) ? null : text7;
}
function trackArtistValue(value) {
  const text7 = normalizedText(value);
  if (!text7) return null;
  return ARTIST_PLACEHOLDERS.has(text7.normalize("NFKC").toLowerCase()) ? null : text7;
}
function trackDisplayTitleParts(value, knownTitle = null) {
  const displayTitle = trackTitleValue(value);
  const directTitle = trackTitleValue(knownTitle);
  if (!displayTitle) return { displayTitle: null, title: directTitle, artist: null };
  for (const separator of [" \u2014 ", " \u2013 ", " - ", " \xB7 ", " \u2022 "]) {
    const index = displayTitle.lastIndexOf(separator);
    if (index <= 0) continue;
    const left = displayTitle.slice(0, index).trim();
    const right = displayTitle.slice(index + separator.length).trim();
    if (!left || !right) continue;
    if (directTitle && right === directTitle) {
      return { displayTitle, title: directTitle, artist: trackArtistValue(left) };
    }
    if (!directTitle || left === directTitle) {
      return {
        displayTitle,
        title: directTitle || trackTitleValue(left),
        artist: trackArtistValue(right)
      };
    }
  }
  return { displayTitle, title: directTitle || displayTitle, artist: null };
}
function resolvedTrackMetadata(track) {
  const spotifyId = trackSpotifyIdValue(track);
  const rawTitle = trackTitleValue(track?.title);
  const rawArtist = trackArtistValue(track?.artist);
  const directTitle = isSpotifyIdPlaceholder(rawTitle, spotifyId) ? null : rawTitle;
  const directArtist = isSpotifyIdPlaceholder(rawArtist, spotifyId) ? null : rawArtist;
  const displaySource = isSpotifyIdPlaceholder(track?.display_title, spotifyId) ? null : track?.display_title;
  const display = trackDisplayTitleParts(displaySource, directTitle);
  const displayTitle = isSpotifyIdPlaceholder(display.displayTitle, spotifyId) ? null : display.displayTitle;
  const displayResolvedTitle = isSpotifyIdPlaceholder(display.title, spotifyId) ? null : display.title;
  const displayArtist = isSpotifyIdPlaceholder(display.artist, spotifyId) ? null : display.artist;
  return {
    spotifyId,
    title: directTitle || displayResolvedTitle,
    artist: directArtist || displayArtist,
    displayTitle
  };
}
function trackNeedsHydration(track) {
  const resolved = resolvedTrackMetadata(track);
  return !resolved.title || !resolved.artist || !normalizedText(track?.thumbnail_url);
}
function sanitizeQueueTrackMetadata(queue) {
  if (!Array.isArray(queue?.tracks) || !queue.tracks.length) return queue;
  let changed = false;
  const tracks = queue.tracks.map((track) => {
    if (!track || typeof track !== "object") return track;
    const resolved = resolvedTrackMetadata(track);
    const rawSpotifyId = normalizedText(track.spotify_id);
    const rawTitle = normalizedText(track.title);
    const rawArtist = normalizedText(track.artist);
    const spotifyId = resolved.spotifyId || null;
    const title = resolved.title || null;
    const artist = resolved.artist || null;
    const displayTitle = resolved.displayTitle || null;
    const spotifyChanged = spotifyId !== (rawSpotifyId || null);
    const titleChanged = title !== (rawTitle || null);
    const artistChanged = artist !== (rawArtist || null);
    const displayChanged = displayTitle !== (normalizedText(track.display_title) || null);
    if (!spotifyChanged && !titleChanged && !artistChanged && !displayChanged) return track;
    changed = true;
    const hasSpotifyId = Object.prototype.hasOwnProperty.call(track, "spotify_id");
    const hasDisplayTitle = Object.prototype.hasOwnProperty.call(track, "display_title");
    return {
      ...track,
      ...spotifyId || hasSpotifyId ? { spotify_id: spotifyId } : {},
      title,
      artist,
      ...displayTitle || hasDisplayTitle ? { display_title: displayTitle } : {}
    };
  });
  return changed ? { ...queue, tracks } : queue;
}
function sanitizeMetadataRow(row) {
  if (!row || typeof row !== "object") return row;
  const resolved = resolvedTrackMetadata(row);
  const hasSpotifyId = Object.prototype.hasOwnProperty.call(row, "spotify_id");
  const hasDisplayTitle = Object.prototype.hasOwnProperty.call(row, "display_title");
  return {
    ...row,
    ...resolved.spotifyId || hasSpotifyId ? { spotify_id: resolved.spotifyId || null } : {},
    title: resolved.title,
    artist: resolved.artist,
    ...resolved.displayTitle || hasDisplayTitle ? { display_title: resolved.displayTitle || null } : {}
  };
}
var TITLE_PLACEHOLDERS, ARTIST_PLACEHOLDERS, SPOTIFY_TRACK_ID_PATTERN;
var init_track_metadata_quality = __esm({
  "src/track-metadata-quality.js"() {
    TITLE_PLACEHOLDERS = /* @__PURE__ */ new Set([
      "\u66F2\u540D\u4E0D\u660E",
      "\u66F2\u540D\u2026",
      "\u66F2\u540D...",
      "unknown",
      "unknown title",
      "_",
      "-",
      "\u2014"
    ]);
    ARTIST_PLACEHOLDERS = /* @__PURE__ */ new Set([
      "\u30A2\u30FC\u30C6\u30A3\u30B9\u30C8\u4E0D\u660E",
      "unknown",
      "unknown artist",
      "_",
      "-",
      "\u2014"
    ]);
    SPOTIFY_TRACK_ID_PATTERN = /^[A-Za-z0-9]{22}$/;
    __name(normalizedText, "normalizedText");
    __name(looksLikeSpotifyTrackId, "looksLikeSpotifyTrackId");
    __name(trackSpotifyIdValue, "trackSpotifyIdValue");
    __name(isSpotifyIdPlaceholder, "isSpotifyIdPlaceholder");
    __name(trackTitleValue, "trackTitleValue");
    __name(trackArtistValue, "trackArtistValue");
    __name(trackDisplayTitleParts, "trackDisplayTitleParts");
    __name(resolvedTrackMetadata, "resolvedTrackMetadata");
    __name(trackNeedsHydration, "trackNeedsHydration");
    __name(sanitizeQueueTrackMetadata, "sanitizeQueueTrackMetadata");
    __name(sanitizeMetadataRow, "sanitizeMetadataRow");
  }
});

// src/stationhead-queue-normalize.js
function stationheadQueueText(value, maximum = null) {
  if (value === void 0 || value === null) return null;
  const parsed = String(value).trim();
  if (!parsed) return null;
  return maximum == null ? parsed : parsed.slice(0, maximum);
}
function stationheadQueueBoolean(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value === 0 ? 0 : 1 : null;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return 1;
  if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
  return null;
}
function normalizeStationheadQueueTrack(item, position, { includeAppleMusic = false } = {}) {
  const track = item?.track || item || {};
  const artist = track?.artist || track?.artists?.[0] || {};
  const album = track?.album || {};
  const directTitle = stationheadQueueText(track?.title ?? track?.name, 500);
  const displayTitle = stationheadQueueText(track?.display_title ?? track?.displayTitle, 500);
  const display = trackDisplayTitleParts(displayTitle, directTitle);
  return {
    position,
    queue_track_id: finiteNumber(item?.id),
    stationhead_track_id: finiteNumber(track?.id),
    spotify_id: stationheadQueueText(track?.spotify_id),
    ...includeAppleMusic ? { apple_music_id: stationheadQueueText(track?.apple_music_id) } : {},
    deezer_id: stationheadQueueText(track?.deezer_id),
    isrc: stationheadQueueText(track?.isrc),
    duration_ms: finiteNumber(track?.duration),
    preview_url: stationheadQueueText(track?.preview),
    bite_count: finiteNumber(
      track?.bite_count ?? track?.biteCount ?? track?.likes ?? track?.like_count
    ),
    title: directTitle || display.title,
    artist: stationheadQueueText(
      typeof artist === "string" ? artist : artist?.name ?? track?.artist_name,
      500
    ) || display.artist,
    album_name: stationheadQueueText(album?.name ?? track?.album_name, 500),
    thumbnail_url: stationheadQueueText(
      track?.thumbnail_url ?? track?.image_url ?? track?.artwork_url ?? track?.album_art_url ?? album?.thumbnail_url ?? album?.image_url ?? album?.artwork_url ?? album?.images?.[0]?.url ?? item?.thumbnail_url ?? item?.image_url ?? item?.artwork_url ?? item?.album_art_url,
      2048
    ),
    ...displayTitle ? { display_title: displayTitle } : {}
  };
}
function normalizeStationheadQueue(queue, stationId, observedAt, { includeAppleMusic = false, includeCurrent = false } = {}) {
  if (!queue) return null;
  const items = Array.isArray(queue?.queue_tracks) ? queue.queue_tracks : Array.isArray(queue?.tracks) ? queue.tracks : [];
  const tracks = items.map((item, position) => normalizeStationheadQueueTrack(
    item,
    position,
    { includeAppleMusic }
  ));
  const startTime = finiteNumber(queue?.start_time);
  const normalized = {
    station_id: finiteNumber(queue?.station_id ?? stationId),
    queue_id: finiteNumber(queue?.id ?? queue?.queue_id),
    start_time: startTime,
    is_paused: queue?.is_paused ?? null,
    tracks
  };
  if (!includeCurrent) return normalized;
  let currentTrack = null;
  if (startTime != null && tracks.length && Number.isFinite(Number(observedAt))) {
    let elapsed = Math.max(0, Number(observedAt) - startTime);
    for (const track of tracks) {
      const duration = finiteNumber(track.duration_ms);
      if (!duration || elapsed < duration) {
        currentTrack = track;
        break;
      }
      elapsed -= duration;
    }
    if (!currentTrack) currentTrack = tracks.at(-1);
  }
  return {
    ...normalized,
    current_track_id: currentTrack?.stationhead_track_id ?? null,
    current_spotify_id: currentTrack?.spotify_id ?? null
  };
}
function stationheadQueueStructuralPayload(queue, { includeLikeCounts = false } = {}) {
  if (!queue) return null;
  return {
    station_id: finiteNumber(queue.station_id),
    queue_id: finiteNumber(queue.queue_id),
    start_time: finiteNumber(queue.start_time),
    is_paused: stationheadQueueBoolean(queue.is_paused),
    tracks: (Array.isArray(queue.tracks) ? queue.tracks : []).map((track) => ({
      position: finiteNumber(track.position),
      queue_track_id: finiteNumber(track.queue_track_id),
      stationhead_track_id: finiteNumber(track.stationhead_track_id),
      spotify_id: stationheadQueueText(track.spotify_id),
      deezer_id: stationheadQueueText(track.deezer_id),
      isrc: stationheadQueueText(track.isrc),
      duration_ms: finiteNumber(track.duration_ms),
      preview_url: stationheadQueueText(track.preview_url),
      ...includeLikeCounts ? { bite_count: finiteNumber(track.bite_count) } : {}
    }))
  };
}
var init_stationhead_queue_normalize = __esm({
  "src/stationhead-queue-normalize.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    __name(stationheadQueueText, "stationheadQueueText");
    __name(stationheadQueueBoolean, "stationheadQueueBoolean");
    __name(normalizeStationheadQueueTrack, "normalizeStationheadQueueTrack");
    __name(normalizeStationheadQueue, "normalizeStationheadQueue");
    __name(stationheadQueueStructuralPayload, "stationheadQueueStructuralPayload");
  }
});

// src/collector-payload.js
function validateChannelPayload(channel, expectedAlias) {
  if (!channel || typeof channel !== "object" || Array.isArray(channel)) {
    throw new Error("Stationhead channel response shape changed: root payload is not an object");
  }
  const channelId = firstDefined(channel.id, channel.channel_id);
  const channelAlias = String(channel.alias || channel.channel_alias || "").trim();
  if (channelId === void 0 || channelId === null) {
    throw new Error("Stationhead channel response shape changed: channel id is missing");
  }
  if (!channelAlias) {
    throw new Error("Stationhead channel response shape changed: channel alias is missing");
  }
  if (expectedAlias && channelAlias.toLowerCase() !== String(expectedAlias).trim().toLowerCase()) {
    throw new Error(`Stationhead channel response shape changed: expected alias=${expectedAlias}, received alias=${channelAlias}`);
  }
  if (!("current_station" in channel) && !("current_station_id" in channel)) {
    throw new Error("Stationhead channel response shape changed: current_station fields are missing");
  }
  return channel;
}
function extractIds(channel, state) {
  const station = channel?.current_station || null;
  state.channelId = firstDefined(channel?.id, state.channelId);
  state.stationId = firstDefined(channel?.current_station_id, station?.id, state.stationId);
}
function normalizeSnapshot(channel, state, config2) {
  const station = channel?.current_station || {};
  const party = station?.streaming_party || channel?.streaming_party || {};
  const host = station?.broadcast?.broadcasters?.find((item) => item?.is_host) || station?.broadcast?.broadcasters?.[0] || null;
  const owner = station?.owner || channel?.owner || channel?.account || channel?.creator || {};
  const images = channel?.images || {};
  return {
    channel_id: firstDefined(channel?.id, state.channelId),
    channel_alias: channel?.alias || config2.channelAlias,
    channel_name: channel?.channel_name ?? null,
    station_id: firstDefined(channel?.current_station_id, station?.id, state.stationId),
    is_launched: station?.is_launched ?? null,
    is_broadcasting: station?.is_broadcasting ?? null,
    chat_status: station?.chat_status ?? null,
    listener_count: firstDefined(station?.listener_count, channel?.listener_count),
    online_member_count: channel?.online_member_count ?? null,
    total_member_count: channel?.total_member_count ?? null,
    guest_count: firstDefined(station?.guest_count, channel?.guest_count),
    total_listens: station?.total_listens ?? null,
    stream_goal: party?.stream_goal ?? null,
    current_stream_count: party?.current_stream_count ?? null,
    host_account_id: firstDefined(host?.account_id, host?.account?.id),
    host_handle: host?.account?.handle ?? null,
    broadcast_start_time: station?.broadcast?.start_time ?? null,
    presentation: {
      description: boundedText(channel?.description ?? channel?.channel_description, 2e3),
      artist_name: boundedText(channel?.artist_name, 500),
      accent_color: boundedText(channel?.accent_color, 100),
      images: {
        medium: {
          url: boundedText(
            images?.medium?.url ?? channel?.image_url ?? channel?.channel_image_url ?? channel?.avatar_url,
            2048
          )
        },
        logo: { medium: { url: boundedText(images?.logo?.medium?.url, 2048) } }
      },
      current_station: {
        status: boundedText(station?.status, 2e3),
        streaming_party: {
          stream_goal: party?.stream_goal ?? null,
          current_stream_count: party?.current_stream_count ?? null
        },
        owner: {
          thumbnail: { url: boundedText(owner?.thumbnail?.url, 2048) },
          medium: { url: boundedText(owner?.medium?.url, 2048) }
        }
      }
    }
  };
}
function minuteFactSnapshot(snapshot) {
  if (!snapshot) return snapshot;
  const { raw, presentation, ...rest } = snapshot;
  return rest;
}
function normalizedText2(value) {
  return value === void 0 || value === null ? null : String(value);
}
function likeTrackKey(isrcValue, spotifyIdValue) {
  const isrc = normalizedText2(isrcValue)?.trim().toUpperCase();
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = normalizedText2(spotifyIdValue)?.trim();
  return spotifyId ? `spotify:${spotifyId}` : null;
}
function readModelPresentation(snapshot) {
  if (snapshot?.presentation && typeof snapshot.presentation === "object" && !Array.isArray(snapshot.presentation)) {
    return snapshot.presentation;
  }
  const raw = snapshot?.raw || {};
  const station = raw?.current_station || {};
  const owner = station?.owner || raw?.owner || raw?.account || raw?.creator || {};
  const images = raw?.images || {};
  const presentation = snapshot?.presentation || {
    description: boundedText(raw?.description ?? raw?.channel_description, 2e3),
    artist_name: boundedText(raw?.artist_name, 500),
    accent_color: boundedText(raw?.accent_color, 100),
    images: {
      medium: { url: boundedText(images?.medium?.url ?? raw?.image_url ?? raw?.channel_image_url ?? raw?.avatar_url, 2048) },
      logo: { medium: { url: boundedText(images?.logo?.medium?.url, 2048) } }
    },
    current_station: {
      status: boundedText(station?.status, 2e3),
      streaming_party: {
        stream_goal: station?.streaming_party?.stream_goal ?? snapshot?.stream_goal ?? null,
        current_stream_count: station?.streaming_party?.current_stream_count ?? snapshot?.current_stream_count ?? null
      },
      owner: {
        thumbnail: { url: boundedText(owner?.thumbnail?.url, 2048) },
        medium: { url: boundedText(owner?.medium?.url, 2048) }
      }
    }
  };
  return presentation;
}
function minuteFactQueue(queue) {
  if (!queue) return queue;
  if (queue[COMPACT_QUEUE_MARKER]) return queue;
  const { raw, tracks, ...rest } = queue;
  const compactTracks = Array.isArray(tracks) ? tracks : [];
  const alreadyCompact = !raw && compactTracks.every((track) => track && Object.prototype.hasOwnProperty.call(track, "title") && Object.prototype.hasOwnProperty.call(track, "artist") && Object.prototype.hasOwnProperty.call(track, "album_name") && Object.prototype.hasOwnProperty.call(track, "thumbnail_url"));
  if (alreadyCompact) return queue;
  return {
    ...rest,
    tracks: compactTracks.map(({ raw: trackRaw, ...track }) => {
      const source = trackRaw?.track || trackRaw || {};
      const artist = source?.artist || source?.artists?.[0] || {};
      const album = source?.album || {};
      const directTitle = boundedText(track?.title ?? source?.title ?? source?.name, 500);
      const displayTitle = boundedText(
        track?.display_title ?? source?.display_title ?? source?.displayTitle,
        500
      );
      const display = trackDisplayTitleParts(displayTitle, directTitle);
      const directArtist = boundedText(
        track?.artist ?? (typeof artist === "string" ? artist : artist?.name ?? source?.artist_name),
        500
      );
      return {
        ...track,
        title: directTitle || display.title,
        artist: directArtist || display.artist,
        album_name: boundedText(track?.album_name ?? album?.name ?? source?.album_name, 500),
        thumbnail_url: boundedText(
          track?.thumbnail_url ?? source?.thumbnail_url ?? source?.image_url ?? source?.artwork_url ?? source?.album_art_url ?? album?.thumbnail_url ?? album?.image_url ?? album?.artwork_url ?? album?.images?.[0]?.url,
          2048
        ),
        ...displayTitle ? { display_title: displayTitle } : {}
      };
    })
  };
}
function extractQueue(channel, stationId) {
  const station = channel?.current_station || {};
  const queue = station?.queue || channel?.queue || null;
  const compactQueue = normalizeStationheadQueue(
    queue,
    firstDefined(queue?.station_id, station?.id, stationId),
    null
  );
  if (!compactQueue) return null;
  const likeValues = /* @__PURE__ */ new Map();
  let identifiableLikes = 0;
  let completeLikes = true;
  for (const track of compactQueue.tracks) {
    const trackKey2 = likeTrackKey(track?.isrc, track?.spotify_id);
    if (!trackKey2) continue;
    identifiableLikes += 1;
    const likeCount = finiteNumber(track?.bite_count);
    if (likeCount == null) completeLikes = false;
    else likeValues.set(trackKey2, likeCount);
  }
  const likePayload = [...likeValues.entries()].map(([trackKey2, likeCount]) => ({ track_key: trackKey2, like_count: likeCount })).sort((left, right) => left.track_key.localeCompare(right.track_key));
  const likeAnalysis = {
    complete: identifiableLikes === 0 || completeLikes,
    payload: likePayload
  };
  Object.defineProperties(compactQueue, {
    [COMPACT_QUEUE_MARKER]: { value: true },
    [QUEUE_STRUCTURAL_PAYLOAD]: { value: stationheadQueueStructuralPayload(compactQueue) }
  });
  Object.defineProperty(compactQueue.tracks, QUEUE_LIKE_ANALYSIS, { value: likeAnalysis });
  return compactQueue;
}
var COMPACT_QUEUE_MARKER, QUEUE_STRUCTURAL_PAYLOAD, QUEUE_LIKE_ANALYSIS;
var init_collector_payload = __esm({
  "src/collector-payload.js"() {
    init_collector_config();
    init_track_metadata_quality();
    init_stationhead_queue_normalize();
    init_shared_utils();
    COMPACT_QUEUE_MARKER = /* @__PURE__ */ Symbol("compact-queue");
    QUEUE_STRUCTURAL_PAYLOAD = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    QUEUE_LIKE_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    __name(validateChannelPayload, "validateChannelPayload");
    __name(extractIds, "extractIds");
    __name(normalizeSnapshot, "normalizeSnapshot");
    __name(minuteFactSnapshot, "minuteFactSnapshot");
    __name(normalizedText2, "normalizedText");
    __name(likeTrackKey, "likeTrackKey");
    __name(readModelPresentation, "readModelPresentation");
    __name(minuteFactQueue, "minuteFactQueue");
    __name(extractQueue, "extractQueue");
  }
});

// ../packages/sh-shared/api-utils.mjs
function observedAtFrom(body, fallback) {
  const observedAt = num(body?.observed_at);
  if (observedAt != null) return observedAt;
  return arguments.length >= 2 ? fallback : Date.now();
}
function num(value) {
  if (value === void 0 || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function isRealIsoDate(value) {
  const valueText = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valueText)) return false;
  const timestamp2 = Date.parse(`${valueText}T00:00:00Z`);
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === valueText;
}
function bool(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return 1;
    if (["false", "0", "no", "off", ""].includes(normalized)) return 0;
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return value === 0 ? 0 : 1;
  }
  return null;
}
function text3(value) {
  return value === void 0 || value === null ? null : String(value);
}
function rawJson(value) {
  return JSON.stringify(value ?? null);
}
var init_api_utils = __esm({
  "../packages/sh-shared/api-utils.mjs"() {
    __name(observedAtFrom, "observedAtFrom");
    __name(num, "num");
    __name(isRealIsoDate, "isRealIsoDate");
    __name(bool, "bool");
    __name(text3, "text");
    __name(rawJson, "rawJson");
  }
});

// ../packages/sh-shared/d1-batch.mjs
function prepared(statement, bindCount) {
  return { statement, bindCount };
}
function unwrapPreparedStatement(entry) {
  return entry?.statement || entry;
}
function preparedStatementBindCount(entry, fallback = DEFAULT_D1_BATCH_VARIABLE_LIMIT) {
  if (Number.isFinite(entry?.bindCount)) return entry.bindCount;
  if (Array.isArray(entry?.params)) return entry.params.length;
  if (Array.isArray(entry?.statement?.params)) return entry.statement.params.length;
  return fallback;
}
function splitD1Batches(statements, options = {}) {
  const variableLimit = Number.isFinite(options.variableLimit) ? options.variableLimit : DEFAULT_D1_BATCH_VARIABLE_LIMIT;
  const statementLimit = Number.isFinite(options.statementLimit) ? options.statementLimit : DEFAULT_D1_BATCH_STATEMENT_LIMIT;
  const groups = [];
  let current = [];
  let bindCount = 0;
  for (const statement of Array.isArray(statements) ? statements : []) {
    const nextBindCount = preparedStatementBindCount(statement, variableLimit);
    if (current.length > 0 && (current.length >= statementLimit || bindCount + nextBindCount > variableLimit)) {
      groups.push(current);
      current = [];
      bindCount = 0;
    }
    current.push(statement);
    bindCount += nextBindCount;
  }
  if (current.length) groups.push(current);
  return groups;
}
async function runPreparedD1Batches(db, statements, options = {}) {
  const fallbackMethod = options.fallbackMethod || "run";
  const results = [];
  for (const group of splitD1Batches(statements, options)) {
    if (!group.length) continue;
    const unwrapped = group.map(unwrapPreparedStatement);
    const batchResults = typeof db.batch === "function" ? await db.batch(unwrapped) : await Promise.all(unwrapped.map((statement) => statement[fallbackMethod]()));
    results.push(...batchResults);
  }
  return results;
}
var DEFAULT_D1_BATCH_VARIABLE_LIMIT, DEFAULT_D1_BATCH_STATEMENT_LIMIT;
var init_d1_batch = __esm({
  "../packages/sh-shared/d1-batch.mjs"() {
    DEFAULT_D1_BATCH_VARIABLE_LIMIT = 90;
    DEFAULT_D1_BATCH_STATEMENT_LIMIT = 40;
    __name(prepared, "prepared");
    __name(unwrapPreparedStatement, "unwrapPreparedStatement");
    __name(preparedStatementBindCount, "preparedStatementBindCount");
    __name(splitD1Batches, "splitD1Batches");
    __name(runPreparedD1Batches, "runPreparedD1Batches");
  }
});

// ../packages/sh-shared/ingest-claim.mjs
function sourceIdentity(body, defaults = {}) {
  const collectorId = String(body?.collector_id || defaults.collectorId || "unknown").trim().slice(0, 200) || "unknown";
  return { collectorId, collectorKind: "cloud", sourcePriority: 100 };
}
function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value).filter((key) => key !== "bite_count").sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
}
function payloadFingerprint(value) {
  return canonical(value);
}
async function payloadHashFingerprint(fingerprint) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(fingerprint));
  return [...new Uint8Array(bytes)].map((part) => part.toString(16).padStart(2, "0")).join("");
}
async function payloadHash(value) {
  return payloadHashFingerprint(payloadFingerprint(value));
}
async function writeClaim(db, incoming, firstSeenAt) {
  return db.prepare(`INSERT INTO sh_ingest_claims (
      dedupe_key,data_type,collector_id,collector_kind,source_priority,
      observed_at,payload_hash,first_seen_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      data_type=excluded.data_type,collector_id=excluded.collector_id,
      collector_kind=excluded.collector_kind,source_priority=excluded.source_priority,
      observed_at=excluded.observed_at,payload_hash=excluded.payload_hash,
      updated_at=excluded.updated_at
    WHERE excluded.source_priority>sh_ingest_claims.source_priority
       OR (excluded.source_priority=sh_ingest_claims.source_priority
           AND excluded.observed_at>=sh_ingest_claims.observed_at)`).bind(
    incoming.dedupeKey,
    incoming.dataType,
    incoming.collectorId,
    incoming.collectorKind,
    incoming.sourcePriority,
    incoming.observedAt,
    incoming.hash,
    firstSeenAt,
    Date.now()
  ).run();
}
async function logConflict(db, existing, incoming, resolution, metadata) {
  await db.prepare(`INSERT INTO sh_ingest_conflicts (
      dedupe_key,data_type,canonical_collector_id,canonical_priority,canonical_hash,
      incoming_collector_id,incoming_priority,incoming_hash,observed_at,detected_at,
      resolution,metadata_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    incoming.dedupeKey,
    incoming.dataType,
    existing?.collector_id || null,
    existing?.source_priority ?? null,
    existing?.payload_hash || null,
    incoming.collectorId,
    incoming.sourcePriority,
    incoming.hash,
    incoming.observedAt,
    Date.now(),
    resolution,
    JSON.stringify(metadata || null)
  ).run();
}
async function recentEquivalentQueueClaim(db, incoming) {
  if (incoming.dataType !== "queue") return null;
  return db.prepare(`SELECT dedupe_key,collector_id,collector_kind,source_priority,
    observed_at,payload_hash,first_seen_at FROM sh_ingest_claims
    WHERE data_type='queue' AND payload_hash=? AND observed_at>=?
    ORDER BY source_priority DESC,observed_at DESC LIMIT 1`).bind(incoming.hash, incoming.observedAt - QUEUE_DUPLICATE_WINDOW_MS).first();
}
async function claimWrite(db, options) {
  const incoming = {
    dedupeKey: String(options.dedupeKey || "").slice(0, 500),
    dataType: String(options.dataType || "unknown").slice(0, 100),
    collectorId: String(options.collectorId || "unknown").slice(0, 200),
    collectorKind: String(options.collectorKind || "unknown").slice(0, 50),
    sourcePriority: Number(options.sourcePriority ?? 0),
    observedAt: Number(options.observedAt || Date.now()),
    hash: options.hash || await payloadHash(options.payload)
  };
  if (!incoming.dedupeKey) throw new Error("dedupe key is required");
  let recentQueue = null;
  let recentQueueChecked = false;
  const hashScopedQueueKey = incoming.dataType === "queue" && incoming.dedupeKey.endsWith(`:hash:${incoming.hash}`);
  if (hashScopedQueueKey) {
    recentQueueChecked = true;
    try {
      recentQueue = await recentEquivalentQueueClaim(db, incoming);
    } catch (error) {
      if (/no such table/i.test(String(error?.message || ""))) {
        return { accepted: true, duplicate: false, reason: "claims_not_installed", hash: incoming.hash };
      }
      throw error;
    }
    if (recentQueue && incoming.sourcePriority <= Number(recentQueue.source_priority || 0)) {
      return {
        accepted: false,
        duplicate: true,
        reason: recentQueue.dedupe_key === incoming.dedupeKey ? "same_payload" : "same_queue_payload_checkpoint",
        hash: incoming.hash,
        existing: recentQueue
      };
    }
  }
  let existing;
  try {
    existing = await db.prepare(`SELECT collector_id,collector_kind,source_priority,
      observed_at,payload_hash,first_seen_at FROM sh_ingest_claims WHERE dedupe_key=?`).bind(incoming.dedupeKey).first();
  } catch (error) {
    if (/no such table/i.test(String(error?.message || ""))) {
      return { accepted: true, duplicate: false, reason: "claims_not_installed", hash: incoming.hash };
    }
    throw error;
  }
  if (!existing) {
    if (!recentQueueChecked) {
      recentQueue = await recentEquivalentQueueClaim(db, incoming).catch((error) => {
        if (/no such table/i.test(String(error?.message || ""))) return null;
        throw error;
      });
    }
    if (recentQueue && incoming.sourcePriority <= Number(recentQueue.source_priority || 0)) {
      return {
        accepted: false,
        duplicate: true,
        reason: "same_queue_payload_checkpoint",
        hash: incoming.hash,
        existing: recentQueue
      };
    }
  }
  if (existing?.payload_hash === incoming.hash) {
    const promoted = incoming.sourcePriority > Number(existing.source_priority || 0);
    if (promoted) await writeClaim(db, incoming, Number(existing.first_seen_at || Date.now()));
    return {
      accepted: false,
      duplicate: true,
      reason: promoted ? "same_payload_promoted" : "same_payload",
      hash: incoming.hash,
      existing
    };
  }
  const replace = !existing || incoming.sourcePriority > Number(existing.source_priority || 0) || incoming.sourcePriority === Number(existing.source_priority || 0) && incoming.observedAt >= Number(existing.observed_at || 0);
  if (!replace) {
    await logConflict(db, existing, incoming, "kept_higher_priority", options.metadata).catch(() => {
    });
    return { accepted: false, duplicate: false, reason: "lower_priority", hash: incoming.hash, existing };
  }
  const result = await writeClaim(db, incoming, Number(existing?.first_seen_at || Date.now()));
  if (existing) await logConflict(db, existing, incoming, "replaced_by_priority", options.metadata).catch(() => {
  });
  const accepted = Number(result?.meta?.changes || 0) > 0;
  return {
    accepted,
    duplicate: false,
    reason: accepted ? existing ? "replaced" : "claimed" : "lost_race",
    hash: incoming.hash,
    existing
  };
}
var encoder, QUEUE_DUPLICATE_WINDOW_MS;
var init_ingest_claim = __esm({
  "../packages/sh-shared/ingest-claim.mjs"() {
    encoder = new TextEncoder();
    QUEUE_DUPLICATE_WINDOW_MS = 60 * 60 * 1e3;
    __name(sourceIdentity, "sourceIdentity");
    __name(canonical, "canonical");
    __name(payloadFingerprint, "payloadFingerprint");
    __name(payloadHashFingerprint, "payloadHashFingerprint");
    __name(payloadHash, "payloadHash");
    __name(writeClaim, "writeClaim");
    __name(logConflict, "logConflict");
    __name(recentEquivalentQueueClaim, "recentEquivalentQueueClaim");
    __name(claimWrite, "claimWrite");
  }
});

// ../packages/sh-shared/d1-lean-ingest.mjs
var d1_lean_ingest_exports = {};
__export(d1_lean_ingest_exports, {
  normalizedTrackIsrc: () => normalizedTrackIsrc,
  normalizedTrackSpotifyId: () => normalizedTrackSpotifyId,
  observationTrackKey: () => observationTrackKey,
  planLikeChanges: () => planLikeChanges,
  planLikeCurrentMigrations: () => planLikeCurrentMigrations,
  planLikeObservations: () => planLikeObservations,
  queueItemsToWriteLean: () => queueItemsToWriteLean,
  queueStructuralPayload: () => queueStructuralPayload,
  reportedStreamCount: () => reportedStreamCount,
  resetSnapshotHashCacheForTests: () => resetSnapshotHashCacheForTests,
  saveLeanSnapshot: () => saveLeanSnapshot
});
function resetSnapshotHashCacheForTests() {
  snapshotHashCache.clear();
}
function snapshotHashCacheFor(channelKey) {
  const existing = snapshotHashCache.get(channelKey);
  if (existing) return existing;
  if (snapshotHashCache.size >= SNAPSHOT_HASH_CACHE_LIMIT) {
    const oldest = snapshotHashCache.keys().next().value;
    if (oldest !== void 0) snapshotHashCache.delete(oldest);
  }
  const value = {};
  snapshotHashCache.set(channelKey, value);
  return value;
}
function snapshotRawPayload(data) {
  const presentation = data?.presentation;
  if (presentation && typeof presentation === "object") {
    const currentStation = presentation.current_station || {};
    const owner2 = currentStation.owner || {};
    return {
      description: text3(presentation.description || currentStation.status),
      artist_name: text3(presentation.artist_name),
      accent_color: text3(presentation.accent_color),
      images: {
        medium: { url: text3(presentation.images?.medium?.url) },
        logo: { medium: { url: text3(presentation.images?.logo?.medium?.url) } }
      },
      current_station: {
        status: text3(currentStation.status),
        owner: {
          thumbnail: { url: text3(owner2.thumbnail?.url) },
          medium: { url: text3(owner2.medium?.url) }
        }
      }
    };
  }
  const raw = data?.raw || {};
  const station = raw.current_station || {};
  const owner = station.owner || {};
  return {
    description: text3(raw.description || station.status),
    artist_name: text3(raw.artist_name),
    accent_color: text3(raw.accent_color),
    images: {
      medium: { url: text3(raw.images?.medium?.url) },
      logo: { medium: { url: text3(raw.images?.logo?.medium?.url) } }
    },
    current_station: {
      status: text3(station.status),
      owner: {
        thumbnail: { url: text3(owner.thumbnail?.url) },
        medium: { url: text3(owner.medium?.url) }
      }
    }
  };
}
function snapshotFrame(data, streamCount) {
  return {
    channelId: num(data?.channel_id),
    channelAlias: text3(data?.channel_alias),
    channelName: text3(data?.channel_name),
    stationId: num(data?.station_id),
    isLaunched: bool(data?.is_launched),
    isBroadcasting: bool(data?.is_broadcasting),
    chatStatus: text3(data?.chat_status),
    listenerCount: num(data?.listener_count),
    onlineMemberCount: num(data?.online_member_count),
    totalMemberCount: num(data?.total_member_count),
    guestCount: num(data?.guest_count),
    cumulativeListenerCount: num(data?.total_listens),
    streamGoal: num(data?.stream_goal),
    streamCount,
    hostAccountId: num(data?.host_account_id),
    hostHandle: text3(data?.host_handle),
    broadcastStartTime: num(data?.broadcast_start_time),
    metadata: snapshotRawPayload(data)
  };
}
function snapshotHashPayload(frame) {
  return {
    channel_id: frame.channelId,
    station_id: frame.stationId,
    is_launched: frame.isLaunched,
    is_broadcasting: frame.isBroadcasting,
    chat_status: frame.chatStatus,
    listener_count: frame.listenerCount,
    online_member_count: frame.onlineMemberCount,
    total_member_count: frame.totalMemberCount,
    guest_count: frame.guestCount,
    cumulative_listener_count: frame.cumulativeListenerCount,
    reported_stream_count: frame.streamCount,
    stream_goal: frame.streamGoal,
    host_account_id: frame.hostAccountId,
    host_handle: frame.hostHandle,
    broadcast_start_time: frame.broadcastStartTime,
    metadata: frame.metadata
  };
}
function snapshotSignatureMatchesData(signature, data, streamCount) {
  if (!signature || signature.length !== SNAPSHOT_SIGNATURE_LENGTH) return false;
  const presentation = data?.presentation;
  const metadata = presentation && typeof presentation === "object" ? presentation : data?.raw || {};
  const currentStation = metadata.current_station || {};
  const owner = currentStation.owner || {};
  const images = metadata.images || {};
  return signature[0] === num(data?.channel_id) && signature[1] === num(data?.station_id) && signature[2] === bool(data?.is_launched) && signature[3] === bool(data?.is_broadcasting) && signature[4] === text3(data?.chat_status) && signature[5] === num(data?.listener_count) && signature[6] === num(data?.online_member_count) && signature[7] === num(data?.total_member_count) && signature[8] === num(data?.guest_count) && signature[9] === num(data?.total_listens) && signature[10] === streamCount && signature[11] === num(data?.stream_goal) && signature[12] === num(data?.host_account_id) && signature[13] === text3(data?.host_handle) && signature[14] === num(data?.broadcast_start_time) && signature[15] === text3(metadata.description || currentStation.status) && signature[16] === text3(metadata.artist_name) && signature[17] === text3(metadata.accent_color) && signature[18] === text3(images.medium?.url) && signature[19] === text3(images.logo?.medium?.url) && signature[20] === text3(currentStation.status) && signature[21] === text3(owner.thumbnail?.url) && signature[22] === text3(owner.medium?.url);
}
function captureSnapshotSignature(frame) {
  const metadata = frame.metadata || {};
  const images = metadata.images || {};
  const currentStation = metadata.current_station || {};
  const owner = currentStation.owner || {};
  return [
    frame.channelId,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamCount,
    frame.streamGoal,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime,
    metadata.description,
    metadata.artist_name,
    metadata.accent_color,
    images.medium?.url,
    images.logo?.medium?.url,
    currentStation.status,
    owner.thumbnail?.url,
    owner.medium?.url
  ];
}
function reportedStreamCount(data) {
  const value = num(data?.current_stream_count);
  return value != null && value >= 0 ? value : null;
}
async function saveLeanSnapshot(db, observedAt, data) {
  const channelId = num(data?.channel_id);
  const stationId = num(data?.station_id);
  const channelKey = String(channelId ?? `station:${stationId ?? 0}`);
  const current = await db.prepare(`SELECT payload_hash,last_snapshot_at
    FROM sh_snapshot_current WHERE channel_key=?`).bind(channelKey).first();
  const streamCount = reportedStreamCount(data);
  const hashCache = snapshotHashCacheFor(channelKey);
  const cacheHit = snapshotSignatureMatchesData(hashCache.signature, data, streamCount);
  let frame = null;
  let hash = hashCache.hash;
  if (!cacheHit) {
    frame = snapshotFrame(data, streamCount);
    hash = await payloadHash(snapshotHashPayload(frame));
    hashCache.signature = captureSnapshotSignature(frame);
    hashCache.hash = hash;
  }
  if (current?.payload_hash === hash && observedAt - Number(current.last_snapshot_at || 0) < SNAPSHOT_CHECKPOINT_MS) {
    return {
      inserted: false,
      skipped: true,
      reportedStreamCount: streamCount,
      reported_stream_count: streamCount
    };
  }
  frame ||= snapshotFrame(data, streamCount);
  const common = [
    observedAt,
    frame.channelId,
    frame.channelAlias,
    frame.channelName,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamGoal,
    frame.streamCount,
    null,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime
  ];
  const compactRaw = rawJson(frame.metadata);
  await db.batch([
    db.prepare(`INSERT INTO sh_channel_snapshots (
      observed_at,channel_id,channel_alias,channel_name,station_id,
      is_launched,is_broadcasting,chat_status,listener_count,online_member_count,
      total_member_count,guest_count,total_listens,stream_goal,current_stream_count,
      validated_stream_count,host_account_id,host_handle,broadcast_start_time,comment_velocity,raw_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)`).bind(...common, compactRaw),
    db.prepare(`INSERT INTO sh_snapshot_current(
        channel_key,payload_hash,last_snapshot_at,last_stream_count,last_stream_at,updated_at
      ) VALUES(?,?,?,?,?,?) ON CONFLICT(channel_key) DO UPDATE SET
      payload_hash=excluded.payload_hash,last_snapshot_at=excluded.last_snapshot_at,
      last_stream_count=NULL,last_stream_at=NULL,
      updated_at=excluded.updated_at
      WHERE excluded.last_snapshot_at>=COALESCE(sh_snapshot_current.last_snapshot_at,0)`).bind(
      channelKey,
      hash,
      observedAt,
      null,
      null,
      Date.now()
    )
  ]);
  return {
    inserted: true,
    skipped: false,
    reportedStreamCount: streamCount,
    reported_stream_count: streamCount
  };
}
function normalizedTrackIsrc(track) {
  const isrc = text3(track?.isrc)?.trim().toUpperCase();
  return isrc || null;
}
function normalizedTrackSpotifyId(track) {
  const spotifyId = text3(track?.spotify_id)?.trim();
  return spotifyId || null;
}
function canonicalizeStructuralTracks(payload) {
  for (const track of Array.isArray(payload?.tracks) ? payload.tracks : []) {
    track.spotify_id = normalizedTrackSpotifyId(track);
    track.isrc = normalizedTrackIsrc(track);
  }
  return payload;
}
function queueStructuralPayload(data) {
  const cached = data?.[QUEUE_STRUCTURAL_PAYLOAD2];
  if (cached) return canonicalizeStructuralTracks(cached);
  return {
    station_id: num(data?.station_id),
    queue_id: num(data?.queue_id),
    start_time: num(data?.start_time),
    is_paused: bool(data?.is_paused),
    tracks: (Array.isArray(data?.tracks) ? data.tracks : []).map((track) => ({
      position: num(track?.position),
      queue_track_id: num(track?.queue_track_id),
      stationhead_track_id: num(track?.stationhead_track_id),
      spotify_id: normalizedTrackSpotifyId(track),
      deezer_id: text3(track?.deezer_id),
      isrc: normalizedTrackIsrc(track),
      duration_ms: num(track?.duration_ms),
      preview_url: text3(track?.preview_url)
    }))
  };
}
function observationTrackKey(track) {
  const isrc = normalizedTrackIsrc(track);
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = normalizedTrackSpotifyId(track);
  return spotifyId ? `spotify:${spotifyId}` : null;
}
function latestRowsByIdentity(latestRows) {
  const rows = /* @__PURE__ */ new Map();
  for (const row of latestRows || []) {
    const identity2 = observationTrackKey(row);
    if (!identity2) continue;
    const previous = rows.get(identity2);
    if (!previous || Number(row?.observed_at || 0) >= Number(previous?.observed_at || 0)) {
      rows.set(identity2, row);
    }
  }
  return rows;
}
function structuralItemState(track, queueId = null) {
  return {
    queue_id: num(queueId ?? track?.queue_id),
    queue_track_id: num(track?.queue_track_id),
    stationhead_track_id: num(track?.stationhead_track_id),
    spotify_id: normalizedTrackSpotifyId(track),
    deezer_id: text3(track?.deezer_id),
    isrc: normalizedTrackIsrc(track),
    duration_ms: num(track?.duration_ms),
    preview_url: text3(track?.preview_url)
  };
}
function sameValue(left, right) {
  return (left ?? null) === (right ?? null);
}
function queueItemsToWriteLean(tracks, existingRows, queueId = null) {
  const existing = new Map((existingRows || []).map((row) => [Number(row.position), row]));
  const unique2 = /* @__PURE__ */ new Map();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const position = num(track?.position);
    if (position != null) unique2.set(position, track);
  }
  const changed = [];
  for (const track of unique2.values()) {
    const previous = existing.get(num(track.position));
    if (!previous) {
      changed.push(track);
      continue;
    }
    const current = structuralItemState(track, queueId);
    if (Object.entries(current).some(([key, value]) => !sameValue(previous[key], value))) changed.push(track);
  }
  return changed;
}
function planLikeObservations(tracks, latestRows) {
  return planLikeChanges(tracks, latestRows).observations;
}
function planLikeCurrentMigrations(tracks, latestRows) {
  return planLikeChanges(tracks, latestRows).currentLikeMigrations;
}
function planLikeChanges(tracks, latestRows) {
  const latest = latestRowsByIdentity(latestRows);
  const unique2 = /* @__PURE__ */ new Map();
  const migrations = [];
  const seen = /* @__PURE__ */ new Set();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const canonical2 = observationTrackKey(track);
    const likeCount = num(track?.bite_count);
    if (!canonical2 || likeCount == null) continue;
    unique2.set(canonical2, track);
    if (seen.has(canonical2)) continue;
    seen.add(canonical2);
    const row = latest.get(canonical2);
    if (row && String(row.track_key || "") !== canonical2 && num(row.like_count) === likeCount) {
      migrations.push({ trackKey: canonical2, track });
    }
  }
  const observations = [...unique2.entries()].filter(([identity2, track]) => num(latest.get(identity2)?.like_count) !== num(track.bite_count)).map(([trackKey2, track]) => ({ trackKey: trackKey2, track }));
  return { observations, currentLikeMigrations: migrations };
}
var SNAPSHOT_CHECKPOINT_MS, QUEUE_STRUCTURAL_PAYLOAD2, SNAPSHOT_HASH_CACHE_LIMIT, SNAPSHOT_SIGNATURE_LENGTH, snapshotHashCache;
var init_d1_lean_ingest = __esm({
  "../packages/sh-shared/d1-lean-ingest.mjs"() {
    init_ingest_claim();
    init_api_utils();
    SNAPSHOT_CHECKPOINT_MS = 5 * 6e4;
    QUEUE_STRUCTURAL_PAYLOAD2 = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    SNAPSHOT_HASH_CACHE_LIMIT = 16;
    SNAPSHOT_SIGNATURE_LENGTH = 23;
    snapshotHashCache = /* @__PURE__ */ new Map();
    __name(resetSnapshotHashCacheForTests, "resetSnapshotHashCacheForTests");
    __name(snapshotHashCacheFor, "snapshotHashCacheFor");
    __name(snapshotRawPayload, "snapshotRawPayload");
    __name(snapshotFrame, "snapshotFrame");
    __name(snapshotHashPayload, "snapshotHashPayload");
    __name(snapshotSignatureMatchesData, "snapshotSignatureMatchesData");
    __name(captureSnapshotSignature, "captureSnapshotSignature");
    __name(reportedStreamCount, "reportedStreamCount");
    __name(saveLeanSnapshot, "saveLeanSnapshot");
    __name(normalizedTrackIsrc, "normalizedTrackIsrc");
    __name(normalizedTrackSpotifyId, "normalizedTrackSpotifyId");
    __name(canonicalizeStructuralTracks, "canonicalizeStructuralTracks");
    __name(queueStructuralPayload, "queueStructuralPayload");
    __name(observationTrackKey, "observationTrackKey");
    __name(latestRowsByIdentity, "latestRowsByIdentity");
    __name(structuralItemState, "structuralItemState");
    __name(sameValue, "sameValue");
    __name(queueItemsToWriteLean, "queueItemsToWriteLean");
    __name(planLikeObservations, "planLikeObservations");
    __name(planLikeCurrentMigrations, "planLikeCurrentMigrations");
    __name(planLikeChanges, "planLikeChanges");
  }
});

// ../packages/sh-shared/d1-optimized-ingest.mjs
function queueHashCacheFor(stationId) {
  const key = String(stationId ?? 0);
  const existing = queueHashCache.get(key);
  if (existing) return existing;
  if (queueHashCache.size >= QUEUE_HASH_CACHE_LIMIT) {
    const oldest = queueHashCache.keys().next().value;
    if (oldest !== void 0) queueHashCache.delete(oldest);
  }
  const value = {};
  queueHashCache.set(key, value);
  return value;
}
function structuralSignatureMatches(signature, payload) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
  const expectedLength = 5 + tracks.length * 8;
  if (!signature || signature.length !== expectedLength) return false;
  let offset = 0;
  if (signature[offset++] !== payload.station_id || signature[offset++] !== payload.queue_id || signature[offset++] !== payload.start_time || signature[offset++] !== payload.is_paused || signature[offset++] !== tracks.length) return false;
  for (const track of tracks) {
    if (signature[offset++] !== track.position || signature[offset++] !== track.queue_track_id || signature[offset++] !== track.stationhead_track_id || signature[offset++] !== track.spotify_id || signature[offset++] !== track.deezer_id || signature[offset++] !== track.isrc || signature[offset++] !== track.duration_ms || signature[offset++] !== track.preview_url) return false;
  }
  return true;
}
function captureStructuralSignature(payload) {
  const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
  const signature = new Array(5 + tracks.length * 8);
  let offset = 0;
  signature[offset++] = payload.station_id;
  signature[offset++] = payload.queue_id;
  signature[offset++] = payload.start_time;
  signature[offset++] = payload.is_paused;
  signature[offset++] = tracks.length;
  for (const track of tracks) {
    signature[offset++] = track.position;
    signature[offset++] = track.queue_track_id;
    signature[offset++] = track.stationhead_track_id;
    signature[offset++] = track.spotify_id;
    signature[offset++] = track.deezer_id;
    signature[offset++] = track.isrc;
    signature[offset++] = track.duration_ms;
    signature[offset++] = track.preview_url;
  }
  return signature;
}
function likesSignatureMatches(signature, payload) {
  if (!signature || signature.length !== payload.length * 2) return false;
  let offset = 0;
  for (const like of payload) {
    if (signature[offset++] !== like.track_key || signature[offset++] !== like.like_count) return false;
  }
  return true;
}
function captureLikesSignature(payload) {
  const signature = new Array(payload.length * 2);
  let offset = 0;
  for (const like of payload) {
    signature[offset++] = like.track_key;
    signature[offset++] = like.like_count;
  }
  return signature;
}
function chunks2(values, size) {
  const result = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}
function canBindInSingleStatement(baseBindCount, values) {
  return baseBindCount + (Array.isArray(values) ? values.length : 0) <= D1_SINGLE_STATEMENT_VARIABLE_LIMIT;
}
async function runPreparedBatches(db, statements, fallbackMethod = "run") {
  return runPreparedD1Batches(db, statements, {
    variableLimit: D1_BATCH_VARIABLE_LIMIT,
    statementLimit: D1_BATCH_STATEMENT_LIMIT,
    fallbackMethod
  });
}
async function runBatches(db, statements) {
  await runPreparedBatches(db, statements, "run");
}
function analyzeQueueLikes(tracks) {
  if (tracks?.[QUEUE_LIKE_ANALYSIS2]) return tracks[QUEUE_LIKE_ANALYSIS2];
  const unique2 = /* @__PURE__ */ new Map();
  let identifiable = 0;
  let complete = true;
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const trackKey2 = observationTrackKey(track);
    if (!trackKey2) continue;
    identifiable += 1;
    const likeCount = num(track?.bite_count);
    if (likeCount == null) {
      complete = false;
      continue;
    }
    unique2.set(trackKey2, likeCount);
  }
  return {
    complete: identifiable === 0 || complete,
    payload: [...unique2.entries()].map(([trackKey2, likeCount]) => ({ track_key: trackKey2, like_count: likeCount })).sort((left, right) => left.track_key.localeCompare(right.track_key))
  };
}
function analyzeQueueIdentity(tracks) {
  const trackKeys = /* @__PURE__ */ new Set();
  const isrcs = /* @__PURE__ */ new Set();
  const spotifyIds = /* @__PURE__ */ new Set();
  const positions = [];
  const positionSet = /* @__PURE__ */ new Set();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const position = num(track?.position);
    if (position != null && !positionSet.has(position)) {
      positionSet.add(position);
      positions.push(position);
    }
    const isrc = normalizedTrackIsrc(track);
    if (isrc) isrcs.add(isrc);
    const spotifyId = normalizedTrackSpotifyId(track);
    if (!isrc && spotifyId) spotifyIds.add(spotifyId);
    const trackKey2 = observationTrackKey(track);
    if (trackKey2) trackKeys.add(trackKey2);
  }
  return { trackKeys: [...trackKeys], isrcs: [...isrcs], spotifyIds: [...spotifyIds], positions };
}
function compactQueueItemRaw(track, queueId) {
  return rawJson({
    queue_id: num(queueId ?? track?.queue_id),
    queue_track_id: num(track?.queue_track_id),
    stationhead_track_id: num(track?.stationhead_track_id),
    spotify_id: text3(track?.spotify_id),
    deezer_id: text3(track?.deezer_id),
    isrc: text3(track?.isrc),
    duration_ms: num(track?.duration_ms),
    preview_url: text3(track?.preview_url)
  });
}
function queueItemLookupStatements(db, stationId, startTime, positions) {
  return chunks2(positions, QUERY_CHUNK).filter((group) => group.length).map((group) => {
    const placeholders4 = group.map(() => "?").join(",");
    return prepared(db.prepare(`SELECT position,queue_id,queue_track_id,stationhead_track_id,
      spotify_id,deezer_id,isrc,duration_ms,preview_url,observed_at
      FROM sh_queue_items
      WHERE station_id IS ? AND start_time IS ? AND position IN (${placeholders4})`).bind(stationId, startTime, ...group), 2 + group.length);
  });
}
function latestLikeLookupStatements(db, stationId, analysis) {
  const statements = [];
  for (const group of chunks2(analysis.trackKeys, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders4 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ? AND track_key IN (${placeholders4})`).bind(stationId, ...group), 1 + group.length));
  }
  for (const group of chunks2(analysis.isrcs, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders4 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ? AND UPPER(TRIM(isrc)) IN (${placeholders4})`).bind(stationId, ...group), 1 + group.length));
  }
  for (const group of chunks2(analysis.spotifyIds, QUERY_CHUNK)) {
    if (!group.length) continue;
    const placeholders4 = group.map(() => "?").join(",");
    statements.push(prepared(db.prepare(`SELECT track_key,observed_at,like_count,
      queue_track_id,stationhead_track_id,spotify_id,isrc
      FROM sh_track_like_current
      WHERE station_id IS ?
        AND (isrc IS NULL OR TRIM(isrc)='')
        AND spotify_id IN (${placeholders4})`).bind(stationId, ...group), 1 + group.length));
  }
  return statements;
}
async function loadComparisonState(db, stationId, startTime, positions, likeAnalysis, options) {
  const itemStatements = options.includeItems ? queueItemLookupStatements(db, stationId, startTime, positions) : [];
  const likeStatements2 = options.includeLikes ? latestLikeLookupStatements(db, stationId, likeAnalysis) : [];
  const statements = itemStatements.concat(likeStatements2);
  if (!statements.length) return { existingRows: [], latestRows: [] };
  const results = await runPreparedBatches(db, statements, "all");
  return {
    existingRows: results.slice(0, itemStatements.length).flatMap((result) => result?.results || []),
    latestRows: results.slice(itemStatements.length).flatMap((result) => result?.results || [])
  };
}
function queueItemWriteValues(track, observedAt, stationId, queueId, startTime) {
  return [
    observedAt,
    stationId,
    queueId,
    startTime,
    num(track?.position),
    num(track?.queue_track_id),
    num(track?.stationhead_track_id),
    normalizedTrackSpotifyId(track),
    text3(track?.deezer_id),
    normalizedTrackIsrc(track),
    num(track?.duration_ms),
    text3(track?.preview_url),
    num(track?.bite_count),
    compactQueueItemRaw(track, queueId)
  ];
}
function queueItemWriteStatements(db, tracks, observedAt, stationId, queueId, startTime) {
  if (!tracks.length) return [];
  return chunks2(tracks, QUEUE_ITEM_WRITE_CHUNK).map((group) => {
    const valuesSql = group.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",");
    const binds = group.flatMap((track) => queueItemWriteValues(track, observedAt, stationId, queueId, startTime));
    return prepared(db.prepare(`INSERT INTO sh_queue_items (
        observed_at,station_id,queue_id,start_time,position,
        queue_track_id,stationhead_track_id,spotify_id,
        deezer_id,isrc,duration_ms,preview_url,bite_count,raw_json
      ) VALUES ${valuesSql}
      ON CONFLICT(station_id,start_time,position) DO UPDATE SET
        observed_at=excluded.observed_at,queue_id=excluded.queue_id,
        queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
        spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,isrc=excluded.isrc,
        duration_ms=excluded.duration_ms,preview_url=excluded.preview_url,raw_json=excluded.raw_json
      WHERE excluded.observed_at>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS excluded.station_id
          AND snapshot.start_time IS excluded.start_time
      ),sh_queue_items.observed_at)`).bind(...binds), binds.length);
  });
}
function queueItemLikeUpdateStatements(db, tracks, observedAt, stationId, startTime, insertedPositions = null) {
  const inserted = insertedPositions instanceof Set ? insertedPositions : /* @__PURE__ */ new Set();
  const eligible = (Array.isArray(tracks) ? tracks : []).filter((track) => {
    const position = num(track?.position);
    return position != null && num(track?.bite_count) != null && !inserted.has(position);
  });
  if (!eligible.length) return [];
  const statement = db.prepare(`UPDATE sh_queue_items
    SET bite_count=?
    WHERE station_id IS ? AND start_time IS ? AND position IS ?
      AND bite_count IS NOT ?
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
      ),0)`);
  return eligible.map((track) => prepared(statement.bind(
    num(track?.bite_count),
    stationId,
    startTime,
    num(track?.position),
    num(track?.bite_count),
    observedAt,
    stationId,
    startTime
  ), 8));
}
function likeCurrentStatement(db, entry, observedAt, stationId, queueId, startTime, statement = null) {
  const { trackKey: trackKey2, track } = entry;
  const base = statement || db.prepare(LIKE_CURRENT_SQL);
  return prepared(base.bind(
    stationId,
    trackKey2,
    queueId,
    startTime,
    num(track?.position),
    num(track?.queue_track_id),
    num(track?.stationhead_track_id),
    normalizedTrackSpotifyId(track),
    normalizedTrackIsrc(track),
    num(track?.bite_count),
    observedAt,
    observedAt,
    stationId
  ), 13);
}
function likeCurrentMigrationStatements(db, migrations, observedAt, stationId, queueId, startTime) {
  if (!migrations.length) return [];
  const statement = db.prepare(LIKE_CURRENT_SQL);
  return migrations.map((entry) => likeCurrentStatement(
    db,
    entry,
    observedAt,
    stationId,
    queueId,
    startTime,
    statement
  ));
}
function likeWriteStatements(db, observations, observedAt, stationId, queueId, startTime) {
  if (!observations.length) return [];
  const currentStatement = db.prepare(LIKE_CURRENT_SQL);
  const observationStatement = db.prepare(LIKE_OBSERVATION_SQL);
  return observations.flatMap((entry) => {
    const { trackKey: trackKey2, track } = entry;
    return [
      likeCurrentStatement(db, entry, observedAt, stationId, queueId, startTime, currentStatement),
      prepared(observationStatement.bind(
        observedAt,
        stationId,
        queueId,
        startTime,
        num(track?.position),
        num(track?.queue_track_id),
        num(track?.stationhead_track_id),
        normalizedTrackSpotifyId(track),
        normalizedTrackIsrc(track),
        trackKey2,
        num(track?.bite_count),
        "collector",
        rawJson({ bite_count: num(track?.bite_count) })
      ), 13)
    ];
  });
}
function queueCurrentStatement(db, values) {
  return prepared(db.prepare(`INSERT INTO sh_queue_current(
      station_id,queue_id,start_time,structural_hash,likes_hash,is_paused,observed_at,updated_at
    ) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(station_id) DO UPDATE SET
      queue_id=excluded.queue_id,start_time=excluded.start_time,
      structural_hash=excluded.structural_hash,likes_hash=excluded.likes_hash,
      is_paused=excluded.is_paused,observed_at=excluded.observed_at,updated_at=excluded.updated_at
    WHERE excluded.observed_at>=COALESCE((
      SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
      WHERE snapshot.station_id IS excluded.station_id
    ),sh_queue_current.observed_at)
      AND (
        excluded.structural_hash IS NOT sh_queue_current.structural_hash
        OR excluded.likes_hash IS NOT sh_queue_current.likes_hash
        OR excluded.queue_id IS NOT sh_queue_current.queue_id
        OR excluded.start_time IS NOT sh_queue_current.start_time
        OR excluded.is_paused IS NOT sh_queue_current.is_paused
      )`).bind(...values), values.length);
}
function deleteMissingQueueItemsStatements(db, stationId, startTime, positions, observedAt) {
  if (!positions.length) {
    return [prepared(db.prepare(`DELETE FROM sh_queue_items
      WHERE station_id IS ? AND start_time IS ?
        AND ?>=COALESCE((
          SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
          WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
        ),0)`).bind(stationId, startTime, observedAt, stationId, startTime), 5)];
  }
  if (!canBindInSingleStatement(5, positions)) return [];
  const placeholders4 = positions.map(() => "?").join(",");
  return [prepared(db.prepare(`DELETE FROM sh_queue_items
    WHERE station_id IS ? AND start_time IS ? AND position NOT IN (${placeholders4})
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ? AND snapshot.start_time IS ?
      ),0)`).bind(stationId, startTime, ...positions, observedAt, stationId, startTime), 5 + positions.length)];
}
function deleteMissingCurrentLikesStatements(db, stationId, trackKeys, observedAt) {
  if (!trackKeys.length) {
    return [prepared(db.prepare(`DELETE FROM sh_track_like_current
      WHERE station_id IS ?
        AND ?>=COALESCE((
          SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
          WHERE snapshot.station_id IS ?
        ),0)`).bind(stationId, observedAt, stationId), 3)];
  }
  if (!canBindInSingleStatement(3, trackKeys)) return [];
  const placeholders4 = trackKeys.map(() => "?").join(",");
  return [prepared(db.prepare(`DELETE FROM sh_track_like_current
    WHERE station_id IS ? AND track_key NOT IN (${placeholders4})
      AND ?>=COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS ?
      ),0)`).bind(stationId, ...trackKeys, observedAt, stationId), 3 + trackKeys.length)];
}
async function saveLeanQueue(db, observedAt, body) {
  const data = body?.data ?? {};
  const structuralPayload = queueStructuralPayload(data);
  const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
  const likeAnalysis = analyzeQueueLikes(tracks);
  const completeLikes = likeAnalysis.complete;
  const stationId = num(data?.station_id);
  const startTime = num(data?.start_time);
  const queueId = num(data?.queue_id);
  const current = await db.prepare(`SELECT current.structural_hash,current.likes_hash,
      current.start_time,current.observed_at,
      COALESCE((
        SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
        WHERE snapshot.station_id IS current.station_id
      ),0) AS latest_reachability_at
      FROM sh_queue_current current WHERE current.station_id IS ?`).bind(stationId).first();
  const cache2 = queueHashCacheFor(stationId);
  const structuralCacheHit = cache2.structuralHash === current?.structural_hash && structuralSignatureMatches(cache2.structuralSignature, structuralPayload);
  const structuralHash = structuralCacheHit ? cache2.structuralHash : await payloadHash(structuralPayload);
  const currentWatermark = Math.max(num(current?.observed_at) ?? 0, num(current?.latest_reachability_at) ?? 0);
  const staleCurrent = currentWatermark > 0 && observedAt < currentWatermark;
  const likesCacheHit = completeLikes && cache2.likesHash === current?.likes_hash && likesSignatureMatches(cache2.likesSignature, likeAnalysis.payload);
  const likesHash = completeLikes ? likesCacheHit ? cache2.likesHash : await payloadHash(likeAnalysis.payload) : text3(current?.likes_hash);
  if (!structuralCacheHit) {
    cache2.structuralHash = structuralHash;
    cache2.structuralSignature = captureStructuralSignature(structuralPayload);
  }
  if (completeLikes && !likesCacheHit) {
    cache2.likesHash = likesHash;
    cache2.likesSignature = captureLikesSignature(likeAnalysis.payload);
  }
  const structureChanged = current?.structural_hash !== structuralHash;
  const likesChanged = completeLikes && current?.likes_hash !== likesHash;
  if (!structureChanged && !likesChanged) {
    return {
      claim: { accepted: false, duplicate: true, reason: "same_queue_current", hash: structuralHash },
      inspected: false,
      itemsWritten: 0,
      observationsWritten: 0,
      currentLikeMigrationsWritten: 0,
      structureChanged: false,
      likesChanged: false,
      staleCurrent,
      completeLikes
    };
  }
  let claim = { accepted: false, duplicate: true, reason: "same_queue_current", hash: structuralHash };
  if (structureChanged) {
    const source = sourceIdentity(body, {
      collectorId: body?.collector_id,
      collectorKind: "external",
      sourcePriority: 50
    });
    claim = await claimWrite(db, {
      dedupeKey: `station:${stationId ?? 0}:queue:${startTime ?? 0}:hash:${structuralHash}`,
      dataType: "queue",
      ...source,
      observedAt,
      hash: structuralHash,
      payload: structuralPayload,
      metadata: { station_id: stationId, start_time: startTime }
    });
    if (!claim.accepted && !claim.duplicate) {
      return {
        claim,
        inspected: false,
        itemsWritten: 0,
        observationsWritten: 0,
        currentLikeMigrationsWritten: 0,
        staleCurrent
      };
    }
  }
  const queueIdentity2 = analyzeQueueIdentity(tracks);
  const positions = queueIdentity2.positions;
  const currentTrackKeys = completeLikes ? queueIdentity2.trackKeys : [];
  const { existingRows, latestRows } = await loadComparisonState(
    db,
    stationId,
    startTime,
    positions,
    queueIdentity2,
    { includeItems: structureChanged, includeLikes: likesChanged }
  );
  const changedTracks = structureChanged ? queueItemsToWriteLean(tracks, existingRows, queueId) : [];
  const existingPositions = new Set(existingRows.map((row) => num(row?.position)).filter((position) => position != null));
  const insertedPositions = new Set(changedTracks.map((track) => num(track?.position)).filter((position) => position != null && !existingPositions.has(position)));
  const likeChanges = likesChanged ? planLikeChanges(tracks, latestRows) : null;
  const observations = likeChanges?.observations || [];
  const currentLikeMigrations = likeChanges?.currentLikeMigrations || [];
  const statements = [];
  if (structureChanged && !staleCurrent) {
    statements.push(...deleteMissingQueueItemsStatements(db, stationId, startTime, positions, observedAt));
  }
  if (likesChanged && !staleCurrent) {
    statements.push(...deleteMissingCurrentLikesStatements(db, stationId, currentTrackKeys, observedAt));
    statements.push(...queueItemLikeUpdateStatements(
      db,
      tracks,
      observedAt,
      stationId,
      startTime,
      insertedPositions
    ));
    statements.push(...likeCurrentMigrationStatements(
      db,
      currentLikeMigrations,
      observedAt,
      stationId,
      queueId,
      startTime
    ));
  }
  statements.push(
    ...queueItemWriteStatements(db, changedTracks, observedAt, stationId, queueId, startTime),
    ...likeWriteStatements(db, observations, observedAt, stationId, queueId, startTime)
  );
  if (!staleCurrent) {
    statements.push(queueCurrentStatement(db, [
      stationId,
      queueId,
      startTime,
      structuralHash,
      likesHash,
      bool(data?.is_paused),
      observedAt,
      Date.now()
    ]));
  }
  if (structureChanged && claim.accepted) {
    statements.unshift(prepared(db.prepare(`INSERT INTO sh_queue_snapshots (
      observed_at,station_id,queue_id,start_time,is_paused,raw_json
    ) VALUES (?,?,?,?,?,?)`).bind(
      observedAt,
      stationId,
      queueId,
      startTime,
      bool(data?.is_paused),
      rawJson(structuralPayload)
    ), 6));
  }
  await runBatches(db, statements);
  return {
    claim,
    inspected: true,
    itemsWritten: changedTracks.length,
    observationsWritten: observations.length,
    currentLikeMigrationsWritten: staleCurrent ? 0 : currentLikeMigrations.length,
    structureChanged,
    likesChanged,
    staleCurrent,
    completeLikes
  };
}
function stableHeartbeatMetadata(data) {
  const metadata = { ...data || {} };
  for (const key of [
    "collector_id",
    "hostname",
    "version",
    "observed_at",
    "last_seen_at",
    "heartbeat_at",
    "timestamp",
    "sent_at",
    "now"
  ]) delete metadata[key];
  return metadata;
}
async function saveLeanHeartbeat(db, observedAt, data) {
  const result = await db.prepare(`INSERT INTO sh_collector_heartbeats (
      collector_id,first_seen_at,last_seen_at,hostname,version,metadata_json
    ) VALUES (?,?,?,?,?,?)
    ON CONFLICT(collector_id) DO UPDATE SET
      last_seen_at=excluded.last_seen_at,hostname=excluded.hostname,
      version=excluded.version,metadata_json=excluded.metadata_json
    WHERE excluded.last_seen_at>=sh_collector_heartbeats.last_seen_at
      AND (
        excluded.last_seen_at-sh_collector_heartbeats.last_seen_at>=600000
        OR excluded.hostname IS NOT sh_collector_heartbeats.hostname
        OR excluded.version IS NOT sh_collector_heartbeats.version
        OR excluded.metadata_json IS NOT sh_collector_heartbeats.metadata_json
      )`).bind(
    text3(data?.collector_id),
    observedAt,
    observedAt,
    text3(data?.hostname),
    text3(data?.version),
    rawJson(stableHeartbeatMetadata(data))
  ).run();
  return { accepted: Number(result?.meta?.changes || 0) > 0 };
}
var QUERY_CHUNK, QUEUE_LIKE_ANALYSIS2, D1_BATCH_STATEMENT_LIMIT, D1_BATCH_VARIABLE_LIMIT, D1_SINGLE_STATEMENT_VARIABLE_LIMIT, QUEUE_ITEM_BIND_COUNT, QUEUE_ITEM_WRITE_CHUNK, QUEUE_HASH_CACHE_LIMIT, queueHashCache, LIKE_CURRENT_SQL, LIKE_OBSERVATION_SQL;
var init_d1_optimized_ingest = __esm({
  "../packages/sh-shared/d1-optimized-ingest.mjs"() {
    init_api_utils();
    init_d1_batch();
    init_d1_lean_ingest();
    init_ingest_claim();
    init_d1_batch();
    QUERY_CHUNK = 80;
    QUEUE_LIKE_ANALYSIS2 = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    D1_BATCH_STATEMENT_LIMIT = 40;
    D1_BATCH_VARIABLE_LIMIT = 90;
    D1_SINGLE_STATEMENT_VARIABLE_LIMIT = 90;
    QUEUE_ITEM_BIND_COUNT = 14;
    QUEUE_ITEM_WRITE_CHUNK = Math.max(
      1,
      Math.floor(D1_SINGLE_STATEMENT_VARIABLE_LIMIT / QUEUE_ITEM_BIND_COUNT)
    );
    QUEUE_HASH_CACHE_LIMIT = 16;
    queueHashCache = /* @__PURE__ */ new Map();
    __name(queueHashCacheFor, "queueHashCacheFor");
    __name(structuralSignatureMatches, "structuralSignatureMatches");
    __name(captureStructuralSignature, "captureStructuralSignature");
    __name(likesSignatureMatches, "likesSignatureMatches");
    __name(captureLikesSignature, "captureLikesSignature");
    __name(chunks2, "chunks");
    __name(canBindInSingleStatement, "canBindInSingleStatement");
    __name(runPreparedBatches, "runPreparedBatches");
    __name(runBatches, "runBatches");
    __name(analyzeQueueLikes, "analyzeQueueLikes");
    __name(analyzeQueueIdentity, "analyzeQueueIdentity");
    __name(compactQueueItemRaw, "compactQueueItemRaw");
    __name(queueItemLookupStatements, "queueItemLookupStatements");
    __name(latestLikeLookupStatements, "latestLikeLookupStatements");
    __name(loadComparisonState, "loadComparisonState");
    __name(queueItemWriteValues, "queueItemWriteValues");
    __name(queueItemWriteStatements, "queueItemWriteStatements");
    __name(queueItemLikeUpdateStatements, "queueItemLikeUpdateStatements");
    LIKE_CURRENT_SQL = `INSERT INTO sh_track_like_current (
    station_id,track_key,queue_id,start_time,position,queue_track_id,
    stationhead_track_id,spotify_id,isrc,like_count,observed_at
  ) SELECT ?,?,?,?,?,?,?,?,?,?,?
  WHERE ?>=COALESCE((
    SELECT MAX(snapshot.observed_at) FROM sh_queue_snapshots snapshot
    WHERE snapshot.station_id IS ?
  ),0)
  ON CONFLICT(station_id,track_key) DO UPDATE SET
    queue_id=excluded.queue_id,start_time=excluded.start_time,position=excluded.position,
    queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
    spotify_id=excluded.spotify_id,isrc=excluded.isrc,
    like_count=excluded.like_count,observed_at=excluded.observed_at
  WHERE excluded.observed_at>=sh_track_like_current.observed_at
    AND excluded.like_count IS NOT sh_track_like_current.like_count`;
    LIKE_OBSERVATION_SQL = `INSERT INTO sh_track_like_observations (
    observed_at,station_id,queue_id,start_time,position,
    queue_track_id,stationhead_track_id,spotify_id,isrc,
    track_key,like_count,source,raw_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    __name(likeCurrentStatement, "likeCurrentStatement");
    __name(likeCurrentMigrationStatements, "likeCurrentMigrationStatements");
    __name(likeWriteStatements, "likeWriteStatements");
    __name(queueCurrentStatement, "queueCurrentStatement");
    __name(deleteMissingQueueItemsStatements, "deleteMissingQueueItemsStatements");
    __name(deleteMissingCurrentLikesStatements, "deleteMissingCurrentLikesStatements");
    __name(saveLeanQueue, "saveLeanQueue");
    __name(stableHeartbeatMetadata, "stableHeartbeatMetadata");
    __name(saveLeanHeartbeat, "saveLeanHeartbeat");
  }
});

// ../packages/sh-shared/d1-queue-like-write-filter.mjs
function skippedStatement(statement) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === SKIP_QUEUE_ITEM_LIKE_MIRROR) return true;
      if (property === "bind") {
        return (...args) => skippedStatement(target.bind(...args));
      }
      if (property === "run") {
        return async () => ({ success: true, meta: { changes: 0 } });
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function withoutQueueItemLikeMirrors(db) {
  if (!db?.prepare) return db;
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql) => {
          const statement = target.prepare(sql);
          return QUEUE_ITEM_LIKE_UPDATE.test(String(sql)) ? skippedStatement(statement) : statement;
        };
      }
      if (property === "batch") {
        return async (statements) => {
          const source = Array.isArray(statements) ? statements : [];
          const active = [];
          const activeIndexes = [];
          const results = source.map((statement, index) => {
            if (statement?.[SKIP_QUEUE_ITEM_LIKE_MIRROR]) {
              return { success: true, meta: { changes: 0 } };
            }
            active.push(statement);
            activeIndexes.push(index);
            return null;
          });
          const activeResults = active.length ? await target.batch(active) : [];
          for (let index = 0; index < activeIndexes.length; index += 1) {
            results[activeIndexes[index]] = activeResults[index];
          }
          return results;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
var SKIP_QUEUE_ITEM_LIKE_MIRROR, QUEUE_ITEM_LIKE_UPDATE;
var init_d1_queue_like_write_filter = __esm({
  "../packages/sh-shared/d1-queue-like-write-filter.mjs"() {
    SKIP_QUEUE_ITEM_LIKE_MIRROR = /* @__PURE__ */ Symbol("skip-queue-item-like-mirror");
    QUEUE_ITEM_LIKE_UPDATE = /UPDATE\s+sh_queue_items\s+SET\s+bite_count\s*=\s*\?/i;
    __name(skippedStatement, "skippedStatement");
    __name(withoutQueueItemLikeMirrors, "withoutQueueItemLikeMirrors");
  }
});

// ../packages/sh-shared/period-completeness.mjs
function validDate(value) {
  return isRealIsoDate(value);
}
function validMonth(value) {
  const text7 = String(value || "");
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text7);
}
function periodBoundaryToleranceMs(mode, periodKey = null) {
  if (mode === "weekly") return WEEKLY_BOUNDARY_TOLERANCE_MS;
  if (mode === "monthly") {
    const bounds = periodKey ? expectedPeriodBounds(mode, periodKey) : null;
    return bounds ? (bounds.end - bounds.start) * SUMMARY_BOUNDARY_TOLERANCE_RATIO : MONTHLY_BOUNDARY_TOLERANCE_MS;
  }
  return DAILY_BOUNDARY_TOLERANCE_MS;
}
function nextMonthKey(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}
function expectedPeriodBounds(mode, periodKey) {
  if (mode === "daily") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + DAY_MS2 } : null;
  }
  if (mode === "weekly") {
    if (!validDate(periodKey)) return null;
    const start = Date.parse(`${periodKey}T00:00:00Z`);
    return Number.isFinite(start) ? { start, end: start + 7 * DAY_MS2 } : null;
  }
  if (mode === "monthly") {
    const monthKey = validMonth(periodKey) ? periodKey : validDate(periodKey) ? String(periodKey).slice(0, 7) : null;
    if (!monthKey) return null;
    const start = Date.parse(`${monthKey}-01T00:00:00Z`);
    const end = Date.parse(`${nextMonthKey(monthKey)}-01T00:00:00Z`);
    return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
  }
  return null;
}
function currentPeriodKey(mode, now = Date.now()) {
  const current = new Date(now);
  const year = current.getUTCFullYear();
  const month = current.getUTCMonth() + 1;
  const day = current.getUTCDate();
  if (mode === "daily") return current.toISOString().slice(0, 10);
  if (mode === "monthly") return `${year}-${String(month).padStart(2, "0")}`;
  const monday = new Date(Date.UTC(year, month - 1, day));
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0, 10);
}
var DAY_MS2, MINUTE_MS2, DAILY_BOUNDARY_TOLERANCE_MS, WEEKLY_BOUNDARY_TOLERANCE_MS, MONTHLY_BOUNDARY_TOLERANCE_MS, SUMMARY_BOUNDARY_TOLERANCE_RATIO, MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS, SUMMARY_COLLECTION_INTERVALS_MS;
var init_period_completeness = __esm({
  "../packages/sh-shared/period-completeness.mjs"() {
    init_api_utils();
    DAY_MS2 = 864e5;
    MINUTE_MS2 = 6e4;
    DAILY_BOUNDARY_TOLERANCE_MS = 15 * MINUTE_MS2;
    WEEKLY_BOUNDARY_TOLERANCE_MS = 7 * DAY_MS2 * 0.05;
    MONTHLY_BOUNDARY_TOLERANCE_MS = 30 * DAY_MS2 * 0.05;
    SUMMARY_BOUNDARY_TOLERANCE_RATIO = 0.05;
    MONTHLY_MEMBER_BOUNDARY_TOLERANCE_MS = 3 * DAY_MS2;
    SUMMARY_COLLECTION_INTERVALS_MS = [MINUTE_MS2, 5 * MINUTE_MS2];
    __name(validDate, "validDate");
    __name(validMonth, "validMonth");
    __name(periodBoundaryToleranceMs, "periodBoundaryToleranceMs");
    __name(nextMonthKey, "nextMonthKey");
    __name(expectedPeriodBounds, "expectedPeriodBounds");
    __name(currentPeriodKey, "currentPeriodKey");
  }
});

// ../packages/sh-shared/period-boundary-preaggregate.mjs
function finite(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function previousPeriodKey(mode, key) {
  const bounds = expectedPeriodBounds(mode, key);
  if (!bounds) return null;
  const before = bounds.start - 1;
  return currentPeriodKey(mode, before);
}
function periodBoundaryCandidates(observedAt) {
  const observed = finite(observedAt);
  if (observed == null || observed < 0) return [];
  const candidates = [];
  for (const mode of MODES) {
    const current = currentPeriodKey(mode, observed);
    const keys = /* @__PURE__ */ new Set([current, previousPeriodKey(mode, current)]);
    const tolerance = periodBoundaryToleranceMs(mode);
    for (const periodKey of keys) {
      const bounds = expectedPeriodBounds(mode, periodKey);
      if (!bounds) continue;
      for (const [boundaryName, targetAt] of [["start", bounds.start], ["end", bounds.end]]) {
        const distance = Math.abs(observed - targetAt);
        const aligned = Math.floor(observed / MINUTE_MS3) % PREAGGREGATE_STEP_MINUTES === 0;
        if (distance <= tolerance && (distance === 0 || aligned)) {
          candidates.push({ mode, period_key: periodKey, boundary_name: boundaryName, target_at: targetAt });
        }
      }
    }
  }
  return candidates;
}
async function savePeriodBoundaryEvidence(db, observedAt, data = {}) {
  if (!db?.prepare) return { written: 0, skipped: true, reason: "db-missing" };
  const observed = finite(observedAt);
  const candidates = periodBoundaryCandidates(observed);
  if (!candidates.length) return { written: 0, skipped: true, reason: "outside-boundary-window" };
  const streamValue = finite(data?.current_stream_count) ?? finite(data?.total_listens);
  const memberValue = finite(data?.total_member_count);
  const sourceId = finite(data?.id) ?? finite(data?.snapshot_id);
  const statements = candidates.map((candidate) => db.prepare(UPSERT_SQL).bind(
    candidate.mode,
    candidate.period_key,
    candidate.boundary_name,
    candidate.target_at,
    observed,
    streamValue == null ? null : observed,
    streamValue,
    memberValue == null ? null : observed,
    memberValue,
    sourceId,
    Date.now()
  ));
  try {
    const results = typeof db.batch === "function" ? await db.batch(statements) : await Promise.all(statements.map((statement) => statement.run()));
    return {
      written: results.reduce((total, result) => total + Number(result?.meta?.changes || 0), 0),
      candidates: candidates.length,
      skipped: false
    };
  } catch (error) {
    if (/no such table:\s*sh_period_boundary_evidence/i.test(String(error?.message || error))) {
      return { written: 0, skipped: true, reason: "migration-pending" };
    }
    throw error;
  }
}
var MODES, PREAGGREGATE_STEP_MINUTES, MINUTE_MS3, UPSERT_SQL;
var init_period_boundary_preaggregate = __esm({
  "../packages/sh-shared/period-boundary-preaggregate.mjs"() {
    init_period_completeness();
    MODES = Object.freeze(["daily", "weekly", "monthly"]);
    PREAGGREGATE_STEP_MINUTES = 15;
    MINUTE_MS3 = 6e4;
    UPSERT_SQL = `INSERT INTO sh_period_boundary_evidence (
    mode,period_key,boundary_name,target_at,observed_at,
    stream_observed_at,stream_value,member_observed_at,member_value,
    source_id,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(mode,period_key,boundary_name) DO UPDATE SET
    target_at=excluded.target_at,
    observed_at=CASE WHEN
      ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.observed_at>sh_period_boundary_evidence.observed_at)
          OR (excluded.boundary_name='end' AND excluded.observed_at<sh_period_boundary_evidence.observed_at)
        )
      ) THEN excluded.observed_at ELSE sh_period_boundary_evidence.observed_at END,
    stream_observed_at=CASE WHEN excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ) THEN excluded.stream_observed_at ELSE sh_period_boundary_evidence.stream_observed_at END,
    stream_value=CASE WHEN excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ) THEN excluded.stream_value ELSE sh_period_boundary_evidence.stream_value END,
    member_observed_at=CASE WHEN excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ) THEN excluded.member_observed_at ELSE sh_period_boundary_evidence.member_observed_at END,
    member_value=CASE WHEN excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ) THEN excluded.member_value ELSE sh_period_boundary_evidence.member_value END,
    source_id=CASE WHEN excluded.observed_at=sh_period_boundary_evidence.observed_at THEN excluded.source_id ELSE sh_period_boundary_evidence.source_id END,
    updated_at=excluded.updated_at
  WHERE
    ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
      < ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
    OR (
      ABS(excluded.observed_at-sh_period_boundary_evidence.target_at)
        = ABS(sh_period_boundary_evidence.observed_at-sh_period_boundary_evidence.target_at)
      AND (
        (excluded.boundary_name='start' AND excluded.observed_at>sh_period_boundary_evidence.observed_at)
        OR (excluded.boundary_name='end' AND excluded.observed_at<sh_period_boundary_evidence.observed_at)
      )
    )
    OR (excluded.stream_value IS NOT NULL AND (
      sh_period_boundary_evidence.stream_value IS NULL
      OR ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.stream_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.stream_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.stream_observed_at>sh_period_boundary_evidence.stream_observed_at)
          OR (excluded.boundary_name='end' AND excluded.stream_observed_at<sh_period_boundary_evidence.stream_observed_at)
        )
      )
    ))
    OR (excluded.member_value IS NOT NULL AND (
      sh_period_boundary_evidence.member_value IS NULL
      OR ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
        < ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
      OR (
        ABS(excluded.member_observed_at-sh_period_boundary_evidence.target_at)
          = ABS(sh_period_boundary_evidence.member_observed_at-sh_period_boundary_evidence.target_at)
        AND (
          (excluded.boundary_name='start' AND excluded.member_observed_at>sh_period_boundary_evidence.member_observed_at)
          OR (excluded.boundary_name='end' AND excluded.member_observed_at<sh_period_boundary_evidence.member_observed_at)
        )
      )
    ))`;
    __name(finite, "finite");
    __name(previousPeriodKey, "previousPeriodKey");
    __name(periodBoundaryCandidates, "periodBoundaryCandidates");
    __name(savePeriodBoundaryEvidence, "savePeriodBoundaryEvidence");
  }
});

// ../packages/sh-shared/queue-reachability.mjs
function numberOrNull(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function checkpointMs(env = {}) {
  const parsed = Math.trunc(Number(env.QUEUE_STABLE_CHECKPOINT_MINUTES));
  const minutes = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, MAX_CHECKPOINT_MINUTES) : QUEUE_REACHABILITY_CHECKPOINT_MS / MINUTE_MS4;
  return minutes * MINUTE_MS4;
}
function cacheFor(db) {
  if (!db || typeof db !== "object" && typeof db !== "function") return null;
  let cache2 = reachabilityCache.get(db);
  if (!cache2) {
    cache2 = /* @__PURE__ */ new Map();
    reachabilityCache.set(db, cache2);
  }
  return cache2;
}
function cacheKey(data) {
  const stationId = numberOrNull(data?.station_id);
  const startTime = numberOrNull(data?.start_time);
  return stationId == null || startTime == null ? null : `${stationId}:${startTime}`;
}
function markQueueReachability(db, observedAt, data) {
  const key = cacheKey(data);
  const observed = numberOrNull(observedAt);
  const cache2 = cacheFor(db);
  if (!cache2 || !key || observed == null) return false;
  cache2.set(key, { observed_at: observed, is_paused: bool(data?.is_paused) });
  return true;
}
function cachedCheckpointStillFresh(db, observedAt, data, env) {
  const key = cacheKey(data);
  const observed = numberOrNull(observedAt);
  const cache2 = cacheFor(db);
  if (!cache2 || !key || observed == null) return false;
  const previous = cache2.get(key);
  if (!previous || previous.is_paused !== bool(data?.is_paused)) return false;
  const previousAt = Number(previous.observed_at);
  return observed >= previousAt && observed - previousAt < checkpointMs(env);
}
function queueReachabilityStatement(db, observedAt, data, env = {}) {
  const stationId = numberOrNull(data?.station_id);
  const queueId = numberOrNull(data?.queue_id);
  const startTime = numberOrNull(data?.start_time);
  const paused = bool(data?.is_paused);
  const observed = numberOrNull(observedAt);
  const interval = checkpointMs(env);
  return db.prepare(`INSERT INTO sh_queue_snapshots (
      observed_at,station_id,queue_id,start_time,is_paused,raw_json
    )
    SELECT ?,?,?,?,?,?
    WHERE ? IS NOT NULL AND ? IS NOT NULL AND ? IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM sh_queue_snapshots latest
        WHERE latest.id=(
          SELECT prior.id
          FROM sh_queue_snapshots prior
          WHERE prior.station_id IS ? AND prior.start_time IS ?
            AND prior.observed_at<=?
          ORDER BY prior.observed_at DESC,prior.id DESC
          LIMIT 1
        )
          AND latest.observed_at>?
          AND COALESCE(latest.is_paused,0)=COALESCE(?,0)
      )`).bind(
    observed,
    stationId,
    queueId,
    startTime,
    paused,
    checkpointRaw,
    observed,
    stationId,
    startTime,
    stationId,
    startTime,
    observed,
    observed == null ? null : observed - interval,
    paused
  );
}
async function saveQueueReachability(db, observedAt, data, env = {}) {
  if (cachedCheckpointStillFresh(db, observedAt, data, env)) {
    return { inserted: false, skipped: true, reason: "checkpoint-cache-hit" };
  }
  const result = await queueReachabilityStatement(db, observedAt, data, env).run();
  markQueueReachability(db, observedAt, data);
  return { inserted: Number(result?.meta?.changes || 0) > 0, skipped: false };
}
var checkpointRaw, MINUTE_MS4, MAX_CHECKPOINT_MINUTES, reachabilityCache, QUEUE_REACHABILITY_CHECKPOINT_MS;
var init_queue_reachability = __esm({
  "../packages/sh-shared/queue-reachability.mjs"() {
    init_api_utils();
    checkpointRaw = JSON.stringify({ checkpoint: true });
    MINUTE_MS4 = 6e4;
    MAX_CHECKPOINT_MINUTES = 60;
    reachabilityCache = /* @__PURE__ */ new WeakMap();
    QUEUE_REACHABILITY_CHECKPOINT_MS = 60 * MINUTE_MS4;
    __name(numberOrNull, "numberOrNull");
    __name(checkpointMs, "checkpointMs");
    __name(cacheFor, "cacheFor");
    __name(cacheKey, "cacheKey");
    __name(markQueueReachability, "markQueueReachability");
    __name(cachedCheckpointStillFresh, "cachedCheckpointStillFresh");
    __name(queueReachabilityStatement, "queueReachabilityStatement");
    __name(saveQueueReachability, "saveQueueReachability");
  }
});

// ../packages/sh-shared/queue-ingest-state.mjs
var CHECKPOINT_MS;
var init_queue_ingest_state = __esm({
  "../packages/sh-shared/queue-ingest-state.mjs"() {
    init_api_utils();
    CHECKPOINT_MS = 60 * 60 * 1e3;
  }
});

// ../packages/sh-shared/ingest.mjs
function normalizeMetadataArtist(value) {
  const original = text3(value);
  if (!original) return null;
  const key = original.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
  return SAKAMICHI_ARTIST_NAMES.get(key) || original;
}
function normalizeMetadataDisplayTitle(track, artist) {
  const title = text3(track?.title);
  const originalArtist = text3(track?.artist);
  const originalDisplayTitle = text3(track?.display_title);
  if (!title || !originalArtist || !artist || artist === originalArtist) return originalDisplayTitle;
  if (!originalDisplayTitle || originalDisplayTitle === `${title} \u2014 ${originalArtist}`) {
    return `${title} \u2014 ${artist}`;
  }
  return originalDisplayTitle;
}
function ingestOptimizedBody(env, body) {
  if (!env?.DB) return NO_OPTIMIZED_INGEST;
  const handler = INGEST_HANDLERS[body?.type];
  if (!handler) return NO_OPTIMIZED_INGEST;
  return handler(env, body, observedAtFrom(body), body?.data ?? {});
}
var SAKAMICHI_ARTIST_NAMES, INGEST_HANDLERS, NO_OPTIMIZED_INGEST;
var init_ingest = __esm({
  "../packages/sh-shared/ingest.mjs"() {
    init_api_utils();
    init_d1_optimized_ingest();
    init_d1_queue_like_write_filter();
    init_period_boundary_preaggregate();
    init_queue_reachability();
    init_queue_ingest_state();
    SAKAMICHI_ARTIST_NAMES = /* @__PURE__ */ new Map([
      ["sakurazaka46", "\u6AFB\u574246"],
      ["hinatazaka46", "\u65E5\u5411\u574246"],
      ["nogizaka46", "\u4E43\u6728\u574246"]
    ]);
    __name(normalizeMetadataArtist, "normalizeMetadataArtist");
    __name(normalizeMetadataDisplayTitle, "normalizeMetadataDisplayTitle");
    INGEST_HANDLERS = {
      snapshot: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const snapshot = await saveLeanSnapshot(env.DB, observedAt, data);
        const boundary = await savePeriodBoundaryEvidence(env.DB, observedAt, data);
        return {
          ok: true,
          type: body.type,
          accepted: true,
          ...snapshot,
          period_boundary_rows_written: boundary.written,
          period_boundary_candidates: boundary.candidates || 0,
          period_boundary_skipped: boundary.skipped === true
        };
      }, "snapshot"),
      queue: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const result = await saveLeanQueue(withoutQueueItemLikeMirrors(env.DB), observedAt, body);
        const structuralSnapshotWritten = result.structureChanged === true && result.claim.accepted === true;
        if (structuralSnapshotWritten) markQueueReachability(env.DB, observedAt, data);
        const reachability = structuralSnapshotWritten ? { inserted: false, skipped: true } : await saveQueueReachability(env.DB, observedAt, data, env);
        return {
          ok: true,
          type: body.type,
          accepted: result.claim.accepted,
          duplicate: result.claim.duplicate || false,
          claim_reason: result.claim.reason || null,
          queue_inspected: result.inspected,
          structure_changed: result.structureChanged === true,
          likes_changed: result.likesChanged === true,
          complete_likes: result.completeLikes !== false,
          queue_items_written: result.itemsWritten,
          like_observations_written: result.observationsWritten,
          reachability_checkpoint_written: reachability.inserted,
          reachability_checkpoint_skipped: reachability.skipped === true,
          reachability_recorded: structuralSnapshotWritten || reachability.inserted
        };
      }, "queue"),
      collector_heartbeat: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const result = await saveLeanHeartbeat(env.DB, observedAt, {
          ...data,
          collector_id: data?.collector_id || body?.collector_id
        });
        return { ok: true, type: body.type, accepted: result.accepted };
      }, "collector_heartbeat"),
      track_metadata: /* @__PURE__ */ __name(async (env, body, observedAt, data) => {
        const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
        const statements = tracks.filter((track) => track?.spotify_id).map((track) => {
          const artist = normalizeMetadataArtist(track.artist);
          const displayTitle = normalizeMetadataDisplayTitle(track, artist);
          return env.DB.prepare(`INSERT INTO sh_track_metadata (
        spotify_id,isrc,title,artist,display_title,thumbnail_url,
        spotify_url,source,fetched_at,raw_json
      ) VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(spotify_id) DO UPDATE SET
        isrc=COALESCE(excluded.isrc,sh_track_metadata.isrc),
        title=COALESCE(excluded.title,sh_track_metadata.title),
        artist=COALESCE(excluded.artist,sh_track_metadata.artist),
        display_title=COALESCE(excluded.display_title,sh_track_metadata.display_title),
        thumbnail_url=COALESCE(excluded.thumbnail_url,sh_track_metadata.thumbnail_url),
        spotify_url=COALESCE(excluded.spotify_url,sh_track_metadata.spotify_url),
        source=excluded.source,
        fetched_at=excluded.fetched_at,
        raw_json=COALESCE(excluded.raw_json,sh_track_metadata.raw_json)
      WHERE
        (excluded.isrc IS NOT NULL AND excluded.isrc IS NOT sh_track_metadata.isrc)
        OR (excluded.title IS NOT NULL AND excluded.title IS NOT sh_track_metadata.title)
        OR (excluded.artist IS NOT NULL AND excluded.artist IS NOT sh_track_metadata.artist)
        OR (excluded.display_title IS NOT NULL AND excluded.display_title IS NOT sh_track_metadata.display_title)
        OR (excluded.thumbnail_url IS NOT NULL AND excluded.thumbnail_url IS NOT sh_track_metadata.thumbnail_url)
        OR (excluded.spotify_url IS NOT NULL AND excluded.spotify_url IS NOT sh_track_metadata.spotify_url)
        OR excluded.source IS NOT sh_track_metadata.source
        OR (excluded.raw_json IS NOT NULL AND excluded.raw_json IS NOT sh_track_metadata.raw_json)`).bind(
            text3(track.spotify_id),
            text3(track.isrc)?.trim().toUpperCase() || null,
            text3(track.title),
            artist,
            displayTitle,
            text3(track.thumbnail_url),
            text3(track.spotify_url),
            text3(track.source || "spotify_oembed"),
            num(track.fetched_at) ?? observedAt,
            rawJson(track.raw)
          );
        });
        const batchResult = statements.length ? await env.DB.batch(statements) : [];
        const written = Array.isArray(batchResult) ? batchResult.reduce(
          (total, result) => total + Number(result?.meta?.changes || 0),
          0
        ) : statements.length;
        return {
          ok: true,
          type: body.type,
          accepted: true,
          tracks_written: written
        };
      }, "track_metadata")
    };
    NO_OPTIMIZED_INGEST = Promise.resolve(null);
    __name(ingestOptimizedBody, "ingestOptimizedBody");
  }
});

// src/queue-analysis-transfer.js
var queue_analysis_transfer_exports = {};
__export(queue_analysis_transfer_exports, {
  prepareQueueAnalysis: () => prepareQueueAnalysis,
  prepareQueueLikesAnalysis: () => prepareQueueLikesAnalysis,
  prepareQueueStructuralAnalysis: () => prepareQueueStructuralAnalysis,
  restoreQueueAnalysis: () => restoreQueueAnalysis,
  serializedQueueAnalysis: () => serializedQueueAnalysis
});
function transferMetadata(transfer = {}) {
  return {
    source_structural_hash: typeof transfer.source_structural_hash === "string" ? transfer.source_structural_hash : null,
    source_likes_hash: typeof transfer.source_likes_hash === "string" ? transfer.source_likes_hash : null,
    total_track_count: Number.isFinite(Number(transfer.total_track_count)) ? Number(transfer.total_track_count) : null,
    materialized_track_count: Number.isFinite(Number(transfer.materialized_track_count)) ? Number(transfer.materialized_track_count) : null
  };
}
function queueAnalysisEnvelope(queue, serialized = null) {
  return objectValue(serialized) || serializedQueueAnalysis(queue);
}
function attachPreparedQueueAnalysis(queue, prepared2) {
  if (queue) {
    Object.defineProperty(queue, QUEUE_TRANSFER_ANALYSIS, {
      value: prepared2,
      configurable: true
    });
  }
  return prepared2;
}
function serializedQueueAnalysis(queue) {
  if (!queue) return null;
  const transfer = objectValue(queue[QUEUE_TRANSFER_ANALYSIS]);
  const structural = objectValue(queue[QUEUE_STRUCTURAL_PAYLOAD3]);
  const likes = objectValue(queue?.tracks?.[QUEUE_LIKE_ANALYSIS3]);
  if (!structural && !likes && !transfer) return null;
  return {
    structural: structural || transfer?.structural || null,
    likes: likes || transfer?.likes || null,
    structural_hash: transfer?.structural_hash || null,
    likes_hash: transfer?.likes_hash || null,
    ...transferMetadata({
      ...transfer,
      source_structural_hash: queue.source_structural_hash ?? transfer?.source_structural_hash,
      source_likes_hash: queue.source_likes_hash ?? transfer?.source_likes_hash,
      total_track_count: queue.total_track_count ?? transfer?.total_track_count,
      materialized_track_count: queue.materialized_track_count ?? transfer?.materialized_track_count
    })
  };
}
async function prepareQueueStructuralAnalysis(queue, serialized = null) {
  const envelope = queueAnalysisEnvelope(queue, serialized);
  if (!envelope) return null;
  const prepared2 = {
    ...envelope,
    structural_hash: envelope.structural ? await payloadHash(envelope.structural) : null
  };
  return attachPreparedQueueAnalysis(queue, prepared2);
}
async function prepareQueueLikesAnalysis(queue, serialized = null) {
  const envelope = queueAnalysisEnvelope(queue, serialized);
  if (!envelope) return null;
  const likesHash = envelope.likes?.complete !== false && Array.isArray(envelope.likes?.payload) ? await payloadHash(envelope.likes.payload) : null;
  const prepared2 = {
    ...envelope,
    likes_hash: likesHash
  };
  return attachPreparedQueueAnalysis(queue, prepared2);
}
async function prepareQueueAnalysis(queue, serialized = null) {
  const envelope = queueAnalysisEnvelope(queue, serialized);
  if (!envelope) return null;
  const [structuralHash, likesHash] = await Promise.all([
    envelope.structural ? payloadHash(envelope.structural) : null,
    envelope.likes?.complete !== false && Array.isArray(envelope.likes?.payload) ? payloadHash(envelope.likes.payload) : null
  ]);
  const prepared2 = {
    ...envelope,
    structural_hash: structuralHash,
    likes_hash: likesHash
  };
  return attachPreparedQueueAnalysis(queue, prepared2);
}
function restoreQueueAnalysis(queue, envelope) {
  if (!queue || !envelope) return queue;
  const structural = objectValue(envelope.structural);
  const likes = objectValue(envelope.likes);
  const trackCount = Array.isArray(queue.tracks) ? queue.tracks.length : 0;
  if (structural && Array.isArray(structural.tracks) && structural.tracks.length === trackCount) {
    Object.defineProperty(queue, QUEUE_STRUCTURAL_PAYLOAD3, {
      value: structural,
      configurable: true
    });
  }
  if (likes && Array.isArray(likes.payload) && Array.isArray(queue.tracks)) {
    Object.defineProperty(queue.tracks, QUEUE_LIKE_ANALYSIS3, {
      value: {
        complete: likes.complete !== false,
        payload: likes.payload
      },
      configurable: true
    });
  }
  const metadata = transferMetadata(envelope);
  if (metadata.source_structural_hash) queue.source_structural_hash = metadata.source_structural_hash;
  if (metadata.source_likes_hash) queue.source_likes_hash = metadata.source_likes_hash;
  if (metadata.total_track_count != null) queue.total_track_count = metadata.total_track_count;
  if (metadata.materialized_track_count != null) {
    queue.materialized_track_count = metadata.materialized_track_count;
    queue.materialization_complete = metadata.materialized_track_count >= (metadata.total_track_count ?? trackCount);
  }
  Object.defineProperty(queue, QUEUE_TRANSFER_ANALYSIS, {
    value: {
      structural,
      likes,
      structural_hash: typeof envelope.structural_hash === "string" ? envelope.structural_hash : null,
      likes_hash: typeof envelope.likes_hash === "string" ? envelope.likes_hash : null,
      ...metadata
    },
    configurable: true
  });
  return queue;
}
var QUEUE_STRUCTURAL_PAYLOAD3, QUEUE_LIKE_ANALYSIS3, QUEUE_TRANSFER_ANALYSIS;
var init_queue_analysis_transfer = __esm({
  "src/queue-analysis-transfer.js"() {
    init_ingest_claim();
    init_shared_utils();
    QUEUE_STRUCTURAL_PAYLOAD3 = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    QUEUE_LIKE_ANALYSIS3 = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    QUEUE_TRANSFER_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.queue.transfer-analysis");
    __name(transferMetadata, "transferMetadata");
    __name(queueAnalysisEnvelope, "queueAnalysisEnvelope");
    __name(attachPreparedQueueAnalysis, "attachPreparedQueueAnalysis");
    __name(serializedQueueAnalysis, "serializedQueueAnalysis");
    __name(prepareQueueStructuralAnalysis, "prepareQueueStructuralAnalysis");
    __name(prepareQueueLikesAnalysis, "prepareQueueLikesAnalysis");
    __name(prepareQueueAnalysis, "prepareQueueAnalysis");
    __name(restoreQueueAnalysis, "restoreQueueAnalysis");
  }
});

// src/snapshot-analysis-transfer.js
var snapshot_analysis_transfer_exports = {};
__export(snapshot_analysis_transfer_exports, {
  prepareSnapshotAnalysis: () => prepareSnapshotAnalysis,
  restoreSnapshotAnalysis: () => restoreSnapshotAnalysis,
  savePreparedSnapshot: () => savePreparedSnapshot
});
function snapshotRawPayload2(data) {
  const presentation = data?.presentation;
  if (presentation && typeof presentation === "object") {
    const currentStation = presentation.current_station || {};
    const owner = currentStation.owner || {};
    return {
      description: text3(presentation.description || currentStation.status),
      artist_name: text3(presentation.artist_name),
      accent_color: text3(presentation.accent_color),
      images: {
        medium: { url: text3(presentation.images?.medium?.url) },
        logo: { medium: { url: text3(presentation.images?.logo?.medium?.url) } }
      },
      current_station: {
        status: text3(currentStation.status),
        owner: {
          thumbnail: { url: text3(owner.thumbnail?.url) },
          medium: { url: text3(owner.medium?.url) }
        }
      }
    };
  }
  return null;
}
function reportedStreamCount2(data) {
  const value = num(data?.current_stream_count);
  return value != null && value >= 0 ? value : null;
}
function snapshotFrame2(data) {
  const streamCount = reportedStreamCount2(data);
  return {
    channelId: num(data?.channel_id),
    channelAlias: text3(data?.channel_alias),
    channelName: text3(data?.channel_name),
    stationId: num(data?.station_id),
    isLaunched: bool(data?.is_launched),
    isBroadcasting: bool(data?.is_broadcasting),
    chatStatus: text3(data?.chat_status),
    listenerCount: num(data?.listener_count),
    onlineMemberCount: num(data?.online_member_count),
    totalMemberCount: num(data?.total_member_count),
    guestCount: num(data?.guest_count),
    cumulativeListenerCount: num(data?.total_listens),
    streamGoal: num(data?.stream_goal),
    streamCount,
    hostAccountId: num(data?.host_account_id),
    hostHandle: text3(data?.host_handle),
    broadcastStartTime: num(data?.broadcast_start_time),
    metadata: snapshotRawPayload2(data)
  };
}
function snapshotHashPayload2(frame) {
  return {
    channel_id: frame.channelId,
    station_id: frame.stationId,
    is_launched: frame.isLaunched,
    is_broadcasting: frame.isBroadcasting,
    chat_status: frame.chatStatus,
    listener_count: frame.listenerCount,
    online_member_count: frame.onlineMemberCount,
    total_member_count: frame.totalMemberCount,
    guest_count: frame.guestCount,
    cumulative_listener_count: frame.cumulativeListenerCount,
    reported_stream_count: frame.streamCount,
    stream_goal: frame.streamGoal,
    host_account_id: frame.hostAccountId,
    host_handle: frame.hostHandle,
    broadcast_start_time: frame.broadcastStartTime,
    metadata: frame.metadata
  };
}
async function prepareSnapshotAnalysis(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const frame = snapshotFrame2(snapshot);
  return {
    frame,
    hash: await payloadHash(snapshotHashPayload2(frame))
  };
}
function restoreSnapshotAnalysis(snapshot, analysis) {
  if (!snapshot || !analysis?.frame || typeof analysis.hash !== "string") return snapshot;
  Object.defineProperty(snapshot, SNAPSHOT_ANALYSIS, { value: analysis });
  return snapshot;
}
async function fallbackSnapshot(db, observedAt, data) {
  const { saveLeanSnapshot: saveLeanSnapshot2 } = await Promise.resolve().then(() => (init_d1_lean_ingest(), d1_lean_ingest_exports));
  return saveLeanSnapshot2(db, observedAt, data);
}
async function savePreparedSnapshot(db, observedAt, data) {
  const analysis = data?.[SNAPSHOT_ANALYSIS];
  if (!analysis?.frame || typeof analysis.hash !== "string") {
    return fallbackSnapshot(db, observedAt, data);
  }
  const frame = analysis.frame;
  const channelKey = String(frame.channelId ?? `station:${frame.stationId ?? 0}`);
  const current = await db.prepare(`SELECT payload_hash,last_snapshot_at
    FROM sh_snapshot_current WHERE channel_key=?`).bind(channelKey).first();
  if (current?.payload_hash === analysis.hash && observedAt - Number(current.last_snapshot_at || 0) < SNAPSHOT_CHECKPOINT_MS2) {
    return {
      inserted: false,
      skipped: true,
      reportedStreamCount: frame.streamCount,
      reported_stream_count: frame.streamCount
    };
  }
  const common = [
    observedAt,
    frame.channelId,
    frame.channelAlias,
    frame.channelName,
    frame.stationId,
    frame.isLaunched,
    frame.isBroadcasting,
    frame.chatStatus,
    frame.listenerCount,
    frame.onlineMemberCount,
    frame.totalMemberCount,
    frame.guestCount,
    frame.cumulativeListenerCount,
    frame.streamGoal,
    frame.streamCount,
    null,
    frame.hostAccountId,
    frame.hostHandle,
    frame.broadcastStartTime
  ];
  await db.batch([
    db.prepare(`INSERT INTO sh_channel_snapshots (
      observed_at,channel_id,channel_alias,channel_name,station_id,
      is_launched,is_broadcasting,chat_status,listener_count,online_member_count,
      total_member_count,guest_count,total_listens,stream_goal,current_stream_count,
      validated_stream_count,host_account_id,host_handle,broadcast_start_time,comment_velocity,raw_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?)`).bind(...common, rawJson(frame.metadata)),
    db.prepare(`INSERT INTO sh_snapshot_current(
        channel_key,payload_hash,last_snapshot_at,last_stream_count,last_stream_at,updated_at
      ) VALUES(?,?,?,?,?,?) ON CONFLICT(channel_key) DO UPDATE SET
      payload_hash=excluded.payload_hash,last_snapshot_at=excluded.last_snapshot_at,
      last_stream_count=NULL,last_stream_at=NULL,
      updated_at=excluded.updated_at
      WHERE excluded.last_snapshot_at>=COALESCE(sh_snapshot_current.last_snapshot_at,0)`).bind(channelKey, analysis.hash, observedAt, null, null, Date.now())
  ]);
  return {
    inserted: true,
    skipped: false,
    reportedStreamCount: frame.streamCount,
    reported_stream_count: frame.streamCount
  };
}
var SNAPSHOT_ANALYSIS, SNAPSHOT_CHECKPOINT_MS2;
var init_snapshot_analysis_transfer = __esm({
  "src/snapshot-analysis-transfer.js"() {
    init_ingest_claim();
    init_api_utils();
    SNAPSHOT_ANALYSIS = /* @__PURE__ */ Symbol.for("stationhead.snapshot.analysis");
    SNAPSHOT_CHECKPOINT_MS2 = 5 * 6e4;
    __name(snapshotRawPayload2, "snapshotRawPayload");
    __name(reportedStreamCount2, "reportedStreamCount");
    __name(snapshotFrame2, "snapshotFrame");
    __name(snapshotHashPayload2, "snapshotHashPayload");
    __name(prepareSnapshotAnalysis, "prepareSnapshotAnalysis");
    __name(restoreSnapshotAnalysis, "restoreSnapshotAnalysis");
    __name(fallbackSnapshot, "fallbackSnapshot");
    __name(savePreparedSnapshot, "savePreparedSnapshot");
  }
});

// src/collector-ingest.js
function skippedSnapshotPersistence(type) {
  return {
    ok: true,
    type,
    accepted: true,
    deferred: false,
    inserted: false,
    skipped: true,
    reason: "snapshot-persistence-not-due"
  };
}
async function resolveIngestResult(result, type, options) {
  const directResult = await result;
  if (!directResult) throw new Error(`Direct D1 ingest is unavailable for type=${type}`);
  return options?.returnDetails === true ? directResult : null;
}
async function deferPersistence(env, type, data, observedAt, options = null) {
  if (!env?.PERSIST_QUEUE?.send || !["snapshot", "queue"].includes(type)) return null;
  if (type === "snapshot" && !snapshotPersistenceDue(env, observedAt)) {
    return skippedSnapshotPersistence(type);
  }
  const collectorId = env?.COLLECTOR_ID || "cloudflare-worker";
  let analysis = null;
  if (type === "snapshot") analysis = data?.[SNAPSHOT_ANALYSIS2] || null;
  if (type === "queue") analysis = serializedQueueAnalysis(data);
  await env.PERSIST_QUEUE.send({
    message_type: "stationhead-persistence-task",
    message_version: 1,
    task: type,
    observed_at: observedAt,
    collector_id: collectorId,
    data,
    analysis,
    metadata_requested: type === "queue" && options?.metadataRequested === true
  }, { contentType: "json" });
  if (type === "snapshot") {
    return { ok: true, type, accepted: true, deferred: true, inserted: false, skipped: false };
  }
  return {
    ok: true,
    type,
    accepted: true,
    deferred: true,
    queue_inspected: false,
    structure_changed: false,
    likes_changed: false,
    queue_items_written: 0,
    like_observations_written: 0
  };
}
async function optimizedIngest(env, type, data, observedAt, options = null) {
  if (type === "snapshot" && !snapshotPersistenceDue(env, observedAt)) {
    return skippedSnapshotPersistence(type);
  }
  const deferred = await deferPersistence(env, type, data, observedAt, options);
  if (deferred) return deferred;
  if (type === "snapshot" && env?.DB) {
    return savePreparedSnapshot(env.DB, observedAt, data).then((details) => ({
      ok: true,
      type,
      accepted: true,
      ...details
    }));
  }
  return ingestOptimizedBody(env, {
    type,
    observed_at: observedAt,
    collector_id: env?.COLLECTOR_ID || "cloudflare-worker",
    data
  });
}
function ingest(env, type, data, observedAt, options = null) {
  const result = optimizedIngest(env, type, data, observedAt, options);
  if (env?.DB && (type === "queue" || type === "comments")) return result;
  return resolveIngestResult(result, type, options);
}
var SNAPSHOT_ANALYSIS2;
var init_collector_ingest = __esm({
  "src/collector-ingest.js"() {
    init_collector_config();
    init_collector_config();
    init_ingest();
    init_queue_analysis_transfer();
    init_snapshot_analysis_transfer();
    SNAPSHOT_ANALYSIS2 = /* @__PURE__ */ Symbol.for("stationhead.snapshot.analysis");
    __name(skippedSnapshotPersistence, "skippedSnapshotPersistence");
    __name(resolveIngestResult, "resolveIngestResult");
    __name(deferPersistence, "deferPersistence");
    __name(optimizedIngest, "optimizedIngest");
    __name(ingest, "ingest");
  }
});

// src/minute-facts-normalize.js
function reportedStreamCount3(value) {
  const parsed = integerOrNull(value);
  return parsed != null && parsed >= 0 ? parsed : null;
}
function minuteBucket(timestamp2) {
  return Math.floor(Number(timestamp2) / MINUTE_MS) * MINUTE_MS;
}
function timestampMs(value) {
  const parsed = finiteNumber(value);
  if (parsed == null) return null;
  return Math.abs(parsed) < 1e11 ? Math.trunc(parsed * 1e3) : Math.trunc(parsed);
}
function normalizedHandle(value) {
  return text(value)?.toLowerCase() || null;
}
function normalizedIsrc2(value) {
  return text(value)?.toUpperCase() || null;
}
function uniqueAliases(aliases) {
  const seen = /* @__PURE__ */ new Set();
  return aliases.filter((alias) => {
    if (!alias?.type || !alias?.value) return false;
    const key = `${alias.type}:${alias.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
async function sha256(value) {
  const input = new TextEncoder().encode(value);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  let hash = 2166136261;
  for (const byte of input) hash = Math.imul(hash ^ byte, 16777619);
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
function queueStructurePayload(queue) {
  return {
    queue_id: integerOrNull(queue?.queue_id),
    start_time: timestampMs(queue?.start_time),
    tracks: (Array.isArray(queue?.tracks) ? queue.tracks : []).map((track, fallbackPosition) => ({
      position: integerOrNull(track?.position) ?? fallbackPosition,
      queue_track_id: integerOrNull(track?.queue_track_id),
      stationhead_track_id: integerOrNull(track?.stationhead_track_id),
      isrc: normalizedIsrc2(track?.isrc),
      spotify_id: text(track?.spotify_id),
      deezer_id: text(track?.deezer_id),
      duration_ms: integerOrNull(track?.duration_ms)
    })).sort((left, right) => left.position - right.position)
  };
}
async function queueStructuralHash(queue, payload = null) {
  return sha256(JSON.stringify(payload ?? queueStructurePayload(queue)));
}
function scheduleQueueTracks(tracks) {
  let offset = 0;
  let scheduleValid = true;
  return tracks.map((track) => {
    const duration = integerOrNull(track.duration_ms);
    const validItem = scheduleValid && duration != null && duration > 0;
    const scheduled = { ...track, playbackOffset: scheduleValid ? offset : null, scheduleValid: validItem };
    if (validItem) offset += duration;
    else scheduleValid = false;
    return scheduled;
  });
}
function queueRevisionItemStatement(db, revisionId, track, biteCount, { updateBite = false } = {}) {
  const revisionExpression = revisionId && typeof revisionId === "object" ? revisionId.sql : "?";
  const revisionBindings = revisionId && typeof revisionId === "object" ? revisionId.bindings : [revisionId];
  return db.prepare(`INSERT INTO sh_queue_revision_items(
      revision_id,position,track_id,queue_track_id,stationhead_track_id,isrc,spotify_id,
      deezer_id,duration_ms,playback_offset_ms,schedule_valid,bite_count
    ) VALUES(${revisionExpression},?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(revision_id,position) DO UPDATE SET
      track_id=excluded.track_id,queue_track_id=excluded.queue_track_id,
      stationhead_track_id=excluded.stationhead_track_id,isrc=excluded.isrc,
      spotify_id=excluded.spotify_id,deezer_id=excluded.deezer_id,
      duration_ms=excluded.duration_ms,playback_offset_ms=excluded.playback_offset_ms,
      schedule_valid=excluded.schedule_valid${updateBite ? ",bite_count=excluded.bite_count" : ""}
    WHERE track_id IS NOT excluded.track_id
      OR queue_track_id IS NOT excluded.queue_track_id
      OR stationhead_track_id IS NOT excluded.stationhead_track_id
      OR isrc IS NOT excluded.isrc
      OR spotify_id IS NOT excluded.spotify_id
      OR deezer_id IS NOT excluded.deezer_id
      OR duration_ms IS NOT excluded.duration_ms
      OR playback_offset_ms IS NOT excluded.playback_offset_ms
      OR schedule_valid IS NOT excluded.schedule_valid${updateBite ? "\n      OR bite_count IS NOT excluded.bite_count" : ""}`).bind(
    ...revisionBindings,
    track.position,
    track.trackId,
    track.queue_track_id,
    track.stationhead_track_id,
    track.isrc,
    track.spotify_id,
    track.deezer_id,
    track.duration_ms,
    track.playbackOffset,
    track.scheduleValid ? 1 : 0,
    biteCount
  );
}
function qualityScore(flags) {
  let score = 1;
  if (flags & FACT_QUALITY_FLAGS.QUEUE_MISSING) score -= 0.2;
  if (flags & FACT_QUALITY_FLAGS.TRACK_UNKNOWN) score -= 0.3;
  if (flags & FACT_QUALITY_FLAGS.COMMENTS_DEGRADED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.STREAM_REJECTED) score -= 0.1;
  if (flags & FACT_QUALITY_FLAGS.DELAYED_PAYLOAD) score -= 0.1;
  return Math.max(0, Number(score.toFixed(2)));
}
function scoreCode(value, fallback = null) {
  const parsed = finiteNumber(value);
  if (parsed == null) return fallback;
  return Math.max(0, Math.min(100, Math.round(parsed * 100)));
}
function minuteFactCollectorCode(value) {
  return MINUTE_FACT_COLLECTOR_CODES[text(value)] ?? 0;
}
async function ensureMinuteFactCollectorCode(db, value) {
  const collectorId = text(value) || "cloudflare-worker";
  const knownCode = minuteFactCollectorCode(collectorId);
  if (knownCode) return knownCode;
  await db.prepare(`INSERT OR IGNORE INTO sh_minute_fact_collectors(collector_id)
    VALUES(?)`).bind(collectorId).run();
  const row = await db.prepare(`SELECT collector_code FROM sh_minute_fact_collectors
    WHERE collector_id=? LIMIT 1`).bind(collectorId).first();
  return integerOrNull(row?.collector_code) || 0;
}
function contextPresent(fact) {
  return fact.queue_revision_id != null || Number(fact.queue_available || 0) !== 0 || fact.queue_position != null || fact.broadcast_session_id == null;
}
function compactScoreCode(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function minuteFactContextDeleteStatement(db, fact) {
  return db.prepare(`DELETE FROM sh_minute_fact_context_v2
    WHERE fact_id=(
      SELECT f.id FROM sh_minute_facts f
      WHERE f.channel_id=? AND f.minute_at=?
        AND (${WINNER_CONDITION})
    )
    AND ?=0`).bind(
    fact.channel_id,
    fact.minute_at,
    fact.source_priority,
    fact.source_priority,
    compactScoreCode(fact),
    fact.source_priority,
    compactScoreCode(fact),
    fact.observed_at,
    contextPresent(fact) ? 1 : 0
  );
}
var FACT_QUALITY_FLAGS, MINUTE_FACT_COLLECTOR_CODES, WINNER_CONDITION;
var init_minute_facts_normalize = __esm({
  "src/minute-facts-normalize.js"() {
    init_shared_utils();
    __name(reportedStreamCount3, "reportedStreamCount");
    __name(minuteBucket, "minuteBucket");
    __name(timestampMs, "timestampMs");
    __name(normalizedHandle, "normalizedHandle");
    __name(normalizedIsrc2, "normalizedIsrc");
    __name(uniqueAliases, "uniqueAliases");
    __name(sha256, "sha256");
    __name(queueStructurePayload, "queueStructurePayload");
    __name(queueStructuralHash, "queueStructuralHash");
    __name(scheduleQueueTracks, "scheduleQueueTracks");
    __name(queueRevisionItemStatement, "queueRevisionItemStatement");
    FACT_QUALITY_FLAGS = Object.freeze({
      QUEUE_MISSING: 2,
      TRACK_UNKNOWN: 8,
      TRACK_INFERRED: 16,
      COMMENTS_DEGRADED: 32,
      STREAM_REJECTED: 64,
      DELAYED_PAYLOAD: 128,
      OFFLINE: 256,
      PAUSED: 512,
      LEGACY_QUALITY_REDUCED: 1024
    });
    __name(qualityScore, "qualityScore");
    __name(scoreCode, "scoreCode");
    MINUTE_FACT_COLLECTOR_CODES = Object.freeze({
      "cloudflare-worker": 1,
      "cloudflare-worker:rebuild": 2,
      "legacy-migration": 3
    });
    __name(minuteFactCollectorCode, "minuteFactCollectorCode");
    __name(ensureMinuteFactCollectorCode, "ensureMinuteFactCollectorCode");
    WINNER_CONDITION = `
  ? > f.source_priority
  OR (? = f.source_priority AND ? > f.quality_score_code)
  OR (? = f.source_priority AND ? = f.quality_score_code AND ? >= f.observed_at)`;
    __name(contextPresent, "contextPresent");
    __name(compactScoreCode, "compactScoreCode");
    __name(minuteFactContextDeleteStatement, "minuteFactContextDeleteStatement");
  }
});

// src/minute-facts-queue-cache.js
function sameInteger(value, expected) {
  return value === expected || integerOrNull(value) === expected;
}
function sameTimestamp(value, expected) {
  return value === expected || timestampMs(value) === expected;
}
function sameText(value, expected) {
  return value === expected || text(value) === expected;
}
function sameIsrc(value, expected) {
  return value === expected || normalizedIsrc2(value) === expected;
}
function queueMatchesPayload(queue, payload) {
  if (!sameInteger(queue?.queue_id, payload.queue_id) || !sameTimestamp(queue?.start_time, payload.start_time)) {
    return false;
  }
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  if (tracks.length !== payload.tracks.length) return false;
  for (let index = 0; index < tracks.length; index += 1) {
    const track = tracks[index];
    const expected = payload.tracks[index];
    const position = integerOrNull(track?.position) ?? index;
    if (position !== expected.position || !sameInteger(track?.queue_track_id, expected.queue_track_id) || !sameInteger(track?.stationhead_track_id, expected.stationhead_track_id) || !sameIsrc(track?.isrc, expected.isrc) || !sameText(track?.spotify_id, expected.spotify_id) || !sameText(track?.deezer_id, expected.deezer_id) || !sameInteger(track?.duration_ms, expected.duration_ms)) {
      return false;
    }
  }
  return true;
}
function cacheKey2(queue) {
  return `${integerOrNull(queue?.queue_id) ?? "null"}:${timestampMs(queue?.start_time) ?? "null"}`;
}
function remember(key, entry) {
  if (!queueStructureCache.has(key) && queueStructureCache.size >= QUEUE_STRUCTURE_CACHE_LIMIT) {
    const oldest = queueStructureCache.keys().next().value;
    if (oldest !== void 0) queueStructureCache.delete(oldest);
  }
  queueStructureCache.delete(key);
  queueStructureCache.set(key, entry);
  payloadEntries.set(entry.payload, entry);
}
function queueStructurePayload2(queue) {
  const key = cacheKey2(queue);
  const cached = queueStructureCache.get(key);
  if (cached && queueMatchesPayload(queue, cached.payload)) {
    queueStructureCache.delete(key);
    queueStructureCache.set(key, cached);
    return cached.payload;
  }
  const payload = queueStructurePayload(queue);
  remember(key, { payload, hash: null });
  return payload;
}
async function queueStructuralHash2(queue, payload = null) {
  const sourceHash = text(queue?.source_structural_hash);
  if (sourceHash) return sourceHash;
  const normalized = payload ?? queueStructurePayload2(queue);
  const entry = payloadEntries.get(normalized);
  if (entry?.hash) return entry.hash;
  const hash = await queueStructuralHash(queue, normalized);
  if (entry) entry.hash = hash;
  return hash;
}
var QUEUE_STRUCTURE_CACHE_LIMIT, queueStructureCache, payloadEntries;
var init_minute_facts_queue_cache = __esm({
  "src/minute-facts-queue-cache.js"() {
    init_minute_facts_normalize();
    QUEUE_STRUCTURE_CACHE_LIMIT = 16;
    queueStructureCache = /* @__PURE__ */ new Map();
    payloadEntries = /* @__PURE__ */ new WeakMap();
    __name(sameInteger, "sameInteger");
    __name(sameTimestamp, "sameTimestamp");
    __name(sameText, "sameText");
    __name(sameIsrc, "sameIsrc");
    __name(queueMatchesPayload, "queueMatchesPayload");
    __name(cacheKey2, "cacheKey");
    __name(remember, "remember");
    __name(queueStructurePayload2, "queueStructurePayload");
    __name(queueStructuralHash2, "queueStructuralHash");
  }
});

// src/minute-facts-daily-state.js
function compactScoreCode2(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function totalMemberDailyChangeStatement(db, fact) {
  const count2 = integerOrNull(fact.total_member_count);
  if (count2 == null || count2 < 0) return db.prepare("SELECT 1 WHERE 0");
  const observedAt = integerOrNull(fact.observed_at);
  const dayAt = Math.floor(observedAt / 864e5) * 864e5;
  const rawHostId = integerOrNull(fact.host_id);
  const hostId = rawHostId != null && rawHostId > 0 ? rawHostId : null;
  const hostKey = hostId ?? 0;
  return db.prepare(`INSERT INTO sh_total_member_daily(
      channel_id,day_at,host_key,host_id,first_observed_at,last_observed_at,
      first_total_member_count,last_total_member_count,min_total_member_count,
      max_total_member_count,source_code,source_priority,quality_score_code
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(channel_id,day_at,host_key) DO UPDATE SET
      first_observed_at=MIN(sh_total_member_daily.first_observed_at,excluded.first_observed_at),
      first_total_member_count=CASE WHEN excluded.first_observed_at<sh_total_member_daily.first_observed_at
        THEN excluded.first_total_member_count ELSE sh_total_member_daily.first_total_member_count END,
      last_observed_at=MAX(sh_total_member_daily.last_observed_at,excluded.last_observed_at),
      last_total_member_count=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.last_total_member_count ELSE sh_total_member_daily.last_total_member_count END,
      min_total_member_count=MIN(sh_total_member_daily.min_total_member_count,excluded.min_total_member_count),
      max_total_member_count=MAX(sh_total_member_daily.max_total_member_count,excluded.max_total_member_count),
      source_code=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.source_code ELSE sh_total_member_daily.source_code END,
      source_priority=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.source_priority ELSE sh_total_member_daily.source_priority END,
      quality_score_code=CASE WHEN excluded.last_observed_at>=sh_total_member_daily.last_observed_at
        THEN excluded.quality_score_code ELSE sh_total_member_daily.quality_score_code END
    WHERE excluded.first_observed_at<sh_total_member_daily.first_observed_at
      OR excluded.min_total_member_count<sh_total_member_daily.min_total_member_count
      OR excluded.max_total_member_count>sh_total_member_daily.max_total_member_count
      OR (excluded.last_observed_at>=sh_total_member_daily.last_observed_at AND (
        excluded.last_total_member_count IS NOT sh_total_member_daily.last_total_member_count
        OR excluded.source_priority>sh_total_member_daily.source_priority
        OR (excluded.source_priority=sh_total_member_daily.source_priority
          AND excluded.quality_score_code>sh_total_member_daily.quality_score_code)
      ))`).bind(
    fact.channel_id,
    dayAt,
    hostKey,
    hostId,
    observedAt,
    observedAt,
    count2,
    count2,
    count2,
    count2,
    fact.source_code,
    fact.source_priority,
    compactScoreCode2(fact)
  );
}
var init_minute_facts_daily_state = __esm({
  "src/minute-facts-daily-state.js"() {
    init_minute_facts_normalize();
    __name(compactScoreCode2, "compactScoreCode");
    __name(totalMemberDailyChangeStatement, "totalMemberDailyChangeStatement");
  }
});

// src/minute-facts-write-guards.js
function compactFactValues(fact) {
  const collectorCode = integerOrNull(fact.collector_code) ?? minuteFactCollectorCode(fact.collector_id);
  const trackConfidenceCode = integerOrNull(fact.track_confidence_code) ?? scoreCode(fact.track_confidence, 0);
  const qualityScoreCode = integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
  return {
    values: [
      fact.channel_id,
      fact.minute_at,
      fact.observed_at,
      fact.received_at,
      fact.source_code,
      fact.source_priority,
      fact.source_record_id,
      collectorCode,
      fact.broadcast_session_id,
      fact.is_broadcasting,
      fact.listener_count,
      fact.online_member_count,
      fact.store_total_member_count ? fact.total_member_count : null,
      fact.guest_count,
      fact.reported_total_listens,
      fact.reported_current_stream_count,
      fact.is_paused,
      fact.track_detection_code,
      trackConfidenceCode,
      fact.schedule_valid,
      fact.comment_count,
      fact.comment_total,
      fact.comments_degraded,
      qualityScoreCode,
      fact.quality_flags
    ],
    qualityScoreCode
  };
}
function guardedMinuteFactStatement(db, fact) {
  const { values } = compactFactValues(fact);
  const assignments = FACT_COLUMNS.slice(1).map((column) => `${column}=excluded.${column}`).join(",");
  const placeholders4 = FACT_COLUMNS.map(() => "?").join(",");
  const changed = FACT_CHANGE_COLUMNS.map((column) => `excluded.${column} IS NOT sh_minute_facts.${column}`).join("\n          OR ");
  return db.prepare(`INSERT INTO sh_minute_facts(${FACT_COLUMNS.join(",")}) VALUES(${placeholders4})
    ON CONFLICT(channel_id,minute_at) DO UPDATE SET ${assignments}
    WHERE excluded.source_priority>sh_minute_facts.source_priority
      OR (excluded.source_priority=sh_minute_facts.source_priority
        AND excluded.quality_score_code>sh_minute_facts.quality_score_code)
      OR (excluded.source_priority=sh_minute_facts.source_priority
        AND excluded.quality_score_code=sh_minute_facts.quality_score_code
        AND excluded.observed_at>=sh_minute_facts.observed_at
        AND (${changed}))`).bind(...values);
}
function minuteFactContextPresent(fact) {
  const hasQueueContext = fact.queue_revision_id != null || Number(fact.queue_available || 0) !== 0 || fact.queue_position != null;
  const hasSessionOverrideSource = fact.broadcast_session_id == null && (fact.station_id != null || fact.host_id != null || fact.broadcast_start_time != null);
  return hasQueueContext || hasSessionOverrideSource;
}
function compactScoreCode3(fact) {
  return integerOrNull(fact.quality_score_code) ?? scoreCode(fact.quality_score, 100);
}
function guardedMinuteFactContextUpsertStatement(db, fact) {
  const values = [
    fact.station_id,
    fact.station_id,
    fact.host_id,
    fact.host_id,
    fact.broadcast_start_time,
    fact.broadcast_start_time,
    fact.queue_revision_id,
    fact.queue_available,
    fact.queue_position
  ];
  const changed = CONTEXT_COLUMNS.map((column) => `excluded.${column} IS NOT sh_minute_fact_context_v2.${column}`).join("\n        OR ");
  return db.prepare(`INSERT INTO sh_minute_fact_context_v2(
      fact_id,station_id_override,host_id_override,broadcast_start_time_override,
      queue_revision_id,queue_available,queue_position
    )
    SELECT f.id,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT station_id FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT host_id FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      CASE WHEN f.broadcast_session_id IS NULL OR ? IS NOT
        (SELECT broadcast_start_time FROM sh_broadcast_sessions s WHERE s.id=f.broadcast_session_id)
        THEN ? END,
      ?,?,?
    FROM sh_minute_facts f
    WHERE f.channel_id=? AND f.minute_at=?
      AND (${WINNER_CONDITION2})
      AND (?=1)
    ON CONFLICT(fact_id) DO UPDATE SET
      ${CONTEXT_COLUMNS.map((column) => `${column}=excluded.${column}`).join(",")}
    WHERE ${changed}`).bind(
    ...values,
    fact.channel_id,
    fact.minute_at,
    fact.source_priority,
    fact.source_priority,
    compactScoreCode3(fact),
    fact.source_priority,
    compactScoreCode3(fact),
    fact.observed_at,
    minuteFactContextPresent(fact) ? 1 : 0
  );
}
var FACT_COLUMNS, FACT_CHANGE_COLUMNS, CONTEXT_COLUMNS, WINNER_CONDITION2;
var init_minute_facts_write_guards = __esm({
  "src/minute-facts-write-guards.js"() {
    init_minute_facts_normalize();
    FACT_COLUMNS = [
      "channel_id",
      "minute_at",
      "observed_at",
      "received_at",
      "source_code",
      "source_priority",
      "source_record_id",
      "collector_code",
      "broadcast_session_id",
      "is_broadcasting",
      "listener_count",
      "online_member_count",
      "total_member_count",
      "guest_count",
      "reported_total_listens",
      "reported_current_stream_count",
      "is_paused",
      "track_detection_code",
      "track_confidence_code",
      "schedule_valid",
      "comment_count",
      "comment_total",
      "comments_degraded",
      "quality_score_code",
      "quality_flags"
    ];
    FACT_CHANGE_COLUMNS = FACT_COLUMNS.filter((column) => ![
      "channel_id",
      "minute_at",
      "observed_at",
      "received_at",
      "source_priority",
      "quality_score_code"
    ].includes(column));
    __name(compactFactValues, "compactFactValues");
    __name(guardedMinuteFactStatement, "guardedMinuteFactStatement");
    CONTEXT_COLUMNS = [
      "queue_revision_id",
      "queue_available",
      "queue_position"
    ];
    WINNER_CONDITION2 = `
  ? > f.source_priority
  OR (? = f.source_priority AND ? > f.quality_score_code)
  OR (? = f.source_priority AND ? = f.quality_score_code AND ? >= f.observed_at)`;
    __name(minuteFactContextPresent, "minuteFactContextPresent");
    __name(compactScoreCode3, "compactScoreCode");
    __name(guardedMinuteFactContextUpsertStatement, "guardedMinuteFactContextUpsertStatement");
  }
});

// src/minute-facts-statement-plan.js
function totalMemberDailyDue(fact) {
  const count2 = Number(fact?.total_member_count);
  if (!Number.isFinite(count2) || count2 < 0) return false;
  if (Number(fact?.source_code) !== 1) return true;
  const minuteAt2 = Number(fact?.minute_at);
  const observedAt = Number(fact?.observed_at);
  const channelId = Number(fact?.channel_id);
  if (!Number.isFinite(minuteAt2) || !Number.isFinite(observedAt) || !Number.isFinite(channelId)) {
    return true;
  }
  const dayAt = Math.floor(observedAt / 864e5) * 864e5;
  const hostId = Number.isFinite(Number(fact?.host_id)) && Number(fact.host_id) > 0 ? Number(fact.host_id) : 0;
  const key = `${channelId}:${dayAt}:${hostId}`;
  const cachedMember = totalMemberHotCache.get(key);
  const changed = !cachedMember || cachedMember.count !== count2;
  totalMemberHotCache.set(key, { count: count2, minuteAt: minuteAt2 });
  if (totalMemberHotCache.size > TOTAL_MEMBER_HOT_CACHE_MAX) {
    const oldest = totalMemberHotCache.keys().next().value;
    if (oldest !== void 0) totalMemberHotCache.delete(oldest);
  }
  const lateRepair = observedAt - minuteAt2 >= LATE_REPAIR_MS;
  return changed || lateRepair;
}
function minuteFactStatements(db, fact) {
  const statements = [guardedMinuteFactStatement(db, fact)];
  if (totalMemberDailyDue(fact)) {
    statements.push(totalMemberDailyChangeStatement(db, fact));
  }
  statements.push(
    minuteFactContextPresent(fact) ? guardedMinuteFactContextUpsertStatement(db, fact) : minuteFactContextDeleteStatement(db, fact)
  );
  return statements;
}
var LATE_REPAIR_MS, TOTAL_MEMBER_HOT_CACHE_MAX, totalMemberHotCache;
var init_minute_facts_statement_plan = __esm({
  "src/minute-facts-statement-plan.js"() {
    init_minute_facts_normalize();
    init_minute_facts_daily_state();
    init_minute_facts_write_guards();
    LATE_REPAIR_MS = 5 * 6e4;
    TOTAL_MEMBER_HOT_CACHE_MAX = 128;
    totalMemberHotCache = /* @__PURE__ */ new Map();
    __name(totalMemberDailyDue, "totalMemberDailyDue");
    __name(minuteFactStatements, "minuteFactStatements");
  }
});

// src/minute-facts-legacy-resolve.js
async function findExistingHost(db, aliases) {
  const requested = aliases.map((_, index) => `(?,?,${index})`).join(",");
  return db.prepare(`WITH requested(alias_type,alias_value,priority) AS (
      VALUES ${requested}
    ), known AS MATERIALIZED (
      SELECT alias.host_id,alias.last_seen_at,requested.priority
      FROM requested
      JOIN sh_host_aliases AS alias
        ON alias.alias_type=requested.alias_type AND alias.alias_value=requested.alias_value
    )
    SELECT id,stationhead_account_id,current_handle,last_seen_at,
      (SELECT COUNT(*) FROM known) AS alias_count,
      (SELECT MIN(last_seen_at) FROM known) AS alias_last_seen_at
    FROM sh_hosts WHERE id=(
      SELECT host_id FROM known ORDER BY priority LIMIT 1
    ) LIMIT 1`).bind(...aliases.flatMap((alias) => [alias.type, alias.value])).first();
}
function hostCheckpointDue(existing, accountId, handle, observedAt) {
  if (!existing?.id) return false;
  if (existing.stationhead_account_id == null && accountId != null) return true;
  if (handle != null && String(existing.current_handle ?? "") !== String(handle)) return true;
  return Number(observedAt) - Number(existing.last_seen_at || 0) >= SESSION_HEARTBEAT_MS;
}
async function checkpointExistingHost(db, existing, accountId, handle, observedAt) {
  const hostId = Number(existing?.id);
  if (!Number.isFinite(hostId) || !hostCheckpointDue(existing, accountId, handle, observedAt)) {
    return hostId;
  }
  const row = await db.prepare(`UPDATE sh_hosts SET
      stationhead_account_id=COALESCE(stationhead_account_id,?),
      current_handle=COALESCE(?,current_handle),
      last_seen_at=MAX(last_seen_at,?)
    WHERE id=? AND (
      (stationhead_account_id IS NULL AND ? IS NOT NULL)
      OR (? IS NOT NULL AND current_handle IS NOT ?)
      OR ?-COALESCE(last_seen_at,0)>=?
    )
    RETURNING id`).bind(
    accountId,
    handle,
    observedAt,
    hostId,
    accountId,
    handle,
    handle,
    observedAt,
    SESSION_HEARTBEAT_MS
  ).first();
  return Number(row?.id ?? hostId);
}
async function upsertHostAliases(db, hostId, aliases, observedAt) {
  const values = aliases.map(() => "(?,?,?,?,?)").join(",");
  const binds = aliases.flatMap((alias) => [
    alias.type,
    alias.value,
    hostId,
    observedAt,
    observedAt
  ]);
  await db.prepare(`INSERT INTO sh_host_aliases(
      alias_type,alias_value,host_id,first_seen_at,last_seen_at
    ) VALUES ${values}
    ON CONFLICT(alias_type,alias_value) DO UPDATE SET
      last_seen_at=MAX(sh_host_aliases.last_seen_at,excluded.last_seen_at)`).bind(...binds).run();
}
async function resolveHost(db, source = {}, observedAt = Date.now()) {
  const accountId = integerOrNull(source.accountId ?? source.host_account_id);
  const handle = text(source.handle ?? source.host_handle);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_host_id);
  const aliases = uniqueAliases([
    accountId == null ? null : { type: "stationhead_account_id", value: String(accountId) },
    legacyId == null ? null : { type: "legacy_host_id", value: String(legacyId) },
    normalizedHandle(handle) ? { type: "handle", value: normalizedHandle(handle) } : null
  ]);
  if (!aliases.length) return null;
  const existing = await findExistingHost(db, aliases);
  let hostId = await checkpointExistingHost(db, existing, accountId, handle, observedAt);
  const canonicalKey = `${aliases[0].type}:${aliases[0].value}`;
  if (!Number.isFinite(hostId)) {
    await db.prepare(`INSERT OR IGNORE INTO sh_hosts(
      canonical_key,stationhead_account_id,current_handle,first_seen_at,last_seen_at
    ) VALUES(?,?,?,?,?)`).bind(canonicalKey, accountId, handle, observedAt, observedAt).run();
    const row = await db.prepare(`SELECT id,stationhead_account_id,current_handle,last_seen_at
      FROM sh_hosts WHERE canonical_key=? LIMIT 1`).bind(canonicalKey).first();
    hostId = await checkpointExistingHost(db, row, accountId, handle, observedAt);
  }
  if (!Number.isFinite(hostId)) return null;
  const aliasesFresh = Number(existing?.alias_count) === aliases.length && existing?.alias_last_seen_at != null && Number(observedAt) - Number(existing.alias_last_seen_at) < SESSION_HEARTBEAT_MS;
  if (!aliasesFresh || hostCheckpointDue(existing, accountId, handle, observedAt)) {
    await upsertHostAliases(db, hostId, aliases, observedAt);
  }
  return hostId;
}
async function activeSession(db, channelId) {
  return db.prepare(`SELECT * FROM sh_broadcast_sessions
    WHERE channel_id=? AND status='active' AND source='live_collector'
    ORDER BY last_observed_at DESC,id DESC LIMIT 1`).bind(channelId).first();
}
function sessionFieldCompatible(stored, incoming) {
  return incoming == null || stored == null || Number(stored) === Number(incoming);
}
function compatibleLiveSession(active, input) {
  if (!active?.id) return false;
  const lastObservedAt = Number(active.last_observed_at || 0);
  if (Number(input.observedAt) - lastObservedAt > SESSION_GAP_MS) return false;
  return sessionFieldCompatible(active.station_id, input.stationId) && sessionFieldCompatible(active.host_id, input.hostId) && sessionFieldCompatible(active.broadcast_start_time, input.broadcastStart);
}
function liveSessionCheckpointDue(active, input) {
  if (!active?.id) return false;
  if (active.station_id == null && input.stationId != null || active.host_id == null && input.hostId != null || active.broadcast_start_time == null && input.broadcastStart != null) {
    return true;
  }
  return Number(input.observedAt) - Number(active.last_observed_at || 0) >= SESSION_HEARTBEAT_MS;
}
async function checkpointLiveSession(db, active, input) {
  return db.prepare(`UPDATE sh_broadcast_sessions SET
      station_id=COALESCE(station_id,?),host_id=COALESCE(host_id,?),
      broadcast_start_time=COALESCE(broadcast_start_time,?),
      last_observed_at=MAX(last_observed_at,?)
    WHERE id=? AND status='active' AND source='live_collector'
    RETURNING id`).bind(
    input.stationId,
    input.hostId,
    input.broadcastStart,
    input.observedAt,
    active.id
  ).first();
}
async function endSession(db, sessionId, observedAt) {
  if (sessionId == null) return;
  await db.prepare(`UPDATE sh_broadcast_sessions SET
      last_observed_at=MAX(last_observed_at,?),ended_at=COALESCE(ended_at,?),status='ended'
    WHERE id=?`).bind(observedAt, observedAt, sessionId).run();
}
async function resolveLiveSession(db, input) {
  const channelId = integerOrNull(input.channelId);
  if (channelId == null) throw new Error("minute facts require channel_id");
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const broadcasting = booleanCode(input.isBroadcasting);
  const stationId = integerOrNull(input.stationId);
  const hostId = integerOrNull(input.hostId);
  const broadcastStart = timestampMs(input.broadcastStartTime);
  const identity2 = {
    channelId,
    stationId,
    hostId,
    broadcastStart,
    observedAt
  };
  const active = await activeSession(db, channelId);
  if (broadcasting !== 0 && compatibleLiveSession(active, identity2)) {
    if (liveSessionCheckpointDue(active, identity2)) {
      const checkpointed = await checkpointLiveSession(db, active, identity2);
      if (checkpointed?.id != null) return Number(checkpointed.id);
    } else {
      return Number(active.id);
    }
  }
  if (broadcasting === 0) {
    await endSession(db, active?.id, observedAt);
    return null;
  }
  await endSession(db, active?.id, observedAt);
  const sessionKey = `live:${channelId}:${broadcastStart ?? observedAt}:${hostId ?? 0}:${stationId ?? 0}`;
  await db.prepare(`INSERT OR IGNORE INTO sh_broadcast_sessions(
      session_key,channel_id,station_id,host_id,broadcast_start_time,
      first_observed_at,last_observed_at,ended_at,status,source
    ) VALUES(?,?,?,?,?,?,?,NULL,'active','live_collector')`).bind(
    sessionKey,
    channelId,
    stationId,
    hostId,
    broadcastStart,
    observedAt,
    observedAt
  ).run();
  const row = await db.prepare("SELECT id FROM sh_broadcast_sessions WHERE session_key=?").bind(sessionKey).first();
  return row?.id == null ? null : Number(row.id);
}
var SESSION_GAP_MS, SESSION_HEARTBEAT_MS;
var init_minute_facts_legacy_resolve = __esm({
  "src/minute-facts-legacy-resolve.js"() {
    init_minute_facts_normalize();
    SESSION_GAP_MS = 6 * 60 * 6e4;
    SESSION_HEARTBEAT_MS = 20 * 6e4;
    __name(findExistingHost, "findExistingHost");
    __name(hostCheckpointDue, "hostCheckpointDue");
    __name(checkpointExistingHost, "checkpointExistingHost");
    __name(upsertHostAliases, "upsertHostAliases");
    __name(resolveHost, "resolveHost");
    __name(activeSession, "activeSession");
    __name(sessionFieldCompatible, "sessionFieldCompatible");
    __name(compatibleLiveSession, "compatibleLiveSession");
    __name(liveSessionCheckpointDue, "liveSessionCheckpointDue");
    __name(checkpointLiveSession, "checkpointLiveSession");
    __name(endSession, "endSession");
    __name(resolveLiveSession, "resolveLiveSession");
  }
});

// src/minute-facts-store.js
async function upsertMinuteFact(db, fact) {
  const collectorCode = fact.collector_code == null ? await ensureMinuteFactCollectorCode(db, fact.collector_id) : fact.collector_code;
  return db.batch(minuteFactStatements(db, { ...fact, collector_code: collectorCode }));
}
var MINUTE_FACT_SOURCES, MINUTE_FACT_SOURCE_CODES, TRACK_DETECTION_METHODS, TRACK_DETECTION_METHOD_CODES;
var init_minute_facts_store = __esm({
  "src/minute-facts-store.js"() {
    init_minute_facts_normalize();
    init_minute_facts_queue_cache();
    init_minute_facts_statement_plan();
    init_minute_facts_legacy_resolve();
    MINUTE_FACT_SOURCES = Object.freeze({
      1: "live_collector",
      2: "live_reconstructed",
      3: "legacy_normalized",
      4: "legacy_raw"
    });
    MINUTE_FACT_SOURCE_CODES = Object.freeze(
      Object.fromEntries(Object.entries(MINUTE_FACT_SOURCES).map(([code, name]) => [name, Number(code)]))
    );
    TRACK_DETECTION_METHODS = Object.freeze({
      0: "unknown",
      1: "queue_inferred",
      2: "queue_reconstructed"
    });
    TRACK_DETECTION_METHOD_CODES = Object.freeze(
      Object.fromEntries(Object.entries(TRACK_DETECTION_METHODS).map(([code, name]) => [name, Number(code)]))
    );
    __name(upsertMinuteFact, "upsertMinuteFact");
  }
});

// src/minute-facts-inbox.js
var minute_facts_inbox_exports = {};
__export(minute_facts_inbox_exports, {
  CLAIM_MINUTE_FACT_JOBS_SQL: () => CLAIM_MINUTE_FACT_JOBS_SQL,
  COMPLETE_MINUTE_FACT_JOB_SQL: () => COMPLETE_MINUTE_FACT_JOB_SQL,
  FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL: () => FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL,
  MINUTE_FACT_INBOX_STATS_COMPAT_SQL: () => MINUTE_FACT_INBOX_STATS_COMPAT_SQL,
  MINUTE_FACT_INBOX_STATS_SQL: () => MINUTE_FACT_INBOX_STATS_SQL,
  RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL: () => RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL,
  REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL: () => REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL,
  claimMinuteFactJobs: () => claimMinuteFactJobs,
  completeMinuteFactJob: () => completeMinuteFactJob,
  enqueueMinuteFactJob: () => enqueueMinuteFactJob,
  ensureMinuteFactInboxSchema: () => ensureMinuteFactInboxSchema,
  failMinuteFactJob: () => failMinuteFactJob,
  minuteFactInboxStats: () => minuteFactInboxStats,
  minuteFactJobPayload: () => minuteFactJobPayload,
  recoverStalledMinuteFactJobs: () => recoverStalledMinuteFactJobs,
  releaseMinuteFactJobs: () => releaseMinuteFactJobs,
  requeueDeadMinuteFactJobs: () => requeueDeadMinuteFactJobs
});
function minuteFactJobPayload(input = {}) {
  return {
    payload_version: 1,
    observedAt: integer(input.observedAt) ?? Date.now(),
    snapshot: input.snapshot || {},
    queue: input.queue || null,
    comments: input.comments || {},
    rebuild: input.rebuild || null
  };
}
async function ensureMinuteFactInboxSchema(env) {
  if (!env?.MINUTE_DB) throw new Error("minute fact inbox DB binding is missing");
  return false;
}
async function enqueueMinuteFactJob(env, input = {}, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const payload = minuteFactJobPayload(input);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null) throw new Error("minute fact job requires channel_id");
  const observedAt = integer(payload.observedAt) ?? Date.now();
  const minuteAt2 = minuteBucket(observedAt);
  const now = Date.now();
  const jobKind = text(options.jobKind) ?? (payload.rebuild ? "rebuild" : "live");
  const jobPriority = positiveInteger(options.jobPriority, payload.rebuild ? 20 : 100, 1e3);
  const requeueCompleted = options.requeueCompleted === true ? 1 : 0;
  const forceRepair = options.forceRepair === true ? 1 : 0;
  const result = await env.MINUTE_DB.prepare(`INSERT INTO sh_minute_fact_jobs(
      channel_id,minute_at,observed_at,payload_version,payload_json,payload_clearable,
      job_kind,job_priority,status,attempts,next_attempt_at,lease_until,processed_at,
      last_error,created_at,updated_at
    ) VALUES(?,?,?,?,?,0,?,?,'pending',0,0,NULL,NULL,NULL,?,?)
    ON CONFLICT(channel_id,minute_at) DO UPDATE SET
      observed_at=excluded.observed_at,payload_version=excluded.payload_version,
      payload_json=excluded.payload_json,payload_clearable=0,job_kind=excluded.job_kind,
      job_priority=excluded.job_priority,status='pending',attempts=0,next_attempt_at=0,
      lease_until=NULL,processed_at=NULL,last_error=NULL,updated_at=excluded.updated_at
    WHERE ?=1 AND (
      sh_minute_fact_jobs.status IN ('done','dead')
      OR (?=1 AND sh_minute_fact_jobs.status='pending')
    )`).bind(
    channelId,
    minuteAt2,
    observedAt,
    payload.payload_version,
    JSON.stringify(payload),
    jobKind,
    jobPriority,
    now,
    now,
    requeueCompleted,
    forceRepair
  ).run();
  return {
    enqueued: Number(result?.meta?.changes || 0) > 0,
    channel_id: channelId,
    minute_at: minuteAt2,
    job_kind: jobKind,
    job_priority: jobPriority
  };
}
async function releaseExpiredLeases(env, now) {
  await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status='pending',lease_until=NULL,updated_at=?
    WHERE status='processing' AND COALESCE(lease_until,0)<?`).bind(now, now).run();
}
async function claimMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 1, 20);
  const leaseMs = positiveInteger(options.leaseMs, 6e4, 10 * 6e4);
  await releaseExpiredLeases(env, now);
  const claimed = await env.MINUTE_DB.prepare(CLAIM_MINUTE_FACT_JOBS_SQL).bind(now + leaseMs, now, now, limit).all();
  return claimed.results || [];
}
async function releaseMinuteFactJobs(env, jobIds, options = {}) {
  const ids = (Array.isArray(jobIds) ? jobIds : []).map((id) => integer(id)).filter((id) => id != null);
  if (!ids.length) return { released: 0 };
  const now = integer(options.now) ?? Date.now();
  const placeholders4 = ids.map(() => "?").join(",");
  const result = await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status='pending',attempts=MAX(0,attempts-1),next_attempt_at=0,lease_until=NULL,updated_at=?
    WHERE status='processing' AND id IN (${placeholders4})`).bind(now, ...ids).run();
  return { released: Number(result?.meta?.changes || 0) };
}
async function completeMinuteFactJob(env, jobId, now = Date.now()) {
  return env.MINUTE_DB.prepare(COMPLETE_MINUTE_FACT_JOB_SQL).bind(now, now, jobId).run();
}
async function failMinuteFactJob(env, job, error, options = {}) {
  const now = integer(options.now) ?? Date.now();
  const maxAttempts = positiveInteger(options.maxAttempts, 8, 100);
  const attempts = positiveInteger(job?.attempts, 1, 1e3);
  const terminal = attempts >= maxAttempts;
  const retryDelayMs = positiveInteger(options.retryDelayMs, 6e4, 60 * 6e4);
  const message = sanitizeFailureDetail(error?.message || error).slice(0, 800);
  await env.MINUTE_DB.prepare(`UPDATE sh_minute_fact_jobs SET
      status=?,next_attempt_at=?,lease_until=NULL,last_error=?,updated_at=?
    WHERE id=? AND status='processing'`).bind(
    terminal ? "dead" : "pending",
    terminal ? 0 : now + retryDelayMs,
    message,
    now,
    job.id
  ).run();
  return { terminal, attempts };
}
async function requeueDeadMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const limit = positiveInteger(options.limit, 20, 100);
  const now = integer(options.now) ?? Date.now();
  const result = await env.MINUTE_DB.prepare(REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL).bind(now, limit).all();
  return { requeued: result.results?.length || 0 };
}
async function recoverStalledMinuteFactJobs(env, options = {}) {
  await ensureMinuteFactInboxSchema(env);
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 1e3, 5e3);
  const deadLimit = positiveInteger(options.deadLimit, 100, 1e3);
  const finalized = await env.MINUTE_DB.prepare(FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL).bind(now, now, limit).all();
  const released = await env.MINUTE_DB.prepare(RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL).bind(now, now, limit).all();
  const dead = await requeueDeadMinuteFactJobs(env, { now, limit: deadLimit });
  const stats = await minuteFactInboxStats(env);
  return {
    processed: (finalized.results?.length || 0) + (released.results?.length || 0) + Number(dead.requeued || 0),
    failed: 0,
    finalized_count: finalized.results?.length || 0,
    released_count: released.results?.length || 0,
    requeued_count: Number(dead.requeued || 0),
    ...stats
  };
}
async function minuteFactInboxStats(env) {
  await ensureMinuteFactInboxSchema(env);
  let row;
  try {
    row = await env.MINUTE_DB.prepare(MINUTE_FACT_INBOX_STATS_SQL).first();
  } catch (error) {
    if (!/no such table:\s*sh_minute_fact_pending_age/i.test(String(error?.message || error))) {
      throw error;
    }
    row = await env.MINUTE_DB.prepare(MINUTE_FACT_INBOX_STATS_COMPAT_SQL).first();
  }
  return {
    pending_count: Number(row?.pending_count || 0),
    processing_count: Number(row?.processing_count || 0),
    dead_count: Number(row?.dead_count || 0),
    rebuild_pending_count: Number(row?.rebuild_pending_count || 0),
    live_pending_count: Number(row?.live_pending_count || 0),
    oldest_pending_minute: row?.oldest_pending_minute == null ? null : Number(row.oldest_pending_minute)
  };
}
var REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL, FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL, RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL, COMPLETE_MINUTE_FACT_JOB_SQL, MINUTE_FACT_INBOX_STATS_SQL, MINUTE_FACT_INBOX_STATS_COMPAT_SQL, CLAIM_MINUTE_FACT_JOBS_SQL;
var init_minute_facts_inbox = __esm({
  "src/minute-facts-inbox.js"() {
    init_collector_failure();
    init_minute_facts_store();
    init_shared_utils();
    REQUEUE_DEAD_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='pending',attempts=0,next_attempt_at=0,lease_until=NULL,last_error=NULL,
    payload_clearable=0,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
    WHERE jobs.status='dead'
      AND NOT EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
      AND COALESCE(jobs.last_error,'') NOT LIKE 'invalid minute fact job payload:%'
      AND COALESCE(jobs.last_error,'') NOT LIKE 'unsupported minute fact payload version:%'
    ORDER BY jobs.updated_at ASC,jobs.id ASC LIMIT ?
  ) AND status='dead'
  RETURNING id`;
    FINALIZE_MATERIALIZED_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='done',lease_until=NULL,processed_at=COALESCE(processed_at,?),
    last_error=NULL,payload_clearable=1,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
    WHERE jobs.status IN ('pending','processing','dead')
      AND EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
    ORDER BY jobs.updated_at ASC,jobs.id ASC LIMIT ?
  )
  RETURNING id`;
    RELEASE_EXPIRED_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='pending',next_attempt_at=0,lease_until=NULL,updated_at=?
  WHERE id IN (
    SELECT jobs.id FROM sh_minute_fact_jobs jobs
      INDEXED BY idx_sh_minute_fact_jobs_processing_lease
    WHERE jobs.status='processing' AND COALESCE(jobs.lease_until,0)<?
      AND NOT EXISTS (
        SELECT 1 FROM sh_minute_facts facts
        WHERE facts.channel_id=jobs.channel_id AND facts.minute_at=jobs.minute_at
      )
    ORDER BY jobs.lease_until ASC,jobs.id ASC LIMIT ?
  )
  RETURNING id`;
    COMPLETE_MINUTE_FACT_JOB_SQL = `UPDATE sh_minute_fact_jobs SET
    status='done',lease_until=NULL,processed_at=?,last_error=NULL,
    payload_clearable=0,updated_at=?
  WHERE id=? AND status='processing'`;
    MINUTE_FACT_INBOX_STATS_SQL = `SELECT
    stats.pending_count,stats.processing_count,stats.dead_count,
    stats.rebuild_pending_count,stats.live_pending_count,
    pending_age.oldest_pending_at AS oldest_pending_minute
  FROM sh_minute_fact_inbox_stats stats
  LEFT JOIN sh_minute_fact_pending_age pending_age ON pending_age.id=stats.id
  WHERE stats.id='global'
  LIMIT 1`;
    MINUTE_FACT_INBOX_STATS_COMPAT_SQL = `SELECT
    pending.pending_count,
    processing.processing_count,
    dead.dead_count,
    pending.rebuild_pending_count,
    pending.live_pending_count,
    pending.oldest_pending_minute
  FROM (
    SELECT
      COUNT(*) AS pending_count,
      COUNT(*) FILTER (WHERE job_kind='rebuild') AS rebuild_pending_count,
      COUNT(*) FILTER (WHERE job_kind='live') AS live_pending_count,
      MIN(updated_at) AS oldest_pending_minute
    FROM sh_minute_fact_jobs
    WHERE status='pending'
  ) pending
  CROSS JOIN (
    SELECT COUNT(*) AS processing_count
    FROM sh_minute_fact_jobs
    WHERE status='processing'
  ) processing
  CROSS JOIN (
    SELECT COUNT(*) AS dead_count
    FROM sh_minute_fact_jobs
    WHERE status='dead'
  ) dead`;
    CLAIM_MINUTE_FACT_JOBS_SQL = `UPDATE sh_minute_fact_jobs SET
    status='processing',attempts=attempts+1,lease_until=?,updated_at=?
  WHERE id IN (
    SELECT id FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_pending_ready
    WHERE status='pending' AND next_attempt_at<=?
    ORDER BY next_attempt_at ASC,job_priority DESC,minute_at ASC,id ASC
    LIMIT ?
  )
  RETURNING *`;
    __name(minuteFactJobPayload, "minuteFactJobPayload");
    __name(ensureMinuteFactInboxSchema, "ensureMinuteFactInboxSchema");
    __name(enqueueMinuteFactJob, "enqueueMinuteFactJob");
    __name(releaseExpiredLeases, "releaseExpiredLeases");
    __name(claimMinuteFactJobs, "claimMinuteFactJobs");
    __name(releaseMinuteFactJobs, "releaseMinuteFactJobs");
    __name(completeMinuteFactJob, "completeMinuteFactJob");
    __name(failMinuteFactJob, "failMinuteFactJob");
    __name(requeueDeadMinuteFactJobs, "requeueDeadMinuteFactJobs");
    __name(recoverStalledMinuteFactJobs, "recoverStalledMinuteFactJobs");
    __name(minuteFactInboxStats, "minuteFactInboxStats");
  }
});

// src/minute-facts-source.js
async function loadMinuteCommentFacts() {
  return { commentCount: null, commentTotal: null };
}
var init_minute_facts_source = __esm({
  "src/minute-facts-source.js"() {
    __name(loadMinuteCommentFacts, "loadMinuteCommentFacts");
  }
});

// src/minute-facts-queue.js
var minute_facts_queue_exports = {};
__export(minute_facts_queue_exports, {
  MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES: () => MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES,
  MINUTE_FACT_POINTER_MESSAGE_TYPE: () => MINUTE_FACT_POINTER_MESSAGE_TYPE,
  MINUTE_FACT_POINTER_MESSAGE_VERSION: () => MINUTE_FACT_POINTER_MESSAGE_VERSION,
  MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES: () => MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES,
  MINUTE_FACT_QUEUE_MESSAGE_TYPE: () => MINUTE_FACT_QUEUE_MESSAGE_TYPE,
  MINUTE_FACT_QUEUE_MESSAGE_VERSION: () => MINUTE_FACT_QUEUE_MESSAGE_VERSION,
  consumeMinuteFactBatch: () => consumeMinuteFactBatch,
  flushMinuteFactOutbox: () => flushMinuteFactOutbox,
  handoffMinuteFactJob: () => handoffMinuteFactJob,
  minuteFactPointerMessage: () => minuteFactPointerMessage,
  minuteFactQueueMessage: () => minuteFactQueueMessage,
  minuteFactQueueSourceMessage: () => minuteFactQueueSourceMessage,
  parseMinuteFactPointerMessage: () => parseMinuteFactPointerMessage,
  parseMinuteFactQueueMessage: () => parseMinuteFactQueueMessage,
  sendMinuteFactJob: () => sendMinuteFactJob,
  stageMinuteFactOutboxJob: () => stageMinuteFactOutboxJob
});
function invalidMessage(detail) {
  const error = new Error(`invalid minute fact queue message: ${detail}`);
  error.code = "MINUTE_FACT_QUEUE_INVALID_MESSAGE";
  return error;
}
function pointerPayloadMismatch(detail) {
  const error = new Error(`minute fact pointer payload mismatch: ${detail}`);
  error.code = "MINUTE_FACT_POINTER_MISMATCH";
  return error;
}
function serializedByteLength(serialized) {
  return messageEncoder.encode(serialized).byteLength;
}
function serializedMessageFits(serialized, limit = MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES) {
  if (serialized.length * 3 <= limit) return true;
  return serializedByteLength(serialized) <= limit;
}
function pointerPayloadBucket(env) {
  return env?.MINUTE_FACT_PAYLOAD_R2 || env?.PAGES_RESPONSE_R2 || null;
}
function pointerStorageKey(message) {
  return `queue-payloads/minute-facts/${message.channel_id}/${message.minute_at}/${message.job_id}.json`;
}
function expectedPointerStorageKey(pointer) {
  return `queue-payloads/minute-facts/${pointer.channel_id}/${pointer.minute_at}/${pointer.job_id}.json`;
}
function payloadSizeBucket(bytes) {
  if (bytes < 16 * 1024) return "lt16k";
  if (bytes < 32 * 1024) return "16k-32k";
  if (bytes < 64 * 1024) return "32k-64k";
  if (bytes < 96 * 1024) return "64k-96k";
  return "96k-120k";
}
function isPointerMessage(value) {
  return value?.message_type === MINUTE_FACT_POINTER_MESSAGE_TYPE;
}
async function hydrateMinuteFactComments(env, payload) {
  const stationId = payload?.snapshot?.station_id;
  if (!env?.BUDDIES_DB || stationId == null) return payload;
  try {
    const facts = await loadMinuteCommentFacts(
      env.BUDDIES_DB,
      stationId,
      payload.observedAt,
      payload.comments
    );
    if (facts.commentCount == null && facts.commentTotal == null) return payload;
    return {
      ...payload,
      comments: {
        ...payload.comments || {},
        commentCount: facts.commentCount,
        commentTotal: facts.commentTotal,
        commentTotalKnown: facts.commentTotal != null
      }
    };
  } catch {
    return payload;
  }
}
function compactReadModel(readModel, payload, presentationAlreadyCompact = false) {
  if (!readModel || typeof readModel !== "object") return null;
  const snapshot = objectValue(payload.snapshot);
  const channel = objectValue(readModel.channel);
  const presentation = objectValue(channel?.presentation);
  const compactPresentation = presentationAlreadyCompact ? presentation : snapshot && presentation ? Object.fromEntries(
    Object.entries(presentation).filter(([key]) => !Object.hasOwn(snapshot, key))
  ) : presentation;
  const channelChanged = !presentationAlreadyCompact && presentation && compactPresentation && Object.keys(compactPresentation).length !== Object.keys(presentation).length;
  const queue = objectValue(readModel.queue);
  const queueChanged = queue && payload.queue && Object.hasOwn(queue, "value");
  if (!channelChanged && !queueChanged) return readModel;
  return {
    ...readModel,
    ...channelChanged ? { channel: { ...channel, presentation: compactPresentation } } : {},
    ...queueChanged ? { queue: (({ value, ...rest }) => rest)(queue) } : {}
  };
}
function hydrateReadModel(readModel, payload) {
  if (!readModel || typeof readModel !== "object") return null;
  const snapshot = objectValue(payload.snapshot);
  const channel = objectValue(readModel.channel);
  const presentation = objectValue(channel?.presentation);
  const hydratedPresentation = snapshot && presentation ? { ...snapshot, ...presentation } : presentation;
  const channelChanged = Boolean(snapshot && presentation);
  const queue = objectValue(readModel.queue);
  const queueChanged = Boolean(queue && payload.queue && !Object.hasOwn(queue, "value"));
  if (!channelChanged && !queueChanged) return readModel;
  return {
    ...readModel,
    ...channelChanged ? { channel: { ...channel, presentation: hydratedPresentation } } : {},
    ...queueChanged ? { queue: { ...queue, value: payload.queue } } : {}
  };
}
function minuteFactQueueMessage(input = {}, options = {}) {
  const payload = minuteFactJobPayload(input);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null) throw invalidMessage("channel_id is required");
  const minuteAt2 = minuteBucket(payload.observedAt);
  const jobId = `minute-fact:${channelId}:${minuteAt2}`;
  const message = {
    message_type: MINUTE_FACT_QUEUE_MESSAGE_TYPE,
    message_version: MINUTE_FACT_QUEUE_MESSAGE_VERSION,
    job_id: jobId,
    idempotency_key: jobId,
    channel_id: channelId,
    minute_at: minuteAt2,
    payload,
    read_model: compactReadModel(options.readModel, payload, options.readModelPresentationOnly === true),
    options: {
      jobKind: options.jobKind || (payload.rebuild ? "rebuild" : "live"),
      jobPriority: options.jobPriority ?? (payload.rebuild ? 20 : 100),
      requeueCompleted: options.requeueCompleted === true,
      enrichTrackMetadata: options.enrichTrackMetadata === true,
      collectComments: options.collectComments === true
    }
  };
  const serialized = JSON.stringify(message);
  if (!serializedMessageFits(serialized)) {
    throw invalidMessage(`message exceeds ${MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES} bytes`);
  }
  serializedMessages.set(message, serialized);
  return message;
}
function minuteFactPointerMessage(message, storageKey2, payloadBytes) {
  const pointer = {
    message_type: MINUTE_FACT_POINTER_MESSAGE_TYPE,
    message_version: MINUTE_FACT_POINTER_MESSAGE_VERSION,
    job_id: String(message?.job_id || ""),
    channel_id: integer(message?.channel_id),
    minute_at: integer(message?.minute_at),
    payload_version: integer(message?.payload?.payload_version),
    storage_key: String(storageKey2 || ""),
    payload_bytes: integer(payloadBytes)
  };
  if (!pointer.job_id || pointer.channel_id == null || pointer.minute_at == null) {
    throw invalidMessage("pointer identity is required");
  }
  if (pointer.job_id !== `minute-fact:${pointer.channel_id}:${pointer.minute_at}`) {
    throw invalidMessage("pointer job_id does not match identity");
  }
  if (pointer.payload_version !== 1) throw invalidMessage("pointer payload_version is unsupported");
  if (!pointer.storage_key) throw invalidMessage("pointer storage_key is required");
  if (pointer.storage_key !== expectedPointerStorageKey(pointer)) {
    throw invalidMessage("pointer storage_key does not match identity");
  }
  if (pointer.payload_bytes == null || pointer.payload_bytes <= 0) {
    throw invalidMessage("pointer payload_bytes is invalid");
  }
  const serialized = JSON.stringify(pointer);
  if (!serializedMessageFits(serialized, MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES)) {
    throw invalidMessage(`pointer exceeds ${MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES} bytes`);
  }
  return pointer;
}
function parseMinuteFactPointerMessage(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidMessage("pointer body must be an object");
  }
  if (body.message_type !== MINUTE_FACT_POINTER_MESSAGE_TYPE || integer(body.message_version) !== MINUTE_FACT_POINTER_MESSAGE_VERSION) {
    throw invalidMessage("pointer message is unsupported");
  }
  const pointer = {
    message_type: MINUTE_FACT_POINTER_MESSAGE_TYPE,
    message_version: MINUTE_FACT_POINTER_MESSAGE_VERSION,
    job_id: String(body.job_id || ""),
    channel_id: integer(body.channel_id),
    minute_at: integer(body.minute_at),
    payload_version: integer(body.payload_version),
    storage_key: String(body.storage_key || ""),
    payload_bytes: integer(body.payload_bytes)
  };
  if (!pointer.job_id || pointer.channel_id == null || pointer.minute_at == null) {
    throw invalidMessage("pointer identity is required");
  }
  if (pointer.job_id !== `minute-fact:${pointer.channel_id}:${pointer.minute_at}`) {
    throw invalidMessage("pointer job_id does not match identity");
  }
  if (pointer.payload_version !== 1) throw invalidMessage("pointer payload_version is unsupported");
  if (!pointer.storage_key) throw invalidMessage("pointer storage_key is required");
  if (pointer.storage_key !== expectedPointerStorageKey(pointer)) {
    throw invalidMessage("pointer storage_key does not match identity");
  }
  if (pointer.payload_bytes == null || pointer.payload_bytes <= 0) {
    throw invalidMessage("pointer payload_bytes is invalid");
  }
  return pointer;
}
function minuteFactQueueSourceMessage(body) {
  return pointerSourceMessages.get(body) || body;
}
function parseMinuteFactQueueMessage(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalidMessage("body must be an object");
  }
  if (body.message_type !== MINUTE_FACT_QUEUE_MESSAGE_TYPE) {
    throw invalidMessage("message_type is unsupported");
  }
  if (integer(body.message_version) !== MINUTE_FACT_QUEUE_MESSAGE_VERSION) {
    throw invalidMessage("message_version is unsupported");
  }
  const payload = minuteFactJobPayload(body.payload);
  const channelId = integer(payload.snapshot?.channel_id);
  if (channelId == null || channelId !== integer(body.channel_id)) {
    throw invalidMessage("channel_id does not match payload");
  }
  const minuteAt2 = minuteBucket(payload.observedAt);
  if (minuteAt2 !== integer(body.minute_at)) {
    throw invalidMessage("minute_at does not match payload");
  }
  const jobId = `minute-fact:${channelId}:${minuteAt2}`;
  if (body.job_id !== jobId || body.idempotency_key !== jobId) {
    throw invalidMessage("idempotency_key does not match payload");
  }
  return {
    payload,
    options: {
      jobKind: body.options?.jobKind,
      jobPriority: body.options?.jobPriority,
      requeueCompleted: body.options?.requeueCompleted === true,
      enrichTrackMetadata: body.options?.enrichTrackMetadata === true,
      collectComments: body.options?.collectComments === true
    },
    job_id: jobId,
    read_model: hydrateReadModel(body.read_model, payload),
    channel_id: channelId,
    minute_at: minuteAt2
  };
}
async function loadMinuteFactPointerPayload(env, pointer) {
  const bucket = pointerPayloadBucket(env);
  if (!bucket?.get) throw new Error("minute fact payload R2 binding is missing");
  const stored = await bucket.get(pointer.storage_key);
  if (!stored) return null;
  const serialized = await stored.text();
  const actualBytes = serializedByteLength(serialized);
  if (actualBytes !== pointer.payload_bytes) {
    throw pointerPayloadMismatch(`expected ${pointer.payload_bytes} bytes, got ${actualBytes}`);
  }
  let fullMessage;
  try {
    fullMessage = JSON.parse(serialized);
  } catch {
    throw pointerPayloadMismatch("stored body is not valid JSON");
  }
  let parsed;
  try {
    parsed = parseMinuteFactQueueMessage(fullMessage);
  } catch (error) {
    if (error?.code === "MINUTE_FACT_QUEUE_INVALID_MESSAGE") {
      throw pointerPayloadMismatch(error.message);
    }
    throw error;
  }
  if (parsed.job_id !== pointer.job_id || parsed.channel_id !== pointer.channel_id || parsed.minute_at !== pointer.minute_at || integer(parsed.payload?.payload_version) !== pointer.payload_version) {
    throw pointerPayloadMismatch("pointer identity does not match stored payload");
  }
  return { fullMessage, parsed };
}
async function ensureMinuteFactPointerTransport(env, message) {
  if (isPointerMessage(message)) {
    const pointer2 = parseMinuteFactPointerMessage(message);
    if (!pointerSourceMessages.has(message)) {
      const loaded = await loadMinuteFactPointerPayload(env, pointer2);
      if (!loaded) {
        const error = new Error(`minute fact pointer payload is missing: ${pointer2.storage_key}`);
        error.code = "MINUTE_FACT_POINTER_MISSING";
        throw error;
      }
      pointerSourceMessages.set(message, loaded.fullMessage);
    }
    return message;
  }
  if (!enabled(env?.MINUTE_FACT_POINTER_QUEUE_ENABLED)) return message;
  const bucket = pointerPayloadBucket(env);
  if (!bucket?.put) throw new Error("minute fact payload R2 binding is missing");
  const serialized = serializedMessages.get(message) || JSON.stringify(message);
  const payloadBytes = serializedByteLength(serialized);
  const storageKey2 = pointerStorageKey(message);
  const pointer = minuteFactPointerMessage(message, storageKey2, payloadBytes);
  const pointerJson = JSON.stringify(pointer);
  await bucket.put(storageKey2, serialized, {
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      job_id: message.job_id,
      channel_id: String(message.channel_id),
      minute_at: String(message.minute_at),
      payload_bytes: String(payloadBytes)
    }
  });
  const updated = await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET payload_json=?
    WHERE job_id=? AND status='pending'`).bind(pointerJson, message.job_id).run();
  if (Number(updated?.meta?.changes ?? 1) === 0) {
    throw new Error(`minute fact outbox pointer transition lost for ${message.job_id}`);
  }
  pointerSourceMessages.set(pointer, message);
  console.log(JSON.stringify({
    event: "minute_fact_queue_pointer_staged",
    job_id: message.job_id,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    storage_key: storageKey2,
    payload_bytes: payloadBytes,
    payload_size_bucket: payloadSizeBucket(payloadBytes),
    pointer_bytes: serializedByteLength(pointerJson)
  }));
  return pointer;
}
async function consumedPointerMarker(env, pointer) {
  const db = env?.BUDDIES_DB || env?.DB;
  if (!db?.prepare) return false;
  const row = await db.prepare(`SELECT status,payload_json FROM sh_minute_fact_outbox
    WHERE job_id=? LIMIT 1`).bind(pointer.job_id).first();
  if (row?.status !== "sent") return false;
  try {
    const marker = JSON.parse(String(row.payload_json || ""));
    return marker?.consumed === true && marker.storage_key === pointer.storage_key;
  } catch {
    return false;
  }
}
async function duplicatePointerResult(pointer) {
  return {
    pointer,
    duplicate: true,
    job_id: pointer.job_id,
    channel_id: pointer.channel_id,
    minute_at: pointer.minute_at
  };
}
async function resolveMinuteFactQueueMessage(env, body) {
  if (!isPointerMessage(body)) return { ...parseMinuteFactQueueMessage(body), pointer: null, duplicate: false };
  const pointer = parseMinuteFactPointerMessage(body);
  if (await consumedPointerMarker(env, pointer)) return duplicatePointerResult(pointer);
  const loaded = await loadMinuteFactPointerPayload(env, pointer);
  if (!loaded) {
    const error = new Error(`minute fact pointer payload is missing: ${pointer.storage_key}`);
    error.code = "MINUTE_FACT_POINTER_MISSING";
    throw error;
  }
  return { ...loaded.parsed, pointer, duplicate: false };
}
async function completeMinuteFactPointer(env, pointer) {
  if (!pointer) return false;
  const db = env?.BUDDIES_DB || env?.DB;
  if (!db?.prepare) throw new Error("minute fact outbox DB binding is missing for pointer completion");
  const consumedAt = Date.now();
  const marker = JSON.stringify({
    consumed: true,
    consumed_at: consumedAt,
    storage_key: pointer.storage_key,
    payload_bytes: pointer.payload_bytes
  });
  let result = await db.prepare(`UPDATE sh_minute_fact_outbox SET
      payload_json=?,last_attempt_at=?,last_error=NULL
    WHERE job_id=? AND status='sent'`).bind(marker, consumedAt, pointer.job_id).run();
  if (Number(result?.meta?.changes ?? 1) === 0) {
    result = await db.prepare(`UPDATE sh_minute_fact_outbox SET
        status='sent',payload_json=?,sent_at=COALESCE(sent_at,?),last_attempt_at=?,last_error=NULL
      WHERE job_id=? AND status='pending'`).bind(marker, consumedAt, consumedAt, pointer.job_id).run();
  }
  if (Number(result?.meta?.changes ?? 1) === 0) {
    throw new Error(`minute fact pointer completion ledger is missing for ${pointer.job_id}`);
  }
  const bucket = pointerPayloadBucket(env);
  if (bucket?.delete) {
    await bucket.delete(pointer.storage_key).catch((error) => {
      console.warn(JSON.stringify({
        event: "minute_fact_pointer_delete_failed",
        job_id: pointer.job_id,
        storage_key: pointer.storage_key,
        error: sanitizeFailureDetail(error?.message || error)
      }));
    });
  }
  return true;
}
async function sendMinuteFactJob(env, input = {}, options = {}) {
  if (!env?.MINUTE_FACT_QUEUE?.send) throw new Error("MINUTE_FACT_QUEUE binding is missing");
  const message = minuteFactQueueMessage(input, options);
  await env.MINUTE_FACT_QUEUE.send(message, { contentType: "json" });
  return {
    enqueued: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
async function saveMinuteFactOutboxJob(env, message, now = Date.now(), serialized = null) {
  await env.DB.prepare(`INSERT OR IGNORE INTO sh_minute_fact_outbox(
      job_id,payload_json,status,attempts,created_at,sent_at,last_attempt_at,last_error
    ) VALUES(?,?,'pending',0,?,NULL,NULL,NULL)`).bind(message.job_id, serialized || serializedMessages.get(message) || JSON.stringify(message), now).run();
}
async function stageMinuteFactOutboxJob(env, input = {}, options = {}) {
  if (!env?.DB?.prepare) throw new Error("minute fact outbox DB binding is missing");
  const message = minuteFactQueueMessage(input, options);
  const now = Date.now();
  await saveMinuteFactOutboxJob(env, message, now, serializedMessages.get(message));
  return {
    message,
    staged_at: now,
    enqueued: false,
    outbox_pending: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
async function flushMinuteFactOutbox(env, options = {}) {
  if (!env?.MINUTE_FACT_QUEUE?.send) {
    return { sent: 0, failed: 0, pending: true, reason: "queue-binding-missing" };
  }
  const limit = Math.max(1, Math.min(5, integer(options.limit) || 3));
  const inlineMessageJobId = options.currentMessage && options.currentJobId != null ? options.currentJobId : null;
  const rows = await env.DB.prepare(`SELECT job_id,
    CASE WHEN job_id=? THEN NULL ELSE payload_json END AS payload_json,
    attempts
    FROM sh_minute_fact_outbox WHERE status='pending'
    ORDER BY created_at ASC LIMIT ?`).bind(inlineMessageJobId, limit).all();
  const summary = { sent: 0, failed: 0, pending: false, current_sent: false };
  let currentAttempted = false;
  for (const row of rows.results || []) {
    const attemptedAt = Date.now();
    try {
      const isCurrent = row.job_id === options.currentJobId;
      if (isCurrent) currentAttempted = true;
      let message = isCurrent && options.currentMessage ? options.currentMessage : JSON.parse(String(row.payload_json || ""));
      message = await ensureMinuteFactPointerTransport(env, message);
      await env.MINUTE_FACT_QUEUE.send(message, { contentType: "json" });
      if (isPointerMessage(message)) {
        await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
            status='sent',attempts=attempts+1,sent_at=?,last_attempt_at=?,last_error=NULL
          WHERE job_id=? AND status='pending'`).bind(attemptedAt, attemptedAt, row.job_id).run();
      } else {
        await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
          status='sent',payload_json='{}',attempts=attempts+1,sent_at=?,last_attempt_at=?,last_error=NULL
        WHERE job_id=? AND status='pending'`).bind(attemptedAt, attemptedAt, row.job_id).run();
      }
      summary.sent += 1;
      if (isCurrent) summary.current_sent = true;
    } catch (error) {
      summary.failed += 1;
      summary.pending = true;
      await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
          attempts=attempts+1,last_attempt_at=?,last_error=?
        WHERE job_id=? AND status='pending'`).bind(attemptedAt, sanitizeFailureDetail(error?.message || error).slice(0, 800), row.job_id).run().catch(() => {
      });
      console.warn(JSON.stringify({
        event: "minute_fact_outbox_send_failed",
        job_id: String(row.job_id || ""),
        error: sanitizeFailureDetail(error?.message || error)
      }));
      break;
    }
  }
  if (rows.results?.length >= limit) {
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM sh_minute_fact_outbox WHERE status='pending'"
    ).first();
    summary.pending = Number(pending?.count || 0) > 0;
  } else {
    summary.pending = summary.failed > 0;
  }
  if (options.currentJobId && !currentAttempted) {
    const current = await env.DB.prepare(
      "SELECT status FROM sh_minute_fact_outbox WHERE job_id=? LIMIT 1"
    ).bind(String(options.currentJobId)).first();
    summary.current_sent = current?.status === "sent";
  }
  return summary;
}
async function handoffMinuteFactJob(env, input = {}, options = {}) {
  const staged = await stageMinuteFactOutboxJob(env, input, options);
  const { message } = staged;
  const now = staged.staged_at;
  const delivery = await flushMinuteFactOutbox(env, {
    limit: options.flushLimit,
    currentJobId: message.job_id,
    currentMessage: message
  });
  const cleanupMinute = Math.floor(now / 6e4);
  const utcDate = new Date(now);
  if (utcDate.getUTCHours() === 0 && utcDate.getUTCMinutes() === 0 && lastOutboxCleanupMinute !== cleanupMinute) {
    lastOutboxCleanupMinute = cleanupMinute;
    await env.DB.prepare(`DELETE FROM sh_minute_fact_outbox WHERE job_id IN (
        SELECT job_id FROM sh_minute_fact_outbox
        WHERE status='sent' AND sent_at<?
          AND (payload_json='{}' OR payload_json LIKE '%"consumed":true%')
        ORDER BY sent_at ASC LIMIT 20
      )`).bind(now - 7 * 24 * 60 * 6e4).run().catch(() => {
    });
  }
  return {
    enqueued: delivery.current_sent,
    outbox_pending: delivery.pending,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: message.options.jobKind,
    job_priority: message.options.jobPriority
  };
}
function retryDelaySeconds(attempts) {
  const exponent = Math.max(0, Math.min(6, (integer(attempts) || 1) - 1));
  return Math.min(15 * 60, 5 * 2 ** exponent);
}
async function consumeMinuteFactBatch(batch, env, dependencies = {}) {
  const enqueue = dependencies.enqueue || enqueueMinuteFactJob;
  const saveReadModels = dependencies.saveReadModels || (async () => {
  });
  const hasReceipt = dependencies.hasReceipt || (async () => false);
  const saveReceipt = dependencies.saveReceipt || (async () => {
  });
  const saveCommentTask = dependencies.saveCommentTask || null;
  const onCommitted = dependencies.onCommitted || (() => {
  });
  const summary = { received: 0, enqueued: 0, duplicates: 0, retried: 0, invalid: 0 };
  for (const message of batch?.messages || []) {
    summary.received += 1;
    try {
      const parsed = await resolveMinuteFactQueueMessage(env, message.body);
      if (parsed.duplicate) {
        summary.duplicates += 1;
        message.ack();
        continue;
      }
      if (await hasReceipt(env, parsed.job_id)) {
        await completeMinuteFactPointer(env, parsed.pointer);
        summary.duplicates += 1;
        message.ack();
        continue;
      }
      const payload = await hydrateMinuteFactComments(env, parsed.payload);
      const result = await enqueue(env, payload, parsed.options);
      await saveReadModels(env, parsed.read_model, parsed.job_id);
      if (parsed.options.collectComments && saveCommentTask) {
        await saveCommentTask(env, {
          jobId: parsed.job_id,
          payload,
          options: parsed.options
        });
      }
      await saveReceipt(env, parsed.job_id);
      await completeMinuteFactPointer(env, parsed.pointer);
      if (result?.enqueued) summary.enqueued += 1;
      else summary.duplicates += 1;
      message.ack();
      try {
        onCommitted({
          jobId: parsed.job_id,
          payload,
          options: parsed.options
        });
      } catch (error) {
        console.warn(JSON.stringify({
          event: "minute_fact_post_commit_hook_failed",
          job_id: parsed.job_id,
          error: sanitizeFailureDetail(error?.message || error)
        }));
      }
    } catch (error) {
      if (error?.code === "MINUTE_FACT_QUEUE_INVALID_MESSAGE") {
        summary.invalid += 1;
        message.ack();
        console.error(JSON.stringify({
          event: "minute_fact_queue_message_invalid",
          message_id: String(message.id || ""),
          error: sanitizeFailureDetail(error?.message || error)
        }));
        continue;
      }
      summary.retried += 1;
      message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
      console.warn(JSON.stringify({
        event: "minute_fact_queue_message_retry",
        message_id: String(message.id || ""),
        attempts: integer(message.attempts) || 1,
        error: sanitizeFailureDetail(error?.message || error)
      }));
    }
  }
  console.log(JSON.stringify({ event: "minute_fact_queue_summary", ...summary }));
  return summary;
}
var MINUTE_FACT_QUEUE_MESSAGE_TYPE, MINUTE_FACT_QUEUE_MESSAGE_VERSION, MINUTE_FACT_POINTER_MESSAGE_TYPE, MINUTE_FACT_POINTER_MESSAGE_VERSION, MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES, MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES, serializedMessages, pointerSourceMessages, messageEncoder, lastOutboxCleanupMinute;
var init_minute_facts_queue = __esm({
  "src/minute-facts-queue.js"() {
    init_collector_failure();
    init_minute_facts_inbox();
    init_minute_facts_source();
    init_minute_facts_store();
    init_shared_utils();
    MINUTE_FACT_QUEUE_MESSAGE_TYPE = "minute-fact-job";
    MINUTE_FACT_QUEUE_MESSAGE_VERSION = 1;
    MINUTE_FACT_POINTER_MESSAGE_TYPE = "minute-fact-pointer";
    MINUTE_FACT_POINTER_MESSAGE_VERSION = 1;
    MINUTE_FACT_QUEUE_MAX_MESSAGE_BYTES = 120 * 1024;
    MINUTE_FACT_POINTER_MAX_MESSAGE_BYTES = 8 * 1024;
    serializedMessages = /* @__PURE__ */ new WeakMap();
    pointerSourceMessages = /* @__PURE__ */ new WeakMap();
    messageEncoder = new TextEncoder();
    lastOutboxCleanupMinute = null;
    __name(invalidMessage, "invalidMessage");
    __name(pointerPayloadMismatch, "pointerPayloadMismatch");
    __name(serializedByteLength, "serializedByteLength");
    __name(serializedMessageFits, "serializedMessageFits");
    __name(pointerPayloadBucket, "pointerPayloadBucket");
    __name(pointerStorageKey, "pointerStorageKey");
    __name(expectedPointerStorageKey, "expectedPointerStorageKey");
    __name(payloadSizeBucket, "payloadSizeBucket");
    __name(isPointerMessage, "isPointerMessage");
    __name(hydrateMinuteFactComments, "hydrateMinuteFactComments");
    __name(compactReadModel, "compactReadModel");
    __name(hydrateReadModel, "hydrateReadModel");
    __name(minuteFactQueueMessage, "minuteFactQueueMessage");
    __name(minuteFactPointerMessage, "minuteFactPointerMessage");
    __name(parseMinuteFactPointerMessage, "parseMinuteFactPointerMessage");
    __name(minuteFactQueueSourceMessage, "minuteFactQueueSourceMessage");
    __name(parseMinuteFactQueueMessage, "parseMinuteFactQueueMessage");
    __name(loadMinuteFactPointerPayload, "loadMinuteFactPointerPayload");
    __name(ensureMinuteFactPointerTransport, "ensureMinuteFactPointerTransport");
    __name(consumedPointerMarker, "consumedPointerMarker");
    __name(duplicatePointerResult, "duplicatePointerResult");
    __name(resolveMinuteFactQueueMessage, "resolveMinuteFactQueueMessage");
    __name(completeMinuteFactPointer, "completeMinuteFactPointer");
    __name(sendMinuteFactJob, "sendMinuteFactJob");
    __name(saveMinuteFactOutboxJob, "saveMinuteFactOutboxJob");
    __name(stageMinuteFactOutboxJob, "stageMinuteFactOutboxJob");
    __name(flushMinuteFactOutbox, "flushMinuteFactOutbox");
    __name(handoffMinuteFactJob, "handoffMinuteFactJob");
    __name(retryDelaySeconds, "retryDelaySeconds");
    __name(consumeMinuteFactBatch, "consumeMinuteFactBatch");
  }
});

// src/minute-derive-trigger.js
function deriveJobKind(value) {
  const parsed = String(value || "").trim().toLowerCase();
  return parsed === "live" || parsed === "rebuild" || parsed === "repair" ? parsed : null;
}
function invalidTrigger(detail) {
  const error = new Error(`invalid minute derive trigger: ${detail}`);
  error.code = "MINUTE_DERIVE_INVALID_TRIGGER";
  return error;
}
function offlineWorkError(jobKind) {
  const error = new Error(`minute ${jobKind} derive work is owned by GitHub Actions`);
  error.code = "MINUTE_DERIVE_OFFLINE_WORK_RETIRED";
  return error;
}
function minuteDeriveTrigger(input = {}) {
  const channelId = integer(input.channel_id);
  const minuteAt2 = integer(input.minute_at);
  if (channelId == null) throw invalidTrigger("channel_id is required");
  if (minuteAt2 == null) throw invalidTrigger("minute_at is required");
  const jobKind = deriveJobKind(input.job_kind);
  return {
    message_type: MINUTE_DERIVE_MESSAGE_TYPE,
    message_version: MINUTE_DERIVE_MESSAGE_VERSION,
    job_id: `minute-fact:${channelId}:${minuteAt2}`,
    channel_id: channelId,
    minute_at: minuteAt2,
    ...jobKind ? { job_kind: jobKind } : {}
  };
}
async function enqueueMinuteDeriveTrigger(env, input) {
  const jobKind = deriveJobKind(input?.job_kind) || "live";
  if (jobKind !== "live") throw offlineWorkError(jobKind);
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  const trigger = minuteDeriveTrigger({ ...input, job_kind: "live" });
  await queue.send(trigger, { contentType: "json" });
  return trigger;
}
function minuteDirectLiveDeriveMessage(payload = {}) {
  const channelId = integer(payload?.snapshot?.channel_id);
  const observedAt = integer(payload?.observedAt);
  if (channelId == null) throw invalidTrigger("direct live channel_id is required");
  if (observedAt == null) throw invalidTrigger("direct live observedAt is required");
  if (integer(payload?.payload_version) !== 1) {
    throw invalidTrigger("direct live payload_version is unsupported");
  }
  const minuteAt2 = Math.floor(observedAt / 6e4) * 6e4;
  const jobId = `minute-fact:${channelId}:${minuteAt2}`;
  return {
    message_type: MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE,
    message_version: MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION,
    job_id: jobId,
    idempotency_key: jobId,
    channel_id: channelId,
    minute_at: minuteAt2,
    payload
  };
}
async function enqueueDirectLiveMinuteDerive(env, payload) {
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!queue?.send) throw new Error("minute live derive Queue binding is missing");
  const message = minuteDirectLiveDeriveMessage(payload);
  await queue.send(message, { contentType: "json" });
  return {
    enqueued: true,
    direct: true,
    channel_id: message.channel_id,
    minute_at: message.minute_at,
    job_kind: "live",
    job_priority: 100
  };
}
function dispatchOrder(left, right) {
  const priority = Number(right?.job_priority || 0) - Number(left?.job_priority || 0);
  if (priority) return priority;
  const minute = Number(left?.minute_at || 0) - Number(right?.minute_at || 0);
  if (minute) return minute;
  return Number(left?.id || 0) - Number(right?.id || 0);
}
async function pendingMinuteDeriveTriggers(env, options = {}) {
  if (!env?.MINUTE_DB) throw new Error("minute derive MINUTE_DB binding is missing");
  const now = integer(options.now) ?? Date.now();
  const limit = positiveInteger(options.limit, 5, 20);
  const [pending, expired] = await Promise.all([
    env.MINUTE_DB.prepare(`SELECT id,channel_id,minute_at,job_kind,job_priority
      FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_pending_ready
      WHERE status='pending' AND next_attempt_at<=? AND job_kind='live'
      ORDER BY next_attempt_at ASC,job_priority DESC,minute_at ASC,id ASC
      LIMIT ?`).bind(now, limit).all(),
    env.MINUTE_DB.prepare(`SELECT id,channel_id,minute_at,job_kind,job_priority
      FROM sh_minute_fact_jobs INDEXED BY idx_sh_minute_fact_jobs_processing_lease
      WHERE status='processing' AND lease_until<? AND job_kind='live'
      ORDER BY lease_until ASC,id ASC
      LIMIT ?`).bind(now, limit).all()
  ]);
  return [...pending.results || [], ...expired.results || []].sort(dispatchOrder).slice(0, limit).map(minuteDeriveTrigger);
}
var MINUTE_DERIVE_MESSAGE_TYPE, MINUTE_DERIVE_MESSAGE_VERSION, MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE, MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION;
var init_minute_derive_trigger = __esm({
  "src/minute-derive-trigger.js"() {
    init_shared_utils();
    MINUTE_DERIVE_MESSAGE_TYPE = "minute-fact-derive";
    MINUTE_DERIVE_MESSAGE_VERSION = 1;
    MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_TYPE = "minute-fact-live-direct";
    MINUTE_DIRECT_LIVE_DERIVE_MESSAGE_VERSION = 1;
    __name(deriveJobKind, "deriveJobKind");
    __name(invalidTrigger, "invalidTrigger");
    __name(offlineWorkError, "offlineWorkError");
    __name(minuteDeriveTrigger, "minuteDeriveTrigger");
    __name(enqueueMinuteDeriveTrigger, "enqueueMinuteDeriveTrigger");
    __name(minuteDirectLiveDeriveMessage, "minuteDirectLiveDeriveMessage");
    __name(enqueueDirectLiveMinuteDerive, "enqueueDirectLiveMinuteDerive");
    __name(dispatchOrder, "dispatchOrder");
    __name(pendingMinuteDeriveTriggers, "pendingMinuteDeriveTriggers");
  }
});

// ../packages/sh-shared/environment-view.mjs
function environmentView(env, overrides = {}) {
  if (!env || typeof env !== "object" && typeof env !== "function") return env;
  const entries = Object.entries(overrides).filter(([name, value]) => name && value !== void 0);
  if (!entries.length) return env;
  const view = Object.create(env);
  for (const [name, value] of entries) {
    Object.defineProperty(view, name, {
      value,
      enumerable: true,
      configurable: true,
      writable: false
    });
  }
  return view;
}
var init_environment_view = __esm({
  "../packages/sh-shared/environment-view.mjs"() {
    __name(environmentView, "environmentView");
  }
});

// src/minute-d1-write-throttle.js
function compact(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}
function throttleAliasUpsert(sql, table) {
  const text7 = String(sql || "");
  const normalized = compact(text7);
  if (!normalized.startsWith(`insert into ${table}(`) || !normalized.includes("on conflict(alias_type,alias_value) do update set") || !normalized.includes(`last_seen_at=max(${table}.last_seen_at,excluded.last_seen_at)`) || normalized.includes("excluded.last_seen_at-coalesce")) {
    return text7;
  }
  return `${text7}
      WHERE excluded.last_seen_at-COALESCE(${table}.last_seen_at,0)>=${CHECKPOINT_MS2}`;
}
function rewriteHistoricalSessionSeekSql(value) {
  const original = String(value || "");
  const normalized = compact(original);
  if (!normalized.startsWith("select id from sh_broadcast_sessions where channel_id=? and broadcast_start_time=?") || !normalized.includes("order by abs(first_observed_at-?) asc,id asc limit 1")) {
    return original;
  }
  return HISTORICAL_SESSION_SEEK;
}
function rewriteMinuteD1WriteSql(value) {
  const original = String(value || "");
  const cached = rewriteCache.get(original);
  if (cached !== void 0) return cached;
  let rewritten = original;
  if (compact(original).startsWith("insert into sh_track_aliases(")) {
    rewritten = throttleAliasUpsert(original, "sh_track_aliases");
  } else if (compact(original).startsWith("insert into sh_host_aliases(")) {
    rewritten = throttleAliasUpsert(original, "sh_host_aliases");
  }
  if (rewriteCache.size >= REWRITE_CACHE_LIMIT) {
    const oldest = rewriteCache.keys().next().value;
    if (oldest !== void 0) rewriteCache.delete(oldest);
  }
  rewriteCache.set(original, rewritten);
  return rewritten;
}
function rewriteMinuteD1Sql(value) {
  const writeOptimized = rewriteMinuteD1WriteSql(value);
  return writeOptimized === String(value || "") ? rewriteHistoricalSessionSeekSql(value) : writeOptimized;
}
function statementKind(sql) {
  const normalized = compact(sql);
  if (normalized.startsWith("select id,status,effective_at,item_count,materialized_item_count,") && normalized.includes("from sh_queue_revisions") && normalized.includes("status in ('complete','pending')")) {
    return "revision-source";
  }
  if (normalized === "select count(*) as item_count from sh_queue_revision_items where revision_id=?") {
    return "revision-count";
  }
  if (normalized.startsWith("insert into sh_queue_revision_items(")) return "revision-item-write";
  return null;
}
function progressCacheFor(db) {
  let cache2 = revisionProgressCaches.get(db);
  if (!cache2) {
    cache2 = /* @__PURE__ */ new Map();
    revisionProgressCaches.set(db, cache2);
  }
  return cache2;
}
function rememberCompleteRevision(cache2, row) {
  const revisionId = Number(row?.id);
  const rawCount = row?.materialized_item_count;
  const count2 = rawCount == null ? Number.NaN : Number(rawCount);
  const complete = row?.status === "complete" && Number(row?.coverage_complete) === 1;
  if (!Number.isFinite(revisionId)) return;
  if (!complete || !Number.isFinite(count2) || count2 < 0) {
    cache2.delete(revisionId);
    return;
  }
  if (cache2.size >= REVISION_PROGRESS_CACHE_LIMIT && !cache2.has(revisionId)) {
    const oldest = cache2.keys().next().value;
    if (oldest !== void 0) cache2.delete(oldest);
  }
  cache2.set(revisionId, Math.trunc(count2));
}
function invalidateRevision(cache2, meta) {
  const revisionId = Number(meta?.binds?.[0]);
  if (Number.isFinite(revisionId)) cache2.delete(revisionId);
}
function wrapStatement(statement, meta, cache2) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === ORIGINAL_D1_STATEMENT) return target;
      if (property === STATEMENT_META) return meta;
      if (property === "bind") {
        return (...args) => wrapStatement(target.bind(...args), { ...meta, binds: args }, cache2);
      }
      if (property === "first") {
        return async (...args) => {
          if (meta.kind === "revision-count") {
            const revisionId = Number(meta.binds?.[0]);
            if (Number.isFinite(revisionId) && cache2.has(revisionId)) {
              return { item_count: cache2.get(revisionId), cached_revision_progress: true };
            }
          }
          const result = await target.first(...args);
          if (meta.kind === "revision-source") rememberCompleteRevision(cache2, result);
          return result;
        };
      }
      if (property === "run") {
        return async (...args) => {
          const result = await target.run(...args);
          if (meta.kind === "revision-item-write" && result?.success !== false) invalidateRevision(cache2, meta);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function wrapDatabase(db) {
  const cached = wrappedDatabases.get(db);
  if (cached) return cached;
  const progressCache = progressCacheFor(db);
  const wrapped = new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql) => {
          const original = String(sql || "");
          const rewritten = rewriteMinuteD1Sql(original);
          const kind = statementKind(rewritten);
          const statement = target.prepare(rewritten);
          return rewritten === original && kind === null ? statement : wrapStatement(statement, { kind, binds: [] }, progressCache);
        };
      }
      if (property === "batch") {
        return async (statements) => {
          const list = statements || [];
          const results = await target.batch(
            list.map((statement) => statement?.[ORIGINAL_D1_STATEMENT] || statement)
          );
          for (let index = 0; index < list.length; index += 1) {
            const meta = list[index]?.[STATEMENT_META];
            if (meta?.kind === "revision-item-write" && results?.[index]?.success !== false) {
              invalidateRevision(progressCache, meta);
            }
          }
          return results;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
  wrappedDatabases.set(db, wrapped);
  return wrapped;
}
function withMinuteD1WriteThrottling(env) {
  if (!env?.MINUTE_DB) return env;
  return environmentView(env, { MINUTE_DB: wrapDatabase(env.MINUTE_DB) });
}
var ORIGINAL_D1_STATEMENT, STATEMENT_META, REWRITE_CACHE_LIMIT, REVISION_PROGRESS_CACHE_LIMIT, CHECKPOINT_MS2, rewriteCache, wrappedDatabases, revisionProgressCaches, HISTORICAL_SESSION_SEEK;
var init_minute_d1_write_throttle = __esm({
  "src/minute-d1-write-throttle.js"() {
    init_environment_view();
    ORIGINAL_D1_STATEMENT = /* @__PURE__ */ Symbol("minute-original-d1-statement");
    STATEMENT_META = /* @__PURE__ */ Symbol("minute-d1-statement-meta");
    REWRITE_CACHE_LIMIT = 24;
    REVISION_PROGRESS_CACHE_LIMIT = 64;
    CHECKPOINT_MS2 = 20 * 6e4;
    rewriteCache = /* @__PURE__ */ new Map();
    wrappedDatabases = /* @__PURE__ */ new WeakMap();
    revisionProgressCaches = /* @__PURE__ */ new WeakMap();
    HISTORICAL_SESSION_SEEK = `WITH before_match AS (
      SELECT id,first_observed_at FROM sh_broadcast_sessions
      WHERE channel_id=?1 AND broadcast_start_time=?2 AND first_observed_at<=?3
      ORDER BY first_observed_at DESC,id ASC LIMIT 1
    ), after_match AS (
      SELECT id,first_observed_at FROM sh_broadcast_sessions
      WHERE channel_id=?1 AND broadcast_start_time=?2 AND first_observed_at>?3
      ORDER BY first_observed_at ASC,id ASC LIMIT 1
    ), candidates AS (
      SELECT id,first_observed_at FROM before_match
      UNION ALL
      SELECT id,first_observed_at FROM after_match
    )
    SELECT id FROM candidates
    ORDER BY ABS(first_observed_at-?3) ASC,id ASC LIMIT 1`;
    __name(compact, "compact");
    __name(throttleAliasUpsert, "throttleAliasUpsert");
    __name(rewriteHistoricalSessionSeekSql, "rewriteHistoricalSessionSeekSql");
    __name(rewriteMinuteD1WriteSql, "rewriteMinuteD1WriteSql");
    __name(rewriteMinuteD1Sql, "rewriteMinuteD1Sql");
    __name(statementKind, "statementKind");
    __name(progressCacheFor, "progressCacheFor");
    __name(rememberCompleteRevision, "rememberCompleteRevision");
    __name(invalidateRevision, "invalidateRevision");
    __name(wrapStatement, "wrapStatement");
    __name(wrapDatabase, "wrapDatabase");
    __name(withMinuteD1WriteThrottling, "withMinuteD1WriteThrottling");
  }
});

// src/minute-facts-write-budget.js
function signalFrom(value) {
  if (value && typeof value.aborted === "boolean") return value;
  return value?.__COLLECTION_ABORT_SIGNAL || null;
}
function minuteFactTimeoutDisabled(value) {
  if (value === false || value === 0) return true;
  return /^(0|false|off|disabled)$/i.test(String(value ?? "").trim());
}
function configuredTimeout(env) {
  let current = env;
  let nearest = void 0;
  while (current) {
    if (Object.hasOwn(current, "MINUTE_FACT_TIMEOUT_MS")) {
      const value = current.MINUTE_FACT_TIMEOUT_MS;
      if (minuteFactTimeoutDisabled(value)) return value;
      if (nearest === void 0) nearest = value;
    }
    current = Object.getPrototypeOf(current);
  }
  return nearest ?? DEFAULT_TIMEOUT_MS;
}
function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return Object.assign(new Error("minute fact write aborted"), { name: "AbortError", code: "MINUTE_FACT_ABORTED" });
}
function throwIfMinuteFactAborted(value) {
  const signal = signalFrom(value);
  if (signal?.aborted) throw abortError(signal);
}
function wrapStatement2(statement, signal) {
  return new Proxy(statement, {
    get(target, property, receiver) {
      if (property === RAW_STATEMENT) return target;
      if (property === "bind") return (...args) => wrapStatement2(target.bind(...args), signal);
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      if (!["first", "run", "all", "raw"].includes(String(property))) return value.bind(target);
      return async (...args) => {
        throwIfMinuteFactAborted(signal);
        const result = await value.apply(target, args);
        throwIfMinuteFactAborted(signal);
        return result;
      };
    }
  });
}
function withAbortableMinuteFactD1(db, signal) {
  if (!db || !signal) return db;
  return new Proxy(db, {
    get(target, property, receiver) {
      if (property === "prepare") return (sql) => {
        throwIfMinuteFactAborted(signal);
        return wrapStatement2(target.prepare(sql), signal);
      };
      if (property === "batch") return async (statements) => {
        throwIfMinuteFactAborted(signal);
        const result = await target.batch((statements || []).map((statement) => statement?.[RAW_STATEMENT] || statement));
        throwIfMinuteFactAborted(signal);
        return result;
      };
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function boundedEnv(env, signal) {
  const active = Object.create(env || null);
  Object.defineProperties(active, {
    __COLLECTION_ABORT_SIGNAL: {
      value: signal,
      enumerable: true,
      configurable: true
    },
    DB: {
      value: withAbortableMinuteFactD1(env?.DB, signal),
      enumerable: true,
      configurable: true
    },
    MINUTE_DB: {
      value: withAbortableMinuteFactD1(env?.MINUTE_DB, signal),
      enumerable: true,
      configurable: true
    }
  });
  return active;
}
function rejectedWhenAborted(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }
    signal.addEventListener("abort", () => reject(abortError(signal)), { once: true });
  });
}
async function saveMinuteFactWithinBudget(env, input, writer) {
  const configured = configuredTimeout(env);
  if (minuteFactTimeoutDisabled(configured)) {
    throwIfMinuteFactAborted(env);
    return writer(env, input);
  }
  const parsed = Number(configured);
  const timeout = Number.isFinite(parsed) ? Math.max(1e3, Math.min(2e4, parsed)) : DEFAULT_TIMEOUT_MS;
  const signal = combinedAbortSignal(signalFrom(env), timeout);
  throwIfMinuteFactAborted(signal);
  return Promise.race([
    writer(boundedEnv(env, signal), input),
    rejectedWhenAborted(signal)
  ]);
}
var DEFAULT_TIMEOUT_MS, RAW_STATEMENT;
var init_minute_facts_write_budget = __esm({
  "src/minute-facts-write-budget.js"() {
    init_request_signal();
    DEFAULT_TIMEOUT_MS = 12e3;
    RAW_STATEMENT = /* @__PURE__ */ Symbol("minute-fact-raw-statement");
    __name(signalFrom, "signalFrom");
    __name(minuteFactTimeoutDisabled, "minuteFactTimeoutDisabled");
    __name(configuredTimeout, "configuredTimeout");
    __name(abortError, "abortError");
    __name(throwIfMinuteFactAborted, "throwIfMinuteFactAborted");
    __name(wrapStatement2, "wrapStatement");
    __name(withAbortableMinuteFactD1, "withAbortableMinuteFactD1");
    __name(boundedEnv, "boundedEnv");
    __name(rejectedWhenAborted, "rejectedWhenAborted");
    __name(saveMinuteFactWithinBudget, "saveMinuteFactWithinBudget");
  }
});

// src/minute-queue-revision-lookup.js
function findStoredQueueRevision(db, input) {
  return db.prepare(`SELECT id,status,effective_at,item_count,materialized_item_count,
      coverage_complete,source_job_id,source_visible_count
    FROM sh_queue_revisions
    WHERE channel_id=? AND effective_at=? AND structural_hash=?
    LIMIT 1`).bind(input.channelId, input.observedAt, input.structuralHash).first();
}
var init_minute_queue_revision_lookup = __esm({
  "src/minute-queue-revision-lookup.js"() {
    __name(findStoredQueueRevision, "findStoredQueueRevision");
  }
});

// src/minute-queue-revision-progress.js
function loadQueueRevisionPositions(db, revisionId) {
  return db.prepare(
    "SELECT position FROM sh_queue_revision_items WHERE revision_id=?"
  ).bind(revisionId).all();
}
async function resolveMissingQueueRevisionTracks(tracks, existingRows, resolve) {
  const scheduled = scheduleQueueTracks(tracks);
  const existing = new Set((existingRows || []).map((row) => Number(row.position)));
  const missing = scheduled.filter((track) => !existing.has(track.position));
  if (!missing.length) return [];
  const resolved = await resolve(missing);
  const schedules = new Map(missing.map((track) => [track.position, track]));
  return resolved.map((track) => {
    const schedule = schedules.get(track.position);
    if (!schedule) throw new Error("resolved queue track has an unexpected position");
    return { ...track, playbackOffset: schedule.playbackOffset, scheduleValid: schedule.scheduleValid };
  });
}
var init_minute_queue_revision_progress = __esm({
  "src/minute-queue-revision-progress.js"() {
    init_minute_facts_normalize();
    __name(loadQueueRevisionPositions, "loadQueueRevisionPositions");
    __name(resolveMissingQueueRevisionTracks, "resolveMissingQueueRevisionTracks");
  }
});

// src/minute-queue-revision-insert.js
function insertPendingQueueRevision(db, {
  sessionId,
  channelId,
  stationId,
  queueId,
  queueStart,
  observedAt,
  receivedAt,
  structuralHash,
  itemCount,
  source = "live_collector",
  sourcePriority = 100,
  materialization = null,
  revisionKey = null
}) {
  const extended = materialization != null;
  const columns = (revisionKey == null ? "" : ",revision_key") + (extended ? ",materialized_item_count,coverage_complete,source_job_id,source_visible_count,last_materialized_at" : "");
  const values = (revisionKey == null ? "" : ",?") + (extended ? ",0,0,?,?,NULL" : "");
  const sql = `INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,status,source,source_priority${columns}
  ) VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?${values})`;
  const bindings = [
    sessionId,
    channelId,
    stationId,
    queueId,
    queueStart,
    observedAt,
    receivedAt,
    structuralHash,
    itemCount,
    source,
    sourcePriority
  ];
  if (revisionKey != null) bindings.push(revisionKey);
  if (extended) bindings.push(materialization.sourceJobId, materialization.visibleCount);
  return db.prepare(sql).bind(...bindings).run();
}
function queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash }) {
  return {
    sql: "(SELECT id FROM sh_queue_revisions WHERE channel_id=? AND effective_at=? AND structural_hash=?)",
    bindings: [channelId, observedAt, structuralHash]
  };
}
function insertCompleteQueueRevisionStatement(db, {
  sessionId,
  channelId,
  stationId,
  queueId,
  queueStart,
  observedAt,
  receivedAt,
  structuralHash,
  itemCount,
  materializedCount,
  coverageComplete,
  source = "live_collector",
  sourcePriority = 100
}) {
  return db.prepare(`INSERT OR IGNORE INTO sh_queue_revisions(
    session_id,channel_id,station_id,queue_id,queue_start_time,effective_at,received_at,
    structural_hash,item_count,materialized_item_count,coverage_complete,status,source,source_priority
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,'complete',?,?)`).bind(
    sessionId,
    channelId,
    stationId,
    queueId,
    queueStart,
    observedAt,
    receivedAt,
    structuralHash,
    itemCount,
    materializedCount,
    coverageComplete ? 1 : 0,
    source,
    sourcePriority
  );
}
function completeQueueRevisionGuardStatement(db, {
  channelId,
  observedAt,
  structuralHash,
  itemCount,
  materializedCount,
  coverageComplete
}) {
  const revisionId = queueRevisionIdByUniqueKey({ channelId, observedAt, structuralHash });
  const coverage = coverageComplete ? 1 : 0;
  return db.prepare(`UPDATE sh_queue_revisions SET
      item_count=MAX(item_count,?),
      materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
      coverage_complete=MAX(coverage_complete,?),status='complete'
    WHERE id=${revisionId.sql} AND status IN ('pending','complete') AND (
      item_count<? OR COALESCE(materialized_item_count,0)<?
      OR coverage_complete<? OR status IS NOT 'complete'
    )`).bind(
    itemCount,
    materializedCount,
    coverage,
    ...revisionId.bindings,
    itemCount,
    materializedCount,
    coverage
  );
}
var ATOMIC_COMPLETE_REVISION_MAX_ITEMS;
var init_minute_queue_revision_insert = __esm({
  "src/minute-queue-revision-insert.js"() {
    __name(insertPendingQueueRevision, "insertPendingQueueRevision");
    ATOMIC_COMPLETE_REVISION_MAX_ITEMS = 33;
    __name(queueRevisionIdByUniqueKey, "queueRevisionIdByUniqueKey");
    __name(insertCompleteQueueRevisionStatement, "insertCompleteQueueRevisionStatement");
    __name(completeQueueRevisionGuardStatement, "completeQueueRevisionGuardStatement");
  }
});

// src/minute-facts-track-descriptor.js
function normalizedIsrc3(value) {
  return text(value)?.toUpperCase() || null;
}
function normalizedLegacyTrack2(title, artist) {
  const titleKey = text(title)?.toLowerCase() || "";
  const artistKey = text(artist)?.toLowerCase() || "";
  return titleKey || artistKey ? `${titleKey}${artistKey}` : null;
}
function chunks3(values, size = LOOKUP_CHUNK_SIZE) {
  return chunks(values, size);
}
function unique(values) {
  return [...new Set(values.filter((value) => value !== null && value !== void 0 && value !== ""))];
}
function aliasKey(type, value) {
  return `${type}:${value}`;
}
function trackAliases(source = {}) {
  const isrc = normalizedIsrc3(source.isrc);
  const spotifyId = text(source.spotifyId ?? source.spotify_id);
  const amazonMusicId = text(
    source.amazonMusicId ?? source.amazon_music_id ?? source.amazonTrackId ?? source.amazon_track_id
  );
  const stationheadId = integerOrNull(source.stationheadId ?? source.stationhead_track_id);
  const legacyId = integerOrNull(source.legacyId ?? source.legacy_track_id);
  const title = text(source.title);
  const artist = text(source.artist ?? source.artist_name);
  const legacyName = normalizedLegacyTrack2(title, artist);
  const aliases = [
    isrc ? { type: "isrc", value: isrc } : null,
    spotifyId ? { type: "spotify_id", value: spotifyId } : null,
    stationheadId == null ? null : { type: "stationhead_track_id", value: String(stationheadId) },
    legacyId == null ? null : { type: "legacy_track_id", value: String(legacyId) },
    legacyName ? { type: "legacy_name", value: legacyName } : null,
    amazonMusicId ? { type: "amazon_music_id", value: amazonMusicId } : null
  ].filter(Boolean);
  const seen = /* @__PURE__ */ new Set();
  return aliases.filter((alias) => {
    const key = aliasKey(alias.type, alias.value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function buildTrackDescriptor(track = {}, details = {}, fallbackPosition = 0) {
  const source = {
    ...track,
    title: text(track.title) || text(details.title),
    artist: text(track.artist ?? track.artist_name) || text(details.artist)
  };
  const aliases = trackAliases(source);
  const canonicalAlias = aliases.find((alias) => alias.type !== "amazon_music_id") || null;
  return {
    ...track,
    position: integerOrNull(track.position) ?? fallbackPosition,
    isrc: normalizedIsrc3(track.isrc),
    spotify_id: text(track.spotify_id),
    amazon_music_id: text(
      track.amazonMusicId ?? track.amazon_music_id ?? track.amazonTrackId ?? track.amazon_track_id
    ),
    stationhead_track_id: integerOrNull(track.stationhead_track_id),
    title: text(source.title),
    artist: text(source.artist),
    aliases,
    canonicalKey: canonicalAlias ? aliasKey(canonicalAlias.type, canonicalAlias.value) : null,
    trackId: null
  };
}
var LOOKUP_CHUNK_SIZE;
var init_minute_facts_track_descriptor = __esm({
  "src/minute-facts-track-descriptor.js"() {
    init_shared_utils();
    __name(normalizedIsrc3, "normalizedIsrc");
    __name(normalizedLegacyTrack2, "normalizedLegacyTrack");
    LOOKUP_CHUNK_SIZE = 70;
    __name(chunks3, "chunks");
    __name(unique, "unique");
    __name(aliasKey, "aliasKey");
    __name(trackAliases, "trackAliases");
    __name(buildTrackDescriptor, "buildTrackDescriptor");
  }
});

// src/minute-track-write-statements.js
function checkpointTrackStatement(db, descriptor, observedAt) {
  const conditions = [];
  for (const column of ["isrc", "spotify_id", "stationhead_track_id", "title", "artist"]) {
    if (descriptor[column] != null) conditions.push(`${column} IS NULL`);
  }
  conditions.push("last_seen_at<=?");
  return db.prepare(`UPDATE sh_tracks SET
      isrc=COALESCE(isrc,?),spotify_id=COALESCE(spotify_id,?),
      stationhead_track_id=COALESCE(stationhead_track_id,?),
      title=COALESCE(title,?),artist=COALESCE(artist,?),last_seen_at=MAX(last_seen_at,?)
    WHERE id=? AND (
      ${conditions.join("\n      OR ")}
    )`).bind(
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    descriptor.trackId,
    observedAt - TRACK_SEEN_CHECKPOINT_MS
  );
}
function aliasObservationIsFresh(row, trackId, observedAt) {
  if (row?.last_seen_at == null || Number(row.track_id) !== trackId) return false;
  const lastSeen = Number(row.last_seen_at);
  return Number.isFinite(lastSeen) && observedAt - lastSeen < TRACK_SEEN_CHECKPOINT_MS;
}
var TRACK_SEEN_CHECKPOINT_MS;
var init_minute_track_write_statements = __esm({
  "src/minute-track-write-statements.js"() {
    TRACK_SEEN_CHECKPOINT_MS = 24 * 60 * 6e4;
    __name(checkpointTrackStatement, "checkpointTrackStatement");
    __name(aliasObservationIsFresh, "aliasObservationIsFresh");
  }
});

// src/minute-facts-track-resolution.js
async function timedStage(stage, context, operation) {
  const startedAt = Date.now();
  let outcome = "success";
  try {
    return await operation();
  } catch (error) {
    outcome = "error";
    throw error;
  } finally {
    const durationMs = Date.now() - startedAt;
    if (outcome === "error" || durationMs >= SLOW_STAGE_MS) {
      console.log(JSON.stringify({
        event: "minute_fact_stage_timing",
        stage,
        outcome,
        duration_ms: durationMs,
        channel_id: context?.channelId ?? null,
        minute_at: context?.minuteAt ?? null,
        queue_tracks: context?.queueTracks ?? 0,
        revision_id: context?.revisionId ?? null
      }));
    }
  }
}
async function batchRun2(db, statements, chunkSize = D1_BATCH_SIZE) {
  for (let index = 0; index < statements.length; index += chunkSize) {
    await db.batch(statements.slice(index, index + chunkSize));
  }
}
function mergeTrackMetadata(metadata, row) {
  const spotifyId = text(row?.spotify_id);
  if (!spotifyId) return;
  const existing = metadata.get(spotifyId) || {};
  metadata.set(spotifyId, {
    spotify_id: spotifyId,
    title: text(existing.title) || text(row?.title),
    artist: text(existing.artist) || text(row?.artist)
  });
}
async function loadTrackMetadataFromDb(db, ids, metadata) {
  if (!db || !ids.length) return metadata;
  for (const part of chunks3(ids)) {
    const placeholders4 = part.map(() => "?").join(",");
    try {
      const result = await db.prepare(`SELECT spotify_id,title,artist FROM sh_track_metadata
        WHERE spotify_id IN (${placeholders4})`).bind(...part).all();
      for (const row of result.results || []) mergeTrackMetadata(metadata, row);
    } catch {
      return metadata;
    }
  }
  return metadata;
}
async function loadTrackMetadata(db, fallbackDb, tracks) {
  const ids = unique((tracks || []).filter((track) => !text(track?.title) || !text(track?.artist ?? track?.artist_name)).map((track) => text(track?.spotify_id)));
  if (!ids.length) return /* @__PURE__ */ new Map();
  const metadata = await loadTrackMetadataFromDb(db, ids, /* @__PURE__ */ new Map());
  if (!fallbackDb || fallbackDb === db) return metadata;
  const incomplete = ids.filter((spotifyId) => {
    const row = metadata.get(spotifyId);
    return !text(row?.title) || !text(row?.artist);
  });
  return loadTrackMetadataFromDb(fallbackDb, incomplete, metadata);
}
async function loadAliasMap(db, descriptors, observations) {
  const groups = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    for (const alias of descriptor.aliases) {
      if (!groups.has(alias.type)) groups.set(alias.type, /* @__PURE__ */ new Set());
      groups.get(alias.type).add(alias.value);
    }
  }
  const resultMap = /* @__PURE__ */ new Map();
  for (const [type, valuesSet] of groups) {
    const values = [...valuesSet];
    for (const part of chunks3(values)) {
      const placeholders4 = part.map(() => "?").join(",");
      const result = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders4})`).bind(type, ...part).all();
      for (const row of result.results || []) {
        const key = aliasKey(row.alias_type, row.alias_value);
        resultMap.set(key, Number(row.track_id));
        observations.set(key, row);
      }
    }
  }
  return resultMap;
}
async function loadTrackColumnMap(db, column, values) {
  const allowed = /* @__PURE__ */ new Set(["canonical_key", "isrc", "spotify_id"]);
  if (!allowed.has(column)) throw new Error(`unsupported track lookup column: ${column}`);
  const resultMap = /* @__PURE__ */ new Map();
  for (const part of chunks3(unique(values))) {
    if (!part.length) continue;
    const placeholders4 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT id,${column} AS lookup_value FROM sh_tracks
      WHERE ${column} IN (${placeholders4})`).bind(...part).all();
    for (const row of result.results || []) {
      if (row.lookup_value != null) resultMap.set(String(row.lookup_value), Number(row.id));
    }
  }
  return resultMap;
}
function assignKnownTrackIds(descriptors, maps) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases) {
      const id = maps.aliases.get(aliasKey(alias.type, alias.value));
      if (Number.isFinite(id)) {
        descriptor.trackId = id;
        break;
      }
    }
    if (descriptor.trackId == null && descriptor.isrc) {
      descriptor.trackId = maps.isrc.get(descriptor.isrc) ?? null;
    }
    if (descriptor.trackId == null && descriptor.spotify_id) {
      descriptor.trackId = maps.spotify.get(descriptor.spotify_id) ?? null;
    }
    if (descriptor.trackId == null && descriptor.canonicalKey) {
      descriptor.trackId = maps.canonical.get(descriptor.canonicalKey) ?? null;
    }
  }
}
async function resolveTracksBulk(db, oldDb, tracks, observedAt, context = {}) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const metadata = await timedStage("load_track_metadata", context, () => loadTrackMetadata(db, oldDb, tracks));
  const descriptors = (tracks || []).map((track, index) => buildTrackDescriptor(
    track,
    metadata.get(String(track?.spotify_id || "")) || {},
    index
  ));
  const observations = /* @__PURE__ */ new Map();
  const aliases = await timedStage("load_track_aliases", context, () => loadAliasMap(db, descriptors, observations));
  const emptyMap = /* @__PURE__ */ new Map();
  assignKnownTrackIds(descriptors, { aliases, isrc: emptyMap, spotify: emptyMap, canonical: emptyMap });
  const withoutAliases = descriptors.filter((track) => track.trackId == null);
  const [isrc, spotify, canonical2] = await timedStage("load_track_identities", context, () => Promise.all([
    loadTrackColumnMap(db, "isrc", withoutAliases.map((track) => track.isrc)),
    loadTrackColumnMap(db, "spotify_id", withoutAliases.map((track) => track.spotify_id)),
    loadTrackColumnMap(db, "canonical_key", withoutAliases.map((track) => track.canonicalKey))
  ]));
  assignKnownTrackIds(descriptors, { aliases, isrc, spotify, canonical: canonical2 });
  const unresolvedByCanonical = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (descriptor.trackId == null && descriptor.canonicalKey && !unresolvedByCanonical.has(descriptor.canonicalKey)) {
      unresolvedByCanonical.set(descriptor.canonicalKey, descriptor);
    }
  }
  const unresolved = [...unresolvedByCanonical.values()];
  if (unresolved.length) {
    await timedStage("insert_missing_tracks", context, () => batchRun2(db, unresolved.map((track) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
        canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?,?,?,?)`).bind(
      track.canonicalKey,
      track.isrc,
      track.spotify_id,
      track.stationhead_track_id,
      track.title,
      track.artist,
      observedAt,
      observedAt
    ))));
    const [createdCanonical, createdIsrc, createdSpotify] = await timedStage(
      "reload_inserted_tracks",
      context,
      () => Promise.all([
        loadTrackColumnMap(db, "canonical_key", unresolved.map((track) => track.canonicalKey)),
        loadTrackColumnMap(db, "isrc", unresolved.map((track) => track.isrc)),
        loadTrackColumnMap(db, "spotify_id", unresolved.map((track) => track.spotify_id))
      ])
    );
    assignKnownTrackIds(descriptors, {
      aliases,
      isrc: new Map([...isrc, ...createdIsrc]),
      spotify: new Map([...spotify, ...createdSpotify]),
      canonical: new Map([...canonical2, ...createdCanonical])
    });
  }
  const representativeById = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (Number.isFinite(descriptor.trackId) && !representativeById.has(descriptor.trackId)) {
      representativeById.set(descriptor.trackId, descriptor);
    }
  }
  const updates = [...representativeById.values()].map((track) => checkpointTrackStatement(db, track, observedAt));
  const aliasStatements = [];
  const seenAliases = /* @__PURE__ */ new Set();
  for (const descriptor of descriptors) {
    if (!Number.isFinite(descriptor.trackId)) continue;
    for (const alias of descriptor.aliases) {
      const key = aliasKey(alias.type, alias.value);
      if (seenAliases.has(key)) continue;
      seenAliases.add(key);
      if (aliasObservationIsFresh(observations.get(key), descriptor.trackId, observedAt)) continue;
      aliasStatements.push(db.prepare(`INSERT INTO sh_track_aliases(
          alias_type,alias_value,track_id,first_seen_at,last_seen_at
        ) VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
          last_seen_at=excluded.last_seen_at
        WHERE excluded.last_seen_at-sh_track_aliases.last_seen_at>=?`).bind(alias.type, alias.value, descriptor.trackId, observedAt, observedAt, TRACK_SEEN_CHECKPOINT_MS));
    }
  }
  await timedStage("update_tracks_and_aliases", context, () => batchRun2(db, [...updates, ...aliasStatements]));
  return descriptors;
}
function missingRevisionPositions(tracks, existingRows = []) {
  const existing = new Set((existingRows || []).map((row) => integerOrNull(row.position)).filter((value) => value != null));
  return (tracks || []).filter((track) => !existing.has(integerOrNull(track.position)));
}
var D1_BATCH_SIZE, SLOW_STAGE_MS;
var init_minute_facts_track_resolution = __esm({
  "src/minute-facts-track-resolution.js"() {
    init_minute_track_write_statements();
    init_minute_facts_track_descriptor();
    D1_BATCH_SIZE = 35;
    SLOW_STAGE_MS = 250;
    __name(timedStage, "timedStage");
    __name(batchRun2, "batchRun");
    __name(mergeTrackMetadata, "mergeTrackMetadata");
    __name(loadTrackMetadataFromDb, "loadTrackMetadataFromDb");
    __name(loadTrackMetadata, "loadTrackMetadata");
    __name(loadAliasMap, "loadAliasMap");
    __name(loadTrackColumnMap, "loadTrackColumnMap");
    __name(assignKnownTrackIds, "assignKnownTrackIds");
    __name(resolveTracksBulk, "resolveTracksBulk");
    __name(missingRevisionPositions, "missingRevisionPositions");
  }
});

// src/minute-track-resolution-optimized.js
function normalizedIsrc4(value) {
  return text(value)?.toUpperCase() || null;
}
function mergeMetadata(current, fallback) {
  if (!fallback) return current || {};
  if (!current) return fallback;
  return {
    ...fallback,
    ...current,
    title: current.title || fallback.title || null,
    artist: current.artist || fallback.artist || null
  };
}
async function metadataRows(db, spotifyIds) {
  if (!db?.prepare || !spotifyIds.length) return [];
  const rows = [];
  for (const part of chunks3(spotifyIds)) {
    const placeholders4 = part.map(() => "?").join(",");
    const result = await db.prepare(`SELECT spotify_id,title,artist
      FROM sh_track_metadata WHERE spotify_id IN (${placeholders4})`).bind(...part).all();
    rows.push(...result.results || []);
  }
  return rows;
}
async function loadUnresolvedMetadata(db, fallbackDb, descriptors) {
  const spotifyIds = unique(descriptors.map((descriptor) => text(descriptor.spotify_id)));
  if (!spotifyIds.length) return /* @__PURE__ */ new Map();
  let primaryRows = [];
  try {
    primaryRows = await metadataRows(db, spotifyIds);
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ""))) throw error;
  }
  const primary = new Map(primaryRows.map((row) => [String(row.spotify_id), row]));
  const incomplete = spotifyIds.filter((spotifyId) => {
    const row = primary.get(String(spotifyId));
    return !row?.title || !row?.artist;
  });
  if (!fallbackDb?.prepare || fallbackDb === db || !incomplete.length) return primary;
  try {
    const fallbackRows = await metadataRows(fallbackDb, incomplete);
    for (const row of fallbackRows) {
      const key = String(row.spotify_id);
      primary.set(key, mergeMetadata(primary.get(key), row));
    }
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ""))) throw error;
  }
  return primary;
}
function aliasPairs(descriptors) {
  const pairs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const descriptor of descriptors) {
    for (const alias of descriptor.aliases || []) {
      const key = aliasKey(alias.type, alias.value);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push(alias);
    }
  }
  return pairs;
}
function aliasValuesByType(descriptors) {
  const grouped = /* @__PURE__ */ new Map();
  for (const alias of aliasPairs(descriptors)) {
    const values = grouped.get(alias.type) || [];
    values.push(alias.value);
    grouped.set(alias.type, values);
  }
  return grouped;
}
async function loadAliasMap2(db, descriptors, observations) {
  const result = /* @__PURE__ */ new Map();
  for (const [aliasType, values] of aliasValuesByType(descriptors)) {
    for (const part of chunks3(values, ALIAS_VALUE_CHUNK_SIZE)) {
      const placeholders4 = part.map(() => "?").join(",");
      const rows = await db.prepare(`SELECT alias_type,alias_value,track_id,last_seen_at
        FROM sh_track_aliases
        WHERE alias_type=? AND alias_value IN (${placeholders4})`).bind(aliasType, ...part).all();
      for (const row of rows.results || []) {
        const key = aliasKey(row.alias_type, row.alias_value);
        result.set(key, integerOrNull(row.track_id));
        observations.set(key, row);
      }
    }
  }
  return result;
}
async function addUnaliasedIsrcRows(db, descriptors, aliases) {
  const missing = descriptors.filter((descriptor) => descriptor.isrc && !aliases.has(aliasKey("isrc", normalizedIsrc4(descriptor.isrc))) && (descriptor.aliases || []).some((alias) => aliases.has(aliasKey(alias.type, alias.value))));
  if (!missing.length) return aliases;
  const identities = await loadTrackIdentityMap(db, missing);
  for (const descriptor of missing) {
    const key = aliasKey("isrc", normalizedIsrc4(descriptor.isrc));
    if (identities.has(key)) aliases.set(key, identities.get(key));
  }
  return aliases;
}
function assignAliases(descriptors, aliases) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases || []) {
      const trackId = aliases.get(aliasKey(alias.type, alias.value));
      if (trackId != null) {
        descriptor.trackId = trackId;
        break;
      }
    }
  }
}
function identityQuery(descriptors) {
  const canonicalKeys = unique(descriptors.map((value) => text(value.canonicalKey)));
  const isrcs = unique(descriptors.map((value) => normalizedIsrc4(value.isrc)));
  const spotifyIds = unique(descriptors.map((value) => text(value.spotify_id)));
  const stationheadIds = unique(descriptors.map((value) => integerOrNull(value.stationhead_track_id)));
  const bindings = [];
  const clauses = [];
  const add = /* @__PURE__ */ __name((column, values) => {
    if (!values.length) return;
    clauses.push(`${column} IN (${values.map(() => "?").join(",")})`);
    bindings.push(...values);
  }, "add");
  add("canonical_key", canonicalKeys);
  add("isrc", isrcs);
  add("spotify_id", spotifyIds);
  add("stationhead_track_id", stationheadIds);
  return clauses.length ? { clauses, bindings } : null;
}
function addTrackIdentityRows(map, rows) {
  for (const row of rows || []) {
    const id = integerOrNull(row.id);
    if (id == null) continue;
    if (row.canonical_key) map.set(`canonical:${row.canonical_key}`, id);
    const isrc = normalizedIsrc4(row.isrc);
    if (isrc) map.set(aliasKey("isrc", isrc), id);
    const spotifyId = text(row.spotify_id);
    if (spotifyId) map.set(aliasKey("spotify_id", spotifyId), id);
    const stationheadId = integerOrNull(row.stationhead_track_id);
    if (stationheadId != null) map.set(aliasKey("stationhead_track_id", String(stationheadId)), id);
  }
}
async function loadTrackIdentityMap(db, descriptors) {
  const map = /* @__PURE__ */ new Map();
  for (const part of chunks3(descriptors, IDENTITY_DESCRIPTOR_CHUNK_SIZE)) {
    const query = identityQuery(part);
    if (!query) continue;
    const result = await db.prepare(`SELECT id,canonical_key,isrc,spotify_id,stationhead_track_id
      FROM sh_tracks WHERE ${query.clauses.join(" OR ")}`).bind(...query.bindings).all();
    addTrackIdentityRows(map, result.results);
  }
  return map;
}
function assignTrackRows(descriptors, identities) {
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null) continue;
    for (const alias of descriptor.aliases || []) {
      const id = identities.get(aliasKey(alias.type, alias.value));
      if (id != null) {
        descriptor.trackId = id;
        break;
      }
    }
    if (descriptor.trackId == null && descriptor.canonicalKey) {
      descriptor.trackId = identities.get(`canonical:${descriptor.canonicalKey}`) ?? null;
    }
  }
}
async function runStatementBatches(db, statements, statementLimit) {
  for (const part of chunks3(statements, statementLimit)) {
    if (part.length) await db.batch(part);
  }
}
async function insertTracks(db, descriptors, observedAt) {
  const statements = descriptors.filter((descriptor) => descriptor.trackId == null && descriptor.canonicalKey).map((descriptor) => db.prepare(`INSERT OR IGNORE INTO sh_tracks(
        canonical_key,isrc,spotify_id,stationhead_track_id,title,artist,first_seen_at,last_seen_at
      ) VALUES(?,?,?,?,?,?,?,?)`).bind(
    descriptor.canonicalKey,
    descriptor.isrc,
    descriptor.spotify_id,
    descriptor.stationhead_track_id,
    descriptor.title,
    descriptor.artist,
    observedAt,
    observedAt
  ));
  await runStatementBatches(db, statements, TRACK_INSERT_BATCH_LIMIT);
}
async function persistTrackAliases(db, descriptors, observedAt, observations) {
  const uniqueTracks = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (descriptor.trackId != null && !uniqueTracks.has(descriptor.trackId)) {
      uniqueTracks.set(descriptor.trackId, descriptor);
    }
  }
  const trackStatements = [];
  const aliasStatements = [];
  for (const descriptor of uniqueTracks.values()) {
    trackStatements.push(checkpointTrackStatement(db, descriptor, observedAt));
    for (const alias of descriptor.aliases || []) {
      const key = aliasKey(alias.type, alias.value);
      if (aliasObservationIsFresh(observations.get(key), descriptor.trackId, observedAt)) continue;
      aliasStatements.push(db.prepare(`INSERT INTO sh_track_aliases(
          alias_type,alias_value,track_id,first_seen_at,last_seen_at
        ) VALUES(?,?,?,?,?) ON CONFLICT(alias_type,alias_value) DO UPDATE SET
          last_seen_at=excluded.last_seen_at
        WHERE excluded.track_id=sh_track_aliases.track_id
          AND excluded.last_seen_at-sh_track_aliases.last_seen_at>=?`).bind(
        alias.type,
        alias.value,
        descriptor.trackId,
        observedAt,
        observedAt,
        TRACK_SEEN_CHECKPOINT_MS
      ));
    }
  }
  await runSubstage(
    "persist_track_rows",
    () => runStatementBatches(db, trackStatements, TRACK_UPDATE_BATCH_LIMIT)
  );
  await runSubstage(
    "persist_alias_rows",
    () => runStatementBatches(db, aliasStatements, ALIAS_UPSERT_BATCH_LIMIT)
  );
}
async function runSubstage(name, operation) {
  try {
    return await operation();
  } catch (error) {
    const wrapped = new Error(`${name}: ${String(error?.message || error)}`);
    wrapped.cause = error;
    throw wrapped;
  }
}
async function resolveTracksAliasFirst(db, fallbackDb, tracks, observedAt) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const observations = /* @__PURE__ */ new Map();
  let descriptors = tracks.map((track, index) => buildTrackDescriptor(track, {}, index));
  assignAliases(descriptors, await runSubstage(
    "load_alias_map_initial",
    async () => addUnaliasedIsrcRows(db, descriptors, await loadAliasMap2(db, descriptors, observations))
  ));
  const unresolvedIndexes = [];
  for (let index = 0; index < descriptors.length; index += 1) {
    if (descriptors[index].trackId == null) unresolvedIndexes.push(index);
  }
  if (unresolvedIndexes.length) {
    const unresolved2 = unresolvedIndexes.map((index) => descriptors[index]);
    const metadata = await runSubstage(
      "load_unresolved_metadata",
      () => loadUnresolvedMetadata(db, fallbackDb, unresolved2)
    );
    descriptors = descriptors.map((descriptor, index) => {
      if (!unresolvedIndexes.includes(index)) return descriptor;
      const spotifyId = text(tracks[index]?.spotify_id);
      return buildTrackDescriptor(tracks[index], spotifyId ? metadata.get(spotifyId) : {}, index);
    });
    const enrichedUnresolved = descriptors.filter((descriptor) => descriptor.trackId == null);
    assignAliases(enrichedUnresolved, await runSubstage(
      "load_alias_map_enriched",
      async () => addUnaliasedIsrcRows(db, enrichedUnresolved, await loadAliasMap2(db, enrichedUnresolved, observations))
    ));
  }
  const stillMissing = descriptors.filter((descriptor) => descriptor.trackId == null);
  if (stillMissing.length) {
    await runSubstage("insert_tracks", () => insertTracks(db, stillMissing, observedAt));
    const identities = await runSubstage(
      "load_track_identity_map",
      () => loadTrackIdentityMap(db, stillMissing)
    );
    assignTrackRows(stillMissing, identities);
  }
  const unresolved = descriptors.filter((descriptor) => descriptor.trackId == null);
  if (unresolved.length) {
    throw new Error(`failed to resolve ${unresolved.length} queue track identities`);
  }
  await runSubstage("persist_track_aliases", () => persistTrackAliases(db, descriptors, observedAt, observations));
  return descriptors;
}
var D1_SAFE_BOUND_PARAMETERS, IDENTITY_BINDINGS_PER_DESCRIPTOR, TRACK_INSERT_BINDINGS, TRACK_UPDATE_BINDINGS, ALIAS_UPSERT_BINDINGS, ALIAS_VALUE_CHUNK_SIZE, IDENTITY_DESCRIPTOR_CHUNK_SIZE, TRACK_INSERT_BATCH_LIMIT, TRACK_UPDATE_BATCH_LIMIT, ALIAS_UPSERT_BATCH_LIMIT;
var init_minute_track_resolution_optimized = __esm({
  "src/minute-track-resolution-optimized.js"() {
    init_minute_track_write_statements();
    init_minute_facts_track_descriptor();
    D1_SAFE_BOUND_PARAMETERS = 80;
    IDENTITY_BINDINGS_PER_DESCRIPTOR = 4;
    TRACK_INSERT_BINDINGS = 8;
    TRACK_UPDATE_BINDINGS = 8;
    ALIAS_UPSERT_BINDINGS = 6;
    ALIAS_VALUE_CHUNK_SIZE = D1_SAFE_BOUND_PARAMETERS - 1;
    IDENTITY_DESCRIPTOR_CHUNK_SIZE = Math.floor(
      D1_SAFE_BOUND_PARAMETERS / IDENTITY_BINDINGS_PER_DESCRIPTOR
    );
    TRACK_INSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_INSERT_BINDINGS);
    TRACK_UPDATE_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / TRACK_UPDATE_BINDINGS);
    ALIAS_UPSERT_BATCH_LIMIT = Math.floor(D1_SAFE_BOUND_PARAMETERS / ALIAS_UPSERT_BINDINGS);
    __name(normalizedIsrc4, "normalizedIsrc");
    __name(mergeMetadata, "mergeMetadata");
    __name(metadataRows, "metadataRows");
    __name(loadUnresolvedMetadata, "loadUnresolvedMetadata");
    __name(aliasPairs, "aliasPairs");
    __name(aliasValuesByType, "aliasValuesByType");
    __name(loadAliasMap2, "loadAliasMap");
    __name(addUnaliasedIsrcRows, "addUnaliasedIsrcRows");
    __name(assignAliases, "assignAliases");
    __name(identityQuery, "identityQuery");
    __name(addTrackIdentityRows, "addTrackIdentityRows");
    __name(loadTrackIdentityMap, "loadTrackIdentityMap");
    __name(assignTrackRows, "assignTrackRows");
    __name(runStatementBatches, "runStatementBatches");
    __name(insertTracks, "insertTracks");
    __name(persistTrackAliases, "persistTrackAliases");
    __name(runSubstage, "runSubstage");
    __name(resolveTracksAliasFirst, "resolveTracksAliasFirst");
  }
});

// src/minute-partial-revision.js
async function findReusableRevision(db, input) {
  return db.prepare(`SELECT r.id,r.status,r.effective_at,r.item_count,
      COALESCE(r.materialized_item_count,0) AS materialized_item_count
    FROM sh_queue_revisions r
    WHERE r.channel_id=? AND r.structural_hash=? AND r.session_id IS ? AND r.queue_start_time IS ?
      AND r.status IN ('complete','pending')
    ORDER BY CASE r.status WHEN 'complete' THEN 0 ELSE 1 END,r.effective_at DESC,r.id DESC
    LIMIT 1`).bind(input.channelId, input.structuralHash, input.sessionId, input.queueStart).first();
}
async function updateRevisionCoverage(db, revisionId, materializedCount, totalCount) {
  const complete = materializedCount >= totalCount ? 1 : 0;
  try {
    await db.prepare(`UPDATE sh_queue_revisions SET
        item_count=MAX(item_count,?),
        materialized_item_count=MAX(COALESCE(materialized_item_count,0),?),
        coverage_complete=?,status='complete'
      WHERE id=? AND (
        item_count<? OR COALESCE(materialized_item_count,0)<?
        OR coverage_complete IS NOT ? OR status IS NOT 'complete'
      )`).bind(
      totalCount,
      materializedCount,
      complete,
      revisionId,
      totalCount,
      materializedCount,
      complete
    ).run();
  } catch (error) {
    if (!/no such column/i.test(String(error?.message || ""))) throw error;
    await db.prepare(`UPDATE sh_queue_revisions SET item_count=MAX(item_count,?),status='complete'
      WHERE id=? AND (item_count<? OR status IS NOT 'complete')`).bind(totalCount, revisionId, totalCount).run();
  }
}
async function createPartialRevision(db, oldDb, input) {
  const { channelId, stationId, sessionId, queue, observedAt, receivedAt } = input;
  const payload = queueStructurePayload2(queue);
  const structuralHash = await queueStructuralHash2(queue, payload);
  const queueStart = timestampMs(queue?.start_time);
  const visibleCount = payload.tracks.length;
  const totalCount = Math.max(
    visibleCount,
    integerOrNull(queue?.total_track_count) ?? visibleCount
  );
  const context = {
    channelId,
    minuteAt: minuteBucket(observedAt),
    queueTracks: visibleCount,
    revisionId: null
  };
  let revision = await timedStage("find_queue_revision", context, () => findReusableRevision(db, {
    channelId,
    sessionId,
    queueStart,
    structuralHash
  }));
  const created = !revision;
  const storedMaterializedCount = Number(revision?.materialized_item_count || 0);
  if (revision?.status === "complete" && storedMaterializedCount >= visibleCount) {
    return {
      revisionId: Number(revision.id),
      created: false,
      resumed: false,
      materializedCount: storedMaterializedCount,
      totalCount,
      coverageComplete: storedMaterializedCount >= totalCount
    };
  }
  const distinctPositions = new Set(payload.tracks.map((track) => track.position)).size;
  if (!revision && typeof db.batch === "function" && visibleCount <= ATOMIC_COMPLETE_REVISION_MAX_ITEMS && distinctPositions === visibleCount) {
    const missing2 = await timedStage("resolve_tracks_alias_first", context, () => resolveMissingQueueRevisionTracks(
      payload.tracks,
      [],
      (tracks) => resolveTracksAliasFirst(db, oldDb, tracks, observedAt)
    ));
    const byPosition2 = new Map((queue?.tracks || []).map((track, index) => [
      integerOrNull(track?.position) ?? index,
      track
    ]));
    const revisionKey = { channelId, observedAt, structuralHash };
    const coverageComplete = visibleCount >= totalCount;
    const statements2 = [
      insertCompleteQueueRevisionStatement(db, {
        sessionId,
        channelId,
        stationId,
        queueId: integerOrNull(queue?.queue_id),
        queueStart,
        observedAt,
        receivedAt,
        structuralHash,
        itemCount: totalCount,
        materializedCount: visibleCount,
        coverageComplete
      }),
      ...missing2.map((track) => queueRevisionItemStatement(
        db,
        queueRevisionIdByUniqueKey(revisionKey),
        track,
        integerOrNull(byPosition2.get(track.position)?.bite_count),
        { updateBite: true }
      )),
      completeQueueRevisionGuardStatement(db, {
        ...revisionKey,
        itemCount: totalCount,
        materializedCount: visibleCount,
        coverageComplete
      })
    ];
    let inserted = true;
    try {
      await timedStage("insert_queue_revision", context, () => db.batch(statements2));
    } catch (error) {
      if (!/no such column/i.test(String(error?.message || ""))) throw error;
      inserted = false;
    }
    if (inserted) {
      revision = await findStoredQueueRevision(db, {
        channelId,
        observedAt,
        structuralHash
      });
      if (revision?.status !== "complete") throw new Error("failed to create or resume partial queue revision");
      context.revisionId = Number(revision.id);
      return {
        revisionId: Number(revision.id),
        created: true,
        resumed: false,
        materializedCount: visibleCount,
        totalCount,
        coverageComplete
      };
    }
  }
  if (!revision) {
    await timedStage("insert_queue_revision", context, () => insertPendingQueueRevision(db, {
      sessionId,
      channelId,
      stationId,
      queueId: integerOrNull(queue?.queue_id),
      queueStart,
      observedAt,
      receivedAt,
      structuralHash,
      itemCount: totalCount
    }));
    revision = await findReusableRevision(db, {
      channelId,
      sessionId,
      queueStart,
      structuralHash
    });
  }
  const revisionId = Number(revision?.id);
  if (!Number.isFinite(revisionId)) throw new Error("failed to create or resume partial queue revision");
  context.revisionId = revisionId;
  const existingResult = await timedStage("load_revision_progress", context, () => loadQueueRevisionPositions(db, revisionId));
  const existingRows = existingResult.results || [];
  const missing = await timedStage("resolve_tracks_alias_first", context, () => resolveMissingQueueRevisionTracks(
    payload.tracks,
    existingRows,
    (tracks) => resolveTracksAliasFirst(db, oldDb, tracks, observedAt)
  ));
  const byPosition = new Map((queue?.tracks || []).map((track, index) => [
    integerOrNull(track?.position) ?? index,
    track
  ]));
  const statements = missing.map((track) => queueRevisionItemStatement(
    db,
    revisionId,
    track,
    integerOrNull(byPosition.get(track.position)?.bite_count),
    { updateBite: true }
  ));
  if (statements.length) {
    await timedStage("write_revision_items", context, () => batchRun2(db, statements));
  }
  const materializedCount = existingRows.length + missing.length;
  if (materializedCount < visibleCount) {
    throw new Error(`partial queue revision ${revisionId} incomplete: ${materializedCount}/${visibleCount}`);
  }
  await timedStage("complete_queue_revision", context, () => updateRevisionCoverage(
    db,
    revisionId,
    materializedCount,
    totalCount
  ));
  return {
    revisionId,
    created,
    resumed: existingRows.length > 0,
    materializedCount,
    totalCount,
    coverageComplete: materializedCount >= totalCount
  };
}
var init_minute_partial_revision = __esm({
  "src/minute-partial-revision.js"() {
    init_minute_facts_normalize();
    init_minute_queue_revision_lookup();
    init_minute_queue_revision_progress();
    init_minute_queue_revision_insert();
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_facts_track_resolution();
    init_minute_track_resolution_optimized();
    __name(findReusableRevision, "findReusableRevision");
    __name(updateRevisionCoverage, "updateRevisionCoverage");
    __name(createPartialRevision, "createPartialRevision");
  }
});

// src/minute-facts-legacy-revision.js
async function updatePlaybackState(db, input) {
  const { channelId, sessionId, revisionId, queueStartTime, observedAt, isPaused } = input;
  const previous = Object.hasOwn(input, "previous") ? input.previous : await db.prepare("SELECT * FROM sh_playback_current WHERE channel_id=?").bind(channelId).first();
  const paused = booleanCode(isPaused) === 1;
  const delayed = previous && observedAt < Number(previous.last_observed_at || 0);
  if (delayed) return { ...previous, current_position: null, delayed: true };
  const revisionChanged = Number(previous?.revision_id || 0) !== Number(revisionId || 0);
  const sameQueueInstance = Boolean(previous) && Number(previous.session_id || 0) === Number(sessionId || 0) && Number(previous.queue_start_time || 0) === Number(queueStartTime || 0);
  const resetPauseState = revisionChanged && !sameQueueInstance;
  let pausedTotal = resetPauseState ? 0 : Number(previous?.paused_total_ms || 0);
  let pauseStartedAt = resetPauseState ? paused ? observedAt : null : integerOrNull(previous?.pause_started_at);
  const wasPaused = resetPauseState ? false : Number(previous?.is_paused || 0) === 1;
  if (!resetPauseState && !wasPaused && paused) pauseStartedAt = observedAt;
  if (!resetPauseState && wasPaused && !paused) {
    if (pauseStartedAt != null) pausedTotal += Math.max(0, observedAt - pauseStartedAt);
    pauseStartedAt = null;
  }
  const activePause = paused && pauseStartedAt != null ? Math.max(0, observedAt - pauseStartedAt) : 0;
  const elapsed = queueStartTime == null ? null : Math.max(0, observedAt - queueStartTime - pausedTotal - activePause);
  let currentItem = null;
  let currentPosition = null;
  if (elapsed != null) {
    currentItem = await db.prepare(`SELECT position,track_id,schedule_valid
      FROM sh_queue_revision_items
      WHERE revision_id=? AND schedule_valid=1
        AND playback_offset_ms<=? AND playback_offset_ms+duration_ms>?
      ORDER BY position ASC LIMIT 1`).bind(revisionId, elapsed, elapsed).first();
    currentPosition = integerOrNull(currentItem?.position);
  }
  await db.prepare(`INSERT INTO sh_playback_current(
      channel_id,session_id,revision_id,queue_start_time,is_paused,paused_total_ms,
      pause_started_at,last_observed_at,current_position
    ) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
      session_id=excluded.session_id,revision_id=excluded.revision_id,
      queue_start_time=excluded.queue_start_time,is_paused=excluded.is_paused,
      paused_total_ms=excluded.paused_total_ms,pause_started_at=excluded.pause_started_at,
      last_observed_at=excluded.last_observed_at,current_position=excluded.current_position
    WHERE excluded.last_observed_at>=sh_playback_current.last_observed_at
      AND (
        excluded.session_id IS NOT sh_playback_current.session_id
        OR excluded.revision_id IS NOT sh_playback_current.revision_id
        OR excluded.queue_start_time IS NOT sh_playback_current.queue_start_time
        OR excluded.is_paused IS NOT sh_playback_current.is_paused
        OR excluded.paused_total_ms IS NOT sh_playback_current.paused_total_ms
        OR excluded.pause_started_at IS NOT sh_playback_current.pause_started_at
        OR excluded.current_position IS NOT sh_playback_current.current_position
        OR excluded.last_observed_at-sh_playback_current.last_observed_at>=?
      )`).bind(
    channelId,
    sessionId,
    revisionId,
    queueStartTime,
    paused ? 1 : 0,
    pausedTotal,
    pauseStartedAt,
    observedAt,
    currentPosition,
    PLAYBACK_STATE_HEARTBEAT_MS
  ).run();
  return {
    revision_id: revisionId,
    is_paused: paused ? 1 : 0,
    current_position: currentPosition,
    current_track_id: integerOrNull(currentItem?.track_id),
    current_schedule_valid: Number(currentItem?.schedule_valid || 0),
    delayed: false
  };
}
async function writeCurrentBite(db, input) {
  const { channelId, stationId, revisionId, position, observedAt, queue } = input;
  if (position == null) return null;
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  const indexedTrack = tracks[position];
  const sourceTrack = indexedTrack && (integerOrNull(indexedTrack.position) ?? position) === position ? indexedTrack : tracks.find((track, index) => (integerOrNull(track?.position) ?? index) === position);
  const biteCount = integerOrNull(sourceTrack?.bite_count);
  if (biteCount == null) return null;
  let trackId = integerOrNull(input.trackId);
  if (!Object.hasOwn(input, "trackId")) {
    const item = await db.prepare(`SELECT track_id FROM sh_queue_revision_items
      WHERE revision_id=? AND position=?`).bind(revisionId, position).first();
    trackId = integerOrNull(item?.track_id);
  }
  const occurrenceKey = `revision:${revisionId}:${position}`;
  const trackKey2 = String(
    sourceTrack?.queue_track_id ?? sourceTrack?.stationhead_track_id ?? sourceTrack?.spotify_id ?? sourceTrack?.isrc ?? `track:${revisionId}:${position}`
  );
  await db.prepare(`INSERT OR IGNORE INTO sh_track_counter_changes(
      observed_at,occurrence_key,channel_id,station_id,queue_id,queue_start_time,
      queue_position,queue_track_id,stationhead_track_id,spotify_id,isrc,
      queue_revision_id,track_id,track_key,count_value,source,source_record_id
    ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
    WHERE ? IS NOT (
      SELECT count_value FROM sh_track_counter_current WHERE occurrence_key=?
    )
    AND NOT EXISTS (
      SELECT 1 FROM sh_queue_revision_items
      WHERE revision_id=? AND position=? AND bite_count=?
    )`).bind(
    integerOrNull(observedAt),
    occurrenceKey,
    integerOrNull(channelId),
    integerOrNull(stationId),
    integerOrNull(queue?.queue_id),
    timestampMs(queue?.start_time),
    integerOrNull(position),
    integerOrNull(sourceTrack?.queue_track_id),
    integerOrNull(sourceTrack?.stationhead_track_id),
    text(sourceTrack?.spotify_id),
    text(sourceTrack?.isrc),
    integerOrNull(revisionId),
    trackId,
    trackKey2,
    biteCount,
    "live_collector",
    `live:${channelId}:${revisionId}:${position}:${observedAt}:${biteCount}`,
    biteCount,
    occurrenceKey,
    integerOrNull(revisionId),
    integerOrNull(position),
    biteCount
  ).run();
  return biteCount;
}
var PLAYBACK_STATE_HEARTBEAT_MS;
var init_minute_facts_legacy_revision = __esm({
  "src/minute-facts-legacy-revision.js"() {
    init_minute_queue_revision_insert();
    init_minute_facts_normalize();
    init_minute_facts_legacy_resolve();
    PLAYBACK_STATE_HEARTBEAT_MS = 20 * 6e4;
    __name(updatePlaybackState, "updatePlaybackState");
    __name(writeCurrentBite, "writeCurrentBite");
  }
});

// ../packages/sh-shared/dashboard-chart-support.mjs
function finite2(value) {
  if (value === null || value === void 0 || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function fiveMinuteBucket(value) {
  const timestamp2 = finite2(value);
  return timestamp2 == null ? null : Math.floor(timestamp2 / FIVE_MINUTE_MS) * FIVE_MINUTE_MS;
}
function directFiveMinuteStreamHistory(rows) {
  const byBucket = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const bucket = fiveMinuteBucket(row?.observed_at);
    const streamCount = finite2(row?.current_stream_count);
    if (bucket == null || streamCount == null) continue;
    byBucket.set(bucket, { bucket, streamCount });
  }
  const points = [...byBucket.values()].sort((left, right) => left.bucket - right.bucket);
  const output = [];
  for (let index = 3; index < points.length; index += 1) {
    const window = points.slice(index - 3, index + 1);
    let totalDelta = 0;
    let valid = true;
    for (let offset = 1; offset < window.length; offset += 1) {
      const previous = window[offset - 1];
      const current = window[offset];
      if (current.bucket - previous.bucket !== FIVE_MINUTE_MS) {
        valid = false;
        break;
      }
      const delta = current.streamCount - previous.streamCount;
      if (!Number.isFinite(delta) || delta < 0) {
        valid = false;
        break;
      }
      totalDelta += delta;
    }
    if (!valid) continue;
    output.push({
      observed_at: window.at(-1).bucket,
      stream_delta: totalDelta / 3,
      sample_count: 3
    });
  }
  return output;
}
var MINUTE_MS5, FIVE_MINUTE_MS;
var init_dashboard_chart_support = __esm({
  "../packages/sh-shared/dashboard-chart-support.mjs"() {
    MINUTE_MS5 = 6e4;
    FIVE_MINUTE_MS = 5 * MINUTE_MS5;
    __name(finite2, "finite");
    __name(fiveMinuteBucket, "fiveMinuteBucket");
    __name(directFiveMinuteStreamHistory, "directFiveMinuteStreamHistory");
  }
});

// ../packages/sh-shared/dashboard-daily-summaries.mjs
function finite3(value) {
  if (value === null || value === void 0 || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function dayText(value) {
  return new Date(value).toISOString().slice(0, 10);
}
function utcDayStarts(now = Date.now()) {
  const currentStart = Math.floor(now / DAY_MS3) * DAY_MS3;
  return {
    currentStart,
    yesterdayStart: currentStart - DAY_MS3,
    dayBeforeYesterdayStart: currentStart - 2 * DAY_MS3,
    threeDaysAgoStart: currentStart - 3 * DAY_MS3
  };
}
function summaryFor(byPeriod, start, end) {
  const periodKey = dayText(start);
  const row = byPeriod.get(periodKey);
  return {
    period_key: periodKey,
    start_at: start,
    end_at: end,
    member_growth: finite3(row?.member_growth),
    stream_growth: finite3(row?.stream_growth),
    listener_avg: finite3(row?.listener_avg)
  };
}
function dashboardDailySummaries(rows, starts) {
  const byPeriod = new Map((Array.isArray(rows) ? rows : []).map((row) => [String(row?.period_key || ""), row]).filter(([periodKey]) => periodKey));
  return {
    timezone: "UTC",
    source: "sh_daily_summary",
    current_day_start: starts.currentStart,
    yesterday: summaryFor(byPeriod, starts.yesterdayStart, starts.currentStart),
    day_before_yesterday: summaryFor(byPeriod, starts.dayBeforeYesterdayStart, starts.yesterdayStart),
    three_days_ago: summaryFor(byPeriod, starts.threeDaysAgoStart, starts.dayBeforeYesterdayStart)
  };
}
async function readDashboardDailySummaries(db, starts) {
  if (!db) return { ...dashboardDailySummaries([], starts), setup_required: true };
  try {
    const result = await db.prepare(DAILY_SUMMARY_SQL).bind(
      dayText(starts.threeDaysAgoStart),
      dayText(starts.dayBeforeYesterdayStart),
      dayText(starts.yesterdayStart)
    ).all();
    return dashboardDailySummaries(result.results || [], starts);
  } catch (error) {
    if (/no such table/i.test(String(error?.message || error))) {
      return { ...dashboardDailySummaries([], starts), setup_required: true };
    }
    throw error;
  }
}
async function loadDashboardDailySummaries(db, now = Date.now()) {
  const starts = utcDayStarts(now);
  if (cache.dayStart === starts.currentStart && cache.value && cache.expiresAt > now) return cache.value;
  if (cache.dayStart === starts.currentStart && cache.pending) return cache.pending;
  cache.dayStart = starts.currentStart;
  cache.pending = readDashboardDailySummaries(db, starts).then((value) => {
    cache.value = value;
    cache.expiresAt = Date.now() + CACHE_MS;
    return value;
  }).finally(() => {
    cache.pending = null;
  });
  return cache.pending;
}
var DAY_MS3, CACHE_MS, cache, DAILY_SUMMARY_SQL;
var init_dashboard_daily_summaries = __esm({
  "../packages/sh-shared/dashboard-daily-summaries.mjs"() {
    DAY_MS3 = 864e5;
    CACHE_MS = 5 * 6e4;
    cache = { dayStart: null, value: null, expiresAt: 0, pending: null };
    DAILY_SUMMARY_SQL = `SELECT period_key,stream_growth,member_growth,listener_avg
  FROM sh_daily_summary
  WHERE period_key IN (?,?,?)
  ORDER BY period_key ASC`;
    __name(finite3, "finite");
    __name(dayText, "dayText");
    __name(utcDayStarts, "utcDayStarts");
    __name(summaryFor, "summaryFor");
    __name(dashboardDailySummaries, "dashboardDailySummaries");
    __name(readDashboardDailySummaries, "readDashboardDailySummaries");
    __name(loadDashboardDailySummaries, "loadDashboardDailySummaries");
  }
});

// ../packages/sh-shared/dashboard-prediction.mjs
function num2(value) {
  if (value === void 0 || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function linearRegressionModel(rows = []) {
  const points = (Array.isArray(rows) ? rows : []).map((row) => ({ t: num2(row?.observed_at), y: num2(row?.current_stream_count) })).filter((point) => point.t != null && point.y != null).sort((left, right) => left.t - right.t);
  if (points.length < 5) return null;
  const firstT = points[0].t;
  const spanMs = points.at(-1).t - firstT;
  if (spanMs < 15 * 6e4) return null;
  const xs = points.map((point) => (point.t - firstT) / 36e5);
  const ys = points.map((point) => point.y);
  const xMean = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / ys.length;
  let covariance = 0;
  let variance = 0;
  for (let index = 0; index < xs.length; index += 1) {
    covariance += (xs[index] - xMean) * (ys[index] - yMean);
    variance += (xs[index] - xMean) ** 2;
  }
  if (variance <= 0) return null;
  const ratePerHour = covariance / variance;
  if (!Number.isFinite(ratePerHour) || ratePerHour <= 0) return null;
  return {
    latest: points.at(-1).y,
    ratePerHour,
    sampleCount: points.length,
    spanHours: spanMs / 36e5
  };
}
function aggregateRegressionModel(row) {
  const sampleCount = num2(row?.sample_count);
  const firstT = num2(row?.first_t);
  const lastT = num2(row?.last_t);
  const xMean = num2(row?.x_mean);
  const yMean = num2(row?.y_mean);
  const xyMean = num2(row?.xy_mean);
  const xxMean = num2(row?.xx_mean);
  const latest = num2(row?.latest_y);
  if (sampleCount == null || sampleCount < 5 || firstT == null || lastT == null || latest == null) return null;
  const spanMs = lastT - firstT;
  if (spanMs < 15 * 6e4 || [xMean, yMean, xyMean, xxMean].some((value) => value == null)) return null;
  const covariance = xyMean - xMean * yMean;
  const variance = xxMean - xMean * xMean;
  if (!Number.isFinite(variance) || variance <= 0) return null;
  const ratePerHour = covariance / variance;
  if (!Number.isFinite(ratePerHour) || ratePerHour <= 0) return null;
  return {
    latest,
    ratePerHour,
    sampleCount,
    spanHours: spanMs / 36e5
  };
}
function predictionFromModel(model, goal, now) {
  if (!model || !goal || goal <= 0) return null;
  const remaining = Math.max(0, goal - model.latest);
  return {
    goal,
    eta: remaining === 0 ? now : now + remaining / model.ratePerHour * 36e5,
    rate_per_hour: model.ratePerHour,
    remaining,
    sample_count: model.sampleCount,
    span_hours: model.spanHours
  };
}
function linearRegressionPredictions(rows, goals, now = Date.now()) {
  const model = linearRegressionModel(rows);
  return (Array.isArray(goals) ? goals : []).map((goal) => predictionFromModel(model, num2(goal), now)).filter(Boolean);
}
function linearRegressionPredictionsFromAggregate(row, goals, now = Date.now()) {
  const model = aggregateRegressionModel(row);
  return (Array.isArray(goals) ? goals : []).map((goal) => predictionFromModel(model, num2(goal), now)).filter(Boolean);
}
function dashboardGoalTargets(current, configuredGoal, {
  step = ROUND_GOAL_STEP,
  count: count2 = ROUND_GOAL_COUNT
} = {}) {
  const currentValue = num2(current);
  const configured = num2(configuredGoal);
  const targets = /* @__PURE__ */ new Set();
  if (configured != null && configured > 0) targets.add(configured);
  if (currentValue == null || currentValue < 0 || step <= 0 || count2 <= 0) {
    return [...targets].sort((left, right) => left - right);
  }
  const firstRoundGoal = Math.floor(currentValue / step + 1) * step;
  for (let index = 0; index < count2; index += 1) targets.add(firstRoundGoal + index * step);
  return [...targets].sort((left, right) => left - right);
}
function dashboardGoalPredictions({
  rows,
  aggregate,
  current,
  configuredGoal,
  now = Date.now(),
  useAggregate = false
} = {}) {
  const goals = dashboardGoalTargets(current, configuredGoal);
  const predictions = useAggregate ? linearRegressionPredictionsFromAggregate(aggregate, goals, now) : linearRegressionPredictions(rows, goals, now);
  const configured = num2(configuredGoal);
  return {
    goalPrediction: predictions.find((prediction) => prediction.goal === configured) || null,
    goalPredictions: predictions
  };
}
var ROUND_GOAL_STEP, ROUND_GOAL_COUNT;
var init_dashboard_prediction = __esm({
  "../packages/sh-shared/dashboard-prediction.mjs"() {
    ROUND_GOAL_STEP = 5e6;
    ROUND_GOAL_COUNT = 3;
    __name(num2, "num");
    __name(linearRegressionModel, "linearRegressionModel");
    __name(aggregateRegressionModel, "aggregateRegressionModel");
    __name(predictionFromModel, "predictionFromModel");
    __name(linearRegressionPredictions, "linearRegressionPredictions");
    __name(linearRegressionPredictionsFromAggregate, "linearRegressionPredictionsFromAggregate");
    __name(dashboardGoalTargets, "dashboardGoalTargets");
    __name(dashboardGoalPredictions, "dashboardGoalPredictions");
  }
});

// ../packages/sh-shared/stationhead-source.mjs
function normalizeStationheadSource(value) {
  const key = String(value || "").trim().toLowerCase();
  return SOURCE_ALIASES[key] || null;
}
function stationheadSourceProfile(value) {
  const source = normalizeStationheadSource(value);
  return source ? STATIONHEAD_SOURCE_PROFILES[source] : null;
}
function requireStationheadSourceProfile(value) {
  const profile = stationheadSourceProfile(value);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(value || "<empty>")}`);
  return profile;
}
var SOURCE_ALIASES, STATIONHEAD_SOURCE_PROFILES;
var init_stationhead_source = __esm({
  "../packages/sh-shared/stationhead-source.mjs"() {
    SOURCE_ALIASES = Object.freeze({
      buddies: "buddies",
      buddy46: "buddies",
      sakurazaka: "buddies",
      ohisama: "ohisama",
      hinata: "ohisama",
      hinatazaka: "ohisama",
      nogizaka: "nogizaka",
      nogizaka46smej: "nogizaka"
    });
    STATIONHEAD_SOURCE_PROFILES = Object.freeze({
      buddies: Object.freeze({
        source: "buddies",
        collectionPriority: 0,
        channelAlias: "buddies",
        dbBinding: "BUDDIES_DB",
        modelKey: "dashboard",
        publicationCadenceSeconds: 300,
        playbackHotKey: "stationhead/buddies/playback-state.json",
        readModelHotKey: "stationhead/buddies/dashboard-hot-state.json",
        collectorStateHotKey: null
      }),
      ohisama: Object.freeze({
        source: "ohisama",
        collectionPriority: 1,
        priorityRetryKey: "stationhead/ohisama/priority-retry.json",
        channelAlias: "ohisama",
        dbBinding: "OHISAMA_DB",
        modelKey: "hinata",
        publicationCadenceSeconds: 300,
        playbackHotKey: "stationhead/ohisama/playback-state.json",
        readModelHotKey: "stationhead/ohisama/read-model-hot-state.json",
        collectorStateHotKey: "stationhead/ohisama/collector-state.json"
      }),
      nogizaka: Object.freeze({
        source: "nogizaka",
        collectionPriority: 2,
        channelAlias: "nogizaka46smej",
        dbBinding: "OTHER_DB",
        modelKey: "nogizaka-listening-party",
        publicationCadenceSeconds: 60,
        playbackHotKey: "stationhead/nogizaka/playback-state.json",
        readModelHotKey: "stationhead/nogizaka/read-model-hot-state.json",
        collectorStateHotKey: null
      })
    });
    __name(normalizeStationheadSource, "normalizeStationheadSource");
    __name(stationheadSourceProfile, "stationheadSourceProfile");
    __name(requireStationheadSourceProfile, "requireStationheadSourceProfile");
  }
});

// ../packages/sh-shared/canonical-track-rows.mjs
function canonicalTrackPresentationSql(whereClause) {
  return `SELECT
  t.id AS track_id,
  COALESCE(
    d.isrc,
    NULLIF(UPPER(REPLACE(REPLACE(TRIM(t.isrc),'-',''),' ','')),''),
    NULLIF(UPPER(REPLACE(REPLACE(TRIM(m.isrc),'-',''),' ','')),'')
  ) AS isrc,
  COALESCE(
    NULLIF(TRIM(d.spotify_id),''),
    NULLIF(TRIM(t.spotify_id),''),
    NULLIF(TRIM(m.spotify_id),'')
  ) AS spotify_id,
  COALESCE(
    CASE WHEN d.title IS NULL OR TRIM(d.title)='' THEN NULL ELSE TRIM(d.title) END,
    CASE WHEN m.title IS NULL OR TRIM(m.title)='' OR TRIM(m.title)=TRIM(m.spotify_id)
      THEN NULL ELSE TRIM(m.title) END,
    CASE WHEN t.title IS NULL OR TRIM(t.title)='' OR TRIM(t.title)=TRIM(t.spotify_id)
      THEN NULL ELSE TRIM(t.title) END
  ) AS title,
  COALESCE(
    CASE WHEN d.artist IS NULL OR TRIM(d.artist)='' THEN NULL ELSE TRIM(d.artist) END,
    CASE WHEN m.artist IS NULL OR TRIM(m.artist)='' OR TRIM(m.artist)=TRIM(m.spotify_id)
        OR TRIM(m.artist) GLOB 'JP[A-Z0-9]*'
      THEN NULL ELSE TRIM(m.artist) END,
    CASE WHEN t.artist IS NULL OR TRIM(t.artist)='' OR TRIM(t.artist)=TRIM(t.spotify_id)
        OR TRIM(t.artist) GLOB 'JP[A-Z0-9]*'
      THEN NULL ELSE TRIM(t.artist) END
  ) AS artist,
  COALESCE(
    NULLIF(TRIM(d.thumbnail_url),''),
    NULLIF(TRIM(m.thumbnail_url),'')
  ) AS thumbnail_url,
  MAX(
    COALESCE(d.metadata_fetched_at,0),
    COALESCE(m.fetched_at,0),
    COALESCE(t.last_seen_at,0)
  ) AS fetched_at
FROM sh_tracks AS t
LEFT JOIN sh_track_dictionary AS d
  ON d.isrc=UPPER(REPLACE(REPLACE(TRIM(t.isrc),'-',''),' ',''))
LEFT JOIN sh_track_metadata AS m
  ON m.spotify_id=COALESCE(
    NULLIF(TRIM(d.spotify_id),''),
    NULLIF(TRIM(t.spotify_id),'')
  )
WHERE ${whereClause}`;
}
function positiveInteger2(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function text4(value) {
  const normalized = String(value ?? "").trim();
  return normalized || null;
}
function normalizedIsrc5(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || null;
}
function placeholders(count2) {
  return Array.from({ length: count2 }, () => "?").join(",");
}
function missingCanonicalSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
async function queryRows(db, sql, bindings) {
  const statement = db.prepare(sql).bind(...bindings);
  if (typeof statement?.all !== "function") return [];
  const result = await statement.all();
  return Array.isArray(result?.results) ? result.results : [];
}
async function queryChunked(db, values, sqlForChunk, chunkSize) {
  const rows = [];
  for (let offset = 0; offset < values.length; offset += chunkSize) {
    const chunk = values.slice(offset, offset + chunkSize);
    rows.push(...await queryRows(db, sqlForChunk(chunk), chunk));
  }
  return rows;
}
async function canonicalRowsByTrackIds(db, trackIds, chunkSize) {
  return queryChunked(db, trackIds, (chunk) => canonicalTrackPresentationSql(
    `t.id IN (${placeholders(chunk.length)})`
  ), chunkSize);
}
async function canonicalRowsByIsrcs(db, isrcs, chunkSize) {
  const [direct, viaDictionary] = await Promise.all([
    queryChunked(db, isrcs, (chunk) => `SELECT id AS track_id
      FROM sh_tracks WHERE isrc IN (${placeholders(chunk.length)})`, chunkSize),
    queryChunked(db, isrcs, (chunk) => `SELECT t.id AS track_id
      FROM sh_track_dictionary AS d
      INNER JOIN sh_tracks AS t ON t.spotify_id=d.spotify_id
      WHERE d.isrc IN (${placeholders(chunk.length)})
        AND d.spotify_id IS NOT NULL AND TRIM(d.spotify_id)<>''`, chunkSize)
  ]);
  const trackIds = [...new Set([...direct, ...viaDictionary].map((row) => positiveInteger2(row?.track_id)).filter(Boolean))];
  return canonicalRowsByTrackIds(db, trackIds, chunkSize);
}
function canonicalRow(row) {
  if (!row || typeof row !== "object") return null;
  const trackId = positiveInteger2(row.track_id);
  if (trackId == null) return null;
  return {
    track_id: trackId,
    stationhead_track_id: positiveInteger2(row.stationhead_track_id),
    isrc: normalizedIsrc5(row.isrc),
    spotify_id: text4(row.spotify_id),
    title: text4(row.title),
    artist: text4(row.artist),
    thumbnail_url: text4(row.thumbnail_url)
  };
}
function canonicalIndexes(rows) {
  const byTrackId = /* @__PURE__ */ new Map();
  const byStationhead = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  for (const raw of rows) {
    const row = canonicalRow(raw);
    if (!row) continue;
    byTrackId.set(row.track_id, row);
    if (row.stationhead_track_id != null) byStationhead.set(row.stationhead_track_id, row);
    if (row.isrc) byIsrc.set(row.isrc, row);
    if (row.spotify_id) bySpotify.set(row.spotify_id, row);
  }
  return { byTrackId, byStationhead, byIsrc, bySpotify };
}
function preferredCanonical(row, indexes) {
  const direct = indexes.byTrackId.get(positiveInteger2(row?.track_id));
  if (direct) return direct;
  const stationhead = indexes.byStationhead.get(positiveInteger2(row?.stationhead_track_id));
  if (stationhead) return stationhead;
  const isrc = normalizedIsrc5(row?.isrc);
  if (isrc && indexes.byIsrc.has(isrc)) return indexes.byIsrc.get(isrc);
  const spotifyId = text4(row?.spotify_id);
  return spotifyId ? indexes.bySpotify.get(spotifyId) || null : null;
}
function applyCanonical(row, canonical2) {
  if (!canonical2) return row;
  const nextTrackId = canonical2.track_id;
  const nextTitle = canonical2.title || row?.title || null;
  const nextArtist = canonical2.artist || row?.artist || null;
  const nextThumbnailUrl = canonical2.thumbnail_url || row?.thumbnail_url || null;
  const nextIsrc = canonical2.isrc || normalizedIsrc5(row?.isrc) || null;
  const nextSpotifyId = canonical2.spotify_id || text4(row?.spotify_id);
  if (positiveInteger2(row?.track_id) === nextTrackId && (row?.title || null) === nextTitle && (row?.artist || null) === nextArtist && (row?.thumbnail_url || null) === nextThumbnailUrl && normalizedIsrc5(row?.isrc) === nextIsrc && text4(row?.spotify_id) === nextSpotifyId) return row;
  return {
    ...row,
    track_id: nextTrackId,
    title: nextTitle,
    artist: nextArtist,
    thumbnail_url: nextThumbnailUrl,
    isrc: nextIsrc,
    spotify_id: nextSpotifyId
  };
}
function applyCanonicalIndexes(rows, indexes) {
  let changed = false;
  const resolved = rows.map((row) => {
    const next = applyCanonical(row, preferredCanonical(row, indexes));
    if (next !== row) changed = true;
    return next;
  });
  return changed ? resolved : rows;
}
function supportsCanonicalQueries(db) {
  return Boolean(db?.prepare && typeof db.batch === "function");
}
function unresolvedRows(rows, indexes) {
  return rows.filter((row) => !preferredCanonical(row, indexes));
}
async function dictionarySpotifyIdentityMappings(db, spotifyIds, chunkSize) {
  const dictionaryRows = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT isrc,spotify_id AS alias_value
      FROM sh_track_dictionary
      WHERE spotify_id IN (${placeholders(chunk.length)})
        AND spotify_id IS NOT NULL AND TRIM(spotify_id)<>''`,
    chunkSize
  );
  const isrcs = [...new Set(dictionaryRows.map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean))];
  if (!isrcs.length) return [];
  const aliasRows = await queryChunked(
    db,
    isrcs,
    (chunk) => `SELECT track_id,alias_value AS isrc
      FROM sh_track_aliases
      WHERE alias_type='isrc' AND alias_value IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const trackByIsrc = new Map(aliasRows.map((row) => [normalizedIsrc5(row?.isrc), positiveInteger2(row?.track_id)]).filter(([isrc, trackId]) => isrc && trackId != null));
  const unresolvedIsrcs = isrcs.filter((isrc) => !trackByIsrc.has(isrc));
  if (unresolvedIsrcs.length) {
    const directRows = await queryChunked(
      db,
      unresolvedIsrcs,
      (chunk) => `SELECT id AS track_id,isrc
        FROM sh_tracks WHERE isrc IN (${placeholders(chunk.length)})`,
      chunkSize
    );
    for (const row of directRows) {
      const isrc = normalizedIsrc5(row?.isrc);
      const trackId = positiveInteger2(row?.track_id);
      if (isrc && trackId != null) trackByIsrc.set(isrc, trackId);
    }
  }
  return dictionaryRows.flatMap((row) => {
    const aliasValue = text4(row?.alias_value);
    const trackId = trackByIsrc.get(normalizedIsrc5(row?.isrc));
    return aliasValue && trackId != null ? [{ track_id: trackId, alias_value: aliasValue }] : [];
  });
}
async function spotifyIdentityMappings(db, spotifyIds, chunkSize) {
  const direct = await queryChunked(
    db,
    spotifyIds,
    (chunk) => `SELECT id AS track_id,spotify_id AS alias_value
      FROM sh_tracks WHERE spotify_id IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const directValues = new Set(direct.map((row) => text4(row?.alias_value)).filter(Boolean));
  const unresolvedAliases = spotifyIds.filter((spotifyId) => !directValues.has(spotifyId));
  if (!unresolvedAliases.length) return direct;
  const aliases = await queryChunked(
    db,
    unresolvedAliases,
    (chunk) => `SELECT track_id,alias_value
      FROM sh_track_aliases
      WHERE alias_type='spotify_id' AND alias_value IN (${placeholders(chunk.length)})`,
    chunkSize
  );
  const resolvedValues = /* @__PURE__ */ new Set([
    ...directValues,
    ...aliases.map((row) => text4(row?.alias_value)).filter(Boolean)
  ]);
  const unresolvedDictionary = spotifyIds.filter((spotifyId) => !resolvedValues.has(spotifyId));
  if (!unresolvedDictionary.length) return [...direct, ...aliases];
  const dictionary = await dictionarySpotifyIdentityMappings(db, unresolvedDictionary, chunkSize);
  return [...direct, ...aliases, ...dictionary];
}
function applySpotifyIdentityMappings(indexes, mappings) {
  for (const mapping of mappings) {
    const aliasValue = text4(mapping?.alias_value);
    const trackId = positiveInteger2(mapping?.track_id);
    if (!aliasValue || trackId == null) continue;
    const canonical2 = indexes.byTrackId.get(trackId);
    if (canonical2) indexes.bySpotify.set(aliasValue, canonical2);
  }
}
async function canonicalizeTrackRows(db, rows = [], { chunkSize = DEFAULT_CHUNK_SIZE, seedRows = [] } = {}) {
  if (!supportsCanonicalQueries(db) || !Array.isArray(rows) || !rows.length) return rows;
  const boundedChunkSize = Math.max(1, Math.min(80, Math.trunc(Number(chunkSize) || DEFAULT_CHUNK_SIZE)));
  try {
    const canonicalRows = Array.isArray(seedRows) ? [...seedRows] : [];
    let indexes = canonicalIndexes(canonicalRows);
    let unresolved = unresolvedRows(rows, indexes);
    const trackIds = [...new Set(unresolved.map((row) => positiveInteger2(row?.track_id)).filter(Boolean))];
    const stationheadIds = [...new Set(unresolved.filter((row) => positiveInteger2(row?.track_id) == null).map((row) => positiveInteger2(row?.stationhead_track_id)).filter(Boolean))];
    const stationheadMappings = await queryChunked(
      db,
      stationheadIds,
      (chunk) => `SELECT id AS track_id,stationhead_track_id
        FROM sh_tracks WHERE stationhead_track_id IN (${placeholders(chunk.length)})`,
      boundedChunkSize
    );
    const stationheadByTrackId = /* @__PURE__ */ new Map();
    for (const mapping of stationheadMappings) {
      const mappedTrackId = positiveInteger2(mapping?.track_id);
      const stationheadTrackId = positiveInteger2(mapping?.stationhead_track_id);
      if (mappedTrackId != null && stationheadTrackId != null) {
        stationheadByTrackId.set(mappedTrackId, stationheadTrackId);
      }
    }
    const canonicalTrackIds = [.../* @__PURE__ */ new Set([
      ...trackIds,
      ...stationheadByTrackId.keys()
    ])].filter((trackId) => !indexes.byTrackId.has(trackId));
    const byTrack = await canonicalRowsByTrackIds(db, canonicalTrackIds, boundedChunkSize);
    canonicalRows.push(...byTrack.map((row) => ({
      ...row,
      stationhead_track_id: stationheadByTrackId.get(positiveInteger2(row?.track_id)) || null
    })));
    indexes = canonicalIndexes(canonicalRows);
    unresolved = unresolvedRows(rows, indexes);
    const isrcs = [...new Set(unresolved.map((row) => normalizedIsrc5(row?.isrc)).filter(Boolean))];
    if (isrcs.length) {
      canonicalRows.push(...await canonicalRowsByIsrcs(db, isrcs, boundedChunkSize));
      indexes = canonicalIndexes(canonicalRows);
    }
    unresolved = unresolvedRows(rows, indexes);
    const spotifyIds = [...new Set(unresolved.map((row) => text4(row?.spotify_id)).filter(Boolean))];
    if (spotifyIds.length) {
      const spotifyMappings = await spotifyIdentityMappings(db, spotifyIds, boundedChunkSize);
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => positiveInteger2(row?.track_id)).filter(Boolean))].filter((trackId) => !indexes.byTrackId.has(trackId));
      if (mappedTrackIds.length) {
        canonicalRows.push(...await canonicalRowsByTrackIds(db, mappedTrackIds, boundedChunkSize));
        indexes = canonicalIndexes(canonicalRows);
      }
      applySpotifyIdentityMappings(indexes, spotifyMappings);
    }
    return applyCanonicalIndexes(rows, indexes);
  } catch (error) {
    if (missingCanonicalSchema(error)) return rows;
    throw error;
  }
}
var DEFAULT_CHUNK_SIZE;
var init_canonical_track_rows = __esm({
  "../packages/sh-shared/canonical-track-rows.mjs"() {
    __name(canonicalTrackPresentationSql, "canonicalTrackPresentationSql");
    DEFAULT_CHUNK_SIZE = 60;
    __name(positiveInteger2, "positiveInteger");
    __name(text4, "text");
    __name(normalizedIsrc5, "normalizedIsrc");
    __name(placeholders, "placeholders");
    __name(missingCanonicalSchema, "missingCanonicalSchema");
    __name(queryRows, "queryRows");
    __name(queryChunked, "queryChunked");
    __name(canonicalRowsByTrackIds, "canonicalRowsByTrackIds");
    __name(canonicalRowsByIsrcs, "canonicalRowsByIsrcs");
    __name(canonicalRow, "canonicalRow");
    __name(canonicalIndexes, "canonicalIndexes");
    __name(preferredCanonical, "preferredCanonical");
    __name(applyCanonical, "applyCanonical");
    __name(applyCanonicalIndexes, "applyCanonicalIndexes");
    __name(supportsCanonicalQueries, "supportsCanonicalQueries");
    __name(unresolvedRows, "unresolvedRows");
    __name(dictionarySpotifyIdentityMappings, "dictionarySpotifyIdentityMappings");
    __name(spotifyIdentityMappings, "spotifyIdentityMappings");
    __name(applySpotifyIdentityMappings, "applySpotifyIdentityMappings");
    __name(canonicalizeTrackRows, "canonicalizeTrackRows");
  }
});

// src/playback-track-metadata.js
function missingPresentation(track) {
  return Boolean(text(track?.spotify_id) && (!text(track?.title) || !text(track?.artist)));
}
function authoritativeSpotifyRow(row) {
  return ["spotify_oembed", "isrc_peer"].includes(text(row?.source));
}
function trustedCanonicalSeed(track) {
  return Number(track?.track_id) > 0 && !trackNeedsHydration(track) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
function trustedAggregateSeed(track) {
  return Number(track?.track_id) > 0 && text(track?.title) && text(track?.artist) && Number(track?.presentation_version) === CANONICAL_PRESENTATION_VERSION;
}
function markCanonicalPresentation(rows) {
  return (rows || []).map((row) => Number(row?.track_id) > 0 && !trackNeedsHydration(row) ? { ...row, presentation_version: CANONICAL_PRESENTATION_VERSION } : row);
}
function pruneFailureCache(now) {
  for (const [spotifyId, retryAt] of failedUntil) {
    if (retryAt <= now) failedUntil.delete(spotifyId);
  }
  while (failedUntil.size > FAILURE_CACHE_MAX) {
    failedUntil.delete(failedUntil.keys().next().value);
  }
}
function mergePresentation(tracks, rows) {
  if (!rows?.length) return tracks;
  const bySpotify = new Map(rows.map((row) => [text(row?.spotify_id), row]).filter(([id]) => id));
  let changed = false;
  const merged = tracks.map((track) => {
    const row = bySpotify.get(text(track?.spotify_id));
    if (!row) return track;
    const authoritative = authoritativeSpotifyRow(row);
    const title = authoritative ? text(row?.title) || text(track?.title) : text(track?.title) || text(row?.title);
    const artist = authoritative ? text(row?.artist) || text(track?.artist) : text(track?.artist) || text(row?.artist);
    const thumbnailUrl = authoritative ? text(row?.thumbnail_url) || text(track?.thumbnail_url) : text(track?.thumbnail_url) || text(row?.thumbnail_url);
    const isrc = text(track?.isrc) || text(row?.isrc);
    if (title === text(track?.title) && artist === text(track?.artist) && thumbnailUrl === text(track?.thumbnail_url) && isrc === text(track?.isrc)) return track;
    changed = true;
    return {
      ...track,
      title,
      artist,
      thumbnail_url: thumbnailUrl,
      isrc
    };
  });
  return changed ? merged : tracks;
}
async function loadStoredPresentation(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  const placeholders4 = spotifyIds.map(() => "?").join(",");
  const result = await db.prepare(`SELECT spotify_id,isrc,title,artist,thumbnail_url,source,fetched_at
    FROM sh_track_metadata WHERE spotify_id IN (${placeholders4})`).bind(...spotifyIds).all();
  return result.results || [];
}
function metadataStatement(db, row) {
  return db.prepare(`INSERT INTO sh_track_metadata(
      spotify_id,isrc,title,artist,display_title,thumbnail_url,spotify_url,source,fetched_at,raw_json
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(spotify_id) DO UPDATE SET
      isrc=COALESCE(sh_track_metadata.isrc,excluded.isrc),
      title=CASE WHEN excluded.title IS NOT NULL AND (
          sh_track_metadata.title IS NULL OR TRIM(sh_track_metadata.title)=''
          OR sh_track_metadata.title=sh_track_metadata.spotify_id
          OR (excluded.source IN ('spotify_oembed','isrc_peer')
            AND excluded.fetched_at>=sh_track_metadata.fetched_at)
        ) THEN excluded.title ELSE sh_track_metadata.title END,
      artist=CASE WHEN excluded.artist IS NOT NULL AND (
          sh_track_metadata.artist IS NULL OR TRIM(sh_track_metadata.artist)=''
          OR sh_track_metadata.artist=sh_track_metadata.spotify_id
          OR sh_track_metadata.artist GLOB 'JP[A-Z0-9]*'
          OR (excluded.source IN ('spotify_oembed','isrc_peer')
            AND excluded.fetched_at>=sh_track_metadata.fetched_at)
        ) THEN excluded.artist ELSE sh_track_metadata.artist END,
      display_title=CASE WHEN excluded.display_title IS NOT NULL
          AND (sh_track_metadata.display_title IS NULL OR TRIM(sh_track_metadata.display_title)=''
            OR (excluded.source IN ('spotify_oembed','isrc_peer')
              AND excluded.fetched_at>=sh_track_metadata.fetched_at))
        THEN excluded.display_title ELSE sh_track_metadata.display_title END,
      thumbnail_url=CASE WHEN excluded.thumbnail_url IS NOT NULL
          AND (sh_track_metadata.thumbnail_url IS NULL OR TRIM(sh_track_metadata.thumbnail_url)=''
            OR (excluded.source IN ('spotify_oembed','isrc_peer')
              AND excluded.fetched_at>=sh_track_metadata.fetched_at))
        THEN excluded.thumbnail_url ELSE sh_track_metadata.thumbnail_url END,
      spotify_url=COALESCE(sh_track_metadata.spotify_url,excluded.spotify_url),
      source=excluded.source,
      fetched_at=MAX(sh_track_metadata.fetched_at,excluded.fetched_at),
      raw_json=excluded.raw_json`).bind(
    row.spotify_id,
    row.isrc || null,
    row.title,
    row.artist,
    row.display_title || null,
    row.thumbnail_url || null,
    row.spotify_url || null,
    row.source || "spotify_oembed",
    Number(row.fetched_at) || Date.now(),
    JSON.stringify(row.raw || {})
  );
}
async function resolveMissingSpotifyPresentation(db, tracks = [], { skipStoredLookup = false, requestTimeoutMs = 8e3 } = {}) {
  if (!db?.prepare || !tracks.length) return tracks;
  let resolved = tracks.map(sanitizeMetadataRow);
  const visible = resolved.slice(0, VISIBLE_TRACK_LIMIT);
  const candidateIds = [...new Set(visible.filter(missingPresentation).map((track) => text(track.spotify_id)).filter(Boolean))];
  if (!candidateIds.length) return resolved;
  try {
    if (!skipStoredLookup) {
      resolved = mergePresentation(resolved, await loadStoredPresentation(db, candidateIds));
    }
    const now = Date.now();
    pruneFailureCache(now);
    const retryable2 = [...new Set(resolved.slice(0, VISIBLE_TRACK_LIMIT).filter(missingPresentation).map((track) => text(track.spotify_id)).filter((spotifyId) => spotifyId && (failedUntil.get(spotifyId) || 0) <= now))].slice(0, EXTERNAL_LOOKUP_LIMIT);
    if (!retryable2.length) return resolved;
    const sourceById = new Map(resolved.map((track) => [text(track?.spotify_id), track]).filter(([id]) => id));
    const fetched = [];
    for (const spotifyId of retryable2) {
      const source = sourceById.get(spotifyId) || { spotify_id: spotifyId };
      const metadata = await fetchTrackMetadata(source, {
        collectionSignal: null,
        requestTimeoutMs: Math.max(1e3, Math.min(15e3, Number(requestTimeoutMs) || 8e3))
      });
      if (!metadata?.title || !metadata?.artist) {
        failedUntil.set(spotifyId, now + FAILURE_RETRY_MS2);
        continue;
      }
      failedUntil.delete(spotifyId);
      fetched.push(metadata);
    }
    if (!fetched.length) return resolved;
    if (typeof db.batch === "function") {
      await db.batch(fetched.map((row) => metadataStatement(db, row)));
    } else {
      for (const row of fetched) await metadataStatement(db, row).run();
    }
    return mergePresentation(resolved, fetched);
  } catch (error) {
    console.warn(JSON.stringify({
      event: "playback_spotify_metadata_repair_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return resolved;
  }
}
async function hydratePlaybackTrackMetadata(db, tracks = [], previous = []) {
  if (!tracks.length) return tracks;
  const clean = tracks.map(sanitizeMetadataRow);
  const seedRows = previous.map(sanitizeMetadataRow).filter(trustedCanonicalSeed);
  const canonical2 = markCanonicalPresentation(await canonicalizeTrackRows(db, clean, { seedRows }));
  return resolveMissingSpotifyPresentation(db, canonical2, { skipStoredLookup: true });
}
async function hydratePlaybackAggregates(db, daily, likes, queue = []) {
  const dailyEntries = Object.entries(daily?.tracks || {});
  const likeEntries = Object.entries(likes || {});
  const rows = [...dailyEntries, ...likeEntries].map(([, row]) => sanitizeMetadataRow(row));
  const seedRows = [...queue, ...rows].map(sanitizeMetadataRow).filter(trustedAggregateSeed);
  const hydrated = markCanonicalPresentation(await canonicalizeTrackRows(db, rows, { seedRows }));
  const dailyRows = hydrated.slice(0, dailyEntries.length);
  const likeRows = hydrated.slice(dailyEntries.length);
  return {
    daily: { ...daily, tracks: Object.fromEntries(dailyEntries.map(([key], index) => [key, dailyRows[index]])) },
    likes: Object.fromEntries(likeEntries.map(([key], index) => [key, likeRows[index]]))
  };
}
var VISIBLE_TRACK_LIMIT, EXTERNAL_LOOKUP_LIMIT, FAILURE_RETRY_MS2, FAILURE_CACHE_MAX, CANONICAL_PRESENTATION_VERSION, failedUntil;
var init_playback_track_metadata = __esm({
  "src/playback-track-metadata.js"() {
    init_canonical_track_rows();
    init_track_metadata();
    init_track_metadata_quality();
    init_shared_utils();
    VISIBLE_TRACK_LIMIT = 6;
    EXTERNAL_LOOKUP_LIMIT = 2;
    FAILURE_RETRY_MS2 = 15 * 6e4;
    FAILURE_CACHE_MAX = 256;
    CANONICAL_PRESENTATION_VERSION = 1;
    failedUntil = /* @__PURE__ */ new Map();
    __name(missingPresentation, "missingPresentation");
    __name(authoritativeSpotifyRow, "authoritativeSpotifyRow");
    __name(trustedCanonicalSeed, "trustedCanonicalSeed");
    __name(trustedAggregateSeed, "trustedAggregateSeed");
    __name(markCanonicalPresentation, "markCanonicalPresentation");
    __name(pruneFailureCache, "pruneFailureCache");
    __name(mergePresentation, "mergePresentation");
    __name(loadStoredPresentation, "loadStoredPresentation");
    __name(metadataStatement, "metadataStatement");
    __name(resolveMissingSpotifyPresentation, "resolveMissingSpotifyPresentation");
    __name(hydratePlaybackTrackMetadata, "hydratePlaybackTrackMetadata");
    __name(hydratePlaybackAggregates, "hydratePlaybackAggregates");
  }
});

// src/stationhead-minute-facts-reader.js
async function loadStationheadMinuteFactGapRows(db, source, channelId, after, before) {
  const query = GAP_QUERIES[source];
  if (!query) throw new Error(`unsupported Stationhead fact source: ${String(source)}`);
  if (typeof db?.prepare !== "function") throw new Error(`D1 binding missing for ${source} fact recovery`);
  const result = await db.prepare(query).bind(channelId, after, before).all();
  return Array.isArray(result?.results) ? result.results : [];
}
var GAP_QUERIES;
var init_stationhead_minute_facts_reader = __esm({
  "src/stationhead-minute-facts-reader.js"() {
    GAP_QUERIES = Object.freeze({
      buddies: `SELECT
      facts.channel_id,context.station_id,facts.minute_at,facts.observed_at,facts.is_broadcasting,
      facts.listener_count,facts.online_member_count,facts.total_member_count,facts.guest_count,
      facts.reported_total_listens,facts.reported_current_stream_count,context.broadcast_start_time
    FROM sh_minute_facts facts
    LEFT JOIN sh_minute_fact_context context ON context.fact_id=facts.id
    WHERE facts.channel_id=? AND facts.minute_at>? AND facts.minute_at<?
    ORDER BY facts.minute_at ASC,facts.id ASC`,
      ohisama: `SELECT
      channel_id,station_id,is_broadcasting,observed_at,
      online_member_count,total_member_count,reported_current_stream_count
    FROM sh_minute_facts
    WHERE channel_id=? AND observed_at>? AND observed_at<?
    ORDER BY observed_at ASC,id ASC`
    });
    __name(loadStationheadMinuteFactGapRows, "loadStationheadMinuteFactGapRows");
  }
});

// ../packages/sh-shared/stationhead-read-models.mjs
function stationheadReadModelKey(sourceValue) {
  return stationheadSourceProfile(sourceValue)?.modelKey || null;
}
function stationheadFiveMinuteBucket(timestamp2) {
  const value = Number(timestamp2);
  return Number.isFinite(value) ? Math.floor(value / FIVE_MINUTES_MS) * FIVE_MINUTES_MS : null;
}
var DAY_MS4, FIVE_MINUTES_MS, STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS, STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS, STATIONHEAD_READ_MODEL_KEYS, MAX_STREAM_DELTA_GAP_MS;
var init_stationhead_read_models = __esm({
  "../packages/sh-shared/stationhead-read-models.mjs"() {
    init_stationhead_source();
    DAY_MS4 = 24 * 60 * 6e4;
    FIVE_MINUTES_MS = 5 * 6e4;
    STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS = 11 * 6e4;
    STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS = DAY_MS4;
    STATIONHEAD_READ_MODEL_KEYS = Object.freeze(Object.fromEntries(
      Object.entries(STATIONHEAD_SOURCE_PROFILES).map(([source, profile]) => [source, profile.modelKey])
    ));
    MAX_STREAM_DELTA_GAP_MS = 20 * 6e4;
    __name(stationheadReadModelKey, "stationheadReadModelKey");
    __name(stationheadFiveMinuteBucket, "stationheadFiveMinuteBucket");
  }
});

// src/stationhead-followers-response.js
function normalizedFollowerHandle(value) {
  return String(value || "").trim().toLowerCase();
}
function sanitizeFollowersPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const handles = Array.isArray(payload.handles) ? payload.handles.filter((handle) => !FOLLOWER_EXCLUDED_HANDLES.has(normalizedFollowerHandle(handle))) : payload.handles;
  const accounts = Array.isArray(payload.accounts) ? payload.accounts.filter((row) => !FOLLOWER_EXCLUDED_HANDLES.has(normalizedFollowerHandle(row?.handle))) : payload.accounts;
  const rows = Array.isArray(payload.rows) ? payload.rows.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return row;
    if (!Object.hasOwn(row, "46fm") && !Object.hasOwn(row, "buddy46")) return row;
    const next = { ...row };
    for (const handle of FOLLOWER_EXCLUDED_HANDLES) delete next[handle];
    return next;
  }) : payload.rows;
  const memberships = objectValue(payload.memberships);
  let sanitizedMemberships = memberships ?? void 0;
  if (memberships) {
    sanitizedMemberships = { ...memberships };
    for (const handle of FOLLOWER_EXCLUDED_HANDLES) delete sanitizedMemberships[handle];
  }
  return {
    ...payload,
    ...handles === void 0 ? {} : { handles },
    ...accounts === void 0 ? {} : { accounts },
    ...rows === void 0 ? {} : { rows },
    ...sanitizedMemberships === void 0 ? {} : { memberships: sanitizedMemberships }
  };
}
var FOLLOWER_HANDLES, FOLLOWER_EXCLUDED_HANDLES;
var init_stationhead_followers_response = __esm({
  "src/stationhead-followers-response.js"() {
    init_shared_utils();
    FOLLOWER_HANDLES = Object.freeze([
      "sakuramankai",
      "sakuramankai2",
      "sakurazaka46jp",
      "nogizaka46smej"
    ]);
    FOLLOWER_EXCLUDED_HANDLES = /* @__PURE__ */ new Set(["46fm", "buddy46"]);
    __name(normalizedFollowerHandle, "normalizedFollowerHandle");
    __name(sanitizeFollowersPayload, "sanitizeFollowersPayload");
  }
});

// src/pages-response-r2.js
function normalizedModelKey(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
function freshEnough(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
function pagesR2ResponseKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `${R2_RESPONSE_KEY_PREFIX}${encodeURIComponent(key)}.json` : null;
}
async function saveMaterializedR2Response(r2, modelKey, body, status, headers, now, cadenceSeconds, metadata = {}) {
  const key = pagesR2ResponseKey(modelKey);
  if (!key || typeof r2?.put !== "function") return null;
  if (modelKey === "followers") {
    body = JSON.stringify(sanitizeFollowersPayload(JSON.parse(body)));
    headers = { ...headers, "x-followers-normalized": "1" };
  }
  const updatedAt = Number(now) || Date.now();
  const customMetadata = {
    version: "1",
    format: RAW_FORMAT,
    status: String(Number(status) || 200),
    headers_json: JSON.stringify(headers || {}),
    updated_at: String(updatedAt),
    cadence_seconds: String(Math.max(0, Number(cadenceSeconds) || 0))
  };
  for (const [name, value] of Object.entries(objectValue(metadata) || {})) {
    if (value != null && String(value)) customMetadata[name] = String(value);
  }
  await r2.put(key, body, {
    httpMetadata: { contentType: headers?.["content-type"] || "application/json; charset=utf-8" },
    customMetadata
  });
  return {
    bytes: typeof body?.length === "number" ? body.length : 0,
    chunks: 1,
    storage: "r2",
    object_key: key
  };
}
function responseFromEnvelope(envelope, now, maximumAgeMs, source) {
  if (Number(envelope?.version) !== 1 || typeof envelope?.body !== "string") return null;
  const updatedAt = Number(envelope.updated_at);
  if (!freshEnough(updatedAt, now, maximumAgeMs)) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", source);
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(envelope.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(envelope.body, {
    status: Number(envelope.status) || 200,
    headers
  });
}
function directMetadata(metadata) {
  if (!metadata) return false;
  return metadata.format === RAW_FORMAT || metadata.headers_json != null || metadata.status != null || metadata.cadence_seconds != null;
}
function pagesR2RawFallbackKey(modelKey) {
  const key = normalizedModelKey(modelKey);
  return key ? `pages-response/raw-fallback-v1/${encodeURIComponent(key)}.json` : null;
}
async function responseFromRawReference(r2, envelope, now, maximumAgeMs) {
  if (Number(envelope.version) !== 1 || !/^pages-response\/raw-body-v1\/[a-f0-9]{64}\.json$/.test(envelope.body_key || "") || !freshEnough(Number(envelope.updated_at), now, maximumAgeMs)) return null;
  const raw = await r2.get(envelope.body_key);
  if (!raw?.body) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", "worker-r2");
  headers.set("x-materialized-at", String(envelope.updated_at));
  if (Number(envelope.cadence_seconds) > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(envelope.cadence_seconds)));
  }
  return new Response(raw.body, { status: Number(envelope.status) || 200, headers });
}
async function loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs, canonicalMd5 = null) {
  const key = pagesR2RawFallbackKey(modelKey);
  if (!key || !r2?.get) return null;
  const object = await r2.get(key);
  if (!object?.json) return null;
  try {
    const envelope = await object.json();
    if (canonicalMd5 && envelope?.source_canonical_md5 !== canonicalMd5) return null;
    return envelope?.format === "raw-response-reference-v1" ? responseFromRawReference(r2, envelope, now, maximumAgeMs) : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
async function loadCanonicalResponse(r2, modelKey, now, maximumAgeMs) {
  const key = pagesR2ResponseKey(modelKey);
  if (!key || typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object?.body) return null;
  const metadata = objectValue(object.customMetadata) || {};
  if (!directMetadata(metadata)) {
    const checksum = object.checksums?.md5;
    const md5 = checksum instanceof ArrayBuffer && checksum.byteLength === 16 ? Array.from(new Uint8Array(checksum), (value) => value.toString(16).padStart(2, "0")).join("") : /^[a-f0-9]{32}$/i.test(object.etag || "") ? object.etag.toLowerCase() : null;
    if (modelKey === "music-service:kkbox" || modelKey === "amazon-music" || modelKey === "apple-music-playlists") {
      const streamed = md5 ? await loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs, md5) : null;
      console.info(JSON.stringify({
        event: "pages_response_raw_fallback_selection",
        model_key: modelKey,
        checksum_available: Boolean(md5),
        fallback_matched: Boolean(streamed),
        canonical_bytes: Number(object.size) || null
      }));
      if (streamed) return streamed;
    }
    try {
      const envelope = await object.json();
      if (envelope?.format === "raw-response-reference-v1") {
        return responseFromRawReference(r2, envelope, now, maximumAgeMs);
      }
      return responseFromEnvelope(
        envelope,
        now,
        maximumAgeMs,
        "worker-r2-migration"
      );
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    }
  }
  const updatedAt = Number(metadata.updated_at);
  if (!freshEnough(updatedAt, now, maximumAgeMs)) return null;
  let persistedHeaders = {};
  try {
    persistedHeaders = JSON.parse(metadata.headers_json || "{}");
  } catch {
  }
  const headers = new Headers(objectValue(persistedHeaders) || {});
  if (typeof object.writeHttpMetadata === "function") object.writeHttpMetadata(headers);
  headers.set("x-api-source", "worker-r2");
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(metadata.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(object.body, {
    status: Number(metadata.status) || 200,
    headers
  });
}
function loadMaterializedR2Response(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  return loadCanonicalResponse(r2, modelKey, now, maximumAgeMs);
}
async function loadMaterializedR2Json(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  const response = await loadMaterializedR2Response(r2, modelKey, now, maximumAgeMs);
  if (!response?.ok) return null;
  try {
    return await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
var R2_RESPONSE_KEY_PREFIX, RAW_FORMAT;
var init_pages_response_r2 = __esm({
  "src/pages-response-r2.js"() {
    init_stationhead_followers_response();
    init_shared_utils();
    R2_RESPONSE_KEY_PREFIX = "pages-response/v1/";
    RAW_FORMAT = "raw-response-v1";
    __name(normalizedModelKey, "normalizedModelKey");
    __name(freshEnough, "freshEnough");
    __name(pagesR2ResponseKey, "pagesR2ResponseKey");
    __name(saveMaterializedR2Response, "saveMaterializedR2Response");
    __name(responseFromEnvelope, "responseFromEnvelope");
    __name(directMetadata, "directMetadata");
    __name(pagesR2RawFallbackKey, "pagesR2RawFallbackKey");
    __name(responseFromRawReference, "responseFromRawReference");
    __name(loadMaterializedR2RawFallback, "loadMaterializedR2RawFallback");
    __name(loadCanonicalResponse, "loadCanonicalResponse");
    __name(loadMaterializedR2Response, "loadMaterializedR2Response");
    __name(loadMaterializedR2Json, "loadMaterializedR2Json");
  }
});

// src/stationhead-read-model-state.js
function stationheadReadModelDescriptor(sourceValue) {
  const profile = stationheadSourceProfile(sourceValue);
  if (!profile) return null;
  return {
    source: profile.source,
    modelKey: stationheadReadModelKey(profile.source),
    hotKey: profile.readModelHotKey
  };
}
async function readStationheadJsonObject(bucket, key) {
  if (!key) return null;
  if (typeof bucket?.get !== "function") {
    throw new Error("Stationhead read-model R2 binding is missing");
  }
  const object = await bucket.get(key);
  if (!object) return null;
  try {
    if (typeof object.json === "function") return await object.json();
    if (typeof object.text === "function") return JSON.parse(await object.text());
    return null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
async function loadStationheadReadModelState(bucket, {
  source = null,
  hotKey = stationheadReadModelDescriptor(source)?.hotKey,
  modelKey = stationheadReadModelDescriptor(source)?.modelKey,
  upgrade = /* @__PURE__ */ __name((value) => value, "upgrade"),
  acceptPublic = /* @__PURE__ */ __name(() => true, "acceptPublic")
} = {}) {
  const hot = await readStationheadJsonObject(bucket, hotKey);
  if (Number(hot?.version) === 1) {
    const payload = upgrade(hot?.payload);
    if (payload) return { payload, source: "hot" };
  }
  if (!modelKey) return { payload: null, source: "none" };
  const publicPayload = await loadMaterializedR2Json(bucket, modelKey);
  const upgraded = upgrade(publicPayload);
  if (!upgraded || !acceptPublic(publicPayload, upgraded)) return { payload: null, source: "none" };
  return { payload: upgraded, source: "public" };
}
async function publishStationheadReadModel(bucket, sourceValue, payload, updatedAt, { headers = {}, metadata = {} } = {}) {
  const profile = stationheadSourceProfile(sourceValue);
  if (!profile) throw new Error(`unsupported Stationhead source: ${String(sourceValue || "<empty>")}`);
  return saveMaterializedR2Response(
    bucket,
    profile.modelKey,
    JSON.stringify(payload),
    200,
    headers,
    updatedAt,
    profile.publicationCadenceSeconds,
    { ...metadata, model_key: profile.modelKey }
  );
}
var init_stationhead_read_model_state = __esm({
  "src/stationhead-read-model-state.js"() {
    init_stationhead_read_models();
    init_stationhead_source();
    init_pages_response_r2();
    __name(stationheadReadModelDescriptor, "stationheadReadModelDescriptor");
    __name(readStationheadJsonObject, "readStationheadJsonObject");
    __name(loadStationheadReadModelState, "loadStationheadReadModelState");
    __name(publishStationheadReadModel, "publishStationheadReadModel");
  }
});

// src/pages-dashboard-live-publisher.js
var pages_dashboard_live_publisher_exports = {};
__export(pages_dashboard_live_publisher_exports, {
  publishDashboardFromMinuteFact: () => publishDashboardFromMinuteFact
});
function positiveInteger3(value) {
  const number = integerOrNull(value);
  return number != null && number > 0 ? number : null;
}
function jstCycleStart(now, cutoffHour) {
  const shifted = Number(now) + 9 * 60 * 6e4;
  const date = new Date(shifted);
  let localBoundary = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    cutoffHour
  );
  if (shifted < localBoundary) localBoundary -= DAY_MS;
  return localBoundary - 9 * 60 * 6e4;
}
function cycleState(now) {
  return {
    member: jstCycleStart(now, 16),
    listens: jstCycleStart(now, 9)
  };
}
async function loadExistingState(bucket) {
  return loadStationheadReadModelState(bucket, {
    hotKey: null,
    modelKey: DASHBOARD_MODEL_KEY,
    upgrade: /* @__PURE__ */ __name((payload) => payload?.ok ? payload : null, "upgrade")
  });
}
function snapshotLatest(existing, snapshot, observedAt) {
  const next = { ...existing || {} };
  const assignments = {
    observed_at: observedAt,
    channel_id: snapshot?.channel_id,
    channel_alias: snapshot?.channel_alias,
    channel_name: snapshot?.channel_name,
    station_id: snapshot?.station_id,
    is_launched: snapshot?.is_launched,
    is_broadcasting: snapshot?.is_broadcasting,
    chat_status: snapshot?.chat_status,
    listener_count: snapshot?.listener_count,
    online_member_count: snapshot?.online_member_count,
    total_member_count: snapshot?.total_member_count,
    guest_count: snapshot?.guest_count,
    total_listens: snapshot?.total_listens ?? snapshot?.reported_total_listens,
    stream_goal: snapshot?.stream_goal,
    current_stream_count: snapshot?.current_stream_count ?? snapshot?.reported_current_stream_count,
    host_account_id: snapshot?.host_account_id,
    host_handle: snapshot?.host_handle,
    broadcast_start_time: snapshot?.broadcast_start_time
  };
  for (const [key, value] of Object.entries(assignments)) {
    if (value !== void 0) next[key] = value;
  }
  return next;
}
function historyRow(fact, snapshot) {
  const point = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at);
  if (point == null) return null;
  return {
    observed_at: point,
    listener_count: integerOrNull(fact?.listener_count ?? snapshot?.listener_count),
    online_member_count: integerOrNull(fact?.online_member_count ?? snapshot?.online_member_count),
    total_member_count: integerOrNull(fact?.total_member_count ?? snapshot?.total_member_count),
    total_listens: integerOrNull(fact?.reported_total_listens ?? snapshot?.total_listens),
    current_stream_count: integerOrNull(
      fact?.reported_current_stream_count ?? snapshot?.current_stream_count
    )
  };
}
function normalizeHistory(rows, currentBucket) {
  const byBucket = /* @__PURE__ */ new Map();
  const floor = currentBucket - DAY_MS;
  for (const row of Array.isArray(rows) ? rows : []) {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    if (point == null || point < floor || point > currentBucket) continue;
    byBucket.set(point, { ...row, observed_at: point });
  }
  return [...byBucket.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function mergeCurrentHistory(rows, nextRow, currentBucket) {
  const source = Array.isArray(rows) ? [...rows] : [];
  if (nextRow) source.push(nextRow);
  return normalizeHistory(source, currentBucket);
}
function normalizePreviousDay(rows, evictedRows, currentBucket) {
  const lower = currentBucket - 2 * DAY_MS;
  const upper = currentBucket - DAY_MS;
  const byBucket = /* @__PURE__ */ new Map();
  for (const row of [...Array.isArray(rows) ? rows : [], ...evictedRows || []]) {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    if (point == null || point < lower || point > upper) continue;
    byBucket.set(point, {
      observed_at: point,
      online_member_count: finiteNumber(row?.online_member_count)
    });
  }
  return [...byBucket.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function updateDailyChange(payload, oldLatest, newLatest, cycles) {
  const daily = objectValue(payload?.daily_change);
  if (!daily) return payload?.daily_change ?? null;
  const previousMemberCycle = integerOrNull(payload?._live_member_cycle_at);
  const previousListensCycle = integerOrNull(payload?._live_listens_cycle_at);
  const memberCycleChanged = previousMemberCycle != null && previousMemberCycle !== cycles.member;
  const listensCycleChanged = previousListensCycle != null && previousListensCycle !== cycles.listens;
  const oldMember = finiteNumber(oldLatest?.total_member_count);
  const oldListens = finiteNumber(oldLatest?.total_listens);
  const oldMemberDelta = finiteNumber(daily.total_member_count);
  const oldListensDelta = finiteNumber(daily.total_listens);
  const memberBaseline = oldMember != null && oldMemberDelta != null ? oldMember - oldMemberDelta : null;
  const listensBaseline = oldListens != null && oldListensDelta != null ? oldListens - oldListensDelta : null;
  const member = finiteNumber(newLatest?.total_member_count);
  const listens = finiteNumber(newLatest?.total_listens);
  return {
    ...daily,
    member_baseline_observed_at: memberCycleChanged ? newLatest?.observed_at ?? daily.member_baseline_observed_at ?? null : daily.member_baseline_observed_at ?? null,
    listens_baseline_observed_at: listensCycleChanged ? newLatest?.observed_at ?? daily.listens_baseline_observed_at ?? null : daily.listens_baseline_observed_at ?? null,
    total_member_count: memberCycleChanged ? member == null ? null : 0 : memberBaseline != null && member != null ? member - memberBaseline : daily.total_member_count,
    total_listens: listensCycleChanged ? listens == null ? null : 0 : listensBaseline != null && listens != null ? listens - listensBaseline : daily.total_listens
  };
}
function playbackQueue(queue, now) {
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : [];
  const startTime = finiteNumber(queue?.start_time);
  const paused = Boolean(queue?.is_paused);
  let currentIndex = tracks.length ? 0 : -1;
  let progressMs = 0;
  let anchorAt = startTime;
  let queueEndAt = startTime;
  if (tracks.length && startTime != null) {
    let cursor = 0;
    const elapsed = Math.max(0, now - startTime);
    let total = 0;
    for (const track of tracks) total += Math.max(0, finiteNumber(track?.duration_ms) || 0);
    queueEndAt = startTime + total;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, finiteNumber(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        progressMs = Math.max(0, Math.min(duration, elapsed - cursor));
        anchorAt = startTime + cursor;
        break;
      }
      cursor += duration;
    }
  }
  const publicQueue = tracks.map((track, index) => {
    const spotifyId = String(track?.spotify_id || "").trim();
    const trackId = positiveInteger3(track?.track_id);
    const item = {
      ...trackId != null ? { track_id: trackId } : {},
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      thumbnail_url: track?.thumbnail_url ?? null,
      duration_ms: Math.max(0, finiteNumber(track?.duration_ms) || 0)
    };
    if (spotifyId) item.spotify_url = `https://open.spotify.com/track/${spotifyId}`;
    if (index === currentIndex) {
      const bites = finiteNumber(track?.bite_count);
      if (bites != null) item.bite_count = bites;
      item.is_current = true;
      item.progress_ms = progressMs;
    }
    return item;
  });
  const totalItems = integerOrNull(queue?.total_track_count) ?? tracks.length;
  return {
    queue: publicQueue,
    queue_status: queue ? {
      is_paused: paused,
      playing: tracks.length > 0 && !paused,
      current_index: currentIndex,
      progress_ms: progressMs,
      anchor_at: anchorAt,
      queue_end_at: queueEndAt,
      total_items: totalItems,
      returned_items: publicQueue.length,
      loaded_items: publicQueue.length,
      has_more: publicQueue.length < totalItems
    } : null,
    queue_revision: queue ? `${queue?.queue_id ?? ""}:${queue?.start_time ?? ""}:${queue?.is_paused ? 1 : 0}:${tracks.length}` : ""
  };
}
function emptyDashboardPayload(now) {
  return {
    ok: true,
    generated_at: now,
    metrics_source: "minute-facts",
    storage_source: "minute-facts",
    delta: false,
    history_deferred: false,
    latest_observed_at: null,
    latest: {},
    history: [],
    previous_day_history: [],
    stream_5m_history: [],
    daily_change: {
      host_account_id: null,
      host_handle: null,
      member_baseline_observed_at: null,
      listens_baseline_observed_at: null,
      member_cutoff_hour_jst: 16,
      listens_cutoff_hour_jst: 9,
      total_member_count: null,
      total_listens: null
    },
    daily_summaries: null,
    goal_prediction: null,
    goal_predictions: [],
    queue: [],
    queue_status: null,
    queue_revision: "",
    queue_unchanged: false
  };
}
async function bootstrapDashboard(env, seed, channelId, currentMinute, now) {
  const sameChannel = seed?.ok && integerOrNull(seed?.latest?.channel_id) != null && integerOrNull(seed.latest.channel_id) === integerOrNull(channelId);
  const baseSeed = sameChannel ? seed : null;
  let base = {
    ...emptyDashboardPayload(now),
    ...baseSeed || {},
    history: [],
    previous_day_history: [],
    queue: [],
    queue_status: null,
    queue_revision: "",
    queue_unchanged: false
  };
  if (!env?.MINUTE_DB?.prepare || channelId == null || currentMinute == null) return base;
  const rows = await loadStationheadMinuteFactGapRows(
    env.MINUTE_DB,
    "buddies",
    channelId,
    currentMinute - 2 * DAY_MS - 1,
    currentMinute
  );
  for (const row of rows) {
    const rowAt = integerOrNull(row?.observed_at ?? row?.minute_at);
    if (rowAt == null) continue;
    base = applyObservation(base, null, row, rowAt, { updateQueue: false });
  }
  return base;
}
function observationSnapshot(fact) {
  return {
    channel_id: fact?.channel_id,
    station_id: fact?.station_id,
    is_broadcasting: fact?.is_broadcasting,
    listener_count: fact?.listener_count,
    online_member_count: fact?.online_member_count,
    total_member_count: fact?.total_member_count,
    guest_count: fact?.guest_count,
    reported_total_listens: fact?.reported_total_listens,
    reported_current_stream_count: fact?.reported_current_stream_count,
    broadcast_start_time: fact?.broadcast_start_time
  };
}
function applyObservation(base, input, fact, observedAt, { updateQueue = false } = {}) {
  const snapshot = input?.snapshot || observationSnapshot(fact);
  const oldLatest = objectValue(base?.latest) || {};
  const latest = snapshotLatest(oldLatest, snapshot, integerOrNull(fact?.observed_at) ?? observedAt);
  const currentBucket = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at ?? observedAt) ?? stationheadFiveMinuteBucket(observedAt);
  const oldHistory = Array.isArray(base?.history) ? base.history : [];
  const evicted = oldHistory.filter((row) => {
    const point = stationheadFiveMinuteBucket(row?.observed_at);
    return point != null && point < currentBucket - DAY_MS;
  });
  const history = mergeCurrentHistory(oldHistory, historyRow(fact, snapshot), currentBucket);
  const previousDay = normalizePreviousDay(base?.previous_day_history, evicted, currentBucket);
  const cycles = cycleState(observedAt);
  const next = {
    ...base,
    latest_observed_at: latest.observed_at,
    latest,
    history,
    previous_day_history: previousDay,
    daily_change: updateDailyChange(base, oldLatest, latest, cycles),
    queue_unchanged: false,
    _live_source_minute_at: currentBucket,
    _live_member_cycle_at: cycles.member,
    _live_listens_cycle_at: cycles.listens
  };
  if (updateQueue) {
    const playback = playbackQueue(input?.queue, observedAt);
    next.queue = playback.queue;
    next.queue_status = playback.queue_status;
    next.queue_revision = playback.queue_revision;
  }
  return next;
}
function refreshDerived(payload, now) {
  const history = Array.isArray(payload?.history) ? payload.history : [];
  const current = finiteNumber(payload?.latest?.current_stream_count ?? payload?.latest?.total_listens);
  const configuredGoal = finiteNumber(payload?.latest?.stream_goal);
  const predictions = dashboardGoalPredictions({
    rows: history,
    current,
    configuredGoal,
    now,
    useAggregate: false
  });
  return {
    ...payload,
    generated_at: now,
    stream_5m_history: directFiveMinuteStreamHistory(history),
    goal_prediction: predictions.goalPrediction,
    goal_predictions: predictions.goalPredictions
  };
}
async function refreshDailySummariesIfDue(env, payload, now) {
  const starts = utcDayStarts(now);
  if (integerOrNull(payload?.daily_summaries?.current_day_start) === starts.currentStart) return payload;
  const retryAfter = integerOrNull(payload?._live_daily_summary_retry_after);
  if (retryAfter != null && retryAfter > now) return payload;
  try {
    const summaries = await loadDashboardDailySummaries(env?.OTHER_DB, now);
    const { _live_daily_summary_retry_after: _ignored, ...rest } = payload;
    return { ...rest, daily_summaries: summaries };
  } catch (error) {
    console.warn(JSON.stringify({
      event: "pages_dashboard_daily_summary_refresh_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return { ...payload, _live_daily_summary_retry_after: now + HOUR_MS };
  }
}
function needsBootstrap(payload, channelId, currentMinute) {
  if (!payload?.ok) return true;
  if (integerOrNull(payload?.latest?.channel_id) !== integerOrNull(channelId)) return true;
  const previousMinute = stationheadFiveMinuteBucket(payload?._live_source_minute_at ?? payload?.latest_observed_at);
  if (previousMinute == null || currentMinute == null) return true;
  return currentMinute - previousMinute > RECOVERY_GAP_LIMIT_MS || currentMinute < previousMinute;
}
async function purgeDashboardEdgeCache() {
  const cache2 = globalThis.caches?.default;
  if (!cache2?.delete) return;
  for (const url of [
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard",
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard&"
  ]) {
    await cache2.delete(new Request(url)).catch(() => {
    });
  }
}
async function savePublicEnvelope(bucket, payload, now) {
  const saved = await publishStationheadReadModel(bucket, "buddies", payload, now, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
  if (!saved) return false;
  await purgeDashboardEdgeCache();
  return true;
}
function trackAliases2(track) {
  const aliases = [];
  const isrc = text(track?.isrc)?.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const spotifyId = text(track?.spotify_id);
  const stationheadId = positiveInteger3(track?.stationhead_track_id);
  if (isrc) aliases.push(`isrc:${isrc}`);
  if (spotifyId) aliases.push(`spotify:${spotifyId}`);
  if (stationheadId != null) aliases.push(`stationhead:${stationheadId}`);
  return aliases;
}
async function seedCanonicalIdsFromPlaybackState(bucket, input) {
  const tracks = Array.isArray(input?.queue?.tracks) ? input.queue.tracks : [];
  if (!tracks.length) return input;
  if (tracks.every((track) => positiveInteger3(track?.track_id) != null && !trackNeedsHydration(track))) return input;
  const state = await readStationheadJsonObject(bucket, BUDDIES_PLAYBACK_HOT_STATE_KEY);
  if (![1, 2].includes(Number(state?.version)) || !Array.isArray(state?.queue)) return input;
  const byAlias = /* @__PURE__ */ new Map();
  for (const track of state.queue) {
    const trackId = positiveInteger3(track?.track_id);
    if (trackId == null) continue;
    for (const alias of trackAliases2(track)) byAlias.set(alias, track);
  }
  if (!byAlias.size) return input;
  const seeded = tracks.map((track) => {
    let canonical2 = null;
    for (const alias of trackAliases2(track)) {
      canonical2 = byAlias.get(alias);
      if (canonical2) break;
    }
    if (!canonical2 || positiveInteger3(track?.track_id) != null && positiveInteger3(track.track_id) !== positiveInteger3(canonical2.track_id)) return track;
    return {
      ...track,
      track_id: positiveInteger3(canonical2.track_id),
      title: track?.title || canonical2?.title || null,
      artist: track?.artist || canonical2?.artist || null,
      thumbnail_url: track?.thumbnail_url || canonical2?.thumbnail_url || null
    };
  });
  return { ...input, queue: { ...input.queue, tracks: seeded } };
}
async function canonicalInput(env, input, bucket) {
  let seededInput = await seedCanonicalIdsFromPlaybackState(bucket, input);
  const tracks = Array.isArray(seededInput?.queue?.tracks) ? seededInput.queue.tracks : [];
  if (!tracks.length) return seededInput;
  const canonicalTracks = await hydratePlaybackTrackMetadata(env?.MINUTE_DB, tracks);
  seededInput = { ...seededInput, queue: { ...seededInput.queue, tracks: canonicalTracks } };
  return seededInput;
}
async function publishDashboardFromMinuteFact(env, input, fact, options = {}) {
  if (Number(fact?.source_code) !== 1) return { skipped: true, reason: "not-live" };
  const bucket = env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.get !== "function" || typeof bucket?.put !== "function") {
    return { skipped: true, reason: "pages-r2-binding-missing" };
  }
  const now = Number(options.now?.() ?? Date.now());
  const currentMinute = stationheadFiveMinuteBucket(fact?.minute_at ?? fact?.observed_at);
  const channelId = integerOrNull(fact?.channel_id ?? input?.snapshot?.channel_id);
  let base = (await loadExistingState(bucket)).payload;
  let mode = "incremental";
  let recoveryRows = 0;
  if (base && !needsBootstrap(base, channelId, currentMinute)) {
    const existingMinute = stationheadFiveMinuteBucket(base?._live_source_minute_at ?? base?.latest_observed_at);
    if (currentMinute != null && existingMinute != null && existingMinute >= currentMinute) {
      return {
        skipped: true,
        reason: "already-published",
        minute_at: currentMinute
      };
    }
    const gap = currentMinute != null && existingMinute != null ? currentMinute - existingMinute : null;
    if (gap != null && gap > INCREMENTAL_GAP_LIMIT_MS && gap <= RECOVERY_GAP_LIMIT_MS) {
      const rows = await loadStationheadMinuteFactGapRows(env?.MINUTE_DB, "buddies", channelId, existingMinute, currentMinute);
      recoveryRows = rows.length;
      for (const row of rows) {
        const rowAt = integerOrNull(row?.observed_at ?? row?.minute_at);
        if (rowAt == null) continue;
        base = applyObservation(base, null, row, rowAt, { updateQueue: false });
      }
      mode = "recovery";
    }
  } else {
    base = await bootstrapDashboard(env, base, channelId, currentMinute, now);
    const cycles = cycleState(now);
    base = {
      ...base,
      _live_bootstrap_generated_at: now,
      _live_member_cycle_at: cycles.member,
      _live_listens_cycle_at: cycles.listens
    };
    mode = "bootstrap";
  }
  const canonical2 = await canonicalInput(env, input, bucket);
  let payload = applyObservation(base, canonical2, fact, integerOrNull(fact?.observed_at) ?? now, {
    updateQueue: true
  });
  payload = refreshDerived(payload, now);
  payload = await refreshDailySummariesIfDue(env, payload, now);
  await savePublicEnvelope(bucket, payload, now);
  console.log(JSON.stringify({
    event: "pages_dashboard_live_published",
    minute_at: currentMinute,
    mode,
    recovery_rows: recoveryRows,
    history_rows: payload.history?.length || 0
  }));
  return {
    skipped: false,
    minute_at: currentMinute,
    mode,
    recovery_rows: recoveryRows,
    history_rows: payload.history?.length || 0
  };
}
var HOUR_MS, INCREMENTAL_GAP_LIMIT_MS, RECOVERY_GAP_LIMIT_MS, BUDDIES_PROFILE, DASHBOARD_MODEL_KEY, BUDDIES_PLAYBACK_HOT_STATE_KEY;
var init_pages_dashboard_live_publisher = __esm({
  "src/pages-dashboard-live-publisher.js"() {
    init_dashboard_chart_support();
    init_dashboard_daily_summaries();
    init_dashboard_prediction();
    init_stationhead_source();
    init_playback_track_metadata();
    init_track_metadata_quality();
    init_stationhead_minute_facts_reader();
    init_stationhead_read_model_state();
    init_shared_utils();
    HOUR_MS = 60 * 6e4;
    INCREMENTAL_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_INCREMENTAL_GAP_MS;
    RECOVERY_GAP_LIMIT_MS = STATIONHEAD_READ_MODEL_RECOVERY_GAP_MS;
    BUDDIES_PROFILE = requireStationheadSourceProfile("buddies");
    DASHBOARD_MODEL_KEY = BUDDIES_PROFILE.modelKey;
    BUDDIES_PLAYBACK_HOT_STATE_KEY = BUDDIES_PROFILE.playbackHotKey;
    __name(positiveInteger3, "positiveInteger");
    __name(jstCycleStart, "jstCycleStart");
    __name(cycleState, "cycleState");
    __name(loadExistingState, "loadExistingState");
    __name(snapshotLatest, "snapshotLatest");
    __name(historyRow, "historyRow");
    __name(normalizeHistory, "normalizeHistory");
    __name(mergeCurrentHistory, "mergeCurrentHistory");
    __name(normalizePreviousDay, "normalizePreviousDay");
    __name(updateDailyChange, "updateDailyChange");
    __name(playbackQueue, "playbackQueue");
    __name(emptyDashboardPayload, "emptyDashboardPayload");
    __name(bootstrapDashboard, "bootstrapDashboard");
    __name(observationSnapshot, "observationSnapshot");
    __name(applyObservation, "applyObservation");
    __name(refreshDerived, "refreshDerived");
    __name(refreshDailySummariesIfDue, "refreshDailySummariesIfDue");
    __name(needsBootstrap, "needsBootstrap");
    __name(purgeDashboardEdgeCache, "purgeDashboardEdgeCache");
    __name(savePublicEnvelope, "savePublicEnvelope");
    __name(trackAliases2, "trackAliases");
    __name(seedCanonicalIdsFromPlaybackState, "seedCanonicalIdsFromPlaybackState");
    __name(canonicalInput, "canonicalInput");
    __name(publishDashboardFromMinuteFact, "publishDashboardFromMinuteFact");
  }
});

// src/pages-dashboard-live-fallback.js
var pages_dashboard_live_fallback_exports = {};
__export(pages_dashboard_live_fallback_exports, {
  default: () => pages_dashboard_live_fallback_default,
  publishDashboardFallbackFromMinuteFact: () => publishDashboardFallbackFromMinuteFact
});
function bucketAt(value) {
  const parsed = finiteNumber(value);
  return parsed == null ? null : Math.floor(parsed / FIVE_MINUTES_MS2) * FIVE_MINUTES_MS2;
}
async function loadBase(bucket) {
  const { payload } = await loadStationheadReadModelState(bucket, {
    source: "buddies",
    hotKey: null,
    upgrade: /* @__PURE__ */ __name((value) => value?.ok ? value : null, "upgrade")
  });
  return payload;
}
function latestFrom(base, input, fact, observedAt) {
  const snapshot = input?.snapshot || {};
  const latest = { ...base?.latest || {} };
  const values = {
    observed_at: integerOrNull(fact?.observed_at) ?? observedAt,
    channel_id: fact?.channel_id ?? snapshot.channel_id,
    channel_alias: snapshot.channel_alias,
    channel_name: snapshot.channel_name,
    station_id: fact?.station_id ?? snapshot.station_id,
    is_launched: snapshot.is_launched,
    is_broadcasting: fact?.is_broadcasting ?? snapshot.is_broadcasting,
    chat_status: snapshot.chat_status,
    listener_count: fact?.listener_count ?? snapshot.listener_count,
    online_member_count: fact?.online_member_count ?? snapshot.online_member_count,
    total_member_count: fact?.total_member_count ?? snapshot.total_member_count,
    guest_count: fact?.guest_count ?? snapshot.guest_count,
    total_listens: fact?.reported_total_listens ?? snapshot.total_listens,
    stream_goal: snapshot.stream_goal,
    current_stream_count: fact?.reported_current_stream_count ?? snapshot.current_stream_count,
    host_account_id: snapshot.host_account_id,
    host_handle: snapshot.host_handle,
    broadcast_start_time: fact?.broadcast_start_time ?? snapshot.broadcast_start_time
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== void 0) latest[key] = value;
  }
  return latest;
}
function historyFrom(base, fact, latest, currentMinute) {
  const floor = currentMinute - DAY_MS;
  const byMinute = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(base?.history) ? base.history : []) {
    const point = bucketAt(row?.observed_at);
    if (point == null || point < floor || point > currentMinute) continue;
    byMinute.set(point, { ...row, observed_at: point });
  }
  byMinute.set(currentMinute, {
    observed_at: currentMinute,
    listener_count: integerOrNull(fact?.listener_count ?? latest.listener_count),
    online_member_count: integerOrNull(fact?.online_member_count ?? latest.online_member_count),
    total_member_count: integerOrNull(fact?.total_member_count ?? latest.total_member_count),
    total_listens: integerOrNull(fact?.reported_total_listens ?? latest.total_listens),
    current_stream_count: integerOrNull(
      fact?.reported_current_stream_count ?? latest.current_stream_count
    )
  });
  return [...byMinute.values()].sort((left, right) => left.observed_at - right.observed_at).slice(-300);
}
function queueFromInput(input, observedAt) {
  const source = input?.queue;
  if (!source || !Array.isArray(source.tracks)) return null;
  const tracks = source.tracks;
  const startTime = finiteNumber(source.start_time);
  const paused = Boolean(source.is_paused);
  let currentIndex = tracks.length ? 0 : -1;
  let progressMs = 0;
  let anchorAt = startTime;
  let queueEndAt = startTime;
  if (tracks.length && startTime != null) {
    const elapsed = Math.max(0, observedAt - startTime);
    let cursor = 0;
    let total = 0;
    for (const track of tracks) total += Math.max(0, finiteNumber(track?.duration_ms) || 0);
    queueEndAt = startTime + total;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, finiteNumber(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        progressMs = Math.max(0, Math.min(duration, elapsed - cursor));
        anchorAt = startTime + cursor;
        break;
      }
      cursor += duration;
    }
  }
  const queue = tracks.map((track, index) => {
    const trackId = integerOrNull(track?.track_id);
    const spotifyId = String(track?.spotify_id || "").trim();
    const item = {
      ...trackId != null && trackId > 0 ? { track_id: trackId } : {},
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      thumbnail_url: track?.thumbnail_url ?? null,
      duration_ms: Math.max(0, finiteNumber(track?.duration_ms) || 0)
    };
    if (spotifyId) item.spotify_url = `https://open.spotify.com/track/${spotifyId}`;
    if (index === currentIndex) {
      const bites = finiteNumber(track?.bite_count);
      if (bites != null) item.bite_count = bites;
      item.is_current = true;
      item.progress_ms = progressMs;
    }
    return item;
  });
  const totalItems = integerOrNull(source.total_track_count) ?? tracks.length;
  return {
    queue,
    queue_status: {
      is_paused: paused,
      playing: tracks.length > 0 && !paused,
      current_index: currentIndex,
      progress_ms: progressMs,
      anchor_at: anchorAt,
      queue_end_at: queueEndAt,
      total_items: totalItems,
      returned_items: queue.length,
      loaded_items: queue.length,
      has_more: queue.length < totalItems
    },
    queue_revision: `${source.queue_id ?? ""}:${source.start_time ?? ""}:${paused ? 1 : 0}:${tracks.length}`
  };
}
async function purgeDashboardCache() {
  const cache2 = globalThis.caches?.default;
  if (!cache2?.delete) return;
  await cache2.delete(new Request(
    "https://pages-read-model.internal/_internal/pages-response?key=dashboard"
  )).catch(() => {
  });
}
async function persist(bucket, payload, now) {
  await publishStationheadReadModel(bucket, "buddies", payload, now, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
  await purgeDashboardCache();
}
async function publishDashboardFallbackFromMinuteFact(env, input, fact, options = {}) {
  const bucket = env?.PAGES_RESPONSE_R2;
  if (Number(fact?.source_code) !== 1) return { skipped: true, reason: "not-live" };
  if (typeof bucket?.get !== "function" || typeof bucket?.put !== "function") {
    return { skipped: true, reason: "pages-r2-binding-missing" };
  }
  const now = Number(options.now?.() ?? Date.now());
  const observedAt = integerOrNull(fact?.observed_at) ?? now;
  const currentMinute = bucketAt(fact?.minute_at ?? observedAt);
  if (currentMinute == null) return { skipped: true, reason: "minute-missing" };
  const base = await loadBase(bucket) || {
    ok: true,
    latest: {},
    history: [],
    previous_day_history: [],
    stream_5m_history: [],
    daily_change: null,
    daily_summaries: null,
    queue: [],
    queue_status: null,
    queue_revision: ""
  };
  const latest = latestFrom(base, input, fact, observedAt);
  const history = historyFrom(base, fact, latest, currentMinute);
  const playback = queueFromInput(input, observedAt);
  const payload = {
    ...base,
    ok: true,
    generated_at: now,
    latest_observed_at: latest.observed_at,
    latest,
    history,
    stream_5m_history: directFiveMinuteStreamHistory(history),
    _live_source_minute_at: currentMinute,
    _live_fallback_at: now,
    ...playback || {}
  };
  await persist(bucket, payload, now);
  console.warn(JSON.stringify({
    event: "pages_dashboard_live_fallback_published",
    minute_at: currentMinute,
    cause: String(options.cause?.message || options.cause || "").slice(0, 500) || null,
    history_rows: history.length
  }));
  return {
    skipped: false,
    minute_at: currentMinute,
    mode: "fallback",
    history_rows: history.length
  };
}
var FIVE_MINUTES_MS2, pages_dashboard_live_fallback_default;
var init_pages_dashboard_live_fallback = __esm({
  "src/pages-dashboard-live-fallback.js"() {
    init_dashboard_chart_support();
    init_stationhead_read_model_state();
    init_shared_utils();
    FIVE_MINUTES_MS2 = 5 * 6e4;
    __name(bucketAt, "bucketAt");
    __name(loadBase, "loadBase");
    __name(latestFrom, "latestFrom");
    __name(historyFrom, "historyFrom");
    __name(queueFromInput, "queueFromInput");
    __name(purgeDashboardCache, "purgeDashboardCache");
    __name(persist, "persist");
    __name(publishDashboardFallbackFromMinuteFact, "publishDashboardFallbackFromMinuteFact");
    pages_dashboard_live_fallback_default = { publishDashboardFallbackFromMinuteFact };
  }
});

// src/minute-facts-fast-store.js
var minute_facts_fast_store_exports = {};
__export(minute_facts_fast_store_exports, {
  buildTrackDescriptor: () => buildTrackDescriptor,
  missingRevisionPositions: () => missingRevisionPositions,
  resolveTracksBulk: () => resolveTracksBulk,
  saveOptimizedLiveMinuteFact: () => saveOptimizedLiveMinuteFact,
  saveOptimizedMinuteFactWithinBudget: () => saveOptimizedMinuteFactWithinBudget
});
async function publishCurrentDashboard(env, input, fact) {
  try {
    const module = await (dashboardPublisherPromise ||= Promise.resolve().then(() => (init_pages_dashboard_live_publisher(), pages_dashboard_live_publisher_exports)));
    return await module.publishDashboardFromMinuteFact(env, input, fact);
  } catch (error) {
    console.error(JSON.stringify({
      event: "pages_dashboard_live_publish_failed",
      minute_at: fact?.minute_at ?? null,
      error: String(error?.message || error).slice(0, 600)
    }));
    try {
      const fallback = await (dashboardFallbackPublisherPromise ||= Promise.resolve().then(() => (init_pages_dashboard_live_fallback(), pages_dashboard_live_fallback_exports)));
      return await fallback.publishDashboardFallbackFromMinuteFact(env, input, fact, { cause: error });
    } catch (fallbackError) {
      console.error(JSON.stringify({
        event: "pages_dashboard_live_fallback_failed",
        minute_at: fact?.minute_at ?? null,
        error: String(fallbackError?.message || fallbackError).slice(0, 600)
      }));
      return { skipped: true, reason: "publish-failed" };
    }
  }
}
function compactPlaybackQueue(queue) {
  if (!queue) return null;
  const tracks = Array.isArray(queue.tracks) ? queue.tracks : [];
  return {
    station_id: queue.station_id ?? null,
    queue_id: queue.queue_id ?? null,
    start_time: queue.start_time ?? null,
    total_track_count: integerOrNull(queue.total_track_count) ?? tracks.length,
    materialized_track_count: integerOrNull(queue.materialized_track_count) ?? tracks.length,
    source_structural_hash: queue.source_structural_hash ?? null,
    source_likes_hash: queue.source_likes_hash ?? null,
    tracks: tracks.map((track, index) => ({
      position: integerOrNull(track?.position) ?? index,
      queue_track_id: track?.queue_track_id ?? null,
      stationhead_track_id: track?.stationhead_track_id ?? null,
      spotify_id: track?.spotify_id ?? null,
      isrc: track?.isrc ?? null,
      bite_count: track?.bite_count ?? null
    }))
  };
}
async function enqueueMinuteEnrichment(env, input) {
  if (!env?.MINUTE_ENRICHMENT_QUEUE?.send) return false;
  const playbackPending = input.revisionId != null && input.broadcasting !== 0;
  await env.MINUTE_ENRICHMENT_QUEUE.send({
    message_type: "minute-fact-enrichment",
    message_version: 1,
    stage: playbackPending ? "playback" : "identity",
    channel_id: input.channelId,
    station_id: input.stationId,
    minute_at: input.minuteAt,
    observed_at: input.observedAt,
    provisional_session_id: input.sessionId,
    revision_id: input.revisionId,
    queue_start_time: input.queueStartTime,
    is_paused: input.paused,
    host_account_id: input.snapshot.host_account_id ?? null,
    host_handle: input.snapshot.host_handle ?? null,
    broadcast_start_time: input.snapshot.broadcast_start_time ?? null,
    is_broadcasting: input.snapshot.is_broadcasting ?? null,
    queue: playbackPending ? compactPlaybackQueue(input.queue) : null
  }, { contentType: "json" });
  return true;
}
function preparedRevision(input) {
  const value = input?.prepared_revision;
  const revisionId = integerOrNull(value?.revision_id);
  if (revisionId == null) return null;
  return {
    revisionId,
    sessionId: integerOrNull(value?.enrichment?.provisional_session_id),
    materializedCount: Math.max(0, integerOrNull(value?.materialized_item_count) ?? 0),
    totalCount: Math.max(
      0,
      integerOrNull(value?.total_item_count) ?? integerOrNull(input?.queue?.total_track_count) ?? input?.queue?.tracks?.length ?? 0
    )
  };
}
async function saveOptimizedLiveMinuteFact(env, input) {
  const db = env?.MINUTE_DB;
  if (!db) return { skipped: true, reason: "minute-db-binding-missing" };
  const snapshot = input.snapshot || {};
  const queue = input.queue || null;
  const tracks = Array.isArray(queue?.tracks) ? queue.tracks : null;
  const prepared2 = preparedRevision(input);
  const observedAt = integerOrNull(input.observedAt) ?? Date.now();
  const receivedAt = Date.now();
  const channelId = integerOrNull(snapshot.channel_id);
  if (channelId == null) return { skipped: true, reason: "channel-id-missing" };
  const stationId = integerOrNull(snapshot.station_id ?? queue?.station_id);
  const minuteAt2 = minuteBucket(observedAt);
  const broadcasting = booleanCode(snapshot.is_broadcasting);
  const queueStartTime = timestampMs(queue?.start_time);
  const paused = booleanCode(queue?.is_paused) === 1;
  const deferred = Boolean(env?.MINUTE_ENRICHMENT_QUEUE?.send);
  const context = {
    channelId,
    minuteAt: minuteAt2,
    queueTracks: tracks?.length || 0,
    revisionId: prepared2?.revisionId ?? null
  };
  const hostId = deferred ? null : await timedStage("resolve_host", context, () => resolveHost(db, {
    accountId: snapshot.host_account_id,
    handle: snapshot.host_handle
  }, observedAt));
  const sessionId = prepared2?.sessionId ?? await timedStage("resolve_session", context, () => resolveLiveSession(db, {
    channelId,
    stationId,
    hostId,
    broadcastStartTime: snapshot.broadcast_start_time,
    isBroadcasting: snapshot.is_broadcasting,
    observedAt
  }));
  let revisionId = null;
  let playback = null;
  let revisionCoverage = null;
  if (queue && tracks && broadcasting !== 0) {
    if (prepared2) {
      revisionId = prepared2.revisionId;
      revisionCoverage = prepared2;
    } else {
      const revision = await timedStage("create_or_resume_revision", context, () => createPartialRevision(
        db,
        env.DB,
        { channelId, stationId, sessionId, queue, observedAt, receivedAt }
      ));
      revisionId = revision.revisionId;
      revisionCoverage = revision;
    }
    context.revisionId = revisionId;
    if (!deferred) {
      playback = await timedStage("update_playback", context, () => updatePlaybackState(db, {
        channelId,
        sessionId,
        revisionId,
        queueStartTime,
        observedAt,
        isPaused: paused
      }));
    }
  }
  const position = integerOrNull(playback?.current_position);
  const trackId = integerOrNull(playback?.current_track_id);
  const scheduleValid = Number(playback?.current_schedule_valid || 0);
  const biteCount = deferred || revisionId == null ? null : await timedStage("write_current_bite", context, () => writeCurrentBite(db, {
    channelId,
    stationId,
    revisionId,
    position,
    trackId,
    observedAt,
    queue
  }));
  let flags = 0;
  if (broadcasting === 0) flags |= FACT_QUALITY_FLAGS.OFFLINE;
  if (broadcasting !== 0 && !queue) flags |= FACT_QUALITY_FLAGS.QUEUE_MISSING;
  if (broadcasting !== 0 && queue && trackId == null) flags |= FACT_QUALITY_FLAGS.TRACK_UNKNOWN;
  if (trackId != null) flags |= FACT_QUALITY_FLAGS.TRACK_INFERRED;
  if (input.comments?.degraded) flags |= FACT_QUALITY_FLAGS.COMMENTS_DEGRADED;
  if (playback?.delayed) flags |= FACT_QUALITY_FLAGS.DELAYED_PAYLOAD;
  if (paused) flags |= FACT_QUALITY_FLAGS.PAUSED;
  const fact = {
    channel_id: channelId,
    station_id: stationId,
    minute_at: minuteAt2,
    observed_at: observedAt,
    received_at: receivedAt,
    source_code: MINUTE_FACT_SOURCE_CODES.live_collector,
    source_priority: 100,
    source_record_id: null,
    collector_id: text(env.COLLECTOR_ID) || "cloudflare-worker",
    broadcast_session_id: sessionId,
    host_id: hostId,
    is_broadcasting: broadcasting,
    broadcast_start_time: timestampMs(snapshot.broadcast_start_time),
    listener_count: integerOrNull(snapshot.listener_count),
    online_member_count: integerOrNull(snapshot.online_member_count),
    total_member_count: integerOrNull(snapshot.total_member_count),
    guest_count: integerOrNull(snapshot.guest_count),
    reported_total_listens: integerOrNull(snapshot.total_listens),
    reported_current_stream_count: reportedStreamCount3(snapshot.current_stream_count),
    queue_revision_id: revisionId,
    queue_id: integerOrNull(queue?.queue_id),
    queue_start_time: queueStartTime,
    is_paused: paused ? 1 : 0,
    queue_track_count: integerOrNull(queue?.total_track_count) ?? tracks?.length ?? null,
    queue_available: queue ? 1 : 0,
    track_id: trackId,
    queue_position: position,
    track_detection_code: trackId == null ? TRACK_DETECTION_METHOD_CODES.unknown : TRACK_DETECTION_METHOD_CODES.queue_inferred,
    track_confidence: trackId == null ? 0 : playback?.delayed ? 0.6 : 0.9,
    schedule_valid: scheduleValid,
    track_bite_count: biteCount,
    comment_count: integerOrNull(input.comments?.commentCount ?? input.comments?.commentsSaved),
    comment_total: integerOrNull(input.comments?.commentTotal),
    comments_degraded: input.comments?.degraded ? 1 : 0,
    quality_score: qualityScore(flags),
    quality_flags: flags
  };
  await timedStage("upsert_minute_fact", context, () => upsertMinuteFact(db, fact));
  if (deferred) {
    await enqueueMinuteEnrichment(env, {
      channelId,
      stationId,
      minuteAt: minuteAt2,
      observedAt,
      sessionId,
      revisionId,
      queueStartTime,
      paused,
      broadcasting,
      snapshot,
      queue
    });
  }
  const dashboardPublication = await publishCurrentDashboard(env, input, fact);
  return {
    skipped: false,
    fact,
    sessionId,
    revisionId,
    revision_materialized_count: revisionCoverage?.materializedCount ?? tracks?.length ?? 0,
    revision_total_count: revisionCoverage?.totalCount ?? integerOrNull(queue?.total_track_count) ?? tracks?.length ?? 0,
    enrichment_deferred: deferred,
    dashboard_publication: dashboardPublication
  };
}
function saveOptimizedMinuteFactWithinBudget(env, input) {
  return saveMinuteFactWithinBudget(
    withMinuteD1WriteThrottling(env),
    input,
    saveOptimizedLiveMinuteFact
  );
}
var dashboardPublisherPromise, dashboardFallbackPublisherPromise;
var init_minute_facts_fast_store = __esm({
  "src/minute-facts-fast-store.js"() {
    init_minute_d1_write_throttle();
    init_minute_facts_write_budget();
    init_minute_partial_revision();
    init_minute_facts_store();
    init_minute_facts_track_descriptor();
    init_minute_facts_track_resolution();
    init_minute_facts_legacy_revision();
    dashboardPublisherPromise = null;
    dashboardFallbackPublisherPromise = null;
    __name(publishCurrentDashboard, "publishCurrentDashboard");
    __name(compactPlaybackQueue, "compactPlaybackQueue");
    __name(enqueueMinuteEnrichment, "enqueueMinuteEnrichment");
    __name(preparedRevision, "preparedRevision");
    __name(saveOptimizedLiveMinuteFact, "saveOptimizedLiveMinuteFact");
    __name(saveOptimizedMinuteFactWithinBudget, "saveOptimizedMinuteFactWithinBudget");
  }
});

// src/minute-facts-read-model.js
function normalizedIsrc6(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function sameTrackIdentity(left, right) {
  const leftTrackId = safePositiveIntegerOrNull(left?.track_id);
  const rightTrackId = safePositiveIntegerOrNull(right?.track_id);
  if (leftTrackId != null && rightTrackId != null) return leftTrackId === rightTrackId;
  const leftIsrc = normalizedIsrc6(left?.isrc);
  const rightIsrc = normalizedIsrc6(right?.isrc);
  if (leftIsrc && rightIsrc) return leftIsrc === rightIsrc;
  const leftSpotifyId = String(left?.spotify_id || "").trim();
  const rightSpotifyId = String(right?.spotify_id || "").trim();
  return Boolean(leftSpotifyId && rightSpotifyId && leftSpotifyId === rightSpotifyId);
}
function preserveReadModelTrackMetadata(queue, previousQueue) {
  if (!queue?.tracks?.length || !previousQueue?.tracks?.length) return queue;
  const previousByPosition = new Map(previousQueue.tracks.map((track, index) => [
    integer(track?.position) ?? index,
    track
  ]));
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    const position = integer(track?.position) ?? index;
    const previous = previousByPosition.get(position);
    if (!previous || !sameTrackIdentity(track, previous)) return track;
    const trackId = safePositiveIntegerOrNull(track.track_id) ?? safePositiveIntegerOrNull(previous.track_id);
    const title = track.title || previous.title || null;
    const artist = track.artist || previous.artist || null;
    const albumName = track.album_name || previous.album_name || null;
    const thumbnailUrl = track.thumbnail_url || previous.thumbnail_url || null;
    if (trackId === safePositiveIntegerOrNull(track.track_id) && title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url) return track;
    changed = true;
    return {
      ...track,
      ...trackId != null ? { track_id: trackId } : {},
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
  });
  return changed ? { ...queue, tracks } : queue;
}
var init_minute_facts_read_model = __esm({
  "src/minute-facts-read-model.js"() {
    init_shared_utils();
    __name(normalizedIsrc6, "normalizedIsrc");
    __name(sameTrackIdentity, "sameTrackIdentity");
    __name(preserveReadModelTrackMetadata, "preserveReadModelTrackMetadata");
  }
});

// src/canonical-track-presentation.js
var init_canonical_track_presentation = __esm({
  "src/canonical-track-presentation.js"() {
    init_canonical_track_rows();
  }
});

// src/read-model-metadata-indexed.js
function normalizedIsrc7(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function placeholders2(count2) {
  return Array.from({ length: count2 }, () => "?").join(",");
}
function missingSchema(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
function canonicalUnavailable(error) {
  return missingSchema(error) || String(error?.message || error).includes(CANONICAL_QUERY_UNAVAILABLE);
}
async function runRows(db, sql, bindings) {
  if (!db?.prepare || !bindings.length) return [];
  const statement = db.prepare(sql).bind(...bindings);
  if (typeof statement?.all !== "function") throw new Error(CANONICAL_QUERY_UNAVAILABLE);
  const result = await statement.all();
  return result?.results || [];
}
function mergeRow(current, rawRow) {
  const row = sanitizeMetadataRow(rawRow);
  if (!current) return row;
  return {
    ...row,
    ...current,
    track_id: safePositiveIntegerOrNull(current.track_id) ?? safePositiveIntegerOrNull(row.track_id),
    title: trackTitleValue(current.title) || trackTitleValue(row.title),
    artist: trackArtistValue(current.artist) || trackArtistValue(row.artist),
    thumbnail_url: current.thumbnail_url || row.thumbnail_url || null,
    fetched_at: Math.max(Number(current.fetched_at || 0), Number(row.fetched_at || 0)) || null
  };
}
function uniqueRows(rows) {
  const byIdentity = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const row = sanitizeMetadataRow(rawRow);
    const trackId = safePositiveIntegerOrNull(row?.track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc7(row?.isrc);
    if (trackId == null && !spotifyId && !isrc) continue;
    const key = trackId != null ? `track:${trackId}` : isrc ? `isrc:${isrc}` : `spotify:${spotifyId}`;
    byIdentity.set(key, mergeRow(byIdentity.get(key), {
      ...row,
      track_id: trackId,
      isrc: isrc || row?.isrc || null
    }));
  }
  return [...byIdentity.values()];
}
async function canonicalRowsByTrackId(db, trackIds) {
  if (!trackIds.length) return [];
  return runRows(db, canonicalTrackPresentationSql(`t.id IN (${placeholders2(trackIds.length)})`), trackIds);
}
async function canonicalRowsByIsrc(db, isrcs) {
  if (!isrcs.length) return [];
  const marks = placeholders2(isrcs.length);
  const [trackRows, dictionaryRows] = await Promise.all([
    runRows(db, `SELECT id AS track_id,isrc FROM sh_tracks WHERE isrc IN (${marks})`, isrcs),
    runRows(db, `SELECT NULL AS track_id,spotify_id,isrc,title,artist,thumbnail_url,
        metadata_fetched_at AS fetched_at
      FROM sh_track_dictionary WHERE isrc IN (${marks})`, isrcs)
  ]);
  const trackIds = [...new Set(trackRows.map((row) => safePositiveIntegerOrNull(row?.track_id)).filter(Boolean))];
  const canonical2 = await canonicalRowsByTrackId(db, trackIds);
  const coveredIsrcs = new Set(canonical2.map((row) => normalizedIsrc7(row?.isrc)).filter(Boolean));
  const dictionaryOnly = dictionaryRows.filter(
    (row) => !coveredIsrcs.has(normalizedIsrc7(row?.isrc))
  );
  return [...canonical2, ...dictionaryOnly];
}
async function trackIdsBySpotify(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  return runRows(db, `SELECT id AS track_id,spotify_id
    FROM sh_tracks
    WHERE spotify_id IN (${placeholders2(spotifyIds.length)})`, spotifyIds);
}
async function dictionaryRowsBySpotify(db, spotifyIds) {
  if (!spotifyIds.length) return [];
  return runRows(db, `SELECT NULL AS track_id,spotify_id,isrc,title,artist,thumbnail_url,
      metadata_fetched_at AS fetched_at
    FROM sh_track_dictionary
    WHERE spotify_id IS NOT NULL AND TRIM(spotify_id)<>''
      AND spotify_id IN (${placeholders2(spotifyIds.length)})`, spotifyIds);
}
function coveredKeys(rows) {
  return {
    isrcs: new Set((rows || []).map((row) => normalizedIsrc7(row?.isrc)).filter(Boolean)),
    spotifyIds: new Set((rows || []).map((row) => text(row?.spotify_id)).filter(Boolean))
  };
}
async function loadReadModelTrackMetadata(env, spotifyIds, isrcs, trackIds = []) {
  const requestedTrackIds = [...new Set(
    (trackIds || []).map(safePositiveIntegerOrNull).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  const requestedSpotifyIds = [...new Set(
    (spotifyIds || []).map(text).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  const requestedIsrcs = [...new Set(
    (isrcs || []).map(normalizedIsrc7).filter(Boolean)
  )].slice(0, MAX_KEYS_PER_TYPE);
  if (!requestedTrackIds.length && !requestedSpotifyIds.length && !requestedIsrcs.length) return [];
  const db = env?.MINUTE_DB;
  if (!db?.prepare) return [];
  try {
    const byTrackId = await canonicalRowsByTrackId(db, requestedTrackIds);
    let resolved = uniqueRows(byTrackId);
    let covered = coveredKeys(resolved);
    const remainingIsrcs = requestedIsrcs.filter((isrc) => !covered.isrcs.has(isrc));
    const byIsrc = await canonicalRowsByIsrc(db, remainingIsrcs);
    if (byIsrc.length) {
      resolved = uniqueRows([...resolved, ...byIsrc]);
      covered = coveredKeys(resolved);
    }
    let remainingSpotifyIds = requestedSpotifyIds.filter((spotifyId) => !covered.spotifyIds.has(spotifyId));
    if (remainingSpotifyIds.length) {
      const spotifyMappings = await trackIdsBySpotify(db, remainingSpotifyIds);
      const mappedTrackIds = [...new Set(spotifyMappings.map((row) => safePositiveIntegerOrNull(row?.track_id)).filter(Boolean))].filter((trackId) => !requestedTrackIds.includes(trackId));
      if (mappedTrackIds.length) {
        const mappedCanonicalRows = await canonicalRowsByTrackId(db, mappedTrackIds);
        if (mappedCanonicalRows.length) {
          resolved = uniqueRows([...resolved, ...mappedCanonicalRows]);
          covered = coveredKeys(resolved);
          remainingSpotifyIds = remainingSpotifyIds.filter((spotifyId) => !covered.spotifyIds.has(spotifyId));
        }
      }
    }
    const bySpotify = await dictionaryRowsBySpotify(db, remainingSpotifyIds);
    return uniqueRows([...resolved, ...bySpotify]);
  } catch (error) {
    if (!canonicalUnavailable(error)) throw error;
    return [];
  }
}
var MAX_KEYS_PER_TYPE, CANONICAL_QUERY_UNAVAILABLE;
var init_read_model_metadata_indexed = __esm({
  "src/read-model-metadata-indexed.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    init_canonical_track_presentation();
    MAX_KEYS_PER_TYPE = 80;
    CANONICAL_QUERY_UNAVAILABLE = "canonical metadata query unavailable";
    __name(normalizedIsrc7, "normalizedIsrc");
    __name(placeholders2, "placeholders");
    __name(missingSchema, "missingSchema");
    __name(canonicalUnavailable, "canonicalUnavailable");
    __name(runRows, "runRows");
    __name(mergeRow, "mergeRow");
    __name(uniqueRows, "uniqueRows");
    __name(canonicalRowsByTrackId, "canonicalRowsByTrackId");
    __name(canonicalRowsByIsrc, "canonicalRowsByIsrc");
    __name(trackIdsBySpotify, "trackIdsBySpotify");
    __name(dictionaryRowsBySpotify, "dictionaryRowsBySpotify");
    __name(coveredKeys, "coveredKeys");
    __name(loadReadModelTrackMetadata, "loadReadModelTrackMetadata");
  }
});

// src/read-model-stationhead-metadata.js
function positiveInteger4(value) {
  const parsed = integerOrNull(value);
  return parsed != null && parsed > 0 ? parsed : null;
}
function normalizedIsrc8(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function placeholders3(count2) {
  return Array.from({ length: count2 }, () => "?").join(",");
}
function missingSchema2(error) {
  return /no such table|no such column/i.test(String(error?.message || error));
}
function mergeRow2(current, rawRow) {
  const row = sanitizeMetadataRow(rawRow);
  if (!row) return current;
  if (!current) return { ...row };
  return {
    ...row,
    ...current,
    track_id: positiveInteger4(current.track_id) ?? positiveInteger4(row.track_id),
    position: integerOrNull(current.position) ?? integerOrNull(row.position),
    queue_track_id: integerOrNull(current.queue_track_id) ?? integerOrNull(row.queue_track_id),
    stationhead_track_id: integerOrNull(current.stationhead_track_id) ?? integerOrNull(row.stationhead_track_id),
    spotify_id: text(current.spotify_id) || text(row.spotify_id),
    isrc: normalizedIsrc8(current.isrc) || normalizedIsrc8(row.isrc) || null,
    title: trackTitleValue(current.title) || trackTitleValue(row.title),
    artist: trackArtistValue(current.artist) || trackArtistValue(row.artist),
    album_name: text(current.album_name) || text(row.album_name),
    thumbnail_url: text(current.thumbnail_url) || text(row.thumbnail_url),
    fetched_at: Math.max(Number(current.fetched_at || 0), Number(row.fetched_at || 0)) || null
  };
}
async function stationheadRows(db, stationheadTrackIds, includeTrackId = true) {
  if (!db?.prepare || !stationheadTrackIds.length) return [];
  try {
    const statement = db.prepare(`SELECT ${includeTrackId ? "id" : "NULL"} AS track_id,
        stationhead_track_id,spotify_id,isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        last_seen_at AS fetched_at
      FROM sh_tracks
      WHERE stationhead_track_id IN (${placeholders3(stationheadTrackIds.length)})
      ORDER BY last_seen_at DESC`).bind(...stationheadTrackIds);
    if (typeof statement?.all !== "function") return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema2(error)) return [];
    throw error;
  }
}
async function latestQueueIdentityRows(db, positions, { source, includeTrackId = true } = {}) {
  if (!db?.prepare || !positions.length) return [];
  if (source !== "minute" && source !== "buddies") {
    throw new TypeError(`latestQueueIdentityRows: unknown source ${String(source)}`);
  }
  const latestQueue = `latest_queue AS (
        SELECT station_id,start_time
        FROM sh_queue_current
        WHERE station_id IS NOT NULL AND start_time IS NOT NULL
        ORDER BY observed_at DESC
        LIMIT 1
      )`;
  const sql = source === "minute" ? `WITH ${latestQueue},
      ranked AS (
        SELECT r.id,r.effective_at,
          ROW_NUMBER() OVER (
            PARTITION BY r.channel_id,COALESCE(r.station_id,-1),r.queue_start_time
            ORDER BY r.effective_at DESC,r.id DESC
          ) AS rn
        FROM latest_queue l
        JOIN sh_queue_revisions r
          ON r.queue_start_time=l.start_time AND r.station_id=l.station_id
          AND r.status='complete'
      )
      SELECT ${includeTrackId ? "i.track_id" : "NULL"} AS track_id,
        i.position,i.queue_track_id,i.stationhead_track_id,i.spotify_id,i.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        r.effective_at AS fetched_at
      FROM ranked r
      JOIN sh_queue_revision_items i ON i.revision_id=r.id
      WHERE r.rn=1 AND i.position IN (${placeholders3(positions.length)})
      ORDER BY r.effective_at DESC` : `WITH ${latestQueue}
      SELECT ${includeTrackId ? "q.track_id" : "NULL"} AS track_id,
        q.position,q.queue_track_id,q.stationhead_track_id,q.spotify_id,q.isrc,
        NULL AS title,NULL AS artist,NULL AS album_name,NULL AS thumbnail_url,
        q.observed_at AS fetched_at
      FROM latest_queue l
      JOIN sh_queue_items q
        ON q.station_id=l.station_id AND q.start_time=l.start_time
      WHERE q.position IN (${placeholders3(positions.length)})
      ORDER BY q.observed_at DESC`;
  try {
    const statement = db.prepare(sql).bind(...positions);
    if (typeof statement?.all !== "function") return [];
    const result = await statement.all();
    return result?.results || [];
  } catch (error) {
    if (missingSchema2(error)) return [];
    throw error;
  }
}
function collectKeys(tracks, limit) {
  const trackIds = /* @__PURE__ */ new Set();
  const spotifyIds = /* @__PURE__ */ new Set();
  const isrcs = /* @__PURE__ */ new Set();
  const stationheadTrackIds = /* @__PURE__ */ new Set();
  const positions = /* @__PURE__ */ new Set();
  for (let index = 0; index < (tracks || []).length; index += 1) {
    const track = tracks[index];
    if (!track || !trackNeedsHydration(track)) continue;
    const trackId = positiveInteger4(track.track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc8(track.isrc);
    const stationheadTrackId = positiveInteger4(track.stationhead_track_id);
    if (trackIds.size < limit && trackId != null) trackIds.add(trackId);
    if (spotifyIds.size < limit && spotifyId) spotifyIds.add(spotifyId);
    if (isrcs.size < limit && isrc) isrcs.add(isrc);
    if (stationheadTrackIds.size < limit && stationheadTrackId != null) {
      stationheadTrackIds.add(stationheadTrackId);
    }
    if (trackId == null && !spotifyId && !isrc && stationheadTrackId == null && positions.size < limit) {
      positions.add(integerOrNull(track.position) ?? index);
    }
    if (trackIds.size === limit && spotifyIds.size === limit && isrcs.size === limit && stationheadTrackIds.size === limit && positions.size === limit) break;
  }
  return { trackIds, spotifyIds, isrcs, stationheadTrackIds, positions };
}
function mergeIdentityRows(rows) {
  const byStationhead = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const id = positiveInteger4(rawRow?.stationhead_track_id);
    if (id == null) continue;
    byStationhead.set(id, mergeRow2(byStationhead.get(id), rawRow));
  }
  return [...byStationhead.values()];
}
function mergeQueueIdentityRows(rows) {
  const byPosition = /* @__PURE__ */ new Map();
  for (const rawRow of rows || []) {
    const position = integerOrNull(rawRow?.position);
    if (position == null) continue;
    byPosition.set(position, mergeRow2(byPosition.get(position), rawRow));
  }
  return [...byPosition.values()];
}
function enrichIdentityRows(identityRows, metadataRows2) {
  const byTrackId = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  for (const row of metadataRows2 || []) {
    const trackId = positiveInteger4(row?.track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc8(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow2(byTrackId.get(trackId), row));
    if (spotifyId) bySpotify.set(spotifyId, mergeRow2(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow2(byIsrc.get(isrc), row));
  }
  return identityRows.map((row) => {
    const byTrackRow = byTrackId.get(positiveInteger4(row?.track_id));
    const byIsrcRow = byIsrc.get(normalizedIsrc8(row?.isrc));
    const bySpotifyRow = bySpotify.get(text(row?.spotify_id));
    let enriched = row;
    if (byTrackRow) enriched = mergeRow2(enriched, byTrackRow);
    if (bySpotifyRow) enriched = mergeRow2(enriched, bySpotifyRow);
    if (byIsrcRow) enriched = mergeRow2(enriched, byIsrcRow);
    return enriched;
  });
}
async function loadPlaybackReadModelTrackMetadata(env, tracks, limit = 80) {
  const boundedLimit = Math.max(1, Math.trunc(Number(limit) || 80));
  const keys = collectKeys(tracks, boundedLimit);
  if (!keys.trackIds.size && !keys.spotifyIds.size && !keys.isrcs.size && !keys.stationheadTrackIds.size && !keys.positions.size) return [];
  const positions = [...keys.positions];
  const localQueueRows = await latestQueueIdentityRows(
    env?.MINUTE_DB,
    positions,
    { source: "minute", includeTrackId: true }
  );
  const sourceQueueRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB ? await latestQueueIdentityRows(
    env.BUDDIES_DB,
    positions,
    { source: "buddies", includeTrackId: false }
  ) : [];
  const queueIdentityRows = mergeQueueIdentityRows([...localQueueRows, ...sourceQueueRows]);
  for (const row of queueIdentityRows) {
    const trackId = positiveInteger4(row.track_id);
    const stationheadTrackId = positiveInteger4(row.stationhead_track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc8(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (stationheadTrackId != null && keys.stationheadTrackIds.size < boundedLimit) {
      keys.stationheadTrackIds.add(stationheadTrackId);
    }
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }
  const stationheadIds = [...keys.stationheadTrackIds];
  const localIdentityRows = await stationheadRows(env?.MINUTE_DB, stationheadIds, true);
  const sourceIdentityRows = env?.BUDDIES_DB && env.BUDDIES_DB !== env.MINUTE_DB ? await stationheadRows(env.BUDDIES_DB, stationheadIds, false) : [];
  const stationheadIdentityRows = mergeIdentityRows([...localIdentityRows, ...sourceIdentityRows]);
  for (const row of stationheadIdentityRows) {
    const trackId = positiveInteger4(row.track_id);
    const spotifyId = text(row.spotify_id);
    const isrc = normalizedIsrc8(row.isrc);
    if (trackId != null && keys.trackIds.size < boundedLimit) keys.trackIds.add(trackId);
    if (spotifyId && keys.spotifyIds.size < boundedLimit) keys.spotifyIds.add(spotifyId);
    if (isrc && keys.isrcs.size < boundedLimit) keys.isrcs.add(isrc);
  }
  const metadataRows2 = keys.trackIds.size || keys.spotifyIds.size || keys.isrcs.size ? await loadReadModelTrackMetadata(
    env,
    [...keys.spotifyIds],
    [...keys.isrcs],
    [...keys.trackIds]
  ) : [];
  const identityRows = [...queueIdentityRows, ...stationheadIdentityRows];
  const enrichedIdentityRows = enrichIdentityRows(identityRows, metadataRows2);
  return [...enrichedIdentityRows, ...metadataRows2];
}
function attachPlaybackReadModelTrackMetadata(queue, rows = []) {
  if (!queue?.tracks?.length || !rows?.length) return queue;
  const byTrackId = /* @__PURE__ */ new Map();
  const byPosition = /* @__PURE__ */ new Map();
  const byQueueTrack = /* @__PURE__ */ new Map();
  const byStationhead = /* @__PURE__ */ new Map();
  const bySpotify = /* @__PURE__ */ new Map();
  const byIsrc = /* @__PURE__ */ new Map();
  for (const rawRow of rows) {
    const row = sanitizeMetadataRow(rawRow);
    const trackId = positiveInteger4(row?.track_id);
    const position = integerOrNull(row?.position);
    const queueTrackId = integerOrNull(row?.queue_track_id);
    const stationheadTrackId = positiveInteger4(row?.stationhead_track_id);
    const spotifyId = text(row?.spotify_id);
    const isrc = normalizedIsrc8(row?.isrc);
    if (trackId != null) byTrackId.set(trackId, mergeRow2(byTrackId.get(trackId), row));
    if (position != null) byPosition.set(position, mergeRow2(byPosition.get(position), row));
    if (queueTrackId != null) byQueueTrack.set(queueTrackId, mergeRow2(byQueueTrack.get(queueTrackId), row));
    if (stationheadTrackId != null) {
      byStationhead.set(stationheadTrackId, mergeRow2(byStationhead.get(stationheadTrackId), row));
    }
    if (spotifyId) bySpotify.set(spotifyId, mergeRow2(bySpotify.get(spotifyId), row));
    if (isrc) byIsrc.set(isrc, mergeRow2(byIsrc.get(isrc), row));
  }
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    if (!track || typeof track !== "object") return track;
    const trackId = positiveInteger4(track.track_id);
    const position = integerOrNull(track.position) ?? index;
    const queueTrackId = integerOrNull(track.queue_track_id);
    const stationheadTrackId = positiveInteger4(track.stationhead_track_id);
    const spotifyId = text(track.spotify_id);
    const isrc = normalizedIsrc8(track.isrc);
    let metadata = mergeRow2(null, trackId == null ? null : byTrackId.get(trackId));
    metadata = mergeRow2(metadata, byPosition.get(position));
    const lookupQueueTrackId = queueTrackId ?? integerOrNull(metadata?.queue_track_id);
    if (lookupQueueTrackId != null) metadata = mergeRow2(metadata, byQueueTrack.get(lookupQueueTrackId));
    const lookupStationheadTrackId = stationheadTrackId ?? positiveInteger4(metadata?.stationhead_track_id);
    if (lookupStationheadTrackId != null) {
      metadata = mergeRow2(metadata, byStationhead.get(lookupStationheadTrackId));
    }
    const lookupIsrc = isrc || normalizedIsrc8(metadata?.isrc);
    if (lookupIsrc) metadata = mergeRow2(metadata, byIsrc.get(lookupIsrc));
    const lookupSpotifyId = spotifyId || text(metadata?.spotify_id);
    if (lookupSpotifyId) metadata = mergeRow2(metadata, bySpotify.get(lookupSpotifyId));
    if (!metadata) return track;
    const title = trackTitleValue(track.title) || trackTitleValue(metadata.title);
    const artist = trackArtistValue(track.artist) || trackArtistValue(metadata.artist);
    const albumName = text(track.album_name) || text(metadata.album_name);
    const thumbnailUrl = text(track.thumbnail_url) || text(metadata.thumbnail_url);
    const resolvedTrackId = trackId ?? positiveInteger4(metadata.track_id);
    const resolvedQueueTrackId = queueTrackId ?? integerOrNull(metadata.queue_track_id);
    const resolvedStationheadTrackId = stationheadTrackId ?? positiveInteger4(metadata.stationhead_track_id);
    const resolvedSpotifyId = spotifyId || text(metadata.spotify_id);
    const resolvedIsrc = isrc || normalizedIsrc8(metadata.isrc) || null;
    const identityChanged = resolvedTrackId != null && resolvedTrackId !== trackId || resolvedQueueTrackId != null && resolvedQueueTrackId !== queueTrackId || resolvedStationheadTrackId != null && resolvedStationheadTrackId !== stationheadTrackId || resolvedSpotifyId != null && resolvedSpotifyId !== spotifyId || resolvedIsrc != null && resolvedIsrc !== isrc;
    if (title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url && !identityChanged) return track;
    changed = true;
    const result = {
      ...track,
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
    if (resolvedTrackId != null) result.track_id = resolvedTrackId;
    if (resolvedQueueTrackId != null) result.queue_track_id = resolvedQueueTrackId;
    if (resolvedStationheadTrackId != null) result.stationhead_track_id = resolvedStationheadTrackId;
    if (resolvedSpotifyId != null) result.spotify_id = resolvedSpotifyId;
    if (resolvedIsrc != null) result.isrc = resolvedIsrc;
    return result;
  });
  return changed ? { ...queue, tracks } : queue;
}
var init_read_model_stationhead_metadata = __esm({
  "src/read-model-stationhead-metadata.js"() {
    init_read_model_metadata_indexed();
    init_track_metadata_quality();
    init_shared_utils();
    __name(positiveInteger4, "positiveInteger");
    __name(normalizedIsrc8, "normalizedIsrc");
    __name(placeholders3, "placeholders");
    __name(missingSchema2, "missingSchema");
    __name(mergeRow2, "mergeRow");
    __name(stationheadRows, "stationheadRows");
    __name(latestQueueIdentityRows, "latestQueueIdentityRows");
    __name(collectKeys, "collectKeys");
    __name(mergeIdentityRows, "mergeIdentityRows");
    __name(mergeQueueIdentityRows, "mergeQueueIdentityRows");
    __name(enrichIdentityRows, "enrichIdentityRows");
    __name(loadPlaybackReadModelTrackMetadata, "loadPlaybackReadModelTrackMetadata");
    __name(attachPlaybackReadModelTrackMetadata, "attachPlaybackReadModelTrackMetadata");
  }
});

// src/track-title-artist-identity.js
function normalizedName(value, type) {
  const usable = type === "title" ? trackTitleValue(value) : trackArtistValue(value);
  if (!usable) return null;
  return usable.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}
function trackTitleArtistKey(value) {
  const title = normalizedName(value?.title, "title");
  const artist = normalizedName(value?.artist, "artist");
  return title && artist ? `${title}${artist}` : null;
}
var init_track_title_artist_identity = __esm({
  "src/track-title-artist-identity.js"() {
    init_track_metadata_quality();
    init_shared_utils();
    __name(normalizedName, "normalizedName");
    __name(trackTitleArtistKey, "trackTitleArtistKey");
  }
});

// src/read-model-metadata-plan.js
function normalizedIdentity(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function canonicalIdentity(track) {
  const trackId = Number(track?.track_id);
  return Number.isSafeInteger(trackId) && trackId > 0;
}
function providerIdentity(track) {
  return Boolean(
    trackSpotifyIdValue(track) || normalizedIdentity(track?.isrc)
  );
}
function stationheadIdentity(track) {
  const stationheadTrackId = Number(track?.stationhead_track_id);
  return Number.isFinite(stationheadTrackId) && stationheadTrackId > 0;
}
function identityState(track) {
  const hasProviderIdentity = providerIdentity(track);
  if (canonicalIdentity(track)) {
    return {
      hasProviderIdentity,
      hasLookup: true,
      needsProviderIdentity: false
    };
  }
  if (hasProviderIdentity) {
    return {
      hasProviderIdentity: true,
      hasLookup: true,
      needsProviderIdentity: false
    };
  }
  const hasTitleArtist = Boolean(trackTitleArtistKey(track));
  return {
    hasProviderIdentity: false,
    hasLookup: stationheadIdentity(track) || hasTitleArtist,
    needsProviderIdentity: hasTitleArtist
  };
}
function tracksFromQueue(queue) {
  return Array.isArray(queue?.tracks) ? queue.tracks : null;
}
function queueNeedsPreservation(queue) {
  const tracks = tracksFromQueue(queue);
  if (!tracks) return false;
  const trackCount = tracks.length;
  for (let index = 0; index < trackCount; index += 1) {
    const track = tracks[index];
    if (!track || typeof track !== "object") continue;
    const metadataIncomplete = trackNeedsHydration(track);
    const identity2 = identityState(track);
    if (metadataIncomplete || identity2.needsProviderIdentity || !track.album_name) return true;
  }
  return false;
}
var init_read_model_metadata_plan = __esm({
  "src/read-model-metadata-plan.js"() {
    init_track_metadata_quality();
    init_track_title_artist_identity();
    __name(normalizedIdentity, "normalizedIdentity");
    __name(canonicalIdentity, "canonicalIdentity");
    __name(providerIdentity, "providerIdentity");
    __name(stationheadIdentity, "stationheadIdentity");
    __name(identityState, "identityState");
    __name(tracksFromQueue, "tracksFromQueue");
    __name(queueNeedsPreservation, "queueNeedsPreservation");
  }
});

// src/read-model-stages.js
var read_model_stages_exports = {};
__export(read_model_stages_exports, {
  hydrateReadModelMetadata: () => hydrateReadModelMetadata,
  prepareReadModelForWrite: () => prepareReadModelForWrite,
  preserveReadModelForWrite: () => preserveReadModelForWrite,
  stableChannelPresentation: () => stableChannelPresentation,
  writePreparedReadModel: () => writePreparedReadModel
});
function positiveInteger5(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
}
function timestamp(value) {
  const numeric2 = integer(value);
  if (numeric2 != null) return numeric2;
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
}
function booleanCode2(value) {
  if (value == null) return null;
  if (value === false || value === 0 || String(value).toLowerCase() === "false") return 0;
  return 1;
}
function normalizedIsrc9(value) {
  return String(value || "").trim().toUpperCase();
}
function queueValueFromJson(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function sameStableQueueTrack(current, previous) {
  const currentTrackId = positiveInteger5(current?.track_id);
  const previousTrackId = positiveInteger5(previous?.track_id);
  if (currentTrackId != null && previousTrackId != null) return currentTrackId === previousTrackId;
  const currentQueueTrackId = positiveInteger5(current?.queue_track_id);
  const previousQueueTrackId = positiveInteger5(previous?.queue_track_id);
  if (currentQueueTrackId != null && previousQueueTrackId != null) {
    return currentQueueTrackId === previousQueueTrackId;
  }
  const currentStationheadTrackId = positiveInteger5(current?.stationhead_track_id);
  const previousStationheadTrackId = positiveInteger5(previous?.stationhead_track_id);
  if (currentStationheadTrackId != null && previousStationheadTrackId != null) {
    return currentStationheadTrackId === previousStationheadTrackId;
  }
  const currentIsrc = normalizedIsrc9(current?.isrc);
  const previousIsrc = normalizedIsrc9(previous?.isrc);
  if (currentIsrc && previousIsrc) return currentIsrc === previousIsrc;
  const currentSpotifyId = String(current?.spotify_id || "").trim();
  const previousSpotifyId = String(previous?.spotify_id || "").trim();
  if (currentSpotifyId && previousSpotifyId) return currentSpotifyId === previousSpotifyId;
  const currentDuration = positiveInteger5(current?.duration_ms);
  const previousDuration = positiveInteger5(previous?.duration_ms);
  return currentDuration != null && currentDuration === previousDuration;
}
function preserveStablePositionMetadata(queue, previousQueue) {
  if (!queue?.tracks?.length || !previousQueue?.tracks?.length) return queue;
  const previousByPosition = new Map(previousQueue.tracks.map((track, index) => [
    integer(track?.position) ?? index,
    track
  ]));
  let changed = false;
  const tracks = queue.tracks.map((track, index) => {
    if (!track || typeof track !== "object") return track;
    const position = integer(track.position) ?? index;
    const previous = previousByPosition.get(position);
    if (!previous || !sameStableQueueTrack(track, previous)) return track;
    const trackId = positiveInteger5(track.track_id) ?? positiveInteger5(previous.track_id);
    const title = track.title || previous.title || null;
    const artist = track.artist || previous.artist || null;
    const albumName = track.album_name || previous.album_name || null;
    const thumbnailUrl = track.thumbnail_url || previous.thumbnail_url || null;
    if (trackId === positiveInteger5(track.track_id) && title === track.title && artist === track.artist && albumName === track.album_name && thumbnailUrl === track.thumbnail_url) return track;
    changed = true;
    return {
      ...track,
      ...trackId != null ? { track_id: trackId } : {},
      title,
      artist,
      album_name: albumName,
      thumbnail_url: thumbnailUrl
    };
  });
  return changed ? { ...queue, tracks } : queue;
}
function stableChannelPresentation(value) {
  const presentation = objectValue(value) || {};
  let changed = false;
  let result = presentation;
  const stripStreaming = /* @__PURE__ */ __name((container, key) => {
    const owner = objectValue(container);
    const streaming = objectValue(owner?.[key]);
    if (!owner || !streaming || !Object.hasOwn(streaming, "current_stream_count")) return owner;
    const { current_stream_count: _ignored, ...stable } = streaming;
    changed = true;
    return { ...owner, [key]: stable };
  }, "stripStreaming");
  const topLevel = stripStreaming(result, "streaming_party");
  if (topLevel !== result) result = topLevel;
  const currentStation = stripStreaming(result.current_station, "streaming_party");
  if (currentStation !== result.current_station) {
    result = { ...result, current_station: currentStation };
  }
  return changed ? result : presentation;
}
async function hydrateReadModelMetadata(env, readModel) {
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const originalQueue = readModel?.queue?.value;
  const queue = sanitizeQueueTrackMetadata(originalQueue);
  if (!queue?.tracks?.length) return readModel;
  const baseReadModel = queue === originalQueue ? readModel : { ...readModel, queue: { ...readModel.queue, value: queue } };
  const rows = await loadPlaybackReadModelTrackMetadata(env, queue.tracks, TRACK_METADATA_KEY_LIMIT);
  const metadataHydrated = rows.length ? attachPlaybackReadModelTrackMetadata(queue, rows) : queue;
  const canonicalSeeds = rows.filter((row) => positiveInteger5(row?.track_id) != null && !trackNeedsHydration(row));
  const canonicalTracks = await canonicalizeTrackRows(
    env?.MINUTE_DB,
    metadataHydrated.tracks,
    { seedRows: canonicalSeeds }
  );
  const canonicalQueue = canonicalTracks === metadataHydrated.tracks ? metadataHydrated : { ...metadataHydrated, tracks: canonicalTracks };
  return canonicalQueue === queue ? baseReadModel : { ...baseReadModel, queue: { ...baseReadModel.queue, value: canonicalQueue } };
}
async function preserveReadModelForWrite(env, readModel) {
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const originalQueue = readModel?.queue?.value;
  const queue = sanitizeQueueTrackMetadata(originalQueue);
  const baseReadModel = queue === originalQueue ? readModel : { ...readModel, queue: { ...readModel.queue, value: queue } };
  const channelId = integer(readModel?.channel?.channel_id);
  if (!env?.MINUTE_DB || channelId == null || !queue?.tracks?.length || !queueNeedsPreservation(queue)) return baseReadModel;
  const previous = await env.MINUTE_DB.prepare(`SELECT queue_id,start_time,queue_json
    FROM sh_queue_read_model_current WHERE channel_id=? LIMIT 1`).bind(channelId).first();
  if (!previous || integer(previous.queue_id) !== integer(readModel.queue.queue_id) || timestamp(previous.start_time) !== timestamp(readModel.queue.start_time)) return baseReadModel;
  const previousQueue = sanitizeQueueTrackMetadata(queueValueFromJson(previous.queue_json));
  const identityPreserved = preserveReadModelTrackMetadata(queue, previousQueue);
  const preserved = preserveStablePositionMetadata(identityPreserved, previousQueue);
  return preserved === queue ? baseReadModel : { ...baseReadModel, queue: { ...baseReadModel.queue, value: preserved } };
}
async function prepareReadModelForWrite(env, readModel) {
  const preserved = await preserveReadModelForWrite(env, readModel);
  return hydrateReadModelMetadata(env, preserved);
}
async function writePreparedReadModel(env, readModel) {
  if (!env?.MINUTE_DB) throw new Error("minute fact read model MINUTE_DB binding is missing");
  if (!readModel || typeof readModel !== "object") throw new Error("minute fact read model payload is missing");
  const channel = readModel.channel || {};
  const queue = readModel.queue || {};
  const collector = readModel.collector || {};
  const channelId = integer(channel.channel_id);
  const observedAt = integer(channel.observed_at);
  if (channelId == null || observedAt == null) throw new Error("channel read model identity is missing");
  const collectorId = String(collector.collector_id || "").trim();
  if (!collectorId) throw new Error("collector read model identity is missing");
  const presentationJson = JSON.stringify(stableChannelPresentation(channel.presentation));
  const queueValue = sanitizeQueueTrackMetadata(queue.value);
  await env.MINUTE_DB.batch([
    env.MINUTE_DB.prepare(`INSERT INTO sh_channel_read_model(channel_id,observed_at,presentation_json)
      VALUES(?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
        observed_at=excluded.observed_at,presentation_json=excluded.presentation_json
      WHERE excluded.observed_at>=sh_channel_read_model.observed_at
        AND excluded.presentation_json IS NOT sh_channel_read_model.presentation_json`).bind(channelId, observedAt, presentationJson),
    env.MINUTE_DB.prepare(`INSERT INTO sh_queue_read_model_current(
        channel_id,observed_at,station_id,queue_id,start_time,is_paused,queue_json
      ) VALUES(?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET
        observed_at=excluded.observed_at,station_id=excluded.station_id,queue_id=excluded.queue_id,
        start_time=excluded.start_time,is_paused=excluded.is_paused,queue_json=excluded.queue_json
      WHERE excluded.observed_at>=sh_queue_read_model_current.observed_at AND (
        excluded.station_id IS NOT sh_queue_read_model_current.station_id
        OR excluded.queue_id IS NOT sh_queue_read_model_current.queue_id
        OR excluded.start_time IS NOT sh_queue_read_model_current.start_time
        OR excluded.is_paused IS NOT sh_queue_read_model_current.is_paused
        OR excluded.queue_json IS NOT sh_queue_read_model_current.queue_json
        OR excluded.observed_at-sh_queue_read_model_current.observed_at>=${READ_MODEL_CHECKPOINT_MS}
      )`).bind(
      channelId,
      observedAt,
      integer(queue.station_id),
      integer(queue.queue_id),
      timestamp(queue.start_time),
      booleanCode2(queue.is_paused),
      JSON.stringify(queueValue || null)
    ),
    env.MINUTE_DB.prepare(`INSERT INTO sh_collector_read_model(
        collector_id,last_run_at,last_success_at,last_error_present,updated_at
      ) VALUES(?,?,?,?,?) ON CONFLICT(collector_id) DO UPDATE SET
        last_run_at=excluded.last_run_at,last_success_at=excluded.last_success_at,
        last_error_present=excluded.last_error_present,updated_at=excluded.updated_at
      WHERE excluded.updated_at>=sh_collector_read_model.updated_at AND (
        excluded.last_error_present IS NOT sh_collector_read_model.last_error_present
        OR (sh_collector_read_model.last_success_at IS NULL AND excluded.last_success_at IS NOT NULL)
        OR excluded.updated_at-sh_collector_read_model.updated_at>=${READ_MODEL_CHECKPOINT_MS}
      )`).bind(
      collectorId,
      integer(collector.last_run_at),
      integer(collector.last_success_at),
      Number(Boolean(collector.last_error_present)),
      integer(collector.updated_at) ?? observedAt
    )
  ]);
}
var READ_MODEL_CHECKPOINT_MS, TRACK_METADATA_KEY_LIMIT;
var init_read_model_stages = __esm({
  "src/read-model-stages.js"() {
    init_minute_facts_read_model();
    init_read_model_stationhead_metadata();
    init_canonical_track_rows();
    init_read_model_metadata_plan();
    init_track_metadata_quality();
    init_shared_utils();
    READ_MODEL_CHECKPOINT_MS = 20 * 6e4;
    __name(positiveInteger5, "positiveInteger");
    __name(timestamp, "timestamp");
    __name(booleanCode2, "booleanCode");
    __name(normalizedIsrc9, "normalizedIsrc");
    __name(queueValueFromJson, "queueValueFromJson");
    __name(sameStableQueueTrack, "sameStableQueueTrack");
    __name(preserveStablePositionMetadata, "preserveStablePositionMetadata");
    __name(stableChannelPresentation, "stableChannelPresentation");
    TRACK_METADATA_KEY_LIMIT = 80;
    __name(hydrateReadModelMetadata, "hydrateReadModelMetadata");
    __name(preserveReadModelForWrite, "preserveReadModelForWrite");
    __name(prepareReadModelForWrite, "prepareReadModelForWrite");
    __name(writePreparedReadModel, "writePreparedReadModel");
  }
});

// src/minute-production-entry.js
var minute_production_entry_exports = {};
__export(minute_production_entry_exports, {
  consumeMinuteQueue: () => consumeMinuteQueue,
  default: () => minute_production_entry_default
});
function noReceipt() {
  return false;
}
function ignoreReceipt() {
}
function skipCommentTask() {
  return SKIPPED_COMMENT_TASK;
}
function liveJobKind(payload, options = {}) {
  return String(options.jobKind || (payload?.rebuild ? "rebuild" : "live")).toLowerCase();
}
function inlineLiveDeriveEnabled(env, payload, options = {}) {
  return enabled(env?.LIVE_DERIVE_INLINE_ENABLED) && !enabled(env?.LIVE_REVISION_MATERIALIZATION_ENABLED) && liveJobKind(payload, options) === "live" && !payload?.rebuild;
}
function directLiveDeriveEnabled(env, payload, options = {}) {
  return enabled(env?.LIVE_DERIVE_DIRECT_QUEUE_ENABLED) && !enabled(env?.LIVE_REVISION_MATERIALIZATION_ENABLED) && liveJobKind(payload, options) === "live" && !payload?.rebuild;
}
function inlineLiveEnv(env) {
  const active = Object.create(env || null);
  Object.defineProperty(active, "MINUTE_ENRICHMENT_QUEUE", {
    value: null,
    enumerable: false,
    configurable: true
  });
  return active;
}
function minuteFactIdentity(payload) {
  const channelId = integer(payload?.snapshot?.channel_id);
  const observedAt = integer(payload?.observedAt);
  const minuteAt2 = observedAt == null ? null : Math.floor(observedAt / 6e4) * 6e4;
  const jobId = channelId == null || minuteAt2 == null ? null : `minute-fact:${channelId}:${minuteAt2}`;
  return { channelId, minuteAt: minuteAt2, jobId };
}
function deterministicD1Failure(error) {
  return DETERMINISTIC_D1_ERROR.test(String(error?.message || error));
}
function consumeQuarantinedJob(jobId) {
  if (!jobId || !quarantinedInlineJobs.has(jobId)) return false;
  quarantinedInlineJobs.delete(jobId);
  return true;
}
async function quarantineInlineLiveFailure(env, payload, error) {
  const bucket = env?.QUEUE_QUARANTINE_R2 || env?.PAGES_RESPONSE_R2;
  if (!bucket?.put) throw error;
  const identity2 = minuteFactIdentity(payload);
  const quarantinedAt = Date.now();
  const key = `queue-quarantine/minute-live/${identity2.jobId || `unknown-${quarantinedAt}`}.json`;
  await bucket.put(key, JSON.stringify({
    quarantine_version: 1,
    quarantined_at: quarantinedAt,
    reason: "deterministic-d1-binding-error",
    error: String(error?.message || error).slice(0, 800),
    job_id: identity2.jobId,
    channel_id: identity2.channelId,
    minute_at: identity2.minuteAt,
    payload
  }), { httpMetadata: { contentType: "application/json" } });
  if (identity2.jobId) quarantinedInlineJobs.add(identity2.jobId);
  console.error(JSON.stringify({
    event: "minute_live_inline_quarantined",
    job_id: identity2.jobId,
    channel_id: identity2.channelId,
    minute_at: identity2.minuteAt,
    storage_key: key,
    error: String(error?.message || error).slice(0, 800)
  }));
  return {
    enqueued: true,
    direct: true,
    inline: true,
    quarantined: true,
    terminal: true,
    channel_id: identity2.channelId,
    minute_at: identity2.minuteAt,
    job_kind: "live",
    job_priority: 100
  };
}
async function saveColdOptimizedMinuteFact(activeEnv, payload) {
  const module = await (fastStoreModulePromise ||= Promise.resolve().then(() => (init_minute_facts_fast_store(), minute_facts_fast_store_exports)));
  defaultSaveOptimizedMinuteFactWithinBudget = module.saveOptimizedMinuteFactWithinBudget;
  return defaultSaveOptimizedMinuteFactWithinBudget(activeEnv, payload);
}
function saveDefaultOptimizedMinuteFact(activeEnv, payload) {
  if (defaultSaveOptimizedMinuteFactWithinBudget) {
    return defaultSaveOptimizedMinuteFactWithinBudget(activeEnv, payload);
  }
  return saveColdOptimizedMinuteFact(activeEnv, payload);
}
async function runInlineLiveDerive(write, activeEnv, payload) {
  let result;
  try {
    result = await write(inlineLiveEnv(activeEnv), payload);
  } catch (error) {
    if (deterministicD1Failure(error)) {
      return quarantineInlineLiveFailure(activeEnv, payload, error);
    }
    throw error;
  }
  if (result?.skipped) {
    const error = new Error(`inline live derive skipped: ${String(result.reason || "unknown")}`);
    error.code = "MINUTE_LIVE_INLINE_SKIPPED";
    throw error;
  }
  const identity2 = minuteFactIdentity(payload);
  return {
    enqueued: true,
    direct: true,
    inline: true,
    channel_id: identity2.channelId,
    minute_at: identity2.minuteAt,
    job_kind: "live",
    job_priority: 100
  };
}
async function enqueueProductionMinute(activeEnv, payload, options) {
  if (inlineLiveDeriveEnabled(activeEnv, payload, options)) {
    return runInlineLiveDerive(saveDefaultOptimizedMinuteFact, activeEnv, payload);
  }
  if (directLiveDeriveEnabled(activeEnv, payload, options)) {
    return enqueueDirectLiveMinuteDerive(activeEnv, payload);
  }
  const accepted = await productionEnqueueMinuteFactJob(activeEnv, payload, options);
  await enqueueMinuteDeriveTrigger(activeEnv, accepted);
  return accepted;
}
async function saveColdDefaultReadModels(activeEnv, readModel, _jobId) {
  const module = await (readModelModulePromise ||= Promise.resolve().then(() => (init_read_model_stages(), read_model_stages_exports)));
  defaultSaveMinuteFactReadModels = /* @__PURE__ */ __name(async (env, model) => {
    const prepared2 = await module.prepareReadModelForWrite(env, model);
    return module.writePreparedReadModel(env, prepared2);
  }, "defaultSaveMinuteFactReadModels");
  return defaultSaveMinuteFactReadModels(activeEnv, readModel);
}
function saveDefaultReadModels(activeEnv, readModel, jobId) {
  if (consumeQuarantinedJob(jobId) || !readModel) return void 0;
  if (defaultSaveMinuteFactReadModels) {
    return defaultSaveMinuteFactReadModels(activeEnv, readModel);
  }
  return saveColdDefaultReadModels(activeEnv, readModel, jobId);
}
async function consumeColdProductionMinuteQueue(batch, env) {
  const [queueModule, inboxModule] = await (productionModulesPromise ||= Promise.all([
    Promise.resolve().then(() => (init_minute_facts_queue(), minute_facts_queue_exports)),
    Promise.resolve().then(() => (init_minute_facts_inbox(), minute_facts_inbox_exports))
  ]));
  productionEnqueueMinuteFactJob = inboxModule.enqueueMinuteFactJob;
  productionConsumeMinuteFactBatch = queueModule.consumeMinuteFactBatch;
  return productionConsumeMinuteFactBatch(batch, env, PRODUCTION_HANDLERS);
}
function consumeProductionMinuteQueue(batch, env) {
  if (productionConsumeMinuteFactBatch) {
    return productionConsumeMinuteFactBatch(batch, env, PRODUCTION_HANDLERS);
  }
  return consumeColdProductionMinuteQueue(batch, env);
}
function injectedHandlers(dependencies, enqueueMinuteFactJob2, enqueueDerive, enqueueDirect, saveInline) {
  return {
    hasReceipt: noReceipt,
    saveReceipt: ignoreReceipt,
    saveCommentTask: skipCommentTask,
    enqueue: /* @__PURE__ */ __name(async (activeEnv, payload, options) => {
      if (inlineLiveDeriveEnabled(activeEnv, payload, options)) {
        return runInlineLiveDerive(saveInline, activeEnv, payload);
      }
      if (directLiveDeriveEnabled(activeEnv, payload, options)) {
        return enqueueDirect(activeEnv, payload);
      }
      const accepted = await enqueueMinuteFactJob2(activeEnv, payload, options);
      await enqueueDerive(activeEnv, accepted);
      return accepted;
    }, "enqueue"),
    saveReadModels: saveDefaultReadModels
  };
}
async function consumeInjectedMinuteQueue(batch, env, dependencies) {
  const [queueModule, inboxModule] = await Promise.all([
    dependencies.consumeMinuteFactBatch ? null : Promise.resolve().then(() => (init_minute_facts_queue(), minute_facts_queue_exports)),
    dependencies.enqueueMinuteFactJob ? null : Promise.resolve().then(() => (init_minute_facts_inbox(), minute_facts_inbox_exports))
  ]);
  const consumeMinuteFactBatch2 = dependencies.consumeMinuteFactBatch || queueModule.consumeMinuteFactBatch;
  const enqueueMinuteFactJob2 = dependencies.enqueueMinuteFactJob || inboxModule.enqueueMinuteFactJob;
  const enqueueDerive = dependencies.enqueueMinuteDeriveTrigger || enqueueMinuteDeriveTrigger;
  const enqueueDirect = dependencies.enqueueDirectLiveMinuteDerive || enqueueDirectLiveMinuteDerive;
  const saveInline = dependencies.saveOptimizedMinuteFactWithinBudget || saveDefaultOptimizedMinuteFact;
  return consumeMinuteFactBatch2(
    batch,
    env,
    injectedHandlers(dependencies, enqueueMinuteFactJob2, enqueueDerive, enqueueDirect, saveInline)
  );
}
function consumeMinuteQueue(batch, env, _ctx, dependencies = EMPTY_DEPENDENCIES) {
  if (dependencies === EMPTY_DEPENDENCIES) {
    return consumeProductionMinuteQueue(batch, env);
  }
  return consumeInjectedMinuteQueue(batch, env, dependencies);
}
var SKIPPED_COMMENT_TASK, DETERMINISTIC_D1_ERROR, quarantinedInlineJobs, productionModulesPromise, productionConsumeMinuteFactBatch, productionEnqueueMinuteFactJob, readModelModulePromise, defaultSaveMinuteFactReadModels, fastStoreModulePromise, defaultSaveOptimizedMinuteFactWithinBudget, PRODUCTION_HANDLERS, minute_production_entry_default;
var init_minute_production_entry = __esm({
  "src/minute-production-entry.js"() {
    init_minute_derive_trigger();
    init_shared_utils();
    SKIPPED_COMMENT_TASK = Object.freeze({ created: false, skipped: true });
    DETERMINISTIC_D1_ERROR = /wrong number of parameter bindings|incorrect number of bindings|bind or column index out of range|SQLITE_RANGE/i;
    quarantinedInlineJobs = /* @__PURE__ */ new Set();
    productionModulesPromise = null;
    productionConsumeMinuteFactBatch = null;
    productionEnqueueMinuteFactJob = null;
    readModelModulePromise = null;
    defaultSaveMinuteFactReadModels = null;
    fastStoreModulePromise = null;
    defaultSaveOptimizedMinuteFactWithinBudget = null;
    __name(noReceipt, "noReceipt");
    __name(ignoreReceipt, "ignoreReceipt");
    __name(skipCommentTask, "skipCommentTask");
    __name(liveJobKind, "liveJobKind");
    __name(inlineLiveDeriveEnabled, "inlineLiveDeriveEnabled");
    __name(directLiveDeriveEnabled, "directLiveDeriveEnabled");
    __name(inlineLiveEnv, "inlineLiveEnv");
    __name(minuteFactIdentity, "minuteFactIdentity");
    __name(deterministicD1Failure, "deterministicD1Failure");
    __name(consumeQuarantinedJob, "consumeQuarantinedJob");
    __name(quarantineInlineLiveFailure, "quarantineInlineLiveFailure");
    __name(saveColdOptimizedMinuteFact, "saveColdOptimizedMinuteFact");
    __name(saveDefaultOptimizedMinuteFact, "saveDefaultOptimizedMinuteFact");
    __name(runInlineLiveDerive, "runInlineLiveDerive");
    __name(enqueueProductionMinute, "enqueueProductionMinute");
    __name(saveColdDefaultReadModels, "saveColdDefaultReadModels");
    __name(saveDefaultReadModels, "saveDefaultReadModels");
    PRODUCTION_HANDLERS = Object.freeze({
      hasReceipt: noReceipt,
      saveReceipt: ignoreReceipt,
      saveCommentTask: skipCommentTask,
      enqueue: enqueueProductionMinute,
      // Rollout compatibility only. Current chained messages have read_model=null
      // because sh-minute-read-model is the sole owner of those writes.
      saveReadModels: saveDefaultReadModels
    });
    __name(consumeColdProductionMinuteQueue, "consumeColdProductionMinuteQueue");
    __name(consumeProductionMinuteQueue, "consumeProductionMinuteQueue");
    __name(injectedHandlers, "injectedHandlers");
    __name(consumeInjectedMinuteQueue, "consumeInjectedMinuteQueue");
    __name(consumeMinuteQueue, "consumeMinuteQueue");
    minute_production_entry_default = {
      queue: consumeProductionMinuteQueue
    };
  }
});

// src/collector-minute-fact-inline.js
function runtimeInlineEnv(env) {
  const active = Object.create(env || null);
  Object.defineProperties(active, {
    LIVE_DERIVE_INLINE_ENABLED: { value: true, enumerable: false },
    LIVE_REVISION_MATERIALIZATION_ENABLED: { value: false, enumerable: false },
    MINUTE_ENRICHMENT_INLINE_PIPELINE_ENABLED: { value: true, enumerable: false }
  });
  return active;
}
async function defaultConsumeMinuteQueue(batch, env) {
  const module = await (consumeMinuteQueuePromise ||= Promise.resolve().then(() => (init_minute_production_entry(), minute_production_entry_exports)));
  return module.consumeMinuteQueue(batch, env);
}
async function processInlineMinuteFactJob(env, input = {}, options = {}, dependencies = {}) {
  if (!env?.MINUTE_DB?.prepare) throw new Error("collector inline MINUTE_DB binding is missing");
  const body = minuteFactQueueMessage(input, options);
  let acked = false;
  let retried = false;
  let retryOptions = null;
  const message = {
    id: body.job_id,
    body,
    attempts: 1,
    ack() {
      acked = true;
    },
    retry(value = {}) {
      retried = true;
      retryOptions = value;
    }
  };
  const consume = dependencies.consumeMinuteQueue || defaultConsumeMinuteQueue;
  const summary = await consume({
    queue: "stationhead-buddies-facts",
    messages: [message]
  }, runtimeInlineEnv(env));
  if (retried || Number(summary?.retried || 0) > 0) {
    const error = new Error(`collector inline minute fact requested retry${retryOptions?.delaySeconds ? ` after ${retryOptions.delaySeconds}s` : ""}`);
    error.code = "COLLECTOR_INLINE_MINUTE_FACT_RETRY";
    throw error;
  }
  if (!acked) {
    const error = new Error("collector inline minute fact completed without acknowledgement");
    error.code = "COLLECTOR_INLINE_MINUTE_FACT_UNACKED";
    throw error;
  }
  return {
    enqueued: Number(summary?.enqueued || 0) > 0,
    duplicate: Number(summary?.duplicates || 0) > 0,
    channel_id: body.channel_id,
    minute_at: body.minute_at,
    job_kind: body.options.jobKind,
    job_priority: body.options.jobPriority
  };
}
var consumeMinuteQueuePromise;
var init_collector_minute_fact_inline = __esm({
  "src/collector-minute-fact-inline.js"() {
    init_minute_facts_queue();
    consumeMinuteQueuePromise = null;
    __name(runtimeInlineEnv, "runtimeInlineEnv");
    __name(defaultConsumeMinuteQueue, "defaultConsumeMinuteQueue");
    __name(processInlineMinuteFactJob, "processInlineMinuteFactJob");
  }
});

// src/collector-minute-fact-outbox.js
function integer2(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
}
function positiveInteger6(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.trunc(parsed) : fallback;
}
function minuteFactOutboxRetryDelayMs(attempts) {
  const count2 = integer2(attempts);
  if (count2 <= 0) return 0;
  return Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * 2 ** Math.min(count2 - 1, 8));
}
async function oldestPendingRow(env) {
  return env.DB.prepare(`SELECT job_id,payload_json,attempts,created_at,last_attempt_at,last_error
    FROM sh_minute_fact_outbox
    WHERE status='pending'
    ORDER BY created_at ASC LIMIT 1`).first();
}
async function pendingCount(env) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM sh_minute_fact_outbox WHERE status='pending'"
  ).first();
  return integer2(row?.count);
}
async function currentDeliveryState(env, jobId) {
  if (!jobId) return null;
  return env.DB.prepare(
    "SELECT status,payload_json FROM sh_minute_fact_outbox WHERE job_id=? LIMIT 1"
  ).bind(String(jobId)).first();
}
async function quarantineRow(env, row, now) {
  const error = sanitizeFailureDetail(row?.last_error || "retry limit exceeded").slice(0, 500);
  let pointer = null;
  try {
    const payload = JSON.parse(String(row?.payload_json || ""));
    if (payload?.message_type === "minute-fact-pointer") {
      pointer = {
        storage_key: String(payload.storage_key || ""),
        payload_bytes: integer2(payload.payload_bytes)
      };
    }
  } catch {
  }
  const marker = JSON.stringify({
    quarantined: true,
    quarantined_at: now,
    attempts: integer2(row?.attempts),
    last_error: error,
    ...pointer ? { pointer } : {}
  });
  const result = await env.DB.prepare(`UPDATE sh_minute_fact_outbox SET
      status='sent',payload_json=?,sent_at=?,last_attempt_at=?,last_error=?
    WHERE job_id=? AND status='pending'`).bind(marker, now, now, `quarantined: ${error}`.slice(0, 800), row.job_id).run();
  const quarantined = Number(result?.meta?.changes || 0) > 0;
  if (quarantined) {
    console.error(JSON.stringify({
      event: "minute_fact_outbox_quarantined",
      job_id: String(row.job_id || ""),
      attempts: integer2(row.attempts),
      error
    }));
  }
  return quarantined;
}
function addDelivery(summary, delivery) {
  summary.sent += integer2(delivery?.sent);
  summary.failed += integer2(delivery?.failed);
  summary.current_sent ||= delivery?.current_sent === true;
}
async function flushResilientMinuteFactOutbox(env, options = {}, dependencies = {}) {
  if (!env?.DB?.prepare || !env?.MINUTE_FACT_QUEUE?.send) {
    return {
      sent: 0,
      failed: 0,
      pending: true,
      current_sent: false,
      quarantined: 0,
      quarantined_job_ids: [],
      backoff_ms: 0,
      reason: "queue-or-db-binding-missing"
    };
  }
  const flush = dependencies.flushMinuteFactOutbox || flushMinuteFactOutbox;
  const now = dependencies.now || Date.now;
  const limit = Math.min(
    MAX_FLUSH_LIMIT,
    positiveInteger6(options.limit ?? options.flushLimit, DEFAULT_FLUSH_LIMIT)
  );
  const maxAttempts = positiveInteger6(options.maxAttempts, DEFAULT_MAX_ATTEMPTS);
  const summary = {
    sent: 0,
    failed: 0,
    pending: false,
    current_sent: false,
    quarantined: 0,
    quarantined_job_ids: [],
    backoff_ms: 0
  };
  for (let step = 0; step < limit; step += 1) {
    const row = await oldestPendingRow(env);
    if (!row) break;
    const attempts = integer2(row.attempts);
    if (attempts >= maxAttempts) {
      const quarantinedAt = Number(now());
      if (!await quarantineRow(env, row, quarantinedAt)) {
        summary.pending = true;
        break;
      }
      summary.quarantined += 1;
      summary.quarantined_job_ids.push(String(row.job_id));
      continue;
    }
    const attemptedAt = Number(row.last_attempt_at || 0);
    const currentTime = Number(now());
    const delay = minuteFactOutboxRetryDelayMs(attempts);
    if (attemptedAt > 0 && delay > 0 && currentTime - attemptedAt < delay) {
      summary.pending = true;
      summary.backoff_ms = Math.max(1, attemptedAt + delay - currentTime);
      break;
    }
    const isCurrent = String(row.job_id) === String(options.currentJobId || "");
    const delivery = await flush(env, {
      limit: 1,
      ...isCurrent ? {
        currentJobId: options.currentJobId,
        currentMessage: options.currentMessage
      } : {}
    });
    addDelivery(summary, delivery);
    if (integer2(delivery?.failed) > 0) {
      const updated = await oldestPendingRow(env);
      const updatedAttempts = integer2(updated?.attempts);
      if (updated && String(updated.job_id) === String(row.job_id) && updatedAttempts >= maxAttempts) {
        const quarantinedAt = Number(now());
        if (await quarantineRow(env, updated, quarantinedAt)) {
          summary.quarantined += 1;
          summary.quarantined_job_ids.push(String(updated.job_id));
          continue;
        }
      }
      summary.pending = true;
      summary.backoff_ms = minuteFactOutboxRetryDelayMs(updatedAttempts || attempts + 1);
      break;
    }
    if (integer2(delivery?.sent) === 0) {
      summary.pending = delivery?.pending !== false;
      break;
    }
  }
  summary.pending = await pendingCount(env) > 0;
  const current = await currentDeliveryState(env, options.currentJobId);
  if (current?.status === "sent") {
    summary.current_sent = !String(current.payload_json || "").includes('"quarantined":true');
  }
  return summary;
}
var DEFAULT_FLUSH_LIMIT, MAX_FLUSH_LIMIT, DEFAULT_MAX_ATTEMPTS, BASE_RETRY_DELAY_MS, MAX_RETRY_DELAY_MS;
var init_collector_minute_fact_outbox = __esm({
  "src/collector-minute-fact-outbox.js"() {
    init_collector_failure();
    init_minute_facts_queue();
    DEFAULT_FLUSH_LIMIT = 3;
    MAX_FLUSH_LIMIT = 5;
    DEFAULT_MAX_ATTEMPTS = 5;
    BASE_RETRY_DELAY_MS = 6e4;
    MAX_RETRY_DELAY_MS = 15 * 6e4;
    __name(integer2, "integer");
    __name(positiveInteger6, "positiveInteger");
    __name(minuteFactOutboxRetryDelayMs, "minuteFactOutboxRetryDelayMs");
    __name(oldestPendingRow, "oldestPendingRow");
    __name(pendingCount, "pendingCount");
    __name(currentDeliveryState, "currentDeliveryState");
    __name(quarantineRow, "quarantineRow");
    __name(addDelivery, "addDelivery");
    __name(flushResilientMinuteFactOutbox, "flushResilientMinuteFactOutbox");
  }
});

// src/collector-minute-fact-handoff.js
function count(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}
function positiveInteger7(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.trunc(parsed) : fallback;
}
function stateKey(env) {
  const db = env?.DB;
  return db && (typeof db === "object" || typeof db === "function") ? db : null;
}
function rememberOutboxState(env, pending, nextCheckAt) {
  const key = stateKey(env);
  if (!key) return;
  outboxDeliveryStates.set(key, {
    pending: pending === true,
    next_check_at: Number(nextCheckAt) || 0
  });
}
function reconcileMs(env) {
  return positiveInteger7(env?.MINUTE_FACT_OUTBOX_RECONCILE_MS, DEFAULT_OUTBOX_RECONCILE_MS);
}
async function flushPendingMinuteFactOutbox(env, options = {}, dependencies = {}) {
  if (!env?.DB?.prepare || !env?.MINUTE_FACT_QUEUE?.send) return EMPTY_DELIVERY;
  const now = dependencies.now || Date.now;
  const current = Number(now());
  const key = stateKey(env);
  const cached = key ? outboxDeliveryStates.get(key) : null;
  if (cached && current < Number(cached.next_check_at || 0)) {
    return {
      ...EMPTY_DELIVERY,
      pending: cached.pending === true,
      backoff_ms: cached.pending ? Math.max(1, Number(cached.next_check_at) - current) : 0,
      cache_hit: true
    };
  }
  const flush = dependencies.flushResilient || flushResilientMinuteFactOutbox;
  const result = await flush(env, { limit: options.flushLimit });
  const pending = result?.pending === true || count(result?.failed) > 0;
  const retryDelay = pending ? Math.max(MIN_OUTBOX_RETRY_MS, count(result?.backoff_ms)) : reconcileMs(env);
  rememberOutboxState(env, pending, current + retryDelay);
  return { ...result, cache_hit: false };
}
async function cleanupSentOutbox(env, force = false, now = Date.now()) {
  if (!env?.DB?.prepare) return 0;
  const timestamp2 = new Date(now);
  const cleanupMinute = Math.floor(now / 6e4);
  const dailyDue = timestamp2.getUTCHours() === 0 && timestamp2.getUTCMinutes() === 0 && lastDailyCleanupMinute !== cleanupMinute;
  if (!force && !dailyDue) return 0;
  if (dailyDue) lastDailyCleanupMinute = cleanupMinute;
  const limit = force ? RECOVERY_CLEANUP_LIMIT : DAILY_CLEANUP_LIMIT;
  const result = await env.DB.prepare(`DELETE FROM sh_minute_fact_outbox WHERE job_id IN (
      SELECT job_id FROM sh_minute_fact_outbox INDEXED BY idx_sh_minute_fact_outbox_cleanup
      WHERE status='sent'
        AND (payload_json='{}' OR instr(payload_json,'"consumed":true')>0)
      ORDER BY sent_at ASC,job_id ASC LIMIT ?
    )`).bind(limit).run();
  return count(result?.meta?.changes);
}
function deliveryTelemetry(pending) {
  return {
    pending_flushed: count(pending.sent),
    pending_failed: count(pending.failed),
    outbox_rows_quarantined: count(pending.quarantined),
    outbox_backoff_ms: count(pending.backoff_ms),
    outbox_check_cached: pending.cache_hit === true ? 1 : 0
  };
}
function outboxWriteEstimate(pending, currentStaged = false) {
  return Number(currentStaged) + count(pending.sent) + count(pending.failed) + count(pending.quarantined);
}
async function handoffMinuteFactJob2(env, input = {}, options = {}, dependencies = {}) {
  const cleanup = dependencies.cleanupSentOutbox || cleanupSentOutbox;
  const send = dependencies.sendMinuteFactJob || sendMinuteFactJob;
  const stage = dependencies.stageMinuteFactOutboxJob || stageMinuteFactOutboxJob;
  const processInline = dependencies.processInlineMinuteFactJob || processInlineMinuteFactJob;
  const now = dependencies.now || Date.now;
  const pending = dependencies.flushPending ? await dependencies.flushPending(env, options) : await flushPendingMinuteFactOutbox(env, options, dependencies);
  const outboxRowsDeleted = await cleanup(
    env,
    count(pending.sent) > 0 || count(pending.quarantined) > 0
  );
  const telemetry = deliveryTelemetry(pending);
  if (pending.pending === true || count(pending.failed) > 0) {
    const staged = await stage(env, input, options);
    rememberOutboxState(
      env,
      true,
      Number(now()) + Math.max(MIN_OUTBOX_RETRY_MS, count(pending.backoff_ms))
    );
    const { message: _message, ...result } = staged;
    return {
      ...result,
      outbox_pending: true,
      ...telemetry,
      queue_send_ms: 0,
      queue_send_attempts: count(pending.sent) + count(pending.failed),
      outbox_rows_written: outboxWriteEstimate(pending, true),
      outbox_rows_deleted: outboxRowsDeleted,
      direct_handoff: false,
      inline_handoff: false,
      deferred_behind_pending: true
    };
  }
  let inlineFailed = false;
  if (enabled(env?.COLLECTOR_MINUTE_FACT_INLINE_ENABLED) && env?.MINUTE_DB?.prepare) {
    const inlineStartedAt = Number(now());
    try {
      const result = await processInline(env, input, options);
      rememberOutboxState(env, false, Number(now()) + reconcileMs(env));
      return {
        ...result,
        outbox_pending: false,
        ...telemetry,
        queue_send_ms: 0,
        queue_send_attempts: count(pending.sent) + count(pending.failed),
        inline_process_ms: Math.max(0, Number(now()) - inlineStartedAt),
        outbox_rows_written: outboxWriteEstimate(pending),
        outbox_rows_deleted: outboxRowsDeleted,
        direct_handoff: false,
        inline_handoff: true,
        inline_fallback: false
      };
    } catch (error) {
      inlineFailed = true;
      console.warn(JSON.stringify({
        event: "minute_fact_inline_handoff_failed",
        error: sanitizeFailureDetail(error?.message || error)
      }));
    }
  }
  const queueStartedAt = Number(now());
  try {
    const sent = await send(env, input, options);
    rememberOutboxState(env, false, Number(now()) + reconcileMs(env));
    return {
      ...sent,
      outbox_pending: false,
      ...telemetry,
      queue_send_ms: Math.max(0, Number(now()) - queueStartedAt),
      queue_send_attempts: 1 + count(pending.sent) + count(pending.failed),
      outbox_rows_written: outboxWriteEstimate(pending),
      outbox_rows_deleted: outboxRowsDeleted,
      direct_handoff: true,
      inline_handoff: false,
      inline_fallback: inlineFailed
    };
  } catch (error) {
    const staged = await stage(env, input, options);
    rememberOutboxState(env, true, Number(now()) + MIN_OUTBOX_RETRY_MS);
    console.warn(JSON.stringify({
      event: "minute_fact_direct_handoff_failed",
      job_id: staged.message?.job_id || null,
      error: sanitizeFailureDetail(error?.message || error)
    }));
    const { message: _message, ...result } = staged;
    return {
      ...result,
      outbox_pending: true,
      ...telemetry,
      queue_send_ms: Math.max(0, Number(now()) - queueStartedAt),
      queue_send_attempts: 1 + count(pending.sent) + count(pending.failed),
      outbox_rows_written: outboxWriteEstimate(pending, true),
      outbox_rows_deleted: outboxRowsDeleted,
      direct_handoff: false,
      inline_handoff: false,
      inline_fallback: inlineFailed
    };
  }
}
var EMPTY_DELIVERY, DAILY_CLEANUP_LIMIT, RECOVERY_CLEANUP_LIMIT, DEFAULT_OUTBOX_RECONCILE_MS, MIN_OUTBOX_RETRY_MS, outboxDeliveryStates, lastDailyCleanupMinute;
var init_collector_minute_fact_handoff = __esm({
  "src/collector-minute-fact-handoff.js"() {
    init_collector_failure();
    init_collector_minute_fact_inline();
    init_collector_minute_fact_outbox();
    init_minute_facts_queue();
    init_shared_utils();
    EMPTY_DELIVERY = Object.freeze({
      sent: 0,
      failed: 0,
      pending: false,
      current_sent: false,
      quarantined: 0,
      backoff_ms: 0
    });
    DAILY_CLEANUP_LIMIT = 500;
    RECOVERY_CLEANUP_LIMIT = 25;
    DEFAULT_OUTBOX_RECONCILE_MS = 60 * 6e4;
    MIN_OUTBOX_RETRY_MS = 6e4;
    outboxDeliveryStates = /* @__PURE__ */ new WeakMap();
    lastDailyCleanupMinute = null;
    __name(count, "count");
    __name(positiveInteger7, "positiveInteger");
    __name(stateKey, "stateKey");
    __name(rememberOutboxState, "rememberOutboxState");
    __name(reconcileMs, "reconcileMs");
    __name(flushPendingMinuteFactOutbox, "flushPendingMinuteFactOutbox");
    __name(cleanupSentOutbox, "cleanupSentOutbox");
    __name(deliveryTelemetry, "deliveryTelemetry");
    __name(outboxWriteEstimate, "outboxWriteEstimate");
    __name(handoffMinuteFactJob2, "handoffMinuteFactJob");
  }
});

// src/collector-do-hot-state.js
function copyValue(value) {
  if (Array.isArray(value)) return value.map(copyValue);
  if (value && typeof value === "object") return { ...value };
  return value;
}
function hotStateApi(env = {}) {
  if (!enabledUnlessDisabled(env?.COLLECTOR_DO_HOT_STATE_ENABLED, true)) return null;
  const api = env?.__COLLECTOR_DO_HOT_STATE;
  return api && typeof api === "object" ? api : null;
}
function storageKey(key) {
  return `${HOT_STATE_PREFIX}${String(key || "").trim()}`;
}
async function getCollectorHotState(env, key) {
  const api = hotStateApi(env);
  if (typeof api?.get !== "function") return null;
  try {
    return copyValue(await api.get(String(key || "")));
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_do_hot_state_read_failed",
      key: String(key || ""),
      error: String(error?.message || error).slice(0, 300)
    }));
    return null;
  }
}
async function putCollectorHotState(env, key, value) {
  const api = hotStateApi(env);
  if (typeof api?.put !== "function") return false;
  try {
    await api.put(String(key || ""), copyValue(value));
    return true;
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_do_hot_state_write_failed",
      key: String(key || ""),
      error: String(error?.message || error).slice(0, 300)
    }));
    return false;
  }
}
async function mergeCollectorHotState(env, key, patch) {
  const current = await getCollectorHotState(env, key);
  return putCollectorHotState(env, key, {
    ...current && typeof current === "object" ? current : {},
    ...patch && typeof patch === "object" ? patch : {}
  });
}
async function deleteCollectorHotState(env, key) {
  const api = hotStateApi(env);
  if (typeof api?.delete !== "function") return false;
  try {
    await api.delete(String(key || ""));
    return true;
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_do_hot_state_delete_failed",
      key: String(key || ""),
      error: String(error?.message || error).slice(0, 300)
    }));
    return false;
  }
}
function withCollectorDoHotState(env, storage) {
  if (!storage || !enabledUnlessDisabled(env?.COLLECTOR_DO_HOT_STATE_ENABLED, true)) return env;
  const active = Object.create(env || null);
  const api = Object.freeze({
    async get(key) {
      if (typeof storage.get !== "function") return null;
      return storage.get(storageKey(key));
    },
    async put(key, value) {
      if (typeof storage.put !== "function") return false;
      await storage.put(storageKey(key), value);
      return true;
    },
    async delete(key) {
      if (typeof storage.delete !== "function") return false;
      await storage.delete(storageKey(key));
      return true;
    }
  });
  Object.defineProperty(active, "__COLLECTOR_DO_HOT_STATE", {
    value: api,
    enumerable: false,
    configurable: true
  });
  return active;
}
var HOT_STATE_PREFIX, COLLECTOR_DO_HOT_STATE;
var init_collector_do_hot_state = __esm({
  "src/collector-do-hot-state.js"() {
    init_shared_utils();
    HOT_STATE_PREFIX = "collector:hot:";
    __name(copyValue, "copyValue");
    __name(hotStateApi, "hotStateApi");
    __name(storageKey, "storageKey");
    __name(getCollectorHotState, "getCollectorHotState");
    __name(putCollectorHotState, "putCollectorHotState");
    __name(mergeCollectorHotState, "mergeCollectorHotState");
    __name(deleteCollectorHotState, "deleteCollectorHotState");
    __name(withCollectorDoHotState, "withCollectorDoHotState");
    COLLECTOR_DO_HOT_STATE = Object.freeze({
      prefix: HOT_STATE_PREFIX,
      auth_key: "auth:stationhead"
    });
  }
});

// src/collector-state.js
function identity(value) {
  return Number(value || 0) || null;
}
function collectorState(value, persistCredentials = true) {
  Object.defineProperties(value, {
    persistCredentials: {
      value: persistCredentials,
      enumerable: false,
      writable: true
    },
    clearFailureOnSuccess: {
      value: Boolean(value.lastError),
      enumerable: false,
      writable: true
    },
    persistedLastRunAt: {
      value: Number(value.checkpointAt ?? value.lastRunAt ?? 0),
      enumerable: false
    },
    persistedChannelId: {
      value: identity(value.channelId),
      enumerable: false
    },
    persistedStationId: {
      value: identity(value.stationId),
      enumerable: false
    }
  });
  return value;
}
async function cacheCollectorState(env, state, checkpoint = false) {
  if (!state?.authToken || !state?.deviceUid) return false;
  return mergeCollectorHotState(env, COLLECTOR_DO_HOT_STATE.auth_key, {
    id: "stationhead",
    authToken: normalizeBearer(state.authToken),
    deviceUid: String(state.deviceUid || "").trim(),
    tokenExpiresAt: Number(state.tokenExpiresAt || 0) || jwtExpiryMs(state.authToken),
    collectorLastRunAt: Number(state.lastRunAt || 0),
    collectorLastSuccessAt: Number(state.lastSuccessAt || 0),
    collectorLastError: state.lastError || null,
    collectorChannelId: identity(state.channelId),
    collectorStationId: identity(state.stationId),
    collectorUpdatedAt: Date.now(),
    collectorCheckpointAt: checkpoint ? Number(state.lastRunAt || 0) : Number(state.persistedLastRunAt || 0),
    controlExists: true
  });
}
function collectorStateFromAuthState(authState, env = {}) {
  const authToken = normalizeBearer(authState?.authToken || env.STATIONHEAD_AUTH_TOKEN || env.SH_AUTH_TOKEN);
  const deviceUid = String(authState?.deviceUid || env.STATIONHEAD_DEVICE_UID || env.SH_DEVICE_UID || "").trim();
  if (!authToken || !deviceUid) {
    throw new Error("Stationhead session is missing. Set the SH_AUTH_TOKEN and SH_DEVICE_UID Worker secrets.");
  }
  return collectorState({
    authToken,
    deviceUid,
    tokenExpiresAt: Number(authState?.tokenExpiresAt || 0) || jwtExpiryMs(authToken),
    lastRunAt: Number(authState?.collectorLastRunAt || 0),
    lastSuccessAt: Number(authState?.collectorLastSuccessAt || 0),
    lastError: authState?.collectorLastError || null,
    channelId: Number(authState?.collectorChannelId || 0) || null,
    stationId: Number(authState?.collectorStationId || 0) || null,
    checkpointAt: Number(
      authState?.collectorCheckpointAt ?? authState?.collectorLastRunAt ?? 0
    )
  }, env.__shPersistCollectorCredentials !== false);
}
async function loadCollectorState(env) {
  if (env.__shAuthState) {
    return collectorStateFromAuthState(env.__shAuthState, env);
  }
  const row = await env.DB.prepare(`
    SELECT auth_token, device_uid, token_expires_at, last_run_at, last_success_at,
           last_error, last_channel_id, last_station_id, updated_at
    FROM sh_worker_collector_state
    WHERE id = 'stationhead'
  `).first();
  const authToken = normalizeBearer(row?.auth_token || env.STATIONHEAD_AUTH_TOKEN || env.SH_AUTH_TOKEN);
  const deviceUid = String(row?.device_uid || env.STATIONHEAD_DEVICE_UID || env.SH_DEVICE_UID || "").trim();
  if (!authToken || !deviceUid) {
    throw new Error("Stationhead session is missing. Set the SH_AUTH_TOKEN and SH_DEVICE_UID Worker secrets.");
  }
  return collectorState({
    authToken,
    deviceUid,
    tokenExpiresAt: Number(row?.token_expires_at || 0) || jwtExpiryMs(authToken),
    lastRunAt: Number(row?.last_run_at || 0),
    lastSuccessAt: Number(row?.last_success_at || 0),
    lastError: row?.last_error || null,
    channelId: Number(row?.last_channel_id || 0) || null,
    stationId: Number(row?.last_station_id || 0) || null,
    checkpointAt: Number(row?.last_run_at || 0)
  });
}
async function saveCollectorState(env, state, patch = {}) {
  Object.assign(state, patch);
  await collectorStateStatement(env.DB, state).run();
  await cacheCollectorState(env, state, true);
}
function collectorStateStatement(db, state) {
  const now = Date.now();
  return db.prepare(`
    INSERT INTO sh_worker_collector_state (
      id, auth_token, device_uid, token_expires_at, last_run_at, last_success_at,
      last_error, last_channel_id, last_station_id, updated_at
    ) VALUES ('stationhead', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      auth_token=excluded.auth_token,
      device_uid=excluded.device_uid,
      token_expires_at=excluded.token_expires_at,
      last_run_at=excluded.last_run_at,
      last_success_at=excluded.last_success_at,
      last_error=excluded.last_error,
      last_channel_id=excluded.last_channel_id,
      last_station_id=excluded.last_station_id,
      updated_at=excluded.updated_at
  `).bind(
    state.authToken,
    state.deviceUid,
    state.tokenExpiresAt || jwtExpiryMs(state.authToken) || null,
    state.lastRunAt || null,
    state.lastSuccessAt || null,
    state.lastError || null,
    state.channelId || null,
    state.stationId || null,
    now
  );
}
function collectorProgressStatement(db, state) {
  return db.prepare(`UPDATE sh_worker_collector_state SET
      last_run_at=?,last_success_at=?,last_error=?,
      last_channel_id=?,last_station_id=?,updated_at=?
    WHERE id='stationhead'`).bind(
    state.lastRunAt || null,
    state.lastSuccessAt || null,
    state.lastError || null,
    state.channelId || null,
    state.stationId || null,
    Date.now()
  );
}
function successfulCollectorStateStatement(db, state) {
  return state.persistCredentials === false ? collectorProgressStatement(db, state) : collectorStateStatement(db, state);
}
function fixedCheckpointSlotDue(current) {
  if (!Number.isFinite(current) || current <= 0) return false;
  return Math.floor(current / COLLECTOR_STATE_CHECKPOINT_MS) !== Math.floor((current - MINUTE_MS) / COLLECTOR_STATE_CHECKPOINT_MS);
}
function successfulCollectorStatePersistenceDue(state) {
  if (state.persistCredentials !== false || state.clearFailureOnSuccess === true) return true;
  if (identity(state.channelId) !== state.persistedChannelId || identity(state.stationId) !== state.persistedStationId) return true;
  const previous = Number(state.persistedLastRunAt || 0);
  const current = Number(state.lastRunAt || 0);
  return previous <= 0 || Number.isFinite(current) && current - previous >= COLLECTOR_STATE_CHECKPOINT_MS || fixedCheckpointSlotDue(current);
}
async function saveSuccessfulCollectorState(db, state) {
  const result = await successfulCollectorStateStatement(db, state).run();
  if (state.persistCredentials === false && Number(result?.meta?.changes || 0) === 0) {
    await collectorStateStatement(db, state).run();
  }
}
async function clearFailureBestEffort(db) {
  try {
    await db.prepare("DELETE FROM sh_collector_failure_state WHERE id=?").bind("stationhead").run();
  } catch (error) {
    console.warn(JSON.stringify({
      event: "collector_failure_clear_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
  }
}
async function saveCollectorStateAndClearFailure(env, state, patch = {}) {
  Object.assign(state, patch);
  await cacheCollectorState(env, state, false);
  if (!successfulCollectorStatePersistenceDue(state)) return;
  if (state.clearFailureOnSuccess !== true) {
    await saveSuccessfulCollectorState(env.DB, state);
    await cacheCollectorState(env, state, true);
    return;
  }
  if (typeof env?.DB?.batch !== "function") {
    await saveSuccessfulCollectorState(env.DB, state);
    await clearFailureBestEffort(env.DB);
    await cacheCollectorState(env, state, true);
    return;
  }
  try {
    const results = await env.DB.batch([
      successfulCollectorStateStatement(env.DB, state),
      env.DB.prepare("DELETE FROM sh_collector_failure_state WHERE id=?").bind("stationhead")
    ]);
    if (state.persistCredentials === false && Array.isArray(results) && results[0] && Number(results[0]?.meta?.changes || 0) === 0) {
      await collectorStateStatement(env.DB, state).run();
    }
  } catch (error) {
    await saveSuccessfulCollectorState(env.DB, state);
    await clearFailureBestEffort(env.DB);
  }
  await cacheCollectorState(env, state, true);
}
var COLLECTOR_STATE_CHECKPOINT_MS;
var init_collector_state = __esm({
  "src/collector-state.js"() {
    init_collector_do_hot_state();
    init_shared();
    init_shared_utils();
    COLLECTOR_STATE_CHECKPOINT_MS = 20 * 6e4;
    __name(identity, "identity");
    __name(collectorState, "collectorState");
    __name(cacheCollectorState, "cacheCollectorState");
    __name(collectorStateFromAuthState, "collectorStateFromAuthState");
    __name(loadCollectorState, "loadCollectorState");
    __name(saveCollectorState, "saveCollectorState");
    __name(collectorStateStatement, "collectorStateStatement");
    __name(collectorProgressStatement, "collectorProgressStatement");
    __name(successfulCollectorStateStatement, "successfulCollectorStateStatement");
    __name(fixedCheckpointSlotDue, "fixedCheckpointSlotDue");
    __name(successfulCollectorStatePersistenceDue, "successfulCollectorStatePersistenceDue");
    __name(saveSuccessfulCollectorState, "saveSuccessfulCollectorState");
    __name(clearFailureBestEffort, "clearFailureBestEffort");
    __name(saveCollectorStateAndClearFailure, "saveCollectorStateAndClearFailure");
  }
});

// src/stationhead-playback-config.js
function stationheadPlaybackEnabled(env = {}) {
  return enabled(
    env.STATIONHEAD_R2_PLAYBACK_ENABLED ?? env.BUDDIES_R2_PLAYBACK_ENABLED
  );
}
function stationheadPlaybackVisibleTracks(env = {}, fallback = 6) {
  return positiveInteger(
    env.STATIONHEAD_PLAYBACK_VISIBLE_TRACKS ?? env.BUDDIES_PLAYBACK_VISIBLE_TRACKS,
    fallback,
    20
  );
}
var init_stationhead_playback_config = __esm({
  "src/stationhead-playback-config.js"() {
    init_shared_utils();
    __name(stationheadPlaybackEnabled, "stationheadPlaybackEnabled");
    __name(stationheadPlaybackVisibleTracks, "stationheadPlaybackVisibleTracks");
  }
});

// src/queue-materialization.js
var queue_materialization_exports = {};
__export(queue_materialization_exports, {
  QUEUE_MATERIALIZATION_DEFAULTS: () => QUEUE_MATERIALIZATION_DEFAULTS,
  chooseMaterializedTrackCount: () => chooseMaterializedTrackCount,
  expansionRequest: () => expansionRequest,
  materializeCurrentPlaybackWindow: () => materializeCurrentPlaybackWindow,
  materializeQueueWindow: () => materializeQueueWindow,
  prepareMaterializedQueue: () => prepareMaterializedQueue,
  recordQueueMaterialization: () => recordQueueMaterialization,
  requestQueueExpansion: () => requestQueueExpansion
});
function positiveInteger8(value, fallback, maximum = MAX_TRACKS) {
  const parsed = integer(value);
  return parsed != null && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}
function config(env = {}) {
  return {
    initialTracks: positiveInteger8(env.QUEUE_INITIAL_TRACKS, DEFAULT_INITIAL_TRACKS),
    lowWaterTracks: positiveInteger8(env.QUEUE_LOW_WATER_TRACKS, DEFAULT_LOW_WATER_TRACKS, 50),
    expandTracks: positiveInteger8(env.QUEUE_EXPAND_TRACKS, DEFAULT_EXPAND_TRACKS, 50)
  };
}
function trackKey(track) {
  const isrc = String(track?.isrc || "").trim().toUpperCase();
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = String(track?.spotify_id || "").trim();
  return spotifyId ? `spotify:${spotifyId}` : null;
}
function queueIdentity(queue) {
  return {
    stationId: integer(queue?.station_id),
    queueId: integer(queue?.queue_id),
    startTime: integer(queue?.start_time)
  };
}
function presentationTrack(track, index) {
  const result = { position: integer(track?.position) ?? index };
  for (const key of [
    "queue_track_id",
    "stationhead_track_id",
    "spotify_id",
    "isrc",
    "duration_ms",
    "bite_count",
    "title",
    "artist",
    "display_title",
    "thumbnail_url",
    "spotify_url"
  ]) {
    const value = track?.[key];
    if (value !== null && value !== void 0 && value !== "") result[key] = value;
  }
  return result;
}
function sameGeneration(state, identity2, sourceHash) {
  return Boolean(state) && integer(state.station_id) === identity2.stationId && integer(state.queue_id) === identity2.queueId && integer(state.start_time) === identity2.startTime && String(state.source_structural_hash || "") === sourceHash;
}
async function installStateTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS sh_queue_materialization_state (
      station_id INTEGER PRIMARY KEY,
      queue_id INTEGER,
      start_time INTEGER,
      source_structural_hash TEXT NOT NULL,
      source_likes_hash TEXT,
      total_track_count INTEGER NOT NULL,
      materialized_count INTEGER NOT NULL,
      requested_count INTEGER NOT NULL,
      last_position INTEGER,
      observed_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`).run();
}
async function loadState(db, stationId) {
  if (!db?.prepare || stationId == null) return null;
  try {
    return await db.prepare(`SELECT station_id,queue_id,start_time,source_structural_hash,
      source_likes_hash,total_track_count,materialized_count,requested_count,last_position,
      observed_at,updated_at
      FROM sh_queue_materialization_state WHERE station_id=?`).bind(stationId).first();
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    return null;
  }
}
function chooseMaterializedTrackCount(queue, analysis, state = null, env = {}) {
  const total = Array.isArray(queue?.tracks) ? queue.tracks.length : 0;
  if (total <= 0) return 0;
  const cfg = config(env);
  const identity2 = queueIdentity(queue);
  const sourceHash = String(analysis?.structural_hash || "");
  const requested = sameGeneration(state, identity2, sourceHash) ? positiveInteger8(state.requested_count, cfg.initialTracks) : cfg.initialTracks;
  return Math.min(total, Math.max(cfg.initialTracks, requested));
}
function visibleLikeAnalysis(tracks) {
  const unique2 = /* @__PURE__ */ new Map();
  let identifiable = 0;
  let complete = true;
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const key = trackKey(track);
    if (!key) continue;
    identifiable += 1;
    const likeCount = integer(track?.bite_count);
    if (likeCount == null) {
      complete = false;
      continue;
    }
    unique2.set(key, likeCount);
  }
  return {
    complete: identifiable === 0 || complete,
    payload: [...unique2.entries()].map(([track_key, like_count]) => ({ track_key, like_count })).sort((left, right) => left.track_key.localeCompare(right.track_key))
  };
}
function materializeQueueWindow(queue, analysis, requestedCount) {
  if (!queue || !analysis?.structural_hash) return { queue, analysis };
  const fullTracks = Array.isArray(queue.tracks) ? queue.tracks : [];
  const totalTrackCount = fullTracks.length;
  const materializedCount = Math.min(
    totalTrackCount,
    Math.max(0, integer(requestedCount) ?? DEFAULT_INITIAL_TRACKS)
  );
  const tracks = fullTracks.slice(0, materializedCount);
  const presentationTracks = materializedCount < totalTrackCount ? fullTracks.map(presentationTrack) : null;
  const sourceStructuralHash = String(analysis.structural_hash);
  const sourceLikesHash = typeof analysis.likes_hash === "string" ? analysis.likes_hash : null;
  const structuralTracks = Array.isArray(analysis?.structural?.tracks) ? analysis.structural.tracks.slice(0, materializedCount) : [];
  const materialized = {
    ...queue,
    tracks,
    ...presentationTracks ? { presentation_tracks: presentationTracks } : {},
    total_track_count: totalTrackCount,
    materialized_track_count: materializedCount,
    materialization_complete: materializedCount >= totalTrackCount,
    source_structural_hash: sourceStructuralHash,
    source_likes_hash: sourceLikesHash
  };
  const materializedAnalysis = {
    structural: {
      station_id: analysis.structural?.station_id ?? integer(queue.station_id),
      queue_id: analysis.structural?.queue_id ?? integer(queue.queue_id),
      start_time: analysis.structural?.start_time ?? integer(queue.start_time),
      is_paused: analysis.structural?.is_paused ?? queue.is_paused ?? null,
      total_track_count: totalTrackCount,
      source_structural_hash: sourceStructuralHash,
      tracks: structuralTracks
    },
    likes: visibleLikeAnalysis(tracks),
    structural_hash: null,
    likes_hash: null,
    source_structural_hash: sourceStructuralHash,
    source_likes_hash: sourceLikesHash,
    total_track_count: totalTrackCount,
    materialized_track_count: materializedCount
  };
  return { queue: materialized, analysis: materializedAnalysis };
}
function materializeCurrentPlaybackWindow(queue, observedAt = Date.now(), maxTracks = DEFAULT_PLAYBACK_TRACKS) {
  if (!queue) return queue;
  const tracks = Array.isArray(queue.tracks) ? queue.tracks : [];
  if (!tracks.length) return { ...queue, tracks: [] };
  const sourceStart = integer(queue.start_time);
  const limit = positiveInteger8(maxTracks, DEFAULT_PLAYBACK_TRACKS, 20);
  let currentIndex = 0;
  let currentStart = sourceStart;
  if (sourceStart != null) {
    const elapsed = Math.max(0, Number(observedAt) - sourceStart);
    let cursor = 0;
    for (let index = 0; index < tracks.length; index += 1) {
      const duration = Math.max(0, integer(tracks[index]?.duration_ms) || 0);
      if (elapsed < cursor + duration || index === tracks.length - 1) {
        currentIndex = index;
        currentStart = sourceStart + cursor;
        break;
      }
      cursor += duration;
    }
  } else {
    currentStart = Number(observedAt);
  }
  let expectedStart = currentStart;
  const visible = tracks.slice(currentIndex, currentIndex + limit).map((track, offset) => {
    const result = {
      ...track,
      position: integer(track?.position) ?? currentIndex + offset,
      expected_start_at: expectedStart
    };
    expectedStart += Math.max(0, integer(track?.duration_ms) || 0);
    return result;
  });
  const remaining = Math.max(0, tracks.length - currentIndex);
  return {
    ...queue,
    source_start_time: sourceStart,
    source_total_track_count: tracks.length,
    start_time: currentStart,
    tracks: visible,
    total_track_count: remaining,
    materialized_track_count: visible.length,
    materialization_complete: visible.length >= remaining
  };
}
async function hashMaterializedAnalysis(result) {
  if (!result?.analysis?.structural) return result;
  const [structuralHash, likesHash] = await Promise.all([
    payloadHash(result.analysis.structural),
    result.analysis.likes?.complete !== false && Array.isArray(result.analysis.likes?.payload) ? payloadHash(result.analysis.likes.payload) : null
  ]);
  result.analysis.structural_hash = structuralHash;
  result.analysis.likes_hash = likesHash;
  return result;
}
async function prepareMaterializedQueue(db, queue, analysis, env = {}) {
  if (!queue || !analysis?.structural_hash) return { queue, analysis };
  if (stationheadPlaybackEnabled(env)) {
    return {
      queue: materializeCurrentPlaybackWindow(
        queue,
        Date.now(),
        stationheadPlaybackVisibleTracks(env, DEFAULT_PLAYBACK_TRACKS)
      ),
      analysis: null
    };
  }
  const identity2 = queueIdentity(queue);
  const state = await loadState(db, identity2.stationId);
  const count2 = chooseMaterializedTrackCount(queue, analysis, state, env);
  return hashMaterializedAnalysis(materializeQueueWindow(queue, analysis, count2));
}
async function recordQueueMaterialization(db, queue, analysis, observedAt = Date.now()) {
  const identity2 = queueIdentity(queue);
  const sourceStructuralHash = String(
    queue?.source_structural_hash || analysis?.source_structural_hash || ""
  );
  const total = positiveInteger8(
    queue?.total_track_count ?? analysis?.total_track_count,
    Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  );
  const materialized = Math.min(
    total,
    positiveInteger8(
      queue?.materialized_track_count ?? analysis?.materialized_track_count,
      Array.isArray(queue?.tracks) ? queue.tracks.length : 0
    )
  );
  if (!db?.prepare || identity2.stationId == null || !sourceStructuralHash || total <= 0) return false;
  try {
    const result = await db.prepare(`INSERT INTO sh_queue_materialization_state(
        station_id,queue_id,start_time,source_structural_hash,source_likes_hash,
        total_track_count,materialized_count,requested_count,last_position,observed_at,updated_at
      ) VALUES(?,?,?,?,?,?,?,?,NULL,?,?)
      ON CONFLICT(station_id) DO UPDATE SET
        queue_id=excluded.queue_id,start_time=excluded.start_time,
        source_structural_hash=excluded.source_structural_hash,
        source_likes_hash=excluded.source_likes_hash,
        total_track_count=excluded.total_track_count,
        materialized_count=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN MAX(sh_queue_materialization_state.materialized_count,excluded.materialized_count)
          ELSE excluded.materialized_count
        END,
        requested_count=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN MAX(sh_queue_materialization_state.requested_count,excluded.materialized_count)
          ELSE excluded.materialized_count
        END,
        last_position=CASE
          WHEN sh_queue_materialization_state.queue_id IS excluded.queue_id
            AND sh_queue_materialization_state.start_time IS excluded.start_time
            AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
          THEN sh_queue_materialization_state.last_position
          ELSE NULL
        END,
        observed_at=MAX(sh_queue_materialization_state.observed_at,excluded.observed_at),
        updated_at=excluded.updated_at
      WHERE (excluded.observed_at>=sh_queue_materialization_state.observed_at
        OR (
          sh_queue_materialization_state.queue_id IS excluded.queue_id
          AND sh_queue_materialization_state.start_time IS excluded.start_time
          AND sh_queue_materialization_state.source_structural_hash=excluded.source_structural_hash
        ))
        -- Skip the write when nothing material changed. No reader depends on
        -- observed_at/updated_at freshness (state reads use the hash and
        -- requested_count); a 20-minute checkpoint still advances them.
        AND (
          sh_queue_materialization_state.queue_id IS NOT excluded.queue_id
          OR sh_queue_materialization_state.start_time IS NOT excluded.start_time
          OR sh_queue_materialization_state.source_structural_hash
            IS NOT excluded.source_structural_hash
          OR sh_queue_materialization_state.source_likes_hash
            IS NOT excluded.source_likes_hash
          OR sh_queue_materialization_state.total_track_count
            IS NOT excluded.total_track_count
          OR sh_queue_materialization_state.materialized_count<excluded.materialized_count
          OR sh_queue_materialization_state.requested_count<excluded.materialized_count
          OR excluded.observed_at-sh_queue_materialization_state.observed_at>=1200000
        )`).bind(
      identity2.stationId,
      identity2.queueId,
      identity2.startTime,
      sourceStructuralHash,
      queue?.source_likes_hash || analysis?.source_likes_hash || null,
      total,
      materialized,
      materialized,
      integer(observedAt) ?? Date.now(),
      Date.now()
    ).run();
    return Number(result?.meta?.changes || 0) > 0;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    return recordQueueMaterialization(db, queue, analysis, observedAt);
  }
}
function expansionRequest(queue, currentPosition, env = {}) {
  const cfg = config(env);
  const total = positiveInteger8(queue?.total_track_count, 0);
  const materialized = positiveInteger8(
    queue?.materialized_track_count,
    Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  );
  const position = integer(currentPosition);
  if (total <= 0 || materialized >= total || position == null || position < 0) return null;
  const remaining = materialized - (position + 1);
  if (remaining > cfg.lowWaterTracks) return null;
  return Math.min(total, Math.max(materialized, position + 1) + cfg.expandTracks);
}
async function updateExpansionRequest(db, queue, requested, currentPosition, observedAt) {
  const identity2 = queueIdentity(queue);
  const sourceHash = String(queue?.source_structural_hash || "");
  const result = await db.prepare(`UPDATE sh_queue_materialization_state SET
      requested_count=MAX(requested_count,?),last_position=?,
      observed_at=MAX(observed_at,?),updated_at=?
    WHERE station_id=? AND queue_id IS ? AND start_time IS ?
      AND source_structural_hash=?`).bind(
    requested,
    integer(currentPosition),
    integer(observedAt) ?? Date.now(),
    Date.now(),
    identity2.stationId,
    identity2.queueId,
    identity2.startTime,
    sourceHash
  ).run();
  return Number(result?.meta?.changes || 0) > 0;
}
async function requestQueueExpansion(db, queue, currentPosition, observedAt = Date.now(), env = {}) {
  const requested = expansionRequest(queue, currentPosition, env);
  const identity2 = queueIdentity(queue);
  const sourceHash = String(queue?.source_structural_hash || "");
  if (!db?.prepare || requested == null || identity2.stationId == null || !sourceHash) return null;
  try {
    if (await updateExpansionRequest(db, queue, requested, currentPosition, observedAt)) return requested;
    const state = await loadState(db, identity2.stationId);
    if (state && !sameGeneration(state, identity2, sourceHash)) return null;
    if (!state) await recordQueueMaterialization(db, queue, null, observedAt);
    return await updateExpansionRequest(db, queue, requested, currentPosition, observedAt) ? requested : null;
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || ""))) throw error;
    await installStateTable(db);
    await recordQueueMaterialization(db, queue, null, observedAt);
    return await updateExpansionRequest(db, queue, requested, currentPosition, observedAt) ? requested : null;
  }
}
var DEFAULT_INITIAL_TRACKS, DEFAULT_LOW_WATER_TRACKS, DEFAULT_EXPAND_TRACKS, DEFAULT_PLAYBACK_TRACKS, MAX_TRACKS, QUEUE_MATERIALIZATION_DEFAULTS;
var init_queue_materialization = __esm({
  "src/queue-materialization.js"() {
    init_ingest_claim();
    init_stationhead_playback_config();
    init_shared_utils();
    DEFAULT_INITIAL_TRACKS = 22;
    DEFAULT_LOW_WATER_TRACKS = 5;
    DEFAULT_EXPAND_TRACKS = 10;
    DEFAULT_PLAYBACK_TRACKS = 6;
    MAX_TRACKS = 200;
    __name(positiveInteger8, "positiveInteger");
    __name(config, "config");
    __name(trackKey, "trackKey");
    __name(queueIdentity, "queueIdentity");
    __name(presentationTrack, "presentationTrack");
    __name(sameGeneration, "sameGeneration");
    __name(installStateTable, "installStateTable");
    __name(loadState, "loadState");
    __name(chooseMaterializedTrackCount, "chooseMaterializedTrackCount");
    __name(visibleLikeAnalysis, "visibleLikeAnalysis");
    __name(materializeQueueWindow, "materializeQueueWindow");
    __name(materializeCurrentPlaybackWindow, "materializeCurrentPlaybackWindow");
    __name(hashMaterializedAnalysis, "hashMaterializedAnalysis");
    __name(prepareMaterializedQueue, "prepareMaterializedQueue");
    __name(recordQueueMaterialization, "recordQueueMaterialization");
    __name(expansionRequest, "expansionRequest");
    __name(updateExpansionRequest, "updateExpansionRequest");
    __name(requestQueueExpansion, "requestQueueExpansion");
    QUEUE_MATERIALIZATION_DEFAULTS = Object.freeze({
      initial_tracks: DEFAULT_INITIAL_TRACKS,
      low_water_tracks: DEFAULT_LOW_WATER_TRACKS,
      expand_tracks: DEFAULT_EXPAND_TRACKS
    });
  }
});

// src/stationhead-playback-core.js
function stationheadPlaybackPeriodKey(timestamp2) {
  return new Date(Math.floor(Number(timestamp2) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}
function stationheadPlaybackTrackKey(track) {
  const isrc = boundedText(track?.isrc)?.toUpperCase();
  if (isrc) return `isrc:${isrc}`;
  const spotifyId = boundedText(track?.spotify_id);
  if (spotifyId) return `spotify:${spotifyId}`;
  const stationheadId = integerOrNull(track?.stationhead_track_id);
  if (stationheadId != null) return `stationhead:${stationheadId}`;
  const title = boundedText(track?.title || track?.display_title);
  const artist = boundedText(track?.artist);
  return title ? `title:${title}\0${artist || ""}` : null;
}
function emptyPlaybackDaily(periodKey) {
  return {
    period_key: periodKey,
    total_plays: 0,
    unique_track_ids: [],
    tracks: {}
  };
}
function playbackDailyPublic(daily) {
  const tracks = Object.values(daily?.tracks || {}).map((entry) => ({
    ...entry,
    track_id: integerOrNull(entry?.track_id),
    count: integerOrNull(entry?.count) || 0
  })).filter((entry) => entry.track_id != null).sort((left, right) => right.count - left.count || String(left.title || "").localeCompare(String(right.title || ""), "ja"));
  return {
    period_key: String(daily?.period_key || ""),
    total_plays: integerOrNull(daily?.total_plays) || tracks.reduce((sum, entry) => sum + entry.count, 0),
    unique_tracks: Array.isArray(daily?.unique_track_ids) ? daily.unique_track_ids.length : tracks.length,
    tracks
  };
}
function recordPlaybackDailyTrack(daily, track, playedAt) {
  const trackId = integerOrNull(track?.track_id);
  if (trackId == null) return daily;
  const key = String(trackId);
  const targetKey = stationheadPlaybackPeriodKey(playedAt);
  const active = daily?.period_key === targetKey ? daily : emptyPlaybackDaily(targetKey);
  const unique2 = new Set(Array.isArray(active.unique_track_ids) ? active.unique_track_ids.map(String) : []);
  unique2.add(key);
  const tracks = { ...active.tracks || {} };
  const previous = tracks[key] || {};
  tracks[key] = {
    track_id: trackId,
    track_key: track?.track_key || previous.track_key || null,
    title: track?.title || previous.title || null,
    artist: track?.artist || previous.artist || null,
    spotify_id: track?.spotify_id || previous.spotify_id || null,
    count: (integerOrNull(previous.count) || 0) + 1
  };
  return {
    period_key: targetKey,
    total_plays: (integerOrNull(active.total_plays) || 0) + 1,
    unique_track_ids: [...unique2],
    tracks
  };
}
function sameOccurrence(left, right) {
  if (!left || !right) return false;
  if (left.event_key && left.event_key === right.event_key) return true;
  const leftKey = left.track_key || stationheadPlaybackTrackKey(left);
  const rightKey = right.track_key || stationheadPlaybackTrackKey(right);
  if (!leftKey || leftKey !== rightKey) return false;
  const leftAt = integerOrNull(left.expected_start_at);
  const rightAt = integerOrNull(right.expected_start_at);
  return leftAt != null && rightAt != null && Math.abs(leftAt - rightAt) <= 3e4;
}
function dueIntermediateTracks(previous, previousObservedAt, observedAt) {
  if (previousObservedAt == null || observedAt == null || observedAt < previousObservedAt) return [];
  return previous.slice(1).filter((track) => {
    const expectedAt = integerOrNull(track?.expected_start_at);
    return expectedAt != null && expectedAt > previousObservedAt && expectedAt <= observedAt;
  });
}
function transitionedStationheadTracks(previousQueue = [], currentQueue = [], {
  previousObservedAt = null,
  observedAt = null,
  previousPaused = false,
  currentPaused = false
} = {}) {
  const current = currentQueue[0] || null;
  if (!current?.event_key) return [];
  const previous = Array.isArray(previousQueue) ? previousQueue : [];
  if (!previous.length) return [current];
  if (previous[0]?.event_key === current.event_key) return [];
  const overlapIndex = previous.findIndex((track) => track?.event_key === current.event_key);
  if (overlapIndex > 0) return previous.slice(1, overlapIndex + 1);
  if (!previousPaused && !currentPaused) {
    const due = dueIntermediateTracks(
      previous,
      integerOrNull(previousObservedAt),
      integerOrNull(observedAt)
    );
    if (due.length) {
      return sameOccurrence(due.at(-1), current) ? due : [...due, current];
    }
  }
  return [current];
}
var init_stationhead_playback_core = __esm({
  "src/stationhead-playback-core.js"() {
    init_shared_utils();
    __name(stationheadPlaybackPeriodKey, "stationheadPlaybackPeriodKey");
    __name(stationheadPlaybackTrackKey, "stationheadPlaybackTrackKey");
    __name(emptyPlaybackDaily, "emptyPlaybackDaily");
    __name(playbackDailyPublic, "playbackDailyPublic");
    __name(recordPlaybackDailyTrack, "recordPlaybackDailyTrack");
    __name(sameOccurrence, "sameOccurrence");
    __name(dueIntermediateTracks, "dueIntermediateTracks");
    __name(transitionedStationheadTracks, "transitionedStationheadTracks");
  }
});

// src/pages-track-history-day-reader.js
function trackHistoryDayObjectKey(day, source = "buddies") {
  const timestamp2 = Date.parse(`${String(day || "")}T00:00:00Z`);
  if (!Number.isFinite(timestamp2)) throw new Error("invalid track-history day");
  const normalizedDay = new Date(timestamp2).toISOString().slice(0, 10);
  const normalizedSource = String(source || "buddies").trim().toLowerCase();
  if (normalizedSource === "buddies") return `${DAY_MODEL_PREFIX}${normalizedDay}.json`;
  if (normalizedSource === "ohisama") return `${DAY_MODEL_PREFIX}ohisama/${normalizedDay}.json`;
  throw new Error(`unsupported track-history source: ${source}`);
}
async function loadTrackHistoryDayReadModel(r2, day, source = "buddies") {
  const key = trackHistoryDayObjectKey(day, source);
  const object = await r2.get(key);
  if (!object) return null;
  const payload = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
  if (!payload) return null;
  if (Number(payload.version) !== TRACK_HISTORY_DAY_MODEL_VERSION || String(payload.day || "") !== String(day) || !Array.isArray(payload.rows)) {
    throw new Error(`track-history day read-model is invalid: ${key}`);
  }
  return { key, payload };
}
var TRACK_HISTORY_DAY_MODEL_VERSION, DAY_MODEL_PREFIX;
var init_pages_track_history_day_reader = __esm({
  "src/pages-track-history-day-reader.js"() {
    TRACK_HISTORY_DAY_MODEL_VERSION = 1;
    DAY_MODEL_PREFIX = "track-history-days/v1/";
    __name(trackHistoryDayObjectKey, "trackHistoryDayObjectKey");
    __name(loadTrackHistoryDayReadModel, "loadTrackHistoryDayReadModel");
  }
});

// src/pages-track-history-day-index.js
function trackHistoryDayIndexKey(source = "buddies") {
  const normalized = String(source || "buddies").trim().toLowerCase();
  if (normalized === "buddies") return TRACK_HISTORY_DAY_INDEX_KEY;
  if (normalized === "ohisama") return "track-history-days/v1/ohisama/index.json";
  throw new Error(`unsupported track-history source: ${source}`);
}
function validDay(value) {
  const text7 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text7)) return false;
  const timestamp2 = Date.parse(`${text7}T00:00:00Z`);
  return Number.isFinite(timestamp2) && new Date(timestamp2).toISOString().slice(0, 10) === text7;
}
function normalizeDates(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(validDay))].sort();
}
function normalizePlayCounts(value, dates) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const allowed = new Set(dates);
  const counts = {};
  for (const [day, raw] of Object.entries(source)) {
    if (!allowed.has(day)) continue;
    const count2 = Number(raw);
    if (Number.isFinite(count2) && count2 >= 0) counts[day] = Math.trunc(count2);
  }
  return counts;
}
async function objectJson(object) {
  if (!object) return null;
  if (typeof object.json === "function") return object.json();
  if (typeof object.text === "function") return JSON.parse(await object.text());
  return null;
}
async function loadTrackHistoryDayIndex(r2, source = "buddies") {
  if (typeof r2?.get !== "function") return null;
  const payload = await objectJson(await r2.get(trackHistoryDayIndexKey(source)));
  if (!payload) return null;
  if (Number(payload.version) !== INDEX_VERSION) {
    throw new Error("track-history day index version is invalid");
  }
  const dates = normalizeDates(payload.dates);
  return {
    version: INDEX_VERSION,
    updated_at: Number(payload.updated_at) || 0,
    dates,
    latest_date: dates.at(-1) || null,
    play_counts: normalizePlayCounts(payload.play_counts, dates)
  };
}
async function saveTrackHistoryDayIndex(r2, dates, updatedAt = Date.now(), playCounts = {}, source = "buddies") {
  if (typeof r2?.put !== "function") throw new Error("track-history R2 index binding is missing");
  const normalized = normalizeDates(dates);
  const payload = {
    version: INDEX_VERSION,
    updated_at: Number(updatedAt) || Date.now(),
    dates: normalized,
    latest_date: normalized.at(-1) || null,
    play_counts: normalizePlayCounts(playCounts, normalized)
  };
  await r2.put(trackHistoryDayIndexKey(source), JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  return payload;
}
async function updateTrackHistoryDayIndex(r2, day, hasRows, updatedAt = Date.now(), playCount = null, source = "buddies") {
  if (!validDay(day)) throw new Error("track-history day index update has invalid day");
  const current = await loadTrackHistoryDayIndex(r2, source);
  const dates = new Set(current?.dates || []);
  const counts = { ...current?.play_counts || {} };
  if (hasRows) {
    dates.add(day);
    const numeric2 = Number(playCount);
    if (Number.isFinite(numeric2) && numeric2 >= 0) counts[day] = Math.trunc(numeric2);
  } else {
    dates.delete(day);
    delete counts[day];
  }
  return saveTrackHistoryDayIndex(
    r2,
    [...dates],
    Math.max(Number(current?.updated_at) || 0, Number(updatedAt) || Date.now()),
    counts,
    source
  );
}
var INDEX_VERSION, TRACK_HISTORY_DAY_INDEX_KEY;
var init_pages_track_history_day_index = __esm({
  "src/pages-track-history-day-index.js"() {
    INDEX_VERSION = 1;
    TRACK_HISTORY_DAY_INDEX_KEY = "track-history-days/v1/index.json";
    __name(trackHistoryDayIndexKey, "trackHistoryDayIndexKey");
    __name(validDay, "validDay");
    __name(normalizeDates, "normalizeDates");
    __name(normalizePlayCounts, "normalizePlayCounts");
    __name(objectJson, "objectJson");
    __name(loadTrackHistoryDayIndex, "loadTrackHistoryDayIndex");
    __name(saveTrackHistoryDayIndex, "saveTrackHistoryDayIndex");
    __name(updateTrackHistoryDayIndex, "updateTrackHistoryDayIndex");
  }
});

// src/pages-track-history-r2-shards.js
function validTimestamp(value) {
  const timestamp2 = Number(value);
  return Number.isFinite(timestamp2) && timestamp2 >= 0 ? timestamp2 : null;
}
function dayText2(timestamp2) {
  return new Date(timestamp2).toISOString().slice(0, 10);
}
function trackRowKey(row) {
  const trackId = Number(row?.track_id);
  if (Number.isSafeInteger(trackId) && trackId > 0) {
    return `${row.play_date || ""}|track:${trackId}`;
  }
  return [
    row.play_date || "",
    row.stationhead_track_id ?? "",
    row.isrc || "",
    row.spotify_id || "",
    row.queue_track_id ?? "",
    row.position ?? "",
    row.first_played_at ?? row.played_at ?? ""
  ].join("|");
}
async function saveTrackHistoryDayReadModel(r2, range, rows, metadata = {}) {
  const from = validTimestamp(range?.fromTs);
  const to = validTimestamp(range?.toTs);
  if (from == null || to == null || to - from !== DAY_MS) {
    throw new Error("track-history day read-model range is invalid");
  }
  const day = dayText2(from);
  const source = metadata.source || "buddies";
  const key = trackHistoryDayObjectKey(day, source);
  const sortedRows = [...rows || []].sort((left, right) => Number(left?.first_played_at ?? left?.played_at ?? 0) - Number(right?.first_played_at ?? right?.played_at ?? 0) || trackRowKey(left).localeCompare(trackRowKey(right)));
  const updatedAt = validTimestamp(metadata.updated_at) ?? Date.now();
  const sourceRowCount = Math.max(0, Number(metadata.source_row_count || 0));
  await r2.put(key, JSON.stringify({
    version: TRACK_HISTORY_DAY_MODEL_VERSION,
    day,
    updated_at: updatedAt,
    rows: sortedRows,
    source_row_count: sourceRowCount,
    excluded_dates: Array.isArray(metadata.excluded_dates) ? metadata.excluded_dates : []
  }), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  await updateTrackHistoryDayIndex(r2, day, sortedRows.length > 0, updatedAt, sourceRowCount, source);
  return { key, day, rows: sortedRows.length, plays: sourceRowCount };
}
var init_pages_track_history_r2_shards = __esm({
  "src/pages-track-history-r2-shards.js"() {
    init_pages_track_history_day_reader();
    init_pages_track_history_day_index();
    init_shared_utils();
    __name(validTimestamp, "validTimestamp");
    __name(dayText2, "dayText");
    __name(trackRowKey, "trackRowKey");
    __name(saveTrackHistoryDayReadModel, "saveTrackHistoryDayReadModel");
  }
});

// src/stationhead-playback-publication.js
function trackHistoryDayRange(period) {
  const fromTs = Date.parse(`${String(period || "")}T00:00:00Z`);
  if (!Number.isFinite(fromTs)) throw new Error(`invalid Stationhead playback day: ${period}`);
  return { fromTs, toTs: fromTs + 24 * 60 * 6e4 };
}
function trackHistoryRows(daily) {
  const row = Array.isArray(daily?.tracks) ? daily : playbackDailyPublic(daily);
  return (Array.isArray(row?.tracks) ? row.tracks : []).map((track) => ({
    play_date: row.period_key,
    track_id: integerOrNull(track?.track_id),
    spotify_id: boundedText(track?.spotify_id),
    title: boundedText(track?.title),
    artist: boundedText(track?.artist),
    play_count: Math.max(0, integerOrNull(track?.count) || 0)
  })).filter((track) => track.track_id != null && track.play_count > 0);
}
async function publishStationheadPlaybackDay(bucket, source, daily, observedAt) {
  const row = Array.isArray(daily?.tracks) ? daily : playbackDailyPublic(daily);
  if (!row?.period_key) return null;
  const existing = await loadTrackHistoryDayReadModel(bucket, row.period_key, source);
  if (Number(existing?.payload?.source_row_count || 0) > Number(row.total_plays || 0)) {
    return { published: false, reason: "retained_more_complete_day", day: row.period_key };
  }
  return saveTrackHistoryDayReadModel(
    bucket,
    trackHistoryDayRange(row.period_key),
    trackHistoryRows(row),
    {
      source,
      updated_at: observedAt,
      source_row_count: Math.max(0, integerOrNull(row.total_plays) || 0)
    }
  );
}
var init_stationhead_playback_publication = __esm({
  "src/stationhead-playback-publication.js"() {
    init_pages_track_history_r2_shards();
    init_stationhead_playback_core();
    __name(trackHistoryDayRange, "trackHistoryDayRange");
    __name(trackHistoryRows, "trackHistoryRows");
    __name(publishStationheadPlaybackDay, "publishStationheadPlaybackDay");
  }
});

// src/pages-response-store.js
function normalizedModelKey2(value) {
  const key = String(value || "").trim();
  return key && key.length <= 256 ? key : null;
}
function hexModelKey(value) {
  return [...new TextEncoder().encode(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function legacyActionsR2ResponseKey(modelKey) {
  const key = normalizedModelKey2(modelKey);
  return key ? `${LEGACY_ACTIONS_RESPONSE_KEY_PREFIX}${hexModelKey(key)}.json` : null;
}
function freshEnough2(updatedAt, now, maximumAgeMs) {
  const age = Number(maximumAgeMs);
  return Number.isFinite(updatedAt) && updatedAt >= 0 && !(Number.isFinite(age) && age >= 0 && now - updatedAt > age);
}
function responseFromLegacyEnvelope(envelope, now, maximumAgeMs) {
  if (Number(envelope?.version) !== 1 || typeof envelope?.body !== "string") return null;
  const updatedAt = Number(envelope.updated_at);
  if (!freshEnough2(updatedAt, now, maximumAgeMs)) return null;
  const headers = new Headers(objectValue(envelope.headers) || {});
  headers.set("x-api-source", "legacy-actions-r2");
  headers.set("x-materialized-at", String(updatedAt));
  const cadence = Number(envelope.cadence_seconds);
  if (Number.isFinite(cadence) && cadence > 0) {
    headers.set("x-materialized-cadence-seconds", String(Math.trunc(cadence)));
  }
  return new Response(envelope.body, {
    status: Number(envelope.status) || 200,
    headers
  });
}
async function loadLegacyActionsR2Response(r2, modelKey, now, maximumAgeMs) {
  const key = legacyActionsR2ResponseKey(modelKey);
  if (!key || typeof r2?.get !== "function") return null;
  const object = await r2.get(key);
  if (!object?.body) return null;
  try {
    return responseFromLegacyEnvelope(await object.json(), now, maximumAgeMs);
  } catch {
    return null;
  }
}
async function loadMaterializedResponse(r2, modelKey, now = Date.now(), maximumAgeMs = Number.MAX_SAFE_INTEGER) {
  const canonical2 = await loadMaterializedR2Response(r2, modelKey, now, maximumAgeMs);
  if (canonical2) return canonical2;
  if (modelKey === "music-service:kkbox" || modelKey === "amazon-music" || modelKey === "apple-music-playlists") {
    const streamed = await loadMaterializedR2RawFallback(r2, modelKey, now, maximumAgeMs);
    if (streamed) return streamed;
  }
  return loadLegacyActionsR2Response(r2, modelKey, now, maximumAgeMs);
}
var LEGACY_ACTIONS_RESPONSE_KEY_PREFIX;
var init_pages_response_store = __esm({
  "src/pages-response-store.js"() {
    init_pages_response_r2();
    init_shared_utils();
    LEGACY_ACTIONS_RESPONSE_KEY_PREFIX = "pages-response/actions-v2/";
    __name(normalizedModelKey2, "normalizedModelKey");
    __name(hexModelKey, "hexModelKey");
    __name(legacyActionsR2ResponseKey, "legacyActionsR2ResponseKey");
    __name(freshEnough2, "freshEnough");
    __name(responseFromLegacyEnvelope, "responseFromLegacyEnvelope");
    __name(loadLegacyActionsR2Response, "loadLegacyActionsR2Response");
    __name(loadMaterializedResponse, "loadMaterializedResponse");
  }
});

// src/stationhead-likes-read-model.js
function integer3(value) {
  if (value == null || typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}
function stationheadLikesModelKey(sourceValue) {
  const source = normalizeStationheadSource(sourceValue);
  return source ? `track-likes:${source}` : null;
}
function stationheadLikeRanking(likes) {
  const rows = Array.isArray(likes) ? likes : Object.values(likes || {});
  const normalized = rows.map((row) => ({
    track_id: integer3(row?.track_id),
    track_key: boundedText(row?.track_key),
    spotify_id: boundedText(row?.spotify_id),
    isrc: boundedText(row?.isrc)?.toUpperCase() || null,
    title: boundedText(row?.title),
    artist: boundedText(row?.artist),
    thumbnail_url: boundedText(row?.thumbnail_url, 2048),
    like_count: integer3(row?.like_count ?? row?.latest_like_count),
    observed_at: integer3(row?.observed_at ?? row?.latest_observed_at)
  })).filter((row) => row.track_id != null && row.like_count != null);
  const latest = /* @__PURE__ */ new Map();
  for (const row of normalized) {
    const previous = latest.get(row.track_id);
    if (!previous || (row.observed_at || 0) >= (previous.observed_at || 0)) latest.set(row.track_id, row);
  }
  return [...latest.values()].sort((left, right) => right.like_count - left.like_count || (right.observed_at || 0) - (left.observed_at || 0) || (left.track_id || 0) - (right.track_id || 0));
}
async function publishStationheadLikesReadModel(r2, source, likes, observedAt = Date.now(), { cadenceMs = STATIONHEAD_LIKES_DEFAULT_CADENCE_MS } = {}) {
  const modelKey = stationheadLikesModelKey(source);
  if (!modelKey || typeof r2?.put !== "function") return { published: false, reason: "r2-unavailable" };
  const now = integer3(observedAt) ?? Date.now();
  const existing = await loadMaterializedR2Json(r2, modelKey);
  const previousAt = integer3(existing?.updated_at);
  if (previousAt != null && now < previousAt) {
    return { published: false, reason: "stale-observation", payload: existing };
  }
  let previousRanking = existing?.ranking || [];
  if (!existing && normalizeStationheadSource(source) === "buddies") {
    const response = await loadMaterializedResponse(r2, "track-history-status");
    const legacy = response?.ok ? await response.json() : null;
    if (legacy?.ok && Array.isArray(legacy.ranking)) previousRanking = legacy.ranking;
  }
  const ranking = stationheadLikeRanking([
    ...previousRanking,
    ...Array.isArray(likes) ? likes : Object.values(likes || {})
  ]);
  const unchanged = JSON.stringify(Array.isArray(existing?.ranking) ? existing.ranking : []) === JSON.stringify(ranking);
  if (unchanged && previousAt != null && now >= previousAt && now - previousAt < cadenceMs) {
    return { published: false, reason: "cadence", payload: existing };
  }
  const latestObservedAt = ranking.reduce(
    (maximum, row) => Math.max(maximum, integer3(row.observed_at) || 0),
    0
  ) || null;
  const payload = {
    ok: true,
    mode: "likes",
    source: normalizeStationheadSource(source),
    updated_at: now,
    ranking_scope: "all-time-latest-counter",
    ranking,
    ranking_summary: {
      track_count: ranking.length,
      latest_observed_at: latestObservedAt
    }
  };
  const saved = await saveMaterializedR2Response(
    r2,
    modelKey,
    JSON.stringify(payload),
    200,
    {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
    },
    now,
    Math.max(1, Math.floor(cadenceMs / 1e3)),
    { model_key: modelKey, source: payload.source }
  );
  return { published: Boolean(saved), reason: saved ? "updated" : "r2-unavailable", payload };
}
var STATIONHEAD_LIKES_DEFAULT_CADENCE_MS;
var init_stationhead_likes_read_model = __esm({
  "src/stationhead-likes-read-model.js"() {
    init_pages_response_store();
    init_pages_response_r2();
    init_stationhead_source();
    init_shared_utils();
    STATIONHEAD_LIKES_DEFAULT_CADENCE_MS = 6 * 60 * 6e4;
    __name(integer3, "integer");
    __name(stationheadLikesModelKey, "stationheadLikesModelKey");
    __name(stationheadLikeRanking, "stationheadLikeRanking");
    __name(publishStationheadLikesReadModel, "publishStationheadLikesReadModel");
  }
});

// src/stationhead-playback-identity.js
function normalizedIdentitySource(track = {}) {
  const key = boundedText(track?.track_key) || stationheadPlaybackTrackKey(track);
  return {
    ...track,
    track_id: integerOrNull(track?.track_id ?? track?.trackId),
    track_key: key,
    isrc: boundedText(track?.isrc)?.toUpperCase() || (key?.startsWith("isrc:") ? key.slice("isrc:".length).toUpperCase() : null),
    spotify_id: boundedText(track?.spotify_id) || (key?.startsWith("spotify:") ? key.slice("spotify:".length) : null),
    stationhead_track_id: integerOrNull(track?.stationhead_track_id) ?? (key?.startsWith("stationhead:") ? integerOrNull(key.slice("stationhead:".length)) : null)
  };
}
function identitySources(tracks, previous) {
  return [
    ...Array.isArray(tracks) ? tracks : [],
    ...previous?.queue || [],
    ...Object.values(previous?.daily?.tracks || {}),
    ...Object.values(previous?.likes || {})
  ].map(normalizedIdentitySource);
}
function canonicalIdMap(sources) {
  const byKey = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const trackId = integerOrNull(source?.track_id);
    const key = boundedText(source?.track_key) || stationheadPlaybackTrackKey(source);
    if (trackId != null && key) byKey.set(key, trackId);
  }
  return byKey;
}
function withCanonicalTrackId(track, byKey) {
  const normalized = normalizedIdentitySource(track);
  const direct = integerOrNull(normalized.track_id);
  if (direct != null) return { ...normalized, track_id: direct };
  const resolved = byKey.get(normalized.track_key);
  return resolved == null ? normalized : { ...normalized, track_id: resolved };
}
function canonicalizeDaily(daily, byKey) {
  if (!daily?.period_key) return emptyPlaybackDaily("");
  const tracks = {};
  const unique2 = /* @__PURE__ */ new Set();
  let totalPlays = 0;
  for (const source of Object.values(daily.tracks || {})) {
    const track = withCanonicalTrackId(source, byKey);
    const trackId = integerOrNull(track.track_id);
    const count2 = Math.max(0, integerOrNull(source?.count) || 0);
    if (trackId == null || count2 === 0) continue;
    const key = String(trackId);
    const previous = tracks[key] || {};
    tracks[key] = {
      track_id: trackId,
      track_key: track.track_key || previous.track_key || null,
      title: track.title || previous.title || null,
      artist: track.artist || previous.artist || null,
      spotify_id: track.spotify_id || previous.spotify_id || null,
      count: (integerOrNull(previous.count) || 0) + count2
    };
    unique2.add(key);
    totalPlays += count2;
  }
  return {
    period_key: String(daily.period_key),
    total_plays: totalPlays,
    unique_track_ids: [...unique2],
    tracks
  };
}
function canonicalizeLikes(likes, byKey) {
  const result = {};
  for (const source of Object.values(likes || {})) {
    const track = withCanonicalTrackId(source, byKey);
    const trackId = integerOrNull(track.track_id);
    if (trackId == null) continue;
    const key = String(trackId);
    const existing = result[key];
    if (existing && (integerOrNull(existing.observed_at) || 0) > (integerOrNull(track.observed_at) || 0)) continue;
    result[key] = { ...track, track_id: trackId };
  }
  return result;
}
async function canonicalizeStationheadPlayback(catalogDb, metadataDb, tracks, previous, observedAt, { channelId = "stationhead" } = {}) {
  if (!catalogDb?.prepare) throw new Error("MINUTE_DB binding is missing");
  const currentTracks = Array.isArray(tracks) ? tracks : [];
  const sources = identitySources(currentTracks, previous);
  const byKey = canonicalIdMap(sources);
  const unresolvedByKey = /* @__PURE__ */ new Map();
  for (const source of sources) {
    const key = boundedText(source?.track_key) || stationheadPlaybackTrackKey(source);
    if (!key || byKey.has(key) || unresolvedByKey.has(key)) continue;
    unresolvedByKey.set(key, source);
  }
  const unresolved = [...unresolvedByKey.values()];
  if (unresolved.length) {
    const resolved = await resolveTracksBulk(
      catalogDb,
      metadataDb || null,
      unresolved,
      observedAt,
      {
        channelId,
        minuteAt: Math.floor(observedAt / 6e4) * 6e4,
        queueTracks: currentTracks.length,
        revisionId: null
      }
    );
    for (const descriptor of resolved) {
      const trackId = integerOrNull(descriptor?.trackId);
      const key = boundedText(descriptor?.track_key) || stationheadPlaybackTrackKey(descriptor);
      if (trackId != null && key) byKey.set(key, trackId);
    }
  }
  const hydratedTracks = await hydratePlaybackTrackMetadata(
    catalogDb,
    currentTracks.map((track) => withCanonicalTrackId(track, byKey)),
    previous?.queue || []
  );
  const aggregates = await hydratePlaybackAggregates(
    catalogDb,
    canonicalizeDaily(previous?.daily, byKey),
    canonicalizeLikes(previous?.likes, byKey),
    hydratedTracks
  );
  return {
    tracks: hydratedTracks,
    daily: aggregates.daily,
    likes: aggregates.likes
  };
}
var init_stationhead_playback_identity = __esm({
  "src/stationhead-playback-identity.js"() {
    init_playback_track_metadata();
    init_minute_facts_track_resolution();
    init_stationhead_playback_core();
    __name(normalizedIdentitySource, "normalizedIdentitySource");
    __name(identitySources, "identitySources");
    __name(canonicalIdMap, "canonicalIdMap");
    __name(withCanonicalTrackId, "withCanonicalTrackId");
    __name(canonicalizeDaily, "canonicalizeDaily");
    __name(canonicalizeLikes, "canonicalizeLikes");
    __name(canonicalizeStationheadPlayback, "canonicalizeStationheadPlayback");
  }
});

// src/stationhead-playback-store.js
async function loadStationheadPlaybackState(bucket, key) {
  if (typeof bucket?.get !== "function") return { available: false, state: null };
  try {
    const object = await bucket.get(key);
    if (!object) return { available: true, state: null };
    const value = typeof object.json === "function" ? await object.json() : JSON.parse(await object.text());
    return {
      available: true,
      state: [1, 2].includes(Number(value?.version)) ? value : null
    };
  } catch {
    return { available: false, state: null };
  }
}
async function saveStationheadPlaybackState(bucket, key, state, observedAt) {
  if (typeof bucket?.put !== "function") return false;
  try {
    await bucket.put(key, JSON.stringify(state), {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      customMetadata: { version: String(Number(state?.version) || 2), updated_at: String(observedAt) }
    });
    return true;
  } catch {
    return false;
  }
}
function stationheadPlaybackPlayStatement(db, stationId, track, observedAt, sourceLabel = "Stationhead") {
  const playedAt = integerOrNull(track?.expected_start_at) ?? observedAt;
  const trackId = integerOrNull(track?.track_id);
  if (trackId == null) throw new Error(`${sourceLabel} playback track_id is unresolved`);
  return db.prepare(`INSERT OR IGNORE INTO sh_track_plays(
      event_key,played_at,period_key,station_id,track_id,track_key
    ) VALUES(?,?,?,?,?,?)`).bind(
    track.event_key,
    playedAt,
    stationheadPlaybackPeriodKey(playedAt),
    integerOrNull(stationId),
    trackId,
    track.track_key
  );
}
function stationheadCompletedDailyStatement(db, daily, observedAt) {
  const row = playbackDailyPublic(daily);
  return db.prepare(`INSERT INTO sh_track_daily_summary(
      period_key,total_plays,unique_tracks,tracks_json,updated_at
    ) VALUES(?,?,?,?,?)
    ON CONFLICT(period_key) DO UPDATE SET
      total_plays=excluded.total_plays,
      unique_tracks=excluded.unique_tracks,
      tracks_json=excluded.tracks_json,
      updated_at=excluded.updated_at
    WHERE excluded.updated_at>=sh_track_daily_summary.updated_at
      AND excluded.total_plays>=sh_track_daily_summary.total_plays`).bind(row.period_key, row.total_plays, row.unique_tracks, JSON.stringify(row.tracks), observedAt);
}
async function runStationheadPlaybackStatements(db, statements) {
  if (!statements.length) return;
  if (typeof db?.batch === "function") {
    await db.batch(statements);
    return;
  }
  for (const statement of statements) await statement.run();
}
function planStationheadPlaybackDaily(db, stationId, previousDaily, transitions, observedAt, sourceLabel) {
  const currentKey = stationheadPlaybackPeriodKey(observedAt);
  const firstAt = integerOrNull(transitions[0]?.expected_start_at) ?? observedAt;
  let daily = previousDaily?.period_key ? previousDaily : emptyPlaybackDaily(stationheadPlaybackPeriodKey(firstAt));
  let completedDay = null;
  const completedDays = [];
  const statements = [];
  const complete = /* @__PURE__ */ __name((nextKey) => {
    completedDay = playbackDailyPublic(daily);
    completedDays.push(completedDay);
    statements.push(stationheadCompletedDailyStatement(db, daily, observedAt));
    daily = emptyPlaybackDaily(nextKey);
  }, "complete");
  for (const track of transitions) {
    const playedAt = integerOrNull(track?.expected_start_at) ?? observedAt;
    const nextKey = stationheadPlaybackPeriodKey(playedAt);
    if (daily.period_key !== nextKey) complete(nextKey);
    daily = recordPlaybackDailyTrack(daily, track, playedAt);
    statements.push(stationheadPlaybackPlayStatement(db, stationId, track, observedAt, sourceLabel));
  }
  if (daily.period_key !== currentKey) complete(currentKey);
  return { daily, completedDay, completedDays, statements };
}
var init_stationhead_playback_store = __esm({
  "src/stationhead-playback-store.js"() {
    init_stationhead_playback_core();
    __name(loadStationheadPlaybackState, "loadStationheadPlaybackState");
    __name(saveStationheadPlaybackState, "saveStationheadPlaybackState");
    __name(stationheadPlaybackPlayStatement, "stationheadPlaybackPlayStatement");
    __name(stationheadCompletedDailyStatement, "stationheadCompletedDailyStatement");
    __name(runStationheadPlaybackStatements, "runStationheadPlaybackStatements");
    __name(planStationheadPlaybackDaily, "planStationheadPlaybackDaily");
  }
});

// src/buddies-playback-state.js
function playbackTrack(queue, track, fallbackIndex) {
  const trackKey2 = stationheadPlaybackTrackKey(track);
  const position = integerOrNull(track?.position) ?? fallbackIndex;
  const sourceStart = integerOrNull(queue?.source_start_time ?? queue?.start_time);
  const queueId = integerOrNull(queue?.queue_id);
  const queueTrackId = integerOrNull(track?.queue_track_id);
  const eventKey = [
    queueId ?? "",
    sourceStart ?? "",
    position,
    queueTrackId ?? "",
    trackKey2 || ""
  ].join(":");
  return {
    ...track,
    track_id: integerOrNull(track?.track_id ?? track?.trackId),
    position,
    track_key: trackKey2,
    event_key: eventKey,
    expected_start_at: integerOrNull(track?.expected_start_at)
  };
}
function normalizedQueue(queue) {
  const tracks = (Array.isArray(queue?.tracks) ? queue.tracks : []).slice(0, 6).map((track, index) => playbackTrack(queue, track, index));
  return {
    station_id: integerOrNull(queue?.station_id),
    queue_id: integerOrNull(queue?.queue_id),
    start_time: integerOrNull(queue?.start_time),
    source_start_time: integerOrNull(queue?.source_start_time ?? queue?.start_time),
    is_paused: Boolean(queue?.is_paused),
    total_track_count: integerOrNull(queue?.total_track_count) ?? tracks.length,
    tracks
  };
}
function likeStatements(db, queue, track, observedAt) {
  const count2 = integerOrNull(track?.bite_count);
  const trackId = integerOrNull(track?.track_id);
  if (!track?.track_key || trackId == null || count2 == null) return [];
  const stationId = integerOrNull(queue?.station_id);
  const queueId = integerOrNull(queue?.queue_id);
  const sourceStart = integerOrNull(queue?.source_start_time ?? queue?.start_time);
  const position = integerOrNull(track?.position);
  const queueTrackId = integerOrNull(track?.queue_track_id);
  const stationheadTrackId = integerOrNull(track?.stationhead_track_id);
  const spotifyId = boundedText(track?.spotify_id);
  const isrc = boundedText(track?.isrc)?.toUpperCase() || null;
  const current = db.prepare(`INSERT INTO sh_track_like_current(
      station_id,track_key,queue_id,start_time,position,queue_track_id,
      stationhead_track_id,spotify_id,isrc,like_count,observed_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(station_id,track_key) DO UPDATE SET
      queue_id=excluded.queue_id,start_time=excluded.start_time,position=excluded.position,
      queue_track_id=excluded.queue_track_id,stationhead_track_id=excluded.stationhead_track_id,
      spotify_id=excluded.spotify_id,isrc=excluded.isrc,
      like_count=excluded.like_count,observed_at=excluded.observed_at
    WHERE excluded.observed_at>=sh_track_like_current.observed_at
      AND excluded.like_count IS NOT sh_track_like_current.like_count`).bind(
    stationId,
    track.track_key,
    queueId,
    sourceStart,
    position,
    queueTrackId,
    stationheadTrackId,
    spotifyId,
    isrc,
    count2,
    observedAt
  );
  const observation = db.prepare(`INSERT OR IGNORE INTO sh_track_like_observations(
      observed_at,station_id,queue_id,start_time,position,queue_track_id,
      stationhead_track_id,spotify_id,isrc,track_key,like_count,source,raw_json
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    observedAt,
    stationId,
    queueId,
    sourceStart,
    position,
    queueTrackId,
    stationheadTrackId,
    spotifyId,
    isrc,
    track.track_key,
    count2,
    "r2-playback",
    JSON.stringify({
      track_id: trackId,
      title: boundedText(track?.title),
      artist: boundedText(track?.artist),
      thumbnail_url: boundedText(track?.thumbnail_url, 2048)
    })
  );
  return [current, observation];
}
async function captureBuddiesPlayback(env, queue, observedAt = Date.now()) {
  const db = env?.DB || env?.BUDDIES_DB;
  const catalogDb = env?.MINUTE_DB;
  const bucket = env?.PAGES_RESPONSE_R2;
  if (!db?.prepare) throw new Error("Buddies D1 binding is missing");
  const currentQueue = normalizedQueue(queue);
  const loaded = await loadStationheadPlaybackState(bucket, BUDDIES_PLAYBACK_HOT_STATE_KEY2);
  if (!loaded.available) {
    return {
      queue: currentQueue,
      transitions_written: 0,
      like_changes_written: 0,
      d1_rows_written: 0,
      state_saved: false,
      skipped: true,
      reason: "playback-r2-unavailable"
    };
  }
  const previous = loaded.state;
  if (Number(previous?.updated_at) > Number(observedAt)) {
    return { queue: currentQueue, skipped: true, reason: "stale-playback-observation", state_saved: false };
  }
  const canonical2 = await canonicalizeStationheadPlayback(
    catalogDb,
    db,
    currentQueue.tracks,
    previous,
    observedAt,
    { channelId: "buddies" }
  );
  currentQueue.tracks = canonical2.tracks;
  const transitions = transitionedStationheadTracks(previous?.queue, currentQueue.tracks, {
    previousObservedAt: previous?.updated_at,
    observedAt,
    previousPaused: Boolean(previous?.queue_status?.is_paused),
    currentPaused: currentQueue.is_paused
  });
  const { daily, completedDay, completedDays, statements } = planStationheadPlaybackDaily(
    db,
    currentQueue.station_id,
    canonical2.daily,
    transitions,
    observedAt,
    "Buddies"
  );
  const likes = { ...canonical2.likes || {} };
  let likeChanges = 0;
  for (const track of currentQueue.tracks) {
    const trackId = integerOrNull(track?.track_id);
    if (trackId == null || integerOrNull(track?.bite_count) == null) continue;
    const likeKey = String(trackId);
    const previousLike = likes[likeKey];
    if (integerOrNull(previousLike?.like_count) === integerOrNull(track.bite_count)) continue;
    likeChanges += 1;
    likes[likeKey] = {
      track_id: trackId,
      track_key: track.track_key,
      spotify_id: boundedText(track.spotify_id) || previousLike?.spotify_id || null,
      isrc: boundedText(track.isrc)?.toUpperCase() || previousLike?.isrc || null,
      title: boundedText(track.title) || previousLike?.title || null,
      artist: boundedText(track.artist) || previousLike?.artist || null,
      like_count: integerOrNull(track.bite_count),
      observed_at: observedAt
    };
    statements.push(...likeStatements(db, currentQueue, track, observedAt));
  }
  await runStationheadPlaybackStatements(db, statements);
  await publishStationheadLikesReadModel(bucket, "buddies", likes, observedAt);
  for (const day of completedDays) {
    await publishStationheadPlaybackDay(bucket, "buddies", day, observedAt);
  }
  if (transitions.length || completedDay) {
    await publishStationheadPlaybackDay(bucket, "buddies", playbackDailyPublic(daily), observedAt);
  }
  const state = {
    version: 2,
    updated_at: observedAt,
    station_id: currentQueue.station_id,
    queue: currentQueue.tracks,
    queue_status: { is_paused: currentQueue.is_paused },
    daily,
    likes
  };
  const stateSaved = await saveStationheadPlaybackState(bucket, BUDDIES_PLAYBACK_HOT_STATE_KEY2, state, observedAt);
  return {
    queue: currentQueue,
    daily: playbackDailyPublic(daily),
    completed_day: completedDay,
    transitions_written: transitions.length,
    like_changes_written: likeChanges,
    d1_rows_written: transitions.length + likeChanges * 2 + completedDays.length,
    state_saved: stateSaved,
    skipped: false
  };
}
var BUDDIES_PLAYBACK_HOT_STATE_KEY2;
var init_buddies_playback_state = __esm({
  "src/buddies-playback-state.js"() {
    init_stationhead_source();
    init_stationhead_playback_core();
    init_stationhead_playback_publication();
    init_stationhead_likes_read_model();
    init_stationhead_playback_identity();
    init_stationhead_playback_store();
    BUDDIES_PLAYBACK_HOT_STATE_KEY2 = requireStationheadSourceProfile("buddies").playbackHotKey;
    __name(playbackTrack, "playbackTrack");
    __name(normalizedQueue, "normalizedQueue");
    __name(likeStatements, "likeStatements");
    __name(captureBuddiesPlayback, "captureBuddiesPlayback");
  }
});

// src/stationhead-follower-membership.js
function normalizedHandle2(value) {
  return String(value || "").trim().toLowerCase();
}
function stationheadFollowerMembership(handleValue, sourceMaskValue = 0) {
  const handle = normalizedHandle2(handleValue);
  const sourceMask = Number(sourceMaskValue || 0);
  if (handle === "sakurazaka46jp") return { affiliation: "\u6AFB\u574246\u516C\u5F0F", group: "sakurazaka46" };
  if (handle === "nogizaka46smej") return { affiliation: "\u4E43\u6728\u574246\u516C\u5F0F", group: "nogizaka46" };
  if (handle === "nogifan1ch") return { affiliation: "Nogizaka", group: "nogizaka46" };
  if (handle === "sakuramankai" || handle === "sakuramankai2") {
    return { affiliation: "Buddies", group: "sakurazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.buddies) {
    return { affiliation: "Buddies", group: "sakurazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.ohisama) {
    return { affiliation: "Ohisama", group: "hinatazaka46" };
  }
  if (sourceMask & STATIONHEAD_FOLLOWER_SOURCE.nogizaka) {
    return { affiliation: "Nogizaka", group: "nogizaka46" };
  }
  return null;
}
var STATIONHEAD_FOLLOWER_SOURCE;
var init_stationhead_follower_membership = __esm({
  "src/stationhead-follower-membership.js"() {
    STATIONHEAD_FOLLOWER_SOURCE = Object.freeze({
      fixed: 1,
      buddies: 2,
      ohisama: 4,
      nogizaka: 8
    });
    __name(normalizedHandle2, "normalizedHandle");
    __name(stationheadFollowerMembership, "stationheadFollowerMembership");
  }
});

// src/stationhead-daily-followers.js
function nonNegativeInteger2(value) {
  if (value == null || typeof value === "boolean" || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}
function positiveInteger9(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
function normalizedHandle3(value) {
  const handle = String(value || "").trim().toLowerCase();
  return handle && handle.length <= 128 ? handle : "";
}
function fixedHandleIndex(handle) {
  const index = STATIONHEAD_DAILY_FOLLOWER_HANDLES.indexOf(handle);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}
function orderedHandles(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(normalizedHandle3).filter(Boolean))].sort((a, b) => {
    const aFixed = fixedHandleIndex(a);
    const bFixed = fixedHandleIndex(b);
    if (aFixed !== bFixed) return aFixed - bFixed;
    return a.localeCompare(b);
  });
}
function followerMembership(handleValue, sourceMaskValue) {
  return stationheadFollowerMembership(handleValue, sourceMaskValue);
}
function followerMemberships(handles, sourceMasks = {}) {
  const memberships = {};
  for (const handle of handles) {
    const membership = followerMembership(handle, sourceMasks?.[handle]);
    if (membership) memberships[handle] = membership;
  }
  return memberships;
}
function findAccount(value, handle, depth = 0) {
  if (!value || typeof value !== "object" || depth > 12) return null;
  if (!Array.isArray(value)) {
    const followers = nonNegativeInteger2(value.followers);
    if (followers != null && normalizedHandle3(value.handle) === handle) return value;
  }
  for (const child of Object.values(value)) {
    const found = findAccount(child, handle, depth + 1);
    if (found) return found;
  }
  return null;
}
function fallbackAccount(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 12) return null;
  if (!Array.isArray(value) && nonNegativeInteger2(value.followers) != null) return value;
  for (const child of Object.values(value)) {
    const found = fallbackAccount(child, depth + 1);
    if (found) return found;
  }
  return null;
}
function validDateKey(value) {
  const text7 = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text7)) return false;
  const parsed = Date.parse(`${text7}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === text7;
}
function offsetDateKey(date, days) {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return new Date(parsed + days * 864e5).toISOString().slice(0, 10);
}
function normalizedFollowerRow(row, handles) {
  if (!validDateKey(row?.date)) return null;
  const normalized = { date: row.date };
  let values = 0;
  for (const handle of handles) {
    const followers = nonNegativeInteger2(row?.[handle]);
    if (followers == null) continue;
    normalized[handle] = followers;
    values += 1;
  }
  return values ? normalized : null;
}
function normalizeFollowerRows(rows, handles) {
  const byDate = /* @__PURE__ */ new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const normalized = normalizedFollowerRow(row, handles);
    if (!normalized) continue;
    const previous = byDate.get(normalized.date) || { date: normalized.date };
    byDate.set(normalized.date, { ...previous, ...normalized });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
function followerSummary(rows, handles, latestDate) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const latest = byDate.get(latestDate) || null;
  const previous = byDate.get(offsetDateKey(latestDate, -1));
  const previousWeek = byDate.get(offsetDateKey(latestDate, -7));
  return handles.map((handle) => {
    const followers = nonNegativeInteger2(latest?.[handle]);
    const previousFollowers = nonNegativeInteger2(previous?.[handle]);
    const previousWeekFollowers = nonNegativeInteger2(previousWeek?.[handle]);
    return {
      handle,
      followers,
      previous_day_delta: followers != null && previousFollowers != null ? followers - previousFollowers : null,
      previous_week_delta: followers != null && previousWeekFollowers != null ? followers - previousWeekFollowers : null
    };
  });
}
async function loadFollowerModel(r2) {
  if (typeof r2?.get !== "function") throw new Error("PAGES_RESPONSE_R2 binding is unavailable");
  const key = pagesR2ResponseKey(FOLLOWERS_READ_MODEL_KEY);
  const object = key ? await r2.get(key) : null;
  if (!object) return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  try {
    const payload = await object.json();
    const handles = orderedHandles([
      ...STATIONHEAD_DAILY_FOLLOWER_HANDLES,
      ...Array.isArray(payload?.handles) ? payload.handles : []
    ]);
    return { handles, rows: normalizeFollowerRows(payload?.rows, handles), memberships: payload?.memberships || {} };
  } catch (error) {
    console.warn(JSON.stringify({
      event: "stationhead_followers_r2_history_invalid",
      error: String(error?.message || error).slice(0, 300)
    }));
    return { handles: [...STATIONHEAD_DAILY_FOLLOWER_HANDLES], rows: [] };
  }
}
async function publishFollowerReadModel(r2, date, handles, followers, updatedAt, failures = [], sourceMasks = {}) {
  const existing = await loadFollowerModel(r2);
  const allHandles = orderedHandles([...existing.handles, ...handles, ...Object.keys(followers)]);
  const rows = normalizeFollowerRows(existing.rows, allHandles);
  const previousToday = rows.find((row) => row.date === date) || { date };
  const next = normalizeFollowerRows([
    ...rows.filter((row) => row.date !== date),
    { ...previousToday, ...followers, date }
  ], allHandles);
  const body = JSON.stringify({
    ok: true,
    updated_at: updatedAt,
    latest_date: date,
    handles: allHandles,
    rows: next,
    accounts: followerSummary(next, allHandles, date),
    memberships: { ...existing.memberships, ...followerMemberships(allHandles, sourceMasks) },
    failures
  });
  const saved = await saveMaterializedR2Response(
    r2,
    FOLLOWERS_READ_MODEL_KEY,
    body,
    200,
    JSON_HEADERS,
    updatedAt,
    FOLLOWERS_READ_MODEL_CADENCE_SECONDS
  );
  if (!saved) throw new Error("followers R2 read model write failed");
  return next.length;
}
function bearer(value) {
  const token = String(value || "").trim();
  if (!token) return "";
  return /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
}
function jstDateKey(timestamp2) {
  const value = Number(timestamp2);
  if (!Number.isFinite(value)) throw new TypeError("timestamp must be finite");
  return new Date(value + JST_OFFSET_MS).toISOString().slice(0, 10);
}
function followerProfileFromPayload(payload, expectedHandle) {
  const handle = normalizedHandle3(expectedHandle);
  const account = findAccount(payload, handle) || fallbackAccount(payload);
  const followers = nonNegativeInteger2(account?.followers);
  if (followers == null) throw new Error(`Stationhead followers missing for ${handle}`);
  const responseHandle = normalizedHandle3(account?.handle);
  if (responseHandle && responseHandle !== handle) {
    throw new Error(`Stationhead profile handle mismatch: expected=${handle}, actual=${responseHandle}`);
  }
  return {
    handle,
    account_id: positiveInteger9(account?.id ?? account?.account_id),
    followers
  };
}
async function fetchStationheadFollowerProfile(handle, options = {}) {
  const normalized = normalizedHandle3(handle);
  if (!normalized) throw new Error("Stationhead handle is empty");
  const fetchFn = options.fetchFn || globalThis.fetch;
  if (typeof fetchFn !== "function") throw new Error("fetch is unavailable");
  const session = options.session;
  if (!session?.auth_token || !session?.device_uid) throw new Error("Stationhead session is unavailable");
  const timeoutMs = Math.max(1e3, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS2);
  const response = await fetchFn(`${PROFILE_BASE}${encodeURIComponent(normalized)}`, {
    headers: {
      accept: "application/json, text/plain, */*",
      "accept-language": "ja,en-US;q=0.9,en;q=0.8",
      "app-platform": "web",
      "app-version": String(options.appVersion || "1.0.0"),
      origin: "https://www.stationhead.com",
      referer: "https://www.stationhead.com/",
      "sth-device-uid": String(session.device_uid),
      authorization: bearer(session.auth_token)
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    throw new Error(`Stationhead profile request failed for ${normalized}: ${response.status}`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(`Stationhead profile JSON failed for ${normalized}: ${String(error?.message || error)}`);
  }
  return followerProfileFromPayload(payload, normalized);
}
var PROFILE_BASE, JST_OFFSET_MS, DEFAULT_TIMEOUT_MS2, FOLLOWERS_READ_MODEL_KEY, FOLLOWERS_READ_MODEL_CADENCE_SECONDS, JSON_HEADERS, STATIONHEAD_DAILY_FOLLOWER_HANDLES;
var init_stationhead_daily_followers = __esm({
  "src/stationhead-daily-followers.js"() {
    init_pages_response_r2();
    init_stationhead_follower_membership();
    PROFILE_BASE = "https://production1.stationhead.com/account/handle/";
    JST_OFFSET_MS = 9 * 60 * 6e4;
    DEFAULT_TIMEOUT_MS2 = 8e3;
    FOLLOWERS_READ_MODEL_KEY = "followers";
    FOLLOWERS_READ_MODEL_CADENCE_SECONDS = 24 * 60 * 60;
    JSON_HEADERS = Object.freeze({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
    });
    STATIONHEAD_DAILY_FOLLOWER_HANDLES = Object.freeze([
      "sakuramankai",
      "sakuramankai2",
      "sakurazaka46jp",
      "nogizaka46smej"
    ]);
    __name(nonNegativeInteger2, "nonNegativeInteger");
    __name(positiveInteger9, "positiveInteger");
    __name(normalizedHandle3, "normalizedHandle");
    __name(fixedHandleIndex, "fixedHandleIndex");
    __name(orderedHandles, "orderedHandles");
    __name(followerMembership, "followerMembership");
    __name(followerMemberships, "followerMemberships");
    __name(findAccount, "findAccount");
    __name(fallbackAccount, "fallbackAccount");
    __name(validDateKey, "validDateKey");
    __name(offsetDateKey, "offsetDateKey");
    __name(normalizedFollowerRow, "normalizedFollowerRow");
    __name(normalizeFollowerRows, "normalizeFollowerRows");
    __name(followerSummary, "followerSummary");
    __name(loadFollowerModel, "loadFollowerModel");
    __name(publishFollowerReadModel, "publishFollowerReadModel");
    __name(bearer, "bearer");
    __name(jstDateKey, "jstDateKey");
    __name(followerProfileFromPayload, "followerProfileFromPayload");
    __name(fetchStationheadFollowerProfile, "fetchStationheadFollowerProfile");
  }
});

// src/stationhead-follower-target.js
function normalizedHandle4(value) {
  return String(value || "").trim().toLowerCase();
}
async function registerStationheadFollowerTarget(env, snapshot, observedAt, sourceMaskValue) {
  const handle = normalizedHandle4(snapshot?.host_handle);
  const sourceMask = Math.max(0, Math.trunc(Number(sourceMaskValue) || 0));
  if (snapshot?.is_broadcasting !== 1 || !handle || sourceMask <= 0) return false;
  if (typeof env?.OTHER_DB?.prepare !== "function") return false;
  const result = await env.OTHER_DB.prepare(`INSERT INTO sh_stationhead_follower_targets(
      handle,source_mask,first_seen_at,live_confirmed_at
    ) VALUES(?,?,?,?)
    ON CONFLICT(handle) DO UPDATE SET
      source_mask=(sh_stationhead_follower_targets.source_mask | excluded.source_mask),
      live_confirmed_at=COALESCE(sh_stationhead_follower_targets.live_confirmed_at,excluded.live_confirmed_at)
    WHERE (sh_stationhead_follower_targets.source_mask & excluded.source_mask)=0
       OR sh_stationhead_follower_targets.live_confirmed_at IS NULL`).bind(handle, sourceMask, observedAt, observedAt).run();
  return Number(result?.meta?.changes || 0) > 0;
}
var init_stationhead_follower_target = __esm({
  "src/stationhead-follower-target.js"() {
    __name(normalizedHandle4, "normalizedHandle");
    __name(registerStationheadFollowerTarget, "registerStationheadFollowerTarget");
  }
});

// src/stationhead-initial-followers.js
async function collectInitialStationheadFollowers(env, handleValue, observedAt, options = {}) {
  const handle = String(handleValue || "").trim().toLowerCase();
  if (!handle || !env?.PAGES_RESPONSE_R2?.get || !env?.OTHER_DB?.prepare) return false;
  const object = await env.PAGES_RESPONSE_R2.get(pagesR2ResponseKey("followers"));
  const model = object ? await object.json() : null;
  if (model?.rows?.some((row) => Object.hasOwn(row, handle) && Number.isInteger(row[handle]) && row[handle] >= 0)) return false;
  let session = options.session;
  if (!session) {
    const hot = await env.PAGES_RESPONSE_R2.get(requireStationheadSourceProfile("ohisama").collectorStateHotKey);
    const state = hot ? await hot.json() : null;
    session = { auth_token: state?.authToken, device_uid: state?.deviceUid };
  }
  const profile = await (options.fetchProfile || fetchStationheadFollowerProfile)(handle, {
    session,
    fetchFn: options.fetchFn,
    appVersion: env.SH_APP_VERSION
  });
  await publishFollowerReadModel(
    env.PAGES_RESPONSE_R2,
    jstDateKey(observedAt),
    [handle],
    { [handle]: profile.followers },
    observedAt,
    model?.failures || [],
    { [handle]: options.sourceMask || STATIONHEAD_FOLLOWER_SOURCE.ohisama }
  );
  return true;
}
async function registerBuddiesInitialFollowerTarget(env, snapshot, observedAt, session) {
  const handle = String(snapshot?.host_handle || "").trim().toLowerCase();
  if (snapshot?.is_broadcasting !== 1 || !handle || !env?.PAGES_RESPONSE_R2) return false;
  const targetAdded = await registerStationheadFollowerTarget(
    env,
    snapshot,
    observedAt,
    STATIONHEAD_FOLLOWER_SOURCE.buddies
  );
  const key = `stationhead/buddies/follower-initial/${encodeURIComponent(handle)}.json`;
  if (await env.PAGES_RESPONSE_R2.get(key)) return targetAdded;
  await collectInitialStationheadFollowers(env, handle, observedAt, {
    session,
    sourceMask: STATIONHEAD_FOLLOWER_SOURCE.buddies
  });
  await env.PAGES_RESPONSE_R2.put(key, JSON.stringify({ observed_at: observedAt }));
  return targetAdded;
}
var init_stationhead_initial_followers = __esm({
  "src/stationhead-initial-followers.js"() {
    init_stationhead_source();
    init_pages_response_r2();
    init_stationhead_daily_followers();
    init_stationhead_follower_membership();
    init_stationhead_follower_target();
    __name(collectInitialStationheadFollowers, "collectInitialStationheadFollowers");
    __name(registerBuddiesInitialFollowerTarget, "registerBuddiesInitialFollowerTarget");
  }
});

// src/stationhead-source-runtime.js
function stationheadPlaybackCapture(sourceValue) {
  return normalizeStationheadSource(sourceValue) === "buddies" ? captureBuddiesPlayback : null;
}
function stationheadInitialFollowerRegistrar(sourceValue) {
  return normalizeStationheadSource(sourceValue) === "buddies" ? registerBuddiesInitialFollowerTarget : null;
}
var init_stationhead_source_runtime = __esm({
  "src/stationhead-source-runtime.js"() {
    init_stationhead_source();
    init_buddies_playback_state();
    init_stationhead_initial_followers();
    __name(stationheadPlaybackCapture, "stationheadPlaybackCapture");
    __name(stationheadInitialFollowerRegistrar, "stationheadInitialFollowerRegistrar");
  }
});

// src/collector-plan.js
function metadataRefreshDue(previousRunAt, observedAt, intervalMs2 = DEFAULT_METADATA_REFRESH_MS) {
  const previous = Number(previousRunAt || 0);
  const current = Number(observedAt || 0);
  const interval = Math.max(6e4, Number(intervalMs2) || DEFAULT_METADATA_REFRESH_MS);
  if (!Number.isFinite(current) || current <= 0) return false;
  if (!Number.isFinite(previous) || previous <= 0) return true;
  return Math.floor(previous / interval) !== Math.floor(current / interval);
}
function buildCollectionPlan({
  queue = null,
  queueResult = null,
  previousRunAt = 0,
  observedAt = Date.now(),
  metadataRefreshIntervalMs = DEFAULT_METADATA_REFRESH_MS,
  metadataRetry = false
} = {}) {
  const queueEnabled = Boolean(queue);
  const metadataDue = metadataRetry || metadataRefreshDue(
    previousRunAt,
    observedAt,
    metadataRefreshIntervalMs
  );
  return Object.freeze({
    snapshot: true,
    queue: queueEnabled,
    metadataDue,
    metadata: queueEnabled && (queueResult?.structure_changed === true || metadataDue),
    heartbeat: false
  });
}
var DEFAULT_METADATA_REFRESH_MS;
var init_collector_plan = __esm({
  "src/collector-plan.js"() {
    DEFAULT_METADATA_REFRESH_MS = 15 * 6e4;
    __name(metadataRefreshDue, "metadataRefreshDue");
    __name(buildCollectionPlan, "buildCollectionPlan");
  }
});

// src/collector-run-shared.js
function signalFrom2(value) {
  if (value && typeof value.aborted === "boolean") return value;
  return value?.__COLLECTION_ABORT_SIGNAL || null;
}
function collectionAbortError(signal, stage) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(`Collection aborted during ${stage}`);
  error.name = "AbortError";
  error.code = "COLLECTION_ABORTED";
  return error;
}
function throwIfCollectionAborted2(value, stage = "collection") {
  const signal = signalFrom2(value);
  if (signal?.aborted) throw collectionAbortError(signal, stage);
}
function wrapD1Statement(statement, signal, stage) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === RAW_D1_STATEMENT) return target;
      if (property === "bind") {
        return (...args) => wrapD1Statement(target.bind(...args), signal, stage);
      }
      const value = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      if (!["first", "run", "all", "raw"].includes(String(property))) return value.bind(target);
      return async (...args) => {
        throwIfCollectionAborted2(signal, stage);
        const result = await value.apply(target, args);
        throwIfCollectionAborted2(signal, stage);
        return result;
      };
    }
  });
}
function withAbortableD1(db, signal, stage = "d1") {
  if (!db || !signal) return db;
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") {
        return (sql) => {
          throwIfCollectionAborted2(signal, stage);
          return wrapD1Statement(target.prepare(sql), signal, stage);
        };
      }
      if (property === "batch") {
        return async (statements) => {
          throwIfCollectionAborted2(signal, stage);
          const result = await target.batch(
            (statements || []).map((statement) => statement?.[RAW_D1_STATEMENT] || statement)
          );
          throwIfCollectionAborted2(signal, stage);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
function withCollectionSignal(env, signal = signalFrom2(env)) {
  if (!signal) return env;
  const db = withAbortableD1(env?.DB, signal, "stationhead-buddies");
  const activeEnv = Object.create(env || null);
  Object.defineProperties(activeEnv, {
    __COLLECTION_ABORT_SIGNAL: {
      value: signal,
      enumerable: false
    },
    DB: {
      value: db,
      enumerable: false
    }
  });
  return activeEnv;
}
function preparedCollectionPayload(prepared2, state, config2, previousRunAt, observedAt, metadataRetry, planKey = "initialPlan") {
  const snapshot = prepared2?.snapshot;
  const queue = prepared2?.queue ?? null;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new Error("prepared collection snapshot is missing");
  }
  if (queue !== null && (typeof queue !== "object" || Array.isArray(queue))) {
    throw new Error("prepared collection queue is invalid");
  }
  state.channelId = snapshot.channel_id;
  state.stationId = snapshot.station_id;
  return {
    snapshot,
    queue,
    [planKey]: buildCollectionPlan({
      queue,
      previousRunAt,
      observedAt,
      metadataRefreshIntervalMs: config2.metadataRefreshIntervalMs,
      metadataRetry
    })
  };
}
var RAW_D1_STATEMENT;
var init_collector_run_shared = __esm({
  "src/collector-run-shared.js"() {
    init_collector_plan();
    RAW_D1_STATEMENT = /* @__PURE__ */ Symbol("collector-raw-d1-statement");
    __name(signalFrom2, "signalFrom");
    __name(collectionAbortError, "collectionAbortError");
    __name(throwIfCollectionAborted2, "throwIfCollectionAborted");
    __name(wrapD1Statement, "wrapD1Statement");
    __name(withAbortableD1, "withAbortableD1");
    __name(withCollectionSignal, "withCollectionSignal");
    __name(preparedCollectionPayload, "preparedCollectionPayload");
  }
});

// src/prepared-collector-runner.js
function preparedCollectorFinalizeState(result) {
  return result?.[PREPARED_COLLECTOR_FINALIZE] || null;
}
function preparedCollectorFactStage(result) {
  return result?.[PREPARED_COLLECTOR_FACT] || null;
}
function collectionObservedAt(env, fallback) {
  const value = Number(env?.__shCollectionObservedAt);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : fallback;
}
function activeCollectorEnv(env) {
  const active = withCollectionSignal(env);
  if (!enabled(active?.COLLECTOR_INLINE_PIPELINE_ENABLED)) return active;
  const scoped = Object.create(active || null);
  Object.defineProperties(scoped, {
    PERSIST_QUEUE: { value: null, enumerable: false, configurable: true },
    INGEST_FINALIZE_QUEUE: { value: null, enumerable: false, configurable: true }
  });
  return scoped;
}
function finalizeState(state, observedAt, lastSuccessAt, checkpointDue = true) {
  return {
    authToken: state.authToken,
    deviceUid: state.deviceUid,
    tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken) || null,
    lastRunAt: observedAt,
    lastSuccessAt,
    lastError: null,
    channelId: state.channelId,
    stationId: state.stationId,
    persistCredentials: state.persistCredentials !== false,
    clearFailureOnSuccess: state.clearFailureOnSuccess === true,
    checkpointDue
  };
}
function minuteAt(observedAt) {
  return Math.floor(Number(observedAt) / 6e4) * 6e4;
}
function fiveMinuteBucket2(observedAt) {
  const minute = minuteAt(observedAt);
  return Number.isFinite(minute) ? Math.floor(minute / MINUTE_FACT_INTERVAL_MS) * MINUTE_FACT_INTERVAL_MS : null;
}
function minuteFactDue(observedAt, previousRunAt = null) {
  const currentBucket = fiveMinuteBucket2(observedAt);
  if (currentBucket == null) return false;
  const previous = Number(previousRunAt);
  if (!Number.isFinite(previous) || previous <= 0) return true;
  return fiveMinuteBucket2(previous) !== currentBucket;
}
function estimateD1RowsWritten({
  snapshotResult,
  queueResult,
  playbackResult,
  materializationStateWritten,
  minuteFactJob,
  checkpointDue
}) {
  return (snapshotResult?.inserted === true ? 2 : 0) + Number(queueResult?.queue_items_written || 0) + Number(queueResult?.like_observations_written || 0) * 2 + Number(queueResult?.reachability_checkpoint_written === true) + Number(queueResult?.structure_changed === true || queueResult?.likes_changed === true) + Number(playbackResult?.d1_rows_written || 0) + Number(materializationStateWritten === true) + Number(minuteFactJob?.outbox_rows_written || 0) + Number(minuteFactJob?.outbox_rows_deleted || 0) + Number(checkpointDue === true);
}
async function collectPreparedOnce(env, source = "raw-collection-queue") {
  const observedAt = Date.now();
  let stage = "collector_start";
  let state = null;
  let previousRunAt = 0;
  const activeEnv = activeCollectorEnv(env);
  try {
    if (!activeEnv?.DB) throw new Error("DB binding is missing");
    if (!activeEnv.__shAuthState || !activeEnv.__shPreparedCollection) {
      throw new Error("prepared collector context is missing");
    }
    const config2 = configFromEnv(activeEnv);
    throwIfCollectionAborted2(activeEnv, stage);
    stage = "sh_auth";
    state = collectorStateFromAuthState(activeEnv.__shAuthState, activeEnv);
    previousRunAt = Number(state.lastRunAt || 0);
    const previousChannelId = Number(state.channelId || 0) || null;
    const previousStationId = Number(state.stationId || 0) || null;
    const metadataRetry = Boolean(state.lastError);
    state.lastRunAt = observedAt;
    state.lastError = null;
    stage = "sh_channel_payload";
    const { snapshot, queue, plan } = preparedCollectionPayload(
      activeEnv.__shPreparedCollection,
      state,
      config2,
      previousRunAt,
      observedAt,
      metadataRetry,
      "plan"
    );
    const playbackCapture = stationheadPlaybackCapture(config2.channelAlias);
    const r2PlaybackMode = stationheadPlaybackEnabled(activeEnv) && Boolean(playbackCapture);
    let snapshotResult = null;
    if (plan.snapshot) {
      stage = "d1_write_snapshot";
      snapshotResult = await ingest(activeEnv, "snapshot", snapshot, observedAt, { returnDetails: true });
    }
    let queueResult = null;
    let playbackResult = null;
    let metadataPlanned = false;
    let materializationStateWritten = false;
    if (plan.queue) {
      if (r2PlaybackMode) {
        stage = "r2_playback_capture";
        playbackResult = await playbackCapture(activeEnv, queue, observedAt);
      } else {
        stage = "d1_write_queue";
        queueResult = await ingest(activeEnv, "queue", queue, observedAt, {
          metadataRequested: plan.metadataDue
        });
        metadataPlanned = !activeEnv?.PERSIST_QUEUE?.send && (plan.metadataDue || queueResult?.structure_changed === true);
        if (!activeEnv?.PERSIST_QUEUE?.send && queueResult?.structure_changed === true) {
          stage = "d1_write_queue_materialization";
          materializationStateWritten = await recordQueueMaterialization(
            activeEnv.DB,
            queue,
            null,
            observedAt
          );
        }
      }
    }
    const commentResult = NO_PLANNED_COMMENTS_RESULT;
    const factObservedAt = collectionObservedAt(activeEnv, observedAt);
    const factDue = minuteFactDue(factObservedAt, previousRunAt);
    const lastSuccessAt = Date.now();
    const checkpointDue = state.persistCredentials !== false || state.clearFailureOnSuccess === true || previousChannelId !== (Number(state.channelId || 0) || null) || previousStationId !== (Number(state.stationId || 0) || null) || observedAt - previousRunAt >= COLLECTOR_STATE_CHECKPOINT_MS2;
    const deferredState = finalizeState(state, observedAt, lastSuccessAt, checkpointDue);
    let minuteFactJob = null;
    let factStage = null;
    if (factDue) {
      const factSnapshot = minuteFactSnapshot(snapshot);
      const factQueue = minuteFactQueue(queue);
      const factQueueReadModel = {
        station_id: factQueue?.station_id ?? state.stationId,
        queue_id: factQueue?.queue_id ?? null,
        start_time: factQueue?.start_time ?? null,
        is_paused: factQueue?.is_paused ?? null
      };
      if (factQueue === null) factQueueReadModel.value = null;
      const factOptions = {
        enrichTrackMetadata: metadataPlanned,
        collectComments: false,
        readModelPresentationOnly: true,
        readModel: {
          channel: {
            channel_id: state.channelId,
            observed_at: factObservedAt,
            presentation: readModelPresentation(snapshot)
          },
          queue: factQueueReadModel,
          collector: {
            collector_id: config2.collectorId,
            last_run_at: factObservedAt,
            last_success_at: factObservedAt,
            last_error_present: false,
            updated_at: factObservedAt
          }
        }
      };
      if (activeEnv?.INGEST_FINALIZE_QUEUE?.send) {
        factStage = {
          observedAt: factObservedAt,
          snapshot: factSnapshot,
          queue: factQueue,
          comments: commentResult,
          options: factOptions,
          collectorState: deferredState,
          auth: activeEnv.__shAuthState || {}
        };
        minuteFactJob = {
          enqueued: false,
          outbox_pending: false,
          minute_at: minuteAt(factObservedAt)
        };
      } else {
        stage = "minute_fact_handoff";
        minuteFactJob = await handoffMinuteFactJob2(activeEnv, {
          observedAt: factObservedAt,
          snapshot: factSnapshot,
          queue: factQueue,
          comments: commentResult
        }, factOptions);
      }
    }
    if (!activeEnv?.INGEST_FINALIZE_QUEUE?.send) {
      stage = "d1_write_collector_state";
      throwIfCollectionAborted2(activeEnv, stage);
      await saveCollectorStateAndClearFailure(activeEnv, state, {
        lastRunAt: observedAt,
        lastSuccessAt,
        lastError: null,
        tokenExpiresAt: deferredState.tokenExpiresAt
      });
    }
    const d1RowsWrittenEstimate = estimateD1RowsWritten({
      snapshotResult,
      queueResult,
      playbackResult,
      materializationStateWritten,
      minuteFactJob,
      checkpointDue: !factStage && checkpointDue
    });
    const summary = {
      ok: true,
      source,
      observed_at: observedAt,
      channel_alias: config2.channelAlias,
      channel_id: state.channelId,
      station_id: state.stationId,
      comments_saved: commentResult.commentsSaved,
      comments_degraded: commentResult.degraded,
      comments_error_stage: commentResult.errorStage,
      comments_deferred: false,
      queue_tracks: queue?.tracks?.length || 0,
      queue_inspected: Boolean(queueResult?.queue_inspected),
      queue_structure_changed: Boolean(queueResult?.structure_changed),
      queue_likes_changed: Boolean(queueResult?.likes_changed),
      queue_items_written: Number(queueResult?.queue_items_written || 0),
      like_observations_written: Number(queueResult?.like_observations_written || 0),
      playback_transitions_written: Number(playbackResult?.transitions_written || 0),
      playback_like_changes_written: Number(playbackResult?.like_changes_written || 0),
      playback_state_saved: playbackResult?.state_saved === true,
      playback_capture_skipped: playbackResult?.skipped === true,
      snapshot_inserted: snapshotResult?.inserted === true,
      snapshot_skipped: snapshotResult?.skipped === true,
      materialization_state_written: materializationStateWritten,
      d1_rows_written_estimate: d1RowsWrittenEstimate,
      queue_send_attempts: Number(minuteFactJob?.queue_send_attempts || 0),
      queue_send_ms: Number(minuteFactJob?.queue_send_ms || 0),
      outbox_rows_written: Number(minuteFactJob?.outbox_rows_written || 0),
      outbox_rows_deleted: Number(minuteFactJob?.outbox_rows_deleted || 0),
      outbox_rows_quarantined: Number(minuteFactJob?.outbox_rows_quarantined || 0),
      outbox_backoff_ms: Number(minuteFactJob?.outbox_backoff_ms || 0),
      pending_flushed: Number(minuteFactJob?.pending_flushed || 0),
      metadata_saved: 0,
      metadata_deferred: Boolean(queue) && !r2PlaybackMode,
      metadata_delegated: Boolean(metadataPlanned),
      minute_fact_due: factDue,
      minute_fact_observed_at: factDue ? factObservedAt : null,
      minute_fact_job_enqueued: Boolean(minuteFactJob?.enqueued),
      minute_fact_outbox_pending: Boolean(minuteFactJob?.outbox_pending),
      minute_fact_job_minute_at: minuteFactJob?.minute_at ?? null,
      minute_fact_stage_deferred: Boolean(factStage),
      heartbeat_written: false,
      token_expires_at: state.tokenExpiresAt || null,
      finalize_deferred: Boolean(factStage)
    };
    Object.defineProperty(summary, PREPARED_COLLECTOR_FINALIZE, { value: deferredState });
    if (factStage) Object.defineProperty(summary, PREPARED_COLLECTOR_FACT, { value: factStage });
    return summary;
  } catch (error) {
    const failure = asCollectorFailure(error, stage, Date.now());
    if (state) {
      await saveCollectorState(activeEnv, state, {
        lastRunAt: stage === "minute_fact_handoff" ? previousRunAt : observedAt,
        lastError: failure.message.slice(0, 2e3),
        tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken)
      }).catch(() => {
      });
    }
    throw failure;
  }
}
var PREPARED_COLLECTOR_FINALIZE, PREPARED_COLLECTOR_FACT, COLLECTOR_STATE_CHECKPOINT_MS2, MINUTE_FACT_INTERVAL_MS, NO_PLANNED_COMMENTS_RESULT;
var init_prepared_collector_runner = __esm({
  "src/prepared-collector-runner.js"() {
    init_collector_failure();
    init_collector_config();
    init_collector_ingest();
    init_collector_minute_fact_handoff();
    init_collector_payload();
    init_collector_state();
    init_queue_materialization();
    init_shared();
    init_stationhead_playback_config();
    init_stationhead_source_runtime();
    init_shared_utils();
    init_collector_run_shared();
    PREPARED_COLLECTOR_FINALIZE = /* @__PURE__ */ Symbol("prepared-collector-finalize");
    PREPARED_COLLECTOR_FACT = /* @__PURE__ */ Symbol("prepared-collector-fact");
    COLLECTOR_STATE_CHECKPOINT_MS2 = 20 * 6e4;
    MINUTE_FACT_INTERVAL_MS = 5 * 6e4;
    NO_PLANNED_COMMENTS_RESULT = Object.freeze({
      commentsSaved: 0,
      commentTotal: null,
      commentTotalKnown: false,
      degraded: false,
      errorStage: null
    });
    __name(preparedCollectorFinalizeState, "preparedCollectorFinalizeState");
    __name(preparedCollectorFactStage, "preparedCollectorFactStage");
    __name(collectionObservedAt, "collectionObservedAt");
    __name(activeCollectorEnv, "activeCollectorEnv");
    __name(finalizeState, "finalizeState");
    __name(minuteAt, "minuteAt");
    __name(fiveMinuteBucket2, "fiveMinuteBucket");
    __name(minuteFactDue, "minuteFactDue");
    __name(estimateD1RowsWritten, "estimateD1RowsWritten");
    __name(collectPreparedOnce, "collectPreparedOnce");
  }
});

// src/ingest-fact-stage.js
function validateFactTask(body) {
  const fact = objectValue(body?.fact);
  if (body?.message_type !== "stationhead-ingest-fact" || integer(body?.message_version) !== 1 || !fact || !objectValue(fact.snapshot) || !objectValue(fact.options) || !objectValue(fact.collectorState)) {
    throw new Error("unsupported ingest fact task");
  }
  if (integer(fact.observedAt) == null || integer(fact.snapshot.channel_id) == null) {
    throw new Error("ingest fact identity is invalid");
  }
  return fact;
}
function readModelEnvelope(fact, body) {
  const compact2 = objectValue(body?.read_model) || objectValue(fact.options?.readModel);
  if (!compact2) throw new Error("minute fact read model is missing");
  const observedAt = integer(fact.observedAt) ?? integer(body?.payload?.observedAt) ?? Date.now();
  const channelId = integer(fact.snapshot?.channel_id) ?? integer(body?.channel_id);
  const compactChannel = objectValue(compact2.channel) || {};
  const compactQueue = objectValue(compact2.queue);
  const compactCollector = objectValue(compact2.collector) || {};
  compactChannel.observed_at = observedAt;
  if (compactQueue && !Object.hasOwn(compactQueue, "value")) {
    compactQueue.value = body?.payload?.queue ?? fact.queue ?? null;
  }
  compactCollector.last_run_at = observedAt;
  compactCollector.last_success_at = observedAt;
  compactCollector.updated_at = observedAt;
  compact2.channel = compactChannel;
  compact2.queue = compactQueue;
  compact2.collector = compactCollector;
  return {
    message_type: "stationhead-read-model",
    message_version: 1,
    observed_at: observedAt,
    job_id: `read-model:${channelId}:${observedAt}`,
    read_model: compact2
  };
}
function activeFactEnv(env, fact, capture) {
  const active = Object.create(env || null);
  const minuteFactQueue2 = env?.MINUTE_FACT_QUEUE;
  Object.defineProperty(active, "MINUTE_FACT_QUEUE", {
    enumerable: false,
    value: minuteFactQueue2?.send ? {
      send(body, options) {
        const sourceBody = minuteFactQueueSourceMessage(body);
        if (sourceBody && typeof sourceBody === "object") {
          capture.envelope = readModelEnvelope(fact, sourceBody);
        }
        return minuteFactQueue2.send(body, options);
      }
    } : minuteFactQueue2
  });
  return active;
}
async function recoverReadModelEnvelope(env, fact, minuteAt2) {
  const channelId = integer(fact.snapshot?.channel_id);
  const jobId = `minute-fact:${channelId}:${integer(minuteAt2)}`;
  try {
    const row = await env.DB.prepare(`SELECT payload_json
      FROM sh_minute_fact_outbox
      WHERE job_id=? AND status='pending'
      LIMIT 1`).bind(jobId).first();
    if (row?.payload_json) return readModelEnvelope(fact, JSON.parse(String(row.payload_json)));
  } catch (error) {
    console.warn(JSON.stringify({
      event: "current_read_model_outbox_reuse_failed",
      job_id: jobId,
      error: String(error?.message || error).slice(0, 500)
    }));
  }
  return readModelEnvelope(fact, {
    channel_id: channelId,
    payload: {
      observedAt: fact.observedAt,
      snapshot: fact.snapshot,
      queue: fact.queue ?? null
    },
    read_model: fact.options.readModel
  });
}
async function enqueueFinalize(env, fact, envelope, dependencies = {}) {
  const send = dependencies.sendFinalize || ((message) => env.INGEST_FINALIZE_QUEUE.send(message, { contentType: "json" }));
  if (!dependencies.sendFinalize && !env?.INGEST_FINALIZE_QUEUE?.send) {
    throw new Error("INGEST_FINALIZE_QUEUE binding is missing");
  }
  await send({
    message_type: "stationhead-ingest-finalize",
    message_version: 1,
    observed_at: integer(fact.observedAt),
    channel_id: integer(fact.snapshot?.channel_id),
    collector_state: fact.collectorState,
    read_model: envelope
  });
}
async function enqueueDelivery(env, fact, minuteFact, dependencies = {}) {
  const send = dependencies.sendDelivery || ((message) => env.INGEST_FINALIZE_QUEUE.send(message, { contentType: "json" }));
  if (!dependencies.sendDelivery && !env?.INGEST_FINALIZE_QUEUE?.send) {
    throw new Error("INGEST_FINALIZE_QUEUE binding is missing");
  }
  await send({
    message_type: "stationhead-ingest-fact-deliver",
    message_version: 1,
    observed_at: integer(fact.observedAt),
    channel_id: integer(fact.snapshot?.channel_id),
    collector_state: fact.collectorState,
    minute_fact: minuteFact
  });
}
async function processIngestFactTask(env, body, dependencies = {}) {
  const fact = validateFactTask(body);
  if (env?.INGEST_FINALIZE_QUEUE?.send && dependencies.inline !== true) {
    const stage = dependencies.stageMinuteFactOutboxJob || stageMinuteFactOutboxJob;
    const staged = await stage(env, {
      observedAt: fact.observedAt,
      snapshot: fact.snapshot,
      queue: fact.queue ?? null
    }, fact.options);
    await enqueueDelivery(env, fact, staged.message, dependencies);
    return {
      event: "ingest_fact_staged",
      observed_at: integer(fact.observedAt),
      channel_id: integer(fact.snapshot.channel_id),
      minute_at: integer(staged.minute_at),
      minute_fact_job_enqueued: false,
      minute_fact_outbox_pending: true,
      delivery_deferred: true
    };
  }
  const capture = { envelope: null };
  const active = activeFactEnv(env, fact, capture);
  const handoff = dependencies.handoffMinuteFactJob || handoffMinuteFactJob;
  const minuteFactJob = await handoff(active, {
    observedAt: fact.observedAt,
    snapshot: fact.snapshot,
    queue: fact.queue ?? null
  }, fact.options);
  const minuteAt2 = integer(minuteFactJob?.minute_at);
  const envelope = capture.envelope || await recoverReadModelEnvelope(env, fact, minuteAt2);
  await enqueueFinalize(env, fact, envelope, dependencies);
  return {
    event: "ingest_fact_completed",
    observed_at: integer(fact.observedAt),
    channel_id: integer(fact.snapshot.channel_id),
    minute_at: minuteAt2,
    minute_fact_job_enqueued: Boolean(minuteFactJob?.enqueued),
    minute_fact_outbox_pending: Boolean(minuteFactJob?.outbox_pending)
  };
}
var init_ingest_fact_stage = __esm({
  "src/ingest-fact-stage.js"() {
    init_minute_facts_queue();
    init_shared_utils();
    __name(validateFactTask, "validateFactTask");
    __name(readModelEnvelope, "readModelEnvelope");
    __name(activeFactEnv, "activeFactEnv");
    __name(recoverReadModelEnvelope, "recoverReadModelEnvelope");
    __name(enqueueFinalize, "enqueueFinalize");
    __name(enqueueDelivery, "enqueueDelivery");
    __name(processIngestFactTask, "processIngestFactTask");
  }
});

// src/ingest-prepared-channel.js
var ingest_prepared_channel_exports = {};
__export(ingest_prepared_channel_exports, {
  ingestPreparedRawCollection: () => ingestPreparedRawCollection,
  processIngestFactTask: () => processIngestFactTask
});
function preparedCollection(message) {
  if (message?.message_type !== "stationhead-raw-channel" || integer(message?.message_version) !== 3) {
    throw new Error("unsupported prepared raw collection message");
  }
  const snapshot = objectValue(message.snapshot);
  const queue = message.queue == null ? null : objectValue(message.queue);
  const channelId = integer(snapshot?.channel_id);
  const stationId = integer(snapshot?.station_id);
  if (!snapshot || channelId == null || stationId == null) {
    throw new Error("invalid prepared raw collection snapshot");
  }
  if (message.queue != null && !queue) throw new Error("invalid prepared raw collection queue");
  if (queue && !Array.isArray(queue.tracks)) {
    throw new Error("invalid prepared raw collection queue tracks");
  }
  const queueStationId = integer(queue?.station_id);
  if (queueStationId != null && queueStationId !== stationId) {
    throw new Error("prepared raw collection station identity does not match");
  }
  const expectedAlias = String(message.channel_alias || "").trim().toLowerCase();
  const snapshotAlias = String(snapshot.channel_alias || "").trim().toLowerCase();
  if (expectedAlias && snapshotAlias !== expectedAlias) {
    throw new Error("prepared raw collection channel alias does not match");
  }
  return { snapshot, queue };
}
function trustedMinuteFactQueueMessage(body) {
  const payload = objectValue(body?.payload);
  const channelId = integer(body?.channel_id);
  const minuteAt2 = integer(body?.minute_at);
  if (body?.message_type !== "minute-fact-job" || integer(body?.message_version) !== 1 || !payload || channelId == null || minuteAt2 == null || integer(payload?.snapshot?.channel_id) !== channelId) {
    throw new Error("invalid trusted minute fact queue message");
  }
  return { payload, channel_id: channelId };
}
function readModelEnvelopeForMinuteFact(rawMessage2, body, trusted = false) {
  const parsed = trusted ? trustedMinuteFactQueueMessage(body) : parseMinuteFactQueueMessage(body);
  const compact2 = objectValue(body?.read_model);
  if (!compact2) throw new Error("minute fact read model is missing");
  const observedAt = integer(rawMessage2?.observed_at) ?? integer(parsed.payload?.observedAt) ?? Date.now();
  const compactChannel = objectValue(compact2.channel) || {};
  const compactQueue = objectValue(compact2.queue);
  const compactCollector = objectValue(compact2.collector) || {};
  let readModel;
  if (trusted) {
    compactChannel.observed_at = observedAt;
    if (compactQueue && !Object.hasOwn(compactQueue, "value")) {
      compactQueue.value = parsed.payload.queue ?? null;
    }
    compactCollector.last_run_at = observedAt;
    compactCollector.last_success_at = observedAt;
    compactCollector.updated_at = observedAt;
    compact2.channel = compactChannel;
    compact2.queue = compactQueue;
    compact2.collector = compactCollector;
    readModel = compact2;
  } else {
    const queue = compactQueue && !Object.hasOwn(compactQueue, "value") ? { ...compactQueue, value: parsed.payload.queue ?? null } : compactQueue;
    readModel = {
      ...compact2,
      channel: { ...compactChannel, observed_at: observedAt },
      queue,
      collector: {
        ...compactCollector,
        last_run_at: observedAt,
        last_success_at: observedAt,
        updated_at: observedAt
      }
    };
  }
  return {
    message_type: "stationhead-read-model",
    message_version: 1,
    observed_at: observedAt,
    job_id: `read-model:${parsed.channel_id}:${observedAt}`,
    read_model: readModel
  };
}
function activeIngestEnv(env, message, collection, capture) {
  const active = Object.create(env || null);
  const destinationQueue = env?.MINUTE_FACT_QUEUE;
  Object.defineProperties(active, {
    __shAuthState: { value: message.auth || {}, enumerable: false },
    __shPersistCollectorCredentials: { value: message.persist_credentials !== false, enumerable: false },
    __shCollectionObservedAt: { value: integer(message.observed_at), enumerable: false },
    __shPreparedCollection: {
      value: { snapshot: collection.snapshot, queue: collection.queue },
      enumerable: false
    },
    CHAT_LIMIT: { value: 0, enumerable: true },
    MINUTE_FACT_QUEUE: {
      enumerable: false,
      value: destinationQueue?.send ? {
        send(body, options) {
          if (body && typeof body === "object") {
            const sourceBody = minuteFactQueueSourceMessage(body);
            const envelope = readModelEnvelopeForMinuteFact(message, sourceBody, true);
            capture.channelId = integer(sourceBody.channel_id);
            capture.minuteAt = integer(sourceBody.minute_at);
            capture.envelope = envelope;
          }
          return destinationQueue.send(body, options);
        }
      } : destinationQueue
    }
  });
  return active;
}
function capturedReadModelEnvelope(result, capture) {
  const channelId = integer(result?.channel_id);
  const minuteAt2 = integer(result?.minute_fact_job_minute_at);
  if (channelId == null || minuteAt2 == null) return null;
  return capture?.channelId === channelId && capture?.minuteAt === minuteAt2 && capture?.envelope ? capture.envelope : null;
}
function fallbackReadModelEnvelope(env, message, collection) {
  const observedAt = Number(message.observed_at);
  const snapshot = collection.snapshot;
  const queue = minuteFactQueue(collection.queue);
  const channelId = integer(snapshot.channel_id);
  const stationId = integer(snapshot.station_id);
  const collectorId = env.COLLECTOR_ID || "cloudflare-worker";
  return {
    message_type: "stationhead-read-model",
    message_version: 1,
    observed_at: observedAt,
    job_id: `read-model:${channelId}:${observedAt}`,
    read_model: {
      channel: {
        channel_id: channelId,
        observed_at: observedAt,
        presentation: readModelPresentation(snapshot)
      },
      queue: {
        station_id: queue?.station_id ?? stationId,
        queue_id: queue?.queue_id ?? null,
        start_time: queue?.start_time ?? null,
        is_paused: queue?.is_paused ?? null,
        value: queue
      },
      collector: {
        collector_id: collectorId,
        last_run_at: observedAt,
        last_success_at: observedAt,
        last_error_present: false,
        updated_at: observedAt
      }
    }
  };
}
async function recoverCurrentReadModelEnvelope(env, message, collection, result) {
  const channelId = integer(result?.channel_id);
  const minuteAt2 = integer(result?.minute_fact_job_minute_at);
  if (channelId == null || minuteAt2 == null) return fallbackReadModelEnvelope(env, message, collection);
  const jobId = `minute-fact:${channelId}:${minuteAt2}`;
  try {
    const row = await env.DB.prepare(`SELECT payload_json
      FROM sh_minute_fact_outbox
      WHERE job_id=? AND status='pending'
      LIMIT 1`).bind(jobId).first();
    if (row?.payload_json) {
      return readModelEnvelopeForMinuteFact(message, JSON.parse(String(row.payload_json)));
    }
  } catch (error) {
    console.warn(JSON.stringify({
      event: "current_read_model_outbox_reuse_failed",
      job_id: jobId,
      error: String(error?.message || error).slice(0, 500)
    }));
  }
  return fallbackReadModelEnvelope(env, message, collection);
}
async function enqueueFinalize2(env, identity2, collectorState2, envelope, dependencies = {}) {
  const send = dependencies.sendFinalize || ((body) => env.INGEST_FINALIZE_QUEUE.send(body, { contentType: "json" }));
  if (!dependencies.sendFinalize && !env?.INGEST_FINALIZE_QUEUE?.send) {
    throw new Error("INGEST_FINALIZE_QUEUE binding is missing");
  }
  await send({
    message_type: "stationhead-ingest-finalize",
    message_version: 1,
    observed_at: identity2.observed_at,
    channel_id: identity2.channel_id,
    collector_state: collectorState2,
    read_model: envelope
  });
}
async function finalizePreparedIngest(env, result, envelope) {
  if (enabled(env?.COLLECTOR_INLINE_PIPELINE_ENABLED)) return false;
  if (!env?.INGEST_FINALIZE_QUEUE?.send) {
    await env.READ_MODEL_QUEUE.send(envelope, { contentType: "json" });
    return false;
  }
  const collectorState2 = preparedCollectorFinalizeState(result);
  if (!collectorState2) throw new Error("prepared collector finalize state is missing");
  await enqueueFinalize2(env, {
    observed_at: result.observed_at,
    channel_id: result.channel_id
  }, collectorState2, envelope);
  return true;
}
async function ingestPreparedRawCollection(env, message) {
  const collection = preparedCollection(message);
  const capture = { channelId: null, minuteAt: null, envelope: null };
  const active = activeIngestEnv(env, message, collection, capture);
  const source = enabled(env?.COLLECTOR_INLINE_PIPELINE_ENABLED) ? "scheduled-inline" : "raw-collection-queue";
  const result = await collectPreparedOnce(active, source);
  const fact = preparedCollectorFactStage(result);
  if (fact) {
    await env.INGEST_FINALIZE_QUEUE.send({
      message_type: "stationhead-ingest-fact",
      message_version: 1,
      fact
    }, { contentType: "json" });
    return result;
  }
  const envelope = capturedReadModelEnvelope(result, capture) || await recoverCurrentReadModelEnvelope(env, message, collection, result);
  result.finalize_deferred = await finalizePreparedIngest(env, result, envelope);
  return result;
}
var init_ingest_prepared_channel = __esm({
  "src/ingest-prepared-channel.js"() {
    init_collector_payload();
    init_prepared_collector_runner();
    init_minute_facts_queue();
    init_shared_utils();
    init_ingest_fact_stage();
    __name(preparedCollection, "preparedCollection");
    __name(trustedMinuteFactQueueMessage, "trustedMinuteFactQueueMessage");
    __name(readModelEnvelopeForMinuteFact, "readModelEnvelopeForMinuteFact");
    __name(activeIngestEnv, "activeIngestEnv");
    __name(capturedReadModelEnvelope, "capturedReadModelEnvelope");
    __name(fallbackReadModelEnvelope, "fallbackReadModelEnvelope");
    __name(recoverCurrentReadModelEnvelope, "recoverCurrentReadModelEnvelope");
    __name(enqueueFinalize2, "enqueueFinalize");
    __name(finalizePreparedIngest, "finalizePreparedIngest");
    __name(ingestPreparedRawCollection, "ingestPreparedRawCollection");
  }
});

// src/collected-track-metadata.js
function text5(value, maximum = 2048) {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized.slice(0, maximum) : null;
}
function normalizeCollectedIsrc(value) {
  const normalized = String(value ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalized) ? normalized : null;
}
function identityKey(isrc, spotifyId) {
  if (isrc) return `isrc:${isrc}`;
  return spotifyId ? `spotify:${spotifyId}` : null;
}
function metadataKey(value) {
  return identityKey(
    normalizeCollectedIsrc(value?.isrc),
    text5(value?.spotify_id, 200)
  );
}
function mergeMetadata2(current, next) {
  if (!current) return next;
  return {
    isrc: current.isrc || next.isrc || null,
    spotify_id: current.spotify_id || next.spotify_id || null,
    title: current.title || next.title || null,
    artist: current.artist || next.artist || null,
    thumbnail_url: current.thumbnail_url || next.thumbnail_url || null
  };
}
function collectedMetadata(track, isrc, spotifyId) {
  const title = text5(track?.title, 500);
  const artist = text5(track?.artist, 500);
  const thumbnailUrl = text5(track?.thumbnail_url);
  if (!isrc && !spotifyId) return null;
  return {
    isrc,
    // Keep provider identity in the metadata sidecar even when ISRC and display
    // fields are already present. The compact operational queue stays ISRC-first,
    // but this lets the canonical dictionary/alias layer verify Stationhead's
    // provisional title/artist against Spotify once per new track.
    spotify_id: spotifyId,
    title,
    artist,
    thumbnail_url: thumbnailUrl
  };
}
function compactTrack(track, isrc, spotifyId) {
  const identifiableByProvider = Boolean(isrc || spotifyId);
  return {
    position: integer(track?.position),
    queue_track_id: integer(track?.queue_track_id),
    stationhead_track_id: integer(track?.stationhead_track_id),
    spotify_id: isrc ? null : spotifyId,
    isrc,
    duration_ms: integer(track?.duration_ms),
    bite_count: integer(track?.bite_count),
    ...!identifiableByProvider ? {
      title: text5(track?.title, 500),
      artist: text5(track?.artist, 500),
      display_title: text5(track?.display_title, 1e3),
      thumbnail_url: text5(track?.thumbnail_url)
    } : {}
  };
}
function structuralTrack(track) {
  return {
    position: track.position,
    queue_track_id: track.queue_track_id,
    stationhead_track_id: track.stationhead_track_id,
    spotify_id: track.spotify_id,
    isrc: track.isrc,
    duration_ms: track.duration_ms
  };
}
function compactCollectedQueue(queue) {
  if (!queue || !Array.isArray(queue.tracks)) return { queue, metadata: [] };
  const trackCount = queue.tracks.length;
  const metadataByKey = /* @__PURE__ */ new Map();
  const tracks = new Array(trackCount);
  const structuralTracks = new Array(trackCount);
  const likeValues = /* @__PURE__ */ new Map();
  let identifiableLikes = 0;
  let completeLikes = true;
  for (let index = 0; index < trackCount; index += 1) {
    const source = queue.tracks[index];
    const isrc = normalizeCollectedIsrc(source?.isrc);
    const spotifyId = text5(source?.spotify_id, 200);
    const key = identityKey(isrc, spotifyId);
    const compact3 = compactTrack(source, isrc, spotifyId);
    tracks[index] = compact3;
    structuralTracks[index] = structuralTrack(compact3);
    if (key) {
      identifiableLikes += 1;
      if (compact3.bite_count == null) completeLikes = false;
      else likeValues.set(key, compact3.bite_count);
      const row = collectedMetadata(source, isrc, spotifyId);
      if (row) metadataByKey.set(key, mergeMetadata2(metadataByKey.get(key), row));
    }
  }
  const likePayload = new Array(likeValues.size);
  let likeIndex = 0;
  for (const [trackKey2, likeCount] of likeValues) {
    likePayload[likeIndex] = { track_key: trackKey2, like_count: likeCount };
    likeIndex += 1;
  }
  likePayload.sort((left, right) => left.track_key.localeCompare(right.track_key));
  const { tracks: _tracks, ...rest } = queue;
  const compact2 = { ...rest, tracks };
  const sourceStructural = queue[QUEUE_STRUCTURAL_PAYLOAD4] || {};
  Object.defineProperty(compact2, QUEUE_STRUCTURAL_PAYLOAD4, {
    value: {
      station_id: integer(sourceStructural.station_id ?? compact2.station_id),
      queue_id: integer(sourceStructural.queue_id ?? compact2.queue_id),
      start_time: integer(sourceStructural.start_time ?? compact2.start_time),
      is_paused: sourceStructural.is_paused ?? compact2.is_paused ?? null,
      tracks: structuralTracks
    }
  });
  Object.defineProperty(compact2.tracks, QUEUE_LIKE_ANALYSIS4, {
    value: {
      complete: identifiableLikes === 0 || completeLikes,
      payload: likePayload
    }
  });
  return { queue: compact2, metadata: [...metadataByKey.values()] };
}
function metadataForCollectedQueue(metadata, queue) {
  if (!Array.isArray(metadata) || !Array.isArray(queue?.tracks)) return [];
  const wanted = new Set(queue.tracks.map(metadataKey).filter(Boolean));
  return metadata.filter((row) => wanted.has(metadataKey(row)));
}
function attachCollectedTrackMetadata(queue, metadata) {
  if (!queue || !Array.isArray(queue.tracks) || !Array.isArray(metadata) || !metadata.length) return queue;
  const byKey = new Map(metadata.map((row) => [metadataKey(row), row]).filter(([key]) => key));
  return {
    ...queue,
    tracks: queue.tracks.map((track) => {
      const row = byKey.get(metadataKey(track));
      if (!row) return track;
      return {
        ...track,
        spotify_id: track.spotify_id || row.spotify_id || null,
        title: text5(row.title, 500),
        artist: text5(row.artist, 500),
        album_name: null,
        thumbnail_url: text5(row.thumbnail_url)
      };
    })
  };
}
function dictionaryStatement(db, row, observedAt) {
  return db.prepare(`INSERT INTO sh_track_dictionary(
      isrc,spotify_id,title,artist,thumbnail_url,
      metadata_source,metadata_fetched_at,updated_at
    ) VALUES(?,?,?,?,?,'stationhead_queue',?,?)
    ON CONFLICT(isrc) DO UPDATE SET
      spotify_id=COALESCE(sh_track_dictionary.spotify_id,excluded.spotify_id),
      title=COALESCE(sh_track_dictionary.title,excluded.title),
      artist=COALESCE(sh_track_dictionary.artist,excluded.artist),
      thumbnail_url=COALESCE(sh_track_dictionary.thumbnail_url,excluded.thumbnail_url),
      metadata_source=CASE
        WHEN sh_track_dictionary.metadata_source IN ('unknown','track_identity','stationhead_queue')
          AND (sh_track_dictionary.title IS NULL
            OR sh_track_dictionary.artist IS NULL
            OR sh_track_dictionary.thumbnail_url IS NULL)
        THEN excluded.metadata_source
        ELSE sh_track_dictionary.metadata_source
      END,
      metadata_fetched_at=MAX(sh_track_dictionary.metadata_fetched_at,excluded.metadata_fetched_at),
      updated_at=MAX(sh_track_dictionary.updated_at,excluded.updated_at)
    WHERE (sh_track_dictionary.spotify_id IS NULL AND excluded.spotify_id IS NOT NULL)
       OR (sh_track_dictionary.title IS NULL AND excluded.title IS NOT NULL)
       OR (sh_track_dictionary.artist IS NULL AND excluded.artist IS NOT NULL)
       OR (sh_track_dictionary.thumbnail_url IS NULL AND excluded.thumbnail_url IS NOT NULL)`).bind(
    row.isrc,
    row.spotify_id,
    row.title,
    row.artist,
    row.thumbnail_url,
    observedAt,
    observedAt
  );
}
async function persistCollectedTrackMetadata(db, metadata, observedAt = Date.now()) {
  if (!db?.prepare || !Array.isArray(metadata)) return { attempted: 0, changed: 0 };
  const rows = metadata.map((row) => ({
    isrc: normalizeCollectedIsrc(row?.isrc),
    spotify_id: text5(row?.spotify_id, 200),
    title: text5(row?.title, 500),
    artist: text5(row?.artist, 500),
    thumbnail_url: text5(row?.thumbnail_url)
  })).filter((row) => row.isrc && (row.spotify_id || row.title || row.artist || row.thumbnail_url));
  if (!rows.length) return { attempted: 0, changed: 0 };
  const statements = rows.map((row) => dictionaryStatement(db, row, integer(observedAt) ?? Date.now()));
  try {
    const results = typeof db.batch === "function" ? await db.batch(statements) : await Promise.all(statements.map((statement) => statement.run()));
    return {
      attempted: rows.length,
      changed: (results || []).reduce((sum, result) => sum + Number(result?.meta?.changes || 0), 0)
    };
  } catch (error) {
    if (/no such table|no such column/i.test(String(error?.message || ""))) {
      return { attempted: rows.length, changed: 0, skipped: "track-dictionary-schema-missing" };
    }
    throw error;
  }
}
var QUEUE_STRUCTURAL_PAYLOAD4, QUEUE_LIKE_ANALYSIS4;
var init_collected_track_metadata = __esm({
  "src/collected-track-metadata.js"() {
    init_shared_utils();
    QUEUE_STRUCTURAL_PAYLOAD4 = /* @__PURE__ */ Symbol.for("stationhead.queue.structural-payload");
    QUEUE_LIKE_ANALYSIS4 = /* @__PURE__ */ Symbol.for("stationhead.queue.like-analysis");
    __name(text5, "text");
    __name(normalizeCollectedIsrc, "normalizeCollectedIsrc");
    __name(identityKey, "identityKey");
    __name(metadataKey, "metadataKey");
    __name(mergeMetadata2, "mergeMetadata");
    __name(collectedMetadata, "collectedMetadata");
    __name(compactTrack, "compactTrack");
    __name(structuralTrack, "structuralTrack");
    __name(compactCollectedQueue, "compactCollectedQueue");
    __name(metadataForCollectedQueue, "metadataForCollectedQueue");
    __name(attachCollectedTrackMetadata, "attachCollectedTrackMetadata");
    __name(dictionaryStatement, "dictionaryStatement");
    __name(persistCollectedTrackMetadata, "persistCollectedTrackMetadata");
  }
});

// src/sampled-success-log.js
function positiveInteger10(value, fallback) {
  const parsed = Math.trunc(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
function sampledSuccessDue(timestamp2, periodMinutes = DEFAULT_PERIOD_MINUTES, offsetMinutes = 0) {
  const minute = Math.floor(Number(timestamp2) / MINUTE_MS);
  if (!Number.isFinite(minute)) return false;
  const period = positiveInteger10(periodMinutes, DEFAULT_PERIOD_MINUTES);
  const offset = (Math.trunc(Number(offsetMinutes) || 0) % period + period) % period;
  return ((minute - offset) % period + period) % period === 0;
}
function logSampledSuccess(payload, timestamp2 = payload?.observed_at, periodMinutes = DEFAULT_PERIOD_MINUTES, offsetMinutes = 0) {
  if (!sampledSuccessDue(timestamp2, periodMinutes, offsetMinutes)) return false;
  console.log(JSON.stringify(payload));
  return true;
}
var DEFAULT_PERIOD_MINUTES;
var init_sampled_success_log = __esm({
  "src/sampled-success-log.js"() {
    init_shared_utils();
    DEFAULT_PERIOD_MINUTES = 60;
    __name(positiveInteger10, "positiveInteger");
    __name(sampledSuccessDue, "sampledSuccessDue");
    __name(logSampledSuccess, "logSampledSuccess");
  }
});

// src/raw-collection-preparation.js
var raw_collection_preparation_exports = {};
__export(raw_collection_preparation_exports, {
  RAW_ANALYSIS_MESSAGE: () => RAW_ANALYSIS_MESSAGE,
  RAW_LIKES_MESSAGE: () => RAW_LIKES_MESSAGE,
  RAW_MATERIALIZE_MESSAGE: () => RAW_MATERIALIZE_MESSAGE,
  RAW_STRUCTURAL_MESSAGE: () => RAW_STRUCTURAL_MESSAGE,
  processRawAnalysisStage: () => processRawAnalysisStage,
  processRawLikesStage: () => processRawLikesStage,
  processRawMaterializeStage: () => processRawMaterializeStage,
  processRawNormalizeStage: () => processRawNormalizeStage,
  processRawStructuralStage: () => processRawStructuralStage
});
function commonTask(body) {
  return {
    observed_at: integer(body?.observed_at) ?? Date.now(),
    channel_alias: String(body?.channel_alias || "").trim() || "buddies",
    persist_credentials: body?.persist_credentials !== false,
    auth: objectValue(body?.auth) || {}
  };
}
function materializationSourceHash(queue, analysis) {
  return String(
    queue?.source_structural_hash || analysis?.source_structural_hash || analysis?.structural_hash || ""
  );
}
function rememberMaterializationHash(stationId, hash) {
  if (stationId == null || !hash) return;
  materializationHashCache.delete(stationId);
  materializationHashCache.set(stationId, hash);
  while (materializationHashCache.size > MATERIALIZATION_HASH_CACHE_LIMIT) {
    materializationHashCache.delete(materializationHashCache.keys().next().value);
  }
}
function metadataInterval(env) {
  return Math.max(
    6e4,
    Number(env?.METADATA_REFRESH_INTERVAL_MS || env?.TRACK_METADATA_REFRESH_INTERVAL_MS) || DEFAULT_METADATA_REFRESH_MS2
  );
}
async function collectedMetadataDue(env, common, queue, analysis) {
  if (metadataRefreshDue(
    common.auth?.collectorLastRunAt,
    common.observed_at,
    metadataInterval(env)
  )) return true;
  const stationId = integer(queue?.station_id);
  const sourceHash = materializationSourceHash(queue, analysis);
  if (stationId == null || !sourceHash) return true;
  if (materializationHashCache.get(stationId) === sourceHash) return false;
  if (!env?.DB?.prepare) return true;
  try {
    const row = await env.DB.prepare(`SELECT source_structural_hash
      FROM sh_queue_materialization_state WHERE station_id=? LIMIT 1`).bind(stationId).first();
    const previousHash = String(row?.source_structural_hash || "");
    if (previousHash === sourceHash) {
      rememberMaterializationHash(stationId, sourceHash);
      return false;
    }
    return true;
  } catch (error) {
    if (!/no such table|no such column/i.test(String(error?.message || ""))) throw error;
    return true;
  }
}
async function sendNext(env, body, dependencies = {}) {
  const send = dependencies.send || ((message) => env?.INGEST_FINALIZE_QUEUE?.send(message, { contentType: "json" }));
  if (!dependencies.send && !env?.INGEST_FINALIZE_QUEUE?.send) {
    throw new Error("INGEST_FINALIZE_QUEUE binding is missing");
  }
  await send(body);
}
function channelPayload(body) {
  if (body?.message_type !== "stationhead-raw-channel") {
    throw new Error("unsupported raw collection message");
  }
  const version = integer(body?.message_version);
  if (version === 2) {
    const channel = objectValue(body.channel);
    if (!channel) throw new Error("invalid structured raw channel payload");
    return channel;
  }
  if (version !== 1) throw new Error("unsupported raw collection message");
  try {
    return JSON.parse(String(body.body || ""));
  } catch (error) {
    throw new Error(`invalid raw channel JSON: ${error?.message || error}`);
  }
}
function validatePreparedStage(body, expectedType) {
  if (body?.message_type !== expectedType || integer(body?.message_version) !== 1) {
    throw new Error(`unsupported ${expectedType} task`);
  }
  const snapshot = objectValue(body.snapshot);
  const queue = body.queue == null ? null : objectValue(body.queue);
  const trackMetadata = Array.isArray(body.track_metadata) ? body.track_metadata : [];
  if (!snapshot || integer(snapshot.channel_id) == null || integer(snapshot.station_id) == null) {
    throw new Error("prepared raw collection snapshot is missing");
  }
  if (body.queue != null && !queue) throw new Error("prepared raw collection queue is invalid");
  if (queue && !Array.isArray(queue.tracks)) {
    throw new Error("prepared raw collection queue tracks are invalid");
  }
  return {
    snapshot,
    queue,
    trackMetadata,
    common: commonTask(body)
  };
}
function preparedMessage(type, common, snapshot, queue, details = null) {
  return {
    message_type: type,
    message_version: 1,
    ...common,
    snapshot,
    queue,
    ...details || {}
  };
}
async function processRawNormalizeStage(env, body, dependencies = {}) {
  const channel = channelPayload(body);
  const common = commonTask(body);
  const config2 = {
    channelAlias: String(env?.CHANNEL_ALIAS || common.channel_alias || "buddies").trim().toLowerCase(),
    collectorId: String(env?.COLLECTOR_ID || "cloudflare-worker").trim()
  };
  const state = {
    channelId: integer(common.auth.collectorChannelId),
    stationId: integer(common.auth.collectorStationId)
  };
  validateChannelPayload(channel, config2.channelAlias);
  extractIds(channel, state);
  const snapshot = normalizeSnapshot(channel, state, config2);
  if (integer(snapshot.channel_id) == null || integer(snapshot.station_id) == null) {
    throw new Error("normalized raw collection identity is missing");
  }
  const extractedQueue = extractQueue(channel, state.stationId);
  const compacted = compactCollectedQueue(extractedQueue);
  const queueAnalysisSeed = serializedQueueAnalysis(compacted.queue);
  await sendNext(env, preparedMessage(
    RAW_ANALYSIS_MESSAGE,
    common,
    snapshot,
    compacted.queue,
    {
      queue_analysis_seed: queueAnalysisSeed,
      track_metadata: compacted.metadata
    }
  ), dependencies);
  const result = {
    event: "raw_collection_normalized",
    observed_at: common.observed_at,
    channel_id: integer(snapshot.channel_id),
    station_id: integer(snapshot.station_id),
    queue_tracks: Array.isArray(compacted.queue?.tracks) ? compacted.queue.tracks.length : 0,
    track_metadata_rows: compacted.metadata.length
  };
  logSampledSuccess(result, common.observed_at, 60, 0);
  return result;
}
async function processRawAnalysisStage(env, body, dependencies = {}) {
  const {
    snapshot,
    queue,
    trackMetadata,
    common
  } = validatePreparedStage(body, RAW_ANALYSIS_MESSAGE);
  const prepareSnapshot = dependencies.prepareSnapshot || prepareSnapshotAnalysis;
  const snapshotAnalysis = await prepareSnapshot(snapshot);
  await sendNext(env, preparedMessage(
    RAW_STRUCTURAL_MESSAGE,
    common,
    snapshot,
    queue,
    {
      snapshot_analysis: snapshotAnalysis,
      queue_analysis_seed: body.queue_analysis_seed || null,
      track_metadata: trackMetadata
    }
  ), dependencies);
  const result = {
    event: "raw_collection_snapshot_analyzed",
    observed_at: common.observed_at,
    channel_id: integer(snapshot.channel_id),
    queue_tracks: Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  };
  logSampledSuccess(result, common.observed_at, 60, 15);
  return result;
}
async function processRawStructuralStage(env, body, dependencies = {}) {
  const {
    snapshot,
    queue,
    trackMetadata,
    common
  } = validatePreparedStage(body, RAW_STRUCTURAL_MESSAGE);
  const prepareStructural = dependencies.prepareStructural || prepareQueueStructuralAnalysis;
  const queueAnalysis = await prepareStructural(queue, body.queue_analysis_seed || null);
  await sendNext(env, preparedMessage(
    RAW_LIKES_MESSAGE,
    common,
    snapshot,
    queue,
    {
      snapshot_analysis: body.snapshot_analysis || null,
      queue_analysis: queueAnalysis,
      track_metadata: trackMetadata
    }
  ), dependencies);
  const result = {
    event: "raw_collection_structural_analyzed",
    observed_at: common.observed_at,
    channel_id: integer(snapshot.channel_id),
    queue_tracks: Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  };
  logSampledSuccess(result, common.observed_at, 60, 30);
  return result;
}
async function processRawLikesStage(env, body, dependencies = {}) {
  const {
    snapshot,
    queue,
    trackMetadata,
    common
  } = validatePreparedStage(body, RAW_LIKES_MESSAGE);
  const prepareLikes = dependencies.prepareLikes || prepareQueueLikesAnalysis;
  const queueAnalysis = await prepareLikes(queue, body.queue_analysis || null);
  await sendNext(env, preparedMessage(
    RAW_MATERIALIZE_MESSAGE,
    common,
    snapshot,
    queue,
    {
      snapshot_analysis: body.snapshot_analysis || null,
      queue_analysis: queueAnalysis,
      track_metadata: trackMetadata
    }
  ), dependencies);
  const result = {
    event: "raw_collection_likes_analyzed",
    observed_at: common.observed_at,
    channel_id: integer(snapshot.channel_id),
    queue_tracks: Array.isArray(queue?.tracks) ? queue.tracks.length : 0
  };
  logSampledSuccess(result, common.observed_at, 60, 45);
  return result;
}
async function processRawMaterializeStage(env, body, dependencies = {}) {
  const {
    snapshot,
    queue,
    trackMetadata,
    common
  } = validatePreparedStage(body, RAW_MATERIALIZE_MESSAGE);
  const materialize = dependencies.materialize || prepareMaterializedQueue;
  const sourceMetadata = metadataForCollectedQueue(trackMetadata, queue);
  const hydratedSourceQueue = attachCollectedTrackMetadata(queue, sourceMetadata);
  const materialized = await materialize(
    env?.DB,
    hydratedSourceQueue,
    body.queue_analysis || null,
    env
  );
  const visibleMetadata = metadataForCollectedQueue(trackMetadata, materialized.queue);
  const metadataDue = await (dependencies.collectedMetadataDue || collectedMetadataDue)(
    env,
    common,
    materialized.queue,
    materialized.analysis || body.queue_analysis || null
  );
  const persistMetadata = dependencies.persistTrackMetadata || persistCollectedTrackMetadata;
  const metadataResult = metadataDue ? await persistMetadata(env?.MINUTE_DB, visibleMetadata, common.observed_at) : { attempted: 0, changed: 0, skipped: "metadata-not-due" };
  if (metadataDue && env?.MINUTE_DB && !metadataResult?.skipped) {
    rememberMaterializationHash(
      integer(materialized.queue?.station_id),
      materializationSourceHash(materialized.queue, materialized.analysis || body.queue_analysis || null)
    );
  }
  const hydratedQueue = attachCollectedTrackMetadata(materialized.queue, visibleMetadata);
  const next = {
    message_type: "stationhead-raw-channel",
    message_version: 3,
    ...common,
    snapshot,
    queue: hydratedQueue,
    ...body.snapshot_analysis ? { snapshot_analysis: body.snapshot_analysis } : {},
    ...materialized.analysis ? { queue_analysis: materialized.analysis } : {}
  };
  await sendNext(env, next, dependencies);
  const result = {
    event: "raw_collection_materialized",
    observed_at: common.observed_at,
    channel_id: integer(snapshot.channel_id),
    queue_total_tracks: Number(next.queue?.total_track_count || next.queue?.tracks?.length || 0),
    queue_materialized_tracks: Number(next.queue?.materialized_track_count || next.queue?.tracks?.length || 0),
    track_metadata_rows: visibleMetadata.length,
    track_metadata_due: metadataDue,
    track_dictionary_changed: Number(metadataResult?.changed || 0),
    track_dictionary_skipped: metadataResult?.skipped || null
  };
  logSampledSuccess(result, common.observed_at, 60, 50);
  return result;
}
var RAW_ANALYSIS_MESSAGE, RAW_STRUCTURAL_MESSAGE, RAW_LIKES_MESSAGE, RAW_MATERIALIZE_MESSAGE, DEFAULT_METADATA_REFRESH_MS2, MATERIALIZATION_HASH_CACHE_LIMIT, materializationHashCache;
var init_raw_collection_preparation = __esm({
  "src/raw-collection-preparation.js"() {
    init_collector_payload();
    init_collected_track_metadata();
    init_collector_plan();
    init_queue_analysis_transfer();
    init_queue_materialization();
    init_snapshot_analysis_transfer();
    init_sampled_success_log();
    init_shared_utils();
    RAW_ANALYSIS_MESSAGE = "stationhead-raw-analysis";
    RAW_STRUCTURAL_MESSAGE = "stationhead-raw-structural-analysis";
    RAW_LIKES_MESSAGE = "stationhead-raw-likes-analysis";
    RAW_MATERIALIZE_MESSAGE = "stationhead-raw-materialize";
    DEFAULT_METADATA_REFRESH_MS2 = 15 * 6e4;
    MATERIALIZATION_HASH_CACHE_LIMIT = 16;
    materializationHashCache = /* @__PURE__ */ new Map();
    __name(commonTask, "commonTask");
    __name(materializationSourceHash, "materializationSourceHash");
    __name(rememberMaterializationHash, "rememberMaterializationHash");
    __name(metadataInterval, "metadataInterval");
    __name(collectedMetadataDue, "collectedMetadataDue");
    __name(sendNext, "sendNext");
    __name(channelPayload, "channelPayload");
    __name(validatePreparedStage, "validatePreparedStage");
    __name(preparedMessage, "preparedMessage");
    __name(processRawNormalizeStage, "processRawNormalizeStage");
    __name(processRawAnalysisStage, "processRawAnalysisStage");
    __name(processRawStructuralStage, "processRawStructuralStage");
    __name(processRawLikesStage, "processRawLikesStage");
    __name(processRawMaterializeStage, "processRawMaterializeStage");
  }
});

// src/collector-runner.js
function timedStage2(stage, operation, thresholdMs = SLOW_STAGE_THRESHOLD_MS, timings = null) {
  if (!timings) return operation();
  return measureTimedStage(stage, operation, thresholdMs, timings);
}
async function measureTimedStage(stage, operation, thresholdMs, timings) {
  const startedAt = Date.now();
  let outcome = "success";
  try {
    return await operation();
  } catch (error) {
    outcome = "error";
    throw error;
  } finally {
    const durationMs = Date.now() - startedAt;
    timings.push({ stage, outcome, duration_ms: durationMs });
    if (outcome === "error" || durationMs >= thresholdMs) {
      console.log(JSON.stringify({
        event: "collector_stage_timing",
        stage,
        outcome,
        duration_ms: durationMs
      }));
    }
  }
}
function logCollectionTiming(source, observedAt, startedAt, timings, outcome, stage = null) {
  console.log(JSON.stringify({
    event: "collector_timing",
    source,
    observed_at: observedAt,
    outcome,
    total_ms: Date.now() - startedAt,
    ...stage ? { failed_stage: stage } : {},
    stages: timings
  }));
}
function collectionTimingEnabled(env = {}) {
  return ["1", "true", "yes", "on"].includes(
    String(env.COLLECTOR_TIMING_ENABLED ?? "").trim().toLowerCase()
  );
}
async function collectOnce(env, source = "manual") {
  const observedAt = Date.now();
  const startedAt = observedAt;
  const timings = collectionTimingEnabled(env) ? [] : null;
  const measure = /* @__PURE__ */ __name((stage2, operation) => timedStage2(
    stage2,
    operation,
    SLOW_STAGE_THRESHOLD_MS,
    timings
  ), "measure");
  let stage = "collector_start";
  let state = null;
  const activeEnv = withCollectionSignal(env);
  try {
    if (!activeEnv.DB) throw new Error("DB binding is missing");
    const config2 = configFromEnv(activeEnv);
    throwIfCollectionAborted(activeEnv, stage);
    stage = activeEnv.__shAuthState ? "sh_auth" : "d1_read_collector_state";
    state = await measure(stage, () => loadCollectorState(activeEnv));
    const previousRunAt = Number(state.lastRunAt || 0);
    const metadataRetry = Boolean(state.lastError);
    state.lastRunAt = observedAt;
    state.lastError = null;
    let snapshot;
    let queue;
    let initialPlan;
    const prepared2 = activeEnv.__shPreparedCollection;
    if (prepared2) {
      stage = "sh_channel_payload";
      const resolvePrepared = /* @__PURE__ */ __name(() => preparedCollectionPayload(
        prepared2,
        state,
        config2,
        previousRunAt,
        observedAt,
        metadataRetry
      ), "resolvePrepared");
      ({ snapshot, queue, initialPlan } = timings ? await measure(stage, resolvePrepared) : resolvePrepared());
    } else {
      stage = "sh_channel_request";
      const channel = await measure(stage, () => shJson(
        state,
        config2,
        `/channels/alias/${encodeURIComponent(config2.channelAlias)}`
      ));
      stage = "sh_channel_payload";
      ({ snapshot, queue, initialPlan } = await measure(stage, () => {
        validateChannelPayload(channel, config2.channelAlias);
        extractIds(channel, state);
        const normalizedSnapshot = normalizeSnapshot(channel, state, config2);
        const extractedQueue = extractQueue(channel, state.stationId);
        return {
          snapshot: normalizedSnapshot,
          queue: extractedQueue,
          initialPlan: buildCollectionPlan({
            queue: extractedQueue,
            previousRunAt,
            observedAt,
            metadataRefreshIntervalMs: config2.metadataRefreshIntervalMs,
            metadataRetry
          })
        };
      }));
    }
    if (initialPlan.snapshot) {
      stage = "d1_write_snapshot";
      await measure(stage, () => ingest(
        activeEnv,
        "snapshot",
        snapshot,
        observedAt,
        { returnDetails: true }
      ));
    }
    let queueResult = null;
    let metadataPlanned = false;
    if (initialPlan.queue) {
      stage = "d1_write_queue";
      queueResult = await measure(stage, () => ingest(activeEnv, "queue", queue, observedAt));
      metadataPlanned = initialPlan.metadataDue || queueResult?.structure_changed === true;
    }
    const factSnapshot = minuteFactSnapshot(snapshot);
    const factQueue = minuteFactQueue(queue);
    const presentation = readModelPresentation(snapshot);
    const factQueueReadModel = {
      station_id: factQueue?.station_id ?? state.stationId,
      queue_id: factQueue?.queue_id ?? null,
      start_time: factQueue?.start_time ?? null,
      is_paused: factQueue?.is_paused ?? null
    };
    if (factQueue === null) factQueueReadModel.value = null;
    stage = "d1_outbox_minute_fact";
    const minuteFactJob = await measure(stage, () => handoffMinuteFactJob(activeEnv, {
      observedAt,
      snapshot: factSnapshot,
      queue: factQueue
    }, {
      enrichTrackMetadata: metadataPlanned,
      collectComments: false,
      readModelPresentationOnly: true,
      readModel: {
        channel: {
          channel_id: state.channelId,
          observed_at: observedAt,
          presentation
        },
        queue: factQueueReadModel,
        collector: {
          collector_id: config2.collectorId,
          last_run_at: observedAt,
          last_success_at: observedAt,
          last_error_present: false,
          updated_at: observedAt
        }
      }
    }));
    throwIfCollectionAborted(activeEnv, "d1_write_collector_state");
    stage = "d1_write_collector_state";
    await measure(stage, () => saveCollectorStateAndClearFailure(activeEnv, state, {
      lastRunAt: observedAt,
      lastSuccessAt: Date.now(),
      lastError: null,
      tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken)
    }));
    if (timings) logCollectionTiming(source, observedAt, startedAt, timings, "ok");
    return {
      ok: true,
      source,
      observed_at: observedAt,
      channel_alias: config2.channelAlias,
      channel_id: state.channelId,
      station_id: state.stationId,
      queue_tracks: queue?.tracks?.length || 0,
      queue_inspected: Boolean(queueResult?.queue_inspected),
      queue_structure_changed: Boolean(queueResult?.structure_changed),
      queue_likes_changed: Boolean(queueResult?.likes_changed),
      queue_items_written: Number(queueResult?.queue_items_written || 0),
      like_observations_written: Number(queueResult?.like_observations_written || 0),
      metadata_saved: 0,
      metadata_deferred: Boolean(queue),
      metadata_delegated: Boolean(metadataPlanned),
      minute_fact_job_enqueued: Boolean(minuteFactJob?.enqueued),
      minute_fact_outbox_pending: Boolean(minuteFactJob?.outbox_pending),
      minute_fact_job_minute_at: minuteFactJob?.minute_at ?? null,
      heartbeat_written: false,
      token_expires_at: state.tokenExpiresAt || null
    };
  } catch (error) {
    const failure = asCollectorFailure(error, stage, Date.now());
    if (state) {
      await saveCollectorState(activeEnv, state, {
        lastRunAt: observedAt,
        lastError: failure.message.slice(0, 2e3),
        tokenExpiresAt: state.tokenExpiresAt || jwtExpiryMs(state.authToken)
      }).catch(() => {
      });
    }
    if (timings) logCollectionTiming(source, observedAt, startedAt, timings, "error", stage);
    throw failure;
  }
}
var SLOW_STAGE_THRESHOLD_MS;
var init_collector_runner = __esm({
  "src/collector-runner.js"() {
    init_shared();
    init_collector_failure();
    init_collector_plan();
    init_collector_config();
    init_collector_payload();
    init_collector_ingest();
    init_collector_state();
    init_minute_facts_queue();
    init_collector_run_shared();
    init_collector_run_shared();
    SLOW_STAGE_THRESHOLD_MS = 1e3;
    __name(timedStage2, "timedStage");
    __name(measureTimedStage, "measureTimedStage");
    __name(logCollectionTiming, "logCollectionTiming");
    __name(collectionTimingEnabled, "collectionTimingEnabled");
    __name(collectOnce, "collectOnce");
  }
});

// src/ingest-channel-entry.js
var ingest_channel_entry_exports = {};
__export(ingest_channel_entry_exports, {
  capturedReadModelEnvelope: () => capturedReadModelEnvelope2,
  channelFromRawCollection: () => channelFromRawCollection,
  collectionFromRawCollection: () => collectionFromRawCollection,
  default: () => ingest_channel_entry_default,
  ingestRawCollection: () => ingestRawCollection,
  readModelEnvelopeForMinuteFact: () => readModelEnvelopeForMinuteFact2
});
function legacyChannelFromRawCollection(message, version) {
  if (version === 2) {
    const channel = objectValue(message?.channel);
    if (!channel) throw new Error("invalid structured raw channel payload");
    return channel;
  }
  if (version !== 1) throw new Error("unsupported raw collection message");
  try {
    return JSON.parse(String(message.body || ""));
  } catch (error) {
    throw new Error(`invalid raw channel JSON: ${error?.message || error}`);
  }
}
function collectionFromRawCollection(message) {
  if (message?.message_type !== "stationhead-raw-channel") {
    throw new Error("unsupported raw collection message");
  }
  const version = integer(message?.message_version);
  if (version !== 3) {
    return {
      prepared: false,
      channel: legacyChannelFromRawCollection(message, version),
      snapshot: null,
      queue: null
    };
  }
  const snapshot = objectValue(message?.snapshot);
  const queue = message?.queue == null ? null : objectValue(message.queue);
  const channelId = integer(snapshot?.channel_id);
  const stationId = integer(snapshot?.station_id);
  if (!snapshot || channelId == null || stationId == null) {
    throw new Error("invalid prepared raw collection snapshot");
  }
  if (message?.queue != null && !queue) {
    throw new Error("invalid prepared raw collection queue");
  }
  if (queue && !Array.isArray(queue.tracks)) {
    throw new Error("invalid prepared raw collection queue tracks");
  }
  const queueStationId = integer(queue?.station_id);
  if (queueStationId != null && queueStationId !== stationId) {
    throw new Error("prepared raw collection station identity does not match");
  }
  const expectedAlias = String(message.channel_alias || "").trim().toLowerCase();
  const snapshotAlias = String(snapshot.channel_alias || "").trim().toLowerCase();
  if (expectedAlias && snapshotAlias !== expectedAlias) {
    throw new Error("prepared raw collection channel alias does not match");
  }
  return {
    prepared: true,
    channel: null,
    snapshot,
    queue
  };
}
function channelFromRawCollection(message) {
  const collection = collectionFromRawCollection(message);
  if (!collection.channel) throw new Error("raw collection message does not contain a channel payload");
  return collection.channel;
}
function trustedMinuteFactQueueMessage2(body) {
  const payload = objectValue(body?.payload);
  const channelId = integer(body?.channel_id);
  const minuteAt2 = integer(body?.minute_at);
  if (body?.message_type !== "minute-fact-job" || integer(body?.message_version) !== 1 || !payload || channelId == null || minuteAt2 == null || integer(payload?.snapshot?.channel_id) !== channelId) {
    throw new Error("invalid trusted minute fact queue message");
  }
  return { payload, channel_id: channelId };
}
function readModelEnvelopeForMinuteFact2(rawMessage2, body, options = {}) {
  const trusted = options.trusted === true;
  const parsed = trusted ? trustedMinuteFactQueueMessage2(body) : parseMinuteFactQueueMessage(body);
  const compact2 = objectValue(body?.read_model);
  if (!compact2) throw new Error("minute fact read model is missing");
  const observedAt = integer(rawMessage2?.observed_at) ?? integer(parsed.payload?.observedAt) ?? Date.now();
  const compactChannel = objectValue(compact2.channel) || {};
  const compactQueue = objectValue(compact2.queue);
  const compactCollector = objectValue(compact2.collector) || {};
  let readModel;
  if (trusted) {
    compactChannel.observed_at = observedAt;
    if (compactQueue && !Object.hasOwn(compactQueue, "value")) {
      compactQueue.value = parsed.payload.queue ?? null;
    }
    compactCollector.last_run_at = observedAt;
    compactCollector.last_success_at = observedAt;
    compactCollector.updated_at = observedAt;
    compact2.channel = compactChannel;
    compact2.queue = compactQueue;
    compact2.collector = compactCollector;
    readModel = compact2;
  } else {
    const queue = compactQueue && !Object.hasOwn(compactQueue, "value") ? { ...compactQueue, value: parsed.payload.queue ?? null } : compactQueue;
    readModel = {
      ...compact2,
      channel: { ...compactChannel, observed_at: observedAt },
      queue,
      collector: {
        ...compactCollector,
        last_run_at: observedAt,
        last_success_at: observedAt,
        updated_at: observedAt
      }
    };
  }
  return {
    message_type: "stationhead-read-model",
    message_version: 1,
    observed_at: observedAt,
    job_id: `read-model:${parsed.channel_id}:${observedAt}`,
    read_model: readModel
  };
}
function fallbackReadModelEnvelope2(env, message, collection) {
  const state = collectorStateFromAuthState(message.auth, env);
  const channelAlias = message.channel_alias || env.CHANNEL_ALIAS || "buddies";
  const collectorId = env.COLLECTOR_ID || "cloudflare-worker";
  const observedAt = Number(message.observed_at);
  let snapshot;
  let queue;
  if (collection.prepared) {
    snapshot = collection.snapshot;
    queue = minuteFactQueue(collection.queue);
    state.channelId = snapshot.channel_id;
    state.stationId = snapshot.station_id;
  } else {
    validateChannelPayload(collection.channel, channelAlias);
    extractIds(collection.channel, state);
    snapshot = normalizeSnapshot(collection.channel, state, { channelAlias, collectorId });
    queue = minuteFactQueue(extractQueue(collection.channel, state.stationId));
  }
  return {
    message_type: "stationhead-read-model",
    message_version: 1,
    observed_at: observedAt,
    job_id: `read-model:${state.channelId}:${observedAt}`,
    read_model: {
      channel: {
        channel_id: state.channelId,
        observed_at: observedAt,
        presentation: readModelPresentation(snapshot)
      },
      queue: {
        station_id: queue?.station_id ?? state.stationId,
        queue_id: queue?.queue_id ?? null,
        start_time: queue?.start_time ?? null,
        is_paused: queue?.is_paused ?? null,
        value: queue
      },
      collector: {
        collector_id: collectorId,
        last_run_at: observedAt,
        last_success_at: observedAt,
        last_error_present: false,
        updated_at: observedAt
      }
    }
  };
}
function activeIngestEnv2(env, message, collection, capture) {
  const active = Object.create(env || null);
  const destinationQueue = env?.MINUTE_FACT_QUEUE;
  Object.defineProperties(active, {
    __shAuthState: { value: message.auth || {}, enumerable: false },
    __shPersistCollectorCredentials: { value: message.persist_credentials !== false, enumerable: false },
    __RAW_CHANNEL_PAYLOAD: { value: collection.channel, enumerable: false },
    __shPreparedCollection: {
      value: collection.prepared ? {
        snapshot: collection.snapshot,
        queue: collection.queue
      } : null,
      enumerable: false
    },
    MINUTE_FACT_QUEUE: {
      enumerable: false,
      value: destinationQueue?.send ? {
        send(body, options) {
          if (body && typeof body === "object") {
            const envelope = readModelEnvelopeForMinuteFact2(message, body, { trusted: true });
            capture.channelId = integer(body.channel_id);
            capture.minuteAt = integer(body.minute_at);
            capture.envelope = envelope;
          }
          return destinationQueue.send(body, options);
        }
      } : destinationQueue
    }
  });
  return active;
}
function capturedReadModelEnvelope2(result, capture) {
  const channelId = integer(result?.channel_id);
  const minuteAt2 = integer(result?.minute_fact_job_minute_at);
  if (channelId == null || minuteAt2 == null) throw new Error("current minute fact identity is missing");
  return capture?.channelId === channelId && capture?.minuteAt === minuteAt2 && capture?.envelope ? capture.envelope : null;
}
async function recoverCurrentReadModelEnvelope2(env, message, collection, result) {
  const channelId = integer(result?.channel_id);
  const minuteAt2 = integer(result?.minute_fact_job_minute_at);
  if (channelId == null || minuteAt2 == null) throw new Error("current minute fact identity is missing");
  const jobId = `minute-fact:${channelId}:${minuteAt2}`;
  try {
    const row = await env.DB.prepare(`SELECT payload_json
      FROM sh_minute_fact_outbox
      WHERE job_id=? AND status='pending'
      LIMIT 1`).bind(jobId).first();
    if (row?.payload_json) {
      const body = JSON.parse(String(row.payload_json));
      return readModelEnvelopeForMinuteFact2(message, body);
    }
  } catch (error) {
    console.warn(JSON.stringify({
      event: "current_read_model_outbox_reuse_failed",
      job_id: jobId,
      error: String(error?.message || error).slice(0, 500)
    }));
  }
  return fallbackReadModelEnvelope2(env, message, collection);
}
async function ingestRawCollection(env, message) {
  const collection = collectionFromRawCollection(message);
  const capture = { channelId: null, minuteAt: null, envelope: null };
  const active = activeIngestEnv2(env, message, collection, capture);
  const result = await collectOnce(active, "raw-collection-queue");
  const envelope = capturedReadModelEnvelope2(result, capture) || await recoverCurrentReadModelEnvelope2(env, message, collection, result);
  await env.READ_MODEL_QUEUE.send(envelope, { contentType: "json" });
  return result;
}
var ingest_channel_entry_default;
var init_ingest_channel_entry = __esm({
  "src/ingest-channel-entry.js"() {
    init_collector_runner();
    init_collector_payload();
    init_collector_state();
    init_minute_facts_queue();
    init_shared_utils();
    __name(legacyChannelFromRawCollection, "legacyChannelFromRawCollection");
    __name(collectionFromRawCollection, "collectionFromRawCollection");
    __name(channelFromRawCollection, "channelFromRawCollection");
    __name(trustedMinuteFactQueueMessage2, "trustedMinuteFactQueueMessage");
    __name(readModelEnvelopeForMinuteFact2, "readModelEnvelopeForMinuteFact");
    __name(fallbackReadModelEnvelope2, "fallbackReadModelEnvelope");
    __name(activeIngestEnv2, "activeIngestEnv");
    __name(capturedReadModelEnvelope2, "capturedReadModelEnvelope");
    __name(recoverCurrentReadModelEnvelope2, "recoverCurrentReadModelEnvelope");
    __name(ingestRawCollection, "ingestRawCollection");
    ingest_channel_entry_default = {
      async queue(batch, env) {
        for (const message of batch.messages || []) {
          try {
            await ingestRawCollection(env, message.body);
            message.ack();
          } catch (error) {
            console.error(JSON.stringify({
              event: "raw_collection_ingest_failed",
              error: String(error?.message || error).slice(0, 800)
            }));
            message.retry();
          }
        }
      },
      fetch() {
        return Response.json({ ok: false, error: "not found" }, { status: 404 });
      }
    };
  }
});

// src/minute-revision-recovery.js
function sparseRevisionRecoveryScanDue(now = Date.now(), intervalMs2 = DEFAULT_RECOVERY_SCAN_INTERVAL_MS) {
  const current = Math.max(0, integerOrNull(now) ?? 0);
  const interval = positiveInteger(
    intervalMs2,
    DEFAULT_RECOVERY_SCAN_INTERVAL_MS,
    24 * 60 * 6e4
  );
  return Math.floor(current / interval) !== Math.floor(Math.max(0, current - 6e4) / interval);
}
async function pendingSparseRevisionTasks(env, options = {}) {
  const db = env?.MINUTE_DB;
  if (!db?.prepare) return [];
  const limit = positiveInteger(options.limit, 1, 5);
  const now = integerOrNull(options.now) ?? Date.now();
  if (options.force !== true && options.staleMs == null && !sparseRevisionRecoveryScanDue(
    now,
    options.scanIntervalMs ?? env?.DERIVE_REVISION_RECOVERY_SCAN_INTERVAL_MS
  )) {
    return [];
  }
  const staleMs = positiveInteger(
    options.staleMs ?? env?.DERIVE_REVISION_RECOVERY_STALE_MS,
    2 * 6e4,
    60 * 6e4
  );
  const result = await db.prepare(`SELECT
      r.id AS revision_id,r.source_job_id,r.source_visible_count,r.item_count,
      r.materialized_item_count,
      r.channel_id,r.station_id,r.session_id,r.queue_id,r.queue_start_time,r.structural_hash,
      j.minute_at,j.observed_at,j.payload_version,j.job_kind,j.attempts,
      json_extract(j.payload_json,'$.snapshot.host_account_id') AS host_account_id,
      json_extract(j.payload_json,'$.snapshot.host_handle') AS host_handle,
      json_extract(j.payload_json,'$.snapshot.broadcast_start_time') AS broadcast_start_time,
      json_extract(j.payload_json,'$.snapshot.is_broadcasting') AS is_broadcasting,
      json_extract(j.payload_json,'$.queue.is_paused') AS is_paused
    FROM sh_queue_revisions r INDEXED BY idx_sh_queue_revisions_sparse_recovery
    JOIN sh_minute_fact_jobs j ON j.id=r.source_job_id
    WHERE r.source_job_id IS NOT NULL
      AND COALESCE(r.coverage_complete,0)=0
      AND COALESCE(r.source_visible_count,0)>COALESCE(r.materialized_item_count,0)
      AND r.effective_at<=?
      AND COALESCE(r.last_materialized_at,r.effective_at)<=?
    ORDER BY COALESCE(r.last_materialized_at,r.effective_at) ASC,r.id ASC
    LIMIT ?`).bind(now - staleMs, now - staleMs, limit).all();
  return (result.results || []).map((row) => {
    const revisionId = integerOrNull(row.revision_id);
    const sourceJobId = integerOrNull(row.source_job_id);
    const visibleItemCount = Math.max(0, integerOrNull(row.source_visible_count) ?? 0);
    const totalItemCount = Math.max(visibleItemCount, integerOrNull(row.item_count) ?? visibleItemCount);
    const materializedItemCount = Math.max(
      0,
      Math.min(visibleItemCount, integerOrNull(row.materialized_item_count) ?? 0)
    );
    const jobKind = text(row.job_kind) || "live";
    return {
      message_type: "minute-fact-derive-stage",
      message_version: 1,
      stage: "revision-materialize",
      job: {
        id: sourceJobId,
        channel_id: integerOrNull(row.channel_id),
        minute_at: integerOrNull(row.minute_at),
        payload_version: integerOrNull(row.payload_version) ?? 1,
        job_kind: jobKind,
        attempts: Math.max(1, integerOrNull(row.attempts) ?? 1)
      },
      revision: {
        sparse: true,
        rebuild: jobKind === "rebuild",
        revision_id: revisionId,
        source_job_id: sourceJobId,
        visible_item_count: visibleItemCount,
        total_item_count: totalItemCount,
        preferred_position: materializedItemCount,
        materialized_item_count: materializedItemCount,
        enrichment: {
          channel_id: integerOrNull(row.channel_id),
          minute_at: integerOrNull(row.minute_at),
          observed_at: integerOrNull(row.observed_at),
          station_id: integerOrNull(row.station_id),
          provisional_session_id: integerOrNull(row.session_id),
          queue_start_time: integerOrNull(row.queue_start_time),
          is_paused: Number(row.is_paused || 0) === 1,
          host_account_id: integerOrNull(row.host_account_id),
          host_handle: text(row.host_handle),
          broadcast_start_time: integerOrNull(row.broadcast_start_time),
          is_broadcasting: row.is_broadcasting
        },
        queue_identity: {
          station_id: integerOrNull(row.station_id),
          queue_id: integerOrNull(row.queue_id),
          start_time: integerOrNull(row.queue_start_time),
          total_track_count: totalItemCount,
          source_structural_hash: text(row.structural_hash)
        }
      },
      started_at: integerOrNull(row.observed_at) ?? now
    };
  }).filter((task) => task.job.id != null && task.revision.revision_id != null);
}
async function markSparseRevisionRecoveryDispatched(env, revisionIds, now = Date.now()) {
  const db = env?.MINUTE_DB;
  const ids = (Array.isArray(revisionIds) ? revisionIds : []).map((value) => integerOrNull(value)).filter((value) => value != null);
  if (!db?.prepare || !ids.length) return { marked: 0 };
  const placeholders4 = ids.map(() => "?").join(",");
  const result = await db.prepare(`UPDATE sh_queue_revisions
    SET last_materialized_at=?
    WHERE id IN (${placeholders4}) AND COALESCE(coverage_complete,0)=0`).bind(integerOrNull(now) ?? Date.now(), ...ids).run();
  return { marked: Number(result?.meta?.changes || 0) };
}
var DEFAULT_RECOVERY_SCAN_INTERVAL_MS;
var init_minute_revision_recovery = __esm({
  "src/minute-revision-recovery.js"() {
    init_minute_facts_track_descriptor();
    init_shared_utils();
    DEFAULT_RECOVERY_SCAN_INTERVAL_MS = 60 * 6e4;
    __name(sparseRevisionRecoveryScanDue, "sparseRevisionRecoveryScanDue");
    __name(pendingSparseRevisionTasks, "pendingSparseRevisionTasks");
    __name(markSparseRevisionRecoveryDispatched, "markSparseRevisionRecoveryDispatched");
  }
});

// src/minute-facts-inbox-health.js
var minute_facts_inbox_health_exports = {};
__export(minute_facts_inbox_health_exports, {
  minuteFactInboxHealth: () => minuteFactInboxHealth
});
async function minuteFactInboxHealth(env) {
  return minuteFactInboxStats(env);
}
var init_minute_facts_inbox_health = __esm({
  "src/minute-facts-inbox-health.js"() {
    init_minute_facts_inbox();
    __name(minuteFactInboxHealth, "minuteFactInboxHealth");
  }
});

// src/minute-facts-runtime-state.js
var minute_facts_runtime_state_exports = {};
__export(minute_facts_runtime_state_exports, {
  ensureMinuteFactRuntimeStateSchema: () => ensureMinuteFactRuntimeStateSchema,
  minuteFactRuntimeSignals: () => minuteFactRuntimeSignals,
  minuteFactRuntimeSnapshot: () => minuteFactRuntimeSnapshot,
  recordMinuteFactRuntimeState: () => recordMinuteFactRuntimeState,
  resetMinuteFactRuntimeStateForTests: () => resetMinuteFactRuntimeStateForTests
});
function finiteInteger(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}
function nonNegativeInteger3(value, fallback = 0) {
  return Math.max(0, finiteInteger(value, fallback));
}
function taskName(value) {
  const name = String(value ?? "").trim();
  if (!/^[a-z][a-z0-9_-]{0,63}$/i.test(name)) throw new Error("minute fact runtime task name is invalid");
  return name;
}
function successFor(outcome, options) {
  if (typeof options.success === "boolean") return options.success;
  return outcome?.ok !== false && outcome?.failed !== true && !outcome?.error;
}
function minuteFactRuntimeSnapshot(outcome = {}) {
  return {
    processed_count: nonNegativeInteger3(outcome.processed),
    failed_count: nonNegativeInteger3(outcome.failed),
    pending_count: nonNegativeInteger3(outcome.pending_count),
    processing_count: nonNegativeInteger3(outcome.processing_count),
    dead_count: nonNegativeInteger3(outcome.dead_count),
    oldest_pending_minute: finiteInteger(outcome.oldest_pending_minute)
  };
}
async function ensureMinuteFactRuntimeStateSchema(env) {
  if (!env?.MINUTE_DB) throw new Error("minute fact runtime state DB binding is missing");
  return false;
}
async function recordMinuteFactRuntimeState(env, task, outcome = {}, options = {}) {
  const name = taskName(task);
  await ensureMinuteFactRuntimeStateSchema(env);
  const now = finiteInteger(options.now, Date.now());
  const startedAt = finiteInteger(options.startedAt, now);
  const success = successFor(outcome, options);
  const snapshot = minuteFactRuntimeSnapshot(outcome);
  const error = success ? null : sanitizeFailureDetail(outcome?.error?.message || outcome?.error || outcome?.last_error || "unknown failure").slice(0, 800);
  await env.MINUTE_DB.prepare(`INSERT INTO sh_minute_fact_runtime_state(
      task_name,last_started_at,last_success_at,last_failure_at,last_duration_ms,last_error,
      runs_total,succeeded_total,failed_total,processed_total,job_failures_total,
      last_processed_count,last_failed_count,pending_count,processing_count,dead_count,
      oldest_pending_minute,updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(task_name) DO UPDATE SET
      last_started_at=excluded.last_started_at,
      last_success_at=CASE WHEN excluded.last_success_at IS NULL THEN sh_minute_fact_runtime_state.last_success_at ELSE excluded.last_success_at END,
      last_failure_at=CASE WHEN excluded.last_failure_at IS NULL THEN sh_minute_fact_runtime_state.last_failure_at ELSE excluded.last_failure_at END,
      last_duration_ms=excluded.last_duration_ms,last_error=excluded.last_error,
      runs_total=sh_minute_fact_runtime_state.runs_total+1,
      succeeded_total=sh_minute_fact_runtime_state.succeeded_total+excluded.succeeded_total,
      failed_total=sh_minute_fact_runtime_state.failed_total+excluded.failed_total,
      processed_total=sh_minute_fact_runtime_state.processed_total+excluded.processed_total,
      job_failures_total=sh_minute_fact_runtime_state.job_failures_total+excluded.job_failures_total,
      last_processed_count=excluded.last_processed_count,last_failed_count=excluded.last_failed_count,
      pending_count=excluded.pending_count,processing_count=excluded.processing_count,
      dead_count=excluded.dead_count,oldest_pending_minute=excluded.oldest_pending_minute,
      updated_at=excluded.updated_at
    WHERE excluded.task_name NOT IN ('rebuild','derive')
      OR excluded.failed_total>0
      OR sh_minute_fact_runtime_state.last_error IS NOT excluded.last_error
      OR sh_minute_fact_runtime_state.pending_count IS NOT excluded.pending_count
      OR sh_minute_fact_runtime_state.processing_count IS NOT excluded.processing_count
      OR sh_minute_fact_runtime_state.dead_count IS NOT excluded.dead_count
      OR sh_minute_fact_runtime_state.oldest_pending_minute IS NOT excluded.oldest_pending_minute
      OR excluded.updated_at-COALESCE(sh_minute_fact_runtime_state.updated_at,0)>=${RUNTIME_SUCCESS_CHECKPOINT_MS}`).bind(
    name,
    startedAt,
    success ? now : null,
    success ? null : now,
    Math.max(0, now - startedAt),
    error,
    1,
    success ? 1 : 0,
    success ? 0 : 1,
    snapshot.processed_count,
    snapshot.failed_count,
    snapshot.processed_count,
    snapshot.failed_count,
    snapshot.pending_count,
    snapshot.processing_count,
    snapshot.dead_count,
    snapshot.oldest_pending_minute,
    now
  ).run();
  return { task_name: name, ok: success, at: now, ...snapshot, error };
}
function minuteFactRuntimeSignals(state, options = {}) {
  const now = finiteInteger(options.now, Date.now());
  const pendingAgeMs = nonNegativeInteger3(options.pendingAgeMs, 15 * 6e4);
  const pendingAlertCount = Math.max(1, nonNegativeInteger3(options.pendingAlertCount, 20));
  const oldest = finiteInteger(state?.oldest_pending_minute);
  const pendingCount2 = nonNegativeInteger3(state?.pending_count);
  const pendingBacklog = pendingCount2 > 0;
  return {
    has_dead_jobs: nonNegativeInteger3(state?.dead_count) > 0,
    pending_backlog: pendingBacklog,
    pending_stale: pendingCount2 >= pendingAlertCount && oldest != null && oldest > 0 && oldest <= now - pendingAgeMs,
    last_run_failed: finiteInteger(state?.last_failure_at, 0) > finiteInteger(state?.last_success_at, 0)
  };
}
function resetMinuteFactRuntimeStateForTests() {
}
var RUNTIME_SUCCESS_CHECKPOINT_MS;
var init_minute_facts_runtime_state = __esm({
  "src/minute-facts-runtime-state.js"() {
    init_collector_failure();
    RUNTIME_SUCCESS_CHECKPOINT_MS = 20 * 6e4;
    __name(finiteInteger, "finiteInteger");
    __name(nonNegativeInteger3, "nonNegativeInteger");
    __name(taskName, "taskName");
    __name(successFor, "successFor");
    __name(minuteFactRuntimeSnapshot, "minuteFactRuntimeSnapshot");
    __name(ensureMinuteFactRuntimeStateSchema, "ensureMinuteFactRuntimeStateSchema");
    __name(recordMinuteFactRuntimeState, "recordMinuteFactRuntimeState");
    __name(minuteFactRuntimeSignals, "minuteFactRuntimeSignals");
    __name(resetMinuteFactRuntimeStateForTests, "resetMinuteFactRuntimeStateForTests");
  }
});

// src/minute-maintenance-entry.js
var minute_maintenance_entry_exports = {};
__export(minute_maintenance_entry_exports, {
  deriveDispatchStateCheckpointDue: () => deriveDispatchStateCheckpointDue,
  dispatchPendingMinuteFacts: () => dispatchPendingMinuteFacts
});
function defaultDeriveDispatchStateDependencies() {
  deriveDispatchStateDependenciesPromise ||= Promise.all([
    Promise.resolve().then(() => (init_minute_facts_inbox_health(), minute_facts_inbox_health_exports)),
    Promise.resolve().then(() => (init_minute_facts_runtime_state(), minute_facts_runtime_state_exports))
  ]).then(([inboxModule, runtimeModule]) => ({
    stats: inboxModule.minuteFactInboxHealth,
    record: runtimeModule.recordMinuteFactRuntimeState
  }));
  return deriveDispatchStateDependenciesPromise;
}
function deriveDispatchStateCheckpointDue(now = Date.now()) {
  const currentWindow = Math.floor(Number(now) / DERIVE_STATE_CHECKPOINT_MS);
  const previousPollWindow = Math.floor((Number(now) - DERIVE_POLL_INTERVAL_MS) / DERIVE_STATE_CHECKPOINT_MS);
  return currentWindow !== previousPollWindow;
}
async function recordDeriveDispatchState(env, summary, startedAt, dependencies = EMPTY_DEPENDENCIES) {
  if (!env?.MINUTE_DB) return false;
  const dispatched = Number(summary?.dispatched || 0) + Number(summary?.revision_recoveries || 0);
  if (dispatched <= 0 && !deriveDispatchStateCheckpointDue(startedAt)) {
    summary.state_checkpoint_skipped = true;
    return false;
  }
  let stats = dependencies.stats;
  let record = dependencies.record;
  if (!stats || !record) {
    const defaults = await defaultDeriveDispatchStateDependencies();
    stats ||= defaults.stats;
    record ||= defaults.record;
  }
  let snapshot = {};
  try {
    snapshot = await stats(env);
  } catch {
  }
  Object.assign(summary, snapshot);
  await record(env, "derive", {
    processed: 0,
    failed: 0,
    ...snapshot
  }, { startedAt });
  return true;
}
function offlineRevision(message) {
  if (message?.revision?.rebuild === true) return true;
  const rawKind = message?.job_kind ?? message?.job?.job_kind;
  if (rawKind == null || rawKind === "") return false;
  return String(rawKind).toLowerCase() !== "live";
}
async function sendQueueMessages(queue, messages) {
  if (!messages.length) return;
  if (!queue?.send && typeof queue?.sendBatch !== "function") {
    throw new Error("MINUTE_LIVE_DERIVE_QUEUE binding is missing");
  }
  if (typeof queue.sendBatch === "function") {
    await queue.sendBatch(messages.map((body) => ({ body, contentType: "json" })));
    return;
  }
  await Promise.all(messages.map((body) => queue.send(body, JSON_QUEUE_SEND_OPTIONS)));
}
async function dispatchPendingMinuteFacts(env, dependencies = EMPTY_DEPENDENCIES, ctx = null) {
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  if (!queue?.send && typeof queue?.sendBatch !== "function") {
    throw new Error("MINUTE_LIVE_DERIVE_QUEUE binding is missing");
  }
  const startedAt = Number(dependencies.now) || Date.now();
  const loadFacts = dependencies.load || pendingMinuteDeriveTriggers;
  const loadRevisions = dependencies.loadRevisionRecovery || pendingSparseRevisionTasks;
  const factLimit = positiveInteger(env.DERIVE_DISPATCH_LIMIT, 5, 20);
  const recoveryLimit = positiveInteger(env.DERIVE_REVISION_RECOVERY_LIMIT, 1, 5);
  const [triggers, revisionRecoveries] = await Promise.all([
    loadFacts(env, { limit: factLimit }),
    loadRevisions(env, { limit: recoveryLimit, now: startedAt })
  ]);
  const liveTriggers = triggers.filter((message) => !offlineRevision(message));
  const liveRecoveries = revisionRecoveries.filter((message) => !offlineRevision(message));
  await sendQueueMessages(queue, [...liveTriggers, ...liveRecoveries]);
  if (liveRecoveries.length) {
    const mark = dependencies.markRevisionRecovery || markSparseRevisionRecoveryDispatched;
    await mark(env, liveRecoveries.map((message) => message?.revision?.revision_id), startedAt);
  }
  const retiredOffline = triggers.length + revisionRecoveries.length - liveTriggers.length - liveRecoveries.length;
  const summary = {
    event: "minute_live_derive_recovery_dispatch",
    dispatched: liveTriggers.length,
    revision_recoveries: liveRecoveries.length,
    live_messages: liveTriggers.length + liveRecoveries.length,
    retired_offline_messages: retiredOffline,
    rebuild_messages: 0,
    limit: factLimit,
    recovery_limit: recoveryLimit
  };
  const stateTask = recordDeriveDispatchState(env, summary, startedAt, dependencies).catch((error) => {
    console.warn(JSON.stringify({
      event: "minute_derive_dispatch_state_failed",
      error: String(error?.message || error).slice(0, 800)
    }));
  });
  if (typeof ctx?.waitUntil === "function") ctx.waitUntil(stateTask);
  else await stateTask;
  console.log(JSON.stringify(summary));
  return summary;
}
var DERIVE_STATE_CHECKPOINT_MS, DERIVE_POLL_INTERVAL_MS, deriveDispatchStateDependenciesPromise;
var init_minute_maintenance_entry = __esm({
  "src/minute-maintenance-entry.js"() {
    init_minute_derive_trigger();
    init_minute_revision_recovery();
    init_shared_utils();
    DERIVE_STATE_CHECKPOINT_MS = 20 * 6e4;
    DERIVE_POLL_INTERVAL_MS = 5 * 6e4;
    deriveDispatchStateDependenciesPromise = null;
    __name(defaultDeriveDispatchStateDependencies, "defaultDeriveDispatchStateDependencies");
    __name(deriveDispatchStateCheckpointDue, "deriveDispatchStateCheckpointDue");
    __name(recordDeriveDispatchState, "recordDeriveDispatchState");
    __name(offlineRevision, "offlineRevision");
    __name(sendQueueMessages, "sendQueueMessages");
    __name(dispatchPendingMinuteFacts, "dispatchPendingMinuteFacts");
  }
});

// src/sh-traffic-guard.js
var ORIGIN = "https://production1.stationhead.com";
var AUTH_PAGE_URL = "https://www.stationhead.com/c/ilys";
var OFFICIAL_IDLE_PATH = "/station/handle/sakurazaka46jp/guest";
var MAX_REQUESTS_PER_MINUTE = 10;
var MAX_STATION_REQUESTS_PER_MINUTE = 2;
var MAX_AUTH_REQUESTS_PER_MINUTE = 2;
var MAX_CHAT_ITEMS = 50;
var REQUEST_TIMEOUT_MS = 8e3;
var FAILURE_BACKOFF_MS = 6e4;
var MAX_ENTRIES = 64;
function trim(map) {
  while (map.size > MAX_ENTRIES) map.delete(map.keys().next().value);
}
__name(trim, "trim");
function methodOf(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
__name(methodOf, "methodOf");
function bodyOf(input, init) {
  if (init?.body == null) return input instanceof Request ? null : "";
  return typeof init.body === "string" ? init.body.trim() : null;
}
__name(bodyOf, "bodyOf");
function headersOf(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
__name(headersOf, "headersOf");
function policy(url, method, body) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (method === "GET" && /^\/channels\/alias\/[^/]+$/i.test(path)) {
    return { cache: true, name: "channel", budget: "data" };
  }
  if (method === "GET" && /^\/station\/[^/]+\/chatHistory$/i.test(path)) {
    const limit = Math.max(1, Number(url.searchParams.get("limit")) || MAX_CHAT_ITEMS);
    url.searchParams.set("limit", String(Math.min(limit, MAX_CHAT_ITEMS)));
    return { cache: true, name: "chat", budget: "data" };
  }
  if (method === "POST" && /^\/station\/handle\/[^/]+\/guest$/i.test(path)) {
    if (body !== "" && body !== "{}") return null;
    return {
      cache: true,
      name: "station",
      budget: "station",
      idleNotFound: path.toLowerCase() === OFFICIAL_IDLE_PATH
    };
  }
  if (method === "GET" && path === "/account" && url.searchParams.has("ids")) {
    return { cache: true, name: "account", budget: "data" };
  }
  if (method === "POST" && path === "/web/token" && body === "") {
    return { cache: false, name: "token", budget: "auth" };
  }
  if (method === "POST" && path === "/web/guest/login" && body === "") {
    return { cache: false, name: "login", budget: "auth" };
  }
  return null;
}
__name(policy, "policy");
function localResponse(status, reason, retryAfter = 0) {
  const headers = { "cache-control": "no-store", "x-sh-traffic-guard": reason };
  if (retryAfter > 0) headers["retry-after"] = String(Math.max(1, Math.ceil(retryAfter / 1e3)));
  return new Response("", { status, headers });
}
__name(localResponse, "localResponse");
function signalWithTimeout(signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  if (!signal) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}
__name(signalWithTimeout, "signalWithTimeout");
function retryable(status) {
  const code = Number(status);
  return code === 408 || code === 425 || code === 429 || code >= 500;
}
__name(retryable, "retryable");
function nullBodyStatus(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
__name(nullBodyStatus, "nullBodyStatus");
async function normalizeIdleGuestResponse(response, rule) {
  if (!rule?.idleNotFound || Number(response?.status) !== 404) return response;
  const body = await response.clone().text().catch(() => "");
  let payload = null;
  try {
    payload = body ? JSON.parse(body) : null;
  } catch {
    return response;
  }
  const error = payload?.error || {};
  if (String(error.code || "") !== "1001" || !/not in database/i.test(String(error.detail || ""))) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-sh-broadcast-state", "idle");
  return new Response("{}", { status: 200, headers });
}
__name(normalizeIdleGuestResponse, "normalizeIdleGuestResponse");
async function responseSnapshot(response) {
  const status = Number(response?.status || 0);
  return {
    status,
    statusText: String(response?.statusText || ""),
    headers: [...new Headers(response?.headers || void 0).entries()],
    body: nullBodyStatus(status) ? null : await response.arrayBuffer()
  };
}
__name(responseSnapshot, "responseSnapshot");
function responseFromSnapshot(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
__name(responseFromSnapshot, "responseFromSnapshot");
function requestBudget(rule) {
  if (rule.budget === "auth") return MAX_AUTH_REQUESTS_PER_MINUTE;
  if (rule.budget === "station") return MAX_STATION_REQUESTS_PER_MINUTE;
  return MAX_REQUESTS_PER_MINUTE;
}
__name(requestBudget, "requestBudget");
function budgetReason(rule) {
  if (rule.budget === "auth") return "auth-minute-budget-exhausted";
  if (rule.budget === "station") return "station-minute-budget-exhausted";
  return "minute-budget-exhausted";
}
__name(budgetReason, "budgetReason");
function createShTrafficGuard(nextFetch, nowFn = Date.now) {
  if (typeof nextFetch !== "function") throw new TypeError("nextFetch must be a function");
  const reads = /* @__PURE__ */ new Map();
  const retryAtByKey = /* @__PURE__ */ new Map();
  let activeMinute = -1;
  let dataRequestCount = 0;
  let stationRequestCount = 0;
  let authRequestCount = 0;
  return /* @__PURE__ */ __name(async function shTrafficGuard(input, init = {}) {
    let url;
    try {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
      url = new URL(raw);
    } catch {
      return nextFetch(input, init);
    }
    if (url.origin !== ORIGIN) return nextFetch(input, init);
    const method = methodOf(input, init);
    const body = bodyOf(input, init);
    const rule = policy(url, method, body);
    if (!rule) {
      console.warn(JSON.stringify({ event: "sh_route_rejected", method, path: url.pathname }));
      return localResponse(405, "route-not-allowed");
    }
    const now = Number(nowFn()) || Date.now();
    const minute = Math.floor(now / 6e4);
    if (minute !== activeMinute) {
      activeMinute = minute;
      dataRequestCount = 0;
      stationRequestCount = 0;
      authRequestCount = 0;
      reads.clear();
    }
    const headers = headersOf(input, init);
    if (rule.budget === "auth") {
      headers.set("referer", AUTH_PAGE_URL);
      headers.set("origin", "https://www.stationhead.com");
    }
    const key = [
      method,
      url.toString(),
      body || "",
      headers.get("sth-device-uid") || "",
      headers.get("authorization") || ""
    ].join("\n");
    const retryAt = Number(retryAtByKey.get(key) || 0);
    if (retryAt > now) return localResponse(503, "temporary-backoff", retryAt - now);
    if (retryAt) retryAtByKey.delete(key);
    const cached = rule.cache ? reads.get(key) : null;
    if (cached) return responseFromSnapshot(cached);
    const requestLimit = requestBudget(rule);
    const requestCount = rule.budget === "auth" ? authRequestCount : rule.budget === "station" ? stationRequestCount : dataRequestCount;
    if (requestCount >= requestLimit) {
      const wait = 6e4 - now % 6e4;
      const reason = budgetReason(rule);
      console.warn(JSON.stringify({
        event: "sh_request_budget_exhausted",
        budget: rule.budget,
        limit: requestLimit,
        route: rule.name
      }));
      return localResponse(429, reason, wait);
    }
    if (rule.budget === "auth") authRequestCount += 1;
    else if (rule.budget === "station") stationRequestCount += 1;
    else dataRequestCount += 1;
    const requestInput = input instanceof Request ? new Request(url.toString(), input) : url.toString();
    const requestInit = {
      ...init,
      headers,
      signal: signalWithTimeout(init?.signal)
    };
    try {
      const response = await nextFetch(requestInput, requestInit);
      const normalized = await normalizeIdleGuestResponse(response, rule);
      const snapshot = await responseSnapshot(normalized);
      if (retryable(snapshot.status)) {
        retryAtByKey.set(key, (Number(nowFn()) || Date.now()) + FAILURE_BACKOFF_MS);
        trim(retryAtByKey);
        reads.delete(key);
      } else if (snapshot.status < 200 || snapshot.status >= 300) {
        reads.delete(key);
      } else {
        retryAtByKey.delete(key);
        if (rule.cache) {
          reads.set(key, snapshot);
          trim(reads);
        }
      }
      return responseFromSnapshot(snapshot);
    } catch (error) {
      retryAtByKey.set(key, (Number(nowFn()) || Date.now()) + FAILURE_BACKOFF_MS);
      trim(retryAtByKey);
      reads.delete(key);
      throw error;
    }
  }, "shTrafficGuard");
}
__name(createShTrafficGuard, "createShTrafficGuard");

// src/fetch-guard.js
var BLOCKED_HOSTS = /* @__PURE__ */ new Set([
  "itunes.apple.com"
]);
var OPTIONAL_HOSTS = /* @__PURE__ */ new Set([
  "open.spotify.com"
]);
var RESEND_HOST = "api.resend.com";
var RESEND_SUCCESS_TTL_MS = 60 * 6e4;
var OPTIONAL_TIMEOUT_MS = 5e3;
var OPTIONAL_FAILURE_BACKOFF_MS = 5 * 6e4;
var MAX_TRACKED_REQUESTS = 64;
var INSTALL_MARK = /* @__PURE__ */ Symbol.for("sh-monitor.optional-fetch-guard");
function requestUrl(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input?.url || "";
}
__name(requestUrl, "requestUrl");
function requestMethod(input, init) {
  return String(init?.method || input?.method || "GET").toUpperCase();
}
__name(requestMethod, "requestMethod");
function requestHeaders(input, init) {
  return new Headers(init?.headers || input?.headers || void 0);
}
__name(requestHeaders, "requestHeaders");
function blockedResponse(hostname) {
  return new Response("", {
    status: 410,
    headers: {
      "cache-control": "no-store",
      "x-sh-fetch-guard": `blocked:${hostname}`
    }
  });
}
__name(blockedResponse, "blockedResponse");
function failureResponse(hostname) {
  return new Response("", {
    status: 503,
    headers: {
      "retry-after": String(Math.ceil(OPTIONAL_FAILURE_BACKOFF_MS / 1e3)),
      "x-sh-fetch-guard": `backoff:${hostname}`
    }
  });
}
__name(failureResponse, "failureResponse");
function trimMap(map) {
  while (map.size > MAX_TRACKED_REQUESTS) map.delete(map.keys().next().value);
}
__name(trimMap, "trimMap");
function combinedSignal(original, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!original) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([original, timeout]);
  return original;
}
__name(combinedSignal, "combinedSignal");
function nullBodyStatus2(status) {
  const code = Number(status);
  return code === 101 || code === 204 || code === 205 || code === 304;
}
__name(nullBodyStatus2, "nullBodyStatus");
async function responseSnapshot2(response, method = "GET") {
  const status = Number(response.status || 0);
  return {
    status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    body: method === "HEAD" || nullBodyStatus2(status) ? null : await response.arrayBuffer()
  };
}
__name(responseSnapshot2, "responseSnapshot");
function responseFromSnapshot2(snapshot) {
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers
  });
}
__name(responseFromSnapshot2, "responseFromSnapshot");
function resendResponseFromSnapshot(snapshot, cacheStatus) {
  const headers = new Headers(snapshot.headers);
  headers.set("x-sh-resend-cache", cacheStatus);
  return new Response(snapshot.body == null ? null : snapshot.body.slice(0), {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers
  });
}
__name(resendResponseFromSnapshot, "resendResponseFromSnapshot");
function responseOk(snapshot) {
  return snapshot.status >= 200 && snapshot.status < 300;
}
__name(responseOk, "responseOk");
function createOptionalFetchGuard(nativeFetch, nowFn = Date.now) {
  if (typeof nativeFetch !== "function") throw new TypeError("nativeFetch must be a function");
  const failures = /* @__PURE__ */ new Map();
  const resendSuccesses = /* @__PURE__ */ new Map();
  const guardedFetch = /* @__PURE__ */ __name(async (input, init = {}) => {
    const rawUrl = requestUrl(input);
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return nativeFetch(input, init);
    }
    if (BLOCKED_HOSTS.has(url.hostname)) return blockedResponse(url.hostname);
    const method = requestMethod(input, init);
    const now = Number(nowFn()) || Date.now();
    if (url.hostname === RESEND_HOST && method === "POST") {
      const idempotencyKey = requestHeaders(input, init).get("idempotency-key")?.trim();
      if (!idempotencyKey) return nativeFetch(input, init);
      const successKey = `${url.toString()}
${idempotencyKey}`;
      const cached = resendSuccesses.get(successKey);
      if (cached && cached.expiresAt > now) {
        return resendResponseFromSnapshot(cached.snapshot, "hit");
      }
      if (cached) resendSuccesses.delete(successKey);
      const response = await nativeFetch(input, init);
      const snapshot = await responseSnapshot2(response, method);
      if (responseOk(snapshot)) {
        resendSuccesses.set(successKey, {
          snapshot,
          expiresAt: (Number(nowFn()) || Date.now()) + RESEND_SUCCESS_TTL_MS
        });
        trimMap(resendSuccesses);
      }
      return resendResponseFromSnapshot(snapshot, "miss");
    }
    if (!OPTIONAL_HOSTS.has(url.hostname)) return nativeFetch(input, init);
    const key = `${method}
${url.toString()}`;
    const retryAt = Number(failures.get(key) || 0);
    if (retryAt > now) return failureResponse(url.hostname);
    if (retryAt) failures.delete(key);
    const requestInit = {
      ...init,
      signal: combinedSignal(init?.signal, OPTIONAL_TIMEOUT_MS)
    };
    try {
      const response = await nativeFetch(input, requestInit);
      const snapshot = await responseSnapshot2(response, method);
      if (responseOk(snapshot)) failures.delete(key);
      else {
        failures.set(key, (Number(nowFn()) || Date.now()) + OPTIONAL_FAILURE_BACKOFF_MS);
        trimMap(failures);
      }
      return responseFromSnapshot2(snapshot);
    } catch (error) {
      failures.set(key, (Number(nowFn()) || Date.now()) + OPTIONAL_FAILURE_BACKOFF_MS);
      trimMap(failures);
      throw error;
    }
  }, "guardedFetch");
  Object.defineProperty(guardedFetch, INSTALL_MARK, { value: true });
  return guardedFetch;
}
__name(createOptionalFetchGuard, "createOptionalFetchGuard");
if (typeof globalThis.fetch === "function" && !globalThis.fetch[INSTALL_MARK]) {
  const optionalGuard = createOptionalFetchGuard(globalThis.fetch.bind(globalThis));
  const shGuard = createShTrafficGuard(optionalGuard);
  Object.defineProperty(shGuard, INSTALL_MARK, { value: true });
  globalThis.fetch = shGuard;
}

// src/buddies-collector-core.js
init_collector_failure();

// src/ingest-channel-optimized-entry.js
init_shared_utils();
var DEFER_COLLECTED_METADATA = Object.freeze({
  collectedMetadataDue: /* @__PURE__ */ __name(async () => false, "collectedMetadataDue")
});
var preparedModulesPromise;
var rawStagesPromise;
var legacyIngestPromise;
function loadPreparedModules() {
  return preparedModulesPromise ??= Promise.all([
    Promise.resolve().then(() => (init_ingest_prepared_channel(), ingest_prepared_channel_exports)),
    Promise.resolve().then(() => (init_queue_analysis_transfer(), queue_analysis_transfer_exports)),
    Promise.resolve().then(() => (init_snapshot_analysis_transfer(), snapshot_analysis_transfer_exports))
  ]);
}
__name(loadPreparedModules, "loadPreparedModules");
function loadRawStages() {
  return rawStagesPromise ??= Promise.resolve().then(() => (init_raw_collection_preparation(), raw_collection_preparation_exports));
}
__name(loadRawStages, "loadRawStages");
function loadLegacyIngest() {
  return legacyIngestPromise ??= Promise.resolve().then(() => (init_ingest_channel_entry(), ingest_channel_entry_exports));
}
__name(loadLegacyIngest, "loadLegacyIngest");
async function ingestRawCollection2(env, message, dependencies = EMPTY_DEPENDENCIES) {
  const version = message?.message_version;
  if (version === 3 || Number(version) === 3) {
    const [prepared2, queueAnalysis, snapshotAnalysis] = await loadPreparedModules();
    if (message.snapshot) {
      snapshotAnalysis.restoreSnapshotAnalysis(message.snapshot, message.snapshot_analysis);
    }
    if (message.queue) queueAnalysis.restoreQueueAnalysis(message.queue, message.queue_analysis);
    return prepared2.ingestPreparedRawCollection(env, message);
  }
  if (env?.INGEST_FINALIZE_QUEUE?.send && dependencies.inline !== true) {
    const stages = await loadRawStages();
    return stages.processRawNormalizeStage(env, message, dependencies);
  }
  const legacy = await loadLegacyIngest();
  return legacy.ingestRawCollection(env, message);
}
__name(ingestRawCollection2, "ingestRawCollection");

// src/primary-run-lock.js
init_collector_do_hot_state();
var SCOPE = "stationhead-primary-run";
var HOT_STATE_KEY = "lease:primary-run";
var DEFAULT_TTL_MS = 7e4;
var MIN_TTL_MS = 3e4;
var MAX_TTL_MS = 18e4;
var CLAIM_SQL = `INSERT INTO sh_primary_run_lock (scope,holder_id,claimed_at,lease_until)
  VALUES (?,?,?,?)
  ON CONFLICT(scope) DO UPDATE SET
    holder_id=excluded.holder_id,claimed_at=excluded.claimed_at,lease_until=excluded.lease_until
  WHERE sh_primary_run_lock.lease_until<?
  RETURNING holder_id`;
var RELEASE_SQL = `UPDATE sh_primary_run_lock SET lease_until=? WHERE scope=? AND holder_id=?`;
function ttlMs(env = {}) {
  const configured = Number(env.PRIMARY_RUN_LOCK_TTL_MS ?? DEFAULT_TTL_MS);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_TTL_MS;
  return Math.max(MIN_TTL_MS, Math.min(MAX_TTL_MS, Math.trunc(configured)));
}
__name(ttlMs, "ttlMs");
function primaryRunLockEnabled(env = {}) {
  const configured = env.PRIMARY_RUN_LOCK_ENABLED;
  if (configured == null || configured === "") return true;
  return !["0", "false", "no", "off"].includes(String(configured).trim().toLowerCase());
}
__name(primaryRunLockEnabled, "primaryRunLockEnabled");
function hotStateAvailable(env = {}) {
  const api = env?.__COLLECTOR_DO_HOT_STATE;
  return api && typeof api.get === "function" && typeof api.put === "function";
}
__name(hotStateAvailable, "hotStateAvailable");
function noSuchTable(error) {
  return /no such table/i.test(String(error?.message || ""));
}
__name(noSuchTable, "noSuchTable");
async function claimHotStateLock(env, holderId, now) {
  const current = await getCollectorHotState(env, HOT_STATE_KEY);
  if (current && Number(current.lease_until) >= now) return false;
  await putCollectorHotState(env, HOT_STATE_KEY, {
    scope: SCOPE,
    holder_id: holderId,
    claimed_at: now,
    lease_until: now + ttlMs(env)
  });
  return true;
}
__name(claimHotStateLock, "claimHotStateLock");
async function releaseHotStateLock(env, holderId) {
  const current = await getCollectorHotState(env, HOT_STATE_KEY);
  if (!current || current.holder_id !== holderId) return false;
  return deleteCollectorHotState(env, HOT_STATE_KEY);
}
__name(releaseHotStateLock, "releaseHotStateLock");
async function claimPrimaryRunLock(env, holderId, now = Date.now()) {
  if (!primaryRunLockEnabled(env)) return true;
  if (hotStateAvailable(env)) {
    try {
      return await claimHotStateLock(env, holderId, now);
    } catch (error) {
      console.error(JSON.stringify({
        event: "primary_run_lock_do_claim_failed",
        error: String(error?.message || error).slice(0, 500)
      }));
      return true;
    }
  }
  if (!env?.DB) return true;
  try {
    const leaseUntil = now + ttlMs(env);
    const row = await env.DB.prepare(CLAIM_SQL).bind(SCOPE, holderId, now, leaseUntil, now).first();
    return Boolean(row);
  } catch (error) {
    if (noSuchTable(error)) return true;
    console.error(JSON.stringify({
      event: "primary_run_lock_claim_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return true;
  }
}
__name(claimPrimaryRunLock, "claimPrimaryRunLock");
async function releasePrimaryRunLock(env, holderId, now = Date.now()) {
  if (!primaryRunLockEnabled(env)) return false;
  if (hotStateAvailable(env)) {
    try {
      return await releaseHotStateLock(env, holderId);
    } catch (error) {
      console.error(JSON.stringify({
        event: "primary_run_lock_do_release_failed",
        error: String(error?.message || error).slice(0, 500)
      }));
      return false;
    }
  }
  if (!env?.DB) return false;
  try {
    const result = await env.DB.prepare(RELEASE_SQL).bind(now, SCOPE, holderId).run();
    return Number(result?.meta?.changes || 0) > 0;
  } catch (error) {
    if (noSuchTable(error)) return false;
    console.error(JSON.stringify({
      event: "primary_run_lock_release_failed",
      error: String(error?.message || error).slice(0, 500)
    }));
    return false;
  }
}
__name(releasePrimaryRunLock, "releasePrimaryRunLock");

// src/auth-state.js
init_collector_do_hot_state();
init_shared();
var DEFAULT_AUTH_STATE_ID = "stationhead";
var AUTH_CONTROL_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS sh_worker_auth_control (
  id TEXT PRIMARY KEY,
  last_attempt_at INTEGER,
  last_success_at INTEGER,
  last_error TEXT,
  lock_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
)`;
var AUTH_STATE_SQL = `SELECT
  collector_state.auth_token,collector_state.device_uid,collector_state.token_expires_at,
  collector_state.last_run_at AS collector_last_run_at,
  collector_state.last_success_at AS collector_last_success_at,
  collector_state.last_error AS collector_last_error,
  collector_state.last_channel_id AS collector_channel_id,
  collector_state.last_station_id AS collector_station_id,
  collector_state.updated_at AS collector_updated_at,
  auth_control.id AS control_id,auth_control.last_attempt_at,auth_control.last_success_at,
  auth_control.last_error,auth_control.lock_until
FROM (SELECT ? AS id) requested
LEFT JOIN sh_worker_collector_state collector_state ON collector_state.id=requested.id
LEFT JOIN sh_worker_auth_control auth_control ON auth_control.id=requested.id`;
var authControlSchemaReady = false;
function missingAuthControlTable(error) {
  return /no such table:\s*sh_worker_auth_control/i.test(String(error?.message || error));
}
__name(missingAuthControlTable, "missingAuthControlTable");
function normalizedStateId(stateId = DEFAULT_AUTH_STATE_ID) {
  return String(stateId || DEFAULT_AUTH_STATE_ID).trim().toLowerCase() || DEFAULT_AUTH_STATE_ID;
}
__name(normalizedStateId, "normalizedStateId");
function hotStateKey(stateId = DEFAULT_AUTH_STATE_ID) {
  const id = normalizedStateId(stateId);
  return id === DEFAULT_AUTH_STATE_ID ? COLLECTOR_DO_HOT_STATE.auth_key : `auth:${id}`;
}
__name(hotStateKey, "hotStateKey");
function fallbackCredentials(env = {}) {
  return {
    authToken: env.STATIONHEAD_AUTH_TOKEN || env.SH_AUTH_TOKEN,
    deviceUid: env.STATIONHEAD_DEVICE_UID || env.SH_DEVICE_UID
  };
}
__name(fallbackCredentials, "fallbackCredentials");
function refreshBeforeMs(env = {}) {
  const parsed = Number(env.AUTH_REFRESH_BEFORE_MS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 36e5;
}
__name(refreshBeforeMs, "refreshBeforeMs");
function parseAuthState(row, env = {}, stateId = DEFAULT_AUTH_STATE_ID) {
  const fallback = fallbackCredentials(env);
  const authToken = normalizeBearer(row?.auth_token || fallback.authToken);
  const deviceUid = String(row?.device_uid || fallback.deviceUid || "").trim();
  const collectorLastRunAt = Number(row?.collector_last_run_at || 0);
  return {
    id: normalizedStateId(stateId),
    authToken,
    deviceUid,
    tokenExpiresAt: Number(row?.token_expires_at || 0) || jwtExpiryMs(authToken),
    lastAttemptAt: Number(row?.last_attempt_at || 0),
    lastSuccessAt: Number(row?.last_success_at || 0),
    lastError: row?.last_error || null,
    lockUntil: Number(row?.lock_until || 0),
    controlExists: Boolean(row?.control_id),
    collectorLastRunAt,
    collectorLastSuccessAt: Number(row?.collector_last_success_at || 0),
    collectorLastError: row?.collector_last_error || null,
    collectorChannelId: Number(row?.collector_channel_id || 0) || null,
    collectorStationId: Number(row?.collector_station_id || 0) || null,
    collectorUpdatedAt: Number(row?.collector_updated_at || 0),
    collectorCheckpointAt: collectorLastRunAt
  };
}
__name(parseAuthState, "parseAuthState");
function validHotAuthState(value, env, stateId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = normalizedStateId(stateId);
  if (normalizedStateId(value.id) !== id) return null;
  const authToken = normalizeBearer(value.authToken);
  const deviceUid = String(value.deviceUid || "").trim();
  if (!authToken || !deviceUid) return null;
  const tokenExpiresAt = Number(value.tokenExpiresAt || 0) || jwtExpiryMs(authToken);
  if (tokenExpiresAt && tokenExpiresAt - Date.now() <= refreshBeforeMs(env)) return null;
  const collectorLastRunAt = Number(value.collectorLastRunAt || 0);
  return {
    ...value,
    id,
    authToken,
    deviceUid,
    tokenExpiresAt,
    lastAttemptAt: Number(value.lastAttemptAt || 0),
    lastSuccessAt: Number(value.lastSuccessAt || 0),
    lockUntil: Number(value.lockUntil || 0),
    controlExists: value.controlExists !== false,
    collectorLastRunAt,
    collectorLastSuccessAt: Number(value.collectorLastSuccessAt || 0),
    collectorChannelId: Number(value.collectorChannelId || 0) || null,
    collectorStationId: Number(value.collectorStationId || 0) || null,
    collectorUpdatedAt: Number(value.collectorUpdatedAt || 0),
    collectorCheckpointAt: Number(value.collectorCheckpointAt || collectorLastRunAt || 0)
  };
}
__name(validHotAuthState, "validHotAuthState");
async function cacheAuthState(env, stateId, state) {
  if (!state?.authToken || !state?.deviceUid) return false;
  return putCollectorHotState(env, hotStateKey(stateId), state);
}
__name(cacheAuthState, "cacheAuthState");
async function ensureAuthControlSchema(env) {
  if (!env?.DB) throw new Error("D1 binding is missing for auth control state");
  if (authControlSchemaReady) return false;
  await env.DB.prepare(AUTH_CONTROL_SCHEMA_SQL).run();
  authControlSchemaReady = true;
  return true;
}
__name(ensureAuthControlSchema, "ensureAuthControlSchema");
async function readAuthState(env, stateId = DEFAULT_AUTH_STATE_ID) {
  const hot = validHotAuthState(
    await getCollectorHotState(env, hotStateKey(stateId)),
    env,
    stateId
  );
  if (hot) return hot;
  try {
    const row = await env.DB.prepare(AUTH_STATE_SQL).bind(stateId).first();
    const state = parseAuthState(row, env, stateId);
    await cacheAuthState(env, stateId, state);
    return state;
  } catch (error) {
    if (!missingAuthControlTable(error)) throw error;
    await ensureAuthControlSchema(env);
    const row = await env.DB.prepare(AUTH_STATE_SQL).bind(stateId).first();
    const state = parseAuthState(row, env, stateId);
    await cacheAuthState(env, stateId, state);
    return state;
  }
}
__name(readAuthState, "readAuthState");
async function ensureAuthControlRow(env, stateId = DEFAULT_AUTH_STATE_ID, now = Date.now()) {
  await ensureAuthControlSchema(env);
  await env.DB.prepare(`INSERT OR IGNORE INTO sh_worker_auth_control (id,updated_at) VALUES (?,?)`).bind(stateId, now).run();
  await mergeCollectorHotState(env, hotStateKey(stateId), {
    id: normalizedStateId(stateId),
    controlExists: true
  });
}
__name(ensureAuthControlRow, "ensureAuthControlRow");

// src/raw-collector-entry.js
init_collector_config();
init_collector_failure();
init_shared();
init_stationhead_source_runtime();

// src/stationhead-guest-session.js
init_collector_config();
init_shared();
function positive(value, fallback, maximum = 3e4) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.trunc(parsed), maximum);
}
__name(positive, "positive");
function stationheadGuestHeaders({ authToken = "", deviceUid = "" } = {}, {
  appVersion = "1.0.0",
  referer = STATIONHEAD_AUTH_PAGE_URL
} = {}) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "ja,en-US;q=0.9,en;q=0.8",
    authorization: authToken ? `Bearer ${authToken}` : "",
    "app-platform": "web",
    "app-version": appVersion,
    "content-type": "application/json",
    origin: "https://www.stationhead.com",
    referer,
    "sth-device-uid": deviceUid,
    "user-agent": DEFAULT_USER_AGENT
  };
}
__name(stationheadGuestHeaders, "stationheadGuestHeaders");
async function acquireStationheadGuestSession({
  appVersion = "1.0.0",
  requestTimeoutMs = 8e3,
  verifyHandle = null
} = {}, fetchImpl = fetch) {
  const timeoutMs = positive(requestTimeoutMs, 8e3);
  const deviceUid = crypto.randomUUID();
  const headerConfig = { appVersion, referer: STATIONHEAD_AUTH_PAGE_URL };
  const tokenResponse = await fetchImpl(`${API_BASE}/web/token`, {
    method: "POST",
    headers: stationheadGuestHeaders({ deviceUid }, headerConfig),
    body: "",
    signal: AbortSignal.timeout(timeoutMs)
  });
  const authToken = normalizeBearer(tokenResponse.headers.get("authorization"));
  if (!tokenResponse.ok || !authToken) {
    throw new Error(`Stationhead guest token failed: ${tokenResponse.status}`);
  }
  const session = { authToken, deviceUid };
  const loginResponse = await fetchImpl(`${API_BASE}/web/guest/login`, {
    method: "POST",
    headers: stationheadGuestHeaders(session, headerConfig),
    body: "",
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!loginResponse.ok) {
    throw new Error(`Stationhead guest login failed: ${loginResponse.status}`);
  }
  const handle = String(verifyHandle || "").trim().toLowerCase();
  if (handle) {
    const verifyResponse = await fetchImpl(
      `${API_BASE}/station/handle/${encodeURIComponent(handle)}/guest`,
      {
        method: "POST",
        headers: stationheadGuestHeaders(session, headerConfig),
        body: "",
        signal: AbortSignal.timeout(timeoutMs)
      }
    );
    if (!verifyResponse.ok) {
      throw new Error(`Stationhead ${handle} auth verification failed: ${verifyResponse.status}`);
    }
    await verifyResponse.arrayBuffer().catch(() => {
    });
  }
  return {
    authToken,
    deviceUid,
    tokenExpiresAt: jwtExpiryMs(authToken) || null
  };
}
__name(acquireStationheadGuestSession, "acquireStationheadGuestSession");

// src/stationhead-collector-state-d1.js
var STATE_ID2 = "stationhead";
async function persistStationheadCollectorD1Credentials(db, session, now, stateId = STATE_ID2) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead collector D1 binding is missing");
  await db.prepare(`INSERT INTO sh_worker_collector_state(
      id,auth_token,device_uid,token_expires_at,updated_at
    ) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      auth_token=excluded.auth_token,device_uid=excluded.device_uid,
      token_expires_at=excluded.token_expires_at,updated_at=excluded.updated_at`).bind(stateId, session.authToken, session.deviceUid, session.tokenExpiresAt, now).run();
}
__name(persistStationheadCollectorD1Credentials, "persistStationheadCollectorD1Credentials");

// src/stationhead-auth-control.js
async function claimStationheadAuthRefresh(db, {
  stateId = "stationhead",
  now = Date.now(),
  lockMs = 6e4,
  cooldownMs = 0
} = {}) {
  if (typeof db?.prepare !== "function") throw new Error("Stationhead auth database is unavailable");
  const cooldown = Math.max(0, Math.trunc(Number(cooldownMs) || 0));
  const condition = cooldown > 0 ? " AND COALESCE(last_attempt_at,0)<=?" : "";
  const statement = db.prepare(`UPDATE sh_worker_auth_control
    SET lock_until=?,last_attempt_at=?,updated_at=?
    WHERE id=? AND COALESCE(lock_until,0)<?${condition}`);
  const args = [now + lockMs, now, now, stateId, now];
  if (cooldown > 0) args.push(now - cooldown);
  const result = await statement.bind(...args).run();
  return Number(result?.meta?.changes || 0) > 0;
}
__name(claimStationheadAuthRefresh, "claimStationheadAuthRefresh");
async function finishStationheadAuthRefresh(db, {
  stateId = "stationhead",
  now = Date.now(),
  error = null
} = {}) {
  await db.prepare(`UPDATE sh_worker_auth_control SET
      last_success_at=CASE WHEN ? IS NULL THEN ? ELSE last_success_at END,
      last_error=?,lock_until=0,updated_at=? WHERE id=?`).bind(error, now, error, now, stateId).run();
}
__name(finishStationheadAuthRefresh, "finishStationheadAuthRefresh");

// src/stationhead-collector-core.js
init_collector_config();
init_collector_payload();
init_shared();
init_shared_utils();
function text6(value, maximum = 128) {
  const parsed = String(value ?? "").trim().toLowerCase();
  return parsed ? parsed.slice(0, maximum) : null;
}
__name(text6, "text");
function robustHostIdentity(channel) {
  const station = channel?.current_station || {};
  const broadcastHosts = Array.isArray(station?.broadcast?.broadcasters) ? station.broadcast.broadcasters.filter((value) => value && typeof value === "object" && !Array.isArray(value) && value.is_host !== false) : [];
  const sources = [
    station.host,
    channel?.host,
    station.current_host,
    channel?.current_host,
    station.broadcaster,
    station.dj,
    station.account,
    station.host_account,
    station.owner,
    channel?.owner,
    ...broadcastHosts
  ].filter((value) => value && typeof value === "object" && !Array.isArray(value));
  const identities = sources.flatMap((value) => {
    const account = value.account;
    return account && typeof account === "object" && !Array.isArray(account) ? [account, value] : [value];
  });
  const accountId = identities.flatMap((value) => [value?.account_id, value?.id]).map(finiteNumber).find((value) => value != null) ?? null;
  const handle = identities.flatMap((value) => [value?.handle, value?.username]).map((value) => text6(value)).find(Boolean) || text6(station?.host_handle) || text6(station?.host_username) || text6(channel?.host_handle);
  return { accountId, handle };
}
__name(robustHostIdentity, "robustHostIdentity");
async function fetchStationheadChannelResponse(state, config2, fetchImpl = fetch) {
  const alias = String(config2?.channelAlias || "").trim();
  if (!alias) throw new Error("Stationhead channel alias is missing");
  const response = await fetchImpl(
    `${API_BASE}/channels/alias/${encodeURIComponent(alias)}`,
    {
      headers: shHeaders(state, config2),
      signal: AbortSignal.timeout(Math.max(1e3, Number(config2?.requestTimeoutMs) || 15e3))
    }
  );
  const refreshedAuthToken = normalizeBearer(response.headers.get("authorization"));
  return {
    response,
    refreshedAuthToken,
    tokenExpiresAt: refreshedAuthToken ? jwtExpiryMs(refreshedAuthToken) : null
  };
}
__name(fetchStationheadChannelResponse, "fetchStationheadChannelResponse");
function prepareStationheadSnapshot(channel, expectedAlias, previousState = {}) {
  validateChannelPayload(channel, expectedAlias);
  const state = {
    channelId: previousState?.channelId ?? null,
    stationId: previousState?.stationId ?? null
  };
  extractIds(channel, state);
  const snapshot = normalizeSnapshot(channel, state, { channelAlias: expectedAlias });
  const host = robustHostIdentity(channel);
  if (host.accountId != null) snapshot.host_account_id = host.accountId;
  if (host.handle) snapshot.host_handle = host.handle;
  return { state, snapshot };
}
__name(prepareStationheadSnapshot, "prepareStationheadSnapshot");
function prepareStationheadChannelPayload(channel, expectedAlias, previousState = {}) {
  const { state, snapshot } = prepareStationheadSnapshot(channel, expectedAlias, previousState);
  return { state, snapshot, queue: extractQueue(channel, state.stationId) };
}
__name(prepareStationheadChannelPayload, "prepareStationheadChannelPayload");

// src/raw-collector-entry.js
init_shared_utils();
var STATE_ID3 = "stationhead";
var RAW_COLLECTION_QUEUE_OPTIONS = Object.freeze({ contentType: "json" });
var SESSION_CACHE_TTL_MS = 5 * 6e4;
var sessionCache = /* @__PURE__ */ new WeakMap();
var messageEncoder2 = new TextEncoder();
var COMPATIBILITY_FALLBACK_STAGES = /* @__PURE__ */ new Set([
  "validate-channel",
  "extract-identifiers",
  "normalize-snapshot",
  "extract-queue"
]);
function authConfig(env) {
  return {
    requestTimeoutMs: Math.min(positiveNumber(env.REQUEST_TIMEOUT_MS, 8e3), 3e4),
    refreshBeforeMs: positiveNumber(env.AUTH_REFRESH_BEFORE_MS, 36e5),
    cooldownMs: positiveNumber(env.AUTH_REFRESH_COOLDOWN_MS, 3e5),
    lockMs: positiveNumber(env.AUTH_LOCK_MS, 6e4)
  };
}
__name(authConfig, "authConfig");
function collectorRequestConfig(env) {
  return {
    channelAlias: env.CHANNEL_ALIAS || "buddies",
    appVersion: env.STATIONHEAD_APP_VERSION || env.SH_APP_VERSION || "1.0.0",
    requestTimeoutMs: Math.min(positiveNumber(env.REQUEST_TIMEOUT_MS, 15e3), 3e4)
  };
}
__name(collectorRequestConfig, "collectorRequestConfig");
function sessionCacheKey(env) {
  const db = env?.DB;
  return db && (typeof db === "object" || typeof db === "function") ? db : null;
}
__name(sessionCacheKey, "sessionCacheKey");
function cachedSession(env, cfg, now = Date.now()) {
  const key = sessionCacheKey(env);
  if (!key) return null;
  const entry = sessionCache.get(key);
  if (!entry || entry.expiresAt <= now) {
    if (entry) sessionCache.delete(key);
    return null;
  }
  const state = entry.state;
  if (state.tokenExpiresAt && state.tokenExpiresAt - now <= cfg.refreshBeforeMs) {
    sessionCache.delete(key);
    return null;
  }
  return { ...state };
}
__name(cachedSession, "cachedSession");
function rememberSession(env, state, now = Date.now()) {
  const key = sessionCacheKey(env);
  if (key && state?.authToken && state?.deviceUid) {
    sessionCache.set(key, {
      expiresAt: now + SESSION_CACHE_TTL_MS,
      state: { ...state }
    });
  }
  return state;
}
__name(rememberSession, "rememberSession");
function forgetSession(env) {
  const key = sessionCacheKey(env);
  if (key) sessionCache.delete(key);
}
__name(forgetSession, "forgetSession");
async function claimAuthLock(env, cfg) {
  const now = Date.now();
  return claimStationheadAuthRefresh(env.DB, { stateId: STATE_ID3, now, lockMs: cfg.lockMs });
}
__name(claimAuthLock, "claimAuthLock");
async function finishAuthAttempt(env, error = null) {
  const now = Date.now();
  await finishStationheadAuthRefresh(env.DB, { stateId: STATE_ID3, now, error });
}
__name(finishAuthAttempt, "finishAuthAttempt");
async function acquireSession(env) {
  const cfg = authConfig(env);
  const collectionConfig = configFromEnv(env);
  const session = await acquireStationheadGuestSession({
    appVersion: collectionConfig.appVersion,
    requestTimeoutMs: cfg.requestTimeoutMs
  });
  const now = Date.now();
  await persistStationheadCollectorD1Credentials(env.DB, session, now, STATE_ID3);
  await finishAuthAttempt(env);
  return readAuthState(env, STATE_ID3);
}
__name(acquireSession, "acquireSession");
async function ensureSession(env) {
  const cfg = authConfig(env);
  const now = Date.now();
  const cached = cachedSession(env, cfg, now);
  if (cached) return cached;
  let state = await readAuthState(env, STATE_ID3);
  if (!state.controlExists) {
    await ensureAuthControlRow(env, STATE_ID3, now);
    state = { ...state, controlExists: true };
  }
  const ready = Boolean(state.authToken && state.deviceUid);
  const expiresSoon = Boolean(state.tokenExpiresAt && state.tokenExpiresAt - now <= cfg.refreshBeforeMs);
  if (ready && !expiresSoon) return rememberSession(env, state, now);
  if (ready && state.lastSuccessAt && now - state.lastSuccessAt < cfg.cooldownMs) {
    return rememberSession(env, state, now);
  }
  if (!await claimAuthLock(env, cfg)) {
    state = await readAuthState(env, STATE_ID3);
    if (state.authToken && state.deviceUid) return rememberSession(env, state, now);
    throw new Error("Stationhead auth refresh is locked");
  }
  try {
    state = await acquireSession(env);
    return rememberSession(env, state, now);
  } catch (error) {
    forgetSession(env);
    await finishAuthAttempt(env, String(error?.message || error).slice(0, 800)).catch(() => {
    });
    throw error;
  }
}
__name(ensureSession, "ensureSession");
function setPreparationFallback(base, detail) {
  Object.defineProperty(base, "preparation_fallback", {
    value: Object.freeze(detail),
    enumerable: false,
    configurable: true
  });
  return base;
}
__name(setPreparationFallback, "setPreparationFallback");
function rawMessage(base, body, fallback = null) {
  base.message_version = 1;
  base.body = body;
  if (fallback) setPreparationFallback(base, fallback);
  return base;
}
__name(rawMessage, "rawMessage");
async function directPreparedMessage(base, body, config2, env) {
  let channel;
  try {
    channel = JSON.parse(body);
  } catch (error) {
    return rawMessage(base, body, {
      reason: "invalid-json",
      stage: "parse-channel-json",
      error: sanitizeFailureDetail(error?.message || error)
    });
  }
  if (!channel || typeof channel !== "object" || Array.isArray(channel)) {
    return rawMessage(base, body, {
      reason: "invalid-payload-shape",
      stage: "validate-channel-root",
      error: "channel payload must be an object"
    });
  }
  let stage = "load-preparation-modules";
  try {
    const [queueAnalysis, materialization, snapshotAnalysis] = await Promise.all([
      Promise.resolve().then(() => (init_queue_analysis_transfer(), queue_analysis_transfer_exports)),
      Promise.resolve().then(() => (init_queue_materialization(), queue_materialization_exports)),
      Promise.resolve().then(() => (init_snapshot_analysis_transfer(), snapshot_analysis_transfer_exports))
    ]);
    const state = {
      channelId: base.auth?.collectorChannelId ?? null,
      stationId: base.auth?.collectorStationId ?? null
    };
    stage = "normalize-snapshot";
    const prepared2 = prepareStationheadChannelPayload(
      channel,
      config2.channelAlias,
      state
    );
    const snapshot = prepared2.snapshot;
    const fullQueue = prepared2.queue;
    stage = "analyze-payload";
    const [preparedSnapshot, preparedQueue] = await Promise.all([
      snapshotPersistenceDue(env, base.observed_at) ? snapshotAnalysis.prepareSnapshotAnalysis(snapshot) : null,
      queueAnalysis.prepareQueueAnalysis(fullQueue)
    ]);
    stage = "materialize-queue";
    const materialized = await materialization.prepareMaterializedQueue(
      env?.DB,
      fullQueue,
      preparedQueue,
      env
    );
    base.message_version = 3;
    base.snapshot = snapshot;
    base.queue = materialized.queue;
    if (preparedSnapshot) base.snapshot_analysis = preparedSnapshot;
    if (materialized.analysis) base.queue_analysis = materialized.analysis;
    return base;
  } catch (error) {
    const detail = sanitizeFailureDetail(error?.message || error);
    const reason = String(error?.code || error?.name || "prepared-message-failed").slice(0, 120);
    if (!COMPATIBILITY_FALLBACK_STAGES.has(stage)) {
      console.error(JSON.stringify({
        event: "raw_collection_preparation_failed",
        observed_at: base.observed_at,
        reason,
        stage,
        error: detail
      }));
      const failure = new Error(`prepared collection failed at ${stage}: ${detail}`);
      failure.name = "PreparedCollectionError";
      failure.code = "PREPARED_COLLECTION_FAILED";
      failure.stage = stage;
      throw failure;
    }
    base.message_version = 2;
    base.channel = channel;
    setPreparationFallback(base, { reason, stage, error: detail });
    return base;
  }
}
__name(directPreparedMessage, "directPreparedMessage");
function ingestMetrics(result) {
  if (!result || typeof result !== "object") return {};
  return {
    snapshot_inserted: result.snapshot_inserted === true,
    snapshot_skipped: result.snapshot_skipped === true,
    queue_items_written: Number(result.queue_items_written || 0),
    like_observations_written: Number(result.like_observations_written || 0),
    materialization_state_written: result.materialization_state_written === true,
    d1_rows_written_estimate: Number(result.d1_rows_written_estimate || 0),
    queue_send_attempts: Number(result.queue_send_attempts || 0),
    queue_send_ms: Number(result.queue_send_ms || 0),
    outbox_rows_written: Number(result.outbox_rows_written || 0),
    outbox_rows_deleted: Number(result.outbox_rows_deleted || 0),
    outbox_rows_quarantined: Number(result.outbox_rows_quarantined || 0),
    outbox_backoff_ms: Number(result.outbox_backoff_ms || 0),
    pending_flushed: Number(result.pending_flushed || 0)
  };
}
__name(ingestMetrics, "ingestMetrics");
async function collectRawChannel(env, dependencies = {}) {
  const inlinePipeline = enabled(env?.COLLECTOR_INLINE_PIPELINE_ENABLED);
  const rawCollectionQueue = env?.RAW_COLLECTION_QUEUE;
  const ingestInline = dependencies.ingestRawCollection;
  if (inlinePipeline && typeof ingestInline !== "function") {
    throw new Error("inline raw collection ingest handler is missing");
  }
  if (!inlinePipeline && typeof rawCollectionQueue?.send !== "function") {
    throw new Error("RAW_COLLECTION_QUEUE binding is missing");
  }
  const state = await (dependencies.ensureSession || ensureSession)(env);
  const inlinePreparation = inlinePipeline || !env.DB && dependencies.inlinePreparation !== false;
  const config2 = inlinePreparation ? configFromEnv(env) : collectorRequestConfig(env);
  const observedAt = Date.now();
  const request = await fetchStationheadChannelResponse(
    state,
    config2,
    dependencies.fetch || fetch
  );
  const { response } = request;
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) forgetSession(env);
    throw new Error(`Stationhead API ${response.status}: channel`);
  }
  const body = await response.text();
  const payloadBytes = messageEncoder2.encode(body).byteLength;
  const refreshed = request.refreshedAuthToken;
  const persistCredentials = !state.collectorUpdatedAt || Boolean(refreshed && refreshed !== state.authToken);
  const activeToken = refreshed || state.authToken;
  const activeExpiry = refreshed ? jwtExpiryMs(refreshed) : state.tokenExpiresAt;
  const base = {
    message_type: "stationhead-raw-channel",
    observed_at: observedAt,
    channel_alias: config2.channelAlias,
    persist_credentials: persistCredentials,
    auth: {
      authToken: activeToken,
      deviceUid: state.deviceUid,
      tokenExpiresAt: activeExpiry,
      collectorLastRunAt: state.collectorLastRunAt,
      collectorLastSuccessAt: state.collectorLastSuccessAt,
      collectorLastError: state.collectorLastError,
      collectorChannelId: state.collectorChannelId,
      collectorStationId: state.collectorStationId
    }
  };
  const message = inlinePreparation ? await directPreparedMessage(base, body, config2, env) : rawMessage(base, body);
  const fallback = message.preparation_fallback || null;
  if (fallback) {
    console.warn(JSON.stringify({
      event: "raw_collection_preparation_fallback",
      observed_at: observedAt,
      message_version: Number(message.message_version || 0),
      reason: fallback.reason,
      stage: fallback.stage,
      error: fallback.error
    }));
  }
  const ingestResult = inlinePipeline ? await ingestInline(env, message, { inline: true }) : await rawCollectionQueue.send(message, RAW_COLLECTION_QUEUE_OPTIONS);
  const registerInitialFollower = stationheadInitialFollowerRegistrar(config2.channelAlias);
  if (registerInitialFollower && message.snapshot) {
    await registerInitialFollower(env, message.snapshot, observedAt, {
      auth_token: activeToken,
      device_uid: state.deviceUid
    }).catch((error) => console.warn(JSON.stringify({
      event: "stationhead_initial_followers_failed",
      channel_alias: config2.channelAlias,
      error: String(error?.message || error).slice(0, 300)
    })));
  }
  rememberSession(env, {
    ...state,
    authToken: activeToken,
    tokenExpiresAt: activeExpiry,
    collectorLastRunAt: observedAt,
    collectorLastSuccessAt: observedAt,
    collectorLastError: null,
    collectorUpdatedAt: state.collectorUpdatedAt || observedAt
  }, observedAt);
  let queueTotalTracks = 0;
  let queueMaterializedTracks = 0;
  if (inlinePreparation) {
    const queue = message.queue;
    const trackCount = queue?.tracks?.length || 0;
    queueTotalTracks = Number(queue?.total_track_count || trackCount);
    queueMaterializedTracks = Number(queue?.materialized_track_count || trackCount);
  }
  const metrics = ingestMetrics(ingestResult);
  const event = inlinePipeline ? "raw_collection_completed_inline" : "raw_collection_enqueued";
  console.log(JSON.stringify({
    event,
    observed_at: observedAt,
    payload_chars: body.length,
    payload_bytes: payloadBytes,
    queue_total_tracks: queueTotalTracks,
    queue_materialized_tracks: queueMaterializedTracks,
    prepared_fallback: fallback ? 1 : 0,
    prepared_fallback_reason: fallback?.reason || null,
    prepared_fallback_stage: fallback?.stage || null,
    ...metrics
  }));
  return {
    inline: inlinePipeline,
    message_version: Number(message.message_version || 0),
    observed_at: observedAt,
    payload_bytes: payloadBytes,
    queue_total_tracks: queueTotalTracks,
    queue_materialized_tracks: queueMaterializedTracks,
    prepared_fallback: fallback ? 1 : 0,
    prepared_fallback_reason: fallback?.reason || null,
    prepared_fallback_stage: fallback?.stage || null,
    ...metrics
  };
}
__name(collectRawChannel, "collectRawChannel");

// src/runtime-env.js
init_stationhead_source();

// src/collector-d1-cache.js
init_collector_do_hot_state();
var RAW_STATEMENT2 = /* @__PURE__ */ Symbol("collector-d1-cache-raw-statement");
var STATEMENT_SQL = /* @__PURE__ */ Symbol("collector-d1-cache-statement-sql");
var CACHED_DATABASE = /* @__PURE__ */ Symbol("collector-d1-cache-database");
var DEFAULT_QUEUE_CURRENT_CACHE_MS = 60 * 6e4;
var DEFAULT_MATERIALIZATION_CACHE_MS = 5 * 6e4;
var MAX_CACHE_MS = 6 * 60 * 6e4;
var databaseStates = /* @__PURE__ */ new WeakMap();
function positiveInteger11(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.min(Math.trunc(parsed), MAX_CACHE_MS) : fallback;
}
__name(positiveInteger11, "positiveInteger");
function normalizedSql(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
__name(normalizedSql, "normalizedSql");
function readCategory(sql) {
  const source = normalizedSql(sql);
  if (/FROM sh_queue_materialization_state WHERE station_id\s*=\s*\?/i.test(source)) {
    return "materialization";
  }
  if (/FROM sh_queue_current current WHERE current\.station_id IS \?/i.test(source)) {
    return "queue-current";
  }
  return null;
}
__name(readCategory, "readCategory");
function cacheDurationMs(category, env = {}) {
  if (category === "materialization") {
    return positiveInteger11(
      env.COLLECTOR_D1_MATERIALIZATION_CACHE_MS,
      DEFAULT_MATERIALIZATION_CACHE_MS
    );
  }
  return positiveInteger11(
    env.COLLECTOR_D1_QUEUE_CURRENT_CACHE_MS,
    DEFAULT_QUEUE_CURRENT_CACHE_MS
  );
}
__name(cacheDurationMs, "cacheDurationMs");
function cacheIdentity(category, params, args) {
  return `${category}:${JSON.stringify([params, args])}`;
}
__name(cacheIdentity, "cacheIdentity");
function copyValue2(value) {
  if (Array.isArray(value)) return value.map(copyValue2);
  if (value && typeof value === "object") return { ...value };
  return value;
}
__name(copyValue2, "copyValue");
function clearCategory(state, category) {
  for (const key of state.cache.keys()) {
    if (key.startsWith(`${category}:`)) state.cache.delete(key);
  }
}
__name(clearCategory, "clearCategory");
function isReadOnly(sql) {
  return /^\s*(?:SELECT|PRAGMA|EXPLAIN)\b/i.test(String(sql || ""));
}
__name(isReadOnly, "isReadOnly");
function invalidatedCategories(sql) {
  if (isReadOnly(sql)) return [];
  const source = normalizedSql(sql);
  const categories = [];
  if (/sh_queue_materialization_state/i.test(source)) categories.push("materialization");
  if (/sh_queue_(?:current|snapshots)/i.test(source)) categories.push("queue-current");
  return categories;
}
__name(invalidatedCategories, "invalidatedCategories");
async function generation(state, category) {
  if (state.generations.has(category)) return state.generations.get(category);
  const stored = await getCollectorHotState(state.env, `d1-cache-generation:${category}`);
  const value = Math.max(0, Math.trunc(Number(stored?.value ?? stored) || 0));
  state.generations.set(category, value);
  return value;
}
__name(generation, "generation");
async function invalidateForSql(state, sql) {
  for (const category of invalidatedCategories(sql)) {
    clearCategory(state, category);
    const next = await generation(state, category) + 1;
    state.generations.set(category, next);
    await putCollectorHotState(state.env, `d1-cache-generation:${category}`, { value: next });
  }
}
__name(invalidateForSql, "invalidateForSql");
async function persistentCacheEntry(state, identity2, category) {
  const version = await generation(state, category);
  const key = `d1-cache:${version}:${identity2}`;
  const entry = await getCollectorHotState(state.env, key);
  return { key, entry };
}
__name(persistentCacheEntry, "persistentCacheEntry");
async function readCached(state, identity2, category) {
  const now = Date.now();
  const memory = state.cache.get(identity2);
  if (memory && memory.expires_at > now) return { hit: true, value: copyValue2(memory.value) };
  const { key, entry } = await persistentCacheEntry(state, identity2, category);
  if (!entry || Number(entry.expires_at || 0) <= now) return { hit: false, key };
  state.cache.set(identity2, {
    value: copyValue2(entry.value),
    expires_at: Number(entry.expires_at)
  });
  return { hit: true, value: copyValue2(entry.value), key };
}
__name(readCached, "readCached");
async function writeCached(state, identity2, category, value, key = null) {
  const expiresAt = Date.now() + cacheDurationMs(category, state.env);
  const entry = { value: copyValue2(value), expires_at: expiresAt };
  state.cache.set(identity2, entry);
  const persistentKey = key || (await persistentCacheEntry(state, identity2, category)).key;
  await putCollectorHotState(state.env, persistentKey, entry);
}
__name(writeCached, "writeCached");
function wrapStatement3(statement, sql, params, state) {
  return new Proxy(statement, {
    get(target, property) {
      if (property === RAW_STATEMENT2) return target;
      if (property === STATEMENT_SQL) return sql;
      if (property === "bind") {
        return (...values) => wrapStatement3(target.bind(...values), sql, values, state);
      }
      if (property === "first") {
        return async (...args) => {
          const category = readCategory(sql);
          if (!category) return target.first(...args);
          const identity2 = cacheIdentity(category, params, args);
          const cached = await readCached(state, identity2, category);
          if (cached.hit) return cached.value;
          const value2 = await target.first(...args);
          await writeCached(state, identity2, category, value2, cached.key);
          return value2;
        };
      }
      if (property === "run") {
        return async (...args) => {
          const result = await target.run(...args);
          const changes = result?.meta?.changes;
          if (changes == null || Number(changes) > 0) await invalidateForSql(state, sql);
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
__name(wrapStatement3, "wrapStatement");
function createDatabaseProxy(db, state) {
  return new Proxy(db, {
    get(target, property) {
      if (property === CACHED_DATABASE) return true;
      if (property === "prepare") {
        return (sql) => wrapStatement3(target.prepare(sql), String(sql || ""), [], state);
      }
      if (property === "batch") {
        return async (statements) => {
          const source = Array.isArray(statements) ? statements : [];
          const result = await target.batch(source.map((statement) => statement?.[RAW_STATEMENT2] || statement));
          for (const [index, statement] of source.entries()) {
            const changes = result?.[index]?.meta?.changes;
            if (changes == null || Number(changes) > 0) {
              await invalidateForSql(state, statement?.[STATEMENT_SQL] || "");
            }
          }
          return result;
        };
      }
      if (property === "exec") {
        return async (...args) => {
          const result = await target.exec(...args);
          state.cache.clear();
          state.generations.clear();
          return result;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
__name(createDatabaseProxy, "createDatabaseProxy");
function collectorCachedDb(db, env = {}) {
  if (!db || typeof db !== "object" && typeof db !== "function") return db;
  if (typeof db.prepare !== "function") return db;
  if (db[CACHED_DATABASE]) return db;
  let state = databaseStates.get(db);
  if (!state) {
    state = { cache: /* @__PURE__ */ new Map(), generations: /* @__PURE__ */ new Map(), env, proxy: null };
    state.proxy = createDatabaseProxy(db, state);
    databaseStates.set(db, state);
  } else {
    state.env = env;
  }
  return state.proxy;
}
__name(collectorCachedDb, "collectorCachedDb");

// src/runtime-env.js
var MINUTE_PIPELINE_QUEUE_NAMES = Object.freeze([
  "stationhead-minute-derive",
  "stationhead-minute-live-derive",
  "stationhead-buddies-facts"
]);
var MINUTE_PIPELINE_QUEUE_SET = new Set(MINUTE_PIPELINE_QUEUE_NAMES);
function withDatabaseAlias(env, sourceBinding) {
  if (!env || env.DB || !env[sourceBinding]) return env;
  const active = Object.create(env);
  Object.defineProperty(active, "DB", {
    value: env[sourceBinding],
    enumerable: false,
    configurable: true
  });
  return active;
}
__name(withDatabaseAlias, "withDatabaseAlias");
function withCollectorReadCache(env) {
  if (!env?.DB) return env;
  const active = Object.create(env);
  Object.defineProperty(active, "DB", {
    value: collectorCachedDb(env.DB, env),
    enumerable: false,
    configurable: true
  });
  return active;
}
__name(withCollectorReadCache, "withCollectorReadCache");
function stationheadSourceEnv(env, sourceValue, { collectorCache = false } = {}) {
  const profile = requireStationheadSourceProfile(sourceValue);
  const active = withDatabaseAlias(env, profile.dbBinding);
  return collectorCache ? withCollectorReadCache(active) : active;
}
__name(stationheadSourceEnv, "stationheadSourceEnv");
function rawCollectorEnv(env) {
  return stationheadSourceEnv(env, "buddies", { collectorCache: true });
}
__name(rawCollectorEnv, "rawCollectorEnv");

// src/buddies-collector-core.js
init_shared_utils();
var LIVE_RECOVERY_POLL_INTERVAL_MS = 5 * MINUTE_MS;
var BUDDIES_COLLECTOR_CRON = "*/5 * * * *";
function assertBuddiesCollectorCron(controller) {
  const cron = String(controller?.cron || "");
  if (cron !== BUDDIES_COLLECTOR_CRON) {
    throw new Error(
      `buddies collector cron mismatch: expected "${BUDDIES_COLLECTOR_CRON}", received "${cron || "<empty>"}"`
    );
  }
  return cron;
}
__name(assertBuddiesCollectorCron, "assertBuddiesCollectorCron");
function collectorRunId(scheduledAt) {
  const random = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  return `sh-buddies-collector:${scheduledAt}:${random}`;
}
__name(collectorRunId, "collectorRunId");
function minuteLiveRecoveryDispatchDue(scheduledAt) {
  const timestamp2 = Number(scheduledAt);
  if (!Number.isFinite(timestamp2) || timestamp2 < 0) return false;
  return Math.floor(timestamp2 / LIVE_RECOVERY_POLL_INTERVAL_MS) !== Math.floor((timestamp2 - MINUTE_MS) / LIVE_RECOVERY_POLL_INTERVAL_MS);
}
__name(minuteLiveRecoveryDispatchDue, "minuteLiveRecoveryDispatchDue");
function recoveryBindingsAvailable(env) {
  const queue = env?.MINUTE_LIVE_DERIVE_QUEUE;
  return typeof env?.MINUTE_DB?.prepare === "function" && (typeof queue?.send === "function" || typeof queue?.sendBatch === "function");
}
__name(recoveryBindingsAvailable, "recoveryBindingsAvailable");
async function dispatchMinuteLiveRecovery(activeEnv, scheduledAt, ctx, dependencies) {
  if (!minuteLiveRecoveryDispatchDue(scheduledAt)) return null;
  const injected = dependencies.dispatchPendingMinuteFacts;
  if (!injected && !recoveryBindingsAvailable(activeEnv)) return null;
  try {
    const dispatch = injected || (await Promise.resolve().then(() => (init_minute_maintenance_entry(), minute_maintenance_entry_exports))).dispatchPendingMinuteFacts;
    return await dispatch(activeEnv, {
      ...dependencies.minuteRecovery || EMPTY_DEPENDENCIES,
      now: scheduledAt
    }, ctx);
  } catch (error) {
    const detail = sanitizeFailureDetail(error?.message || error);
    console.warn(JSON.stringify({
      event: "minute_live_recovery_dispatch_failed",
      scheduled_at: scheduledAt,
      error: detail
    }));
    return { failed: true, error: detail };
  }
}
__name(dispatchMinuteLiveRecovery, "dispatchMinuteLiveRecovery");
async function clearRecordedFailure(clear, env) {
  try {
    await clear(env);
  } catch (error) {
    console.error(JSON.stringify({
      event: "buddies_collection_failure_clear_failed",
      error: sanitizeFailureDetail(error?.message || error)
    }));
  }
}
__name(clearRecordedFailure, "clearRecordedFailure");
async function runBuddiesCollectorScheduled(controller, env, ctx, dependencies = EMPTY_DEPENDENCIES) {
  assertBuddiesCollectorCron(controller);
  const now = dependencies.now || Date.now;
  const scheduledAt = Number(controller?.scheduledTime) || now();
  const activeEnv = rawCollectorEnv(env);
  const minuteLiveRecovery = await dispatchMinuteLiveRecovery(
    activeEnv,
    scheduledAt,
    ctx,
    dependencies
  );
  const holderId = dependencies.holderId || collectorRunId(scheduledAt);
  const claim = dependencies.claimPrimaryRunLock || claimPrimaryRunLock;
  const release = dependencies.releasePrimaryRunLock || releasePrimaryRunLock;
  const record = dependencies.recordCollectorFailure || recordCollectorFailure;
  const clear = dependencies.clearCollectorFailure || clearCollectorFailure;
  const claimed = await claim(activeEnv, holderId, now());
  if (!claimed) {
    return {
      skipped: true,
      reason: "collector-run-already-active",
      scheduled_at: scheduledAt,
      ...minuteLiveRecovery ? { minute_live_recovery: minuteLiveRecovery } : {}
    };
  }
  const collect = dependencies.collectRawChannel || collectRawChannel;
  const collectionDependencies = {
    ...dependencies.collection || EMPTY_DEPENDENCIES,
    ingestRawCollection: dependencies.ingestRawCollection || ingestRawCollection2
  };
  try {
    const collection = await collect(activeEnv, collectionDependencies);
    await clearRecordedFailure(clear, activeEnv);
    await release(activeEnv, holderId, now());
    return {
      collected: true,
      scheduled_at: scheduledAt,
      ...collection && typeof collection === "object" ? collection : {},
      ...minuteLiveRecovery ? { minute_live_recovery: minuteLiveRecovery } : {}
    };
  } catch (error) {
    let recorded = null;
    try {
      recorded = await record(activeEnv, error, "collector_unknown", "cron", scheduledAt);
    } catch (recordError) {
      recorded = {
        recorded: false,
        recordError: sanitizeFailureDetail(recordError?.message || recordError)
      };
    }
    console.error(JSON.stringify({
      event: "buddies_collection_failed",
      scheduled_at: scheduledAt,
      error: sanitizeFailureDetail(error?.message || error),
      diagnosis_code: recorded?.diagnosis?.code || null,
      diagnosis_stage: recorded?.diagnosis?.stage || null,
      failure_recorded: recorded?.recorded === true,
      failure_record_error: recorded?.recordError || null
    }));
    throw error;
  }
}
__name(runBuddiesCollectorScheduled, "runBuddiesCollectorScheduled");
var buddies_collector_core_default = {
  scheduled: runBuddiesCollectorScheduled
};

// src/buddies-collector-do-entry.js
init_collector_do_hot_state();

// src/collector-operational-telemetry.js
var STATE_KEY = "collector:operational-telemetry";
var DEFAULT_INTERVAL_MS = 5 * 6e4;
var MAX_PENDING_WINDOWS = 12;
var MAX_DELIVERIES_PER_SAMPLE = 3;
var NUMERIC_METRICS = Object.freeze([
  "payload_bytes",
  "queue_total_tracks",
  "queue_materialized_tracks",
  "queue_items_written",
  "like_observations_written",
  "d1_rows_written_estimate",
  "queue_send_attempts",
  "queue_send_ms",
  "outbox_rows_written",
  "outbox_rows_deleted",
  "outbox_rows_quarantined",
  "outbox_backoff_ms",
  "pending_flushed",
  "prepared_fallback",
  "checkpoint_uncertain",
  "primary_lock_deferred",
  "materialization_state_written"
]);
function positiveInteger12(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.trunc(parsed) > 0 ? Math.trunc(parsed) : fallback;
}
__name(positiveInteger12, "positiveInteger");
function intervalMs(env) {
  return positiveInteger12(env?.COLLECTOR_TELEMETRY_INTERVAL_MS, DEFAULT_INTERVAL_MS);
}
__name(intervalMs, "intervalMs");
function bucketStart(timestamp2, duration) {
  return Math.floor(timestamp2 / duration) * duration;
}
__name(bucketStart, "bucketStart");
function emptyWindow(timestamp2, duration) {
  const start = bucketStart(timestamp2, duration);
  return {
    schema_version: 4,
    source: "sh-buddies-collector",
    bucket_start: start,
    bucket_end: start + duration,
    collections: 0,
    failures: 0,
    skipped: 0,
    duration_ms_sum: 0,
    duration_ms_max: 0,
    updated_at: timestamp2
  };
}
__name(emptyWindow, "emptyWindow");
function numeric(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
__name(numeric, "numeric");
function addMetrics(window, sample) {
  const next = { ...window };
  for (const key of NUMERIC_METRICS) {
    const value = numeric(sample?.[key]);
    if (value == null) continue;
    next[`${key}_sum`] = Number(next[`${key}_sum`] || 0) + value;
    next[`${key}_max`] = Math.max(Number(next[`${key}_max`] || 0), value);
    next[`${key}_last`] = value;
  }
  return next;
}
__name(addMetrics, "addMetrics");
function addSample(window, sample) {
  const duration = Math.max(0, Number(sample.duration_ms) || 0);
  const skipped = sample?.skipped === true;
  return addMetrics({
    ...window,
    collections: Number(window.collections || 0) + (sample.ok && !skipped ? 1 : 0),
    failures: Number(window.failures || 0) + (!sample.ok && !skipped ? 1 : 0),
    skipped: Number(window.skipped || 0) + (skipped ? 1 : 0),
    duration_ms_sum: Number(window.duration_ms_sum || 0) + duration,
    duration_ms_max: Math.max(Number(window.duration_ms_max || 0), duration),
    updated_at: sample.timestamp
  }, sample);
}
__name(addSample, "addSample");
function objectKey(window) {
  const iso = new Date(Number(window.bucket_start) || 0).toISOString();
  return `operational/collector/${iso.slice(0, 10).replaceAll("-", "/")}/${iso.slice(11, 16).replace(":", "-")}.json`;
}
__name(objectKey, "objectKey");
async function deliver(env, window) {
  const bucket = env?.RUNTIME_ANALYTICS_R2 || env?.PAGES_RESPONSE_R2;
  if (typeof bucket?.put !== "function") return false;
  await bucket.put(objectKey(window), JSON.stringify(window), {
    httpMetadata: { contentType: "application/json" }
  });
  return true;
}
__name(deliver, "deliver");
async function recordCollectorOperationalTelemetry(state, env, sample) {
  const storage = state?.storage;
  if (typeof storage?.get !== "function" || typeof storage?.put !== "function") return false;
  const duration = intervalMs(env);
  const currentStart = bucketStart(sample.timestamp, duration);
  const stored = await storage.get(STATE_KEY);
  const telemetry = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : { active: null, pending: [], dropped_windows: 0, delivery_failures: 0 };
  const pending = Array.isArray(telemetry.pending) ? [...telemetry.pending] : [];
  let droppedWindows = Number(telemetry.dropped_windows || 0);
  let deliveryFailures = Number(telemetry.delivery_failures || 0);
  let active = telemetry.active;
  if (!active || Number(active.bucket_start) !== currentStart) {
    if (active) pending.push(active);
    active = emptyWindow(sample.timestamp, duration);
  }
  active = addSample(active, sample);
  while (pending.length > MAX_PENDING_WINDOWS) {
    pending.shift();
    droppedWindows += 1;
  }
  let deliveryError = null;
  for (let attempt = 0; attempt < MAX_DELIVERIES_PER_SAMPLE && pending.length; attempt += 1) {
    try {
      if (!await deliver(env, pending[0])) break;
      pending.shift();
    } catch (error) {
      deliveryFailures += 1;
      deliveryError = error;
      break;
    }
  }
  active = {
    ...active,
    dropped_windows_total: droppedWindows,
    delivery_failures_total: deliveryFailures
  };
  await storage.put(STATE_KEY, {
    active,
    pending,
    dropped_windows: droppedWindows,
    delivery_failures: deliveryFailures
  });
  if (deliveryError) throw deliveryError;
  return true;
}
__name(recordCollectorOperationalTelemetry, "recordCollectorOperationalTelemetry");

// src/queue-attribution.js
var QUEUE_OPERATION_BY_BINDING = Object.freeze({
  RAW_COLLECTION_QUEUE: "raw-collection",
  PERSIST_QUEUE: "buddies-persist",
  INGEST_FINALIZE_QUEUE: "ingest-finalize",
  HOST_MONITOR_QUEUE: "host-monitor",
  MINUTE_FACT_QUEUE: "minute-fact",
  MINUTE_DERIVE_QUEUE: "minute-derive",
  MINUTE_LIVE_DERIVE_QUEUE: "minute-live-derive",
  MINUTE_ENRICHMENT_QUEUE: "minute-enrichment",
  TRACK_METADATA_QUEUE: "track-metadata",
  READ_MODEL_QUEUE: "read-model",
  SAKURAZAKA_QUEUE: "sakurazaka-cycle"
});
function attributedBody(body, producerWorker, operationName) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  return {
    ...body,
    producer_worker: body.producer_worker || producerWorker,
    operation_name: body.operation_name || operationName
  };
}
__name(attributedBody, "attributedBody");
function attributedQueue(queue, producerWorker, operationName) {
  if (!queue || typeof queue !== "object" && typeof queue !== "function") return queue;
  return new Proxy(queue, {
    get(target, property) {
      if (property === "send" && typeof target.send === "function") {
        return (body, options) => target.send(
          attributedBody(body, producerWorker, operationName),
          options
        );
      }
      if (property === "sendBatch" && typeof target.sendBatch === "function") {
        return (entries) => target.sendBatch((Array.isArray(entries) ? entries : []).map((entry) => ({
          ...entry,
          body: attributedBody(entry?.body, producerWorker, operationName)
        })));
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
__name(attributedQueue, "attributedQueue");
function queueAttributedEnv(env = {}, producerWorker = "unknown") {
  const active = Object.create(env || null);
  for (const [binding, operationName] of Object.entries(QUEUE_OPERATION_BY_BINDING)) {
    const queue = env?.[binding];
    if (!queue) continue;
    Object.defineProperty(active, binding, {
      value: attributedQueue(queue, producerWorker, operationName),
      enumerable: true,
      configurable: true
    });
  }
  return active;
}
__name(queueAttributedEnv, "queueAttributedEnv");

// src/buddies-collector-do-entry.js
init_shared_utils();
var COORDINATOR_NAME = "scheduled-v1";
var COORDINATOR_URL = "https://buddies-collector-coordinator.internal/run";
var PENDING_SCHEDULE_KEY = "collector:pending-schedule";
var MINUTE_STATE_KEY = "collector:minute-state";
function coordinatorStub(namespace) {
  if (typeof namespace?.getByName === "function") return namespace.getByName(COORDINATOR_NAME);
  if (typeof namespace?.idFromName === "function" && typeof namespace?.get === "function") {
    return namespace.get(namespace.idFromName(COORDINATOR_NAME));
  }
  return null;
}
__name(coordinatorStub, "coordinatorStub");
function diagnostic(event, error, detail = {}) {
  console.error(JSON.stringify({
    event,
    ...detail,
    error: String(error?.message || error).slice(0, 500)
  }));
}
__name(diagnostic, "diagnostic");
function minuteBucket2(timestamp2) {
  return Math.floor(Number(timestamp2) / MINUTE_MS) * MINUTE_MS;
}
__name(minuteBucket2, "minuteBucket");
async function clearStorageKey(storage, key) {
  if (typeof storage?.delete === "function") {
    await storage.delete(key);
  } else if (typeof storage?.put === "function") {
    await storage.put(key, null);
  }
}
__name(clearStorageKey, "clearStorageKey");
async function coordinatorRequest(stub, action, scheduledAt) {
  const response = await stub.fetch(COORDINATOR_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, scheduledTime: scheduledAt })
  });
  if (!response?.ok) {
    const detail = typeof response?.text === "function" ? await response.text() : "";
    throw new Error(`collector coordinator HTTP ${response?.status || 500}: ${detail.slice(0, 300)}`);
  }
  return response.json();
}
__name(coordinatorRequest, "coordinatorRequest");
function telemetrySample(result) {
  if (!result || typeof result !== "object") return {};
  return {
    payload_bytes: result.payload_bytes,
    queue_total_tracks: result.queue_total_tracks,
    queue_materialized_tracks: result.queue_materialized_tracks,
    queue_items_written: result.queue_items_written,
    like_observations_written: result.like_observations_written,
    d1_rows_written_estimate: result.d1_rows_written_estimate,
    queue_send_attempts: result.queue_send_attempts,
    queue_send_ms: result.queue_send_ms,
    outbox_rows_written: result.outbox_rows_written,
    outbox_rows_deleted: result.outbox_rows_deleted,
    outbox_rows_quarantined: result.outbox_rows_quarantined,
    outbox_backoff_ms: result.outbox_backoff_ms,
    pending_flushed: result.pending_flushed,
    prepared_fallback: result.prepared_fallback,
    materialization_state_written: result.materialization_state_written === true ? 1 : 0
  };
}
__name(telemetrySample, "telemetrySample");
function primaryRunDeferred(result) {
  return result?.skipped === true && result?.reason === "collector-run-already-active";
}
__name(primaryRunDeferred, "primaryRunDeferred");
async function runAlarmCoordinatedBuddiesCollectorScheduled(controller, env, ctx, dependencies = {}) {
  assertBuddiesCollectorCron(controller);
  const scheduledAt = Number(controller?.scheduledTime) || Date.now();
  const namespace = env?.BUDDIES_COLLECTOR_COORDINATOR;
  const stub = dependencies.stub || coordinatorStub(namespace);
  if (typeof stub?.fetch === "function") {
    const action = enabled(env?.COLLECTOR_COORDINATOR_USE_ALARM) ? "schedule" : "run";
    try {
      return await coordinatorRequest(stub, action, scheduledAt);
    } catch (error) {
      diagnostic("buddies_collector_coordinator_failed", error, { action });
      throw error;
    }
  }
  if (namespace) throw new Error("buddies collector coordinator binding is unusable");
  return runBuddiesCollectorScheduled(
    controller,
    queueAttributedEnv(env, "sh-buddies-collector"),
    ctx,
    dependencies.direct
  );
}
__name(runAlarmCoordinatedBuddiesCollectorScheduled, "runAlarmCoordinatedBuddiesCollectorScheduled");
var BuddiesCollectorCoordinator = class {
  static {
    __name(this, "BuddiesCollectorCoordinator");
  }
  constructor(state, env, dependencies = {}) {
    this.state = state;
    this.env = env;
    this.dependencies = dependencies;
  }
  now() {
    const value = this.dependencies.now?.();
    return Number.isFinite(Number(value)) ? Number(value) : Date.now();
  }
  activeEnv() {
    const attributed = queueAttributedEnv(this.env, "sh-buddies-collector");
    return withCollectorDoHotState(attributed, this.state?.storage);
  }
  async runMinute(body = {}) {
    const storage = this.state?.storage;
    if (typeof storage?.get !== "function" || typeof storage?.put !== "function") {
      throw new Error("Durable Object state storage is unavailable");
    }
    const scheduledAt = Number(body?.scheduledTime) || this.now();
    const scheduledMinute = minuteBucket2(scheduledAt);
    const minuteState = await storage.get(MINUTE_STATE_KEY);
    if (Number(minuteState?.minute_at) === scheduledMinute) {
      if (minuteState?.status === "completed") {
        return {
          skipped: true,
          reason: "collector-minute-already-completed",
          minute_at: scheduledMinute
        };
      }
      if (minuteState?.status === "running") {
        return {
          skipped: true,
          reason: "collector-minute-in-flight-or-uncertain",
          minute_at: scheduledMinute
        };
      }
    }
    const startedAt = this.now();
    await storage.put(MINUTE_STATE_KEY, {
      minute_at: scheduledMinute,
      status: "running",
      started_at: startedAt,
      scheduled_at: scheduledAt
    });
    let collectionCompleted = false;
    try {
      const result = await runBuddiesCollectorScheduled({
        cron: BUDDIES_COLLECTOR_CRON,
        scheduledTime: scheduledAt
      }, this.activeEnv(), {}, this.dependencies.direct);
      const finishedAt = this.now();
      if (primaryRunDeferred(result)) {
        await storage.put(MINUTE_STATE_KEY, {
          minute_at: scheduledMinute,
          status: "deferred",
          reason: result.reason,
          started_at: startedAt,
          deferred_at: finishedAt,
          scheduled_at: scheduledAt
        });
        console.warn(JSON.stringify({
          event: "collector_minute_deferred",
          reason: result.reason,
          minute_at: scheduledMinute,
          scheduled_at: scheduledAt
        }));
        await recordCollectorOperationalTelemetry(this.state, this.env, {
          ok: true,
          skipped: true,
          timestamp: finishedAt,
          duration_ms: finishedAt - startedAt,
          primary_lock_deferred: 1
        }).catch((error) => diagnostic("collector_telemetry_failed", error));
        return {
          ...result,
          minute_at: scheduledMinute,
          retryable: true
        };
      }
      collectionCompleted = true;
      await storage.put(MINUTE_STATE_KEY, {
        minute_at: scheduledMinute,
        status: "completed",
        started_at: startedAt,
        completed_at: finishedAt,
        scheduled_at: scheduledAt
      });
      await recordCollectorOperationalTelemetry(this.state, this.env, {
        ok: true,
        timestamp: finishedAt,
        duration_ms: finishedAt - startedAt,
        ...telemetrySample(result)
      }).catch((error) => diagnostic("collector_telemetry_failed", error));
      return result;
    } catch (error) {
      const finishedAt = this.now();
      if (!collectionCompleted) {
        await clearStorageKey(storage, MINUTE_STATE_KEY).catch((clearError) => {
          diagnostic("collector_minute_state_reset_failed", clearError, { minute_at: scheduledMinute });
        });
      } else {
        diagnostic("collector_completion_checkpoint_failed", error, { minute_at: scheduledMinute });
      }
      await recordCollectorOperationalTelemetry(this.state, this.env, {
        ok: false,
        timestamp: finishedAt,
        duration_ms: finishedAt - startedAt,
        checkpoint_uncertain: collectionCompleted ? 1 : 0
      }).catch(() => {
      });
      throw error;
    }
  }
  async schedule(body = {}) {
    const storage = this.state?.storage;
    if (typeof storage?.setAlarm !== "function" || typeof storage?.put !== "function") {
      throw new Error("Durable Object alarm storage is unavailable");
    }
    const scheduledAt = Number(body?.scheduledTime) || this.now();
    const alarmAt = Math.max(this.now(), scheduledAt);
    const existing = typeof storage.getAlarm === "function" ? await storage.getAlarm() : null;
    if (existing != null && Number.isFinite(Number(existing)) && Number(existing) <= alarmAt) {
      return {
        scheduled: false,
        reason: "collector-alarm-pending",
        scheduled_at: scheduledAt,
        minute_at: minuteBucket2(scheduledAt),
        alarm_at: Number(existing)
      };
    }
    await storage.put(PENDING_SCHEDULE_KEY, {
      scheduled_at: scheduledAt,
      minute_at: minuteBucket2(scheduledAt),
      stored_at: this.now()
    });
    await storage.setAlarm(alarmAt);
    return {
      scheduled: true,
      scheduled_at: scheduledAt,
      minute_at: minuteBucket2(scheduledAt),
      alarm_at: alarmAt
    };
  }
  async alarm() {
    const storage = this.state?.storage;
    const pending = typeof storage?.get === "function" ? await storage.get(PENDING_SCHEDULE_KEY) : null;
    const result = await this.runMinute({
      scheduledTime: Number(pending?.scheduled_at) || this.now()
    });
    await clearStorageKey(storage, PENDING_SCHEDULE_KEY).catch(() => {
    });
    return result;
  }
  async fetch(request) {
    if (request?.method !== "POST") {
      return Response.json({ error: "method-not-allowed" }, { status: 405 });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "invalid-json" }, { status: 400 });
    }
    if (body?.action === "run") return Response.json(await this.runMinute(body));
    if (body?.action === "schedule") return Response.json(await this.schedule(body));
    return Response.json({ error: "invalid-action" }, { status: 400 });
  }
};
var BUDDIES_COLLECTOR_COORDINATOR_STATE = Object.freeze({
  pending_schedule_key: PENDING_SCHEDULE_KEY,
  minute_state_key: MINUTE_STATE_KEY,
  default_mode: "direct-request"
});

// src/buddies-collector-coordinator-combined.js
init_shared_utils();
var LAST_SUCCESS_KEY = "collector:last-success";
var MAX_WAIT_MS = 2e4;
var MAX_POLL_MS = 5e3;
function minuteBucket3(value) {
  const parsed = Number(value);
  const timestamp2 = Number.isFinite(parsed) ? parsed : Date.now();
  return Math.floor(timestamp2 / MINUTE_MS) * MINUTE_MS;
}
__name(minuteBucket3, "minuteBucket");
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
var BuddiesCollectorCoordinator2 = class extends BuddiesCollectorCoordinator {
  static {
    __name(this, "BuddiesCollectorCoordinator");
  }
  async runMinute(body = {}) {
    const result = await super.runMinute(body);
    if (result?.skipped !== true) {
      const storage = this.state?.storage;
      const minuteState = typeof storage?.get === "function" ? await storage.get(BUDDIES_COLLECTOR_COORDINATOR_STATE.minute_state_key) : null;
      if (minuteState?.status === "completed" && typeof storage?.put === "function") {
        await storage.put(LAST_SUCCESS_KEY, {
          minute_at: Number(minuteState.minute_at),
          completed_at: Number(minuteState.completed_at || this.now()),
          scheduled_at: Number(minuteState.scheduled_at || body?.scheduledTime || this.now())
        });
      }
    }
    return result;
  }
  async status(body = {}) {
    const storage = this.state?.storage;
    if (typeof storage?.get !== "function") {
      throw new Error("Durable Object state storage is unavailable");
    }
    const scheduledAt = Number(body?.scheduledTime) || this.now();
    const targetMinute = minuteBucket3(scheduledAt);
    const minimumSuccessAt = nonNegativeInteger(body?.minimumSuccessAt, targetMinute);
    const waitMs = nonNegativeInteger(body?.waitMs, 0, MAX_WAIT_MS);
    const pollMs = positiveInteger(body?.pollMs, 1e3, MAX_POLL_MS);
    const deadline = this.now() + waitMs;
    const wait = this.dependencies?.sleep || sleep;
    while (true) {
      const [minuteState, lastSuccess] = await Promise.all([
        storage.get(BUDDIES_COLLECTOR_COORDINATOR_STATE.minute_state_key),
        storage.get(LAST_SUCCESS_KEY)
      ]);
      const completedMinute = minuteState?.status === "completed" ? Number(minuteState.minute_at || 0) : 0;
      const lastSuccessAt = Math.max(
        completedMinute,
        Number(lastSuccess?.minute_at || 0)
      );
      if (lastSuccessAt >= minimumSuccessAt) {
        return {
          ready: true,
          target_minute: targetMinute,
          minimum_success_at: minimumSuccessAt,
          last_success_at: lastSuccessAt,
          minute_at: minuteState?.minute_at == null ? null : Number(minuteState.minute_at),
          status: minuteState?.status || null
        };
      }
      const now = this.now();
      if (now >= deadline) {
        return {
          ready: false,
          reason: "collector-not-ready",
          target_minute: targetMinute,
          minimum_success_at: minimumSuccessAt,
          last_success_at: lastSuccessAt,
          minute_at: minuteState?.minute_at == null ? null : Number(minuteState.minute_at),
          status: minuteState?.status || null
        };
      }
      await wait(Math.min(pollMs, Math.max(1, deadline - now)));
    }
  }
  async fetch(request) {
    if (request?.method === "POST") {
      try {
        const body = await request.clone().json();
        if (body?.action === "status") return Response.json(await this.status(body));
      } catch {
      }
    }
    return super.fetch(request);
  }
};

// src/buddies-collector-entry.js
function runBuddiesCollectorScheduledWithFollowers(controller, env, ctx, dependencies = {}) {
  const coordinatedScheduled = dependencies.coordinatedScheduled || runAlarmCoordinatedBuddiesCollectorScheduled;
  return coordinatedScheduled(controller, env, ctx, dependencies.coordinator);
}
__name(runBuddiesCollectorScheduledWithFollowers, "runBuddiesCollectorScheduledWithFollowers");
var buddies_collector_entry_default = {
  ...buddies_collector_core_default,
  scheduled: runBuddiesCollectorScheduledWithFollowers
};
export {
  BUDDIES_COLLECTOR_CRON,
  BuddiesCollectorCoordinator2 as BuddiesCollectorCoordinator,
  buddies_collector_entry_default as default,
  runAlarmCoordinatedBuddiesCollectorScheduled,
  runBuddiesCollectorScheduled,
  runBuddiesCollectorScheduledWithFollowers
};
//# sourceMappingURL=buddies-collector-entry.js.map
