import { json } from "./http";
import { readState, updateState } from "./snapshot";
import type { Env } from "./sources";

// Credit-card usage summary pushed once a day by the Muse job that reads the
// SMBC/Olive usage-notification mail in Gmail. Stored as the "card"
// current_state source so it rides the existing dashboard manifest/version
// gating: one conditional D1 row write per day, and only when content
// changed (updateState skips unchanged hashes outside the 6h heartbeat).
//
// Contract: POST /v1/card-usage with the dedicated CARD_USAGE_TOKEN bearer
// only (see auth.ts); broader action/device secrets are not accepted.
// GET /v1/card-usage (ASSETS_TOKEN or CARD_USAGE_TOKEN) returns the same
// payload for the よみもの 資産 tab. Reads come from an R2 mirror written
// on each POST, so app reads cost zero D1 rows; a one-time fallback to
// the D1 state row backfills the mirror for data pushed before it existed.
// Body: { month_total_yen, prev_month_total_yen?, prev_month?, items:
// [{ date, place, amount_yen, detail? }], updated_at }. prev_month_total_yen
// is last month's Olive usage (notices + that month's Octopus bill),
// drawn on the 26th of this month (月末締め・翌月26日払い); the app
// shows it as this month's Olive payment and month_total_yen as next
// month's provisional payment, without double-counting electricity:
// a bill received in month M belongs to month M usage (paid M+1/26). detail is an optional short annotation for the recent-items
// list (e.g. the abbreviated product name matched from an Amazon order
// confirmation mail); place stays the merchant name so pie aggregation by
// place is unaffected.
// date is "YYYY-MM-DD" (preferred) or "MM/DD"; updated_at is ISO 8601 or
// epoch milliseconds. Items are most-recent first; at most 31 are kept.

const MAX_ITEMS = 31;
const MAX_PLACE_CHARS = 64;
const MAX_DETAIL_CHARS = 64;
const MAX_AMOUNT_YEN = 10_000_000;
const MAX_TOTAL_YEN = 100_000_000;
const R2_KEY = "card-usage/latest.json";

export interface CardUsageItem {
  date: string;
  place: string;
  amountYen: number;
  detail?: string;
}

export interface CardUsagePayload {
  monthTotalYen: number;
  prevMonthTotalYen?: number;
  prevMonth?: string;
  items: CardUsageItem[];
  updatedAt: string;
}

function yenAmount(value: unknown, max: number): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= max
    ? parsed
    : null;
}

function validDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const full = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full) {
    const month = Number(full[2]);
    const day = Number(full[3]);
    return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? text : null;
  }
  const short = text.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (short) {
    const month = Number(short[1]);
    const day = Number(short[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
    }
  }
  return null;
}

export function parseCardUsage(body: unknown, now: number): CardUsagePayload | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const monthTotalYen = yenAmount(record.month_total_yen, MAX_TOTAL_YEN);
  if (monthTotalYen === null || !Array.isArray(record.items)) return null;
  let prevMonthTotalYen: number | undefined;
  if (record.prev_month_total_yen !== undefined
      && record.prev_month_total_yen !== null) {
    const parsed = yenAmount(record.prev_month_total_yen, MAX_TOTAL_YEN);
    if (parsed === null) return null;
    prevMonthTotalYen = parsed;
  }
  let prevMonth: string | undefined;
  if (record.prev_month !== undefined && record.prev_month !== null) {
    if (typeof record.prev_month !== "string"
        || !/^\d{4}-(0[1-9]|1[0-2])$/.test(record.prev_month.trim())) {
      return null;
    }
    prevMonth = record.prev_month.trim();
  }

  const items: CardUsageItem[] = [];
  for (const value of record.items.slice(0, MAX_ITEMS)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const item = value as Record<string, unknown>;
    const date = validDate(item.date);
    const amountYen = yenAmount(item.amount_yen, MAX_AMOUNT_YEN);
    const place = typeof item.place === "string" ? item.place.trim() : "";
    if (!date || amountYen === null || !place || place.length > MAX_PLACE_CHARS) {
      return null;
    }
    const detail = typeof item.detail === "string" ? item.detail.trim() : "";
    if (detail.length > MAX_DETAIL_CHARS) return null;
    items.push(detail ? { date, place, amountYen, detail }
      : { date, place, amountYen });
  }

  let updatedAtMs = now;
  if (record.updated_at !== undefined && record.updated_at !== null) {
    const parsed = typeof record.updated_at === "number"
      ? record.updated_at
      : Date.parse(String(record.updated_at));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > now + 86_400_000) {
      return null;
    }
    updatedAtMs = parsed;
  }
  return {
    monthTotalYen,
    ...(prevMonthTotalYen !== undefined ? { prevMonthTotalYen } : {}),
    ...(prevMonth !== undefined ? { prevMonth } : {}),
    items,
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
}

