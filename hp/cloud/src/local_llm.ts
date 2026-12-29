import { json } from "./http";
import type { Env } from "./sources";

// Local LLM tab (2026-12-29 user request): the フェリス app
// LLM tab chats with the gaming-PC local LLM through the
// tablet bridge, with no Muse agent in the loop. This
// module is only the mailbox: paired phone posts chat /
// power commands, the bridge (job token) polls pending
// items, drives WoL / SSH / llama-server on the LAN +
// tailnet, and posts answers + PC power status back.
// Nothing here calls an external AI; the text only ever
// travels phone -> cloud R2 -> tablet bridge -> local PC.
// llm-log-transition-v1: the bridge LAN state is
// the canonical session log; cloud-origin rows are
// mirrored down into it, home rows never come up
// here. A clear on the LAN side clears this mailbox
// too via a content-free clearExceptId sentinel
// (unknown id = clear all + session bump).
// llm-session-log-v2: the mailbox holds the session
// log only while the LLM / image generation runs.
// It is cleared on restart (LLM on, model switch,
// chat auto-start, fresh image session) and on power
// off (LLM off, PC off); ack and reading an image do
// not delete anything. Chat context lives in bridge
// RAM only. D1 untouched.
//
//  POST /v1/local-llm        paired; { id, kind:"chat",
//                              text } or { id,
//                              kind:"power", action:
//                              "on"|"off"|"status" }
//  GET  /v1/local-llm?after= paired; { seq, messages,
//                              power }
//  GET  /v1/local-llm/job    job; { seq, pending,
//                              context }
//  POST /v1/local-llm/job    job; { id?, answer?,
//                              error?, power? } — id
//                              completes that item and
//                              appends answer as an
//                              assistant message; power
//                              alone is a status heartbeat.
//
// llm-attach-v1: one attached image per chat /
// image job. Bytes live in R2 (local-llm/attach/<id>)
// only until the job completes or the log clears;
// the phone read model carries hasAttach only, the
// bridge job read carries the bytes. Chat attachment
// is Gemma-4 vision input; image attachment is the
// img2img init image (denoise 0.1-0.95).
//
// llm-image-gen-v1: image generation mode. Paired phone
// posts { id, kind:"image", text:prompt, negative?,
// width, height, steps }; the bridge stops every LLM
// model (VRAM exclusive), starts ComfyUI on the PC,
// and completes the job with { id, answer, image:
// { dataBase64, contentType } }. The PNG lands in R2
// (local-llm/images/<id>), only the newest few are
// kept, and the paired phone reads it back via
// GET /v1/local-llm/image?id=<job id>. No D1, no
// external service, no notification / read-aloud.

const KEY = "local-llm/state.json";
const MAX_MESSAGES = 200;
// llm-session-log-v2: only a stuck pending job
// expires; done session rows stay until restart/off.
const PENDING_TTL_MS = 30 * 60 * 1000;
const MAX_TEXT_CHARS = 8000;
// llm-image-gen-v1: keep only the newest generated
// images in R2; older objects are deleted and their
// rows lose the image reference.
const MAX_IMAGES_KEPT = 4;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const IMAGE_SIZES = new Set([
  "1024x1024", "832x1216", "1216x832",
  "768x1024", "1024x768",
  // llm-image-preset-v1: SD1.5 native sizes.
  "512x768", "768x512", "512x512",
]);
const imageObjectKey = (id: string) =>
  "local-llm/images/"
  + id.replace(/[^A-Za-z0-9:_-]/g, "_");
// llm-attach-v1
const MAX_ATTACH_BYTES = 3 * 1024 * 1024;
const attachObjectKey = (id: string) =>
  "local-llm/attach/"
  + id.replace(/[^A-Za-z0-9:_-]/g, "_");

export interface LocalLlmMessage {
  seq: number;
  id: string;
  role: "user" | "assistant" | "system";
  kind: "chat" | "power" | "image";
  negative?: string;
  width?: number;
  height?: number;
  steps?: number;
  imageModel?: string;
  imageId?: string;
  // llm-attach-v1
  attachId?: string;
  hasAttach?: boolean;
  denoise?: number;
  // llm-speed-bubble-v1: generation wall time /
  // completion tokens for the bubble-side label.
  genMs?: number;
  genTokens?: number;
  text: string;
  ts: number;
  status?: "pending" | "done" | "error";
  action?: string;
  model?: string;
}

