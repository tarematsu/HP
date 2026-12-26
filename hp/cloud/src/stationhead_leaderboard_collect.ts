import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./sources";
import { applyStationheadLeaderboardProbeInput } from "./stationhead_leaderboard_probe";

// Weekly Stationhead leaderboard collection from the cloud.
//
// The /weeklyLeaderboard API rejects guest sessions (audience: RealUser),
// and the device DOM snapshot path stopped when the tablet browser signed
// out, so the ranking froze. This worker already holds the real account
// login (STATIONHEAD_EMAIL / STATIONHEAD_PASSWORD secrets) and a Browser
// Rendering binding, so once a week it signs in, reads the leaderboard
// payload, and feeds the existing R2 + queue import path. Credentials and
// the session token never leave this worker; only the public ranking
// snapshot is stored. D1 cost: none here (import stays in
// sh-scheduled-collection-jobs).

const SIGN_IN_URL = "https://www.stationhead.com/sign-in";
const LEADERBOARD_PAGE_URL = "https://www.stationhead.com/leaderboard";
const LEADERBOARD_API_URL = "https://production1.stationhead.com/weeklyLeaderboard";
const MAX_ACCOUNTS = 100;
const BROWSER_TIMEOUT_MS = 45_000;

export interface LeaderboardRankingEntry {
  rank: number;
  username: string;
  streams: number | null;
  days: number | null;
}

export interface StationheadLeaderboardCollectResult {
  status: "dry-run" | "stored" | "unchanged";
  accounts: number;
  ranking: number;
  top: LeaderboardRankingEntry | null;
  payloadKeys: string[];
  accountKeys: string[];
  dateFields: Record<string, string | number>;
  probe?: Record<string, unknown>;
}

function metric(account: Record<string, unknown>, keys: string[]): number | null {
  const station = (account.station && typeof account.station === "object")
    ? account.station as Record<string, unknown>
    : {};
  for (const key of keys) {
    const value = account[key] ?? station[key];
    const parsed = Number(value);
    if (value != null && Number.isFinite(parsed) && parsed >= 0) return Math.round(parsed);
  }
  return null;
}

export function leaderboardRankingFromAccounts(accounts: unknown): LeaderboardRankingEntry[] {
  if (!Array.isArray(accounts)) return [];
  const ranking: LeaderboardRankingEntry[] = [];
  const seen = new Set<string>();
  for (const raw of accounts) {
    if (!raw || typeof raw !== "object") continue;
    const account = raw as Record<string, unknown>;
    const station = (account.station && typeof account.station === "object")
      ? account.station as Record<string, unknown>
      : {};
    const handle = String(account.handle ?? station.handle ?? "").trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(handle) || seen.has(handle.toLowerCase())) continue;
    seen.add(handle.toLowerCase());
    ranking.push({
      rank: ranking.length + 1,
      username: handle,
      streams: metric(account, ["streams", "listens", "plays", "total_listens", "weekly_streams", "stream_count"]),
      days: metric(account, ["days", "day_count", "active_days", "streak_days"]),
    });
    if (ranking.length >= MAX_ACCOUNTS) break;
  }
  return ranking;
}

// Monday 12:05 UTC (21:05 JST), just before the 12:17 UTC leaderboard
// import cron, plus a 13:05 UTC retry slot. The import dedupes unchanged
// content, so a retry after a successful collect stores nothing new.
export function shouldCollectStationheadLeaderboard(scheduledTime: number = Date.now()): boolean {
  const date = new Date(Number(scheduledTime) || Date.now());
  return date.getUTCDay() === 1
    && date.getUTCMinutes() === 5
    && (date.getUTCHours() === 12 || date.getUTCHours() === 13);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function dateFieldsOf(payload: Record<string, unknown>): Record<string, string | number> {
  const fields: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!/(date|week|start|end|period|updated|as_of)/i.test(key)) continue;
    if (typeof value === "string" || typeof value === "number") fields[key] = value;
  }
  return fields;
}

