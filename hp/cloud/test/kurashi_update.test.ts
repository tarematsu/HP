import { describe, expect, it } from "vitest";
import {
  kurashiUpdateApk, kurashiUpdateManifest,
} from "../src/kurashi_update";
import type { Env } from "../src/sources";

function makeEnv() {
  const store = new Map<string, string>([
    ["kurashi/update-manifest.json",
      JSON.stringify({ versionCode: 229 })],
    ["kurashi/News-229.apk", "apk-bytes"],
  ]);
  const bucket = {
    async get(key: string) {
      const value = store.get(key);
      return value === undefined ? null : {
        body: value, size: value.length,
        text: async () => value,
      };
    },
  };
  return {
    ASSETS_TOKEN: "assets-write",
    DATA_BUCKET: { async get() { return null; },
      async put() {} },
    UPDATE_BUCKET: bucket,
  } as unknown as Env;
}

const get = (token?: string) => new Request(
  "https://example.test/v1/kurashi-update/manifest",
  { headers: token
    ? { Authorization: `Bearer ${token}` } : {} });

describe("kurashi R2 update distribution", () => {
  it("manifest and APK require authorization", async () => {
    const env = makeEnv();
    expect((await kurashiUpdateManifest(get(), env)).status)
      .toBe(401);
    expect((await kurashiUpdateApk(
      get(), env, "News-229.apk")).status).toBe(401);
    expect((await kurashiUpdateManifest(
      get("wrong"), env)).status).toBe(401);
  });

  it("job token reads manifest and versioned APK", async () => {
    const env = makeEnv();
    const manifest = await kurashiUpdateManifest(
      get("assets-write"), env);
    expect(manifest.status).toBe(200);
    expect(await manifest.json())
      .toEqual({ versionCode: 229 });
    const apk = await kurashiUpdateApk(
      get("assets-write"), env, "News-229.apk");
    expect(apk.status).toBe(200);
    expect(await apk.text()).toBe("apk-bytes");
  });

  it("rejects traversal and unknown versions", async () => {
    const env = makeEnv();
    for (const name of ["../News-229.apk", "News-x.apk",
        "News-999.apk", "other.apk"]) {
      expect((await kurashiUpdateApk(
        get("assets-write"), env, name)).status).toBe(404);
    }
  });
});