export type LocalLlmPhase =
  | "off" | "idle" | "checking" | "starting"
  | "responding" | "generating" | "stopping"
  // llm-maintenance-v1: tuning etc. lockout.
  | "maintenance"
  | "error" | "unknown";

export interface LocalLlmPower {
  pc: "on" | "off" | "unknown";
  llm: "on" | "off" | "unknown";
  detail: string;
  ts: number;
  // Realtime phase while the LLM tab is open:
  // 起動中/応答中/確認中(試行中)/待機中/停止中.
  phase: LocalLlmPhase;
  model: string;
}

interface LocalLlmState {
  seq: number;
  messages: LocalLlmMessage[];
  power: LocalLlmPower;
  // Epoch ms until which the phone LLM tab is open.
  // The bridge only probes/posts status while watched;
  // in the background it does no status work at all.
  watchUntil: number;
  // llm-nolog-v1: bumped whenever the session log is
  // cleared so the phone drops its in-memory copy.
  session: number;
  // sync-strict-v1: epoch identifies this mailbox
  // incarnation; clearGen/clearTs make LAN clear
  // sentinels idempotent and unable to delete jobs
  // posted after the clear. selected* are the
  // content-free next-run model choices, shared by
  // both routes so switching route never reverts.
  epoch: string;
  clearGen: number;
  clearTs: number;
  selectedModel: string;
  selectedImageModel: string;
}

const EMPTY_SYNC = {
  epoch: "legacy", clearGen: 0, clearTs: 0,
  selectedModel: "gemma4", selectedImageModel: "comfy",
};

const EMPTY_POWER: LocalLlmPower = {
  pc: "unknown", llm: "unknown", detail: "", ts: 0,
  phase: "unknown", model: "",
};

const PHASES = new Set([
  "off", "idle", "checking", "starting",
  "responding", "generating", "stopping",
  "maintenance", // llm-maintenance-v1
  "error", "unknown",
]);

