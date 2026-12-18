import { describe, expect, it } from "vitest";
import {
  nativeMonitorLatest,
  nativeMonitorMinimumVersion,
  receiveNativeMonitor,
} from "../src/native_monitor";
import type { Env } from "../src/sources";

function fakeBucket() {
  const store = new Map<string, { body: string | Uint8Array }>();
  return {
    store,
    async put(key: string, value: string | Uint8Array) {
      store.set(key, { body: value });
      return {};
    },
    async get(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        body: entry.body,
        text: async () =>
          typeof entry.body === "string" ? entry.body : new TextDecoder().decode(entry.body),
      };
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function envWith(bucket: ReturnType<typeof fakeBucket>): Env {
  return {
    DATA_BUCKET: bucket,
    DEVICE_TOKEN: "device-secret",
    API_TOKEN: "action-secret",
  } as unknown as Env;
}

function request(path: string, token: string, body?: unknown): Request {
  return new Request(`https://example.test${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const JPEG_BASE64 = btoa("\xff\xd8\xff\xe0fake-jpeg");

describe("native monitor ingest", () => {
  it("stores latest/history/screenshot in R2 and returns the floor", async () => {
    const bucket = fakeBucket();
    const env = envWith(bucket);
    const setFloor = await nativeMonitorMinimumVersion(
      request("/v1/native-monitor/minimum-version", "action-secret", {
        minimumVersion: "2612182000",
      }),
      env,
    );
    expect(setFloor.status).toBe(200);

    const response = await receiveNativeMonitor(
      request("/v1/native-monitor", "device-secret", {
        deviceId: "homepanel-device",
        appVersion: "2612181900",
        reason: "hourly",
        cpuPercent: 12.5,
        memoryMb: 340,
        uptimeSec: 7200,
        screenState: "main",
        errors: ["boom"],
        screenshotBase64: JPEG_BASE64,
      }),
      env,
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      minimumVersion: "2612182000",
    });
    const keys = [...bucket.store.keys()];
    expect(keys).toContain("native-monitor/homepanel-device/latest.json");
    expect(keys.some((key) => key.includes("/history/"))).toBe(true);
    expect(keys).toContain("native-monitor/homepanel-device/screenshots/latest.jpg");
    const latest = JSON.parse(
      bucket.store.get("native-monitor/homepanel-device/latest.json")!.body as string,
    );
    expect(latest).toMatchObject({ cpuPercent: 12.5, memoryMb: 340, errors: ["boom"] });
    expect(latest.screenshotBase64).toBeUndefined();
  });

  it("rejects bad auth, bad screenshot and bad floor", async () => {
    const bucket = fakeBucket();
    const env = envWith(bucket);
    expect(
      (await receiveNativeMonitor(
        request("/v1/native-monitor", "wrong", { deviceId: "homepanel-device" }),
        env,
      )).status,
    ).toBe(401);
    expect(
      (await receiveNativeMonitor(
        request("/v1/native-monitor", "device-secret", {
          deviceId: "homepanel-device",
          screenshotBase64: btoa("not-a-jpeg"),
        }),
        env,
      )).status,
    ).toBe(400);
    expect(
      (await nativeMonitorMinimumVersion(
        request("/v1/native-monitor/minimum-version", "action-secret", {
          minimumVersion: "1.2.3",
        }),
        env,
      )).status,
    ).toBe(400);
    expect(
      (await nativeMonitorLatest(
        request("/v1/native-monitor/latest?deviceId=homepanel-device", "wrong"),
        env,
      )).status,
    ).toBe(401);
  });

  it("clears the floor with an empty version", async () => {
    const bucket = fakeBucket();
    const env = envWith(bucket);
    await nativeMonitorMinimumVersion(
      request("/v1/native-monitor/minimum-version", "action-secret", {
        minimumVersion: "2612182000",
      }),
      env,
    );
    const cleared = await nativeMonitorMinimumVersion(
      request("/v1/native-monitor/minimum-version", "action-secret", { minimumVersion: "" }),
      env,
    );
    await expect(cleared.json()).resolves.toEqual({ ok: true, minimumVersion: null });
  });
});
