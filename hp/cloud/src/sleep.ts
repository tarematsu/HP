import { json } from "./http";
import type { Env } from "./sources";

// Sleep judgments by Muse (フェリス), not on-device estimation
// (user instruction 2026-12-20: the composite judgment is
// Muse's, the phone only displays it and records screen
// on/off as material). Stored only in R2; D1 is never touched.
//
// Contract:
//  POST /v1/sleep        job-only ASSETS_TOKEN; body
//    { updated_at, days: [{ date, found, in_bed_start,
//      in_bed_end, sleep_start, sleep_end, vent_minutes,
//      confidence, provisional, note }] }
//    Days merge by date, incoming wins, so a later run with
//    more data revises past days in place (long-term
//    re-judgment). A stale updated_at never overwrites.
//  GET  /v1/sleep        paired device (or job token).
//  POST /v1/sleep/screen paired device; body
//    { intervals, touch, xxx, apps } judgment material:
//    screen on/off intervals, in-app touch spans, XXX
//    playback spans (all [startMs, endMs]), and foreground
//    app intervals [startMs, endMs, packageName] from
//    UsageStats. Each set merges/dedupes independently and
//    is kept long-term; missing keys keep the stored set,
//    so an old app version cannot erase newer material.
//    The app names are what let フェリス tell 動画
//    流しっぱなし from in-bed phone use.
//  GET  /v1/sleep/screen job token only (Muse reads it).
// Times are epoch milliseconds.

const SLEEP_KEY = "sleep/latest.json";
const SCREEN_KEY = "sleep/screen.json";
const MAX_DAYS = 2000;
const MAX_INTERVALS = 20000;
const MAX_APP_INTERVALS = 60000;
const MAX_PACKAGE_CHARS = 128;
const MAX_NOTE_CHARS = 200;

export interface SleepDay {
  date: string;
  found: boolean;
  inBedStart: number;
  inBedEnd: number;
  sleepStart: number;
  sleepEnd: number;
  ventMinutes: number;
  confidence: string;
  provisional: boolean;
  note: string;
}

export interface SleepSnapshot {
  days: SleepDay[];
  updatedAt: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function validDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year
      && probe.getUTCMonth() === month - 1
      && probe.getUTCDate() === day
    ? value.trim()
    : null;
}

function epochMs(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
      && parsed < 4_102_444_800_000 // 2100-01-01
    ? parsed
    : null;
}

export function parseSleepDay(value: unknown): SleepDay | null {
  const entry = record(value);
  if (!entry) return null;
  const date = validDate(entry.date);
  if (!date) return null;
  const found = entry.found === true;
  const inBedStart = epochMs(entry.in_bed_start) ?? 0;
  const inBedEnd = epochMs(entry.in_bed_end) ?? 0;
  const sleepStart = epochMs(entry.sleep_start) ?? 0;
  const sleepEnd = epochMs(entry.sleep_end) ?? 0;
  if (found && !(inBedStart > 0 && inBedEnd > inBedStart
      && sleepStart >= inBedStart && sleepEnd <= inBedEnd
      && sleepEnd > sleepStart
      && inBedEnd - inBedStart <= 18 * 3_600_000)) {
    return null;
  }
  const vent = Number(entry.vent_minutes ?? 0);
  const confidence = typeof entry.confidence === "string"
      && ["高", "中", "低"].includes(entry.confidence)
    ? entry.confidence
    : "低";
  const note = typeof entry.note === "string"
    ? entry.note.trim().slice(0, MAX_NOTE_CHARS)
    : "";
  return {
    date,
    found,
    inBedStart: found ? inBedStart : 0,
    inBedEnd: found ? inBedEnd : 0,
    sleepStart: found ? sleepStart : 0,
    sleepEnd: found ? sleepEnd : 0,
    ventMinutes: Number.isFinite(vent)
      ? Math.max(0, Math.min(720, Math.round(vent))) : 0,
    confidence,
    provisional: entry.provisional === true,
    note,
  };
}

/** Merge days by date (incoming wins = past revision). */
export function mergeSleepDays(
  previous: SleepDay[],
  incoming: SleepDay[],
): SleepDay[] {
  const byDate = new Map<string, SleepDay>();
  for (const day of previous) byDate.set(day.date, day);
  for (const day of incoming) byDate.set(day.date, day);
  return [...byDate.values()]
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    .slice(-MAX_DAYS);
}

async function readJson<T>(env: Env, key: string): Promise<T | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(key);
    if (!object) return null;
    return JSON.parse(await object.text()) as T;
  } catch {
    return null;
  }
}

