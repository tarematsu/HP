import { json } from "./http";
import {
  configuredIds, loadSwitchBotSnapshot, numberValue, sendSwitchBotCommand, switchBotApi,
  type ApiDevice,
} from "./switchbot_api";
import { applyAwayControls, deriveSwitchBotState } from "./switchbot_state";
import { isVacuumType, PLUG_TYPES } from "./switchbot_types";
import { updateState, type StateRow } from "./snapshot";
import { writeMyHomeSwitchBotMirror } from "./myhome";
import type { Env } from "./sources";
import type { DeviceState, SwitchBotEnv } from "./switchbot_types";

interface SwitchBotEvent {
  eventType?: string;
  context?: Record<string, unknown>;
}

const WEBHOOK_TYPES = new Set([
  "WoPresence",
  "WoContact",
  "Presence Sensor",
  "WoPlugUS",
  "WoPlugJP",
  "WoPlugEU",
]);
const UTF8_ENCODER = new TextEncoder();
const HEX_DIGITS = "0123456789abcdef";
const STATE_HEARTBEAT_MS = 15 * 60_000;

let webhookSecret = "";
let webhookTokenCache = "";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function publicWorkerUrl(env: Env): string {
  const configured = env.HOMEPANEL_PUBLIC_URL?.trim() ?? "";
  if (!configured) return "";
  try {
    const url = new URL(configured);
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function sampleTime(value: unknown): number {
  const parsed = numberValue(value);
  if (parsed === null || parsed <= 0) return Date.now();
  return parsed < 1_000_000_000_000 ? parsed * 1000 : parsed;
}

function eventDeviceType(value: string): string {
  switch (value) {
    case "WoPresence": return "Motion Sensor";
    case "WoContact": return "Contact Sensor";
    case "WoPlugJP": return "Plug Mini (JP)";
    case "WoPlugUS": return "Plug Mini (US)";
    case "WoPlugEU": return "Plug Mini (EU)";
    default: return value;
  }
}

function emptyDevice(deviceId: string, deviceType: string): DeviceState {
  return {
    deviceId,
    deviceName: deviceId,
    deviceType,
    hubDeviceId: null,
    cloudEnabled: null,
    battery: null,
    motion: null,
    openState: null,
    doorMode: null,
    brightness: null,
    power: null,
    watts: null,
    voltage: null,
    electricCurrent: null,
    onlineStatus: null,
    observedAt: 0,
    error: null,
  };
}

export async function switchBotWebhookStateStillCurrent(
  env: SwitchBotEnv,
  row: StateRow,
  serialized: string,
  now: number,
): Promise<boolean> {
  const heartbeatBefore = now - STATE_HEARTBEAT_MS;
  if (row.source !== "switchbot" || row.payload !== serialized || row.status !== "ok" ||
      row.error !== null || row.fetched_at <= heartbeatBefore) {
    return false;
  }
  const current = await env.DB.prepare(
    `SELECT 1 AS present
       FROM current_state
      WHERE source='switchbot' AND version=?1
        AND status='ok' AND error IS NULL AND fetched_at>?2`,
  ).bind(row.version, heartbeatBefore).first<{ present: number }>();
  return Boolean(current?.present);
}

export async function webhookToken(baseEnv: Env): Promise<string> {
  const secret = (baseEnv as SwitchBotEnv).SWITCHBOT_SECRET?.trim() ?? "";
  if (!secret) return "";
  if (webhookSecret === secret && webhookTokenCache) return webhookTokenCache;
  const digest = new Uint8Array(await crypto.subtle.digest(
    "SHA-256",
    UTF8_ENCODER.encode(`${secret}:homepanel-webhook`),
  ));
  let token = "";
  for (let index = 0; index < 16; index += 1) {
    const byte = digest[index]!;
    token += HEX_DIGITS.charAt(byte >>> 4) + HEX_DIGITS.charAt(byte & 15);
  }
  webhookTokenCache = token;
  webhookSecret = secret;
  return webhookTokenCache;
}

export async function switchBotWebhookUrl(baseEnv: Env): Promise<string> {
  const token = await webhookToken(baseEnv);
  const workerUrl = publicWorkerUrl(baseEnv);
  return token && workerUrl ? `${workerUrl}/v1/switchbot/webhook/${token}` : "";
}

export async function handleSwitchBotWebhook(request: Request, baseEnv: Env): Promise<Response> {
  const env = baseEnv as SwitchBotEnv;
  let event: SwitchBotEvent;
  try {
    event = await request.json() as SwitchBotEvent;
  } catch {
    return new Response("invalid json", { status: 400 });
  }

  const context = asRecord(event.context);
  const rawType = text(context.deviceType);
  if (event.eventType !== "changeReport" || !WEBHOOK_TYPES.has(rawType)) {
    return new Response(null, { status: 204 });
  }

  const deviceId = text(context.deviceMac).trim();
  if (!deviceId) return new Response("missing device", { status: 400 });

  const now = sampleTime(context.timeOfSample);
  const snapshot = await loadSwitchBotSnapshot(env);
  const previous = snapshot.state;
  const devices = [...(previous?.devices ?? [])];
  const normalizedDeviceId = deviceId.toUpperCase();
  let index = -1;
  for (let candidate = 0; candidate < devices.length; candidate += 1) {
    if (devices[candidate]!.deviceId.toUpperCase() === normalizedDeviceId) {
      index = candidate;
      break;
    }
  }
  const deviceType = eventDeviceType(rawType);
  const current = index >= 0 ? devices[index]! : emptyDevice(deviceId, deviceType);
  const detectionState = text(context.detectionState);
  const updated: DeviceState = {
    ...current,
    deviceType,
    battery: numberValue(context.battery) ?? current.battery,
    motion: detectionState === "DETECTED" ? true : detectionState === "NOT_DETECTED" ? false : current.motion,
    openState: text(context.openState) || current.openState,
    doorMode: text(context.doorMode) || current.doorMode,
    brightness: text(context.brightness) || current.brightness,
    power: text(context.powerState) || current.power,
    observedAt: now,
    error: null,
  };
  if (index >= 0) devices[index] = updated;
  else devices.push(updated);

  const exitConfirmSeconds = Math.max(30, Number(env.SWITCHBOT_EXIT_CONFIRM_SECONDS) || 60);
  const controlPlugIds = configuredIds(env.SWITCHBOT_CONTROL_PLUG_IDS);
  const next = deriveSwitchBotState(devices, previous, now, exitConfirmSeconds, controlPlugIds, {
    doorMode: updated.doorMode ?? undefined,
    detectionState: detectionState || undefined,
  });
  const serialized = JSON.stringify(next);
  if (snapshot.row && await switchBotWebhookStateStillCurrent(env, snapshot.row, serialized, now)) {
    return new Response(null, { status: 204 });
  }
  await applyAwayControls(env, previous, next);
  // myhome-backup-v1: mirror before the D1 write (see scheduler).
  await writeMyHomeSwitchBotMirror(env, next, now);
  await updateState(env, { source: "switchbot", payload: next, observedAt: now }, undefined, snapshot.row);
  return new Response(null, { status: 204 });
}

/**
 * GET /v1/switchbot/motion (job token only).
 * Minimal entrance-motion state for the tablet bridge:
 * last detection time + sensor health, never device ids.
 * One current_state row read; the bridge polls once a
 * minute, which is negligible against the D1 budget.
 */
export async function switchBotMotionState(baseEnv: Env): Promise<Response> {
  const env = baseEnv as SwitchBotEnv;
  const { state } = await loadSwitchBotSnapshot(env);
  const sensors = (state?.devices ?? []).filter(device =>
    device.deviceType === "Motion Sensor"
    || device.deviceType === "Presence Sensor");
  return json({
    ok: true,
    sensorFound: sensors.length > 0,
    sensors: sensors.map(device => ({
      deviceName: device.deviceName,
      deviceType: device.deviceType,
      hubLinked: Boolean(device.hubDeviceId),
      cloudEnabled: device.cloudEnabled,
      motion: device.motion,
      battery: device.battery,
      error: device.error,
    })),
    motion: state?.motion ?? false,
    motionReliable: state?.motionReliable ?? false,
    serviceAvailable: state?.serviceAvailable ?? false,
    lastMotionDetectedAt: state?.lastMotionDetectedAt ?? 0,
    observedAt: state?.observedAt ?? 0,
  });
}

const LOCAL_COMMANDS = {
  plug_on: { command: "turnOn", category: "plug" },
  plug_off: { command: "turnOff", category: "plug" },
  vacuum_start: { command: "start", category: "vacuum" },
  vacuum_stop: { command: "stop", category: "vacuum" },
  vacuum_dock: { command: "dock", category: "vacuum" },
} as const;

type LocalCommandAction = keyof typeof LOCAL_COMMANDS | "aircon_off";
interface ApiDevicesResponse {
  deviceList?: ApiDevice[];
  infraredRemoteList?: ApiDevice[];
}

async function commandDevices(env: SwitchBotEnv): Promise<ApiDevicesResponse> {
  const result = await switchBotApi<ApiDevicesResponse>(env, "/devices");
  return {
    deviceList: Array.isArray(result.deviceList) ? result.deviceList : [],
    infraredRemoteList: Array.isArray(result.infraredRemoteList)
      ? result.infraredRemoteList.map(remote => ({ ...remote, deviceType: remote.remoteType ?? remote.deviceType ?? "" }))
      : [],
  };
}

/** List only supported SwitchBot plugs and vacuums for the tablet scheduler. */
export async function switchBotCommandDevices(baseEnv: Env): Promise<Response> {
  try {
    const { deviceList = [], infraredRemoteList = [] } = await commandDevices(baseEnv as SwitchBotEnv);
    const devices: Array<{ deviceName: string; deviceType: string; cloudEnabled: boolean | null; kind: "device" | "remote" }> = [
      ...deviceList
        .filter(device => PLUG_TYPES.has(device.deviceType ?? "") || isVacuumType(device.deviceType ?? ""))
        .map(device => ({
          deviceName: device.deviceName ?? "",
          deviceType: device.deviceType ?? "",
          cloudEnabled: device.enableCloudService ?? null,
          kind: "device" as const,
        })),
      ...infraredRemoteList.map(device => ({
        deviceName: device.deviceName ?? "",
        deviceType: device.deviceType ?? "",
        cloudEnabled: null,
        kind: "remote" as const,
      })),
    ];
    return json({ ok: true, devices });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "device list failed" }, { status: 502 });
  }
}

