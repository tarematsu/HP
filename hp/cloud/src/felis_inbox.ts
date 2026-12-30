import { json } from "./http";
import type { Env } from "./sources";

// Felis main-chat inbox for the くらし app (2026-12-24 user
// request): the tablet bridge subscribes to the main chat and
// posts each finished Felis reply here; the resident くらし
// app polls and speaks/notifies it on the phone. Stored only
// in R2 (last 200 messages, plus a full archive:
// chat-log/felis/<UTC day>/batch-*.json, 100 per object,
// 2026-12-29 user request); D1 is never touched.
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
//
// Muse tab history (2026-12-25 user request): the bridge also
// records main-chat user messages (origin:"main", job-only
// POST to the reply queue; the bridge must NOT forward those
// back into the chat), and the paired phone reads both sides
// merged for the くらし Muse tab.
//  GET  /v1/felis-inbox/history?wait=<sec>&known=<f>:<u>
//    paired device; { felisSeq, userSeq, messages:
//    [{ role: "felis"|"user", seq, id, text, ts }] }
//    sorted by ts, last 200 kept per side in R2.
//
// Work activity (2026-12-25 user request): the bridge
// derives running work from gadget agent.status/task.status
// events on the main-chat subscription (no model tokens)
// and posts { activity: true, rev, ts, items: [{ id, title,
// state, started }] } on change plus a 60s heartbeat while
// anything runs. History carries it for the floating work
// panel at the top of the フェリス tab; a copy older than
// 3 minutes (bridge down) is never surfaced.
//
// Attachments (2026-12-25 user request): main-chat messages
// carry refs like [image:image/jpeg workspace/user/files/x.png]
// or markdown sandbox://workspace/... links; the bytes live
// in the VM workspace, so a VM-side uploader polls both
// queues with the job token and uploads referenced files.
//  POST /v1/felis-inbox/attachment  job token (any ref),
//    or paired device restricted to its own upload prefix
//    user/kurashi-attachments/ (2026-12-25 user request:
//    sending attachments from the くらし フェリス tab; a
//    paired phone must never overwrite refs that belong
//    to main-chat/workspace files);
//    body { path, name?, mime?, data_b64 } (path is the
//    workspace-relative ref exactly as it appears in text).
//  GET  /v1/felis-inbox/attachment?path=<ref>  paired or
//    job token (the VM downloader materializes phone
//    uploads into the workspace before the bridge forwards
//    the message, gated on a .done marker object);
//    raw bytes, no-store. Index pruned to the newest
//    MAX_ATTACHMENTS entries / MAX_ATTACHMENT_TOTAL_BYTES.

const KEY = "felis-inbox/state.json";
const VOICE_KEY = "felis-inbox/voice.json";
const PARTIAL_KEY = "felis-inbox/partial.json";
const ACTIVITY_KEY = "felis-inbox/activity.json";
const REPLY_KEY = "felis-inbox/replies.json";
const BRIDGE_KEY = "felis-inbox/bridge.json";
const ATTACH_INDEX_KEY = "felis-inbox/attachments.json";
const MAX_MESSAGES = 200;
// notif-fresh-drop-v1 (2026-12-30 user request):
// the realtime inbox read abandons anything that
// did not arrive in realtime instead of returning
// a clogged backlog that bursts on the phone.
// seq/voiceSeq still carry the tip so cursors
// advance past abandoned rows in one poll.
// History and the chat-log archive are untouched.
const NOTIF_FRESH_MS = 180_000;
const VOICE_FRESH_MS = 90_000;
function realtimeFresh(
  ts: number, now: number, windowMs: number,
): boolean {
  return ts > 0 && now - ts <= windowMs;
}
// Full-log archive (2026-12-29 user request): every
// message on both sides is also kept forever under
// chat-log/<side>/<UTC day>/batch-*.json, flushed 100
// at a time (same cadence as workers-ai-log). The
// pending tail rides inside the state object itself,
// so it is durable in R2 and costs no extra put per
// message; only the 100-batch flush adds one put.
export const CHAT_LOG_BATCH = 100;
const CHAT_LOG_PREFIX = "chat-log/";
// Long replies must never be cut (2026-12-25 report: the
// two latest long texts vanished from the kurashi tab).
const MAX_TEXT_CHARS = 20000;
const MAX_ID_CHARS = 128;
const MAX_AUDIO_B64_CHARS = 6_000_000;
// Streaming voice chunks (2026-12-25 user request): the
// bridge synthesizes each completed sentence while the
// reply is still generating and posts it as its own small
// chunk, so the phone starts speaking early and merges
// into the final text without re-reading it. One chunk is
// one sentence: small audio, never the multi-MB post that
// once killed a long reply.
const MAX_VOICE_CHUNKS = 200;
const MAX_VOICE_CHUNK_TEXT_CHARS = 500;
const MAX_VOICE_AUDIO_B64_CHARS = 1_500_000;
const MAX_ATTACHMENT_B64_CHARS = 36_000_000; // ~27MB raw
const MAX_ATTACHMENTS = 100;
const MAX_ATTACHMENT_TOTAL_BYTES = 200_000_000;

export interface FelisInboxMessage {
  seq: number;
  id: string;
  text: string;
  ts: number;
  audio?: boolean;
  // Streaming voice: total sentence chunks the bridge
  // posted for this message (0/absent = whole-clip path).
  voiceChunks?: number;
  renotify?: boolean;
  // Seq the audio object is keyed by; renotify moves
  // seq, the stored clip does not move with it.
  audioSeq?: number;
  // Speaker split (2026-12-26 user request): Sakura's
  // tsukkomi rides the same inbox with speaker "sakura";
  // absent = Felis. History maps it to role "sakura" so
  // the app bubble can use her black-purple colour.
  speaker?: string;
  // Reply-queue only: "main" = observed in the main chat by
  // the bridge (history only, never forwarded); absent =
  // typed on the phone, to be forwarded into the main chat.
  origin?: string;
  // Reply-queue only: "llmjp" = LLM-jpモード; bridge
  // answers with local LLM-jp, never forwards to Muse
  // main chat (2026-12-27). Absent = Museモード.
  mode?: string;
  // Reply-queue only: VM relay claimed this phone message
  // while the tablet bridge heartbeat was stale
  // (2026-12-26 tablet-off relay). The bridge skips a
  // claim younger than 10 minutes; older claims are
  // forwarded normally so a dead relay cannot eat mail.
  claimedBy?: string;
  claimTs?: number;
}

interface FelisInboxState {
  seq: number;
  messages: FelisInboxMessage[];
  // Not yet archived (see CHAT_LOG_BATCH). Absent in
  // state written before the archive existed; the first
  // persist then seeds it from the kept messages so the
  // current 200 are archived too, not pruned away.
  archivePending?: FelisInboxMessage[];
}