// llm-error-sanitize-v1: never store/show raw exception
// text (ssh command lines, paths, addresses) in the app,
// even if an older bridge posts it.
const RAW_ERROR_RE =
  /Command \[|timed out after|cannot access local variable|Traceback|\\.ps1|id_ed25519|@\d+\.\d+\.\d+\.\d+/;
function sanitizeLlmError(raw: string): string {
  if (!raw) return "";
  if (RAW_ERROR_RE.test(raw)) {
    return "うまくいかなかったよ。もう一度試して";
  }
  return raw.slice(0, 500);
}

function sanitizePower(raw: unknown): LocalLlmPower {
  const p = (raw && typeof raw === "object")
    ? raw as Record<string, unknown> : {};
  const pick = (v: unknown) =>
    v === "on" || v === "off" ? v : "unknown";
  return {
    pc: pick(p.pc) as LocalLlmPower["pc"],
    llm: pick(p.llm) as LocalLlmPower["llm"],
    detail: typeof p.detail === "string"
      ? sanitizeLlmError(p.detail).slice(0, 200) : "",
    ts: typeof p.ts === "number" && p.ts > 0
      ? p.ts : Date.now(),
    phase: (typeof p.phase === "string"
      && PHASES.has(p.phase)
      ? p.phase : "unknown") as LocalLlmPhase,
    // llm-del3-v1: deleted ids sanitize to "".
    // llm-image-preset-v1: image model ids pass
    // through so the status can name the model.
    model: p.model === "gemma4" ? "gemma4"
      : p.model === "qwen35" ? "qwen35"
      : p.model === "neutrino2" ? "neutrino2"
      : p.model === "comfy" ? "comfy"
      : p.model === "realistic-vision"
        ? "realistic-vision"
      : p.model === "cyberrealistic"
        ? "cyberrealistic"
      : p.model === "chroma" ? "chroma" : "",
  };
}

async function load(env: Env): Promise<{
  state: LocalLlmState; etag: string | null;
  exists: boolean;
}> {
  const empty: LocalLlmState = {
    seq: 0, messages: [], power: { ...EMPTY_POWER },
    watchUntil: 0, session: 0, ...EMPTY_SYNC,
  };
  if (!env.DATA_BUCKET) {
    return { state: empty, etag: null, exists: false };
  }
  const object = await env.DATA_BUCKET.get(KEY);
  if (!object) {
    return { state: empty, etag: null, exists: false };
  }
  const parsed = JSON.parse(await object.text()) as
    Partial<LocalLlmState>;
  return {
    state: {
      seq: typeof parsed.seq === "number" ? parsed.seq : 0,
      messages: Array.isArray(parsed.messages)
        ? parsed.messages.filter(m => m
            && typeof m.seq === "number"
            && typeof m.id === "string"
            && typeof m.text === "string")
        : [],
      power: sanitizePower(parsed.power),
      watchUntil: typeof parsed.watchUntil === "number"
        ? parsed.watchUntil : 0,
      session: typeof parsed.session === "number"
        ? parsed.session : 0,
      epoch: typeof parsed.epoch === "string"
        && parsed.epoch ? parsed.epoch : "legacy",
      clearGen: typeof parsed.clearGen === "number"
        ? parsed.clearGen : 0,
      clearTs: typeof parsed.clearTs === "number"
        ? parsed.clearTs : 0,
      selectedModel: parsed.selectedModel === "qwen35"
        ? "qwen35" : "gemma4",
      selectedImageModel:
        typeof parsed.selectedImageModel === "string"
        && parsed.selectedImageModel
          ? parsed.selectedImageModel : "comfy",
    },
    etag: typeof object.etag === "string"
      ? object.etag : null,
    exists: true,
  };
}

/** Read-modify-write with etag CAS; `apply` re-runs on a
 *  fresh state after a conflict so concurrent phone /
 *  bridge writes never lose each other. */
async function mutate<T>(
  env: Env,
  apply: (state: LocalLlmState) => T,
): Promise<T> {
  if (!env.DATA_BUCKET) {
    const state: LocalLlmState = {
      seq: 0, messages: [], power: { ...EMPTY_POWER },
      watchUntil: 0, session: 0, ...EMPTY_SYNC,
    };
    return apply(state);
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const loaded = await load(env);
    const result = apply(loaded.state);
    // llm-session-log-v2: session rows stay while
    // running; only stuck pending jobs expire and the
    // row cap drops the oldest (with their images).
    const now = Date.now();
    const expiredImages: string[] = [];
    loaded.state.messages = loaded.state.messages
      .filter(m => {
        if (m.status !== "pending"
            || now - m.ts <= PENDING_TTL_MS) {
          return true;
        }
        if (m.imageId) expiredImages.push(m.imageId);
        if (m.attachId) {
          expiredImages.push("attach:" + m.attachId);
        }
        return false;
      });
    if (loaded.state.messages.length > MAX_MESSAGES) {
      const dropped = loaded.state.messages.slice(
        0, loaded.state.messages.length - MAX_MESSAGES);
      for (const m of dropped) {
        if (m.imageId) expiredImages.push(m.imageId);
        if (m.attachId) {
          expiredImages.push("attach:" + m.attachId);
        }
      }
      loaded.state.messages =
        loaded.state.messages.slice(-MAX_MESSAGES);
    }
    const stored = await env.DATA_BUCKET.put(
      KEY, JSON.stringify(loaded.state), {
        httpMetadata: { contentType: "application/json" },
        ...(loaded.etag
          ? { onlyIf: { etagMatches: loaded.etag } }
          : loaded.exists ? {}
          : { onlyIf: { etagDoesNotMatch: "*" } }),
      });
    if (stored !== null) {
      for (const dropped of expiredImages) {
        await env.DATA_BUCKET.delete(
          dropped.startsWith("attach:")
            ? attachObjectKey(dropped.slice(7))
            : imageObjectKey(dropped)).catch(() => {});
      }
      return result;
    }
  }
  throw new Error("local-llm state conflict");
}

function append(
  state: LocalLlmState,
  msg: Omit<LocalLlmMessage, "seq" | "ts">,
): LocalLlmMessage {
  const full: LocalLlmMessage = {
    ...msg, seq: ++state.seq, ts: Date.now(),
  };
  state.messages.push(full);
  return full;
}

export async function receiveLocalLlm(
  request: Request, env: Env,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "bad json" }, { status: 400 });
  }
  const id = typeof body.id === "string"
    ? body.id.slice(0, 128) : "";
  if (!id) return json({ error: "id required" },
    { status: 400 });
  if (body.kind === "ack") {
    // llm-session-log-v2: ack no longer deletes; the
    // session log stays until restart / power off.
    // Kept as a no-op for older app versions.
    return json({ ok: true });
  }
  if (body.kind === "watch") {
    // LLM tab open heartbeat (every ~15s from the app,
    // only while the tab is showing). No message row.
    const watchUntil = Date.now() + 35_000;
    await mutate(env, state => {
      state.watchUntil = Math.max(
        state.watchUntil, watchUntil);
    });
    return json({ ok: true, watchUntil });
  }
  const kind = body.kind === "power" ? "power"
    : body.kind === "image" ? "image" : "chat";
  // llm-attach-v1: validated attachment (chat/image).
  const attRaw = (body.attachment
      && typeof body.attachment === "object")
    ? body.attachment as Record<string, unknown> : null;
  const attB64 = attRaw
      && typeof attRaw.dataBase64 === "string"
      && kind !== "power"
    ? attRaw.dataBase64 : "";
  const attType = attRaw
      && ["image/png", "image/jpeg", "image/webp"]
        .includes(String(attRaw.contentType))
    ? String(attRaw.contentType) : "image/jpeg";
  const denoise = Math.min(0.95, Math.max(0.1,
    Number(body.denoise) || 0.55));
  const action = typeof body.action === "string"
    ? body.action : "";
  const text = typeof body.text === "string"
    ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  if (kind !== "power" && !text && !attB64) {
    return json({ error: "text required" }, { status: 400 });
  }
  let attBytes: Uint8Array | null = null;
  if (attB64) {
    try {
      const binary = atob(attB64);
      attBytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        attBytes[i] = binary.charCodeAt(i);
      }
    } catch {
      return json({ error: "bad attachment" },
        { status: 400 });
    }
    if (!attBytes.length
        || attBytes.length > MAX_ATTACH_BYTES) {
      return json({ error: "bad attachment size" },
        { status: 400 });
    }
  }
  // llm-image-gen-v1: validated generation parameters;
  // anything off-list falls back to a safe SDXL size.
  const sizeKey = `${body.width}x${body.height}`;
  const sizeParts = IMAGE_SIZES.has(sizeKey)
    ? sizeKey.split("x").map(Number) : [1024, 1024];
  const imgWidth = sizeParts[0] ?? 1024;
  const imgHeight = sizeParts[1] ?? 1024;
  const imgSteps = Math.min(50, Math.max(10,
    Math.round(Number(body.steps) || 28)));
  const negative = typeof body.negative === "string"
    ? body.negative.trim().slice(0, 2000) : "";
  // llm-lowram3-v1: imageModel selects the image
  // model; unknown / missing (old app) is NoobAI.
  const imageModel = [
    "realistic-vision", "cyberrealistic", "chroma",
  ].includes(String(body.imageModel))
    ? String(body.imageModel) : "comfy";
  if (kind === "power"
      && !["on", "off", "status", "switch",
          // llm-power-toggle-v1: PC and LLM separate.
          "pc-on", "pc-off", "llm-on", "llm-off",
          // pc-power-strict-v1: verified restart.
          "pc-restart"]
        .includes(action)) {
    return json({ error: "bad action" }, { status: 400 });
  }
  // llm-del3-v1: deleted/unknown ids (old app) go
  // to the default Gemma-4, never a dead model.
  const model = body.model === "qwen35" ? "qwen35"
    : body.model === "neutrino2" ? "neutrino2"
    : "gemma4";
  const label = kind === "power"
    ? action === "on" || action === "pc-on"
        ? "PC電源オン"
      : action === "off" || action === "pc-off"
        ? "PC電源オフ"
      : action === "pc-restart" ? "PC再起動"
      : action === "llm-on" ? "LLMオン"
      : action === "llm-off" ? "LLMオフ"
      : action === "switch"
        ? (model === "qwen35" ? "Qwen4-35B-A3B"
            : model === "neutrino2" ? "Neutrino-2"
            : "Gemma-4-26B-A4B Plato")
          + "に切り替え"
        : "電源状態を確認"
    : text || (kind === "image"
        ? "same subject, high quality, detailed"
        : "この画像について教えて");
  if (attBytes && env.DATA_BUCKET) {
    await env.DATA_BUCKET.put(
      attachObjectKey(id), attBytes, {
        httpMetadata: { contentType: attType },
      });
  }
  const droppedImages = new Set<string>();
  const message = await mutate(env, state => {
    droppedImages.clear();
    // sync-strict-v1: selection is mailbox state, not
    // per-route phone prefs.
    state.selectedModel = model;
    if (kind === "image") {
      state.selectedImageModel = imageModel;
    }
    const existing = state.messages.find(m => m.id === id);
    if (existing) return existing;
    // llm-session-log-v2: restart (llm-on, model
    // switch, legacy power on) clears the session log
    // keeping only this command row; pc-on alone does
    // not start the LLM, so it does not clear. Power
    // off clears when the off job completes (below),
    // so the log stays while still running.
    if (kind === "power"
        && (action === "on" || action === "llm-on"
            || action === "switch")) {
      // llm-image-gen-v1: a fresh session also drops
      // the previous session's generated images.
      for (const m of state.messages) {
        if (m.imageId) droppedImages.add(m.imageId);
        if (m.attachId) {
          droppedImages.add("attach:" + m.attachId);
        }
      }
      state.messages = [];
      state.session++;
      state.clearGen++;
      state.clearTs = Date.now();
    }
    return append(state, {
      id, role: "user", kind, text: label,
      status: "pending", model,
      ...(kind === "power" ? { action } : {}),
      ...(kind === "image" ? {
        negative, width: imgWidth, height: imgHeight,
        steps: imgSteps, imageModel,
      } : {}),
      ...(attBytes ? {
        attachId: id, hasAttach: true,
        ...(kind === "image" ? { denoise } : {}),
      } : {}),
    });
  });
  if (env.DATA_BUCKET) {
    for (const dropped of droppedImages) {
      await env.DATA_BUCKET.delete(
        dropped.startsWith("attach:")
          ? attachObjectKey(dropped.slice(7))
          : imageObjectKey(dropped)).catch(() => {});
    }
  }
  return json({ ok: true, message });
}

