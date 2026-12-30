import { describe, expect, it } from "vitest";
import { normalizeSample } from "../src/telemetry_compact";

const NOW = 1_800_000_000_000;

function sample(fields: Record<string, unknown> = {}) {
  return normalizeSample({
    sequence: 1,
    observedAt: NOW,
    temperature: 25,
    humidity: 40,
    ...fields,
  }, NOW);
}

describe("compact telemetry UD-CO2S correction", () => {
  it("corrects raw temperature and humidity while preserving absolute humidity", () => {
    const normalized = sample();
    expect(normalized?.temperatureCorrected).toBe(20.5);
    expect(normalized?.humidityCorrected).toBeCloseTo(51.7, 0);
  });

  it("leaves values unchanged when corrections were sent by the native path", () => {
    const normalized = sample({ temperatureCorrected: 19.25, humidityCorrected: 55.4 });
    expect(normalized?.temperatureCorrected).toBe(19.25);
    expect(normalized?.humidityCorrected).toBe(55.4);
  });

  it("corrects temperature alone and does not invent humidity without source temperature", () => {
    const temperatureOnly = sample({ humidity: null });
    expect(temperatureOnly?.temperatureCorrected).toBe(20.5);
    expect(temperatureOnly?.humidityCorrected).toBeUndefined();

    const humidityOnly = sample({ temperature: null });
    expect(humidityOnly?.temperatureCorrected).toBeUndefined();
    expect(humidityOnly?.humidityCorrected).toBeUndefined();
  });
});
