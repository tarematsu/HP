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
// Stored in R2 only (last 200 messages), D1 untouched.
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

const KEY = "local-llm/state.json";
const MAX_MESSAGES = 200;
const MAX_TEXT_CHARS = 8000;

export interface LocalLlmMessage {
  seq: number;
  id: string;
  role: "user" | "assistant" | "system";
  kind: "chat" | "power";
  text: string;
  ts: number;
  status?: "pending" | "done" | "error";
  action?: string;
  model?: string;
}

export type LocalLlmPhase =
  | "off" | "idle" | "checking" | "starting"
  | "responding" | "stopping" | "error" | "unknown";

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
}

const EMPTY_POWER: LocalLlmPower = {
  pc: "unknown", llm: "unknown", detail: "", ts: 0,
  phase: "unknown", model: "",
};

const PHASES = new Set([
  "off", "idle", "checking", "starting",
  "responding", "stopping", "error", "unknown",
]);

function sanitizePower(raw: unknown): LocalLlmPower {
  const p = (raw && typeof raw === "object")
    ? raw as Record<string, unknown> : {};
  const pick = (v: unknown) =>
    v === "on" || v === "off" ? v : "unknown";
  return {
    pc: pick(p.pc) as LocalLlmPower["pc"],
    llm: pick(p.llm) as LocalLlmPower["llm"],
    detail: typeof p.detail === "string"
      ? p.detail.slice(0, 200) : "",
    ts: typeof p.ts === "number" && p.ts > 0
      ? p.ts : Date.now(),
    phase: (typeof p.phase === "string"
      && PHASES.has(p.phase)
      ? p.phase : "unknown") as LocalLlmPhase,
    model: p.model === "llm-jp" ? "llm-jp"
      : p.model === "qwen" ? "qwen" : "",
  };
}

async function load(env: Env): Promise<{
  state: LocalLlmState; etag: string | null;
  exists: boolean;
}> {
  const empty: LocalLlmState = {
    seq: 0, messages: [], power: { ...EMPTY_POWER },
    watchUntil: 0,
    watchUntil: 0,
    watchUntil: 0,
    watchUntil: 0,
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
    watchUntil: 0,
    watchUntil: 0,
    watchUntil: 0,
    watchUntil: 0,
    };
    return apply(state);
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const loaded = await load(env);
    const result = apply(loaded.state);
    loaded.state.messages = loaded.state.messages
      .slice(-MAX_MESSAGES);
    const stored = await env.DATA_BUCKET.put(
      KEY, JSON.stringify(loaded.state), {
        httpMetadata: { contentType: "application/json" },
        ...(loaded.etag
          ? { onlyIf: { etagMatches: loaded.etag } }
          : loaded.exists ? {}
          : { onlyIf: { etagDoesNotMatch: "*" } }),
      });
    if (stored !== null) return result;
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
  const kind = body.kind === "power" ? "power" : "chat";
  const action = typeof body.action === "string"
    ? body.action : "";
  const text = typeof body.text === "string"
    ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  if (kind === "chat" && !text) {
    return json({ error: "text required" }, { status: 400 });
  }
  if (kind === "power"
      && !["on", "off", "status"].includes(action)) {
    return json({ error: "bad action" }, { status: 400 });
  }
  const model = body.model === "llm-jp" ? "llm-jp" : "qwen";
  const label = kind === "power"
    ? action === "on" ? "PC電源オン"
      : action === "off" ? "PC電源オフ" : "電源状態を確認"
    : text;
  const message = await mutate(env, state => {
    const existing = state.messages.find(m => m.id === id);
    if (existing) return existing;
    return append(state, {
      id, role: "user", kind, text: label,
      status: "pending", model,
      ...(kind === "power" ? { action } : {}),
    });
  });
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
      power: { ...EMPTY_POWER }, watchUntil: 0 };
  }
  return json({
    seq: state.seq,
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
      power: { ...EMPTY_POWER }, watchUntil: 0 };
  }
  const pending = state.messages.filter(
    m => m.status === "pending");
  // Chat context for the local model: last 20 finished
  // chat turns, oldest first. Power rows never enter it.
  const context = state.messages
    .filter(m => m.kind === "chat"
      && (m.role === "assistant" || m.status !== "pending"))
    .slice(-20)
    .map(m => ({ role: m.role, text: m.text }));
  return json({ seq: state.seq, pending, context,
    power: state.power, watchUntil: state.watchUntil });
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
  const error = typeof body.error === "string"
    ? body.error.trim().slice(0, 500) : "";
  const power = body.power !== undefined
    ? sanitizePower(body.power) : null;
  if (!id && !power) {
    return json({ error: "id or power required" },
      { status: 400 });
  }
  const result = await mutate(env, state => {
    if (power) state.power = power;
    if (!id) return { ok: true };
    const target = state.messages.find(m => m.id === id);
    if (!target) return { ok: false };
    if (target.status !== "pending") {
      return { ok: true, duplicate: true };
    }
    target.status = error ? "error" : "done";
    const text = error || answer;
    if (text) {
      append(state, {
        id: id + ":answer",
        role: error ? "system" : "assistant",
        kind: target.kind, text,
      });
    }
    return { ok: true };
  });
  return json(result, { status: result.ok ? 200 : 404 });
}
