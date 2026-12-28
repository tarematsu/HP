import { markStateChanged } from "./state_generation";
import type { StateRow } from "./snapshot";
import type { Env } from "./sources";
import type { TelemetrySample } from "./telemetry_bucket";

const ENVIRONMENT_STATE_KEY = "environment/v2/latest.json";
const ENVIRONMENT_ARCHIVE_PREFIX = "environment/v2/archive/";
const ENVIRONMENT_BUCKET_MS = 15 * 60_000;
// latest.json stays a rolling 24h window so dashboard / notification
// payloads never grow. Long-term history lives in per-day archive
// objects (environment/v2/archive/<deviceId>/<YYYY-MM-DD>.json, JST
// dates) that are rewritten from the rolling window on every merge
// and never expire, so the panel graph can read months of
// CO2 / temperature history. One archive object is ~96 buckets (~7KB),
// roughly 2.5MB per device-year; D1 writes are unchanged.
const ENVIRONMENT_HISTORY_MS = 24 * 60 * 60_000;
const JST_OFFSET_MS = 9 * 60 * 60_000;
const MAX_CAS_ATTEMPTS = 4;
const MAX_RECENT_RECEIPTS = 64;
const CACHE_TTL_MS = 30_000;
const HEX_DIGITS = "0123456789abcdef";
const UTF8_ENCODER = new TextEncoder();

interface StoredBucket {
  bucketAt: number;
  sampleCount: number;
  co2Sum: number;
  co2Count: number;
  temperatureSum: number;
  temperatureCount: number;
  humiditySum: number;
  humidityCount: number;
}

interface StoredDevice {
  deviceId: string;
  buckets: StoredBucket[];
}

interface StoredReceipt {
  sequence: number;
  signature: string;
}

interface EnvironmentDocument {
  schemaVersion: 2;
  selectedDeviceId: string;
  lastSequences: Record<string, number>;
  recentReceipts: Record<string, StoredReceipt[]>;
  devices: Record<string, StoredDevice>;
  row: StateRow;
}

export interface EnvironmentMergeResult {
  accepted: number;
  acknowledgedSequences: number[];
  lastSequence: number;
}

interface CachedEnvironmentRow {
  expiresAt: number;
  row: StateRow | null;
}

const ENVIRONMENT_CACHE = new WeakMap<object, CachedEnvironmentRow>();

function cacheKey(env: Env): object | null {
  return env.DATA_BUCKET ? env.DATA_BUCKET as unknown as object : null;
}

export function invalidateR2EnvironmentCache(env: Env): void {
  const key = cacheKey(env);
  if (key) ENVIRONMENT_CACHE.delete(key);
}

