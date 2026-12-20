import { describe, expect, it } from "vitest";
import {
  applySleepCorrections,
  mergeAppIntervals,
  mergeScreenIntervals,
  mergeSleepCorrections,
  mergeSleepDays,
  parseSleepCorrection,
  parseSleepDay,
  receiveSleep,
  receiveSleepScreen,
  sleepErrorStats,
  type SleepCorrection,
  type SleepDay,
} from "../src/sleep";
import type { Env } from "../src/sources";

const day = (date: string, sleepStartH: number): SleepDay => {
  const base = Date.parse(`${date}T00:00:00+09:00`);
  return {
    date,
    found: true,
    inBedStart: base + 12.5 * 3_600_000,
    inBedEnd: base + 20.25 * 3_600_000,
    sleepStart: base + sleepStartH * 3_600_000,
    sleepEnd: base + 19.5 * 3_600_000,
    ventMinutes: 0,
    confidence: "中",
    provisional: false,
    note: "",
    corrected: false,
  };
};

const correction = (
  date: string,
  sleepStartH: number,
  updatedAt: number,
  confirmed = false,
): SleepCorrection => {
  const base = Date.parse(`${date}T00:00:00+09:00`);
  return {
    date,
    confirmed,
    inBedStart: base + 12.5 * 3_600_000,
    inBedEnd: base + 20.25 * 3_600_000,
    sleepStart: base + sleepStartH * 3_600_000,
    sleepEnd: base + 19.5 * 3_600_000,
    judgedSleepStart: base + 13 * 3_600_000,
    judgedSleepEnd: base + 20 * 3_600_000,
    updatedAt,
  };
};

describe("sleep judgments", () => {
  it("revises past days when more data arrives", () => {
    const merged = mergeSleepDays(
      [day("2026-12-19", 13), day("2026-12-20", 14)],
      [day("2026-12-19", 14)]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.sleepStart)
      .toBe(day("2026-12-19", 14).sleepStart);
  });

  it("rejects impossible spans", () => {
    const base = Date.parse("2026-12-19T00:00:00+09:00");
    expect(parseSleepDay({
      date: "2026-12-19", found: true,
      in_bed_start: base, in_bed_end: base + 3_600_000,
      sleep_start: base - 3_600_000,
      sleep_end: base + 3_600_000,
    })).toBeNull();
    expect(parseSleepDay({
      date: "2026-02-31", found: false,
    })).toBeNull();
    expect(parseSleepDay({
      date: "2026-12-19", found: false,
    })?.found).toBe(false);
  });

  it("merges overlapping screen intervals", () => {
    expect(mergeScreenIntervals(
      [[1000, 2000], [5000, 6000]],
      [[1500, 3000], [9000, 8000]])).toEqual(
      [[1000, 3000], [5000, 6000]]);
  });

  it("merges app intervals per category only", () => {
    expect(mergeAppIntervals(
      [[1000, 5000, "video"], [2000, 3000, "browser"]],
      [[4000, 6000, "video"], [7000, 6000, "browser"]]))
      .toEqual([[1000, 6000, "video"], [2000, 3000, "browser"]]);
  });
});

