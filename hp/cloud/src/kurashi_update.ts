import { cachedHmacKey, constantTimeEqual }
  from "./crypto_cache";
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
// Chrome-download handoff (2026-12-25): on the AQUOS R7 the
// in-app installer prompt is silently cancelled, while an
// APK downloaded by Chrome installs fine. The app therefore
// opens Chrome with a short-lived signed URL instead of
// downloading itself. The signature covers the exact APK
// name and expiry; the paired-device bearer never leaves
// the app. Android still enforces signer continuity on
// update, so a tampered download cannot replace the app.
const DOWNLOAD_URL_LIFETIME_SECONDS = 600;
const utf8 = new TextEncoder();

function signingSecret(env: Env): string {
  return env.UPDATE_SIGNING_SECRET?.trim()
    || env.HOMEPANEL_INGEST_SECRET?.trim()
    || env.DEVICE_TOKEN?.trim() || "";
}

async function downloadSignature(
  env: Env, name: string, expires: number,
): Promise<string> {
  const secret = signingSecret(env);
  if (!secret) return "";
  const digest = await crypto.subtle.sign(
    "HMAC", await cachedHmacKey(secret),
    utf8.encode(`kurashi-apk\n${name}\n${expires}`));
  return [...new Uint8Array(digest)]
    .map(b => b.toString(16).padStart(2, "0")).join("");
}

async function validDownloadSignature(
  request: Request, env: Env, name: string,
): Promise<boolean> {
  const url = new URL(request.url);
  const expires = Number(url.searchParams.get("exp"));
  const supplied = url.searchParams.get("sig") ?? "";
  if (!Number.isSafeInteger(expires)
      || expires < Math.floor(Date.now() / 1000)
      || expires > Math.floor(Date.now() / 1000)
        + DOWNLOAD_URL_LIFETIME_SECONDS + 60
      || !/^[0-9a-f]{64}$/.test(supplied)) {
    return false;
  }
  const expected = await downloadSignature(env, name, expires);
  return expected !== ""
    && constantTimeEqual(supplied, expected);
}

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
  // Add a short-lived signed downloadUrl for the Chrome
  // handoff. Best-effort: an unparseable manifest or a
  // missing signing secret serves the stored manifest
  // unchanged and the app falls back to in-app download.
  const text = await object.text();
  try {
    const manifest = JSON.parse(text);
    const code = Number(manifest?.versionCode);
    if (Number.isSafeInteger(code) && code > 0
        && signingSecret(env)) {
      const name = `News-${code}.apk`;
      const expires = Math.floor(Date.now() / 1000)
        + DOWNLOAD_URL_LIFETIME_SECONDS;
      const sig = await downloadSignature(env, name, expires);
      const origin = new URL(request.url).origin;
      manifest.downloadUrl =
        `${origin}/v1/kurashi-update/apk/${name}`
        + `?exp=${expires}&sig=${sig}`;
      return json(manifest);
    }
  } catch {
    // serve the stored manifest unchanged below
  }
  return new Response(text, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** GET /v1/kurashi-update/apk/News-<code>.apk — paired
 *  bearer, or a valid short-lived signed download URL. */
export async function kurashiUpdateApk(
  request: Request, env: Env, name: string,
): Promise<Response> {
  if (!await authorizedAssetsRead(request, env)
      && !await validDownloadSignature(request, env, name)) {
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
      "Content-Disposition":
        `attachment; filename="${name}"`,
      ...(object.size
        ? { "Content-Length": String(object.size) } : {}),
    },
  });
}
