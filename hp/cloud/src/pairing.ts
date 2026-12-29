import {
  authorizedAssetsWrite, bearerToken,
} from "./auth";
import { constantTimeEqual } from "./crypto_cache";
import { json } from "./http";
import type { Env } from "./sources";

// Device pairing for the くらし app's cloud reads (assets /
// card usage / environment / mail snapshot). The APK ships no
// secret: Muse issues a one-time pairing code with the
// job-only ASSETS_TOKEN, the user types it into the app, and
// the app registers a per-device secret generated here and
// stored only on that device (Keystore-encrypted). Reads then
// authenticate as `Bearer pair.<deviceId>.<secret>`; only the
// SHA-256 hash of each secret is kept server-side (R2
// pairing/state.json, D1 untouched).

const KEY = "pairing/state.json";
const CODE_TTL_MS = 12 * 3600_000;
const MAX_ACTIVE_CODES = 3;
const MAX_DEVICES = 8;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export interface PairedDevice {
  id: string;
  secretHash: string;
  label: string;
  createdAt: number;
}

export interface PairingState {
  devices: PairedDevice[];
  codes: Array<{ codeHash: string; expiresAt: number }>;
}

function emptyState(): PairingState {
  return { devices: [], codes: [] };
}

export async function loadPairingState(
  env: Env,
): Promise<PairingState> {
  if (!env.DATA_BUCKET) return emptyState();
  try {
    const object = await env.DATA_BUCKET.get(KEY);
    if (!object) return emptyState();
    const parsed = JSON.parse(await object.text()) as
      Partial<PairingState>;
    return {
      devices: Array.isArray(parsed.devices)
        ? parsed.devices.filter(device =>
          device && typeof device.id === "string"
          && typeof device.secretHash === "string")
        : [],
      codes: Array.isArray(parsed.codes)
        ? parsed.codes.filter(code =>
          code && typeof code.codeHash === "string"
          && typeof code.expiresAt === "number")
        : [],
    };
  } catch {
    return emptyState();
  }
}

async function savePairingState(
  env: Env, state: PairingState,
): Promise<boolean> {
  if (!env.DATA_BUCKET) return false;
  await env.DATA_BUCKET.put(KEY, JSON.stringify(state), {
    httpMetadata: { contentType: "application/json" },
  });
  return true;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomBase64Url(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_")
    .replace(/=+$/, "");
}

function randomCode(): string {
  const raw = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...raw].map(
    byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

export function normalizePairingCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** POST /v1/pairing/code — job token only; returns the code
 *  once so Muse can hand it to the user. */
export async function issuePairingCode(
  request: Request, env: Env,
): Promise<Response> {
  if (!authorizedAssetsWrite(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  const state = await loadPairingState(env);
  const now = Date.now();
  const code = randomCode();
  state.codes = state.codes
    .filter(entry => entry.expiresAt > now)
    .slice(-(MAX_ACTIVE_CODES - 1));
  state.codes.push({
    codeHash: await sha256Hex(normalizePairingCode(code)),
    expiresAt: now + CODE_TTL_MS,
  });
  if (!await savePairingState(env, state)) {
    return json({ error: "storage unavailable" },
      { status: 503 });
  }
  return json({ code, expiresAt: now + CODE_TTL_MS });
}

/** POST /v1/pairing/register {code, label?} — exchanges a
 *  one-time code for a per-device secret (returned once). */
export async function registerPairedDevice(
  request: Request, env: Env,
): Promise<Response> {
  let body: { code?: unknown; label?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const code = typeof body.code === "string"
    ? normalizePairingCode(body.code) : "";
  if (code.length !== 8) {
    return json({ error: "invalid code" }, { status: 400 });
  }
  const state = await loadPairingState(env);
  const now = Date.now();
  const codeHash = await sha256Hex(code);
  const index = state.codes.findIndex(entry =>
    entry.expiresAt > now
    && constantTimeEqual(entry.codeHash, codeHash));
  if (index < 0) {
    return json({ error: "invalid or expired code" },
      { status: 401 });
  }
  state.codes.splice(index, 1);
  state.codes = state.codes.filter(
    entry => entry.expiresAt > now);
  const deviceId = randomBase64Url(12);
  const secret = randomBase64Url(32);
  const label = typeof body.label === "string"
    ? body.label.slice(0, 64) : "";
  state.devices = state.devices.slice(-(MAX_DEVICES - 1));
  state.devices.push({
    id: deviceId,
    secretHash: await sha256Hex(secret),
    label,
    createdAt: now,
  });
  if (!await savePairingState(env, state)) {
    return json({ error: "storage unavailable" },
      { status: 503 });
  }
  return json({ deviceId, secret });
}

/** POST /v1/pairing/revoke {deviceId} — job token only. */
export async function revokePairedDevice(
  request: Request, env: Env,
): Promise<Response> {
  if (!authorizedAssetsWrite(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  let body: { deviceId?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const deviceId = typeof body.deviceId === "string"
    ? body.deviceId : "";
  const state = await loadPairingState(env);
  const before = state.devices.length;
  state.devices = state.devices.filter(
    device => device.id !== deviceId);
  if (state.devices.length === before) {
    return json({ error: "unknown device" }, { status: 404 });
  }
  if (!await savePairingState(env, state)) {
    return json({ error: "storage unavailable" },
      { status: 503 });
  }
  return json({ revoked: deviceId });
}

/** True when the bearer is a paired device's secret. */
export async function authorizedPairedDevice(
  request: Request, env: Env,
): Promise<boolean> {
  const supplied = bearerToken(request);
  const match = /^pair\.([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{16,128})$/
    .exec(supplied);
  if (!match) return false;
  const state = await loadPairingState(env);
  const device = state.devices.find(
    entry => entry.id === match[1]);
  if (!device) return false;
  return constantTimeEqual(
    device.secretHash, await sha256Hex(match[2] ?? ""));
}

/** GET /v1/pairing/devices — job token only.
 *  llm-local-direct-v1: the tablet bridge verifies
 *  phone HMAC signatures on the LAN with these secret
 *  hashes (the secret itself never leaves the phone);
 *  it caches them on disk so home auth keeps working
 *  while the internet line is down. */
export async function pairingDevices(
  request: Request, env: Env,
): Promise<Response> {
  if (!authorizedAssetsWrite(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  const state = await loadPairingState(env);
  return json({
    devices: state.devices.map(device => ({
      id: device.id,
      secretHash: device.secretHash,
    })),
  });
}

/** GET /v1/pairing/status — paired device or job token. */
export async function pairingStatus(
  request: Request, env: Env,
): Promise<Response> {
  if (!authorizedAssetsWrite(request, env)
      && !await authorizedPairedDevice(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  const state = await loadPairingState(env);
  return json({
    devices: state.devices.map(device => ({
      id: device.id,
      label: device.label,
      createdAt: device.createdAt,
    })),
  });
}

/**
 * Cloud-read authorization for GET /v1/assets, /v1/card-usage,
 * /v1/environment and /v1/mail: a paired device's secret or
 * the job write token. Nothing else reads.
 */
export async function authorizedAssetsRead(
  request: Request, env: Env,
): Promise<boolean> {
  if (authorizedAssetsWrite(request, env)) return true;
  return authorizedPairedDevice(request, env);
}