// Long-poll change check (2026-12-26 CPU fix): the loops
// below re-read and JSON-parsed the full R2 state (up to
// 200 messages) every 300ms for up to 25s — ~83 parses
// per held request, which is what pushed homepanel-cloud
// over the CPU limit (260 sampled "Worker exceeded CPU
// time limit" errors, all on the felis-inbox polls).
// Instead, head() the object each tick and only reload
// when its etag changed: same 300ms wake latency and
// same R2 op count (head and get are both Class B),
// but the body parse happens once per actual change.
// A change landing between head and get leaves the cache
// etag older than the value, so the next tick reloads
// once extra — never stale. Buckets without head (test
// mocks) fall back to reloading every tick as before.
//
// The cache is isolate-shared, not per-request
// (2026-12-27): phone, tablet bridge, and relay hold
// ~17 concurrent long-polls on average, and each one
// head()ing every 300ms plus re-parsing the full state
// on every change kept exceededCpu errors coming
// (181 sampled/24h, latest that morning) even after
// the per-request etag fix. Concurrent polls now share
// one head/parse per key per tick window; a check
// younger than 250ms is reused outright.
// Read paths never mutate the cached values (they
// filter/map into new arrays), so sharing is safe.
// The bucket identity guards test mocks and any future
// bucket swap from serving another bucket's value.
//
// Only the value is shared, never the refresh promise
// (2026-12-28): a promise created by one request cannot
// settle in another once its request ends (client
// disconnects are routine for long-polls), so awaiting
// another reader's in-flight refresh failed with
// "This promise was created by a request that has since
// ended" - 243 sampled errors in 24h, and a cancelled
// creator left the dead promise in the cache poisoning
// every later poll in the isolate. Readers that arrive
// during a refresh wait briefly for the value to change
// instead; a refresh older than 1s is treated as dead
// (its creator is gone) and taken over.
interface PollCache<T> {
  bucket: unknown;
  etag: string | null;
  value: T | null;
  loaded: boolean;
  checkedAt: number;
  refreshingSince: number;
}

const sharedPollCaches = new Map<string, PollCache<unknown>>();

function makePollCache<T>(): PollCache<T> {
  // Retained for call-site shape; the shared map below
  // is the actual cache (see pollRefresh).
  return {
    bucket: null, etag: null, value: null,
    loaded: false, checkedAt: 0, refreshingSince: 0,
  };
}

async function pollRefresh<T>(
  env: Env, key: string, _cache: PollCache<T>,
  load: () => Promise<T>,
): Promise<T> {
  const bucket = env.DATA_BUCKET;
  if (!bucket || typeof bucket.head !== "function") {
    return load();
  }
  let cache = sharedPollCaches.get(key) as
    PollCache<T> | undefined;
  if (!cache || cache.bucket !== bucket) {
    cache = {
      bucket, etag: null, value: null,
      loaded: false, checkedAt: 0, refreshingSince: 0,
    };
    sharedPollCaches.set(key, cache as PollCache<unknown>);
  }
  const fresh = () => cache.loaded
    && Date.now() - cache.checkedAt < 250;
  if (fresh()) return cache.value as T;
  if (cache.refreshingSince
      && Date.now() - cache.refreshingSince < 1000) {
    // Another reader is refreshing: wait for its value,
    // not its promise (see above). Bounded so a dead
    // creator cannot hold this reader past one tick.
    const deadline = cache.refreshingSince + 1000;
    while (cache.refreshingSince
        && Date.now() < deadline && !fresh()) {
      await new Promise(r => setTimeout(r, 50));
    }
    if (fresh()) return cache.value as T;
    if (cache.loaded) return cache.value as T;
    if (cache.refreshingSince
        && Date.now() - cache.refreshingSince < 1000) {
      return load();
    }
  }
  const entry = cache;
  const token = Date.now();
  entry.refreshingSince = token;
  try {
    let etag: string | null;
    try {
      const head = await bucket.head(key);
      etag = head ? head.etag : null;
    } catch {
      return load();
    }
    entry.checkedAt = Date.now();
    if (entry.loaded && entry.etag === etag) {
      return entry.value as T;
    }
    const value = await load();
    entry.etag = etag;
    entry.value = value;
    entry.loaded = true;
    entry.checkedAt = Date.now();
    return value;
  } finally {
    if (entry.refreshingSince === token) {
      entry.refreshingSince = 0;
    }
  }
}

interface LoadedState {
  state: FelisInboxState;
  etag: string | null;
  exists: boolean;
}

/** Strict load for write paths (2026-12-29 audit): a
 *  transient R2 get/parse failure must fail the write,
 *  never fall back to an empty state that the persist
 *  then writes over the rolling window + archive tail.
 *  Read paths keep the lenient loadState below. */
async function loadStateEtag(
  env: Env, key: string = KEY, forRead = false,
): Promise<LoadedState> {
  if (!env.DATA_BUCKET) {
    return { state: { seq: 0, messages: [] },
      etag: null, exists: false };
  }
  const object = await env.DATA_BUCKET.get(key);
  if (!object) {
    return { state: { seq: 0, messages: [] },
      etag: null, exists: false };
  }
  const parsed = JSON.parse(await object.text()) as
    Partial<FelisInboxState>;
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages.filter(m => m
          && typeof m.seq === "number"
          && typeof m.id === "string"
          && typeof m.text === "string")
      : [];
    // Read paths never use the archive tail; skipping
    // its filter/retention keeps poll caches smaller
    // (2026-12-29 CPU spike after the archive landed
    // inside the state object).
    const archivePending = !forRead && Array.isArray(
        parsed.archivePending)
      ? parsed.archivePending.filter(m => m
          && typeof m.seq === "number"
          && typeof m.id === "string"
          && typeof m.text === "string")
      : undefined;
  return {
    state: {
      seq: typeof parsed.seq === "number" ? parsed.seq : 0,
      messages,
      ...(archivePending ? { archivePending } : {}),
    },
    etag: typeof object.etag === "string"
      ? object.etag : null,
    exists: true,
  };
}

async function loadState(
  env: Env, key: string = KEY,
): Promise<FelisInboxState> {
  try {
    return (await loadStateEtag(env, key, true)).state;
  } catch {
    return { seq: 0, messages: [] };
  }
}

/** Archive copies redact secret-looking tokens (the
 *  rolling state keeps the raw text for the app; the
 *  forever archive must not preserve a pasted token).
 *  Narrow patterns so ordinary text/hashes survive. */
export function redactArchiveText(text: string): string {
  return text
    .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xox[baprs]|AKIA)[-_A-Za-z0-9]{8,}/g,
      "[redacted]")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/g,
      "$1[redacted]")
    .replace(/((?:password|passwd|token|api[_-]?key|secret|パスワード|トークン)\s*[:=：]\s*)\S+/gi,
      "$1[redacted]")
    .replace(/\b(?=[A-Za-z0-9_-]{32,}\b)(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9_-]+\b/g,
      "[redacted]");
}

function archiveCopy(
  m: FelisInboxMessage,
): FelisInboxMessage {
  return { ...m, text: redactArchiveText(m.text) };
}

