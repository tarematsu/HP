import { json } from "./http";
import type { Env } from "./sources";

// Felis home background (2026-12-26 user request): the
// tablet's daily-generated background, mirrored to the
// phone launcher. The pool itself stays on the tablet
// (never in the repo); a VM sync script pushes today's
// pick here with the job token and the app reads it as a
// paired device. R2 only, no D1 rows.

const R2_KEY = "home-bg/latest";
const R2_META_KEY = "home-bg/latest.json";
const MAX_BYTES = 4 * 1024 * 1024;

interface HomeBgMeta {
  date: string;
  name: string;
  contentType: string;
  updatedAt: string;
}

function sniffContentType(bytes: Uint8Array): string | null {
  if (bytes.length > 12
      && bytes[0] === 0x52 && bytes[1] === 0x49
      && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45
      && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return "image/webp";
  }
  if (bytes.length > 3 && bytes[0] === 0xff
      && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length > 4 && bytes[0] === 0x89
      && bytes[1] === 0x50 && bytes[2] === 0x4e
      && bytes[3] === 0x47) {
    return "image/png";
  }
  return null;
}

export async function receiveHomeBg(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.DATA_BUCKET) {
    return json({ error: "home bg storage unavailable" },
      { status: 503 });
  }
  const declared = Number(
    request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    return json({ error: "home bg too large" },
      { status: 413 });
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) {
    return json({ error: "home bg size invalid" },
      { status: 400 });
  }
  const contentType = sniffContentType(bytes);
  if (!contentType) {
    return json({ error: "home bg not an image" },
      { status: 400 });
  }
  const date = (request.headers.get("x-home-bg-date") ?? "")
    .slice(0, 10);
  const name = (request.headers.get("x-home-bg-name") ?? "")
    .replace(/[^\w.-]/g, "").slice(0, 80);
  const meta: HomeBgMeta = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    name,
    contentType,
    updatedAt: new Date().toISOString(),
  };
  await env.DATA_BUCKET.put(R2_KEY, bytes, {
    httpMetadata: { contentType },
  });
  await env.DATA_BUCKET.put(R2_META_KEY,
    JSON.stringify(meta), {
      httpMetadata: { contentType: "application/json" },
    });
  return json({ ok: true, ...meta, bytes: bytes.length });
}

export async function readHomeBg(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.DATA_BUCKET) {
    return json({ error: "home bg storage unavailable" },
      { status: 503 });
  }
  const object = await env.DATA_BUCKET.get(R2_KEY);
  if (!object) {
    return json({ error: "no home bg" }, { status: 404 });
  }
  let meta: Partial<HomeBgMeta> = {};
  try {
    const metaObject = await env.DATA_BUCKET.get(R2_META_KEY);
    if (metaObject) {
      meta = JSON.parse(await metaObject.text()) as HomeBgMeta;
    }
  } catch { /* meta is advisory */ }
  const headers = new Headers({
    "Content-Type": meta.contentType
      ?? object.httpMetadata?.contentType ?? "image/webp",
    "Cache-Control": "private, max-age=3600",
    "X-Home-Bg-Date": meta.date ?? "",
    "X-Home-Bg-Name": meta.name ?? "",
  });
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  return new Response(object.body, { headers });
}
