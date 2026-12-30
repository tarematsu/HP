import { sendSwitchBotCommand } from "./switchbot_api";
import { PLUG_TYPES, SENSOR_TYPES } from "./switchbot_types";
import type { DeviceState, SwitchBotEnv, SwitchBotState } from "./switchbot_types";

export interface PresenceEvent {
  doorMode?: string | undefined;
  detectionState?: string | undefined;
}

export function deriveSwitchBotState(
  devices: DeviceState[],
  previous: SwitchBotState | null,
  now: number,
  exitConfirmSeconds: number,
  controlPlugIds: string[],
  event?: PresenceEvent,
): SwitchBotState {
  const contacts = devices.filter(device => device.deviceType === "Contact Sensor");
  const motionSensors = devices.filter(device => device.deviceType === "Motion Sensor" || device.deviceType === "Presence Sensor");
  const doorOpen = contacts.some(device => device.openState === "open" || device.openState === "timeOutNotClose");
  const motion = [...contacts, ...motionSensors].some(device => device.motion === true);
  const lightValues = [...contacts, ...motionSensors]
    .map(device => device.brightness)
    .filter((value): value is string => value !== null);
  const brightness: SwitchBotState["brightness"] = lightValues.includes("bright")
    ? "bright"
    : lightValues.includes("dim") ? "dim" : previous?.brightness ?? "unknown";

  let presence = previous?.presence ?? "unknown";
  let lastActivityAt = previous?.lastActivityAt ?? 0;
  // Entrance-motion timestamp for the tablet's away check
  // (motion + 10 min -> phone Wi-Fi probe). Only a fresh
  // DETECTED webhook or a newly observed motion=true device
  // advances it; re-deriving from stale devices must not.
  let lastMotionDetectedAt = previous?.lastMotionDetectedAt ?? 0;
  const freshMotionAt = Math.max(0, ...motionSensors
    .filter(device => device.motion === true)
    .map(device => device.observedAt || 0));
  if (event?.detectionState === "DETECTED") {
    lastMotionDetectedAt = Math.max(lastMotionDetectedAt, now);
  } else if (freshMotionAt > lastMotionDetectedAt) {
    lastMotionDetectedAt = freshMotionAt;
  }
  let motionInactiveSince = previous?.motionInactiveSince ?? 0;
  let awayCandidateAt = previous?.awayCandidateAt ?? 0;
  const eventDoorMode = event?.doorMode ?? "";
  const eventDetection = event?.detectionState ?? "";
  const previousDoorOpen = previous?.doorOpen ?? false;

  if (motion) {
    motionInactiveSince = 0;
  } else if (previous?.motion === true || motionInactiveSince <= 0) {
    motionInactiveSince = now;
  }

  if (eventDoorMode === "IN_DOOR" || eventDetection === "DETECTED" || doorOpen || motion) {
    presence = "home";
    lastActivityAt = now;
    awayCandidateAt = 0;
  } else if (eventDoorMode === "OUT_DOOR" || (previousDoorOpen && !doorOpen)) {
    awayCandidateAt = now;
  }

  if (awayCandidateAt && !doorOpen && !motion && now - awayCandidateAt >= exitConfirmSeconds * 1000) {
    presence = "away";
  } else if (presence === "unknown" && devices.some(device => SENSOR_TYPES.has(device.deviceType))) {
    presence = "home";
  }

  return {
    provider: "SwitchBot OpenAPI v1.1",
    observedAt: now,
    presence,
    doorOpen,
    motion,
    motionReliable: true,
    brightness,
    lastActivityAt,
    lastMotionDetectedAt,
    motionInactiveSince,
    awayCandidateAt,
    lastPowerPollAt: previous?.lastPowerPollAt ?? 0,
    devices,
    controlPlugIds,
    washerHighSince: previous?.washerHighSince ?? 0,
    washerAutoOffAt: previous?.washerAutoOffAt ?? 0,
    serviceAvailable: true,
    degradedReason: null,
  };
}

