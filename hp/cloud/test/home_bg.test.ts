import { describe, expect, it } from "vitest";
import { readHomeBg, receiveHomeBg } from "../src/home_bg";
import type { Env } from "../src/sources";

// Felis home background mirror (2026-12-26): tablet daily
// background pushed by the VM sync job, read by the app.

function fakeEnv(store: Map<string, unknown>): Env {
  return {
    DATA_BUCKET: {
      get: async (key: string) => {
        const value = store.get(key);
        if (value === undefined) return null;
        return {
          body: value,
          httpEtag: '"etag"',
          httpMetadata: { contentType: "image/webp" },
          text: async () => String(value),
        };
      },
      put: async (key: string, value: unknown) => {
        store.set(key, value);
      },
    },
  } as unknown as Env;
}

const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x01, 0x02, 0x03, 0x04,
]);

describe("home bg", () => {
  it("stores and serves a webp with date headers", async () => {
    const store = new Map<string, unknown>();
    const env = fakeEnv(store);
    const posted = await receiveHomeBg(new Request(
      "https://example.com/v1/home-bg", {
        method: "POST",
        headers: {
          "content-type": "image/webp",
          "x-home-bg-date": "2026-12-26",
          "x-home-bg-name": "2026-12-26-room.webp",
        },
        body: WEBP,
      }), env);
    expect(posted.status).toBe(200);
    const read = await readHomeBg(new Request(
      "https://example.com/v1/home-bg"), env);
    expect(read.status).toBe(200);
    expect(read.headers.get("content-type"))
      .toBe("image/webp");
    expect(read.headers.get("x-home-bg-date"))
      .toBe("2026-12-26");
  });

  it("rejects non-images and 404s when empty", async () => {
    const env = fakeEnv(new Map());
    const bad = await receiveHomeBg(new Request(
      "https://example.com/v1/home-bg", {
        method: "POST",
        body: new TextEncoder().encode("not an image"),
      }), env);
    expect(bad.status).toBe(400);
    const empty = await readHomeBg(new Request(
      "https://example.com/v1/home-bg"), env);
    expect(empty.status).toBe(404);
  });
});
