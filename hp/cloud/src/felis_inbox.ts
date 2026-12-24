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
//    { seq, messages: [{ seq, id, text, ts, audio? }] }
//    newer than `after` (all kept messages when omitted).
//  POST may carry audio_b64: WAV synthesized by the bridge
//  with the same chibi-tts voice as the tablet panel
//  (2026-12-24 user request). Stored as its own R2 object;
//  GET /v1/felis-inbox/audio?seq=<seq>  paired device
//  returns it. Audio of pruned messages is deleted.
//
// Reverse direction (2026-12-24 user request): the phone
// replies from the notification's RemoteInput; the bridge
// long-polls the reply queue and posts each reply into
// the main chat through the tablet-local gadget socket.
//  POST /v1/felis-inbox/reply  paired device only;
//    body { id, text } — id dedupes reposts.
//  GET  /v1/felis-inbox/reply?after=<seq>&wait=<sec>
//    job-only ASSETS_TOKEN (tablet bridge).

const KEY = "felis-inbox/state.json";
const REPLY_KEY = "felis-inbox/replies.json";
const MAX_MESSAGES = 50;
const MAX_TEXT_CHARS = 4000;
const MAX_ID_CHARS = 128;
const MAX_AUDIO_B64_CHARS = 6_000_000;

export interface FelisInboxMessage {
  seq: number;
  id: string;
  text: string;
  ts: number;
  audio?: boolean;
}

interface FelisInboxState {
  seq: number;
  messages: FelisInboxMessage[];
}

async function loadState(
  env: Env, key: string = KEY,
): Promise<FelisInboxState> {
  if (!env.DATA_BUCKET) return { seq: 0, messages: [] };
  try {
    const object = await env.DATA_BUCKET.get(key);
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
  const audioB64 = typeof body.audio_b64 === "string"
    && body.audio_b64.length <= MAX_AUDIO_B64_CHARS
    ? body.audio_b64 : "";
  state.seq += 1;
  const message: FelisInboxMessage = {
    seq: state.seq, id, text, ts,
    ...(audioB64 ? { audio: true } : {}),
  };
  state.messages.push(message);
  const pruned = state.messages.slice(0, -MAX_MESSAGES);
  state.messages = state.messages.slice(-MAX_MESSAGES);
  if (env.DATA_BUCKET && audioB64) {
    const bytes = Uint8Array.from(
      atob(audioB64), c => c.charCodeAt(0));
    await env.DATA_BUCKET.put(
      audioKey(message.seq), bytes,
      { httpMetadata: { contentType: "audio/wav" } });
  }
  if (env.DATA_BUCKET) {
    for (const old of pruned) {
      if (old.audio) {
        await env.DATA_BUCKET.delete(audioKey(old.seq));
      }
    }
  }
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
  const params = new URL(request.url).searchParams;
  const after = Number(params.get("after") ?? "0");
  // Long poll (2026-12-24 lag reduction): wait up to `wait`
  // seconds (clamped 25) for a newer message, re-checking R2
  // once a second. Same request count as the old 20s poll;
  // worst case ~25 R2 reads per held request.
  const waitSec = Math.min(25, Math.max(0,
    Number(params.get("wait") ?? "0") || 0));
  const deadline = Date.now() + waitSec * 1000;
  for (;;) {
    const state = await loadState(env);
    const messages = state.messages.filter(
      m => !Number.isFinite(after) || m.seq > after);
    if (messages.length > 0 || Date.now() >= deadline) {
      return json({ seq: state.seq, messages });
    }
    await new Promise(r => setTimeout(r,
      Math.min(1000, deadline - Date.now())));
  }
}

const audioKey = (seq: number) =>
  `felis-inbox/audio/${seq}.wav`;

export async function readFelisInboxAudio(
  request: Request, env: Env,
): Promise<Response> {
  const seq = Number(
    new URL(request.url).searchParams.get("seq") ?? "0");
  if (!env.DATA_BUCKET || !Number.isInteger(seq) || seq <= 0) {
    return json({ error: "not found" }, { status: 404 });
  }
  const object = await env.DATA_BUCKET.get(audioKey(seq));
  if (!object) {
    return json({ error: "not found" }, { status: 404 });
  }
  return new Response(object.body, {
    headers: { "Content-Type": "audio/wav" },
  });
}

export async function receiveFelisReply(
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
  const state = await loadState(env, REPLY_KEY);
  const existing = state.messages.find(m => m.id === id);
  if (existing) {
    return json({ ok: true, seq: existing.seq, deduped: true });
  }
  state.seq += 1;
  state.messages.push({
    seq: state.seq, id, text, ts: Date.now(),
  });
  state.messages = state.messages.slice(-MAX_MESSAGES);
  if (env.DATA_BUCKET) {
    await env.DATA_BUCKET.put(REPLY_KEY, JSON.stringify(state), {
      httpMetadata: { contentType: "application/json" },
    });
  }
  return json({ ok: true, seq: state.seq });
}

export async function readFelisReplies(
  request: Request, env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const after = Number(params.get("after") ?? "0");
  const waitSec = Math.min(25, Math.max(0,
    Number(params.get("wait") ?? "0") || 0));
  const deadline = Date.now() + waitSec * 1000;
  for (;;) {
    const state = await loadState(env, REPLY_KEY);
    const messages = state.messages.filter(
      m => !Number.isFinite(after) || m.seq > after);
    if (messages.length > 0 || Date.now() >= deadline) {
      return json({ seq: state.seq, messages });
    }
    await new Promise(r => setTimeout(r,
      Math.min(1000, deadline - Date.now())));
  }
}
