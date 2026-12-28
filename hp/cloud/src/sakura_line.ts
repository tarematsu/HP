import { json } from "./http";
import type { Env } from "./sources";

// Sakura / Felis-comeback one-liners via Workers AI
// (2026-12-27 user request): the tablet bridge sends the
// thick persona prompt it already builds; this endpoint
// only runs the model. Job-token only (ASSETS_TOKEN, same
// as felis-inbox writes), never public. No D1/Queue
// writes; R2 holds the day usage counter and the
// generation/decision log under workers-ai-log/
// (batched, see recordWorkersAiLog).
//
// Billing guard: Workers Paid bills neurons past the
// 10,000/day free allocation, so generation must fail
// (bridge falls back to the Muse side chat, then the
// template bank) instead of spending. Two layers:
// (1) the bridge keeps a persistent per-UTC-day neuron
// estimate and stops calling near the cap; (2) this
// isolate-local counter below caps runaway loops even
// if the bridge state is lost. Rates are neurons per
// 1M tokens from the Workers AI pricing page
// (checked 2026-12-27).

export const SAKURA_MODELS = {
  "@cf/zai-org/glm-4.7-flash": { input: 5500, output: 36400 },
  "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27273 },
  "@cf/openai/gpt-oss-20b": { input: 18182, output: 27273 },
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": {
    input: 26668, output: 204805,
  },
} as const;

export type SakuraModel = keyof typeof SAKURA_MODELS;

// qwen3-30b-a3b-fp8 was retired 2026-11-20 (5028)
// despite still being on the pricing page. 2026-12-27
// comparison (thick sakura prompt, ~1.1k in / ~17 out):
// glm-4.7-flash 7.1 neurons but 0.9-13.3s with ~20%
// disconnects; gemma-4-26b-a4b-it 10.0 neurons, stable
// 0.75-1.7s, good Japanese; gpt-oss-20b 26 neurons,
// fast; llama-3.3-70b 37 neurons, 1.8-5.1s. Gemma
// wins on stability; ~16 neurons per sakura+comeback
// pair is ~600 pairs/day inside the free allocation.
// The bridge may pin a model from the allowlist above.
export const SAKURA_DEFAULT_MODEL: SakuraModel =
  "@cf/google/gemma-4-26b-a4b-it";

const DAILY_NEURON_BUDGET = 9500;
export const WORKERS_AI_FREE_NEURONS = 10000;
export const WORKERS_AI_USAGE_KEY =
  "workers-ai-usage/latest.json";

export interface WorkersAiUsage {
  day: string;
  neurons: number;
  limit: number;
  updatedAt: string;
}

export function validWorkersAiUsage(
  value: unknown,
): WorkersAiUsage | null {
  if (!value || typeof value !== "object"
      || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const day = String(record.day ?? "");
  const neurons = Number(record.neurons);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)
      || !Number.isFinite(neurons) || neurons < 0) {
    return null;
  }
  const updatedAt = typeof record.updatedAt === "string"
      && Number.isFinite(Date.parse(record.updatedAt))
    ? record.updatedAt : new Date(0).toISOString();
  return {
    day,
    neurons: Math.round(neurons * 100) / 100,
    limit: WORKERS_AI_FREE_NEURONS,
    updatedAt,
  };
}

export async function readWorkersAiUsage(
  env: Env,
): Promise<WorkersAiUsage | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(
      WORKERS_AI_USAGE_KEY);
    if (!object) return null;
    return validWorkersAiUsage(
      JSON.parse(await object.text()) as unknown);
  } catch {
    return null;
  }
}

