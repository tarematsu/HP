import { afterEach, describe, expect, it, vi } from "vitest";
import { applyWasherAutoOff, WASHER_AUTO_OFF_MS } from "../src/switchbot_state";
import type { DeviceState, SwitchBotEnv, SwitchBotState } from "../src/switchbot_types";

const NOW = 1_800_000_000_000;

function plug(name: string, watts: number | null, power = "on"): DeviceState {
  return {
    deviceId: `id-${name}`, deviceName: name, deviceType: "Plug Mini (JP)",
    hubDeviceId: null, cloudEnabled: true, battery: null, motion: null,
    openState: null, doorMode: null, brightness: null, power, watts,
    voltage: null, electricCurrent: null, onlineStatus: null,
    observedAt: NOW, error: null,
  };
}

function state(devices: DeviceState[], overrides: Partial<SwitchBotState> = {}): SwitchBotState {
  return {
    provider: "SwitchBot OpenAPI v1.1", observedAt: NOW, presence: "home",
    doorOpen: false, motion: false, brightness: "bright", lastActivityAt: NOW,
    awayCandidateAt: 0, lastPowerPollAt: NOW - 5 * 60_000, devices,
    controlPlugIds: [], washerHighSince: 0, washerAutoOffAt: 0, ...overrides,
  };
}

const env = { SWITCHBOT_TOKEN: "t", SWITCHBOT_SECRET: "s" } as SwitchBotEnv;

function stubFetch() {
  const fetchMock = vi.fn().mockResolvedValue(new Response(
    JSON.stringify({ statusCode: 100, body: {}, message: "success" }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  ));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("washer auto-off", () => {
  it("starts timer above 10W without turning off", async () => {
    const fetchMock = stubFetch();
    const next = state([plug("洗濯機", 300), plug("キッチン", 500)]);
    await applyWasherAutoOff(env, state([]), next, NOW);
    expect(next.washerHighSince).toBe(NOW);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resets timer at or below 10W", async () => {
    stubFetch();
    const previous = state([], { washerHighSince: NOW - 60_000 });
    const next = state([plug("洗濯機", 10)]);
    await applyWasherAutoOff(env, previous, next, NOW);
    expect(next.washerHighSince).toBe(0);
  });

  it("turns only the washer plug off after 3h continuous", async () => {
    const fetchMock = stubFetch();
    const previous = state([], { washerHighSince: NOW - WASHER_AUTO_OFF_MS });
    const washer = plug("洗濯機", 250);
    const next = state([washer, plug("キッチン", 500)]);
    await applyWasherAutoOff(env, previous, next, NOW);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(encodeURIComponent("id-洗濯機"));
    expect(next.washerHighSince).toBe(0);
    expect(next.washerAutoOffAt).toBe(NOW);
    expect(washer.power).toBe("off");
  });

  it("restarts timer after a long poll gap instead of turning off", async () => {
    const fetchMock = stubFetch();
    const previous = state([], {
      washerHighSince: NOW - WASHER_AUTO_OFF_MS,
      lastPowerPollAt: NOW - 60 * 60_000,
    });
    const next = state([plug("洗濯機", 250)]);
    await applyWasherAutoOff(env, previous, next, NOW);
    expect(next.washerHighSince).toBe(NOW);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing when washer plug is absent or already off", async () => {
    const fetchMock = stubFetch();
    const previous = state([], { washerHighSince: NOW - WASHER_AUTO_OFF_MS });
    const next = state([plug("洗濯機", 250, "off"), plug("エアコン", 900)]);
    await applyWasherAutoOff(env, previous, next, NOW);
    expect(next.washerHighSince).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
