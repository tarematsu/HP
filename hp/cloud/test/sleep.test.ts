import { describe, expect, it } from "vitest";
import {
  mergeAppIntervals,
  mergeScreenIntervals,
  mergeSleepDays,
  parseSleepDay,
  type SleepDay,
} from "../src/sleep";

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

  it("merges app intervals per package only", () => {
    expect(mergeAppIntervals(
      [[1000, 5000, "com.google.android.youtube"],
       [2000, 3000, "com.android.chrome"]],
      [[4000, 6000, "com.google.android.youtube"],
       [7000, 6000, "com.android.chrome"]])).toEqual(
      [[1000, 6000, "com.google.android.youtube"],
       [2000, 3000, "com.android.chrome"]]);
  });
});
