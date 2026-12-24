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
    UPDATE_SIGNING_SECRET: "test-signing-secret",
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
      .toMatchObject({ versionCode: 229 });
    const apk = await kurashiUpdateApk(
      get("assets-write"), env, "News-229.apk");
    expect(apk.status).toBe(200);
    expect(await apk.text()).toBe("apk-bytes");
  });

  it("manifest carries a signed Chrome download URL "
      + "that serves the APK without a bearer", async () => {
    const env = makeEnv();
    const manifest = await kurashiUpdateManifest(
      get("assets-write"), env);
    const body = await manifest.json() as {
      downloadUrl?: string };
    expect(body.downloadUrl).toMatch(
      /^https:\/\/example\.test\/v1\/kurashi-update\/apk\/News-229\.apk\?exp=[0-9]+&sig=[0-9a-f]{64}$/);
    const signed = new Request(body.downloadUrl!);
    const apk = await kurashiUpdateApk(
      signed, env, "News-229.apk");
    expect(apk.status).toBe(200);
    expect(await apk.text()).toBe("apk-bytes");
    expect(apk.headers.get("Content-Disposition"))
      .toContain("News-229.apk");
    // Tampered signature and wrong version both fail.
    const tampered = new Request(
      body.downloadUrl!.replace(/sig=[0-9a-f]/,
        m => "sig=" + (m.endsWith("0") ? "1" : "0")));
    expect((await kurashiUpdateApk(
      tampered, env, "News-229.apk")).status).toBe(401);
    expect((await kurashiUpdateApk(
      signed, env, "News-228.apk")).status).toBe(401);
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