function bucketKey(observedAt: number): number {
  return Math.floor(observedAt / ENVIRONMENT_BUCKET_MS) * ENVIRONMENT_BUCKET_MS;
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function validBucket(value: unknown): value is StoredBucket {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Number.isSafeInteger(row.bucketAt)
    && nonNegativeInteger(row.sampleCount)
    && finiteNumber(row.co2Sum)
    && nonNegativeInteger(row.co2Count)
    && finiteNumber(row.temperatureSum)
    && nonNegativeInteger(row.temperatureCount)
    && finiteNumber(row.humiditySum)
    && nonNegativeInteger(row.humidityCount);
}

function validReceipt(value: unknown): value is StoredReceipt {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Number.isSafeInteger(row.sequence)
    && Number(row.sequence) > 0
    && typeof row.signature === "string";
}

function validStateRow(value: unknown): value is StateRow {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return row.source === "environment"
    && finiteNumber(row.version)
    && typeof row.payload === "string"
    && (row.observed_at === null || finiteNumber(row.observed_at))
    && finiteNumber(row.fetched_at)
    && (row.last_success_at === null || finiteNumber(row.last_success_at))
    && ["ok", "stale", "error"].includes(String(row.status))
    && (row.error === null || typeof row.error === "string")
    && (row.content_hash === null || typeof row.content_hash === "string");
}

function parseDocument(value: unknown): EnvironmentDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const root = value as Record<string, unknown>;
  if (root.schemaVersion !== 2 || typeof root.selectedDeviceId !== "string" || !validStateRow(root.row)) {
    return null;
  }
  if (!root.lastSequences || typeof root.lastSequences !== "object" || Array.isArray(root.lastSequences)) {
    return null;
  }
  if (!root.devices || typeof root.devices !== "object" || Array.isArray(root.devices)) return null;

  const lastSequences: Record<string, number> = {};
  for (const [deviceId, raw] of Object.entries(root.lastSequences as Record<string, unknown>)) {
    const sequence = Number(raw);
    if (!Number.isSafeInteger(sequence) || sequence < 0) return null;
    lastSequences[deviceId] = sequence;
  }

  const recentReceipts: Record<string, StoredReceipt[]> = {};
  if (root.recentReceipts !== undefined) {
    if (!root.recentReceipts || typeof root.recentReceipts !== "object" || Array.isArray(root.recentReceipts)) {
      return null;
    }
    for (const [deviceId, raw] of Object.entries(root.recentReceipts as Record<string, unknown>)) {
      if (!Array.isArray(raw) || !raw.every(validReceipt)) return null;
      recentReceipts[deviceId] = raw
        .map(receipt => ({ sequence: Number(receipt.sequence), signature: receipt.signature }))
        .sort((left, right) => left.sequence - right.sequence)
        .slice(-MAX_RECENT_RECEIPTS);
    }
  }

  const devices: Record<string, StoredDevice> = {};
  for (const [deviceId, raw] of Object.entries(root.devices as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const device = raw as Record<string, unknown>;
    if (device.deviceId !== deviceId || !Array.isArray(device.buckets) || !device.buckets.every(validBucket)) {
      return null;
    }
    devices[deviceId] = {
      deviceId,
      buckets: device.buckets.map(bucket => ({ ...bucket } as StoredBucket)),
    };
  }

  return {
    schemaVersion: 2,
    selectedDeviceId: root.selectedDeviceId,
    lastSequences,
    recentReceipts,
    devices,
    row: { ...root.row },
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", UTF8_ENCODER.encode(value)));
  let output = "";
  for (const byte of digest) {
    output += HEX_DIGITS.charAt(byte >>> 4) + HEX_DIGITS.charAt(byte & 0x0f);
  }
  return output;
}

function sampleSignature(sample: TelemetrySample): string {
  return JSON.stringify([
    sample.observedAt,
    sample.co2 ?? null,
    sample.temperature ?? null,
    sample.humidity ?? null,
    sample.temperatureCorrected ?? null,
    sample.humidityCorrected ?? null,
  ]);
}

function addSample(bucket: StoredBucket, sample: TelemetrySample): void {
  bucket.sampleCount += 1;
  if (sample.co2 !== undefined) {
    bucket.co2Sum += sample.co2;
    bucket.co2Count += 1;
  }
  const temperature = sample.temperatureCorrected ?? sample.temperature;
  if (temperature !== undefined) {
    bucket.temperatureSum += temperature;
    bucket.temperatureCount += 1;
  }
  const humidity = sample.humidityCorrected ?? sample.humidity;
  if (humidity !== undefined) {
    bucket.humiditySum += humidity;
    bucket.humidityCount += 1;
  }
}

function historyPoint(bucket: StoredBucket): Record<string, number | null> {
  return {
    t: bucket.bucketAt,
    co2: bucket.co2Count > 0 ? Math.round(bucket.co2Sum / bucket.co2Count) : null,
    temperature: bucket.temperatureCount > 0
      ? Number((bucket.temperatureSum / bucket.temperatureCount).toFixed(2))
      : null,
    humidity: bucket.humidityCount > 0
      ? Number((bucket.humiditySum / bucket.humidityCount).toFixed(2))
      : null,
  };
}

function copyDevices(previous: EnvironmentDocument | null): Record<string, StoredDevice> {
  const devices: Record<string, StoredDevice> = {};
  for (const [id, device] of Object.entries(previous?.devices ?? {})) {
    devices[id] = { deviceId: id, buckets: device.buckets.map(bucket => ({ ...bucket })) };
  }
  return devices;
}

function copyRecentReceipts(previous: EnvironmentDocument | null): Record<string, StoredReceipt[]> {
  const receipts: Record<string, StoredReceipt[]> = {};
  for (const [id, entries] of Object.entries(previous?.recentReceipts ?? {})) {
    receipts[id] = entries.map(entry => ({ ...entry }));
  }
  return receipts;
}

function stateContentChanged(previous: StateRow | null, next: StateRow): boolean {
  return !previous
    || previous.version !== next.version
    || previous.status !== next.status
    || previous.error !== next.error
    || previous.content_hash !== next.content_hash;
}

async function nextDocument(
  previous: EnvironmentDocument | null,
  env: Env,
  deviceId: string,
  samples: readonly TelemetrySample[],
  now: number,
): Promise<EnvironmentDocument> {
  const devices = copyDevices(previous);
  const device = devices[deviceId] ?? { deviceId, buckets: [] };
  const byTime = new Map(device.buckets.map(bucket => [bucket.bucketAt, bucket]));
  for (const sample of samples) {
    const at = bucketKey(sample.observedAt);
    let bucket = byTime.get(at);
    if (!bucket) {
      bucket = {
        bucketAt: at,
        sampleCount: 0,
        co2Sum: 0,
        co2Count: 0,
        temperatureSum: 0,
        temperatureCount: 0,
        humiditySum: 0,
        humidityCount: 0,
      };
      byTime.set(at, bucket);
    }
    addSample(bucket, sample);
  }

  const cutoff = now - ENVIRONMENT_HISTORY_MS;
  device.buckets = [...byTime.values()]
    .filter(bucket => bucket.bucketAt >= cutoff)
    .sort((left, right) => left.bucketAt - right.bucketAt);
  devices[deviceId] = device;
  for (const stored of Object.values(devices)) {
    stored.buckets = stored.buckets
      .filter(bucket => bucket.bucketAt >= cutoff)
      .sort((left, right) => left.bucketAt - right.bucketAt);
  }

  const configuredPrimary = env.HOMEPANEL_PRIMARY_DEVICE_ID?.trim() ?? "";
  const previousSelected = previous?.selectedDeviceId ?? "";
  const selectedDeviceId = devices[configuredPrimary]
    ? configuredPrimary
    : devices[previousSelected]
      ? previousSelected
      : deviceId;
  const publicDevices = Object.fromEntries(Object.entries(devices).map(([id, stored]) => [
    id,
    {
      deviceId: id,
      bucketMinutes: ENVIRONMENT_BUCKET_MS / 60_000,
      history: stored.buckets.map(historyPoint),
    },
  ]));
  const selected = publicDevices[selectedDeviceId] ?? {
    deviceId: selectedDeviceId,
    bucketMinutes: ENVIRONMENT_BUCKET_MS / 60_000,
    history: [],
  };
  const payload = JSON.stringify({
    deviceId: selected.deviceId,
    bucketMinutes: selected.bucketMinutes,
    history: selected.history,
    devices: publicDevices,
  });
  const contentHash = await sha256Hex(payload);
  const previousRow = previous?.row ?? null;
  const version = previousRow
    ? previousRow.version + (previousRow.content_hash === contentHash ? 0 : 1)
    : 1;
  const sampleObservedAt = samples.reduce(
    (maximum, sample) => Math.max(maximum, sample.observedAt),
    0,
  );
  const observedAt = Math.max(Number(previousRow?.observed_at ?? 0), sampleObservedAt) || now;
  const lastSequences = { ...(previous?.lastSequences ?? {}) };
  const highest = samples.reduce(
    (maximum, sample) => Math.max(maximum, sample.sequence),
    lastSequences[deviceId] ?? 0,
  );
  lastSequences[deviceId] = highest;

  const recentReceipts = copyRecentReceipts(previous);
  const receiptBySequence = new Map(
    (recentReceipts[deviceId] ?? []).map(receipt => [receipt.sequence, receipt.signature]),
  );
  for (const sample of samples) receiptBySequence.set(sample.sequence, sampleSignature(sample));
  recentReceipts[deviceId] = [...receiptBySequence.entries()]
    .sort((left, right) => left[0] - right[0])
    .slice(-MAX_RECENT_RECEIPTS)
    .map(([sequence, signature]) => ({ sequence, signature }));

  return {
    schemaVersion: 2,
    selectedDeviceId,
    lastSequences,
    recentReceipts,
    devices,
    row: {
      source: "environment",
      version,
      payload,
      observed_at: observedAt,
      fetched_at: now,
      last_success_at: now,
      status: "ok",
      error: null,
      content_hash: contentHash,
    },
  };
}

export function environmentArchiveKey(deviceId: string, bucketAt: number): string {
  const date = new Date(bucketAt + JST_OFFSET_MS).toISOString().slice(0, 10);
  return `${ENVIRONMENT_ARCHIVE_PREFIX}${deviceId}/${date}.json`;
}

/**
 * Rewrite the per-day archive objects for every JST date still in
 * the rolling window. Derived from the authoritative bucket sums,
 * so rewrites are idempotent and late samples within the window
 * still land in the archive; once a date leaves the window its
 * archive object is final and kept indefinitely. Failures are
 * logged, not thrown: the next accepted merge re-archives the
 * whole window, so a transient R2 error self-heals.
 */
async function archiveEnvironmentDays(
  bucket: R2Bucket,
  document: EnvironmentDocument,
  now: number,
): Promise<void> {
  const writes: Promise<unknown>[] = [];
  for (const device of Object.values(document.devices)) {
    const byDate = new Map<string, StoredBucket[]>();
    for (const stored of device.buckets) {
      const key = environmentArchiveKey(device.deviceId, stored.bucketAt);
      const group = byDate.get(key);
      if (group) group.push(stored);
      else byDate.set(key, [stored]);
    }
    for (const [key, buckets] of byDate) {
      writes.push((async () => {
        // Union with the existing archive (2026-12-28 fix):
        // rewriting a day from the rolling 24h window alone
        // shrank yesterday's archive as the window slid, so
        // the panel graph only ever showed ~24h. Existing
        // points stay; window buckets win on overlap.
        const byTime = new Map<number, EnvironmentHistoryPoint>();
        try {
          const existing = await bucket.get(key);
          const parsed = existing
            ? await existing.json<unknown>() as
              Record<string, unknown> | null
            : null;
          if (parsed && Array.isArray(parsed.history)) {
            for (const value of parsed.history) {
              if (!value || typeof value !== "object") continue;
              const row = value as Record<string, unknown>;
              if (!finiteNumber(row.t)) continue;
              if (environmentArchiveKey(device.deviceId, row.t) !== key) continue;
              byTime.set(row.t, {
                t: row.t,
                co2: finiteNumber(row.co2) ? Math.round(row.co2) : null,
                temperature: finiteNumber(row.temperature)
                  ? row.temperature : null,
                humidity: finiteNumber(row.humidity) ? row.humidity : null,
              });
            }
          }
        } catch { /* corrupt archive: window points still land */ }
        for (const stored of buckets) {
          byTime.set(stored.bucketAt, {
            ...historyPoint(stored), t: stored.bucketAt,
          } as EnvironmentHistoryPoint);
        }
        const body = JSON.stringify({
          schemaVersion: 1,
          deviceId: device.deviceId,
          date: key.slice(-15, -5),
          bucketMinutes: ENVIRONMENT_BUCKET_MS / 60_000,
          history: [...byTime.values()].sort((a, b) => a.t - b.t),
        });
        await bucket.put(key, body, {
          httpMetadata: { contentType: "application/json" },
          customMetadata: { schemaVersion: "1", updatedAt: String(now) },
        });
      })());
    }
  }
  const results = await Promise.allSettled(writes);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error(
        "R2 environment archive write failed",
        result.reason instanceof Error ? result.reason.message : String(result.reason),
      );
    }
  }
}

