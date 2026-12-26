import { describe, expect, it } from "vitest";
import {
  parseAiNews,
  readAiNews,
  receiveAiNews,
} from "../src/ai_news";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-26T09:30:00+09:00");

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

const ITEM = {
  rank: 1,
  title: "話題",
  summary: "要約本文",
  outlets: 3,
  articles: 5,
  newest: 1766700000,
  sources: [{
    outlet: "NHK",
    title: "元記事",
    url: "https://example.com/a",
    epoch: 1766700000,
  }],
};

describe("ai news payload", () => {
  it("normalizes a digest", () => {
    expect(parseAiNews({
      updated_at: "2026-12-26T09:30:00+09:00",
      period_days: 7,
      feeds: 23,
      items: [ITEM],
    }, NOW)).toMatchObject({
      periodDays: 7,
      feeds: 23,
      items: [{ rank: 1, title: "話題" }],
    });
  });

  it("rejects empty items and bad source urls", () => {
    expect(parseAiNews({ items: [] }, NOW)).toBeNull();
    expect(parseAiNews({
      items: [{ ...ITEM, sources: [{
        ...ITEM.sources[0], url: "javascript:alert(1)",
      }] }],
    }, NOW)).toBeNull();
  });

  it("round-trips through R2", async () => {
    const store = new Map<string, string>();
    const env = fakeEnv(store);
    const post = await receiveAiNews(new Request(
      "https://example.com/v1/ai-news", {
        method: "POST",
        body: JSON.stringify({ items: [ITEM] }),
      }), env);
    expect(post.status).toBe(200);
    const get = await readAiNews(new Request(
      "https://example.com/v1/ai-news"), env);
    expect(get.status).toBe(200);
    const body = await get.json() as { items: unknown[] };
    expect(body.items).toHaveLength(1);
  });
});