/** Queue one message for the full-log archive and
 *  persist the state, flushing a 100-message batch
 *  object first when the pending tail fills. Archive
 *  put precedes the state put: a failure between them
 *  can duplicate a batch, never lose one. A failed
 *  archive put keeps the pending tail for the next
 *  persist (bounded by the rolling window growth). */
async function persistState(
  env: Env, key: string, side: string,
  initial: FelisInboxState,
  changed?: FelisInboxMessage,
  loaded?: { etag: string | null; exists: boolean },
  archiveChanged = true,
): Promise<void> {
  if (!env.DATA_BUCKET) return;
  let state = initial;
  let etag = loaded?.etag ?? null;
  let exists = loaded?.exists ?? true;
  // CAS loop (2026-12-29 audit): the state object is
  // read-modify-write, so two concurrent posts (main
  // final + Workers chatter, phone reply + main echo,
  // relay claim) used to overwrite each other, losing
  // the message and its archive-pending entry. The
  // conditional put detects the race; the loser reloads
  // and re-applies only its changed message, so neither
  // side is lost. Archive batch puts precede the state
  // put, so a conflict retry can duplicate a batch,
  // never lose one. Mocks without etag/onlyIf support
  // return undefined and count as stored.
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!state.archivePending) {
      state.archivePending = state.messages
        .map(archiveCopy);
    } else if (changed && archiveChanged) {
      const at = state.archivePending.findIndex(
        m => m.id === changed.id);
      if (at >= 0) {
        state.archivePending[at] = archiveCopy(changed);
      } else {
        state.archivePending.push(archiveCopy(changed));
      }
    }
    while (state.archivePending.length >= CHAT_LOG_BATCH) {
      const batch = state.archivePending
        .slice(0, CHAT_LOG_BATCH);
      const day = new Date(batch[0]?.ts || Date.now())
        .toISOString().slice(0, 10);
      const stamp = new Date().toISOString()
        .replace(/[-:]/g, "").replace(".", "");
      const rand = Math.random().toString(36).slice(2, 8);
      try {
        await env.DATA_BUCKET.put(
          CHAT_LOG_PREFIX + side + "/" + day + "/batch-"
            + stamp + "-" + batch.length + "-" + rand
            + ".json",
          JSON.stringify(batch),
          { httpMetadata: {
              contentType: "application/json" } });
      } catch {
        break;
      }
      state.archivePending = state.archivePending
        .slice(CHAT_LOG_BATCH);
    }
    const stored = await env.DATA_BUCKET.put(
      key, JSON.stringify(state), {
        httpMetadata: { contentType: "application/json" },
        ...(etag ? { onlyIf: { etagMatches: etag } }
          : exists ? {}
          : { onlyIf: { etagDoesNotMatch: "*" } }),
      });
    if (stored !== null) return;
    if (!changed || attempt === 4) break;
    const fresh = await loadStateEtag(env, key);
    state = fresh.state;
    etag = fresh.etag;
    exists = fresh.exists;
    const prevSeq = changed.seq;
    const target = state.messages.find(
      m => m.id === changed.id);
    if (target) {
      target.text = changed.text.length > target.text.length
        ? mergeAttachmentRefs(changed.text, target.text)
        : mergeAttachmentRefs(target.text, changed.text);
      for (const field of ["audio", "voiceChunks",
          "speaker", "origin", "mode", "claimedBy",
          "claimTs"] as const) {
        if (changed[field] !== undefined) {
          (target as unknown as Record<string, unknown>)[field] =
            changed[field];
        }
      }
      if (changed.renotify && !target.renotify) {
        state.seq += 1;
        target.seq = state.seq;
        target.renotify = true;
        state.messages.sort((a, b) => a.seq - b.seq);
      }
      Object.assign(changed, target);
    } else {
      state.seq += 1;
      changed.seq = state.seq;
      state.messages.push({ ...changed });
      state.messages = state.messages
        .slice(-MAX_MESSAGES);
    }
    if (changed.audio && changed.seq !== prevSeq) {
      // Whole-clip audio is keyed by seq; follow the
      // reassignment so the clip is not orphaned.
      try {
        const clip = await env.DATA_BUCKET.get(
          `felis-inbox/audio/${prevSeq}.wav`);
        if (clip) {
          await env.DATA_BUCKET.put(
            `felis-inbox/audio/${changed.seq}.wav`,
            clip.body,
            { httpMetadata: { contentType: "audio/wav" } });
        }
      } catch { /* text record stands without clip */ }
    }
  }
  throw new Error("felis-inbox state conflict");
}