async function readDocument(
  bucket: R2Bucket,
): Promise<{ document: EnvironmentDocument | null; etag: string | null }> {
  const object = await bucket.get(ENVIRONMENT_STATE_KEY);
  if (!object) return { document: null, etag: null };
  const parsed = parseDocument(await object.json<unknown>());
  if (!parsed) throw new Error("R2 environment state is invalid");
  return { document: parsed, etag: object.etag };
}

export async function readR2EnvironmentState(env: Env): Promise<StateRow | null> {
  const bucket = env.DATA_BUCKET;
  if (!bucket) return null;
  const key = bucket as unknown as object;
  const cached = ENVIRONMENT_CACHE.get(key);
  const now = Date.now();
  if (cached && cached.expiresAt > now) return cached.row;
  try {
    const { document } = await readDocument(bucket);
    const row = document?.row ?? null;
    ENVIRONMENT_CACHE.set(key, { expiresAt: now + CACHE_TTL_MS, row });
    return row;
  } catch (error) {
    console.error("R2 environment read failed", error instanceof Error ? error.message : String(error));
    return null;
  }
}

export async function mergeR2EnvironmentTelemetry(
  env: Env,
  deviceId: string,
  samples: readonly TelemetrySample[],
  now: number,
): Promise<EnvironmentMergeResult> {
  const bucket = env.DATA_BUCKET;
  if (!bucket) throw new Error("DATA_BUCKET is not configured");

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const { document, etag } = await readDocument(bucket);
    const previousSequence = document?.lastSequences[deviceId] ?? 0;
    const priorReceipts = new Map(
      (document?.recentReceipts[deviceId] ?? []).map(receipt => [receipt.sequence, receipt.signature]),
    );
    const acknowledged = new Set<number>();
    const ordered = [...samples].sort((left, right) => left.sequence - right.sequence);
    const unique: TelemetrySample[] = [];
    for (const sample of ordered) {
      if (sample.sequence <= previousSequence) {
        if (priorReceipts.get(sample.sequence) === sampleSignature(sample)) {
          acknowledged.add(sample.sequence);
        }
        continue;
      }
      if (unique.at(-1)?.sequence !== sample.sequence) unique.push(sample);
    }
    if (!unique.length) {
      // Retried batch: still re-archive the window so an earlier
      // archive write failure heals without new samples.
      if (document) await archiveEnvironmentDays(bucket, document, now);
      return {
        accepted: 0,
        acknowledgedSequences: [...acknowledged].sort((left, right) => left - right),
        lastSequence: previousSequence,
      };
    }

    const next = await nextDocument(document, env, deviceId, unique, now);
    const stored = await bucket.put(ENVIRONMENT_STATE_KEY, JSON.stringify(next), {
      onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "application/json" },
      customMetadata: {
        schemaVersion: "2",
        updatedAt: String(now),
      },
    });
    if (!stored) continue;

    await archiveEnvironmentDays(bucket, next, now);
    ENVIRONMENT_CACHE.set(bucket as unknown as object, {
      expiresAt: now + CACHE_TTL_MS,
      row: next.row,
    });
    if (stateContentChanged(document?.row ?? null, next.row)) markStateChanged(env);
    const lastSequence = next.lastSequences[deviceId] ?? previousSequence;
    for (const sample of unique) acknowledged.add(sample.sequence);
    return {
      accepted: unique.length,
      acknowledgedSequences: [...acknowledged].sort((left, right) => left - right),
      lastSequence,
    };
  }
  throw new Error("R2 environment update conflicted repeatedly");
}

