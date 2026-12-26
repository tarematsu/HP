import { describe, expect, it } from "vitest";
import {
  parseTokenUsage,
  readTokenUsage,
  receiveTokenUsage,
} from "../src/token_usage";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-22T22:00:00+09:00");

function fakeEnv(store: Map<string, string>): Env {
  return {
    DATA_BUCKET: {
      get: async (key: string) => {
        const value = store.get(key);
        return value === undefined
          ? null
          : { text: async () => value };
      },
      put: async (key: string, value: string) => {
        store.set(key, value);
      },
    },
  } as unknown as Env;
}

describe("token usage payload", () => {
  it("normalizes weekly and extra percents", () => {
    expect(parseTokenUsage({
      weekly_percent: 100,
      extra_percent: 10,
      updated_at: "2026-12-22T22:00:00+09:00",
    }, NOW)).toEqual({
      weeklyPercent: 100,
      extraPercent: 10,
      updatedAt: "2026-12-22T13:00:00.000Z",
    });
    expect(parseTokenUsage({ weekly_percent: 42.44 }, NOW))
      .toMatchObject({ weeklyPercent: 42.4 });
  });

  it("carries the reset-anchored period (24th start)", () => {
    expect(parseTokenUsage({
      weekly_percent: 41,
      period_start: "2026-12-24T12:50:00+09:00",
      period_end: "2026-12-31T12:50:00+09:00",
    }, NOW)).toMatchObject({
      periodStart: "2026-12-24T03:50:00.000Z",
      periodEnd: "2026-12-31T03:50:00.000Z",
    });
    // A monthly span is not one reset cycle: reject.
    expect(parseTokenUsage({
      weekly_percent: 41,
      period_start: "2026-12-24T12:50:00+09:00",
      period_end: "2027-01-23T12:50:00+09:00",
    }, NOW)).toBeNull();
  });

  it("rejects out-of-range or missing percents", () => {
    expect(parseTokenUsage({}, NOW)).toBeNull();
    expect(parseTokenUsage({ weekly_percent: 101 }, NOW)).toBeNull();
    expect(parseTokenUsage({ weekly_percent: -1 }, NOW)).toBeNull();
    expect(parseTokenUsage(
      { weekly_percent: 50, extra_percent: "x" }, NOW)).toBeNull();
    expect(parseTokenUsage(null, NOW)).toBeNull();
  });

  it("round-trips through R2 only and guards stale writes", async () => {
    const store = new Map<string, string>();
    const env = fakeEnv(store);
    const post = (body: unknown) => receiveTokenUsage(
      new Request("https://example.test/v1/token-usage", {
        method: "POST",
        body: JSON.stringify(body),
      }), env);
    expect((await post({
      weekly_percent: 100, extra_percent: 10,
      updated_at: "2026-12-22T22:00:00+09:00",
    })).status).toBe(200);
    expect([...store.keys()]).toEqual(["token-usage/latest.json"]);
    // Older payload does not overwrite.
    const stale = await post({
      weekly_percent: 90,
      updated_at: "2026-12-22T21:00:00+09:00",
    });
    expect(await stale.json()).toMatchObject({ stale: true, weeklyPercent: 100 });
    const read = await readTokenUsage(
      new Request("https://example.test/v1/token-usage"), env);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({
      weeklyPercent: 100, extraPercent: 10,
    });
  });

  it("merges workersAi into the same payload", async () => {
    const store = new Map<string, string>([
      ["workers-ai-usage/latest.json", JSON.stringify({
        day: "2026-12-27", neurons: 321.5,
        limit: 10000,
        updatedAt: "2026-12-27T00:00:00.000Z",
      })],
    ]);
    const env = fakeEnv(store);
    // Workers-only payload still reads (no token push yet).
    const only = await readTokenUsage(
      new Request("https://example.test/v1/token-usage"),
      env);
    expect(only.status).toBe(200);
    expect(await only.json()).toMatchObject({
      workersAi: { neurons: 321.5, limit: 10000 },
    });
    await receiveTokenUsage(
      new Request("https://example.test/v1/token-usage", {
        method: "POST",
        body: JSON.stringify({ weekly_percent: 55 }),
      }), env);
    const both = await readTokenUsage(
      new Request("https://example.test/v1/token-usage"),
      env);
    expect(await both.json()).toMatchObject({
      weeklyPercent: 55,
      workersAi: { day: "2026-12-27", neurons: 321.5 },
    });
  });

  it("404s before the first push", async () => {
    const env = fakeEnv(new Map());
    const read = await readTokenUsage(
      new Request("https://example.test/v1/token-usage"), env);
    expect(read.status).toBe(404);
  });
});