async function clickByText(page: any, pattern: RegExp): Promise<boolean> {
  return page.evaluate((source: string, flags: string) => {
    const re = new RegExp(source, flags);
    const g = globalThis as any;
    const elements = g.document.querySelectorAll(
      'button, [role="button"], a, input[type="button"], input[type="submit"]',
    );
    for (const element of elements) {
      const text = String(element.innerText || element.textContent || element.value || "")
        .replace(/\s+/g, " ").trim();
      const rect = element.getBoundingClientRect?.();
      if (!rect || rect.width <= 2 || rect.height <= 2) continue;
      if (re.test(text)) { element.click(); return true; }
    }
    return false;
  }, pattern.source, pattern.flags).catch(() => false);
}

async function visibleSelector(page: any, selector: string): Promise<boolean> {
  return page.evaluate((sel: string) => {
    const g = globalThis as any;
    for (const element of g.document.querySelectorAll(sel)) {
      const rect = element.getBoundingClientRect?.();
      if (rect && rect.width > 2 && rect.height > 2) return true;
    }
    return false;
  }, selector).catch(() => false);
}

export async function collectStationheadLeaderboard(
  env: Env,
  { dryRun = false, now = Date.now() }: { dryRun?: boolean; now?: number } = {},
): Promise<StationheadLeaderboardCollectResult> {
  const email = String(env.STATIONHEAD_EMAIL || "");
  const password = String(env.STATIONHEAD_PASSWORD || "");
  if (!env.BROWSER) throw new Error("leaderboard collect requires the BROWSER binding");
  if (!email || !password) throw new Error("leaderboard collect requires STATIONHEAD_EMAIL/STATIONHEAD_PASSWORD secrets");

  let stage = "launch";
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page: any = await browser.newPage();
    page.setDefaultTimeout(BROWSER_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(BROWSER_TIMEOUT_MS);
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.setExtraHTTPHeaders({ "accept-language": "ja-JP,ja;q=0.9,en;q=0.7" });

    let captured: { status: number; payload: Record<string, unknown> } | null = null;
    let authHeaders: Record<string, string> | null = null;
    page.on("request", (request: any) => {
      const url = String(request.url() || "");
      if (!url.startsWith("https://production1.stationhead.com/")) return;
      const headers = request.headers() || {};
      if (headers.authorization && headers["sth-device-uid"]) {
        authHeaders = {
          authorization: String(headers.authorization),
          "sth-device-uid": String(headers["sth-device-uid"]),
        };
      }
    });
    page.on("response", (response: any) => {
      if (!String(response.url() || "").includes("/weeklyLeaderboard")) return;
      response.json()
        .then((payload: unknown) => {
          if (payload && typeof payload === "object") {
            captured = { status: response.status(), payload: payload as Record<string, unknown> };
          }
        })
        .catch(() => {});
    });

    stage = "sign-in-page";
    await page.goto(SIGN_IN_URL, { waitUntil: "domcontentloaded", timeout: BROWSER_TIMEOUT_MS });
    await delay(2_500);

    stage = "email-form";
    await clickByText(page, /use email or phone|email or phone instead|メール|電話番号/i);
    await delay(1_500);
    const emailSelector = 'input[type="email"], input[autocomplete="email"], input[name*="email" i], input[id*="email" i], input[placeholder*="email" i]';
    if (!await visibleSelector(page, emailSelector)) {
      throw new Error(`leaderboard collect failed at ${stage}: email input not visible (${new URL(page.url()).pathname})`);
    }
    await page.type(emailSelector, email, { delay: 20 });

    const passwordSelector = 'input[type="password"], input[autocomplete="current-password"], input[placeholder*="password" i]';
    if (!await visibleSelector(page, passwordSelector)) {
      stage = "email-continue";
      await clickByText(page, /^(continue|next|続ける|次へ)$/i);
      await delay(2_000);
    }
    stage = "password-form";
    if (!await visibleSelector(page, passwordSelector)) {
      throw new Error(`leaderboard collect failed at ${stage}: password input not visible (${new URL(page.url()).pathname})`);
    }
    await page.type(passwordSelector, password, { delay: 20 });

    stage = "login-submit";
    const submitted = await clickByText(page, /^(log\s*in|sign\s*in|login|continue|next|ログイン|続ける|次へ)$/i);
    if (!submitted) await page.keyboard.press("Enter");
    await delay(6_000);

    stage = "leaderboard-page";
    await page.goto(LEADERBOARD_PAGE_URL, { waitUntil: "domcontentloaded", timeout: BROWSER_TIMEOUT_MS })
      .catch(() => null);
    for (let attempt = 0; attempt < 20 && !captured; attempt += 1) await delay(500);

    if (!captured && authHeaders) {
      stage = "leaderboard-api";
      const result = await page.evaluate(async (url: string, headers: Record<string, string>) => {
        const response = await fetch(url, { headers: { ...headers, accept: "application/json" } });
        return { status: response.status, text: (await response.text()).slice(0, 262_144) };
      }, LEADERBOARD_API_URL, authHeaders).catch(() => null);
      if (result) {
        try {
          const payload = JSON.parse(result.text) as Record<string, unknown>;
          captured = { status: result.status, payload };
        } catch { /* fall through to the error below */ }
      }
    }

    if (!captured) {
      throw new Error(`leaderboard collect failed at ${stage}: weeklyLeaderboard response not captured (${new URL(page.url()).pathname})`);
    }
    const { status, payload } = captured as { status: number; payload: Record<string, unknown> };
    const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    const ranking = leaderboardRankingFromAccounts(accounts);
    if (status !== 200 || ranking.length < MAX_ACCOUNTS) {
      throw new Error(`leaderboard collect failed at ${stage}: weeklyLeaderboard status=${status} accounts=${accounts.length} ranking=${ranking.length}`);
    }

    const firstAccount = accounts.find(item => item && typeof item === "object") as Record<string, unknown> | undefined;
    const summary: StationheadLeaderboardCollectResult = {
      status: "dry-run",
      accounts: accounts.length,
      ranking: ranking.length,
      top: ranking[0] ?? null,
      payloadKeys: Object.keys(payload).slice(0, 30),
      accountKeys: firstAccount ? Object.keys(firstAccount).slice(0, 30) : [],
      dateFields: dateFieldsOf(payload),
    };
    if (dryRun) return summary;

    stage = "store";
    const snapshot = {
      schema: 2,
      signed_in: true,
      leaderboard_ready: true,
      path: "/leaderboard",
      captured_at: now,
      ranking,
    };
    const probe = await applyStationheadLeaderboardProbeInput([{
      observed_at: now,
      source: "cloud-browser",
      page: LEADERBOARD_PAGE_URL,
      url: LEADERBOARD_API_URL,
      method: "GET",
      status: 200,
      content_type: "application/json",
      body: JSON.stringify(snapshot),
    }], env, "cloud-browser");
    if (probe.status !== 200) {
      throw new Error(`leaderboard collect failed at ${stage}: probe input status=${probe.status}`);
    }
    return {
      ...summary,
      status: probe.body.unchanged === true ? "unchanged" : "stored",
      probe: probe.body,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function manualAuthorized(request: Request, env: Env): boolean {
  const manualToken = String(env.LEADERBOARD_MANUAL_TOKEN || "");
  if (manualToken && request.headers.get("x-leaderboard-manual-token") === manualToken) return true;
  const adminToken = String(env.ADMIN_TOKEN || "");
  return Boolean(adminToken) && request.headers.get("authorization") === `Bearer ${adminToken}`;
}

export async function stationheadLeaderboardCollectResponse(request: Request, env: Env): Promise<Response> {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });
  }
  if (!manualAuthorized(request, env)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers });
  }
  // Manual runs default to dry-run so a mid-week check can never import a
  // partial week under the wrong Monday; the weekly schedule stores.
  const dryRun = new URL(request.url).searchParams.get("dry_run") !== "0";
  try {
    const result = await collectStationheadLeaderboard(env, { dryRun });
    return Response.json({ ok: true, dryRun, ...result }, { headers });
  } catch (error) {
    const message = String((error as Error)?.message || error)
      .replace(/Bearer\s+[^\s,;]+/gi, "Bearer [redacted]")
      .slice(0, 300);
    console.error(JSON.stringify({ event: "stationhead-leaderboard-collect-failed", error: message }));
    return Response.json({ ok: false, dryRun, error: message }, { status: 502, headers });
  }
}
