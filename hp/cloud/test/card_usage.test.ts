import { describe, expect, it } from "vitest";
import { authorizedCardUsage } from "../src/auth";
import { parseCardUsage } from "../src/card_usage";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-18T08:00:00+09:00");

describe("card usage ingest payload", () => {
  it("normalizes a daily summary", () => {
    expect(parseCardUsage({
      month_total_yen: 12345,
      items: [
        { date: "2026-12-18", place: "ファミリーマート", amount_yen: 129 },
        { date: "12/17", place: "AMAZON CO JP", amount_yen: 2350 },
      ],
      updated_at: "2026-12-18T08:00:00+09:00",
    }, NOW)).toEqual({
      monthTotalYen: 12345,
      items: [
        { date: "2026-12-18", place: "ファミリーマート", amountYen: 129 },
        { date: "12/17", place: "AMAZON CO JP", amountYen: 2350 },
      ],
      updatedAt: "2026-12-17T23:00:00.000Z",
    });
  });

  it("rejects invalid amounts, dates and places", () => {
    const base = { month_total_yen: 100, items: [] as unknown[] };
    expect(parseCardUsage({ ...base, month_total_yen: -1 }, NOW)).toBeNull();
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
  });

  it("caps items at 31", () => {
    const items = Array.from({ length: 40 }, (_, index) => ({
      date: "2026-12-18",
      place: `store-${index}`,
      amount_yen: 100,
    }));
    expect(parseCardUsage({ month_total_yen: 4000, items }, NOW)?.items)
      .toHaveLength(31);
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
