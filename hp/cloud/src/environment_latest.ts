import {
  readR2EnvironmentHistory,
  readR2EnvironmentState,
} from "./environment_r2";
import { json } from "./http";
import { readState } from "./snapshot";
import type { Env } from "./sources";

/**
 * Lightweight latest room temperature / CO2 for the くらし
 * resident notification. The environment state payload holds
 * 15-minute history buckets (R2, fed by native telemetry);
 * only the newest bucket is exposed so the phone fetches a
 * few dozen bytes. Reads prefer R2 and fall back to the D1
 * state row; no D1 writes are added.
 */
export interface EnvironmentLatest {
  observedAt: number;
  temperature: number | null;
  humidity: number | null;
  co2: number | null;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : null;
}

export function latestEnvironmentPoint(
  payload: string,
  observedAt: number | null,
): EnvironmentLatest | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const history = (parsed as Record<string, unknown>).history;
  if (!Array.isArray(history)) return null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const point = history[index];
    if (!point || typeof point !== "object" || Array.isArray(point)) {
      continue;
    }
    const row = point as Record<string, unknown>;
    const temperature = finiteOrNull(row.temperature);
    const co2 = finiteOrNull(row.co2);
    if (temperature === null && co2 === null) continue;
    const at = finiteOrNull(row.t) ?? observedAt ?? 0;
    return {
      observedAt: at,
      temperature,
      humidity: finiteOrNull(row.humidity),
      co2: co2 === null ? null : Math.round(co2),
    };
  }
  return null;
}

export async function readEnvironmentLatest(
  env: Env,
): Promise<Response> {
  const row = await readR2EnvironmentState(env)
    ?? await readState(env, "environment");
  if (!row) return json({ error: "environment unavailable" },
    { status: 503 });
  const latest = latestEnvironmentPoint(row.payload,
    row.observed_at);
  if (!latest) return json({ error: "environment unavailable" },
    { status: 503 });
  return json(latest);
}

/**
 * Multi-day environment history (CO2 / temperature / humidity
 * 15-minute buckets) for the くらし sleep tab, which estimates
 * sleep on-device from the composite signals. Paired-device
 * read only; the archive behind it is kept indefinitely.
 */
export async function readEnvironmentHistory(
  env: Env,
  days: number,
): Promise<Response> {
  const history = await readR2EnvironmentHistory(
    env, days, Date.now());
  if (!history) return json({ error: "environment unavailable" },
    { status: 503 });
  return json({ bucketMinutes: 15, history });
}