// Attachment refs ride inside message text. Longest-wins
// dedupe must union them, never erase: an attachment-only
// copy arriving after the text final was dropped as
// "shorter", and a longer text final replaced a stored
// ref-only copy, so media vanished from the tab
// (2026-12-26 report).
function attachmentRefs(text: string): string[] {
  const refs: string[] = [];
  const add = (raw: string) => {
    const ref = raw.replace(/^sandbox:\/\//, "")
      .replace(/^~\//, "").replace(/^workspace\//, "")
      .split("?")[0];
    if (ref && !refs.includes(ref)) refs.push(ref);
  };
  for (const m of text.matchAll(
      /sandbox:\/\/[^\s<>")\]]+/g)) add(m[0]);
  for (const m of text.matchAll(
      /\[(?:image|video|audio|file|document):[^\s\]]+\s+([^\]]+)\]/g)) {
    add((m[1] ?? "").trim());
  }
  return refs;
}

function mergeAttachmentRefs(base: string,
    other: string): string {
  let result = base;
  for (const ref of attachmentRefs(other)) {
    if (result.includes(ref)) continue;
    const name = ref.split("/").pop() ?? ref;
    const line = `![${name}](sandbox://workspace/${ref})`;
    result = result ? `${result}\n${line}` : line;
  }
  return result;
}

// irodori-emotion-v1 (2026-12-31 user request): the
// tablet bridge derives a per-sentence Irodori-TTS
// delivery plan from the main-chat text it already
// receives and rides it on the voice chunk; the phone
// synthesizes with Irodori when it can and falls back
// to the chibi audio on the chunk when it cannot.
// Delivery metadata only: never shown in notifications
// or UI. Validated here (fixed 14-label allowlist,
// string caps, numeric ranges) so a bad plan can never
// reach the phone; an invalid plan is dropped, never
// the chunk. Caps mirror the bridge sanitizer.
interface FelisIrodoriPlan {
  emotion: string; intensity: number;
  style_caption: string; tagged_text: string;
  speed_delta: number;
}

const IRODORI_EMOTIONS = new Set([
  "love", "joy", "cheer", "praise", "relief", "worry",
  "sad", "apology", "surprise", "shy", "playful",
  "sleepy", "serious", "calm",
]);
const MAX_IRODORI_CAPTION_CHARS = 200;
const MAX_IRODORI_TAGGED_CHARS = 600;

function sanitizeIrodoriPlan(
  value: unknown,
): FelisIrodoriPlan | undefined {
  if (!value || typeof value !== "object") return undefined;
  const plan = value as Record<string, unknown>;
  const emotion = plan.emotion;
  const caption = plan.style_caption;
  const tagged = plan.tagged_text;
  const intensity = plan.intensity;
  const speed = plan.speed_delta;
  if (typeof emotion !== "string"
      || !IRODORI_EMOTIONS.has(emotion)
      || typeof caption !== "string" || !caption
      || caption.length > MAX_IRODORI_CAPTION_CHARS
      || typeof tagged !== "string" || !tagged
      || tagged.length > MAX_IRODORI_TAGGED_CHARS
      || typeof intensity !== "number"
      || !Number.isFinite(intensity)
      || typeof speed !== "number"
      || !Number.isFinite(speed)) {
    return undefined;
  }
  return {
    emotion,
    intensity: Math.round(
      Math.max(0, Math.min(1, intensity)) * 100) / 100,
    style_caption: caption,
    tagged_text: tagged,
    speed_delta: Math.round(
      Math.max(-0.08, Math.min(0.08, speed)) * 1000)
      / 1000,
  };
}

interface FelisVoiceChunk {
  vseq: number; id: string; idx: number;
  text: string; ts: number; audio?: boolean;
  irodori?: FelisIrodoriPlan;
}

interface FelisVoiceState {
  seq: number; chunks: FelisVoiceChunk[];
}

async function loadVoiceState(
  env: Env,
): Promise<FelisVoiceState> {
  if (!env.DATA_BUCKET) return { seq: 0, chunks: [] };
  try {
    const object = await env.DATA_BUCKET.get(VOICE_KEY);
    if (!object) return { seq: 0, chunks: [] };
    const parsed = JSON.parse(await object.text()) as
      Partial<FelisVoiceState>;
    const chunks = Array.isArray(parsed.chunks)
      ? parsed.chunks.filter(c => c
          && typeof c.vseq === "number"
          && typeof c.id === "string"
          && typeof c.idx === "number"
          && typeof c.text === "string")
        // irodori-emotion-v1: stored plans are
        // re-validated on load; a corrupt/legacy plan
        // is stripped, the chunk itself stays.
        .map(c => {
          const irodori = sanitizeIrodoriPlan(c.irodori);
          if (irodori) return { ...c, irodori };
          const { irodori: _dropped, ...rest } = c;
          return rest;
        })
      : [];
    return {
      seq: typeof parsed.seq === "number" ? parsed.seq : 0,
      chunks,
    };
  } catch {
    return { seq: 0, chunks: [] };
  }
}

async function voiceAudioKey(
  id: string, idx: number,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(id));
  const hex = [...new Uint8Array(digest)]
    .map(b => b.toString(16).padStart(2, "0")).join("");
  return `felis-inbox/voice/${hex}-${idx}.wav`;
}

interface FelisPartial {
  id: string; text: string; ts: number; rev: number;
}

async function loadPartial(
  env: Env,
): Promise<FelisPartial | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(PARTIAL_KEY);
    if (!object) return null;
    const parsed = JSON.parse(await object.text()) as
      Partial<FelisPartial>;
    if (typeof parsed.id !== "string"
        || typeof parsed.text !== "string"
        || !parsed.text) return null;
    // A partial older than 3 minutes is a dead generation;
    // never surface it as if it were live.
    const ts = typeof parsed.ts === "number" ? parsed.ts : 0;
    if (Date.now() - ts > 180_000) return null;
    return {
      id: parsed.id, text: parsed.text, ts,
      rev: typeof parsed.rev === "number" ? parsed.rev : ts,
    };
  } catch {
    return null;
  }
}

export interface FelisActivityItem {
  id: string; title: string; state: string; started: number;
  detail?: string;
}

interface FelisActivity {
  rev: number; ts: number; items: FelisActivityItem[];
}

async function loadActivity(
  env: Env,
): Promise<FelisActivity | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(ACTIVITY_KEY);
    if (!object) return null;
    const parsed = JSON.parse(await object.text()) as
      Partial<FelisActivity>;
    const ts = typeof parsed.ts === "number" ? parsed.ts : 0;
    // The bridge heartbeats every 60s while work runs; an
    // older copy means the bridge is down, not live work.
    if (!ts || Date.now() - ts > 180_000) return null;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter((i): i is FelisActivityItem => !!i
          && typeof i === "object"
          && typeof i.id === "string" && !!i.id
          && typeof i.title === "string" && !!i.title)
        .map(i => ({
          id: i.id.slice(0, MAX_ID_CHARS),
          title: i.title.slice(0, 80),
          state: typeof i.state === "string"
            ? i.state.slice(0, 24) : "",
          // Concrete current step (gadget activity_text),
          // shown as the panel's second line (2026-12-27).
          detail: typeof i.detail === "string"
            ? i.detail.trim().slice(0, 80) : "",
          started: typeof i.started === "number"
            ? i.started : ts,
        })).slice(0, 8)
      : [];
    return {
      rev: typeof parsed.rev === "number" ? parsed.rev : ts,
      ts, items,
    };
  } catch {
    return null;
  }
}

/** Delete the streaming partial only when it belongs to
 *  the message that just completed and holds nothing
 *  longer than the final: a final post (delayed by TTS
 *  synthesis on the bridge) must not wipe the next
 *  message's live partial, nor a longer continuation. */
