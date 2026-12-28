import { describe, expect, it } from "vitest";
import {
  environmentArchiveKey,
  mergeR2EnvironmentTelemetry,
} from "../src/environment_r2";
import type { Env } from "../src/sources";
import type { TelemetrySample } from "../src/telemetry_bucket";

interface StoredObject {
  body: string;
  etag: string;
}

function fakeBucket() {
  const objects = new Map<string, StoredObject>();
  let counter = 0;
  const bucket = {
    async get(key: string) {
      const found = objects.get(key);
      if (!found) return null;
      return {
        etag: found.etag,
        json: async () => JSON.parse(found.body),
      };
    },
    async put(key: string, body: string, options?: {
      onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
    }) {
      const existing = objects.get(key);
      if (options?.onlyIf?.etagMatches !== undefined
        && existing?.etag !== options.onlyIf.etagMatches) return null;
      if (options?.onlyIf?.etagDoesNotMatch === "*" && existing) return null;
      counter += 1;
      const etag = `etag-${counter}`;
      objects.set(key, { body, etag });
      return { etag };
    },
  };
  return { bucket, objects };
}

function sample(sequence: number, observedAt: number, co2: number): TelemetrySample {
  return { sequence, observedAt, co2, temperature: 20, humidity: 50 };
}

const JST = 9 * 60 * 60_000;
// 2026-12-19 23:45 JST and 2026-12-20 00:15 JST.
const BEFORE_MIDNIGHT = Date.UTC(2026, 11, 19, 23, 45) - JST;
const AFTER_MIDNIGHT = Date.UTC(2026, 11, 20, 0, 15) - JST;

describe("environment archive", () => {
  it("keys archive objects by JST date", () => {
    expect(environmentArchiveKey("dev", BEFORE_MIDNIGHT))
      .toBe("environment/v2/archive/dev/2026-12-19.json");
    expect(environmentArchiveKey("dev", AFTER_MIDNIGHT))
      .toBe("environment/v2/archive/dev/2026-12-20.json");
  });

  it("archives each day indefinitely while latest stays a 24h window", async () => {
    const { bucket, objects } = fakeBucket();
    const env = { DATA_BUCKET: bucket, DB: {} } as unknown as Env;

    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(1, BEFORE_MIDNIGHT, 800),
      sample(2, AFTER_MIDNIGHT, 900),
    ], AFTER_MIDNIGHT + 60_000);

    const day19 = JSON.parse(
      objects.get("environment/v2/archive/dev/2026-12-19.json")!.body,
    ) as { date: string; history: Array<{ co2: number }> };
    expect(day19.date).toBe("2026-12-19");
    expect(day19.history).toEqual([
      { t: BEFORE_MIDNIGHT, co2: 800, temperature: 20, humidity: 50 },
    ]);
    const day20 = JSON.parse(
      objects.get("environment/v2/archive/dev/2026-12-20.json")!.body,
    ) as { history: Array<{ co2: number }> };
    expect(day20.history).toHaveLength(1);

    // A merge three days later drops the old buckets from
    // latest.json but must not touch the archived days.
    const later = AFTER_MIDNIGHT + 3 * 24 * 60 * 60_000;
    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(3, later, 700),
    ], later + 60_000);

    const latest = JSON.parse(objects.get("environment/v2/latest.json")!.body) as {
      row: { payload: string };
    };
    const payload = JSON.parse(latest.row.payload) as {
      history: Array<{ t: number }>;
    };
    expect(payload.history).toEqual([
      { t: later, co2: 700, temperature: 20, humidity: 50 },
    ]);
    expect(objects.has("environment/v2/archive/dev/2026-12-19.json")).toBe(true);
    expect(objects.has("environment/v2/archive/dev/2026-12-20.json")).toBe(true);
    const archived19 = JSON.parse(
      objects.get("environment/v2/archive/dev/2026-12-19.json")!.body,
    ) as { history: unknown[] };
    expect(archived19.history).toHaveLength(1);
  });

  it("does not shrink yesterday's archive as the window slides", async () => {
    const { bucket, objects } = fakeBucket();
    const env = { DATA_BUCKET: bucket, DB: {} } as unknown as Env;
    const morning = Date.UTC(2026, 11, 19, 9, 0) - JST;
    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(1, morning, 800),
      sample(2, BEFORE_MIDNIGHT, 850),
    ], BEFORE_MIDNIGHT + 60_000);
    // Next evening: morning bucket left the 24h window;
    // the archive rewrite must keep it (3-day graph).
    const nextEvening = Date.UTC(2026, 11, 20, 21, 0) - JST;
    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(3, nextEvening, 700),
    ], nextEvening + 60_000);
    const archived = JSON.parse(
      objects.get("environment/v2/archive/dev/2026-12-19.json")!.body,
    ) as { history: Array<{ co2: number }> };
    expect(archived.history.map(point => point.co2)).toEqual([800, 850]);
  });

  it("re-archives on a retried batch without duplicating aggregates", async () => {
    const { bucket, objects } = fakeBucket();
    const env = { DATA_BUCKET: bucket, DB: {} } as unknown as Env;
    const batch = [sample(1, BEFORE_MIDNIGHT, 800)];

    await mergeR2EnvironmentTelemetry(env, "dev", batch, BEFORE_MIDNIGHT + 60_000);
    objects.delete("environment/v2/archive/dev/2026-12-19.json");
    const retried = await mergeR2EnvironmentTelemetry(
      env, "dev", batch, BEFORE_MIDNIGHT + 120_000,
    );

    expect(retried.accepted).toBe(0);
    const archived = JSON.parse(
      objects.get("environment/v2/archive/dev/2026-12-19.json")!.body,
    ) as { history: Array<{ co2: number }> };
    expect(archived.history).toEqual([
      { t: BEFORE_MIDNIGHT, co2: 800, temperature: 20, humidity: 50 },
    ]);
  });
});

describe("environment history read", () => {
  it("merges archive days with the rolling window", async () => {
    const { readR2EnvironmentHistory } = await import(
      "../src/environment_r2");
    const { bucket } = fakeBucket();
    const env = { DATA_BUCKET: bucket, DB: {} } as unknown as Env;
    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(1, BEFORE_MIDNIGHT, 800),
      sample(2, AFTER_MIDNIGHT, 900),
    ], AFTER_MIDNIGHT + 60_000);
    // Three days later only the newest sample stays in the
    // rolling window; the archive still serves the old day.
    const later = AFTER_MIDNIGHT + 3 * 24 * 60 * 60_000;
    await mergeR2EnvironmentTelemetry(env, "dev", [
      sample(3, later, 700),
    ], later + 60_000);
    const history = await readR2EnvironmentHistory(env, 14, later + 60_000);
    expect(history?.map(point => point.co2)).toEqual([800, 900, 700]);
    const oneDay = await readR2EnvironmentHistory(env, 1, later + 60_000);
    expect(oneDay?.map(point => point.co2)).toEqual([700]);
  });
});
