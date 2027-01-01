import { describe, expect, it } from "vitest";
import { mergeMyHomePayload, myHomePayload, readMyHome, readMyHomeBackup, sanitizeMyHomeState, writeMyHomeSwitchBotMirror, MYHOME_SWITCHBOT_MIRROR_KEY } from "../src/myhome";
import type { SwitchBotState } from "../src/switchbot_types";

describe("myhome read model", () => {
  const state = { observedAt: 123, presence: "home", devices: [
    { deviceId: "secret-id", deviceName: "Desk", deviceType: "Plug", power: "on", watts: 12, observedAt: 123 },
  ] } as unknown as SwitchBotState;
  const object = (value: unknown) => ({ json: async () => value });

  it("returns R2 home state when D1 read throws", async () => {
    const env = { DB: { prepare: () => { throw new Error("D1 unavailable"); } }, DATA_BUCKET: {
      get: async (key: string) => key === "myhome/home-state.json" ? object({ tv: "on", presence: "home" }) : null,
    } } as never;
    const response = await readMyHome(env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ home: { tv: "on", presence: "home" }, devices: [], switchbotSource: "unavailable" });
  });

  it("uses sanitized SwitchBot mirror when D1 read throws", async () => {
    const mirrored = myHomePayload(state, 123);
    const env = { DB: { prepare: () => { throw new Error("D1 unavailable"); } }, DATA_BUCKET: {
      get: async (key: string) => key === MYHOME_SWITCHBOT_MIRROR_KEY ? object(mirrored) : null,
    } } as never;
    const response = await readMyHome(env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ devices: [{ name: "Desk" }], switchbotSource: "r2-mirror" });
  });

  it("backup reads home and mirror without touching D1", async () => {
    const mirrored = myHomePayload(state, 123);
    const env = { DB: { prepare: () => { throw new Error("must not read D1"); } }, DATA_BUCKET: {
      get: async (key: string) => key === MYHOME_SWITCHBOT_MIRROR_KEY ? object(mirrored)
        : key === "myhome/home-state.json" ? object({ tv: "on" }) : null,
    } } as never;
    const response = await readMyHomeBackup(env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ devices: [{ name: "Desk" }], home: { tv: "on" } });
  });

  it("writes only the sanitized SwitchBot payload to R2", async () => {
    let saved = "";
    const env = { DATA_BUCKET: { put: async (_key: string, value: string) => { saved = value; } } } as never;
    await writeMyHomeSwitchBotMirror(env, state, 123);
    expect(saved).not.toContain("secret-id");
    expect(saved).toContain('"name":"Desk"');
    expect(saved).not.toContain("deviceId");
  });

  it("sanitizes provider ids and sums powered plug readings", () => {
    const state = {
      provider: "provider-id-secret", observedAt: 100, presence: "home",
      doorOpen: false, motion: true, brightness: "bright", lastActivityAt: 90,
      lastPowerPollAt: 80, controlPlugIds: ["control-secret"], serviceAvailable: true,
      devices: [
        { deviceId: "device-secret", deviceName: "Desk plug", deviceType: "Plug Mini (JP)", hubDeviceId: "hub-secret", power: "on", watts: 12.5, battery: null, motion: null, openState: null, doorMode: null, brightness: null, voltage: null, electricCurrent: null, onlineStatus: "online", observedAt: 100, error: null },
        { deviceId: "device-secret-2", deviceName: "TV plug", deviceType: "Plug", hubDeviceId: null, power: "on", watts: 8, battery: null, motion: null, openState: null, doorMode: null, brightness: null, voltage: null, electricCurrent: null, onlineStatus: "online", observedAt: 100, error: null },
        { deviceId: "device-secret-3", deviceName: "Off plug", deviceType: "Plug", hubDeviceId: null, power: "off", watts: 99, battery: null, motion: null, openState: null, doorMode: null, brightness: null, voltage: null, electricCurrent: null, onlineStatus: "online", observedAt: 100, error: null },
      ],
    } as unknown as SwitchBotState;
    const result = myHomePayload(state, 100);
    expect(result.totalPlugWatts).toBe(20.5);
    const serialized = JSON.stringify(result);
    for (const secret of ["device-secret", "hub-secret", "control-secret", "provider-id-secret"]) {
      expect(serialized).not.toContain(secret);
    }
    expect(result.devices[0]).toMatchObject({ name: "Desk plug", type: "Plug Mini (JP)", watts: 12.5 });
  });

  it("returns unknown presence and no readings for empty state", () => {
    expect(myHomePayload(null, null)).toMatchObject({
      observedAt: null, presence: "unknown", totalPlugWatts: null, devices: [],
    });
  });

  it("sanitizes tablet home state to the allowlist", () => {
    const result = sanitizeMyHomeState({
      tv: "on", tablet: "bad", pc: "off", llm: "unknown", presence: "invalid",
      phonePresent: true, poweredOff: true, absentSinceWall: 10, lastMotionAt: 20,
      pendingCheckAt: Infinity, sleep: { active: true, start: 22, end: 7, secret: "x" },
      env: { temperature: 20, humidity: 50, co2: 600, observedAt: 30, deviceId: "secret" },
      updatedAt: 40, token: "secret", deviceId: "secret",
    });
    expect(result).toEqual({
      tv: "on", tablet: "unknown", pc: "off", llm: "unknown", presence: "unknown",
      phonePresent: true, poweredOff: true, absentSinceWall: 10, lastMotionAt: 20,
      sleep: { active: true, start: 22, end: 7 },
      env: { temperature: 20, humidity: 50, co2: 600, observedAt: 30 }, updatedAt: 40,
    });
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("includes sanitized cloud home state alongside SwitchBot fields", () => {
    const home = sanitizeMyHomeState({ presence: "away", updatedAt: 50, deviceId: "secret" });
    const result = mergeMyHomePayload(myHomePayload(null, null), home);
    expect(result).toMatchObject({ presence: "unknown", home: { presence: "away", updatedAt: 50 } });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});