async function clearPartialIfDone(
  env: Env, id: string, finalLength: number,
): Promise<void> {
  if (!env.DATA_BUCKET) return;
  const partial = await loadPartial(env);
  if (partial && partial.id === id
      && partial.text.length <= finalLength) {
    await env.DATA_BUCKET.delete(PARTIAL_KEY).catch(() => {});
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
  if (body.bridgeHeartbeat === true) {
    // Tablet bridge liveness for the VM relay fallback:
    // fresh heartbeat = bridge owns the reply queue.
    const ts = typeof body.ts === "number" && body.ts > 0
      ? body.ts : Date.now();
    if (env.DATA_BUCKET) {
      await env.DATA_BUCKET.put(BRIDGE_KEY,
        JSON.stringify({ ts }), {
          httpMetadata: { contentType: "application/json" },
        });
    }
    return json({ ok: true, bridgeHeartbeat: true });
  }
  if (body.activity === true) {
    const ts = typeof body.ts === "number" && body.ts > 0
      ? body.ts : Date.now();
    const rev = typeof body.rev === "number" ? body.rev : ts;
    const items = Array.isArray(body.items)
      ? body.items.filter((i): i is Record<string, unknown> =>
          !!i && typeof i === "object"
          && typeof i.id === "string" && !!i.id
          && typeof i.title === "string" && !!i.title.trim())
        .map(i => ({
          id: (i.id as string).slice(0, MAX_ID_CHARS),
          title: (i.title as string).trim().slice(0, 80),
          state: typeof i.state === "string"
            ? i.state.slice(0, 24) : "",
          started: typeof i.started === "number"
            && i.started > 0 ? i.started : ts,
        })).slice(0, 8)
      : [];
    if (env.DATA_BUCKET) {
      const current = await loadActivity(env);
      // Out-of-order posts must not resurrect finished work.
      if (!current || rev >= current.rev) {
        await env.DATA_BUCKET.put(ACTIVITY_KEY,
          JSON.stringify({ rev, ts, items }), {
            httpMetadata: { contentType: "application/json" },
          });
      }
    }
    return json({ ok: true, activity: true, items: items.length });
  }
  const id = typeof body.id === "string"
    ? body.id.slice(0, MAX_ID_CHARS) : "";
  const text = typeof body.text === "string"
    ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  if (!id || !text) return json({ error: "id/text required" }, { status: 400 });
  const ts = typeof body.ts === "number" && body.ts > 0
    ? body.ts : Date.now();
  // Streaming partial (2026-12-25 immediacy): the bridge
  // posts sentence-sized prefixes while the reply is still
  // generating, so the Muse tab shows text as it arrives.
  // Kept in its own object so the resident notification/
  // voice path (seq-based) never fires on a partial.
  //
  // Longest text wins, everywhere (2026-12-25 truncation
  // report): one assistant message can finish in segments
  // (delta.message_done per block, tool calls between), so
  // an early "final" may hold only the first segment and
  // later partials/finals carry the continuation. Partial
  // posts are also fire-and-forget and can land out of
  // order. A shorter copy must never replace a longer one.
  if (body.voice_chunk === true) {
    const idx = typeof body.idx === "number"
      && Number.isInteger(body.idx) && body.idx >= 0
      && body.idx < MAX_VOICE_CHUNKS ? body.idx : -1;
    if (idx < 0 || text.length > MAX_VOICE_CHUNK_TEXT_CHARS) {
      return json({ error: "idx/text invalid" },
        { status: 400 });
    }
    if (!env.DATA_BUCKET) {
      return json({ error: "no bucket" }, { status: 503 });
    }
    const chunkAudioB64 = typeof body.audio_b64 === "string"
      && body.audio_b64.length <= MAX_VOICE_AUDIO_B64_CHARS
      ? body.audio_b64 : "";
    const voice = await loadVoiceState(env);
    // irodori-emotion-v1: validated plan rides the
    // chunk and returns on the poll (voice: chunks);
    // invalid plans are dropped, never the chunk.
    const irodori = sanitizeIrodoriPlan(body.irodori);
    const dupe = voice.chunks.find(
      c => c.id === id && c.idx === idx);
    if (dupe) {
      // A chunk stored before the plan existed gains
      // it from the later copy; vseq never changes.
      if (irodori && !dupe.irodori) {
        dupe.irodori = irodori;
        await env.DATA_BUCKET.put(VOICE_KEY,
          JSON.stringify(voice), {
            httpMetadata: { contentType: "application/json" },
          });
      }
      return json({ ok: true, vseq: dupe.vseq,
        deduped: true });
    }
    voice.seq += 1;
    const chunk: FelisVoiceChunk = {
      vseq: voice.seq, id, idx, text, ts,
      ...(chunkAudioB64 ? { audio: true } : {}),
      ...(irodori ? { irodori } : {}),
    };
    voice.chunks.push(chunk);
    const prunedChunks = voice.chunks.slice(
      0, -MAX_VOICE_CHUNKS);
    voice.chunks = voice.chunks.slice(-MAX_VOICE_CHUNKS);
    if (chunkAudioB64) {
      await env.DATA_BUCKET.put(
        await voiceAudioKey(id, idx),
        decodeBase64(chunkAudioB64),
        { httpMetadata: { contentType: "audio/wav" } });
    }
    for (const old of prunedChunks) {
      if (old.audio) {
        await env.DATA_BUCKET.delete(
          await voiceAudioKey(old.id, old.idx))
          .catch(() => {});
      }
    }
    await env.DATA_BUCKET.put(VOICE_KEY,
      JSON.stringify(voice), {
        httpMetadata: { contentType: "application/json" },
      });
    return json({ ok: true, vseq: voice.seq });
  }
  if (body.partial === true) {
    const rev = typeof body.rev === "number" ? body.rev : ts;
    if (env.DATA_BUCKET) {
      const [current, state] = await Promise.all([
        loadPartial(env), loadState(env),
      ]);
      const final = state.messages.find(m => m.id === id);
      const missingRefs = (holder: string) =>
        mergeAttachmentRefs(holder, text) !== holder;
      const stale = (current !== null
          && (rev < current.rev
            || (current.id === id
              && current.text.length >= text.length
              && current.text.startsWith(text)
              && !missingRefs(current.text))))
        // A late partial must not resurrect a message the
        // final already completed at >= this length; a
        // longer partial is a live continuation, keep it.
        // A partial carrying attachment refs the final
        // lacks is not stale either: dropping it erased
        // the media (2026-12-26).
        || (final !== undefined
          && final.text.length >= text.length
          && final.text.startsWith(text)
          && !missingRefs(final.text));
      if (!stale) {
        await env.DATA_BUCKET.put(PARTIAL_KEY, JSON.stringify(
          { id, text, ts, rev }),
          { httpMetadata: { contentType: "application/json" } });
      }
    }
    return json({ ok: true, partial: true });
  }
  let loaded: LoadedState;
  try {
    loaded = await loadStateEtag(env);
  } catch {
    return json({ error: "state unavailable" },
      { status: 503 });
  }
  const state = loaded.state;
  // alt-<base>: plain 2+ sentence reply alternating
  // Felis/Sakura per sentence (2026-12-27 user request);
  // the app expands it into sentence bubbles.
  const speaker = body.speaker === "sakura"
    ? "sakura"
    : body.speaker === "llmjp" ? "llmjp"
    : body.speaker === "workers" ? "workers"
    : body.speaker === "alt-felis" ? "alt-felis"
    : body.speaker === "alt-workers" ? "alt-workers"
    : body.speaker === "alt-sakura" ? "alt-sakura" : "";
  const voiceChunks = typeof body.voice_chunks === "number"
    && Number.isInteger(body.voice_chunks)
    && body.voice_chunks > 0
    && body.voice_chunks <= MAX_VOICE_CHUNKS
    ? body.voice_chunks : 0;
  const audioB64 = typeof body.audio_b64 === "string"
    && body.audio_b64.length <= MAX_AUDIO_B64_CHARS
    ? body.audio_b64 : "";
  const existing = state.messages.find(m => m.id === id);
  if (existing) {
    // Union attachment refs both ways: the longer copy
    // wins for text, but refs only the shorter copy
    // carries (attachment-only event) still land.
    const bodyLength = (value: string) => value
      .replace(/!\[[^\]]*\]\(sandbox:\/\/[^)]+\)/g, "")
      .replace(/\[(?:image|video|audio|file|document):[^\]]+\]/g, "")
      .trim().length;
    const mergedText = bodyLength(text)
        > bodyLength(existing.text)
      ? mergeAttachmentRefs(text, existing.text)
      : mergeAttachmentRefs(existing.text, text);
    if (mergedText === existing.text) {
      return json({ ok: true, seq: existing.seq, deduped: true });
    }
    // Continuation of an already-posted segment: grow the
    // stored text in place. The message seq stays, so the
    // resident notification/voice path does not re-fire;
    // state.seq still bumps so history long-polls (whose
    // stamp carries felisSeq) return the completed text.
    // Any continuation change must re-notify (2026-12-29
    // audit): same-seq in-place growth never reached the
    // phone, so a stamp landing after the text segment
    // never showed, and a text-only final left the
    // partial segment in the shade. Fresh seq + renotify;
    // the app re-posts without re-reading only when it
    // actually delivered this id before.
    if (existing.audio && !existing.audioSeq) {
      existing.audioSeq = existing.seq;
    }
    existing.text = mergedText;
    // notif-fresh-drop-v1: continuation carries the
    // latest segment's ts, not the first segment's,
    // so a long reply's final is judged fresh.
    existing.ts = Math.max(existing.ts || 0, ts);
    state.seq += 1;
    existing.seq = state.seq;
    existing.renotify = true;
    state.messages.sort((a, b) => a.seq - b.seq);
    if (audioB64) {
      existing.audio = true;
      existing.audioSeq = existing.seq;
    }
    if (voiceChunks) existing.voiceChunks = voiceChunks;
    if (speaker) existing.speaker = speaker;
    state.seq += 1;
    if (env.DATA_BUCKET) {
      if (audioB64) {
        const bytes = decodeBase64(audioB64);
        await env.DATA_BUCKET.put(
          audioKey(existing.seq), bytes,
          { httpMetadata: { contentType: "audio/wav" } });
      }
      // Store the final BEFORE clearing the partial: a
      // history poll landing between the two writes must
      // see the final (history merge suppresses the
      // covered partial), never neither — that gap made
      // the streaming bubble vanish for a beat before
      // the completed text replaced it (2026-12-25).
      await persistState(env, KEY, "felis", state,
        existing, loaded);
      await clearPartialIfDone(env, id,
        mergedText.length);
    }
    return json({ ok: true, seq: existing.seq, updated: true });
  }
  state.seq += 1;
  const message: FelisInboxMessage = {
    seq: state.seq, id, text, ts,
    ...(audioB64
      ? { audio: true, audioSeq: state.seq } : {}),
    ...(voiceChunks ? { voiceChunks } : {}),
    ...(speaker ? { speaker } : {}),
  };
  state.messages.push(message);
  const pruned = state.messages.slice(0, -MAX_MESSAGES);
  state.messages = state.messages.slice(-MAX_MESSAGES);
  if (env.DATA_BUCKET && audioB64) {
    const bytes = decodeBase64(audioB64);
    await env.DATA_BUCKET.put(
      audioKey(message.seq), bytes,
      { httpMetadata: { contentType: "audio/wav" } });
  }
  if (env.DATA_BUCKET) {
    for (const old of pruned) {
      if (old.audio) {
        await env.DATA_BUCKET.delete(
          audioKey(old.audioSeq ?? old.seq));
      }
    }
  }
  if (env.DATA_BUCKET) {
    // Final first, partial clear second (see above): no
    // history snapshot may contain neither copy.
    await persistState(env, KEY, "felis", state,
      message, loaded);
    await clearPartialIfDone(env, id, text.length);
  }
  return json({ ok: true, seq: state.seq });
}

