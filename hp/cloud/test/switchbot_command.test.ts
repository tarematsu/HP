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

afterEach(() => vi.unstubAllGlobals());

describe("SwitchBot tablet commands", () => {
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
