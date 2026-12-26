import { json } from "./http";
import {
  readWorkersAiUsage, type WorkersAiUsage,
} from "./sakura_line";
import { etagJsonResponse } from "./response";
import type { Env } from "./sources";

// Weekly Muse token usage for the Web panel header
// (2026-12-22). The aggregation job reads the local
// subscription status and pushes the percentages here;
// the panel reads them as a paired device. R2 only, so
// neither direction costs D1 rows. Writes accept only
// ASSETS_TOKEN (the job token, never shipped to devices);
// reads need a paired device, like /v1/assets.
// Body: { weekly_percent, extra_percent?, updated_at?,
// period_start?, period_end? }. The period is the
// user's reset-anchored cycle (starts on the 24th;
// 2026-12-26 report), parsed by the job from the
// status brief so labels roll over automatically.

const R2_KEY = "token-usage/latest.json";

export interface TokenDailyEntry {
  date: string;
  input: number;
  output: number;
}

export interface TokenUsagePayload {
  weeklyPercent: number;
  periodStart?: string;
  periodEnd?: string;
  extraPercent?: number;
  daily?: TokenDailyEntry[];
  updatedAt: string;
}

function dailySeries(value: unknown): TokenDailyEntry[] | null {
  if (!Array.isArray(value) || value.length > 31) return null;
  const out: TokenDailyEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return null;
    }
    const record = item as Record<string, unknown>;
    const date = String(record.date ?? "");
    const input = Number(record.input);
    const output = Number(record.output);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)
        || !Number.isFinite(input) || input < 0
        || !Number.isFinite(output) || output < 0) return null;
    out.push({ date, input: Math.round(input),
      output: Math.round(output) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function periodPair(
  start: unknown,
  end: unknown,
): { periodStart: string; periodEnd: string } | null {
  if (typeof start !== "string" || typeof end !== "string") {
    return null;
  }
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return null;
  }
  const span = endMs - startMs;
  // One reset cycle: 7 days (small tolerance only).
  if (span < 6 * 86_400_000 || span > 8 * 86_400_000) return null;
  return {
    periodStart: new Date(startMs).toISOString(),
    periodEnd: new Date(endMs).toISOString(),
  };
}

function percent(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100
    ? Math.round(parsed * 10) / 10
    : null;
}

export function parseTokenUsage(
  body: unknown,
  now: number,
): TokenUsagePayload | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const weeklyPercent = percent(record.weekly_percent);
  if (weeklyPercent === null) return null;
  let extraPercent: number | undefined;
  if (record.extra_percent !== undefined && record.extra_percent !== null) {
    const parsed = percent(record.extra_percent);
    if (parsed === null) return null;
    extraPercent = parsed;
  }
  let updatedAtMs = now;
  if (record.updated_at !== undefined && record.updated_at !== null) {
    const parsed = typeof record.updated_at === "number"
      ? record.updated_at
      : Date.parse(String(record.updated_at));
    if (!Number.isFinite(parsed) || parsed <= 0
        || parsed > now + 86_400_000) {
      return null;
    }
    updatedAtMs = parsed;
  }
  let period: ReturnType<typeof periodPair> = null;
  if (record.period_start !== undefined
      || record.period_end !== undefined) {
    period = periodPair(record.period_start, record.period_end);
    if (period === null) return null;
  }
  let daily: TokenDailyEntry[] | undefined;
  if (record.daily !== undefined && record.daily !== null) {
    const parsed = dailySeries(record.daily);
    if (parsed === null) return null;
    daily = parsed;
  }
  return {
    weeklyPercent,
    ...(period !== null ? period : {}),
    ...(extraPercent !== undefined ? { extraPercent } : {}),
    ...(daily !== undefined ? { daily } : {}),
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
}

function validStoredPayload(value: unknown): TokenUsagePayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const weeklyPercent = percent(record.weeklyPercent);
  if (weeklyPercent === null) return null;
  const extraPercent = percent(record.extraPercent);
  const updatedAt = typeof record.updatedAt === "string"
      && Number.isFinite(Date.parse(record.updatedAt))
    ? record.updatedAt
    : new Date(0).toISOString();
  const daily = dailySeries(record.daily);
  const period = periodPair(record.periodStart, record.periodEnd);
  return {
    weeklyPercent,
    ...(period !== null ? period : {}),
    ...(extraPercent !== null ? { extraPercent } : {}),
    ...(daily !== null && daily.length ? { daily } : {}),
    updatedAt,
  };
}

export async function receiveTokenUsage(
  request: Request,
  env: Env,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const payload = parseTokenUsage(body, Date.now());
  if (!payload) return json({ error: "invalid token usage payload" }, { status: 400 });
  if (!env.DATA_BUCKET) {
    return json({ error: "token usage storage unavailable" }, { status: 503 });
  }
  // Stale-overwrite guard, same as card usage.
  try {
    const existing = await env.DATA_BUCKET.get(R2_KEY);
    if (existing) {
      const prev = validStoredPayload(
        JSON.parse(await existing.text()) as unknown);
      if (prev && Date.parse(prev.updatedAt)
          > Date.parse(payload.updatedAt)) {
        return json({ ok: true, stale: true, ...prev });
      }
    }
  } catch { /* unreadable mirror: proceed */ }
  await env.DATA_BUCKET.put(R2_KEY, JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json" },
  });
  return json({ ok: true, ...payload });
}

export async function readTokenUsage(
  request: Request,
  env: Env,
): Promise<Response> {
  // Workers AI day usage rides the same payload
  // (2026-12-27): the app header shows both bars from
  // one paired-device GET, no extra fetch or D1 rows.
  const workersAi: WorkersAiUsage | null =
    await readWorkersAiUsage(env);
  if (env.DATA_BUCKET) {
    try {
      const object = await env.DATA_BUCKET.get(R2_KEY);
      if (object) {
        const payload = validStoredPayload(
          JSON.parse(await object.text()) as unknown);
        if (payload) {
          return etagJsonResponse(request, {
            ...payload,
            ...(workersAi ? { workersAi } : {}),
          });
        }
      }
    } catch { /* fall through */ }
  }
  if (workersAi) {
    return etagJsonResponse(request, { workersAi });
  }
  return json({ error: "no token usage" }, { status: 404 });
}
