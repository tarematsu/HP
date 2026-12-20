import { describe, expect, it } from "vitest";
import { authorizedCardUsage } from "../src/auth";
import { parseCardUsage, readCardUsage } from "../src/card_usage";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-18T08:00:00+09:00");

describe("card usage ingest payload", () => {
  it("normalizes a daily summary", () => {
    expect(parseCardUsage({
      month: "2026-12",
      month_total_yen: 12345,
      prev_month_total_yen: 12815,
      prev_month: "2026-11",
      items: [
        { date: "2026-12-18", place: "ファミリーマート", amount_yen: 129 },
        { date: "12/17", place: "AMAZON CO JP", amount_yen: 2350, detail: "ワイヤレスイヤホン" },
      ],
      prev_items: [
        { date: "2026-11-30", place: "ドラッグエース", amount_yen: 673 },
      ],
      updated_at: "2026-12-18T08:00:00+09:00",
    }, NOW)).toEqual({
      month: "2026-12",
      monthTotalYen: 12345,
      prevMonthTotalYen: 12815,
      prevMonth: "2026-11",
      items: [
        { date: "2026-12-18", place: "ファミリーマート", amountYen: 129 },
        { date: "12/17", place: "AMAZON CO JP", amountYen: 2350, detail: "ワイヤレスイヤホン" },
      ],
      prevItems: [
        { date: "2026-11-30", place: "ドラッグエース", amountYen: 673 },
      ],
      updatedAt: "2026-12-17T23:00:00.000Z",
    });
  });

  it("rejects invalid amounts, dates and places", () => {
    const base = { month_total_yen: 100, items: [] as unknown[] };
    expect(parseCardUsage({ ...base, month_total_yen: -1 }, NOW)).toBeNull();
    expect(parseCardUsage({ ...base, prev_month_total_yen: -1 }, NOW)).toBeNull();
    expect(parseCardUsage({ ...base, prev_month: "2026-13" }, NOW)).toBeNull();
    expect(parseCardUsage({ ...base, month: "2026-13" }, NOW)).toBeNull();
    expect(parseCardUsage({
      ...base, prev_items: [{ date: "x", place: "x", amount_yen: 1 }],
    }, NOW)).toBeNull();
    expect(parseCardUsage({ ...base, month_total_yen: 1.5 }, NOW)).toBeNull();
    expect(parseCardUsage({
      ...base,
      items: [{ date: "2026-13-01", place: "x", amount_yen: 1 }],
    }, NOW)).toBeNull();
    expect(parseCardUsage({
      ...base,
      items: [{ date: "2026-12-18", place: " ", amount_yen: 1 }],
    }, NOW)).toBeNull();
    expect(parseCardUsage({
      ...base,
      items: [{ date: "2026-12-18", place: "x", amount_yen: -5 }],
    }, NOW)).toBeNull();
    expect(parseCardUsage({ ...base, updated_at: "not-a-date" }, NOW)).toBeNull();
    expect(parseCardUsage({
      ...base,
      items: [{ date: "2026-12-18", place: "AMAZON", amount_yen: 1,
        detail: "x".repeat(65) }],
    }, NOW)).toBeNull();
  });

  it("caps items at 200 (all of the month)", () => {
    const items = Array.from({ length: 240 }, (_, index) => ({
      date: "2026-12-18",
      place: `store-${index}`,
      amount_yen: 100,
    }));
    expect(parseCardUsage({ month_total_yen: 4000, items }, NOW)?.items)
      .toHaveLength(200);
  });
});

