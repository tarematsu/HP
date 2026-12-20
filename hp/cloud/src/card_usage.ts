import { json } from "./http";
import { etagJsonResponse } from "./response";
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
// GET /v1/card-usage (paired device, ASSETS_TOKEN, or
// CARD_USAGE_TOKEN) returns the same payload for the くらし 資産 tab.
// Reads come from an R2 mirror written on each POST, so app reads cost zero D1 rows; a one-time fallback to
// the D1 state row backfills the mirror for data pushed before it existed.
// Body: { month?, month_total_yen, prev_month_total_yen?, prev_month?,
// prev_items?, items:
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
// epoch milliseconds. Items are most-recent first and carry ALL of
// the month (prev_items: all of last month) for the app 使った額 tab
// 前月/今月 toggle; at most 200 each are kept. The native panel still
// shows only the most recent few.

const MAX_ITEMS = 200;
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
  month?: string;
  monthTotalYen: number;
  prevMonthTotalYen?: number;
  prevMonth?: string;
  items: CardUsageItem[];
  prevItems?: CardUsageItem[];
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
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    return probe.getUTCFullYear() === year
        && probe.getUTCMonth() === month - 1
        && probe.getUTCDate() === day ? text : null;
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

function validMonth(value: unknown): string | null {
  return typeof value === "string"
      && /^\d{4}-(0[1-9]|1[0-2])$/.test(value.trim())
    ? value.trim() : null;
}

function parseItems(
  value: unknown, amountKey: string,
): CardUsageItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: CardUsageItem[] = [];
  for (const entry of value.slice(0, MAX_ITEMS)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return null;
    }
    const item = entry as Record<string, unknown>;
    const date = validDate(item.date);
    const amountYen = yenAmount(item[amountKey], MAX_AMOUNT_YEN);
    const place = typeof item.place === "string" ? item.place.trim() : "";
    if (!date || amountYen === null || !place
        || place.length > MAX_PLACE_CHARS) {
      return null;
    }
    const detail = typeof item.detail === "string" ? item.detail.trim() : "";
    if (detail.length > MAX_DETAIL_CHARS) return null;
    items.push(detail ? { date, place, amountYen, detail }
      : { date, place, amountYen });
  }
  return items;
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
  let month: string | undefined;
  if (record.month !== undefined && record.month !== null) {
    const parsed = validMonth(record.month);
    if (!parsed) return null;
    month = parsed;
  }
  let prevMonth: string | undefined;
  if (record.prev_month !== undefined && record.prev_month !== null) {
    const parsed = validMonth(record.prev_month);
    if (!parsed) return null;
    prevMonth = parsed;
  }

  const items = parseItems(record.items, "amount_yen");
  if (!items) return null;
  let prevItems: CardUsageItem[] | undefined;
  if (record.prev_items !== undefined && record.prev_items !== null) {
    const parsed = parseItems(record.prev_items, "amount_yen");
    if (!parsed) return null;
    prevItems = parsed;
  }

  // Self-repair: items are authoritative when the full month
  // fits under the cap. A total that disagrees with its items
  // (partial update, double count) is recomputed from items;
  // items dated outside their month are dropped first.
  const inMonth = (list: CardUsageItem[], m?: string) =>
    m ? list.filter((it) => it.date.length < 10
        || it.date.startsWith(m)) : list;
  const itemsFixed = inMonth(items, month);
  const prevItemsFixed = prevItems
    ? inMonth(prevItems, prevMonth) : undefined;
  const sum = (list: CardUsageItem[]) =>
    list.reduce((acc, it) => acc + it.amountYen, 0);
  // Items may be a partial list, so only an impossible total
  // (smaller than its own items) is repaired upward.
  const monthTotalFixed = Math.max(monthTotalYen, sum(itemsFixed));
  // prevMonth must be exactly month-1; otherwise the app would
  // draw a stale month's total as this month's Olive debit.
  let prevMonthFixed = prevMonth;
  let prevTotalFixed = prevMonthTotalYen;
  if (month && prevMonth) {
    const y = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7));
    const expected = m === 1
      ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    if (prevMonth !== expected) {
      prevMonthFixed = undefined;
      prevTotalFixed = undefined;
    }
  }
  if (prevItemsFixed && prevTotalFixed !== undefined) {
    prevTotalFixed = Math.max(prevTotalFixed, sum(prevItemsFixed));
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
    ...(month !== undefined ? { month } : {}),
    monthTotalYen: monthTotalFixed,
    ...(prevTotalFixed !== undefined
      ? { prevMonthTotalYen: prevTotalFixed } : {}),
    ...(prevMonthFixed !== undefined
      ? { prevMonth: prevMonthFixed } : {}),
    items: itemsFixed,
    ...(prevItemsFixed !== undefined
      ? { prevItems: prevItemsFixed } : {}),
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
  // Stale-overwrite guard against the R2 mirror.
  if (env.DATA_BUCKET) {
    try {
      const existing = await env.DATA_BUCKET.get(R2_KEY);
      if (existing) {
        const prev = validStoredPayload(
          JSON.parse(await existing.text()) as unknown);
        if (prev && Date.parse(prev.updatedAt)
            > Date.parse(payload.updatedAt)) {
          return json({ ok: true, stale: true,
            monthTotalYen: prev.monthTotalYen,
            items: prev.items.length });
        }
      }
    } catch { /* mirror unreadable: proceed */ }
  }
  // Mirror to R2 first: if the D1 state write fails (daily
  // row limit), the app still gets the fresh payload from R2
  // and the native panel catches up on the next POST.
  await mirrorToR2(env, payload);
  let stateUpdated = true;
  try {
    await updateState(env, {
      source: "card",
      payload,
      observedAt: Date.parse(payload.updatedAt),
    });
  } catch {
    stateUpdated = false;
  }
  return json({
    ok: true,
    monthTotalYen: payload.monthTotalYen,
    items: payload.items.length,
    prevItems: payload.prevItems?.length ?? 0,
    stateUpdated,
  });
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
  const items = parseItems(record.items, "amountYen");
  if (!items) return null;
  const prevItems = parseItems(record.prevItems ?? [], "amountYen");
  if (!prevItems) return null;
  const prevMonthTotalYen = yenAmount(
    record.prevMonthTotalYen, MAX_TOTAL_YEN);
  const month = validMonth(record.month) ?? undefined;
  const prevMonth = validMonth(record.prevMonth) ?? undefined;
  const updatedAt = typeof record.updatedAt === "string"
      && Number.isFinite(Date.parse(record.updatedAt))
    ? record.updatedAt
    : new Date(0).toISOString();
  const sum = (list: CardUsageItem[]) =>
    list.reduce((acc, it) => acc + it.amountYen, 0);
  return {
    ...(month !== undefined ? { month } : {}),
    monthTotalYen: Math.max(monthTotalYen, sum(items)),
    ...(prevMonthTotalYen !== null ? {
      prevMonthTotalYen: Math.max(prevMonthTotalYen,
        sum(prevItems)),
    } : {}),
    ...(prevMonth !== undefined ? { prevMonth } : {}),
    items,
    ...(prevItems.length > 0 ? { prevItems } : {}),
    updatedAt,
  };
}

export async function readCardUsage(
  request: Request,
  env: Env,
): Promise<Response> {
  if (env.DATA_BUCKET) {
    try {
      const object = await env.DATA_BUCKET.get(R2_KEY);
      if (object) {
        const payload = validStoredPayload(
          JSON.parse(await object.text()) as unknown,
        );
        if (payload) return etagJsonResponse(request, payload);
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
  return etagJsonResponse(request, payload);
}
