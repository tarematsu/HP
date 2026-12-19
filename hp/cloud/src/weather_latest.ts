import { json } from "./http";
import { readState } from "./snapshot";
import type { Env } from "./sources";

/**
 * Latest native-dashboard weather for the くらし app.
 *
 * The native HomePanel dashboard and this endpoint share the
 * one `weather` state row the cloud refreshes for the
 * dashboard (WeatherNews hourly forecast, 12-hour window), so
 * the phone shows the same numbers as the native panel
 * instead of fetching a second provider. Read-only: one D1
 * row read, no writes. The app falls back to its on-device
 * Open-Meteo fetch when this is missing or stale.
 */
export interface WeatherLatest {
  city: string;
  forecastDate: string;
  startHour: number;
  windowStartAt: string;
  hourly: Record<string, unknown>;
  generatedAt: string;
  fetchedAt: number;
  status: string;
}

export function weatherLatestPayload(
  payload: string,
  fetchedAt: number,
  status: string,
): WeatherLatest | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const row = parsed as Record<string, unknown>;
  const hourly = row.hourly;
  if (!hourly || typeof hourly !== "object" || Array.isArray(hourly)
      || Object.keys(hourly).length === 0) {
    return null;
  }
  const startHour = row.startHour;
  const windowStartAt = row.windowStartAt;
  const generatedAt = row.generatedAt;
  if (typeof startHour !== "number" || !Number.isFinite(startHour)
      || typeof windowStartAt !== "string" || !windowStartAt
      || typeof generatedAt !== "string" || !generatedAt) {
    return null;
  }
  return {
    city: typeof row.city === "string" ? row.city : "",
    forecastDate: typeof row.forecastDate === "string"
      ? row.forecastDate
      : "",
    startHour,
    windowStartAt,
    hourly: hourly as Record<string, unknown>,
    generatedAt,
    fetchedAt,
    status,
  };
}

export async function readWeatherLatest(env: Env): Promise<Response> {
  const row = await readState(env, "weather");
  if (!row) {
    return json({ error: "weather unavailable" }, { status: 503 });
  }
  const latest = weatherLatestPayload(
    row.payload, row.fetched_at, row.status);
  if (!latest) {
    return json({ error: "weather unavailable" }, { status: 503 });
  }
  return json(latest);
}