export function failSafeSwitchBotState(
  previous: SwitchBotState | null,
  now: number,
  controlPlugIds: string[],
  reason: string,
): SwitchBotState {
  const brightness = previous?.brightness ?? "unknown";
  return {
    provider: "SwitchBot OpenAPI v1.1",
    observedAt: now,
    presence: "home",
    doorOpen: previous?.doorOpen ?? false,
    motion: previous?.motion ?? false,
    motionReliable: false,
    brightness,
    lastActivityAt: previous?.lastActivityAt ?? now,
    lastMotionDetectedAt: previous?.lastMotionDetectedAt ?? 0,
    motionInactiveSince: previous?.motionInactiveSince ?? now,
    awayCandidateAt: 0,
    lastPowerPollAt: previous?.lastPowerPollAt ?? 0,
    devices: previous?.devices ?? [],
    controlPlugIds,
    // Power continuity is unverified while degraded; restart the timer.
    washerHighSince: 0,
    washerAutoOffAt: previous?.washerAutoOffAt ?? 0,
    serviceAvailable: false,
    degradedReason: reason.slice(0, 500),
  };
}

export async function applyAwayControls(env: SwitchBotEnv, previous: SwitchBotState | null, next: SwitchBotState): Promise<void> {
  if (previous?.presence === "away" || next.presence !== "away" || !next.controlPlugIds.length) return;
  const byId = new Map(next.devices.map(device => [device.deviceId.toUpperCase(), device]));
  const targets = next.controlPlugIds.filter(id => byId.get(id.toUpperCase())?.power?.toLowerCase() !== "off");
  await Promise.all(targets.map(id => sendSwitchBotCommand(env, id, "turnOff")));
}

// Washer auto-off: >10W continuously for 3h turns the washer plug off.
// Timer lives in the existing switchbot current_state payload (no extra
// D1 writes); it is only evaluated on fresh power polls (~5min cadence).
export const WASHER_POWER_THRESHOLD_W = 10;
export const WASHER_AUTO_OFF_MS = 3 * 60 * 60 * 1000;
const WASHER_MAX_POLL_GAP_MS = 15 * 60 * 1000;
const DEFAULT_WASHER_PLUG_NAME = "洗濯機";

export function washerPlug(devices: DeviceState[], env: SwitchBotEnv): DeviceState | null {
  const plugs = devices.filter(device => PLUG_TYPES.has(device.deviceType));
  const configuredId = env.SWITCHBOT_WASHER_PLUG_ID?.trim().toUpperCase();
  if (configuredId) {
    return plugs.find(device => device.deviceId.toUpperCase() === configuredId) ?? null;
  }
  const name = env.SWITCHBOT_WASHER_PLUG_NAME?.trim() || DEFAULT_WASHER_PLUG_NAME;
  return plugs.find(device => device.deviceName === name) ?? null;
}

export async function applyWasherAutoOff(
  env: SwitchBotEnv,
  previous: SwitchBotState | null,
  next: SwitchBotState,
  now: number,
): Promise<void> {
  next.washerAutoOffAt = previous?.washerAutoOffAt ?? next.washerAutoOffAt ?? 0;
  const washer = washerPlug(next.devices, env);
  if (!washer || washer.error || washer.watts === null ||
      washer.power?.toLowerCase() === "off" || washer.watts <= WASHER_POWER_THRESHOLD_W) {
    next.washerHighSince = 0;
    return;
  }
  const gapTooLong = previous !== null && previous.lastPowerPollAt > 0 &&
    now - previous.lastPowerPollAt > WASHER_MAX_POLL_GAP_MS;
  const since = !gapTooLong && previous?.washerHighSince ? previous.washerHighSince : now;
  next.washerHighSince = since;
  if (now - since < WASHER_AUTO_OFF_MS) return;
  try {
    await sendSwitchBotCommand(env, washer.deviceId, "turnOff");
  } catch (error) {
    // Keep the timer so the next poll retries.
    console.error("Washer auto-off command failed", error instanceof Error ? error.message : String(error));
    return;
  }
  washer.power = "off";
  next.washerHighSince = 0;
  next.washerAutoOffAt = now;
  console.log(`Washer auto-off: ${washer.deviceName} exceeded ${WASHER_POWER_THRESHOLD_W}W for 3h (${washer.watts}W), plug turned off`);
}
