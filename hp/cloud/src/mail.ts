import { json } from "./http";
import type { Env } from "./sources";

// Gmail inbox snapshot pushed by the Muse mail-sync job (which reads
// the user's Gmail through the connector) for the くらし メール tab.
// Stored only in R2 (mail/latest.json); D1 is never touched, so app
// reads and job writes cost zero D1 rows.
//
// Contract: POST /v1/mail and GET /v1/mail, both with the dedicated
// ASSETS_TOKEN bearer only (see auth.ts) -- the same token the app
// already embeds at build time for 資産/使った額. No broader secret
// is accepted. Mail bodies are private: they live in R2 behind that
// token and are never logged here.
// Body: { messages: [{ id, from, subject, snippet?, body?, date
// (ISO 8601 or epoch ms), unread?, labels?, attachments?:
// [{ name, size? }] }], updated_at }. Newest first, at most 200
// kept; bodies are truncated so one huge mail cannot bloat R2 or
// the app cache. Attachment contents are not carried, names only.

const R2_KEY = "mail/latest.json";
const MAX_MESSAGES = 200;
const MAX_ID_CHARS = 128;
const MAX_FROM_CHARS = 300;
const MAX_SUBJECT_CHARS = 500;
const MAX_SNIPPET_CHARS = 500;
const MAX_BODY_CHARS = 20_000;
const MAX_LABELS = 10;
const MAX_ATTACHMENTS = 20;
const MAX_ATTACHMENT_NAME_CHARS = 300;

export interface MailAttachment { name: string; size: number | null }
export interface MailMessage {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  body: string;
  dateMs: number;
  unread: boolean;
  labels: string[];
  attachments: MailAttachment[];
}
export interface MailPayload {
  messages: MailMessage[];
  unreadCount: number;
  updatedAt: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  return value.slice(0, max);
}

function parseMessage(value: unknown): MailMessage | null {
  const entry = record(value);
  if (!entry) return null;
  const id = text(entry.id, MAX_ID_CHARS)?.trim() ?? null;
  const from = text(entry.from, MAX_FROM_CHARS);
  const subject = text(entry.subject, MAX_SUBJECT_CHARS);
  const snippet = text(entry.snippet, MAX_SNIPPET_CHARS);
  const body = text(entry.body, MAX_BODY_CHARS);
  if (!id || from === null || subject === null
      || snippet === null || body === null) return null;
  const dateMs = typeof entry.date === "number"
    ? entry.date
    : typeof entry.date === "string" ? Date.parse(entry.date) : NaN;
  if (!Number.isFinite(dateMs) || dateMs <= 0) return null;
  const labels: string[] = [];
  if (entry.labels !== undefined && entry.labels !== null) {
    if (!Array.isArray(entry.labels)) return null;
    for (const label of entry.labels.slice(0, MAX_LABELS)) {
      if (typeof label !== "string") return null;
      labels.push(label.slice(0, 64));
    }
  }
  const attachments: MailAttachment[] = [];
  if (entry.attachments !== undefined && entry.attachments !== null) {
    if (!Array.isArray(entry.attachments)) return null;
    for (const value of entry.attachments.slice(0, MAX_ATTACHMENTS)) {
      const attachment = record(value);
      const name = attachment
        ? text(attachment.name, MAX_ATTACHMENT_NAME_CHARS) : null;
      if (!attachment || !name) return null;
      const size = attachment.size === undefined
          || attachment.size === null
        ? null
        : Number(attachment.size);
      if (size !== null
          && (!Number.isSafeInteger(size) || size < 0)) return null;
      attachments.push({ name, size });
    }
  }
  return {
    id,
    from: from.trim(),
    subject: subject.trim(),
    snippet: snippet.trim(),
    body,
    dateMs: Math.trunc(dateMs),
    unread: entry.unread === true,
    labels,
    attachments,
  };
}

export function parseMail(body: unknown, now: number): MailPayload | null {
  const input = record(body);
  if (!input || !Array.isArray(input.messages)) return null;
  const messages: MailMessage[] = [];
  const seen = new Set<string>();
  for (const value of input.messages.slice(0, MAX_MESSAGES)) {
    const message = parseMessage(value);
    if (!message) return null;
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    messages.push(message);
  }
  messages.sort((a, b) => b.dateMs - a.dateMs);
  let updatedAtMs = now;
  if (input.updated_at !== undefined && input.updated_at !== null) {
    const parsed = typeof input.updated_at === "number"
      ? input.updated_at
      : Date.parse(String(input.updated_at));
    if (!Number.isFinite(parsed) || parsed <= 0
        || parsed > now + 86_400_000) return null;
    updatedAtMs = parsed;
  }
  return {
    messages,
    unreadCount: messages.filter((m) => m.unread).length,
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
}

export async function receiveMail(
  request: Request, env: Env,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const payload = parseMail(body, Date.now());
  if (!payload) return json({ error: "invalid mail payload" }, { status: 400 });
  if (!env.DATA_BUCKET) {
    return json({ error: "storage unavailable" }, { status: 503 });
  }
  await env.DATA_BUCKET.put(R2_KEY, JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json" },
  });
  return json({
    ok: true,
    messages: payload.messages.length,
    unreadCount: payload.unreadCount,
  });
}

export async function readMail(
  env: Env, metaOnly = false,
): Promise<Response> {
  if (env.DATA_BUCKET) {
    try {
      const object = await env.DATA_BUCKET.get(R2_KEY);
      if (object) {
        const payload = parseMail(
          // Stored shape uses camelCase; re-validate by mapping back
          // through the ingest contract fields.
          storedToIngest(JSON.parse(await object.text()) as unknown),
          Date.now(),
        );
        if (payload) {
          // meta=1: notification checks poll this; bodies omitted
          // so the response stays small.
          return json(metaOnly ? {
            ...payload,
            messages: payload.messages.map(
              (m) => ({ ...m, body: "" })),
          } : payload);
        }
      }
    } catch {
      // Fall through to 404; the app keeps its cache.
    }
  }
  return json({ error: "mail not synced yet" }, { status: 404 });
}

function storedToIngest(value: unknown): unknown {
  const input = record(value);
  if (!input || !Array.isArray(input.messages)) return value;
  return {
    updated_at: input.updatedAt,
    messages: input.messages.map((value) => {
      const m = record(value);
      if (!m) return value;
      return {
        id: m.id,
        from: m.from,
        subject: m.subject,
        snippet: m.snippet,
        body: m.body,
        date: m.dateMs,
        unread: m.unread,
        labels: m.labels,
        attachments: m.attachments,
      };
    }),
  };
}
