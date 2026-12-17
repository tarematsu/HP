import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedRadarBundleResponse } from "../src/radar_bundle_cache";
import type { Env } from "../src/sources";

const baseTime = "20260723003000";

type PutOptions = {
  customMetadata: { baseTime: string; records: string };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("radar bundle runtime optimization", () => {
  it("serves a matching R2 bundle before the D1 fallback path", async () => {
    const cacheMatch = vi.fn(async (_request: Request) => undefined);
    const cachePut = vi.fn(async (_request: Request, _response: Response) => undefined);
    vi.stubGlobal("caches", { default: { match: cacheMatch, put: cachePut } });

    const bodyBytes = new Uint8Array([1, 2, 3, 4]);
    const get = vi.fn(async (_key: string) => ({
      body: new Response(bodyBytes).body!,
      size: bodyBytes.length,
      customMetadata: { baseTime, records: "2" },
    }));
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        pending.push(promise);
      },
    } as ExecutionContext;
    const env = { DATA_BUCKET: { get } } as unknown as Env;

    const response = await cachedRadarBundleResponse(
      new Request(`https://example.test/v1/radar/bundle/${baseTime}.hpb`),
      env,
      ctx,
    );

    expect(response?.status).toBe(200);
    expect(response?.headers.get("X-HomePanel-Radar-Records")).toBe("2");
    expect(new Uint8Array(await response!.arrayBuffer())).toEqual(bodyBytes);
    await Promise.all(pending);
    expect(cacheMatch).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("radar-bundles/v1/latest.hpb");
    expect(cachePut).toHaveBeenCalledTimes(1);
  });
});
