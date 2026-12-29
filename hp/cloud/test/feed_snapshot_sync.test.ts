import { describe, expect, it } from "vitest";
import { readFeedSnapshotSync } from "../src/feed_snapshot_sync";
import type { Env } from "../src/sources";

function makeEnv() {
  const store = new Map<string, string>([
    ["video/active-playback/v1-vertical.json",
      JSON.stringify({ schemaVersion: 5, items: [] })],
  ]);
  const bucket = {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined ? null : {
        text: async () => value,
        etag: "snap1",
      };
    },
  };
  return {
    DATA_BUCKET: bucket,
    ASSETS_TOKEN: "job-secret",
  } as unknown as Env;
}

const req = (qs: string, token?: string, etag?: string) =>
  new Request(`https://example.test/v1/feed-snapshot?${qs}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(etag ? { "If-None-Match": etag } : {}),
    },
  });

describe("feed snapshot sync (lan-sync-v1)", () => {
  it("requires the job token", async () => {
    const env = makeEnv();
    expect((await readFeedSnapshotSync(
      req("category=vertical"), env)).status).toBe(401);
    expect((await readFeedSnapshotSync(
      req("category=vertical", "wrong"), env)).status)
      .toBe(401);
  });

  it("serves a category snapshot verbatim with etag/304",
      async () => {
    const env = makeEnv();
    const ok = await readFeedSnapshotSync(
      req("category=vertical", "job-secret"), env);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("ETag")).toBe("snap1");
    expect((await ok.json() as { schemaVersion: number })
      .schemaVersion).toBe(5);
    const cached = await readFeedSnapshotSync(
      req("category=vertical", "job-secret", "snap1"), env);
    expect(cached.status).toBe(304);
  });

  it("rejects unknown categories and missing snapshots",
      async () => {
    const env = makeEnv();
    expect((await readFeedSnapshotSync(
      req("category=../assets", "job-secret"), env)).status)
      .toBe(400);
    expect((await readFeedSnapshotSync(
      req("category=anime", "job-secret"), env)).status)
      .toBe(404);
  });
});