/** Execute the tablet scheduler's narrow, allowlisted SwitchBot commands. */
export async function switchBotCommand(request: Request, baseEnv: Env): Promise<Response> {
  const body = asRecord(await request.json().catch(() => null));
  const action = body.action;
  if (typeof action !== "string" || (action !== "aircon_off" && action !== "away_plugs_off" && !Object.hasOwn(LOCAL_COMMANDS, action))) {
    return json({ ok: false, error: "unsupported action" }, { status: 400 });
  }
  const deviceId = typeof body.deviceId === "string" ? body.deviceId : undefined;
  const deviceName = typeof body.deviceName === "string" ? body.deviceName : undefined;
  if (action !== "aircon_off" && action !== "away_plugs_off" && !deviceId && !deviceName) return json({ ok: false, error: "deviceId or deviceName is required" }, { status: 400 });
  const env = baseEnv as SwitchBotEnv;
  let lists: ApiDevicesResponse;
  try {
    lists = await commandDevices(env);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "device list failed" }, { status: 502 });
  }
  if (action === "away_plugs_off") {
    // onlyWasher rechecks (washer was running at away time)
    // must not re-off 居室/キッチン the user turned back on.
    const targets = body.onlyWasher === true
      ? ["洗濯機"] as const
      : ["居室", "キッチン", "洗濯機"] as const;
    const results: Array<{ deviceName: string; result: string; watts?: number }> = [];
    for (const name of targets) {
      const matches = (lists.deviceList ?? []).filter(device => device.deviceName === name);
      if (matches.length === 0) {
        results.push({ deviceName: name, result: "not-found" });
        continue;
      }
      if (matches.length > 1) {
        results.push({ deviceName: name, result: "ambiguous" });
        continue;
      }
      const target = matches[0]!;
      if (!PLUG_TYPES.has(target.deviceType ?? "")) {
        results.push({ deviceName: name, result: "error" });
        continue;
      }
      let watts: number | null = null;
      if (name === "洗濯機") {
        try {
          const status = await switchBotApi<Record<string, unknown>>(env, `/devices/${encodeURIComponent(target.deviceId)}/status`);
          watts = numberValue(status.weight) ?? numberValue(status.watts);
        } catch {
          watts = null;
        }
        if (watts === null) {
          results.push({ deviceName: name, result: "skipped-unknown" });
          continue;
        }
        if (watts >= 100) {
          results.push({ deviceName: name, result: "skipped-watts", watts });
          continue;
        }
      }
      if (body.dryRun === true) {
        results.push({ deviceName: name, result: "would-off", ...(watts === null ? {} : { watts }) });
        continue;
      }
      try {
        await sendSwitchBotCommand(env, target.deviceId, "turnOff");
        results.push({ deviceName: name, result: "off", ...(watts === null ? {} : { watts }) });
      } catch {
        results.push({ deviceName: name, result: "error" });
      }
    }
    const pending = results.some(result =>
      (result.deviceName === "洗濯機" && (result.result === "skipped-watts" || result.result === "skipped-unknown"))
      || result.result === "error");
    return json({ ok: !results.some(result => result.result === "error"), action, ...(body.dryRun === true ? { dryRun: true } : {}), pending, results });
  }
  let device: ApiDevice | undefined;
  if (action === "aircon_off") {
    const remotes = lists.infraredRemoteList ?? [];
    let candidates: ApiDevice[];
    if (deviceId || deviceName) {
      candidates = remotes.filter(remote =>
        (!deviceId || remote.deviceId === deviceId) && (!deviceName || remote.deviceName === deviceName));
    } else {
      candidates = remotes.filter(remote => /air conditioner/i.test(remote.deviceType ?? ""));
      if (!candidates.length) candidates = remotes.filter(remote => (remote.deviceName ?? "").includes("エアコン"));
    }
    if (!candidates.length) return json({ ok: false, error: "air-conditioner remote not found" }, { status: 404 });
    if (candidates.length > 1) return json({ ok: false, error: "air-conditioner remote match is ambiguous" }, { status: 409 });
    device = candidates[0]!;
    const airconLike = /air conditioner/i.test(device.deviceType ?? "");
    if (!airconLike && !(device.deviceName ?? "").includes("エアコン")) {
      return json({ ok: false, error: "remote type does not look like an air conditioner" }, { status: 400 });
    }
    if (body.dryRun === true) {
      return json({ ok: true, dryRun: true, action, deviceName: device.deviceName ?? "", deviceType: device.deviceType ?? "" });
    }
    try {
      await sendSwitchBotCommand(env, device.deviceId, airconLike ? "turnOff" : "オフ", airconLike ? "command" : "customize");
      return json({ ok: true, action, deviceName: device.deviceName ?? "", deviceType: device.deviceType ?? "" });
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "command failed" }, { status: 502 });
    }
  }

  const devices = lists.deviceList ?? [];
  const matches = devices.filter(device =>
    (!deviceId || device.deviceId === deviceId) && (!deviceName || device.deviceName === deviceName));
  if (!matches.length) return json({ ok: false, error: "device not found" }, { status: 404 });
  if (matches.length > 1) return json({ ok: false, error: "device match is ambiguous" }, { status: 409 });
  device = matches[0]!;
  const spec = LOCAL_COMMANDS[action as Exclude<LocalCommandAction, "aircon_off">];
  const validType = spec.category === "plug"
    ? PLUG_TYPES.has(device.deviceType ?? "")
    : isVacuumType(device.deviceType ?? "");
  if (!validType) return json({ ok: false, error: "device type does not match action" }, { status: 400 });
  if (body.dryRun === true) {
    return json({ ok: true, dryRun: true, action, deviceName: device.deviceName ?? "", deviceType: device.deviceType ?? "" });
  }
  try {
    await sendSwitchBotCommand(env, device.deviceId, spec.command);
    return json({ ok: true, action, deviceName: device.deviceName ?? "", deviceType: device.deviceType ?? "" });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "command failed" }, { status: 502 });
  }
}