export async function readFelisInbox(
  request: Request, env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const after = Number(params.get("after") ?? "0");
  // Streaming voice chunks ride the same long-poll so the
  // phone wakes as each sentence is synthesized. Only
  // apps that send vafter get them: an older app waking on
  // voice-only changes would re-poll in a tight loop.
  const hasVafter = params.has("vafter");
  const vafter = Number(params.get("vafter") ?? "0");
  // Long poll (2026-12-24 lag reduction): wait up to `wait`
  // seconds (clamped 50, load-reduction-v1: Wi-Fi apps hold
  // 50s to halve resident wakeups) for a newer message,
  // re-checking R2 every 300ms via head/etag (pollRefresh).
  const waitSec = Math.min(50, Math.max(0,
    Number(params.get("wait") ?? "0") || 0));
  const deadline = Date.now() + waitSec * 1000;
  const stateCache = makePollCache<FelisInboxState>();
  const voiceCache = makePollCache<FelisVoiceState>();
  for (;;) {
    const [state, voice] = await Promise.all([
      pollRefresh(env, KEY, stateCache, () => loadState(env)),
      hasVafter
        ? pollRefresh(env, VOICE_KEY, voiceCache,
            () => loadVoiceState(env))
        : Promise.resolve({ seq: 0, chunks: [] }),
    ]);
    // Seq gate before filtering (2026-12-29): a held
    // poll wakes ~83 times; scanning 200 messages on
    // every tick when nothing changed is pure CPU.
    const now = Date.now();
    const messages = Number.isFinite(after)
        && state.seq <= after ? []
      : state.messages.filter(
          m => (!Number.isFinite(after) || m.seq > after)
            && realtimeFresh(m.ts, now, NOTIF_FRESH_MS));
    const chunks = !hasVafter ? []
      : Number.isFinite(vafter) && voice.seq <= vafter ? []
      : voice.chunks.filter(
          c => (!Number.isFinite(vafter) || c.vseq > vafter)
            && realtimeFresh(c.ts, now, VOICE_FRESH_MS));
    // A stale-only backlog returns the tip at once:
    // the client advances its cursor past abandoned
    // rows instead of holding, then bursting.
    if (messages.length > 0 || chunks.length > 0
        || (Number.isFinite(after) && state.seq > after)
        || (hasVafter && Number.isFinite(vafter)
            && voice.seq > vafter)
        || Date.now() >= deadline) {
      return json({ seq: state.seq, messages,
        voiceSeq: voice.seq, voice: chunks });
    }
    await new Promise(r => setTimeout(r,
      Math.min(300, deadline - Date.now())));
  }
}

const audioKey = (seq: number) =>
  `felis-inbox/audio/${seq}.wav`;

/** Decode base64 without a per-character callback:
 *  Uint8Array.from(binary, c => c.charCodeAt(0)) over a
 *  multi-MB WAV exceeded the Worker CPU limit, so the
 *  whole inbox post (long text included) failed and the
 *  message vanished once its partial expired
 *  (2026-12-25 report). Chunked atob + a plain loop is
 *  far cheaper. */
function decodeBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function readFelisInboxAudio(
  request: Request, env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const vseq = Number(params.get("voice") ?? "0");
  if (env.DATA_BUCKET && Number.isInteger(vseq)
      && vseq > 0) {
    const voice = await loadVoiceState(env);
    const chunk = voice.chunks.find(c => c.vseq === vseq);
    if (!chunk || !chunk.audio) {
      return json({ error: "not found" }, { status: 404 });
    }
    const object = await env.DATA_BUCKET.get(
      await voiceAudioKey(chunk.id, chunk.idx));
    if (!object) {
      return json({ error: "not found" }, { status: 404 });
    }
    return new Response(object.body, {
      headers: { "Content-Type": "audio/wav" },
    });
  }
  const seq = Number(params.get("seq") ?? "0");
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
  options: { jobToken?: boolean } = {},
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  if (typeof body.claimSeq === "number") {
    // VM relay claim (job token only): mark one queued
    // phone message as taken so a revived bridge skips it.
    if (!options.jobToken) {
      return json({ error: "job token required" },
        { status: 403 });
    }
    let claimLoaded: LoadedState;
    try {
      claimLoaded = await loadStateEtag(env, REPLY_KEY);
    } catch {
      return json({ error: "state unavailable" },
        { status: 503 });
    }
    const claimState = claimLoaded.state;
    const target = claimState.messages.find(
      m => m.seq === body.claimSeq);
    if (!target) {
      return json({ error: "not found" }, { status: 404 });
    }
    target.claimedBy = "relay";
    target.claimTs = Date.now();
    // Same CAS persist as message writes: a direct put
    // here overwrote concurrent replies and their
    // archive tail. Claim metadata itself is not
    // re-archived (archiveChanged=false).
    await persistState(env, REPLY_KEY, "user",
      claimState, target, claimLoaded, false);
    return json({ ok: true, claimed: target.seq });
  }
  const id = typeof body.id === "string"
    ? body.id.slice(0, MAX_ID_CHARS) : "";
  const text = typeof body.text === "string"
    ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  if (!id || !text) return json({ error: "id/text required" }, { status: 400 });
  const origin = body.origin === "main" ? "main"
    : body.origin === "workers" ? "workers" : "";
  const mode = body.mode === "llmjp" ? "llmjp" : "";
  // Only the bridge (origin:"main") may stamp the observed
  // time; phone-typed replies are stamped here.
  const ts = origin === "main"
    && typeof body.ts === "number" && body.ts > 0
    ? body.ts : Date.now();
  let loaded: LoadedState;
  try {
    loaded = await loadStateEtag(env, REPLY_KEY);
  } catch {
    return json({ error: "state unavailable" },
      { status: 503 });
  }
  const state = loaded.state;
  const existing = state.messages.find(m => m.id === id);
  if (existing) {
    return json({ ok: true, seq: existing.seq, deduped: true });
  }
  // A phone-typed reply reappears in the main chat and the
  // bridge observes it as origin:"main"; that echo is the
  // same message, not a second one.
  if (origin === "main") {
    const echo = state.messages.find(m => m.text === text
      && Math.abs(m.ts - ts) < 180_000);
    if (echo) {
      return json({ ok: true, seq: echo.seq, deduped: true });
    }
  }
  state.seq += 1;
  const replyMessage: FelisInboxMessage = {
    seq: state.seq, id, text, ts,
    ...(origin ? { origin } : {}),
    ...(mode ? { mode } : {}),
  };
  state.messages.push(replyMessage);
  state.messages = state.messages.slice(-MAX_MESSAGES);
  await persistState(env, REPLY_KEY, "user", state,
    replyMessage, loaded);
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
  const stateCache = makePollCache<FelisInboxState>();
  for (;;) {
    const state = await pollRefresh(env, REPLY_KEY,
      stateCache, () => loadState(env, REPLY_KEY));
    const messages = Number.isFinite(after)
        && state.seq <= after ? []
      : state.messages.filter(
          m => !Number.isFinite(after) || m.seq > after);
    if (messages.length > 0 || Date.now() >= deadline) {
      // Relay fallback signals (2026-12-26): bridge
      // heartbeat + latest partial/activity/Felis ts, so
      // the VM relay only takes over when the tablet is
      // really off and nothing already answered.
      // Partial/activity/inbox come through the shared
      // poll cache (2026-12-29): loading them fresh
      // here re-parsed the full inbox state on every
      // reply-poll completion (~25s per poller), which
      // is what pushed GET /reply to 134 sampled
      // exceededCpu in 24h.
      const [bridgeObj, partial, activity, inbox] =
        await Promise.all([
          env.DATA_BUCKET
            ? env.DATA_BUCKET.get(BRIDGE_KEY).catch(() => null)
            : Promise.resolve(null),
          pollRefresh(env, PARTIAL_KEY,
            makePollCache<FelisPartial | null>(),
            () => loadPartial(env)).catch(() => null),
          pollRefresh(env, ACTIVITY_KEY,
            makePollCache<FelisActivity | null>(),
            () => loadActivity(env)).catch(() => null),
          pollRefresh(env, KEY,
            makePollCache<FelisInboxState>(),
            () => loadState(env)).catch(
              () => ({ seq: 0, messages: [] })),
        ]);
      let bridgeTs = 0;
      try {
        if (bridgeObj) {
          const parsed = JSON.parse(
            await bridgeObj.text()) as { ts?: unknown };
          bridgeTs = typeof parsed.ts === "number"
            ? parsed.ts : 0;
        }
      } catch { bridgeTs = 0; }
      const lastFelisTs = inbox.messages.reduce(
        (max, m) => Math.max(max, m.ts || 0), 0);
      return json({ seq: state.seq, messages, bridgeTs,
        partialTs: partial?.ts ?? 0,
        activityTs: activity?.ts ?? 0, lastFelisTs });
    }
    await new Promise(r => setTimeout(r,
      Math.min(300, deadline - Date.now())));
  }
}