export async function receiveCardUsage(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const now = Date.now();
  const payload = parseCardUsage(body, now);
  if (!payload) return json({ error: "invalid card usage payload" }, { status: 400 });
  await updateState(env, {
    source: "card",
    payload,
    observedAt: Date.parse(payload.updatedAt),
  });
  await mirrorToR2(env, payload);
  return json({ ok: true, monthTotalYen: payload.monthTotalYen, items: payload.items.length });
}

async function mirrorToR2(env: Env, payload: CardUsagePayload): Promise<void> {
  if (!env.DATA_BUCKET) return;
  try {
    await env.DATA_BUCKET.put(R2_KEY, JSON.stringify(payload), {
      httpMetadata: { contentType: "application/json" },
    });
  } catch {
    // Mirror is best-effort; the D1 state row remains authoritative
    // for the native dashboard and the GET fallback below.
  }
}

function validStoredPayload(value: unknown): CardUsagePayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const monthTotalYen = yenAmount(record.monthTotalYen, MAX_TOTAL_YEN);
  if (monthTotalYen === null || !Array.isArray(record.items)) return null;
  const items: CardUsageItem[] = [];
  for (const entry of record.items.slice(0, MAX_ITEMS)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const item = entry as Record<string, unknown>;
    const date = validDate(item.date);
    const amountYen = yenAmount(item.amountYen, MAX_AMOUNT_YEN);
    const place = typeof item.place === "string" ? item.place.trim() : "";
    if (!date || amountYen === null || !place || place.length > MAX_PLACE_CHARS) {
      return null;
    }
    const detail = typeof item.detail === "string" ? item.detail.trim() : "";
    if (detail.length > MAX_DETAIL_CHARS) return null;
    items.push(detail ? { date, place, amountYen, detail }
      : { date, place, amountYen });
  }
  const prevMonthTotalYen = yenAmount(
    record.prevMonthTotalYen, MAX_TOTAL_YEN);
  const prevMonth = typeof record.prevMonth === "string"
      && /^\d{4}-(0[1-9]|1[0-2])$/.test(record.prevMonth)
    ? record.prevMonth : undefined;
  const updatedAt = typeof record.updatedAt === "string"
      && Number.isFinite(Date.parse(record.updatedAt))
    ? record.updatedAt
    : new Date(0).toISOString();
  return {
    monthTotalYen,
    ...(prevMonthTotalYen !== null ? { prevMonthTotalYen } : {}),
    ...(prevMonth !== undefined ? { prevMonth } : {}),
    items,
    updatedAt,
  };
}

export async function readCardUsage(env: Env): Promise<Response> {
  if (env.DATA_BUCKET) {
    try {
      const object = await env.DATA_BUCKET.get(R2_KEY);
      if (object) {
        const payload = validStoredPayload(
          JSON.parse(await object.text()) as unknown,
        );
        if (payload) return json(payload);
      }
    } catch {
      // Fall through to the D1 state row.
    }
  }
  let row;
  try {
    row = await readState(env, "card");
  } catch {
    // D1 daily limit etc.: the app hides the card section on 503
    // and the next POST repopulates the R2 mirror.
    return json({ error: "card usage unavailable" }, { status: 503 });
  }
  if (!row) return json({ error: "no card usage" }, { status: 404 });
  let payload: CardUsagePayload | null = null;
  try {
    payload = validStoredPayload(JSON.parse(row.payload) as unknown);
  } catch {
    payload = null;
  }
  if (!payload) return json({ error: "no card usage" }, { status: 404 });
  await mirrorToR2(env, payload);
  return json(payload);
}