export interface EnvironmentHistoryPoint {
  t: number;
  co2: number | null;
  temperature: number | null;
  humidity: number | null;
}

/**
 * Long-term environment history for the panel graph:
 * merges the per-day archive objects (kept indefinitely)
 * with the rolling 24h window, deduplicated by bucket.
 * Read-only R2 gets (one per day in range); no D1 access.
 */
export async function readR2EnvironmentHistory(
  env: Env,
  days: number,
  now: number,
): Promise<EnvironmentHistoryPoint[] | null> {
  const bucket = env.DATA_BUCKET;
  if (!bucket) return null;
  const boundedDays = Math.max(1, Math.min(62, Math.floor(days) || 14));
  let document: EnvironmentDocument | null;
  try {
    ({ document } = await readDocument(bucket));
  } catch (error) {
    console.error("R2 environment history read failed",
      error instanceof Error ? error.message : String(error));
    return null;
  }
  if (!document) return null;
  const deviceId = document.selectedDeviceId;
  const cutoff = now - boundedDays * 24 * 60 * 60_000;
  const byTime = new Map<number, EnvironmentHistoryPoint>();
  const addPoint = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const row = value as Record<string, unknown>;
    const t = finiteNumber(row.t) ? row.t : null;
    if (t === null || t < cutoff || t > now + ENVIRONMENT_BUCKET_MS) return;
    byTime.set(t, {
      t,
      co2: finiteNumber(row.co2) ? Math.round(row.co2) : null,
      temperature: finiteNumber(row.temperature) ? row.temperature : null,
      humidity: finiteNumber(row.humidity) ? row.humidity : null,
    });
  };
  // Archive objects for each JST date in range (missing dates
  // before archiving started are simply absent).
  const keys: string[] = [];
  for (let offset = boundedDays; offset >= 0; offset -= 1) {
    keys.push(environmentArchiveKey(
      deviceId, now - offset * 24 * 60 * 60_000));
  }
  const objects = await Promise.all(
    [...new Set(keys)].map(key => bucket.get(key).catch(() => null)));
  for (const object of objects) {
    if (!object) continue;
    try {
      const parsed = await object.json<unknown>() as
        Record<string, unknown> | null;
      if (parsed && Array.isArray(parsed.history)) {
        for (const point of parsed.history) addPoint(point);
      }
    } catch {
      // A corrupt archive day must not sink the whole range.
    }
  }
  // The rolling window is authoritative for the last 24h
  // (archive rewrites lag a merge behind at most).
  const device = document.devices[deviceId];
  if (device) {
    for (const stored of device.buckets) addPoint(historyPoint(stored));
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}
