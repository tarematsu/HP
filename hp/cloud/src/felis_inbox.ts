import { json } from "./http";
import type { Env } from "./sources";

// Felis main-chat inbox for the くらし app (2026-12-24 user
// request): the tablet bridge subscribes to the main chat and
// posts each finished Felis reply here; the resident くらし
// app polls and speaks/notifies it on the phone. Stored only
// in R2 (last 50 messages); D1 is never touched.
//
// Contract:
//  POST /v1/felis-inbox  job-only ASSETS_TOKEN;
//    body { id, text, ts? } — id dedupes reposts.
//  GET  /v1/felis-inbox?after=<seq>  paired device;
//    { seq, messages: [{ seq, id, text, ts }] } newer than
//    `after` (all kept messages when omitted).

const KEY = "felis-inbox/state.json";
const MAX_MESSAGES = 50;
const MAX_TEXT_CHARS = 4000;
const MAX_ID_CHARS = 128;

export interface FelisInboxMessage {
  seq: number;
  id: string;
  text: string;
  ts: number;
}

interface FelisInboxState {
  seq: number;
  messages: FelisInboxMessage[];
}

async function loadState(env: Env): Promise<FelisInboxState> {
  if (!env.DATA_BUCKET) return { seq: 0, messages: [] };
  try {
    const object = await env.DATA_BUCKET.get(KEY);
    if (!object) return { seq: 0, messages: [] };
    const parsed = JSON.parse(await object.text()) as
      Partial<FelisInboxState>;
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages.filter(m => m
          && typeof m.seq === "number"
          && typeof m.id === "string"
          && typeof m.text === "string")
      : [];
    return {
      seq: typeof parsed.seq === "number" ? parsed.seq : 0,
      messages,
    };
  } catch {
    return { seq: 0, messages: [] };
  }
}

export async function receiveFelisInbox(
  request: Request, env: Env,
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const id = typeof body.id === "string"
    ? body.id.slice(0, MAX_ID_CHARS) : "";
  const text = typeof body.text === "string"
    ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  if (!id || !text) return json({ error: "id/text required" }, { status: 400 });
  const ts = typeof body.ts === "number" && body.ts > 0
    ? body.ts : Date.now();
  const state = await loadState(env);
  const existing = state.messages.find(m => m.id === id);
  if (existing) {
    return json({ ok: true, seq: existing.seq, deduped: true });
  }
  state.seq += 1;
  state.messages.push({ seq: state.seq, id, text, ts });
  state.messages = state.messages.slice(-MAX_MESSAGES);
  if (env.DATA_BUCKET) {
    await env.DATA_BUCKET.put(KEY, JSON.stringify(state), {
      httpMetadata: { contentType: "application/json" },
    });
  }
  return json({ ok: true, seq: state.seq });
}

export async function readFelisInbox(
  request: Request, env: Env,
): Promise<Response> {
  const after = Number(
    new URL(request.url).searchParams.get("after") ?? "0");
  const state = await loadState(env);
  const messages = state.messages.filter(
    m => !Number.isFinite(after) || m.seq > after);
  return json({ seq: state.seq, messages });
}