interface WebhookDetail {
  url?: string;
  deviceList?: string;
  enable?: boolean;
}

/**
 * POST /v1/switchbot/motion-webhook/register (job token
 * only). Idempotent: finds the Motion Sensor, checks the
 * existing webhook config, and only sets up / enables
 * when needed. Body { checkOnly: true } reports without
 * changing anything. The runtime poll also re-verifies
 * the webhook, so this is mainly for immediate checks
 * right after adding a hub + sensor.
 */
export async function registerMotionWebhook(
  request: Request,
  baseEnv: Env,
): Promise<Response> {
  const env = baseEnv as SwitchBotEnv;
  let checkOnly = false;
  try {
    const body = asRecord(await request.json());
    checkOnly = body?.checkOnly === true;
  } catch {
    // Empty body means register.
  }
  const url = await switchBotWebhookUrl(env);
  if (!url) {
    return json({ ok: false, error: "webhook url unavailable" },
      { status: 503 });
  }
  let devices: ApiDevice[];
  try {
    const response = await switchBotApi<{ deviceList?: ApiDevice[] }>(
      env, "/devices");
    devices = response.deviceList ?? [];
  } catch (error) {
    return json({
      ok: false,
      error: error instanceof Error
        ? error.message.slice(0, 200) : "device list failed",
    }, { status: 502 });
  }
  const sensor = devices.find(
    (device) => device.deviceType === "Motion Sensor"
      || device.deviceType === "Presence Sensor");
  const hub = devices.find(
    (device) => /hub/i.test(device.deviceType ?? ""));
  if (!sensor) {
    return json({
      ok: true,
      sensorFound: false,
      hubFound: Boolean(hub),
      webhook: "not_registered",
      note: "Motion Sensor is not in the SwitchBot account yet",
    });
  }
  const sensorInfo = {
    sensorFound: true,
    hubFound: Boolean(hub),
    deviceName: sensor.deviceName ?? "",
    deviceType: sensor.deviceType ?? "",
    cloudEnabled: sensor.enableCloudService ?? null,
    hubLinked: Boolean(sensor.hubDeviceId),
  };
  let details: WebhookDetail[] = [];
  try {
    const result = await switchBotApi<WebhookDetail[]>(
      env, "/webhook/queryWebhook", {
        method: "POST",
        body: JSON.stringify({ action: "queryDetails", urls: [url] }),
      });
    details = Array.isArray(result) ? result : [];
  } catch {
    details = [];
  }
  const current = details.find((detail) => detail.url === url);
  if (current?.enable) {
    return json({ ok: true, ...sensorInfo, webhook: "already" });
  }
  if (checkOnly) {
    return json({
      ok: true, ...sensorInfo,
      webhook: current ? "disabled" : "not_registered",
    });
  }
  try {
    if (current) {
      await switchBotApi(env, "/webhook/updateWebhook", {
        method: "POST",
        body: JSON.stringify({
          action: "updateWebhook",
          config: { url, enable: true },
        }),
      });
      return json({ ok: true, ...sensorInfo, webhook: "enabled" });
    }
    await switchBotApi(env, "/webhook/setupWebhook", {
      method: "POST",
      body: JSON.stringify({
        action: "setupWebhook", url, deviceList: "ALL",
      }),
    });
    return json({ ok: true, ...sensorInfo, webhook: "registered" });
  } catch (error) {
    return json({
      ok: false, ...sensorInfo,
      error: error instanceof Error
        ? error.message.slice(0, 200) : "webhook setup failed",
    }, { status: 502 });
  }
}