describe("card usage auth", () => {
  const env = {
    CARD_USAGE_TOKEN: "card-only",
    API_TOKEN: "api",
    HOMEPANEL_INGEST_SECRET: "ingest",
    DEVICE_TOKEN: "device",
  } as Env;
  const request = (token?: string) => new Request("https://example.test/v1/card-usage", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  it("accepts only the dedicated CARD_USAGE_TOKEN", () => {
    expect(authorizedCardUsage(request("card-only"), env)).toBe(true);
    expect(authorizedCardUsage(request("api"), env)).toBe(false);
    expect(authorizedCardUsage(request("ingest"), env)).toBe(false);
    expect(authorizedCardUsage(request("device"), env)).toBe(false);
    expect(authorizedCardUsage(request("wrong"), env)).toBe(false);
    expect(authorizedCardUsage(request(), env)).toBe(false);
  });

  it("rejects everything when CARD_USAGE_TOKEN is unset", () => {
    const unset = { API_TOKEN: "api" } as Env;
    expect(authorizedCardUsage(request("api"), unset)).toBe(false);
    expect(authorizedCardUsage(request("card-only"), unset)).toBe(false);
  });
});

describe("card usage read for the app", () => {
  const payload = {
    monthTotalYen: 21671,
    items: [{ date: "2026-12-18", place: "AMAZON CO JP", amountYen: 2350 }],
    updatedAt: "2026-12-18T23:00:00.000Z",
  };

  it("serves the R2 mirror without touching D1", async () => {
    let d1Touched = false;
    const env = {
      DATA_BUCKET: {
        get: async () => ({ text: async () => JSON.stringify(payload) }),
        put: async () => undefined,
      },
      DB: { prepare: () => { d1Touched = true; throw new Error("d1"); } },
    } as unknown as Env;
    const response = await readCardUsage(new Request("https://example.test/v1/card-usage"), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(payload);
    expect(d1Touched).toBe(false);
  });

  it("falls back to the D1 state row and backfills the mirror", async () => {
    const puts: string[] = [];
    const env = {
      DATA_BUCKET: {
        get: async () => null,
        put: async (key: string) => { puts.push(key); },
      },
      DB: {
        prepare: () => ({
          bind: () => ({
            first: async () => ({ payload: JSON.stringify(payload) }),
          }),
        }),
      },
    } as unknown as Env;
    const response = await readCardUsage(new Request("https://example.test/v1/card-usage"), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(payload);
    expect(puts).toEqual(["card-usage/latest.json"]);
  });

  it("404s when nothing has been pushed yet", async () => {
    const env = {
      DATA_BUCKET: { get: async () => null, put: async () => undefined },
      DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
    } as unknown as Env;
    expect((await readCardUsage(new Request("https://example.test/v1/card-usage"), env)).status).toBe(404);
  });

  it("answers 304 when the device revalidates its cache", async () => {
    const env = {
      DATA_BUCKET: {
        get: async () => ({ text: async () => JSON.stringify(payload) }),
        put: async () => undefined,
      },
      DB: { prepare: () => { throw new Error("d1"); } },
    } as unknown as Env;
    const first = await readCardUsage(
      new Request("https://example.test/v1/card-usage"), env);
    const etag = first.headers.get("ETag");
    expect(etag).toBeTruthy();
    const second = await readCardUsage(
      new Request("https://example.test/v1/card-usage",
        { headers: { "If-None-Match": etag! } }), env);
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
  });
});

describe("card usage self-repair (2026-12-20 error patterns)", () => {
  it("repairs impossible total and stale prev month", () => {
    const parsed = parseCardUsage({
      month: "2026-12", month_total_yen: 100,
      prev_month: "2026-10", prev_month_total_yen: 9999,
      items: [
        { date: "2026-12-18", place: "A", amount_yen: 500 },
        { date: "2026-11-30", place: "B", amount_yen: 700 },
      ],
    }, NOW);
    // Out-of-month item dropped; total raised to item sum;
    // prev month not month-1 is dropped entirely.
    expect(parsed?.items).toHaveLength(1);
    expect(parsed?.monthTotalYen).toBe(500);
    expect(parsed?.prevMonth).toBeUndefined();
    expect(parsed?.prevMonthTotalYen).toBeUndefined();
  });
});