// Accumulate today's estimate in R2 for the app header
// (2026-12-27). Best-effort: a failed write never fails
// generation; the bridge budget stays authoritative.
async function recordWorkersAiUsage(
  env: Env, day: string, delta: number,
): Promise<WorkersAiUsage | null> {
  if (!env.DATA_BUCKET || !(delta > 0)) return null;
  try {
    const prev = await readWorkersAiUsage(env);
    const base = prev && prev.day === day
      ? prev.neurons : 0;
    const usage: WorkersAiUsage = {
      day,
      neurons: Math.round((base + delta) * 100) / 100,
      limit: WORKERS_AI_FREE_NEURONS,
      updatedAt: new Date().toISOString(),
    };
    await env.DATA_BUCKET.put(
      WORKERS_AI_USAGE_KEY, JSON.stringify(usage), {
        httpMetadata: { contentType: "application/json" },
      });
    return usage;
  } catch {
    return null;
  }
}
// Utterance log (2026-12-27 user request; batched
// 2026-12-28): every generation / route decision,
// success and failure, is buffered in-isolate and
// written to R2 as one JSON-array object per 100
// entries under workers-ai-log/<UTC day>/batch-*.json,
// instead of one put per call. An aged tail flushes on
// the next record (see WORKERS_AI_LOG_MAX_AGE_MS), so
// an isolate eviction loses at most ~1h of entries,
// not up to 99. Best-effort,
// never fails generation. Privacy:
// system/few-shot prompts are never stored; input text
// only for prefiltered simple-lookup kinds (workers-
// main*, route-clef) whose local block already screened
// personal/secret topics; Sakura/chatter kinds store
// the generated line only. Secret-looking text (random
// alnum run, long digits, email/URL, password keywords)
// is redacted wholesale.
export const WORKERS_AI_LOG_PREFIX = "workers-ai-log/";

export function redactLogText(text: string): string {
  const t = text.slice(0, 600);
  if (/パスワード|トークン|秘密|口座|カード番号/.test(t)
      || /[\w.+-]+@[\w-]+\.[\w.]+/.test(t)
      || /https?:\/\//.test(t)
      || /\d{10,}/.test(t)) return "[redacted]";
  for (const tok of t.match(/[A-Za-z0-9]{6,}/g) ?? []) {
    const letters = /[A-Za-z]/.test(tok);
    const digits = /\d/.test(tok);
    if (letters && digits
        && !/^[A-Za-z]{4,}\d{1,2}$/.test(tok)) {
      return "[redacted]";
    }
    if (letters && !digits
        && !/[aeiouy]/i.test(tok)) return "[redacted]";
  }
  return t;
}

export interface WorkersAiLogEntry {
  kind: string;
  model: string;
  ok: boolean;
  ms: number;
  neurons: number;
  input?: string | undefined;
  output?: string | undefined;
  route?: string | undefined;
  confidence?: number | undefined;
  error?: string | undefined;
}

export const WORKERS_AI_LOG_BATCH = 100;
// 2026-12-29 audit: at chatter cadence 100 entries can
// take longer than an isolate lives, so a pure
// count-triggered buffer may never flush (prod showed
// zero batch objects days after the switch). Flush an
// aged or previous-UTC-day tail on the next record;
// batches stay 100 in busy periods, smaller when idle.
export const WORKERS_AI_LOG_MAX_AGE_MS = 3_600_000;

const logBuffer: Record<string, unknown>[] = [];

export function pendingWorkersAiLogCount(): number {
  return logBuffer.length;
}

/** Flush buffered entries as one batch object. */
export async function flushWorkersAiLogBuffer(
  env: Env,
): Promise<string | null> {
  if (!env.DATA_BUCKET || logBuffer.length === 0) {
    return null;
  }
  const batch = logBuffer.splice(0, logBuffer.length);
  try {
    const firstTs = String(batch[0]?.ts ?? "");
    const day = /^\d{4}-\d{2}-\d{2}/.test(firstTs)
      ? firstTs.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const stamp = new Date().toISOString()
      .replace(/[-:]/g, "").replace(".", "");
    const rand = Math.random().toString(36).slice(2, 8);
    const key = WORKERS_AI_LOG_PREFIX + day
      + "/batch-" + stamp + "-" + batch.length
      + "-" + rand + ".json";
    await env.DATA_BUCKET.put(key, JSON.stringify(batch), {
      httpMetadata: { contentType: "application/json" },
    });
    return key;
  } catch {
    // Put failed: keep entries for the next flush
    // (bounded, so a dead bucket cannot grow forever).
    logBuffer.unshift(...batch.slice(-1000));
    return null;
  }
}