export async function readFelisHistory(
  request: Request, env: Env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const waitSec = Math.min(25, Math.max(0,
    Number(params.get("wait") ?? "0") || 0));
  const known = params.get("known") ?? "";
  const deadline = Date.now() + waitSec * 1000;
  const felisCache = makePollCache<FelisInboxState>();
  const userCache = makePollCache<FelisInboxState>();
  const partialCache = makePollCache<FelisPartial | null>();
  const activityCache = makePollCache<FelisActivity | null>();
  for (;;) {
    const [felis, user, rawPartial, rawActivity] =
      await Promise.all([
        pollRefresh(env, KEY, felisCache,
          () => loadState(env)),
        pollRefresh(env, REPLY_KEY, userCache,
          () => loadState(env, REPLY_KEY)),
        pollRefresh(env, PARTIAL_KEY, partialCache,
          () => loadPartial(env)),
        pollRefresh(env, ACTIVITY_KEY, activityCache,
          () => loadActivity(env)),
      ]);
    // Cached partial/activity must still expire on time
    // even when the R2 object never changes again.
    const partial = rawPartial
        && Date.now() - rawPartial.ts <= 180_000
      ? rawPartial : null;
    const activity = rawActivity
        && Date.now() - rawActivity.ts <= 180_000
      ? rawActivity : null;
    const baseStamp = `${felis.seq}:${user.seq}:`
      + (partial ? `${partial.id}@${partial.rev}` : "");
    const stamp = `${baseStamp}:a${activity?.rev ?? 0}`;
    // Apps older than the work panel send no ":a<rev>" part;
    // compare their known stamp against the base only, or
    // every long-poll would return instantly in a tight loop
    // until the phone updates.
    const knownMatches = known.includes(":a")
      ? stamp === known : baseStamp === known;
    if (!knownMatches || Date.now() >= deadline) {
      // A partial longer than the same-id final is the
      // continuation of a segmented reply: it replaces
      // that final in the merge (still marked partial)
      // instead of being suppressed by the id match,
      // which is what left the second-latest Felis
      // message cut off (2026-12-25 report).
      const partialFinal = partial
        ? felis.messages.find(m => m.id === partial.id)
        : undefined;
      const showPartial = partial !== null
        && (partialFinal === undefined
          || partial.text.length > partialFinal.text.length
          || mergeAttachmentRefs(partialFinal.text,
              partial.text) !== partialFinal.text);
      const messages = [
        ...felis.messages
          .filter(m => !(showPartial
            && partialFinal !== undefined
            && m.id === partialFinal.id))
          .map(m => ({
            role: m.speaker === "sakura"
              ? "sakura"
              : m.speaker === "llmjp" ? "llmjp"
              : m.speaker === "workers" ? "workers"
              : m.speaker === "alt-felis" ? "alt-felis"
              : m.speaker === "alt-workers"
                ? "alt-workers"
              : m.speaker === "alt-sakura" ? "alt-sakura"
              : "felis",
            seq: m.seq, id: m.id,
            text: m.text, ts: m.ts,
          })),
        ...user.messages.map(m => ({
          role: "user", seq: m.seq, id: m.id,
          text: m.text, ts: m.ts,
        })),
        ...(showPartial && partial
          ? [{ role: "felis",
              seq: partialFinal?.seq ?? felis.seq + 1,
              id: partial.id,
              text: mergeAttachmentRefs(partial.text,
                partialFinal?.text ?? ""),
              ts: partialFinal?.ts ?? partial.ts,
              partial: true }]
          : []),
      ].sort((a, b) => a.ts - b.ts
        || (a.role === b.role ? a.seq - b.seq
          : a.role === "user" ? -1 : 1));
      return json({
        felisSeq: felis.seq, userSeq: user.seq,
        partialRev: partial?.rev ?? 0,
        partialId: partial?.id ?? "",
        activityRev: activity?.rev ?? 0,
        activity: activity?.items ?? [], messages,
      });
    }
    await new Promise(r => setTimeout(r,
      Math.min(300, deadline - Date.now())));
  }
}

interface AttachmentEntry {
  path: string;
  name: string;
  mime: string;
  size: number;
  ts: number;
}

async function attachmentKey(path: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(path));
  const hex = [...new Uint8Array(digest)]
    .map(b => b.toString(16).padStart(2, "0")).join("");
  return `felis-inbox/attachments/${hex}`;
}

async function loadAttachmentIndex(
  env: Env,
): Promise<AttachmentEntry[]> {
  if (!env.DATA_BUCKET) return [];
  try {
    const object = await env.DATA_BUCKET.get(ATTACH_INDEX_KEY);
    if (!object) return [];
    const parsed = JSON.parse(await object.text()) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is AttachmentEntry => !!e
      && typeof e === "object"
      && typeof (e as AttachmentEntry).path === "string");
  } catch {
    return [];
  }
}

/** Normalize a ref as it appears in chat text to the
 *  workspace-relative path the uploader and phone agree on:
 *  strips sandbox://, a leading workspace/ or ~/workspace/,
 *  and rejects traversal outside the workspace. */
export function normalizeAttachmentPath(raw: string): string {
  let path = raw.trim();
  path = path.replace(/^sandbox:\/\//, "");
  path = path.replace(/^~\//, "");
  path = path.replace(/^workspace\//, "");
  try { path = decodeURIComponent(path); } catch { /* keep */ }
  if (!path || path.startsWith("/") || path.includes("\\")
      || path.split("/").includes("..")
      || path.length > 512) return "";
  return path;
}

export const KURASHI_ATTACHMENT_PREFIX =
  "user/kurashi-attachments/";

export async function receiveFelisAttachment(
  request: Request, env: Env,
  options: { pairedDevice?: boolean } = {},
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const path = normalizeAttachmentPath(
    typeof body.path === "string" ? body.path : "");
  const dataB64 = typeof body.data_b64 === "string"
    ? body.data_b64 : "";
  if (!path || !dataB64
      || dataB64.length > MAX_ATTACHMENT_B64_CHARS) {
    return json({ error: "path/data_b64 required" },
      { status: 400 });
  }
  if (options.pairedDevice
      && !path.startsWith(KURASHI_ATTACHMENT_PREFIX)) {
    return json({ error: "paired uploads are limited to "
      + KURASHI_ATTACHMENT_PREFIX }, { status: 403 });
  }
  if (!env.DATA_BUCKET) {
    return json({ error: "no bucket" }, { status: 503 });
  }
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(dataB64);
  } catch {
    return json({ error: "invalid base64" }, { status: 400 });
  }
  const name = (typeof body.name === "string" && body.name
    ? body.name : path.split("/").pop() ?? "file")
    .slice(0, 200);
  const mime = (typeof body.mime === "string" && body.mime
    ? body.mime : "application/octet-stream").slice(0, 100);
  const key = await attachmentKey(path);
  await env.DATA_BUCKET.put(key, bytes, {
    httpMetadata: { contentType: mime },
  });
  const index = (await loadAttachmentIndex(env))
    .filter(e => e.path !== path);
  index.push({ path, name, mime, size: bytes.length,
    ts: Date.now() });
  index.sort((a, b) => a.ts - b.ts);
  let total = index.reduce((sum, e) => sum + e.size, 0);
  while (index.length > MAX_ATTACHMENTS
      || (total > MAX_ATTACHMENT_TOTAL_BYTES
        && index.length > 1)) {
    const old = index.shift()!;
    total -= old.size;
    await env.DATA_BUCKET.delete(
      await attachmentKey(old.path)).catch(() => {});
  }
  await env.DATA_BUCKET.put(ATTACH_INDEX_KEY,
    JSON.stringify(index), {
      httpMetadata: { contentType: "application/json" },
    });
  return json({ ok: true, path, size: bytes.length });
}

export async function readFelisAttachment(
  request: Request, env: Env,
): Promise<Response> {
  const path = normalizeAttachmentPath(
    new URL(request.url).searchParams.get("path") ?? "");
  if (!path || !env.DATA_BUCKET) {
    return json({ error: "not found" }, { status: 404 });
  }
  const entry = (await loadAttachmentIndex(env))
    .find(e => e.path === path);
  const object = await env.DATA_BUCKET.get(
    await attachmentKey(path));
  if (!object) {
    return json({ error: "not found" }, { status: 404 });
  }
  const name = (entry?.name ?? path.split("/").pop() ?? "file")
    .replace(/["\r\n]/g, "_");
  return new Response(object.body, {
    headers: {
      "Content-Type": entry?.mime
        ?? "application/octet-stream",
      "Content-Disposition":
        `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