export async function readLocalLlm(
  request: Request, env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  const after = Number(url.searchParams.get("after") || 0);
  let state: LocalLlmState;
  try {
    state = (await load(env)).state;
  } catch {
    state = { seq: 0, messages: [],
      power: { ...EMPTY_POWER }, watchUntil: 0,
      session: 0, ...EMPTY_SYNC };
  }
  return json({
    seq: state.seq,
    session: state.session,
    epoch: state.epoch, clearGen: state.clearGen,
    clearTs: state.clearTs,
    selectedModel: state.selectedModel,
    selectedImageModel: state.selectedImageModel,
    messages: state.messages.filter(m => m.seq > after),
    power: state.power,
  });
}

export async function readLocalLlmJob(
  env: Env,
): Promise<Response> {
  let state: LocalLlmState;
  try {
    state = (await load(env)).state;
  } catch {
    state = { seq: 0, messages: [],
      power: { ...EMPTY_POWER }, watchUntil: 0,
      session: 0 };
  }
  // llm-tab-context-v1: context MUST end at the
  // pending prompt itself. Excluding pending user rows
  // (the old filter) meant the model never saw the
  // current question and replied with boilerplate.
  // Each pending item carries its own context (history
  // up to that item, last 20 chat turns); power rows
  // and error rows never enter it.
  const chatUpTo = (seq: number) => state.messages
    .filter(m => m.kind === "chat" && m.seq <= seq
      && (m.role === "user" || m.role === "assistant"))
    .slice(-20)
    .map(m => ({ role: m.role, text: m.text }));
  // sync-strict-v1: expired pending jobs are never
  // handed out again after a bridge/line outage.
  const pending = await Promise.all(state.messages
    .filter(m => m.status === "pending"
      && Date.now() - m.ts <= PENDING_TTL_MS)
    .map(async m => {
      // llm-attach-v1: bytes only on the job read.
      let attachment: unknown;
      if (m.attachId && env.DATA_BUCKET) {
        const obj = await env.DATA_BUCKET.get(
          attachObjectKey(m.attachId));
        if (obj) {
          const buf = new Uint8Array(
            await obj.arrayBuffer());
          let binary = "";
          for (let i = 0; i < buf.length; i += 32768) {
            binary += String.fromCharCode(
              ...buf.subarray(i, i + 32768));
          }
          attachment = {
            dataBase64: btoa(binary),
            contentType:
              obj.httpMetadata?.contentType
              || "image/jpeg",
          };
        }
      }
      return { ...m, context: chatUpTo(m.seq),
        ...(attachment ? { attachment } : {}) };
    }));
  const context = pending.length
    ? pending[0]!.context
    : chatUpTo(state.seq);
  return json({ seq: state.seq, pending, context,
    power: state.power, watchUntil: state.watchUntil,
    session: state.session, epoch: state.epoch,
    clearGen: state.clearGen, clearTs: state.clearTs,
    selectedModel: state.selectedModel,
    selectedImageModel: state.selectedImageModel });
}

