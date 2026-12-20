import { json } from "./http";
import type { Env } from "./sources";

// SwitchBot Motion Sensor events as sleep-judgment material
// (user decision 2026-12-20: motion sensor only, no camera).
// The existing token-guarded webhook (/v1/switchbot/webhook/<token>,
// token derived from SWITCHBOT_SECRET, constant-time compared in
// worker_core) already receives every device event because the
// OpenAPI setupWebhook deviceList only supports "ALL"; only
// WoPresence (Motion Sensor) events are archived here, everything
// else keeps flowing to the existing state handler untouched.
//
// Storage is R2 only (zero D1 writes): one JST-day object
// sleep/motion/<YYYY-MM-DD>.json, kept indefinitely like the
// environment archive. Events compress to minute buckets
// [minuteOfDay, detected(1/0), count] plus a capped set of
// event hashes so a redelivered webhook (same deviceMac +
// timeOfSample + state) is idempotent. Raw MACs are not stored.

const MOTION_PREFIX = "sleep/motion/";
const JST_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
const MAX_SEEN = 2000;
const MAX_CAS_ATTEMPTS = 4;
const UTF8_ENCODER = new TextEncoder();
const HEX_DIGITS = "0123456789abcdef";

export interface MotionEvent {
  deviceMac: string;
  detected: boolean;
  at: number;
}

interface MotionDay {
  date: string;
  buckets: [number, number, number][];
  seen: string[];
  updatedAt: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/**
 * Parse a SwitchBot webhook context into a motion event.
 * Official shape: { deviceType: "WoPresence", deviceMac,
 * detectionState: "DETECTED" | "NOT_DETECTED", timeOfSample }.
 * Anything else (other devices, bad state, absurd time) is null
 * and the caller silently drops it.
 */
export function parseMotionEvent(
  context: unknown,
  now: number = Date.now(),
): MotionEvent | null {
  const entry = record(context);
  if (!entry || entry.deviceType !== "WoPresence") return null;
  const deviceMac = typeof entry.deviceMac === "string"
    ? entry.deviceMac.trim().toUpperCase() : "";
  if (!/^[0-9A-F]{12}$/.test(deviceMac)) return null;
  if (entry.detectionState !== "DETECTED"
      && entry.detectionState !== "NOT_DETECTED") return null;
  const raw = Number(entry.timeOfSample);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const at = raw < 1_000_000_000_000 ? raw * 1000 : raw;
  // Reject clock garbage: before 2020 or more than a day ahead
  // would poison a day archive that is never rewritten.
  if (at < 1_577_836_800_000 || at > now + DAY_MS) return null;
  return {
    deviceMac,
    detected: entry.detectionState === "DETECTED",
    at: Math.round(at),
  };
}

export function jstDateOf(at: number): string {
  return new Date(at + JST_OFFSET_MS).toISOString().slice(0, 10);
}

function minuteOfDay(at: number): number {
  return Math.floor(((at + JST_OFFSET_MS) % DAY_MS) / 60_000);
}

async function eventHash(event: MotionEvent): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest(
    "SHA-256",
    UTF8_ENCODER.encode(
      `${event.deviceMac}:${event.at}:${event.detected ? 1 : 0}`),
  ));
  let hash = "";
  for (let index = 0; index < 8; index += 1) {
    const byte = digest[index]!;
    hash += HEX_DIGITS.charAt(byte >>> 4)
      + HEX_DIGITS.charAt(byte & 15);
  }
  return hash;
}

function emptyDay(date: string): MotionDay {
  return { date, buckets: [], seen: [], updatedAt: "" };
}

function parseDay(value: unknown, date: string): MotionDay {
  const entry = record(value);
  if (!entry) return emptyDay(date);
  const buckets: [number, number, number][] = [];
  if (Array.isArray(entry.buckets)) {
    for (const bucket of entry.buckets) {
      if (!Array.isArray(bucket) || bucket.length !== 3) continue;
      const [minute = -1, state = -1, count = 0] = bucket.map(Number);
      if (Number.isInteger(minute) && minute >= 0 && minute < 1440
          && (state === 0 || state === 1)
          && Number.isInteger(count) && count > 0) {
        buckets.push([minute, state, Math.min(count, 999)]);
      }
    }
  }
  const seen = Array.isArray(entry.seen)
    ? entry.seen.filter(
        (item): item is string => typeof item === "string")
      .slice(-MAX_SEEN)
    : [];
  return {
    date,
    buckets: buckets.sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    seen,
    updatedAt: typeof entry.updatedAt === "string"
      ? entry.updatedAt : "",
  };
}

