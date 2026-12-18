import { authorizedAction, authorizedDevice, DEVICE_ID_PATTERN } from "./auth";
import { json } from "./http";
import { unauthorized } from "./response";
import type { Env } from "./sources";

// Low-load native auto-monitoring: the Windows app uploads an hourly (and
// on-error) snapshot of CPU/memory/uptime/screen state plus a downscaled
// dashboard screenshot. Everything lives in R2; D1 is never touched.
// Latest:  native-monitor/<deviceId>/latest.json
// History: native-monitor/<deviceId>/history/<capturedAt>.json
// Shots:   native-monitor/<deviceId>/screenshots/latest.jpg (+ <capturedAt>.jpg)
// Optional forced-update floor override: native-monitor/minimum-version.json
// (the effective floor is always at least the latest release; see update_proxy).

const MAX_SCREENSHOT_BYTES = 1_500_000;
const MAX_ERRORS = 20;
const VERSION_PATTERN = /^[0-9]{10}$/;
const REASONS = new Set(["hourly", "error", "startup", "forced-update"]);

function boundedNumber(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

function boundedString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function decodeScreenshot(value: unknown): Uint8Array | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > Math.ceil(MAX_SCREENSHOT_BYTES * 1.4)) {
    return undefined;
  }
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    return undefined;
  }
  if (binary.length < 4 || binary.length > MAX_SCREENSHOT_BYTES) return undefined;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  // JPEG magic only; the native side always encodes JPEG.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  return bytes;
}

export async function readMinimumVersion(env: Env): Promise<string | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get("native-monitor/minimum-version.json");
    if (!object) return null;
    const parsed = JSON.parse(await object.text()) as { minimumVersion?: unknown };
    const version = String(parsed.minimumVersion ?? "");
    return VERSION_PATTERN.test(version) ? version : null;
  } catch {
    return null;
  }
}

export async function receiveNativeMonitor(request: Request, env: Env): Promise<Response> {
  if (!env.DATA_BUCKET) return json({ error: "monitor storage unavailable" }, { status: 503 });
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return json({ error: "invalid monitor payload" }, { status: 400 });
  }
  const input = value as Record<string, unknown>;
  const deviceId = String(input.deviceId ?? "").trim();
  if (!DEVICE_ID_PATTERN.test(deviceId)) return json({ error: "invalid deviceId" }, { status: 400 });
  if (!authorizedDevice(request, env, deviceId)) return unauthorized();

  const screenshot = decodeScreenshot(input.screenshotBase64);
  if (screenshot === undefined) return json({ error: "invalid screenshot" }, { status: 400 });

  const now = Date.now();
  const capturedAtRaw = boundedNumber(input.capturedAt, 946_684_800_000, now + 86_400_000);
  const capturedAt = capturedAtRaw === null ? now : Math.trunc(capturedAtRaw);
  const errors = Array.isArray(input.errors)
    ? input.errors.slice(0, MAX_ERRORS).map((entry) => boundedString(entry, 300)).filter(Boolean)
    : [];
  const snapshot: Record<string, unknown> = {
    deviceId,
    capturedAt,
    receivedAt: now,
    reason: REASONS.has(String(input.reason)) ? String(input.reason) : "hourly",
    appVersion: boundedString(input.appVersion, 100),
    cpuPercent: boundedNumber(input.cpuPercent, 0, 100),
    memoryMb: boundedNumber(input.memoryMb, 0, 1_000_000),
    systemMemoryPercent: boundedNumber(input.systemMemoryPercent, 0, 100),
    uptimeSec: boundedNumber(input.uptimeSec, 0, 1_000_000_000),
    screenState: boundedString(input.screenState, 100),
    cloudFailures: boundedNumber(input.cloudFailures, 0, 1_000_000),
    forcedUpdate: boundedString(input.forcedUpdate, 200),
    errors,
    screenshotBytes: screenshot ? screenshot.length : 0,
  };
  const body = JSON.stringify(snapshot);
  const prefix = `native-monitor/${deviceId}`;
  const writes: Promise<unknown>[] = [
    env.DATA_BUCKET.put(`${prefix}/latest.json`, body, {
      httpMetadata: { contentType: "application/json" },
    }),
    env.DATA_BUCKET.put(`${prefix}/history/${capturedAt}.json`, body, {
      httpMetadata: { contentType: "application/json" },
    }),
  ];
  if (screenshot) {
    writes.push(
      env.DATA_BUCKET.put(`${prefix}/screenshots/latest.jpg`, screenshot, {
        httpMetadata: { contentType: "image/jpeg" },
      }),
      env.DATA_BUCKET.put(`${prefix}/screenshots/${capturedAt}.jpg`, screenshot, {
        httpMetadata: { contentType: "image/jpeg" },
      }),
    );
  }
  await Promise.all(writes);
  return json({ ok: true, minimumVersion: await readMinimumVersion(env) });
}

function monitorDeviceId(request: Request): string | null {
  const deviceId = new URL(request.url).searchParams.get("deviceId")?.trim() ?? "";
  return DEVICE_ID_PATTERN.test(deviceId) ? deviceId : null;
}

export async function nativeMonitorLatest(request: Request, env: Env): Promise<Response> {
  if (!authorizedAction(request, env)) return unauthorized();
  const deviceId = monitorDeviceId(request);
  if (!deviceId) return json({ error: "valid deviceId is required" }, { status: 400 });
  if (!env.DATA_BUCKET) return json({ error: "monitor storage unavailable" }, { status: 503 });
  const object = await env.DATA_BUCKET.get(`native-monitor/${deviceId}/latest.json`);
  if (!object) return json({ error: "no monitor snapshot" }, { status: 404 });
  return new Response(object.body, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function nativeMonitorScreenshot(request: Request, env: Env): Promise<Response> {
  if (!authorizedAction(request, env)) return unauthorized();
  const deviceId = monitorDeviceId(request);
  if (!deviceId) return json({ error: "valid deviceId is required" }, { status: 400 });
  if (!env.DATA_BUCKET) return json({ error: "monitor storage unavailable" }, { status: 503 });
  const object = await env.DATA_BUCKET.get(`native-monitor/${deviceId}/screenshots/latest.jpg`);
  if (!object) return json({ error: "no monitor screenshot" }, { status: 404 });
  return new Response(object.body, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
  });
}

export async function nativeMonitorMinimumVersion(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method === "GET") {
    return json({ minimumVersion: await readMinimumVersion(env) });
  }
  if (!authorizedAction(request, env)) return unauthorized();
  if (!env.DATA_BUCKET) return json({ error: "monitor storage unavailable" }, { status: 503 });
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const minimumVersion = String(
    (value as Record<string, unknown> | null)?.minimumVersion ?? "",
  ).trim();
  if (minimumVersion !== "" && !VERSION_PATTERN.test(minimumVersion)) {
    return json({ error: "minimumVersion must be a 10-digit release version or empty" }, { status: 400 });
  }
  if (minimumVersion === "") {
    await env.DATA_BUCKET.delete("native-monitor/minimum-version.json");
    return json({ ok: true, minimumVersion: null });
  }
  await env.DATA_BUCKET.put(
    "native-monitor/minimum-version.json",
    JSON.stringify({ minimumVersion, updatedAt: Date.now() }),
    { httpMetadata: { contentType: "application/json" } },
  );
  return json({ ok: true, minimumVersion });
}
