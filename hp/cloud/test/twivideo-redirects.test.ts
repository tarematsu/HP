import { describe, expect, it, vi } from "vitest";
import { resolveTwivideoApiRedirectEntries, resolveTwivideoApiRedirects } from "../src/twivideo_redirects.js";

describe("TwiVideo API redirect resolver", () => {
  it("follows API redirects and records the final Twitter video URL without downloading the file", async () => {
    const apiUrl = "https://twivideo.net/api/video.php?id=4460434";
    const finalUrl = "https://video.twimg.com/ext_tw_video/4460434/pu/vid/1280x720/clip.mp4?tag=12";
    const cancel = vi.fn();
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
      expect(options?.method).toBe("GET");
      expect(options?.redirect).toBe("follow");
      expect(new Headers(options?.headers).get("range")).toBe("bytes=0-0");
      return {
        url: finalUrl,
        body: { cancel },
      } as unknown as Response;
    });

    await expect(resolveTwivideoApiRedirects([apiUrl, apiUrl], fetchImpl))
      .resolves.toEqual([finalUrl]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("rejects non-TwiVideo API URLs and non-video redirect destinations", async () => {
    const fetchImpl = vi.fn(async () => ({
      url: "https://example.com/not-a-video",
      body: { cancel: vi.fn() },
    } as unknown as Response));
    const result = await resolveTwivideoApiRedirects([
      "https://evil.example/api/video.php?id=4460434",
      "http://twivideo.net/api/video.php?id=4460434",
      "https://twivideo.net/api/video.php?id=4460434",
    ], fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toEqual([]);
  });
});

  it("retains the native API URL to final media URL mapping for metadata handoff", async () => {
    const apiUrl = "https://twivideo.net/api/video.php?id=4460434";
    const finalUrl = "https://video.twimg.com/ext_tw_video/4460434/pu/vid/1280x720/clip.mp4?tag=12";
    const entries = await resolveTwivideoApiRedirectEntries([apiUrl], async () => ({
      url: finalUrl,
      body: { cancel: vi.fn() },
    } as unknown as Response));
    expect(entries).toEqual([{ apiUrl, mediaUrl: finalUrl }]);
  });