/** Fold one event into a day document. Returns false if duplicate. */
export function applyMotionEvent(
  day: MotionDay,
  event: MotionEvent,
  hash: string,
): boolean {
  if (day.seen.includes(hash)) return false;
  day.seen = [...day.seen, hash].slice(-MAX_SEEN);
  const minute = minuteOfDay(event.at);
  const state = event.detected ? 1 : 0;
  const bucket = day.buckets.find(
    ([m, s]) => m === minute && s === state);
  if (bucket) bucket[2] = Math.min(bucket[2] + 1, 999);
  else {
    day.buckets.push([minute, state, 1]);
    day.buckets.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  day.updatedAt = new Date(event.at).toISOString();
  return true;
}

/**
 * Archive one motion event into its JST-day R2 object with an
 * etag CAS retry, so concurrent webhooks cannot lose each
 * other's minute. No-op (duplicate) events skip the write.
 */
export async function archiveMotionEvent(
  env: Env,
  event: MotionEvent,
): Promise<"stored" | "duplicate" | "unavailable"> {
  const bucket = env.DATA_BUCKET;
  if (!bucket) return "unavailable";
  const date = jstDateOf(event.at);
  const key = `${MOTION_PREFIX}${date}.json`;
  const hash = await eventHash(event);
  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const object = await bucket.get(key);
    const day = parseDay(
      object ? JSON.parse(await object.text()) : null, date);
    if (!applyMotionEvent(day, event, hash)) return "duplicate";
    const stored = await bucket.put(key, JSON.stringify(day), {
      httpMetadata: { contentType: "application/json" },
      onlyIf: object
        ? { etagMatches: object.etag }
        : { etagDoesNotMatch: "*" },
    });
    if (stored) return "stored";
  }
  return "unavailable";
}

/** Detected minute buckets as merged [startMs, endMs] spans. */
export function detectedSpans(
  days: { date: string; buckets: [number, number, number][] }[],
): [number, number][] {
  const spans: [number, number][] = [];
  for (const day of days) {
    const midnight = Date.parse(`${day.date}T00:00:00+09:00`);
    if (!Number.isFinite(midnight)) continue;
    for (const [minute, state] of day.buckets) {
      if (state !== 1) continue;
      const start = midnight + minute * 60_000;
      const last = spans[spans.length - 1];
      if (last && start <= last[1]) {
        last[1] = Math.max(last[1], start + 60_000);
      } else {
        spans.push([start, start + 60_000]);
      }
    }
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

/**
 * GET /v1/sleep/motion?days=N (job token only): detected-motion
 * spans for the sleep judgment, plus which JST days carry data
 * so "sensor not installed yet" reads as empty, not as stillness.
 */
export async function readMotionHistory(
  env: Env,
  days: number,
): Promise<Response> {
  const span = Math.max(1, Math.min(400, Math.floor(days) || 62));
  const today = jstDateOf(Date.now());
  const todayMs = Date.parse(`${today}T00:00:00+09:00`);
  const dates = Array.from({ length: span }, (_, index) =>
    jstDateOf(todayMs - (span - 1 - index) * DAY_MS + JST_OFFSET_MS));
  const documents: MotionDay[] = [];
  if (env.DATA_BUCKET) {
    const objects = await Promise.all(dates.map(
      (date) => env.DATA_BUCKET!.get(`${MOTION_PREFIX}${date}.json`)));
    for (let index = 0; index < dates.length; index += 1) {
      const object = objects[index];
      if (!object) continue;
      try {
        documents.push(parseDay(
          JSON.parse(await object.text()), dates[index]!));
      } catch {
        // A corrupt day object reads as no data for that day.
      }
    }
  }
  const detected = detectedSpans(documents);
  return json({
    detected,
    daysWithData: documents
      .filter((day) => day.buckets.length > 0)
      .map((day) => day.date),
    detectedMinutes: detected.reduce(
      (sum, [start, end]) => sum + (end - start) / 60_000, 0),
    updatedAt: documents.reduce(
      (latest, day) => day.updatedAt > latest
        ? day.updatedAt : latest, ""),
  });
}
