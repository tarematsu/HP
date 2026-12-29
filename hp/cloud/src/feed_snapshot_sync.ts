import { authorizedAssetsWrite } from "./auth";
import { json } from "./http";
import type { Env } from "./sources";

// lan-sync-v1: job-token-only read of one category feed
// snapshot (R2, verbatim) so the tablet bridge can cache
// it and serve the XXX feed over the home LAN. The
// phone never calls this; outside home it keeps using
// the existing player route. No D1 access.
export const FEED_SNAPSHOT_SYNC_CATEGORIES = [
  "vertical", "horizontal", "vertical-past",
  "horizontal-past", "anime",
] as const;

export async function readFeedSnapshotSync(
  request: Request, env: Env,
): Promise<Response> {
  if (!authorizedAssetsWrite(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  const category = new URL(request.url).searchParams
    .get("category") ?? "";
  if (!(FEED_SNAPSHOT_SYNC_CATEGORIES as readonly string[])
      .includes(category)) {
    return json({ error: "bad category" }, { status: 400 });
  }
  if (!env.DATA_BUCKET) {
    return json({ error: "unavailable" }, { status: 503 });
  }
  const object = await env.DATA_BUCKET.get(
    `video/active-playback/v1-${category}.json`);
  if (!object) {
    return json({ error: "no snapshot" }, { status: 404 });
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
  };
  if (object.etag) headers.ETag = object.etag;
  const ifNoneMatch = request.headers.get("If-None-Match");
  if (ifNoneMatch && object.etag
      && ifNoneMatch === object.etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(await object.text(), { headers });
}
