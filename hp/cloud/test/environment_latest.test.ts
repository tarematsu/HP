import { describe, expect, it } from "vitest";
import { latestEnvironmentPoint } from "../src/environment_latest";

describe("environment latest point", () => {
  it("returns the newest bucket with values", () => {
    const payload = JSON.stringify({
      deviceId: "dev",
      bucketMinutes: 15,
      history: [
        { t: 1000, co2: 700, temperature: 22.5, humidity: 40 },
        { t: 2000, co2: 812.4, temperature: 23.25, humidity: 41.5 },
      ],
    });
    expect(latestEnvironmentPoint(payload, 2500)).toEqual({
      observedAt: 2000,
      temperature: 23.25,
      humidity: 41.5,
      co2: 812,
    });
  });

  it("skips empty trailing buckets and rejects junk", () => {
    const payload = JSON.stringify({
      history: [
        { t: 1000, co2: null, temperature: 21, humidity: null },
        { t: 2000, co2: null, temperature: null, humidity: 50 },
      ],
    });
    expect(latestEnvironmentPoint(payload, null)?.observedAt)
      .toBe(1000);
    expect(latestEnvironmentPoint("not json", null)).toBeNull();
    expect(latestEnvironmentPoint("{}", null)).toBeNull();
    expect(latestEnvironmentPoint(
      JSON.stringify({ history: [] }), null)).toBeNull();
  });
});
