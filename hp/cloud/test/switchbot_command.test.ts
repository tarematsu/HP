import { afterEach, describe, expect, it, vi } from "vitest";
import { switchBotCommand, switchBotCommandDevices } from "../src/switchbot";
import type { SwitchBotEnv } from "../src/switchbot_types";

const env = { SWITCHBOT_TOKEN: "token", SWITCHBOT_SECRET: "secret" } as SwitchBotEnv;

function mockApi(deviceType = "Plug Mini (JP)", infraredRemoteList: Array<Record<string, unknown>> = []) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = url.endsWith("/devices") ? {
      statusCode: 100,
      body: {
        deviceList: [
          { deviceId: "plug-123", deviceName: "Desk Plug", deviceType, enableCloudService: true },
          ...(deviceType === "none" ? [{ deviceId: "plug-ac", deviceName: "エアコン", deviceType: "Plug Mini (JP)", enableCloudService: true }] : []),
        ],
        ...(infraredRemoteList.length ? { infraredRemoteList } : {}),
      },
    } : { statusCode: 100, body: {}, message: "success" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function request(body: unknown) {
  return new Request("https://example.test/v1/switchbot/command", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function mockAwayApi(watts?: number) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const deviceList = ["居室", "キッチン", "洗濯機"].map((deviceName, index) => ({
      deviceId: `plug-${index}`, deviceName, deviceType: "Plug Mini (JP)", enableCloudService: true,
    }));
    let body: Record<string, unknown>;
    if (url.endsWith("/devices")) {
      body = { statusCode: 100, body: { deviceList } };
    } else if (url.endsWith("/status")) {
      body = { statusCode: 100, body: watts === undefined ? {} : { weight: watts } };
    } else {
      body = { statusCode: 100, body: {}, message: "success" };
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("SwitchBot tablet commands", () => {
  it("keeps the washing machine on at 100W or more", async () => {
    const fetchMock = mockAwayApi(100);
    const response = await switchBotCommand(request({ action: "away_plugs_off" }), env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, action: "away_plugs_off", pending: true, results: [
      { deviceName: "居室", result: "off" }, { deviceName: "キッチン", result: "off" },
      { deviceName: "洗濯機", result: "skipped-watts", watts: 100 },
    ] });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("/commands"))).toHaveLength(2);
  });

  it("turns off all three plugs when the washing machine is at 5W", async () => {
    const fetchMock = mockAwayApi(5);
    const response = await switchBotCommand(request({ action: "away_plugs_off" }), env);
    await expect(response.json()).resolves.toEqual({ ok: true, action: "away_plugs_off", pending: false, results: [
      { deviceName: "居室", result: "off" }, { deviceName: "キッチン", result: "off" },
      { deviceName: "洗濯機", result: "off", watts: 5 },
    ] });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("/commands"))).toHaveLength(3);
  });

  it("turns off the washing machine at 50W", async () => {
    const fetchMock = mockAwayApi(50);
    const response = await switchBotCommand(request({ action: "away_plugs_off" }), env);
    await expect(response.json()).resolves.toEqual({ ok: true, action: "away_plugs_off", pending: false, results: [
      { deviceName: "居室", result: "off" }, { deviceName: "キッチン", result: "off" },
      { deviceName: "洗濯機", result: "off", watts: 50 },
    ] });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("/commands"))).toHaveLength(3);
  });

  it("fails safe when the washing machine power is unknown", async () => {
    const fetchMock = mockAwayApi();
    const response = await switchBotCommand(request({ action: "away_plugs_off" }), env);
    await expect(response.json()).resolves.toEqual({ ok: true, action: "away_plugs_off", pending: true, results: [
      { deviceName: "居室", result: "off" }, { deviceName: "キッチン", result: "off" },
      { deviceName: "洗濯機", result: "skipped-unknown" },
    ] });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("/commands"))).toHaveLength(2);
  });

  it("dry runs away plug resolution without sending commands", async () => {
    const fetchMock = mockAwayApi(100);
    const response = await switchBotCommand(request({ action: "away_plugs_off", dryRun: true }), env);
    await expect(response.json()).resolves.toEqual({ ok: true, action: "away_plugs_off", dryRun: true, pending: true, results: [
      { deviceName: "居室", result: "would-off" }, { deviceName: "キッチン", result: "would-off" },
      { deviceName: "洗濯機", result: "skipped-watts", watts: 100 },
    ] });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).includes("/commands"))).toHaveLength(0);
  });

  it("rejects actions outside the allowlist", async () => {
    const response = await switchBotCommand(request({ action: "press", deviceName: "Desk Plug" }), env);
    expect(response.status).toBe(400);
  });

  it("rejects a device type that does not match the action", async () => {
    mockApi("K10+ Robot Vacuum");
    const response = await switchBotCommand(request({ action: "plug_on", deviceName: "Desk Plug" }), env);
    expect(response.status).toBe(400);
  });

  it("dry run resolves the device without sending a command", async () => {
    const fetchMock = mockApi();
    const response = await switchBotCommand(request({ action: "plug_on", deviceName: "Desk Plug", dryRun: true }), env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true, dryRun: true, action: "plug_on", deviceName: "Desk Plug", deviceType: "Plug Mini (JP)",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/devices");
  });

  it("resolves by exact name and sends the mapped command", async () => {
    const fetchMock = mockApi();
    const response = await switchBotCommand(request({ action: "plug_on", deviceName: "Desk Plug" }), env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true, action: "plug_on", deviceName: "Desk Plug", deviceType: "Plug Mini (JP)",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/devices/plug-123/commands");
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
      command: "turnOn", parameter: "default", commandType: "command",
    });
  });

  it("resolves one air-conditioner remote without a name and sends turnOff", async () => {
    const fetchMock = mockApi("none", [{ deviceId: "remote-ac", deviceName: "Living AC", remoteType: "Air Conditioner", hubDeviceId: "hub-1" }]);
    const response = await switchBotCommand(request({ action: "aircon_off" }), env);
    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ command: "turnOff", parameter: "default", commandType: "command" });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/devices/remote-ac/commands");
  });

  it("does not select an aircon-named plug", async () => {
    const fetchMock = mockApi("none", []);
    const response = await switchBotCommand(request({ action: "aircon_off" }), env);
    expect(response.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("dry runs aircon resolution without sending", async () => {
    const fetchMock = mockApi("none", [{ deviceId: "remote-ac", deviceName: "Living AC", remoteType: "Air Conditioner" }]);
    const response = await switchBotCommand(request({ action: "aircon_off", dryRun: true }), env);
    await expect(response.json()).resolves.toEqual({ ok: true, dryRun: true, action: "aircon_off", deviceName: "Living AC", deviceType: "Air Conditioner" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects ambiguous air-conditioner remotes", async () => {
    mockApi("none", [
      { deviceId: "remote-a", deviceName: "AC A", remoteType: "Air Conditioner" },
      { deviceId: "remote-b", deviceName: "AC B", remoteType: "DIY Air Conditioner" },
    ]);
    const response = await switchBotCommand(request({ action: "aircon_off" }), env);
    expect(response.status).toBe(409);
  });

  it("uses the custom Off button for a named Others remote", async () => {
    const fetchMock = mockApi("none", [{ deviceId: "remote-other", deviceName: "エアコン リモコン", remoteType: "Others" }]);
    const response = await switchBotCommand(request({ action: "aircon_off" }), env);
    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ command: "オフ", parameter: "default", commandType: "customize" });
  });

  it("lists infrared remotes without exposing ids", async () => {
    mockApi("none", [{ deviceId: "remote-ac", deviceName: "Living AC", remoteType: "Air Conditioner", hubDeviceId: "hub-1" }]);
    const response = await switchBotCommandDevices(env as never);
    await expect(response.json()).resolves.toEqual({ ok: true, devices: [
      { deviceName: "エアコン", deviceType: "Plug Mini (JP)", cloudEnabled: true, kind: "device" },
      { deviceName: "Living AC", deviceType: "Air Conditioner", cloudEnabled: null, kind: "remote" },
    ] });
  });
});