export async function recordWorkersAiLog(
  env: Env, entry: WorkersAiLogEntry,
): Promise<string | null> {
  if (!env.DATA_BUCKET) return null;
  const kind = /^[a-z0-9-]{1,40}$/.test(entry.kind)
    ? entry.kind : "unknown";
  const body: Record<string, unknown> = {
    ts: new Date().toISOString(), kind,
    model: entry.model, ok: entry.ok, ms: entry.ms,
    neurons_est: Math.round(entry.neurons * 100) / 100,
  };
  if (entry.input !== undefined) {
    body.input = redactLogText(entry.input);
  }
  if (entry.output !== undefined) {
    body.output = redactLogText(entry.output);
  }
  if (entry.route !== undefined) body.route = entry.route;
  if (entry.confidence !== undefined) {
    body.confidence = entry.confidence;
  }
  if (entry.error !== undefined) {
    body.error = entry.error.slice(0, 120);
  }
  logBuffer.push(body);
  const oldestTs = Date.parse(
    String(logBuffer[0]?.ts ?? ""));
  const aged = Number.isFinite(oldestTs)
    && (Date.now() - oldestTs
        >= WORKERS_AI_LOG_MAX_AGE_MS
      || String(logBuffer[0]?.ts ?? "").slice(0, 10)
        !== String(body.ts).slice(0, 10));
  if (logBuffer.length >= WORKERS_AI_LOG_BATCH || aged) {
    return flushWorkersAiLogBuffer(env);
  }
  return null;
}

const MAX_MESSAGES = 40;
const MAX_CONTENT_CHARS = 8000;
const MAX_TOTAL_CHARS = 24000;

interface ChatMessage { role: string; content: string; }

export interface SakuraLineRequest {
  logKind: string;
  clefRoute: string | null;
  model: SakuraModel;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  totalChars: number;
  full: boolean;
}

