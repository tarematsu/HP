import { json } from "./http";
import { etagJsonResponse } from "./response";
import type { Env } from "./sources";

// AI news digest for the kurashi ニュース AI category
// (2026-12-26 user request). A VM script collects many
// headline RSS feeds, clusters the same story across
// outlets, summarises the top stories with the gaming-PC
// local LLM, and pushes the digest here with the job
// token; the app reads it as a paired device. R2 only,
// no D1 rows. Body: { updated_at, period_days, feeds,
// items: [{ rank, title, summary, outlets, articles,
// newest, sources: [{ outlet, title, url, epoch }] }] }.

const R2_KEY = "ai-news/latest.json";

export interface AiNewsSource {
  outlet: string;
  title: string;
  url: string;
  epoch: number;
}

export interface AiNewsItem {
  rank: number;
  title: string;
  summary: string;
  outlets: number;
  articles: number;
  newest: number;
  sources: AiNewsSource[];
}

export interface AiNewsPayload {
  updatedAt: string;
  periodDays: number;
  feeds: number;
  items: AiNewsItem[];
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

function count(value: unknown, max: number): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= max
    ? Math.round(parsed)
    : null;
}

function parseItems(value: unknown): AiNewsItem[] | null {
  if (!Array.isArray(value) || value.length === 0
      || value.length > 20) return null;
  const out: AiNewsItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return null;
    }
    const record = raw as Record<string, unknown>;
    const title = text(record.title, 200);
    const summary = text(record.summary, 2000);
    const rank = count(record.rank, 20);
    const outlets = count(record.outlets, 100);
    const articles = count(record.articles, 1000);
    const newest = count(record.newest, 4102444800);
    if (!title || !summary || rank === null || outlets === null
        || articles === null || newest === null) return null;
    if (!Array.isArray(record.sources)
        || record.sources.length === 0
        || record.sources.length > 8) return null;
    const sources: AiNewsSource[] = [];
    for (const rawSource of record.sources) {
      if (!rawSource || typeof rawSource !== "object"
          || Array.isArray(rawSource)) return null;
      const source = rawSource as Record<string, unknown>;
      const outlet = text(source.outlet, 60);
      const sourceTitle = text(source.title, 300);
      const url = text(source.url, 1000);
      const epoch = count(source.epoch, 4102444800);
      if (!outlet || !sourceTitle || !url
          || !/^https?:\/\//.test(url) || epoch === null) {
        return null;
      }
      sources.push({ outlet, title: sourceTitle, url, epoch });
    }
    out.push({ rank, title, summary, outlets, articles,
      newest, sources });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export function parseAiNews(
  body: unknown,
  now: number,
): AiNewsPayload | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const items = parseItems(record.items);
  if (!items) return null;
  const periodDays = count(record.period_days ?? 7, 31);
  const feeds = count(record.feeds ?? 0, 500);
  if (periodDays === null || feeds === null) return null;
  let updatedAtMs = now;
  if (record.updated_at !== undefined
      && record.updated_at !== null) {
    const parsed = typeof record.updated_at === "number"
      ? record.updated_at
      : Date.parse(String(record.updated_at));
    if (!Number.isFinite(parsed) || parsed <= 0
        || parsed > now + 86_400_000) return null;
    updatedAtMs = parsed;
  }
  return {
    updatedAt: new Date(updatedAtMs).toISOString(),
    periodDays,
    feeds,
    items,
  };
}

function validStoredPayload(value: unknown): AiNewsPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const items = parseItems(record.items);
  if (!items) return null;
  const updatedAt = typeof record.updatedAt === "string"
      && Number.isFinite(Date.parse(record.updatedAt))
    ? record.updatedAt
    : new Date(0).toISOString();
  return {
    updatedAt,
    periodDays: count(record.periodDays, 31) ?? 7,
    feeds: count(record.feeds, 500) ?? 0,
    items,
  };
}

export async function receiveAiNews(
  request: Request,
  env: Env,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const payload = parseAiNews(body, Date.now());
  if (!payload) {
    return json({ error: "invalid ai news payload" },
      { status: 400 });
  }
  if (!env.DATA_BUCKET) {
    return json({ error: "ai news storage unavailable" },
      { status: 503 });
  }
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

export async function readAiNews(
  request: Request,
  env: Env,
): Promise<Response> {
  if (env.DATA_BUCKET) {
    try {
      const object = await env.DATA_BUCKET.get(R2_KEY);
      if (object) {
        const payload = validStoredPayload(
          JSON.parse(await object.text()) as unknown);
        if (payload) return etagJsonResponse(request, payload);
      }
    } catch { /* fall through to 404 */ }
  }
  return json({ error: "no ai news" }, { status: 404 });
}