export async function receiveLocalLlmJob(
  request: Request, env: Env,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "bad json" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  const answer = typeof body.answer === "string"
    ? body.answer.trim().slice(0, MAX_TEXT_CHARS * 2) : "";
  // llm-speed-bubble-v1: bridge-measured stats,
  // clamped; anything else is dropped.
  const rawStats = (body.genStats
      && typeof body.genStats === "object")
    ? body.genStats as Record<string, unknown> : null;
  const genMs = rawStats
      && Number.isFinite(Number(rawStats.ms))
    ? Math.min(3600000, Math.max(0,
        Math.round(Number(rawStats.ms)))) : 0;
  const genTokens = rawStats
      && Number.isFinite(Number(rawStats.tokens))
    ? Math.min(100000, Math.max(0,
        Math.round(Number(rawStats.tokens)))) : 0;
  const error = typeof body.error === "string"
    ? sanitizeLlmError(body.error.trim()) : "";
  const power = body.power !== undefined
    ? sanitizePower(body.power) : null;
  // llm-image-gen-v1: generated image upload from the
  // bridge (base64 PNG/JPEG/WebP, size-capped).
  const image = (body.image && typeof body.image
      === "object")
    ? body.image as Record<string, unknown> : null;
  const imageB64 = image
      && typeof image.dataBase64 === "string"
    ? image.dataBase64 : "";
  const imageType = image
      && ["image/png", "image/jpeg", "image/webp"]
        .includes(String(image.contentType))
    ? String(image.contentType) : "image/png";
  // llm-clear-on-start-v1: a chat that auto-started
  // the LLM also begins fresh; the bridge asks to
  // delete every row except the current prompt.
  const clearExceptId =
    typeof body.clearExceptId === "string"
      ? body.clearExceptId : "";
  // sync-strict-v1: LAN clear sentinel carries its
  // generation + timestamp + selection (content-free).
  const clearGenIn = typeof body.clearGen === "number"
    ? body.clearGen : 0;
  const clearTsIn = typeof body.clearTs === "number"
    ? body.clearTs : 0;
  if (!id && !power && !clearExceptId) {
    return json({ error: "id or power required" },
      { status: 400 });
  }
  let storedImageId = "";
  if (id && imageB64 && env.DATA_BUCKET) {
    let bytes: Uint8Array;
    try {
      const binary = atob(imageB64);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
    } catch {
      return json({ error: "bad image" },
        { status: 400 });
    }
    if (!bytes.length
        || bytes.length > MAX_IMAGE_BYTES) {
      return json({ error: "bad image size" },
        { status: 400 });
    }
    await env.DATA_BUCKET.put(imageObjectKey(id), bytes, {
      httpMetadata: { contentType: imageType },
    });
    storedImageId = id;
  }
  const droppedImages = new Set<string>();
  const result = await mutate(env, state => {
    droppedImages.clear();
    if (power) state.power = power;
    if (typeof body.selectedModel === "string"
        && (body.selectedModel === "qwen35"
          || body.selectedModel === "gemma4")) {
      state.selectedModel = body.selectedModel;
    }
    if (typeof body.selectedImageModel === "string"
        && body.selectedImageModel) {
      state.selectedImageModel =
        body.selectedImageModel.slice(0, 64);
    }
    if (clearExceptId
        && !(clearGenIn > 0
          && clearGenIn <= state.clearGen)) {
      // Keep the current prompt and anything queued
      // after it; delete only the previous session.
      const target = state.messages.find(
        m => m.id === clearExceptId);
      for (const m of state.messages) {
        if (m.imageId && m.id !== clearExceptId
            && !(target !== undefined
              && m.status === "pending"
              && m.seq > target.seq)) {
          droppedImages.add(m.imageId);
        }
        if (m.attachId && m.id !== clearExceptId
            && !(target !== undefined
              && m.status === "pending"
              && m.seq > target.seq)) {
          droppedImages.add("attach:" + m.attachId);
        }
      }
      state.messages = state.messages.filter(m =>
        m.id === clearExceptId
        || (target !== undefined
          && m.status === "pending"
          && m.seq > target.seq)
        // sync-strict-v1: rows posted after the LAN
        // clear moment are a newer session; a late
        // sentinel must never delete them.
        || (clearTsIn > 0 && m.ts > clearTsIn));
      state.session++;
      if (clearGenIn > state.clearGen) {
        state.clearGen = clearGenIn;
      } else {
        state.clearGen++;
      }
      if (clearTsIn > 0) state.clearTs = clearTsIn;
    }
    if (!id) return { ok: true };
    const target = state.messages.find(m => m.id === id);
    if (!target) return { ok: false };
    if (target.status !== "pending") {
      return { ok: true, duplicate: true };
    }
    target.status = error ? "error" : "done";
    // llm-attach-v1: attachment dies with the job.
    if (target.attachId) {
      droppedImages.add("attach:" + target.attachId);
      delete target.attachId;
    }
    const text = error || answer;
    if (text || storedImageId) {
      append(state, {
        id: id + ":answer",
        role: error ? "system" : "assistant",
        kind: target.kind,
        text: text || "画像ができたよ",
        ...(storedImageId && !error
          ? { imageId: storedImageId } : {}),
        ...(genMs > 0 && !error
          ? { genMs, genTokens } : {}),
      });
    }
    // llm-session-log-v2: power off completed: the
    // whole session log (rows + images) is deleted.
    // sync-strict-v1: clear only on success; a failed
    // off/restart keeps its error row visible.
    if (!error && target.kind === "power"
        && (target.action === "off"
            || target.action === "pc-off"
            || target.action === "pc-restart"
            || target.action === "llm-off")) {
      for (const m of state.messages) {
        if (m.imageId) droppedImages.add(m.imageId);
        if (m.attachId) {
          droppedImages.add("attach:" + m.attachId);
        }
      }
      state.messages = [];
      state.session++;
      state.clearGen++;
      state.clearTs = Date.now();
      return { ok: true };
    }
    // llm-image-gen-v1: retention is minimal — only
    // the newest few generated images stay in R2.
    const withImages = state.messages
      .filter(m => m.imageId);
    for (const old of withImages.slice(
        0, Math.max(0,
          withImages.length - MAX_IMAGES_KEPT))) {
      droppedImages.add(old.imageId!);
      delete old.imageId;
    }
    return { ok: true };
  });
  if (env.DATA_BUCKET) {
    for (const dropped of droppedImages) {
      if (dropped !== storedImageId) {
        await env.DATA_BUCKET.delete(
          dropped.startsWith("attach:")
            ? attachObjectKey(dropped.slice(7))
            : imageObjectKey(dropped)).catch(() => {});
      }
    }
    if (!result.ok && storedImageId) {
      await env.DATA_BUCKET.delete(
        imageObjectKey(storedImageId)).catch(() => {});
    }
  }
  return json(result, { status: result.ok ? 200 : 404 });
}

/** llm-image-gen-v1: paired phone reads one generated
 *  image by job id; only ids still referenced by the
 *  mailbox state are served. */
export async function readLocalLlmImage(
  request: Request, env: Env,
): Promise<Response> {
  const id = new URL(request.url)
    .searchParams.get("id") || "";
  if (!id || !env.DATA_BUCKET) {
    return json({ error: "not found" }, { status: 404 });
  }
  let state: LocalLlmState;
  try {
    state = (await load(env)).state;
  } catch {
    return json({ error: "not found" }, { status: 404 });
  }
  if (!state.messages.some(m => m.imageId === id)) {
    return json({ error: "not found" }, { status: 404 });
  }
  const object = await env.DATA_BUCKET.get(
    imageObjectKey(id));
  if (!object) {
    return json({ error: "not found" }, { status: 404 });
  }
  // llm-session-log-v2: the image stays for the
  // session (reopening the tab shows it again); it is
  // deleted with the log on restart / power off.
  return new Response(object.body, {
    headers: {
      "Content-Type":
        object.httpMetadata?.contentType || "image/png",
      "Cache-Control": "private, no-store",
    },
  });
}