export function parseSakuraLine(
  body: unknown,
): SakuraLineRequest | null {
  if (!body || typeof body !== "object"
      || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  // Clef-flash routing mode: {clef_route: "<candidate>"}.
  // Only bridge-prefiltered simple-lookup candidates are
  // ever sent; the choice answer decides workers vs muse.
  // Legacy jev_route key accepted during the switch.
  if (record.clef_route !== undefined
      || record.jev_route !== undefined) {
    const text = record.clef_route ?? record.jev_route;
    if (typeof text !== "string" || !text.trim()
        || text.length > 200) return null;
    return {
      logKind: "route-clef",
      clefRoute: text, model: SAKURA_DEFAULT_MODEL,
      messages: [], temperature: 0, maxTokens: 16,
      totalChars: text.length, full: false,
    };
  }
  const model = record.model === undefined
    ? SAKURA_DEFAULT_MODEL
    : record.model;
  if (typeof model !== "string"
      || !(model in SAKURA_MODELS)) return null;
  if (!Array.isArray(record.messages)
      || record.messages.length === 0
      || record.messages.length > MAX_MESSAGES) return null;
  const messages: ChatMessage[] = [];
  let totalChars = 0;
  for (const raw of record.messages) {
    if (!raw || typeof raw !== "object"
        || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    if (item.role !== "system" && item.role !== "user"
        && item.role !== "assistant") return null;
    if (typeof item.content !== "string"
        || !item.content.trim()
        || item.content.length > MAX_CONTENT_CHARS) {
      return null;
    }
    totalChars += item.content.length;
    if (totalChars > MAX_TOTAL_CHARS) return null;
    messages.push({ role: item.role, content: item.content });
  }
  const temperature = record.temperature === undefined
    ? 0.9 : Number(record.temperature);
  if (!Number.isFinite(temperature)
      || temperature < 0 || temperature > 1.5) return null;
  const maxTokensRaw = record.max_tokens === undefined
    ? 80 : Number(record.max_tokens);
  if (!Number.isFinite(maxTokensRaw)) return null;
  const full = record.full === true;
  const logKind = typeof record.log_kind === "string"
      && /^[a-z0-9-]{1,40}$/.test(record.log_kind)
    ? record.log_kind : "unknown";
  const maxTokens = Math.min(full ? 512 : 160,
    Math.max(16, Math.round(maxTokensRaw)));
  return {
    logKind,
    clefRoute: null,
    model: model as SakuraModel, messages, temperature,
    maxTokens, totalChars, full,
  };
}

export function estimateNeurons(
  model: SakuraModel,
  promptTokens: number,
  completionTokens: number,
): number {
  const rate = SAKURA_MODELS[model];
  return (promptTokens * rate.input
    + completionTokens * rate.output) / 1_000_000;
}

// Isolate-local daily guard (layer 2, see header). The
// pre-call estimate treats 1 char as 1 prompt token
// (conservative for Japanese) and reserves the full
// max_tokens of output; after the call it is replaced
// by the usage-based estimate when the model reports
// token counts.
const guard = { day: "", neurons: 0 };

function guardReserve(
  estimate: number, now: Date,
): boolean {
  const day = now.toISOString().slice(0, 10);
  if (guard.day !== day) {
    guard.day = day;
    guard.neurons = 0;
  }
  if (guard.neurons + estimate > DAILY_NEURON_BUDGET) {
    return false;
  }
  guard.neurons += estimate;
  return true;
}

function guardSettle(reserved: number, actual: number): void {
  guard.neurons = Math.max(0,
    guard.neurons - reserved + actual);
}

export function extractLine(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const record = result as Record<string, unknown>;
  let text = "";
  if (typeof record.response === "string") {
    text = record.response;
  } else if (Array.isArray(record.choices)) {
    const first = record.choices[0] as
      Record<string, unknown> | undefined;
    const message = first?.message as
      Record<string, unknown> | undefined;
    if (typeof message?.content === "string") {
      text = message.content;
    } else if (typeof first?.text === "string") {
      text = first.text;
    }
  }
  text = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  const harmony = text.lastIndexOf("<|message|>");
  if (harmony >= 0) text = text.slice(harmony + 11);
  return text.trim().split("\n")[0]?.trim() ?? "";
}

// Multi-line variant for Workers AI main-chat replies.
export function extractFullText(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const record = result as Record<string, unknown>;
  let text = "";
  if (typeof record.response === "string") {
    text = record.response;
  } else if (Array.isArray(record.choices)) {
    const first = record.choices[0] as
      Record<string, unknown> | undefined;
    const message = first?.message as
      Record<string, unknown> | undefined;
    if (typeof message?.content === "string") {
      text = message.content;
    } else if (typeof first?.text === "string") {
      text = first.text;
    }
  }
  text = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  const harmony = text.lastIndexOf("<|message|>");
  if (harmony >= 0) text = text.slice(harmony + 11);
  return text.trim();
}

function usageTokens(result: unknown): {
  prompt: number; completion: number;
} | null {
  if (!result || typeof result !== "object") return null;
  const usage = (result as Record<string, unknown>).usage as
    Record<string, unknown> | undefined;
  const prompt = Number(usage?.prompt_tokens);
  const completion = Number(usage?.completion_tokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)
      || prompt < 0 || completion < 0) return null;
  return { prompt, completion };
}

// Clef-flash (@cf/cloudflare/clef-flash) route decision,
// inside the Workers AI free neuron allowance at 3,455
// neurons/M input tokens (output free). Reserve 5 in the
// shared guard, settle by reported/estimated input size.
export const CLEF_ROUTE_NEURONS = 5;
export const CLEF_FLASH_NEURONS_PER_M = 3455;

export function extractClefRoute(result: unknown): {
  route: string; confidence: number;
  probabilities: Record<string, number>;
} | null {
  if (!result || typeof result !== "object") return null;
  const record = result as Record<string, unknown>;
  // Binding may wrap the body in a result envelope.
  const body = (record.answers ? record
    : record.result) as Record<string, unknown> | undefined;
  const answers = body?.answers as
    Record<string, unknown> | undefined;
  const route = answers?.route as
    Record<string, unknown> | undefined;
  if (!route || (route.choice !== "workers"
      && route.choice !== "muse")) return null;
  const confidence = Number(route.confidence);
  const probs: Record<string, number> = {};
  const raw = route.probabilities as
    Record<string, unknown> | undefined;
  for (const key of ["workers", "muse"]) {
    const value = Number(raw?.[key]);
    if (Number.isFinite(value)) probs[key] = value;
  }
  return {
    route: route.choice,
    confidence: Number.isFinite(confidence)
      ? confidence : (probs[route.choice] ?? 0),
    probabilities: probs,
  };
}

async function clefRoute(
  text: string, env: Env,
): Promise<Response> {
  if (!guardReserve(CLEF_ROUTE_NEURONS, new Date())) {
    await recordWorkersAiLog(env, {
      kind: "route-clef",
      model: "@cf/cloudflare/clef-flash", ok: false,
      ms: 0, neurons: 0, input: text,
      error: "daily neuron budget",
    });
    return json({ error: "daily neuron budget" },
      { status: 429 });
  }
  const started = Date.now();
  let result: unknown;
  try {
    result = await env.AI!.run(
      "@cf/cloudflare/clef-flash" as never, {
      model: "clef-flash",
      state: text,
      questions: {
        route: {
          type: "choice",
          instructions:
            "このメッセージは単純な調べ物として"
            + "軽量AIが答えてよいか、それとも"
            + "本担当が扱うべきか判定する",
          criteria: {
            workers: "一般知識・計算・言い換え・翻訳など"
              + "単純な調べ物で、個人情報・家のこと・"
              + "支払い・作業依頼・最新情報を含まない",
            muse: "作業依頼・個人情報・家のこと・支払い・"
              + "最新情報・雑談・感情・少しでも迷うもの",
          },
        },
      },
    } as never);
  } catch (error) {
    guardSettle(CLEF_ROUTE_NEURONS, 0);
    await recordWorkersAiLog(env, {
      kind: "route-clef",
      model: "@cf/cloudflare/clef-flash", ok: false,
      ms: Date.now() - started, neurons: 0, input: text,
      error: "clef unavailable",
    });
    return json({ error: "clef unavailable",
      detail: error instanceof Error
        ? error.message.slice(0, 200)
        : String(error).slice(0, 200) },
      { status: 502 });
  }
  const decision = extractClefRoute(result);
  if (!decision) {
    guardSettle(CLEF_ROUTE_NEURONS, 0);
    await recordWorkersAiLog(env, {
      kind: "route-clef",
      model: "@cf/cloudflare/clef-flash", ok: false,
      ms: Date.now() - started, neurons: 0, input: text,
      error: "clef bad answer",
    });
    return json({ error: "clef bad answer" },
      { status: 502 });
  }
  const usage = usageTokens(result);
  const inputTokens = usage?.prompt
    ?? (text.length + 320);
  const neurons = Math.max(0.01,
    inputTokens * CLEF_FLASH_NEURONS_PER_M / 1_000_000);
  guardSettle(CLEF_ROUTE_NEURONS, neurons);
  const usageDay = new Date().toISOString().slice(0, 10);
  const dayUsage = await recordWorkersAiUsage(
    env, usageDay, neurons);
  await recordWorkersAiLog(env, {
    kind: "route-clef",
    model: "@cf/cloudflare/clef-flash", ok: true,
    ms: Date.now() - started, neurons, input: text,
    route: decision.route,
    confidence: decision.confidence,
  });
  return json({
    ok: true, route: decision.route,
    confidence: decision.confidence,
    probabilities: decision.probabilities,
    model: "@cf/cloudflare/clef-flash",
    ms: Date.now() - started,
    neurons_est: CLEF_ROUTE_NEURONS,
    workers_ai_day_neurons: dayUsage?.neurons ?? null,
  });
}

export async function generateSakuraLine(
  request: Request,
  env: Env,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = parseSakuraLine(body);
  if (!parsed) {
    return json({ error: "invalid sakura line payload" },
      { status: 400 });
  }
  if (!env.AI) {
    return json({ error: "workers ai unavailable" },
      { status: 503 });
  }
  if (parsed.clefRoute !== null) {
    return clefRoute(parsed.clefRoute, env);
  }
  const reserved = estimateNeurons(
    parsed.model, parsed.totalChars, parsed.maxTokens);
  const logInput = parsed.logKind.startsWith("workers-main")
    ? [...parsed.messages].reverse()
        .find((m) => m.role === "user")?.content
    : undefined;
  if (!guardReserve(reserved, new Date())) {
    await recordWorkersAiLog(env, {
      kind: parsed.logKind, model: parsed.model,
      ok: false, ms: 0, neurons: 0, input: logInput,
      error: "daily neuron budget",
    });
    return json({ error: "daily neuron budget" },
      { status: 429 });
  }
  const started = Date.now();
  // Reasoning models must not burn the small output
  // budget on chain-of-thought: thinking off where the
  // template supports it, low effort for gpt-oss.
  const inputs: Record<string, unknown> = {
    messages: parsed.messages,
    max_tokens: parsed.maxTokens,
    temperature: parsed.temperature,
  };
  if (parsed.model.includes("glm")
      || parsed.model.includes("gemma-4")) {
    inputs.chat_template_kwargs = { enable_thinking: false };
  } else if (parsed.model.includes("gpt-oss")) {
    inputs.reasoning_effort = "low";
  }
  let result: unknown;
  try {
    result = await env.AI.run(
      parsed.model as never, inputs as never);
  } catch (error) {
    guardSettle(reserved, 0);
    console.error("sakura workers ai failed",
      error instanceof Error ? error.message.slice(0, 200)
        : String(error).slice(0, 200));
    await recordWorkersAiLog(env, {
      kind: parsed.logKind, model: parsed.model,
      ok: false, ms: Date.now() - started, neurons: 0,
      input: logInput, error: "workers ai unavailable",
    });
    // Detail is for the job-token caller only (bridge
    // log / check script); endpoint is never public.
    return json({ error: "workers ai unavailable",
      detail: error instanceof Error
        ? error.message.slice(0, 200)
        : String(error).slice(0, 200) },
      { status: 502 });
  }
  const usage = usageTokens(result);
  const neurons = usage
    ? estimateNeurons(parsed.model,
        usage.prompt, usage.completion)
    : reserved;
  guardSettle(reserved, neurons);
  const usageDay = new Date().toISOString().slice(0, 10);
  const dayUsage = await recordWorkersAiUsage(
    env, usageDay, neurons);
  const line = parsed.full
    ? extractFullText(result) : extractLine(result);
  if (!line) {
    await recordWorkersAiLog(env, {
      kind: parsed.logKind, model: parsed.model,
      ok: false, ms: Date.now() - started, neurons,
      input: logInput, error: "empty generation",
    });
    return json({ error: "empty generation",
      model: parsed.model }, { status: 502 });
  }
  await recordWorkersAiLog(env, {
    kind: parsed.logKind, model: parsed.model,
    ok: true, ms: Date.now() - started, neurons,
    input: logInput, output: line,
  });
  return json({
    ok: true,
    line,
    model: parsed.model,
    ms: Date.now() - started,
    usage: usage
      ? { prompt_tokens: usage.prompt,
          completion_tokens: usage.completion }
      : null,
    neurons_est: Math.round(neurons * 100) / 100,
    workers_ai_day_neurons: dayUsage?.neurons ?? null,
  });
}