export async function receiveSleep(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.DATA_BUCKET) {
    return json({ error: "sleep storage unavailable" },
      { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const input = record(body);
  if (!input || !Array.isArray(input.days)) {
    return json({ error: "invalid sleep payload" }, { status: 400 });
  }
  const days: SleepDay[] = [];
  for (const value of input.days.slice(0, MAX_DAYS)) {
    const day = parseSleepDay(value);
    if (!day) {
      return json({ error: "invalid sleep day" }, { status: 400 });
    }
    days.push(day);
  }
  const now = Date.now();
  let updatedAtMs = now;
  if (input.updated_at != null) {
    const parsed = typeof input.updated_at === "number"
      ? input.updated_at
      : Date.parse(String(input.updated_at));
    if (!Number.isFinite(parsed) || parsed <= 0
        || parsed > now + 86_400_000) {
      return json({ error: "invalid updated_at" }, { status: 400 });
    }
    updatedAtMs = parsed;
  }
  const previous = await readJson<SleepSnapshot>(env, SLEEP_KEY);
  if (previous && Date.parse(previous.updatedAt) > updatedAtMs) {
    return json({ ok: true, stale: true,
      days: previous.days?.length ?? 0 });
  }
  const snapshot: SleepSnapshot = {
    days: mergeSleepDays(previous?.days ?? [], days),
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
  await env.DATA_BUCKET.put(SLEEP_KEY, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json" },
  });
  return json({ ok: true, days: snapshot.days.length,
    revised: days.length });
}

export async function readSleep(env: Env): Promise<Response> {
  const snapshot = await readJson<SleepSnapshot>(env, SLEEP_KEY);
  if (!snapshot) {
    return json({ days: [], updatedAt: "" });
  }
  return json({
    days: mergeSleepDays(snapshot.days ?? [], []),
    updatedAt: snapshot.updatedAt ?? "",
  });
}

export function mergeScreenIntervals(
  previous: [number, number][],
  incoming: [number, number][],
): [number, number][] {
  const all = [...previous, ...incoming]
    .filter(([start, end]) => end > start
      && end - start <= 18 * 3_600_000)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const interval of all) {
    const last = merged[merged.length - 1];
    if (last && interval[0] <= last[1]) {
      last[1] = Math.max(last[1], interval[1]);
    } else {
      merged.push([interval[0], interval[1]]);
    }
  }
  return merged.slice(-MAX_INTERVALS);
}

export type AppInterval = [number, number, string];

export interface SleepMaterial {
  intervals: [number, number][];
  touch: [number, number][];
  xxx: [number, number][];
  apps: AppInterval[];
  updatedAt: string;
}

/**
 * Merge foreground-app intervals: same package overlapping
 * or touching spans fold into one, different packages stay
 * separate even when they overlap (multi-window).
 */
export function mergeAppIntervals(
  previous: AppInterval[],
  incoming: AppInterval[],
): AppInterval[] {
  const all = [...previous, ...incoming]
    .filter(([start, end, pkg]) => end > start
      && end - start <= 18 * 3_600_000
      && typeof pkg === "string" && pkg.length > 0
      && pkg.length <= MAX_PACKAGE_CHARS)
    .sort((a, b) => a[2] < b[2] ? -1 : a[2] > b[2] ? 1
      : a[0] - b[0] || a[1] - b[1]);
  const merged: AppInterval[] = [];
  for (const interval of all) {
    const last = merged[merged.length - 1];
    if (last && last[2] === interval[2]
        && interval[0] <= last[1]) {
      last[1] = Math.max(last[1], interval[1]);
    } else {
      merged.push([interval[0], interval[1], interval[2]]);
    }
  }
  return merged
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(-MAX_APP_INTERVALS);
}

function parseSpanSet(
  value: unknown,
): [number, number][] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const spans: [number, number][] = [];
  for (const entry of value.slice(0, MAX_INTERVALS)) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const start = epochMs(entry[0]);
    const end = epochMs(entry[1]);
    if (start === null || end === null || end <= start) continue;
    spans.push([start, end]);
  }
  return spans;
}

function parseAppSet(value: unknown): AppInterval[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const apps: AppInterval[] = [];
  for (const entry of value.slice(0, MAX_APP_INTERVALS)) {
    if (!Array.isArray(entry) || entry.length !== 3) continue;
    const start = epochMs(entry[0]);
    const end = epochMs(entry[1]);
    const pkg = typeof entry[2] === "string"
      ? entry[2].trim() : "";
    if (start === null || end === null || end <= start
        || !pkg || pkg.length > MAX_PACKAGE_CHARS
        || !/^[\w.]+$/.test(pkg)) continue;
    apps.push([start, end, pkg]);
  }
  return apps;
}

export async function receiveSleepScreen(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.DATA_BUCKET) {
    return json({ error: "sleep storage unavailable" },
      { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const input = record(body);
  if (!input || !Array.isArray(input.intervals)) {
    return json({ error: "invalid screen payload" },
      { status: 400 });
  }
  const previous = await readJson<Partial<SleepMaterial>>(
    env, SCREEN_KEY);
  // Each material set merges independently; a key the
  // sender did not include keeps the stored set, so an old
  // app version cannot erase touch / XXX / app material.
  const material: SleepMaterial = {
    intervals: mergeScreenIntervals(
      previous?.intervals ?? [],
      parseSpanSet(input.intervals) ?? []),
    touch: mergeScreenIntervals(previous?.touch ?? [],
      parseSpanSet(input.touch) ?? []),
    xxx: mergeScreenIntervals(previous?.xxx ?? [],
      parseSpanSet(input.xxx) ?? []),
    apps: mergeAppIntervals(previous?.apps ?? [],
      parseAppSet(input.apps) ?? []),
    updatedAt: new Date().toISOString(),
  };
  await env.DATA_BUCKET.put(SCREEN_KEY,
    JSON.stringify(material),
    { httpMetadata: { contentType: "application/json" } });
  return json({ ok: true,
    intervals: material.intervals.length,
    touch: material.touch.length,
    xxx: material.xxx.length,
    apps: material.apps.length });
}

export async function readSleepScreen(env: Env): Promise<Response> {
  const stored = await readJson<Partial<SleepMaterial>>(
    env, SCREEN_KEY);
  return json({
    intervals: stored?.intervals ?? [],
    touch: stored?.touch ?? [],
    xxx: stored?.xxx ?? [],
    apps: stored?.apps ?? [],
    updatedAt: stored?.updatedAt ?? "",
  });
}
