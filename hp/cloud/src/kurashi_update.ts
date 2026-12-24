import { authorizedAssetsRead } from "./pairing";
import { json } from "./http";
import type { Env } from "./sources";

// くらし self-update distribution from R2 (UPDATE_BUCKET),
// paired devices only. The APK and manifest used to sit in
// the public HP repository (raw.githubusercontent.com);
// moved 2026-12-25 so the package is not publicly
// downloadable. Publishing uploads kurashi/News-<code>.apk
// first, then kurashi/update-manifest.json (publish-update.sh
// via the Cloudflare API); this module only reads. No D1.

export const KURASHI_MANIFEST_KEY =
  "kurashi/update-manifest.json";
const APK_KEY_PATTERN = /^kurashi\/News-([0-9]+)\.apk$/;

export function kurashiApkKey(versionCode: string): string {
  return `kurashi/News-${versionCode}.apk`;
}

/** GET /v1/kurashi-update/manifest — paired device only. */
export async function kurashiUpdateManifest(
  request: Request, env: Env,
): Promise<Response> {
  if (!await authorizedAssetsRead(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  if (!env.UPDATE_BUCKET) {
    return json({ error: "update storage unavailable" },
      { status: 503 });
  }
  const object = await env.UPDATE_BUCKET.get(
    KURASHI_MANIFEST_KEY);
  if (!object) {
    return json({ error: "no update published" },
      { status: 404 });
  }
  return new Response(object.body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** GET /v1/kurashi-update/apk/News-<code>.apk — paired only. */
export async function kurashiUpdateApk(
  request: Request, env: Env, name: string,
): Promise<Response> {
  if (!await authorizedAssetsRead(request, env)) {
    return json({ error: "unauthorized" }, { status: 401 });
  }
  const key = kurashiApkKey(
    name.replace(/^News-/, "").replace(/\.apk$/, ""));
  if (!APK_KEY_PATTERN.test(key)
      || name !== key.slice("kurashi/".length)) {
    return json({ error: "not found" }, { status: 404 });
  }
  if (!env.UPDATE_BUCKET) {
    return json({ error: "update storage unavailable" },
      { status: 503 });
  }
  const object = await env.UPDATE_BUCKET.get(key);
  if (!object?.body) {
    return json({ error: "not found" }, { status: 404 });
  }
  return new Response(object.body, {
    headers: {
      "Content-Type":
        "application/vnd.android.package-archive",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(object.size
        ? { "Content-Length": String(object.size) } : {}),
    },
  });
}
