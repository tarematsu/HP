import { describe, expect, it } from "vitest";
import { weatherLatestPayload } from "../src/weather_latest";

const PAYLOAD = JSON.stringify({
  city: "川越市",
  forecastDate: "12/20",
  startHour: 7,
  windowStartAt: "2026-12-19T22:00:00.000Z",
  hourly: {
    "7": { pop: 10, rainMm: 0, temp: 4.5, humidity: 62, icon: "100" },
    "8": { pop: 10, rainMm: 0, temp: 6.1, humidity: 58, icon: "200" },
  },
  generatedAt: "2026-12-19T22:03:00.000Z",
});

describe("weather latest payload", () => {
  it("passes the native dashboard weather state through", () => {
    expect(weatherLatestPayload(PAYLOAD, 1234, "ok")).toEqual({
      city: "川越市",
      forecastDate: "12/20",
      startHour: 7,
      windowStartAt: "2026-12-19T22:00:00.000Z",
      hourly: {
        "7": { pop: 10, rainMm: 0, temp: 4.5, humidity: 62, icon: "100" },
        "8": { pop: 10, rainMm: 0, temp: 6.1, humidity: 58, icon: "200" },
      },
      generatedAt: "2026-12-19T22:03:00.000Z",
      fetchedAt: 1234,
      status: "ok",
    });
  });

  it("rejects junk and incomplete payloads", () => {
    expect(weatherLatestPayload("not json", 1, "ok")).toBeNull();
    expect(weatherLatestPayload("{}", 1, "ok")).toBeNull();
    expect(weatherLatestPayload(
      JSON.stringify({ hourly: {} }), 1, "ok")).toBeNull();
    expect(weatherLatestPayload(JSON.stringify({
      startHour: 7,
      windowStartAt: "2026-12-19T22:00:00.000Z",
      generatedAt: "2026-12-19T22:03:00.000Z",
      hourly: [],
    }), 1, "ok")).toBeNull();
  });
});
