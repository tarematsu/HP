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
//    Days the user corrected/confirmed in the app are
//    protected: the correction always wins over a judgment.
//  GET  /v1/sleep        paired device (or job token).
//    Corrections overlay the judged days; errorStats carries
//    the mean absolute start/end error over corrected days.
//  POST /v1/sleep/screen paired device; body
//    { intervals, touch, strong, xxx, apps, corrections,
//      meta } judgment material: screen on/off intervals,
//    in-app touch spans, strong-operation spans (repeated
//    touch / page turns / typing density), XXX playback
//    spans (all [startMs, endMs]), foreground-app intervals
//    [startMs, endMs, category] converted on device from
//    UsageStats (video / reading / sns / game / browser /
//    kurashi / other; old builds sent package names and
//    those rows stay readable), the user's own corrections
//    (ground-truth labels), and meta { usageAccess,
//    appIntervals, generatedAt } so a granted-but-empty
//    material set is distinguishable from no grant. Each
//    set merges/dedupes independently and is kept
//    long-term; missing keys keep the stored set, so an
//    old app version cannot erase newer material.
//    Corrections merge by date and only a newer updatedAt
//    replaces an older correction.
//  GET  /v1/sleep/screen job token only (Muse reads it).
// Times are epoch milliseconds. Only intervals, categories
// and correction times are stored -- never titles, URLs,
// input text or work names.

const SLEEP_KEY = "sleep/latest.json";
const SCREEN_KEY = "sleep/screen.json";
const MAX_DAYS = 2000;
const MAX_INTERVALS = 20000;
const MAX_APP_INTERVALS = 60000;
const MAX_PACKAGE_CHARS = 128;
const MAX_NOTE_CHARS = 200;
const MAX_SPAN_MS = 18 * 3_600_000;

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
  /** User corrected or confirmed this day in the app. */
  corrected: boolean;
}

export interface SleepSnapshot {
  days: SleepDay[];
  updatedAt: string;
}

/** Ground-truth label from the user (修正 / 合ってる). */
export interface SleepCorrection {
  date: string;
  confirmed: boolean;
  inBedStart: number;
  inBedEnd: number;
  sleepStart: number;
  sleepEnd: number;
  /** Judgment shown when corrected (0 = was unjudged). */
  judgedSleepStart: number;
  judgedSleepEnd: number;
  updatedAt: number;
}

