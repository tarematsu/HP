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
  return json(myHomePayload(state, row?.observed_at ?? null));
}
