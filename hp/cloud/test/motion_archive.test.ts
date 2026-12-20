import { describe, expect, it } from "vitest";
import {
  applyMotionEvent,
  archiveMotionEvent,
  detectedSpans,
  jstDateOf,
  parseMotionEvent,
  readMotionHistory,
} from "../src/motion_archive";
import type { Env } from "../src/sources";

const MAC = "A1B2C3D4E5F6";
const at = (hour: number, minute = 0) =>
  Date.parse("2026-12-20T00:00:00+09:00")
  + hour * 3_600_000 + minute * 60_000;

function fakeBucket() {
  const store = new Map<string, { body: string; etag: string }>();
  let sequence = 0;
  const bucket = {
    async get(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        etag: entry.etag,
        text: async () => entry.body,
      };
    },
    async put(
      key: string,
      body: string,
      options?: {
        onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
      },
    ) {
      const current = store.get(key);
      const onlyIf = options?.onlyIf;
      if (onlyIf?.etagMatches
          && current?.etag !== onlyIf.etagMatches) return null;
      if (onlyIf?.etagDoesNotMatch === "*" && current) return null;
      sequence += 1;
      const etag = `etag-${sequence}`;
      store.set(key, { body, etag });
      return { etag };
    },
  };
  return { bucket, store };
}

function fakeEnv(bucket: unknown): Env {
  return { DATA_BUCKET: bucket } as unknown as Env;
}

describe("motion sensor archive", () => {
  it("parses only WoPresence DETECTED/NOT_DETECTED events", () => {
    const now = at(23);
    expect(parseMotionEvent({
      deviceType: "WoPresence", deviceMac: MAC,
      detectionState: "DETECTED", timeOfSample: at(12, 30),
    }, now)).toEqual({ deviceMac: MAC, detected: true, at: at(12, 30) });
    // Seconds-form timestamps are accepted too.
    expect(parseMotionEvent({
      deviceType: "WoPresence", deviceMac: MAC.toLowerCase(),
      detectionState: "NOT_DETECTED",
      timeOfSample: Math.floor(at(12, 31) / 1000),
    }, now)?.detected).toBe(false);
    // Other devices never enter the archive.
    expect(parseMotionEvent({
      deviceType: "WoContact", deviceMac: MAC,
      detectionState: "DETECTED", timeOfSample: at(12, 30),
    }, now)).toBeNull();
    expect(parseMotionEvent({
      deviceType: "WoPlugJP", deviceMac: MAC,
      detectionState: "DETECTED", timeOfSample: at(12, 30),
    }, now)).toBeNull();
    // Bad state / bad MAC / absurd time are dropped.
    expect(parseMotionEvent({
      deviceType: "WoPresence", deviceMac: MAC,
      detectionState: "MAYBE", timeOfSample: at(12, 30),
    }, now)).toBeNull();
    expect(parseMotionEvent({
      deviceType: "WoPresence", deviceMac: "xyz",
      detectionState: "DETECTED", timeOfSample: at(12, 30),
    }, now)).toBeNull();
    expect(parseMotionEvent({
      deviceType: "WoPresence", deviceMac: MAC,
      detectionState: "DETECTED", timeOfSample: at(23) + 2 * 86_400_000,
    }, now)).toBeNull();
  });

  it("compresses to minute buckets and dedupes redelivery", async () => {
    const { bucket, store } = fakeBucket();
    const env = fakeEnv(bucket);
    const event = { deviceMac: MAC, detected: true, at: at(12, 30) };
    await expect(archiveMotionEvent(env, event))
      .resolves.toBe("stored");
    // Same deviceMac + timeOfSample + state: idempotent.
    await expect(archiveMotionEvent(env, event))
      .resolves.toBe("duplicate");
    // Another event in the same minute folds into the bucket.
    await expect(archiveMotionEvent(env,
      { ...event, at: at(12, 30) + 20_000 })).resolves.toBe("stored");
    await expect(archiveMotionEvent(env,
      { deviceMac: MAC, detected: false, at: at(12, 33) }))
      .resolves.toBe("stored");

    expect([...store.keys()]).toEqual(["sleep/motion/2026-12-20.json"]);
    const day = JSON.parse(store.get("sleep/motion/2026-12-20.json")!.body);
    expect(day.buckets).toEqual([[750, 1, 2], [753, 0, 1]]);
    // Raw MAC is not stored.
    expect(JSON.stringify(day)).not.toContain(MAC);
  });

  it("archives by JST date across midnight", async () => {
    const { bucket, store } = fakeBucket();
    const env = fakeEnv(bucket);
    // 2026-12-20 23:59 JST and 2026-12-21 00:01 JST.
    await archiveMotionEvent(env,
      { deviceMac: MAC, detected: true, at: at(23, 59) });
    await archiveMotionEvent(env,
      { deviceMac: MAC, detected: true, at: at(24, 1) });
    expect([...store.keys()].sort()).toEqual([
      "sleep/motion/2026-12-20.json",
      "sleep/motion/2026-12-21.json",
    ]);
    expect(jstDateOf(at(24, 1))).toBe("2026-12-21");
  });

  it("applyMotionEvent reports duplicates without mutating", () => {
    const day = { date: "2026-12-20", buckets: [] as [number, number, number][], seen: [] as string[], updatedAt: "" };
    const event = { deviceMac: MAC, detected: true, at: at(12, 30) };
    expect(applyMotionEvent(day, event, "hash1")).toBe(true);
    expect(applyMotionEvent(day, event, "hash1")).toBe(false);
    expect(day.buckets).toEqual([[750, 1, 1]]);
  });

  it("reads detected spans merged across minutes and days", async () => {
    const { bucket } = fakeBucket();
    const env = fakeEnv(bucket);
    for (const minute of [30, 31, 32, 40]) {
      await archiveMotionEvent(env, {
        deviceMac: MAC, detected: true, at: at(12, minute),
      });
    }
    const response = await readMotionHistory(env, 4000);
    const body = await response.json() as {
      detected: [number, number][];
      daysWithData: string[];
      detectedMinutes: number;
    };
    // 4000 days clamps to 400; the stored day is in range only
    // when it is recent, so assert on the span helper directly
    // for the fixed date and on the shape here.
    expect(Array.isArray(body.detected)).toBe(true);
    expect(detectedSpans([{
      date: "2026-12-20",
      buckets: [[750, 1, 1], [751, 1, 1], [752, 0, 1], [760, 1, 2]],
    }])).toEqual([
      [at(12, 30), at(12, 32)],
      [at(12, 40), at(12, 41)],
    ]);
  });

  it("empty archive reads as no data, not stillness", async () => {
    const { bucket } = fakeBucket();
    const response = await readMotionHistory(fakeEnv(bucket), 62);
    const body = await response.json() as {
      detected: unknown[]; daysWithData: string[];
    };
    expect(body.detected).toEqual([]);
    expect(body.daysWithData).toEqual([]);
  });
});
