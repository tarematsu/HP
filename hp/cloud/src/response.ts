import { json } from "./http";

export function unauthorized(): Response {
  return json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
}

export function methodNotAllowed(allowed: string[]): Response {
  return json({ error: "method not allowed" }, { status: 405, headers: { Allow: allowed.join(", ") } });
}

export function suppliedEtags(request: Request): string[] {
  return request.headers.get("If-None-Match")?.split(",").map(value => value.trim()) ?? [];
}

function suppliedEtagMatches(request: Request, tag: string): boolean {
  const value = request.headers.get("If-None-Match");
  if (!value) return false;
  let start = 0;
  while (start <= value.length) {
    const delimiter = value.indexOf(",", start);
    const final = delimiter < 0;
    let end = final ? value.length : delimiter;
    while (start < end && (value.charCodeAt(start) === 32 || value.charCodeAt(start) === 9)) start += 1;
    while (end > start && (value.charCodeAt(end - 1) === 32 || value.charCodeAt(end - 1) === 9)) end -= 1;
    const length = end - start;
    if ((length === 1 && value.charCodeAt(start) === 42) ||
        (length === tag.length && value.startsWith(tag, start))) {
      return true;
    }
    if (final) return false;
    start = delimiter + 1;
  }
  return false;
}

/** JSON response with a content-hash ETag: a paired device
 *  revalidating its cached copy gets 304 instead of the full
 *  payload when nothing changed (assets / card-usage reads). */
export async function etagJsonResponse(
  request: Request,
  value: unknown,
): Promise<Response> {
  const body = JSON.stringify(value);
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(body));
  const etag = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return etagResponse(
    request, body, "application/json; charset=utf-8", etag);
}

export function etagResponse(
  request: Request,
  body: BodyInit,
  contentType: string,
  etag: string,
  extraHeaders?: HeadersInit,
): Response {
  const tag = `"${etag}"`;
  const notModified = suppliedEtagMatches(request, tag);
  const status = notModified ? 304 : 200;
  const responseBody = notModified ? null : body;
  if (!extraHeaders) {
    return new Response(responseBody, {
      status,
      headers: {
        ETag: tag,
        "Cache-Control": "private, max-age=0, must-revalidate",
        "Content-Type": contentType,
        Vary: "Accept-Encoding",
      },
    });
  }
  const headers = new Headers(extraHeaders);
  headers.set("ETag", tag);
  headers.set("Cache-Control", "private, max-age=0, must-revalidate");
  headers.set("Content-Type", contentType);
  headers.set("Vary", "Accept-Encoding");
  return new Response(responseBody, { status, headers });
}
