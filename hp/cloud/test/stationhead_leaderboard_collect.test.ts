import { describe, expect, it } from "vitest";
import {
  leaderboardRankingFromAccounts,
  shouldCollectStationheadLeaderboard,
} from "../src/stationhead_leaderboard_collect";

describe("stationhead leaderboard collect", () => {
  it("collects Monday 12:05 and 13:05 UTC only", () => {
    expect(shouldCollectStationheadLeaderboard(Date.parse("2026-12-28T12:05:00Z"))).toBe(true);
    expect(shouldCollectStationheadLeaderboard(Date.parse("2026-12-28T13:05:00Z"))).toBe(true);
    expect(shouldCollectStationheadLeaderboard(Date.parse("2026-12-28T12:17:00Z"))).toBe(false);
    expect(shouldCollectStationheadLeaderboard(Date.parse("2026-12-29T12:05:00Z"))).toBe(false);
  });

  it("ranks accounts, dedupes handles, caps at 100", () => {
    const accounts = Array.from({ length: 120 }, (_, i) => ({
      handle: `@user${i % 110}`,
      streams: 1000 - i,
      station: { days: 3 },
    }));
    const ranking = leaderboardRankingFromAccounts(accounts);
    expect(ranking).toHaveLength(100);
    expect(ranking[0]).toEqual({ rank: 1, username: "user0", streams: 1000, days: 3 });
    expect(new Set(ranking.map(r => r.username)).size).toBe(100);
  });

  it("tolerates malformed accounts", () => {
    expect(leaderboardRankingFromAccounts(null)).toEqual([]);
    expect(leaderboardRankingFromAccounts([null, {}, { handle: "bad handle!" }])).toEqual([]);
  });
});