export interface SleepErrorStats {
  count: number;
  startMaeMinutes: number;
  endMaeMinutes: number;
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

function validSpan(inBedStart: number, inBedEnd: number,
    sleepStart: number, sleepEnd: number): boolean {
  return inBedStart > 0 && inBedEnd > inBedStart
    && sleepStart >= inBedStart && sleepEnd <= inBedEnd
    && sleepEnd > sleepStart
    && inBedEnd - inBedStart <= MAX_SPAN_MS;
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
  if (found && !validSpan(inBedStart, inBedEnd,
      sleepStart, sleepEnd)) {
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
    corrected: entry.corrected === true,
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

export function parseSleepCorrection(
  value: unknown,
  now: number,
): SleepCorrection | null {
  const entry = record(value);
  if (!entry) return null;
  const date = validDate(entry.date);
  if (!date) return null;
  const inBedStart = epochMs(entry.inBedStart) ?? 0;
  const inBedEnd = epochMs(entry.inBedEnd) ?? 0;
  const sleepStart = epochMs(entry.sleepStart) ?? 0;
  const sleepEnd = epochMs(entry.sleepEnd) ?? 0;
  if (!validSpan(inBedStart, inBedEnd, sleepStart, sleepEnd)) {
    return null;
  }
  const updatedAt = epochMs(entry.updatedAt) ?? 0;
  // A correction stamped far in the future would freeze the
  // day against every later fix; reject it instead.
  if (updatedAt <= 0 || updatedAt > now + 86_400_000) {
    return null;
  }
  return {
    date,
    confirmed: entry.confirmed === true,
    inBedStart,
    inBedEnd,
    sleepStart,
    sleepEnd,
    judgedSleepStart: epochMs(entry.judgedSleepStart) ?? 0,
    judgedSleepEnd: epochMs(entry.judgedSleepEnd) ?? 0,
    updatedAt,
  };
}

/**
 * Merge corrections by date; only a newer updatedAt wins,
 * so a stale device payload cannot undo a fresher fix.
 */
export function mergeSleepCorrections(
  previous: SleepCorrection[],
  incoming: SleepCorrection[],
): SleepCorrection[] {
  const byDate = new Map<string, SleepCorrection>();
  for (const correction of [...previous, ...incoming]) {
    const kept = byDate.get(correction.date);
    if (!kept || correction.updatedAt >= kept.updatedAt) {
      byDate.set(correction.date, correction);
    }
  }
  return [...byDate.values()]
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    .slice(-MAX_DAYS);
}

/**
 * Overlay user corrections on judged days. A corrected day
 * is final: re-judgment never overwrites it, and a day the
 * judgment missed entirely appears from the correction.
 */
export function applySleepCorrections(
  days: SleepDay[],
  corrections: SleepCorrection[],
): SleepDay[] {
  if (corrections.length === 0) return days;
  const byDate = new Map(days.map((day) => [day.date, day]));
  for (const correction of corrections) {
    const judged = byDate.get(correction.date);
    byDate.set(correction.date, {
      date: correction.date,
      found: true,
      inBedStart: correction.inBedStart,
      inBedEnd: correction.inBedEnd,
      sleepStart: correction.sleepStart,
      sleepEnd: correction.sleepEnd,
      ventMinutes: judged?.ventMinutes ?? 0,
      confidence: "高",
      provisional: false,
      note: correction.confirmed ? "本人確認済み" : "本人修正",
      corrected: true,
    });
  }
  return mergeSleepDays([...byDate.values()], []);
}

/** Mean absolute start/end error over labeled days. */
export function sleepErrorStats(
  corrections: SleepCorrection[],
): SleepErrorStats {
  const labeled = corrections.filter(
    (c) => c.judgedSleepStart > 0 && c.judgedSleepEnd > 0);
  if (labeled.length === 0) {
    return { count: 0, startMaeMinutes: 0, endMaeMinutes: 0 };
  }
  const mae = (pick: (c: SleepCorrection) => number) =>
    Math.round(labeled.reduce(
      (sum, c) => sum + Math.abs(pick(c)), 0)
      / labeled.length / 60_000);
  return {
    count: labeled.length,
    startMaeMinutes: mae(
      (c) => c.sleepStart - c.judgedSleepStart),
    endMaeMinutes: mae((c) => c.sleepEnd - c.judgedSleepEnd),
  };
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

async function readCorrections(
  env: Env,
): Promise<SleepCorrection[]> {
  const material = await readJson<Partial<SleepMaterial>>(
    env, SCREEN_KEY);
  const now = Date.now();
  const parsed: SleepCorrection[] = [];
  for (const value of material?.corrections ?? []) {
    const correction = parseSleepCorrection(value, now);
    if (correction) parsed.push(correction);
  }
  return mergeSleepCorrections([], parsed);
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
  // User corrections are ground truth: even if a judgment
  // run sends the day again, the corrected times stay.
  const corrections = await readCorrections(env);
  const snapshot: SleepSnapshot = {
    days: applySleepCorrections(
      mergeSleepDays(previous?.days ?? [], days), corrections),
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
  await env.DATA_BUCKET.put(SLEEP_KEY, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json" },
  });
  return json({ ok: true, days: snapshot.days.length,
    revised: days.length });
}

export async function readSleep(env: Env): Promise<Response> {
  const [snapshot, corrections] = await Promise.all([
    readJson<SleepSnapshot>(env, SLEEP_KEY),
    readCorrections(env),
  ]);
  const days = applySleepCorrections(
    mergeSleepDays(snapshot?.days ?? [], []), corrections);
  return json({
    days,
    updatedAt: snapshot?.updatedAt ?? "",
    errorStats: sleepErrorStats(corrections),
    corrections: corrections.length,
  });
}

export function mergeScreenIntervals(
  previous: [number, number][],
  incoming: [number, number][],
): [number, number][] {
  const all = [...previous, ...incoming]
    .filter(([start, end]) => end > start
      && end - start <= MAX_SPAN_MS)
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

export interface SleepMaterialMeta {
  usageAccess: boolean;
  appIntervals: number;
  generatedAt: number;
}

export interface SleepMaterial {
  intervals: [number, number][];
  touch: [number, number][];
  strong: [number, number][];
  xxx: [number, number][];
  apps: AppInterval[];
  corrections: SleepCorrection[];
  meta: SleepMaterialMeta | null;
  updatedAt: string;
}

/**
 * Merge foreground-app intervals: same category (or legacy
 * package) overlapping or touching spans fold into one,
 * different categories stay separate even when they
 * overlap (multi-window).
 */
export function mergeAppIntervals(
  previous: AppInterval[],
  incoming: AppInterval[],
): AppInterval[] {
  const all = [...previous, ...incoming]
    .filter(([start, end, pkg]) => end > start
      && end - start <= MAX_SPAN_MS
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

function parseMeta(value: unknown): SleepMaterialMeta | null {
  const entry = record(value);
  if (!entry) return null;
  const generatedAt = epochMs(entry.generatedAt) ?? 0;
  if (generatedAt <= 0) return null;
  const appIntervals = Number(entry.appIntervals ?? 0);
  return {
    usageAccess: entry.usageAccess === true,
    appIntervals: Number.isFinite(appIntervals)
      ? Math.max(0, Math.min(MAX_APP_INTERVALS,
          Math.round(appIntervals))) : 0,
    generatedAt,
  };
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
  const knownKeys = ["intervals", "touch", "strong", "xxx",
    "apps", "corrections", "meta"];
  if (!input || !knownKeys.some((key) => key in input)) {
    return json({ error: "invalid screen payload" },
      { status: 400 });
  }
  const previous = await readJson<Partial<SleepMaterial>>(
    env, SCREEN_KEY);
  const now = Date.now();
  const incomingCorrections: SleepCorrection[] = [];
  if (Array.isArray(input.corrections)) {
    for (const value of input.corrections.slice(0, MAX_DAYS)) {
      const correction = parseSleepCorrection(value, now);
      if (correction) incomingCorrections.push(correction);
    }
  }
  const previousCorrections: SleepCorrection[] = [];
  for (const value of previous?.corrections ?? []) {
    const correction = parseSleepCorrection(value, now);
    if (correction) previousCorrections.push(correction);
  }
  // Meta only moves forward: a stale payload must not make
  // a granted material set look ungranted (or vice versa).
  const incomingMeta = parseMeta(input.meta);
  const previousMeta = parseMeta(previous?.meta);
  const meta = incomingMeta && (!previousMeta
      || incomingMeta.generatedAt >= previousMeta.generatedAt)
    ? incomingMeta : previousMeta;
  // Each material set merges independently; a key the
  // sender did not include keeps the stored set, so an old
  // app version cannot erase touch / XXX / app material.
  const material: SleepMaterial = {
    intervals: mergeScreenIntervals(
      previous?.intervals ?? [],
      parseSpanSet(input.intervals) ?? []),
    touch: mergeScreenIntervals(previous?.touch ?? [],
      parseSpanSet(input.touch) ?? []),
    strong: mergeScreenIntervals(previous?.strong ?? [],
      parseSpanSet(input.strong) ?? []),
    xxx: mergeScreenIntervals(previous?.xxx ?? [],
      parseSpanSet(input.xxx) ?? []),
    apps: mergeAppIntervals(previous?.apps ?? [],
      parseAppSet(input.apps) ?? []),
    corrections: mergeSleepCorrections(
      previousCorrections, incomingCorrections),
    meta,
    updatedAt: new Date().toISOString(),
  };
  await env.DATA_BUCKET.put(SCREEN_KEY,
    JSON.stringify(material),
    { httpMetadata: { contentType: "application/json" } });
  return json({ ok: true,
    intervals: material.intervals.length,
    touch: material.touch.length,
    strong: material.strong.length,
    xxx: material.xxx.length,
    apps: material.apps.length,
    corrections: material.corrections.length });
}

export async function readSleepScreen(env: Env): Promise<Response> {
  const stored = await readJson<Partial<SleepMaterial>>(
    env, SCREEN_KEY);
  return json({
    intervals: stored?.intervals ?? [],
    touch: stored?.touch ?? [],
    strong: stored?.strong ?? [],
    xxx: stored?.xxx ?? [],
    apps: stored?.apps ?? [],
    corrections: stored?.corrections ?? [],
    meta: stored?.meta ?? null,
    updatedAt: stored?.updatedAt ?? "",
  });
}
