import { describe, expect, it, vi } from "vitest";
import { proxyRadarTile, signedRadarTilePath } from "../src/radar_tile";
import type { Env } from "../src/sources";

const testEnv = { UPDATE_SIGNING_SECRET: 'test-value' } as Env;
const pathname = "/v1/radar/tile/jma/20260711000000/20260711000500/10/900/400.png";

describe("radar tile signatures", () => {
  it("accepts an unmodified signed tile URL", async () => {
    const signed = await signedRadarTilePath(testEnv, pathname);
    const fetchMock = vi.fn(async () => new Response("png", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const response = await proxyRadarTile(
        new Request(`https://homepanel.test${signed}`), testEnv,
      );
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects unsigned, tampered, and expired tile URLs", async () => {
    const signed = await signedRadarTilePath(testEnv, pathname);
    const expired = await signedRadarTilePath(
      testEnv, pathname, Math.floor(Date.now() / 1000) - 1,
    );
    for (const path of [pathname, signed.replace("/900/", "/901/"), expired]) {
      const response = await proxyRadarTile(
        new Request(`https://homepanel.test${path}`), testEnv,
      );
      expect(response.status).toBe(403);
    }
  });
});
