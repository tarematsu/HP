import { describe, expect, it } from "vitest";
import {
  authorizedAssetsRead, issuePairingCode,
  registerPairedDevice, revokePairedDevice,
} from "../src/pairing";
import type { Env } from "../src/sources";

function fakeBucket() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) {
      const value = store.get(key);
      return value === undefined
        ? null : { text: async () => value };
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function makeEnv() {
  const bucket = fakeBucket();
  const env = {
    ASSETS_TOKEN: "assets-write",
    ASSETS_READ_TOKEN: "assets-read",
    DATA_BUCKET: bucket,
  } as unknown as Env;
  return { env, bucket };
}

const post = (path: string, token: string | undefined,
    body: unknown) => new Request(`https://example.test${path}`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

const read = (token?: string) => new Request(
  "https://example.test/v1/assets",
  { headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe("device pairing", () => {
  it("code issue requires the job token", async () => {
    const { env } = makeEnv();
    expect((await issuePairingCode(
      post("/v1/pairing/code", "assets-read", {}), env)).status)
      .toBe(401);
    expect((await issuePairingCode(
      post("/v1/pairing/code", undefined, {}), env)).status)
      .toBe(401);
  });

  it("registers once, then the legacy read token dies",
      async () => {
    const { env } = makeEnv();
    // Before pairing the embedded read token still works.
    expect(await authorizedAssetsRead(read("assets-read"), env))
      .toBe(true);

    const issued = await issuePairingCode(
      post("/v1/pairing/code", "assets-write", {}), env);
    expect(issued.status).toBe(200);
    const { code } = await issued.json() as { code: string };
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const registered = await registerPairedDevice(
      post("/v1/pairing/register", undefined,
        { code: code.toLowerCase(), label: "くらし" }), env);
    expect(registered.status).toBe(200);
    const { deviceId, secret } = await registered.json() as
      { deviceId: string; secret: string };
    const bearer = `pair.${deviceId}.${secret}`;
    expect(await authorizedAssetsRead(read(bearer), env))
      .toBe(true);
    // Legacy embedded token is rejected after pairing; the
    // job write token may still read.
    expect(await authorizedAssetsRead(read("assets-read"), env))
      .toBe(false);
    expect(await authorizedAssetsRead(read("assets-write"), env))
      .toBe(true);
    // Code is single-use.
    expect((await registerPairedDevice(
      post("/v1/pairing/register", undefined, { code }), env))
      .status).toBe(401);
    // Wrong secret / unknown device rejected.
    expect(await authorizedAssetsRead(
      read(`pair.${deviceId}.wrongsecretwrongsecret`), env))
      .toBe(false);
    expect(await authorizedAssetsRead(
      read(`pair.unknowndevice.${secret}`), env)).toBe(false);

    // Revocation kills the device secret.
    expect((await revokePairedDevice(
      post("/v1/pairing/revoke", "assets-write", { deviceId }),
      env)).status).toBe(200);
    expect(await authorizedAssetsRead(read(bearer), env))
      .toBe(false);
  });

  it("rejects bogus codes without touching read access",
      async () => {
    const { env } = makeEnv();
    expect((await registerPairedDevice(
      post("/v1/pairing/register", undefined,
        { code: "XXXX-XXXX" }), env)).status).toBe(401);
    expect(await authorizedAssetsRead(read("assets-read"), env))
      .toBe(true);
  });
});