describe("sleep corrections (ground truth)", () => {
  it("only a newer correction replaces an older one", () => {
    const merged = mergeSleepCorrections(
      [correction("2026-12-19", 14, 2000)],
      [correction("2026-12-19", 13.5, 1000)]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.sleepStart)
      .toBe(correction("2026-12-19", 14, 2000).sleepStart);
    const newer = mergeSleepCorrections(merged,
      [correction("2026-12-19", 13.5, 3000)]);
    expect(newer[0]?.sleepStart)
      .toBe(correction("2026-12-19", 13.5, 3000).sleepStart);
  });

  it("corrections win over re-judgment and add missed days",
    () => {
      const days = applySleepCorrections(
        [day("2026-12-19", 13)],
        [correction("2026-12-19", 14, 1000),
         correction("2026-12-18", 13.5, 1000, true)]);
      expect(days).toHaveLength(2);
      const fixed = days.find((d) => d.date === "2026-12-19");
      expect(fixed?.sleepStart)
        .toBe(correction("2026-12-19", 14, 1000).sleepStart);
      expect(fixed?.corrected).toBe(true);
      expect(fixed?.confidence).toBe("高");
      expect(days.find((d) => d.date === "2026-12-18")?.note)
        .toBe("本人確認済み");
    });

  it("rejects impossible or future-frozen corrections", () => {
    const now = Date.parse("2026-12-20T23:00:00+09:00");
    const good = correction("2026-12-19", 14, now);
    expect(parseSleepCorrection(good, now)?.date)
      .toBe("2026-12-19");
    expect(parseSleepCorrection(
      { ...good, sleepEnd: good.sleepStart }, now)).toBeNull();
    expect(parseSleepCorrection(
      { ...good, updatedAt: now + 2 * 86_400_000 }, now))
      .toBeNull();
    expect(parseSleepCorrection(
      { ...good, date: "2026-02-31" }, now)).toBeNull();
  });

  it("aggregates start/end mean absolute error", () => {
    // Judged 13:00-20:00; corrected starts 14:00 / 13:30
    // (errors 60 / 30) and both end 19:30 (error 30 each).
    const stats = sleepErrorStats([
      correction("2026-12-19", 14, 1000),
      correction("2026-12-18", 13.5, 1000),
      { ...correction("2026-12-17", 14, 1000),
        judgedSleepStart: 0, judgedSleepEnd: 0 },
    ]);
    expect(stats).toEqual({
      count: 2, startMaeMinutes: 45, endMaeMinutes: 30,
    });
    expect(sleepErrorStats([]).count).toBe(0);
  });

  it("judgment POST cannot overwrite a corrected day",
    async () => {
      const store = new Map<string, string>();
      const fixed = correction("2026-12-19", 14,
        Date.now() - 1000);
      store.set("sleep/screen.json", JSON.stringify({
        intervals: [], touch: [], strong: [], xxx: [],
        apps: [], corrections: [fixed], meta: null,
        updatedAt: "",
      }));
      const env = {
        DATA_BUCKET: {
          get: async (key: string) => store.has(key)
            ? { text: async () => store.get(key) } : null,
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      const base = Date.parse("2026-12-19T00:00:00+09:00");
      const response = await receiveSleep(new Request(
        "https://example.test/v1/sleep", {
          method: "POST",
          body: JSON.stringify({
            updated_at: new Date().toISOString(),
            days: [{
              date: "2026-12-19", found: true,
              in_bed_start: base + 12.5 * 3_600_000,
              in_bed_end: base + 20.25 * 3_600_000,
              sleep_start: base + 13 * 3_600_000,
              sleep_end: base + 20 * 3_600_000,
              vent_minutes: 15, confidence: "中",
              provisional: false, note: "",
            }],
          }),
        }), env);
      expect(response.status).toBe(200);
      const saved = JSON.parse(
        store.get("sleep/latest.json") ?? "{}");
      expect(saved.days[0].sleepStart).toBe(fixed.sleepStart);
      expect(saved.days[0].corrected).toBe(true);
      expect(saved.days[0].ventMinutes).toBe(15);
    });

  it("screen POST merges corrections and keeps newer meta",
    async () => {
      const store = new Map<string, string>();
      const env = {
        DATA_BUCKET: {
          get: async (key: string) => store.has(key)
            ? { text: async () => store.get(key) } : null,
          put: async (key: string, value: string) => {
            store.set(key, value);
          },
        },
      } as unknown as Env;
      const now = Date.now();
      const post = (body: unknown) => receiveSleepScreen(
        new Request("https://example.test/v1/sleep/screen", {
          method: "POST", body: JSON.stringify(body),
        }), env);
      await post({
        intervals: [[now - 7200_000, now - 3600_000]],
        strong: [[now - 7000_000, now - 6900_000]],
        apps: [[now - 7200_000, now - 3600_000, "video"]],
        corrections: [correction("2026-12-19", 14, now)],
        meta: { usageAccess: true, appIntervals: 3,
          generatedAt: now },
      });
      // A stale payload must not undo the correction or meta.
      await post({
        corrections: [correction("2026-12-19", 13, now - 5000)],
        meta: { usageAccess: false, appIntervals: 0,
          generatedAt: now - 5000 },
      });
      const saved = JSON.parse(
        store.get("sleep/screen.json") ?? "{}");
      expect(saved.corrections).toHaveLength(1);
      expect(saved.corrections[0].sleepStart)
        .toBe(correction("2026-12-19", 14, now).sleepStart);
      expect(saved.meta.usageAccess).toBe(true);
      expect(saved.strong).toHaveLength(1);
      expect(saved.apps[0][2]).toBe("video");
      expect(saved.intervals).toHaveLength(1);
    });
});
