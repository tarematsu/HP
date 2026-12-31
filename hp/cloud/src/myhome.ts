import { json } from "./http";
import { readState } from "./snapshot";
import type { Env } from "./sources";
import type { DeviceState, SwitchBotState } from "./switchbot_types";

const PLUG_TYPES = new Set(["Plug", "Plug Mini (US)", "Plug Mini (JP)", "Plug Mini (EU)"]);
const finite = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value: unknown): string | null => typeof value === "string" && value.length ? value : null;
const online = (value: unknown): boolean | null => {
  if (typeof value !== "string") return null;
  if (/^(online|on|true)$/i.test(value)) return true;
  if (/^(offline|off|false)$/i.test(value)) return false;
  return null;
};

export const MYHOME_STATE_KEY = "myhome/home-state.json";
const HOME_STATES = new Set(["on", "off", "unknown"]);
const PRESENCES = new Set(["home", "away", "checking", "unknown"]);
const finiteField = (source: Record<string, unknown>, key: string) =>
  finite(source[key]);

/** Keep only the tablet bridge's public home status fields. */
export function sanitizeMyHomeState(value: unknown): Record<string, unknown> {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  const result: Record<string, unknown> = {};
  for (const key of ["tv", "tablet", "pc", "llm"]) {
    result[key] = typeof source[key] === "string" && HOME_STATES.has(source[key] as string)
      ? source[key] : "unknown";
  }
  result.presence = typeof source.presence === "string" && PRESENCES.has(source.presence)
    ? source.presence : "unknown";
  result.phonePresent = typeof source.phonePresent === "boolean" ? source.phonePresent : null;
  result.poweredOff = source.poweredOff === true;
  for (const key of ["absentSinceWall", "lastMotionAt", "pendingCheckAt"]) {
    const n = finiteField(source, key);
    if (n !== null) result[key] = n;
  }
  const sleep = source.sleep && typeof source.sleep === "object" && !Array.isArray(source.sleep)
    ? source.sleep as Record<string, unknown> : null;
  if (sleep && typeof sleep.active === "boolean"
      && typeof sleep.start === "number" && Number.isInteger(sleep.start)
      && typeof sleep.end === "number" && Number.isInteger(sleep.end)) {
    result.sleep = { active: sleep.active, start: sleep.start, end: sleep.end };
  }
  result.env = null;
  if (source.env && typeof source.env === "object" && !Array.isArray(source.env)) {
    const env = source.env as Record<string, unknown>;
    const temperature = finiteField(env, "temperature");
    const humidity = finiteField(env, "humidity");
    const co2 = finiteField(env, "co2");
    const observedAt = finiteField(env, "observedAt");
    if (temperature !== null && humidity !== null && co2 !== null && observedAt !== null) {
      result.env = { temperature, humidity, co2, observedAt };
    } else result.env = null;
  }
  const updatedAt = finiteField(source, "updatedAt");
  if (updatedAt !== null) result.updatedAt = updatedAt;
  return result;
}

export function mergeMyHomePayload(payload: ReturnType<typeof myHomePayload>, home: unknown) {
  return { ...payload, home: home && typeof home === "object" ? home : null };
}

export async function writeMyHomeState(request: Request, env: Env): Promise<Response> {
  let input: unknown;
  try { input = await request.json(); } catch { return json({ error: "invalid JSON" }, { status: 400 }); }
  if (!env.DATA_BUCKET) return json({ error: "home state storage unavailable" }, { status: 503 });
  await env.DATA_BUCKET.put(MYHOME_STATE_KEY, JSON.stringify(sanitizeMyHomeState(input)), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
  return json({ ok: true });
}

async function readHomeState(env: Env): Promise<Record<string, unknown> | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(MYHOME_STATE_KEY);
    if (!object) return null;
    return sanitizeMyHomeState(await object.json());
  } catch { return null; }
}

export function myHomePayload(state: SwitchBotState | null, observedAt: number | null) {
  const devices = (Array.isArray(state?.devices) ? state.devices : []).map((device: DeviceState) => ({
    name: text(device.deviceName) ?? "不明な機器",
    type: text(device.deviceType) ?? "不明",
    power: text(device.power),
    watts: finite(device.watts),
    battery: finite(device.battery),
    online: online(device.onlineStatus),
    workingStatus: text(device.workingStatus),
    openState: text(device.openState),
    motion: typeof device.motion === "boolean" ? device.motion : null,
    observedAt: finite(device.observedAt),
  }));
  const plugWatts = (Array.isArray(state?.devices) ? state.devices : [])
    .filter(d => PLUG_TYPES.has(d.deviceType) && d.power?.toLowerCase() !== "off")
    .map(d => finite(d.watts)).filter((w): w is number => w !== null);
  return {
    observedAt: finite(state?.observedAt) ?? observedAt,
    presence: state?.presence === "home" || state?.presence === "away" ? state.presence : "unknown",
    doorOpen: state?.doorOpen === true,
    motion: state?.motion === true,
    brightness: text(state?.brightness) ?? "unknown",
    lastMotionDetectedAt: finite(state?.lastMotionDetectedAt),
    lastPowerPollAt: finite(state?.lastPowerPollAt),
    serviceAvailable: state?.serviceAvailable === true,
    totalPlugWatts: plugWatts.length ? plugWatts.reduce((sum, watts) => sum + watts, 0) : null,
    devices,
  };
}

export async function readMyHome(env: Env): Promise<Response> {
  const row = await readState(env, "switchbot");
  let state: SwitchBotState | null = null;
  if (row) {
    try { state = JSON.parse(row.payload) as SwitchBotState; } catch { state = null; }
  }
  return json(mergeMyHomePayload(myHomePayload(state, row?.observed_at ?? null), await readHomeState(env)));
}
