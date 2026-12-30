import { describe, expect, it } from "vitest";
import { deriveSwitchBotState, failSafeSwitchBotState } from "../src/switchbot_state";
import type { DeviceState, SwitchBotState } from "../src/switchbot_types";

const NOW = 1_800_000_000_000;

function sensor(motion: boolean | null, observedAt: number): DeviceState {
  return {
    deviceId: "sensor-1", deviceName: "玄関", deviceType: "Motion Sensor",
    hubDeviceId: "hub-1", cloudEnabled: true, battery: 90, motion,
    openState: null, doorMode: null, brightness: "dim", power: null,
    watts: null, voltage: null, electricCurrent: null,
    onlineStatus: null, observedAt, error: null,
  };
}

function previous(overrides: Partial<SwitchBotState> = {}): SwitchBotState {
  return {
    provider: "SwitchBot OpenAPI v1.1", observedAt: NOW - 60_000,
    presence: "home", doorOpen: false, motion: false,
    brightness: "dim", lastActivityAt: NOW - 60_000,
    lastMotionDetectedAt: NOW - 3_600_000,
    awayCandidateAt: 0, lastPowerPollAt: NOW - 60_000,
    devices: [], controlPlugIds: [], ...overrides,
  };
}

describe("entrance motion timestamp", () => {
  it("advances on a DETECTED webhook event", () => {
    const next = deriveSwitchBotState(
      [sensor(true, NOW)], previous(), NOW, 60, [],
      { detectionState: "DETECTED" });
    expect(next.lastMotionDetectedAt).toBe(NOW);
    expect(next.motion).toBe(true);
  });

  it("advances on a freshly polled motion=true device", () => {
    const next = deriveSwitchBotState(
      [sensor(true, NOW - 5_000)], previous(), NOW, 60, []);
    expect(next.lastMotionDetectedAt).toBe(NOW - 5_000);
  });

  it("does not advance when re-deriving from stale devices", () => {
    const stale = sensor(true, NOW - 3_600_000);
    const next = deriveSwitchBotState(
      [stale], previous({ motion: true }), NOW, 60, []);
    expect(next.lastMotionDetectedAt).toBe(NOW - 3_600_000);
  });

  it("does not advance on NOT_DETECTED", () => {
    const next = deriveSwitchBotState(
      [sensor(false, NOW)], previous(), NOW, 60, [],
      { detectionState: "NOT_DETECTED" });
    expect(next.lastMotionDetectedAt).toBe(NOW - 3_600_000);
  });

  it("survives the fail-safe state", () => {
    const next = failSafeSwitchBotState(previous(), NOW, [], "down");
    expect(next.lastMotionDetectedAt).toBe(NOW - 3_600_000);
    expect(next.motionReliable).toBe(false);
  });
});
