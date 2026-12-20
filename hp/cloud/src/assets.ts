import { json } from "./http";
import { etagJsonResponse } from "./response";
import type { Env } from "./sources";

// Asset snapshot pushed once a day by the Muse job that reads Money
// Forward ME (balances + holdings). Stored only in R2
// (assets/latest.json); D1 is never touched. History points are
// merged by date across pushes so the app can draw a total-assets
// graph that accumulates over time; the job may also backfill past
// dates from Money Forward balances in one push.
//
// Contract: POST /v1/assets with the job-only ASSETS_TOKEN;
// GET /v1/assets as a paired device (see pairing.ts).
// Body: { total_yen, day_change_yen?, categories: [{ name,
// amount_yen, accounts: [{ name, amount_yen }] }], holdings:
// [{ name, category, institution, account, value_yen }], history:
// [{ date: "YYYY-MM-DD", total_yen }], updated_at }
// Amounts may be negative (liabilities).

const KEY = "assets/latest.json";
const MAX_CATEGORIES = 32;
const MAX_ACCOUNTS = 64;
const MAX_HOLDINGS = 500;
const MAX_HISTORY = 400;
// Net-asset history starts 2026-12-19 (user request): older
// points are truncated on merge and never displayed.
export const HISTORY_START_DATE = "2026-12-19";
const MAX_NAME_CHARS = 128;
const MAX_YEN = 1_000_000_000_000;

export interface AssetAccount { name: string; amountYen: number }
export interface AssetCategory {
  name: string;
  amountYen: number;
  accounts: AssetAccount[];
}
export interface AssetHolding {
  name: string;
  category: string;
  institution: string;
  account: string;
  valueYen: number;
}
export interface AssetHistoryPoint { date: string; totalYen: number }
export interface AssetDebt {
  name: string;
  // rakuten-sliding | smbc-revolving | smbc-normal (app simulation)
  kind: string;
  balanceYen: number;
  monthlyPaymentYen: number;
  principalYen: number;
  feeYen: number;
  rateBps: number;
  nextPaymentDate: string;
}
export interface AssetRecurringPayment {
  name: string;
  amountYen: number;
  bank: string;
  nextPaymentDate: string;
  intervalMonths: number;
  // Nominal debit day (e.g. 27 for 家賃・奨学金 whose Dec debit
  // shifts to the 28th); the app uses it to project next
  // month's occurrence into 来月支払い. 0 = use nextPaymentDate.
  dayOfMonth: number;
}
export interface AssetPaidPayment {
  name: string;
  amountYen: number;
  bank: string;
  date: string;
  detail: string;
}
export interface AssetTransfer {
  name: string;
  amountYen: number;
  fromBank: string;
  toBank: string;
  debitDate: string;
  creditDate: string;
  // true: already executed and reflected in both bank
  // balances (臨時送金など). Shown as 実施済み movement
  // rows only; never adjusts cumulative balances again.
  // false/absent: scheduled (定額自動入金), adjusts the
  // per-bank projection on debit/credit dates.
  settled: boolean;
  // Per-side execution: a 定額自動入金 debited in December
  // and credited in January is debitSettled only while in
  // transit. settled === debitSettled && creditSettled.
  debitSettled: boolean;
  creditSettled: boolean;
}
export interface AssetIncome {
  name: string;
  amountYen: number;
  bank: string;
  date: string;
  // true: Money Forward actual after payday; false: previous
  // year's actual as a reference value before payday.
  actual: boolean;
}
export interface AssetSnapshot {
  totalYen: number;
  dayChangeYen: number | null;
  categories: AssetCategory[];
  holdings: AssetHolding[];
  debts: AssetDebt[];
  recurringPayments: AssetRecurringPayment[];
  // Payments already debited this month (支払い済み): shown in
  // the payment list and included in the group total, but not
  // in the surplus / sufficiency projection (already in cash).
  paidPayments: AssetPaidPayment[];
  // Inter-account transfers (e.g. Olive 定額自動入金): shown
  // as movement rows, adjust per-bank cumulative balances on
  // debit/credit dates, never counted in surplus totals.
  transfers: AssetTransfer[];
  incomes: AssetIncome[];
  history: AssetHistoryPoint[];
  // Date the bank balances are as of (yyyy-MM-dd, "" if the
  // aggregation did not send it). Transfer repair compares
  // debit/credit dates against this, never against today:
  // a stale snapshot's balances do not include later moves.
  balanceAsOf: string;
  updatedAt: string;
}

function yen(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && Math.abs(parsed) <= MAX_YEN
    ? parsed
    : null;
}

function name(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= MAX_NAME_CHARS ? text : null;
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

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function parseAssetSnapshot(
  body: unknown,
  now: number,
): AssetSnapshot | null {
  const input = record(body);
  if (!input) return null;
  const totalYen = yen(input.total_yen);
  if (totalYen === null) return null;
  const dayChangeYen = input.day_change_yen === undefined
      || input.day_change_yen === null
    ? null
    : yen(input.day_change_yen);
  if (input.day_change_yen != null && dayChangeYen === null) return null;

  const categories: AssetCategory[] = [];
  if (!Array.isArray(input.categories)) return null;
  for (const value of input.categories.slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const categoryName = name(entry.name);
    const amountYen = yen(entry.amount_yen);
    if (!categoryName || amountYen === null
        || !Array.isArray(entry.accounts)) return null;
    const accounts: AssetAccount[] = [];
    for (const accountValue of entry.accounts.slice(0, MAX_ACCOUNTS)) {
      const account = record(accountValue);
      if (!account) return null;
      const accountName = name(account.name);
      const accountAmount = yen(account.amount_yen);
      if (!accountName || accountAmount === null) return null;
      accounts.push({ name: accountName, amountYen: accountAmount });
    }
    categories.push({ name: categoryName, amountYen, accounts });
  }

  const holdings: AssetHolding[] = [];
  if (!Array.isArray(input.holdings)) return null;
  for (const value of input.holdings.slice(0, MAX_HOLDINGS)) {
    const entry = record(value);
    if (!entry) return null;
    const holdingName = name(entry.name);
    const valueYen = yen(entry.value_yen);
    if (!holdingName || valueYen === null) return null;
    holdings.push({
      name: holdingName,
      category: name(entry.category) ?? "",
      institution: name(entry.institution) ?? "",
      account: name(entry.account) ?? "",
      valueYen,
    });
  }

  const debts: AssetDebt[] = [];
  if (input.debts !== undefined && !Array.isArray(input.debts)) {
    return null;
  }
  for (const value of (input.debts ?? []).slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const debtName = name(entry.name);
    const balanceYen = yen(entry.balance_yen);
    const monthlyPaymentYen = yen(entry.monthly_payment_yen);
    const principalYen = yen(entry.principal_yen);
    const feeYen = yen(entry.fee_yen);
    const rateBps = yen(entry.rate_bps);
    const nextPaymentDate = entry.next_payment_date == null
      ? ""
      : validDate(entry.next_payment_date);
    if (!debtName || balanceYen === null || balanceYen < 0
        || monthlyPaymentYen === null || monthlyPaymentYen < 0
        || principalYen === null || principalYen < 0
        || feeYen === null || feeYen < 0
        || rateBps === null || rateBps < 0 || rateBps > 10000
        || nextPaymentDate === null) return null;
    const kind = typeof entry.kind === "string"
        && /^[a-z-]{1,32}$/.test(entry.kind)
      ? entry.kind
      : "rakuten-sliding";
    debts.push({
      name: debtName,
      kind,
      balanceYen,
      monthlyPaymentYen,
      principalYen,
      feeYen,
      rateBps,
      nextPaymentDate,
    });
  }

  const recurringPayments: AssetRecurringPayment[] = [];
  if (input.recurring_payments !== undefined
      && !Array.isArray(input.recurring_payments)) {
    return null;
  }
  for (const value of (input.recurring_payments ?? [])
      .slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const paymentName = name(entry.name);
    const amountYen = yen(entry.amount_yen);
    const bank = name(entry.bank) ?? "";
    const nextPaymentDate = validDate(entry.next_payment_date);
    const intervalMonths = entry.interval_months === undefined
      ? 1
      : yen(entry.interval_months);
    const dayOfMonth = entry.day_of_month === undefined
      ? 0
      : yen(entry.day_of_month);
    if (!paymentName || amountYen === null || amountYen <= 0
        || nextPaymentDate === null || intervalMonths === null
        || intervalMonths < 0 || intervalMonths > 12
        || dayOfMonth === null || dayOfMonth < 0
        || dayOfMonth > 31) return null;
    recurringPayments.push({
      name: paymentName,
      amountYen,
      bank,
      nextPaymentDate,
      intervalMonths,
      dayOfMonth,
    });
  }

  const paidPayments: AssetPaidPayment[] = [];
  if (input.paid_payments !== undefined
      && !Array.isArray(input.paid_payments)) {
    return null;
  }
  for (const value of (input.paid_payments ?? [])
      .slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const paymentName = name(entry.name);
    const amountYen = yen(entry.amount_yen);
    const bank = name(entry.bank) ?? "";
    const date = validDate(entry.date);
    const detail = typeof entry.detail === "string"
        && entry.detail.trim().length <= MAX_NAME_CHARS
      ? entry.detail.trim()
      : "";
    if (!paymentName || amountYen === null || amountYen <= 0
        || date === null) return null;
    paidPayments.push({ name: paymentName, amountYen, bank, date, detail });
  }

  const transfers: AssetTransfer[] = [];
  if (input.transfers !== undefined
      && !Array.isArray(input.transfers)) {
    return null;
  }
  for (const value of (input.transfers ?? [])
      .slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const transferName = name(entry.name);
    const amountYen = yen(entry.amount_yen);
    const fromBank = name(entry.from_bank);
    const toBank = name(entry.to_bank);
    const debitDate = validDate(entry.debit_date);
    const creditDate = validDate(entry.credit_date);
    if (!transferName || amountYen === null || amountYen <= 0
        || !fromBank || !toBank || debitDate === null
        || creditDate === null) return null;
    // Legacy settled:true meant both sides executed.
    let debitSettled = entry.debit_settled === true
      || entry.settled === true;
    let creditSettled = entry.credit_settled === true
      || entry.settled === true;
    // Self-repair (2026-12-20 double-count): an ad-hoc 送金
    // only exists because it was executed, so when both
    // dates are on/before the balance date it is already
    // inside both balances. An unsettled flag here would
    // count the money a second time; force settled.
    const balanceAsOf = validDate(input.balance_as_of) ?? "";
    if (transferName === "送金" && balanceAsOf
        && debitDate <= balanceAsOf
        && creditDate <= balanceAsOf) {
      debitSettled = true;
      creditSettled = true;
    }
    const key = [transferName, amountYen, fromBank, toBank,
      debitDate, creditDate].join("|");
    const existing = transfers.find((t) =>
      [t.name, t.amountYen, t.fromBank, t.toBank,
        t.debitDate, t.creditDate].join("|") === key);
    if (existing) {
      existing.debitSettled ||= debitSettled;
      existing.creditSettled ||= creditSettled;
      existing.settled = existing.debitSettled
        && existing.creditSettled;
      continue;
    }
    transfers.push({
      name: transferName, amountYen, fromBank, toBank,
      debitDate, creditDate,
      settled: debitSettled && creditSettled,
      debitSettled, creditSettled,
    });
  }

  const incomes: AssetIncome[] = [];
  if (input.incomes !== undefined && !Array.isArray(input.incomes)) {
    return null;
  }
  for (const value of (input.incomes ?? []).slice(0, MAX_CATEGORIES)) {
    const entry = record(value);
    if (!entry) return null;
    const incomeName = name(entry.name) ?? "給料";
    const amountYen = yen(entry.amount_yen);
    const bank = name(entry.bank) ?? "";
    const date = validDate(entry.date);
    if (amountYen === null || amountYen <= 0 || date === null) {
      return null;
    }
    incomes.push({
      name: incomeName,
      amountYen,
      bank,
      date,
      actual: entry.actual === true,
    });
  }

  const history: AssetHistoryPoint[] = [];
  if (input.history !== undefined && !Array.isArray(input.history)) {
    return null;
  }
  for (const value of (input.history ?? []).slice(0, MAX_HISTORY)) {
    const entry = record(value);
    if (!entry) return null;
    const date = validDate(entry.date);
    const pointTotal = yen(entry.total_yen);
    if (!date || pointTotal === null) return null;
    history.push({ date, totalYen: pointTotal });
  }

  // Self-repair: duplicate rows (aggregation retry / partial
  // update) must never double-count in the app projection.
  const dedupe = <T,>(rows: T[], key: (row: T) => string): T[] => {
    const seen = new Set<string>();
    return rows.filter((row) => {
      const k = key(row);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  const debtsDeduped = dedupe(debts,
    (d) => `${d.kind}|${d.name}|${d.nextPaymentDate}`);
  const recurringDeduped = dedupe(recurringPayments,
    (r) => `${r.name}|${r.bank}|${r.nextPaymentDate}|${r.amountYen}`);
  const paidDeduped = dedupe(paidPayments,
    (r) => `${r.name}|${r.bank}|${r.date}|${r.amountYen}`);
  const incomesDeduped = dedupe(incomes,
    (r) => `${r.name}|${r.bank}|${r.date}|${r.amountYen}`);
  // Invalid transfers are dropped, not stored: same-bank or
  // credit-before-debit moves cannot be real and would distort
  // per-bank projections. Credit settled without debit is
  // impossible in transit order; repair debit to settled.
  const transfersRepaired = transfers.filter((t) =>
    t.fromBank !== t.toBank && t.creditDate >= t.debitDate);
  for (const t of transfersRepaired) {
    if (t.creditSettled && !t.debitSettled) {
      t.debitSettled = true;
      t.settled = true;
    }
  }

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
    totalYen,
    dayChangeYen,
    categories,
    holdings,
    debts: debtsDeduped,
    recurringPayments: recurringDeduped,
    paidPayments: paidDeduped,
    transfers: transfersRepaired,
    incomes: incomesDeduped,
    history,
    balanceAsOf: (() => {
      const raw = validDate(input.balance_as_of) ?? "";
      const updatedDay = new Date(updatedAtMs + 9 * 3_600_000)
        .toISOString().slice(0, 10); // JST
      // A balance date after the aggregation itself is a clock
      // or format error; trusting it would force-settle moves
      // the balances do not contain yet.
      const graceDay = new Date(updatedAtMs + 33 * 3_600_000)
        .toISOString().slice(0, 10); // JST + 1 day grace
      return raw && raw <= graceDay ? raw : (raw ? updatedDay : "");
    })(),
    updatedAt: new Date(updatedAtMs).toISOString(),
  };
}

/** Merge history points by date (incoming wins), newest last. */
export function mergeHistory(
  previous: AssetHistoryPoint[],
  incoming: AssetHistoryPoint[],
): AssetHistoryPoint[] {
  const byDate = new Map<string, number>();
  for (const point of previous) {
    if (point.date >= HISTORY_START_DATE) {
      byDate.set(point.date, point.totalYen);
    }
  }
  for (const point of incoming) {
    if (point.date >= HISTORY_START_DATE) {
      byDate.set(point.date, point.totalYen);
    }
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .slice(-MAX_HISTORY)
    .map(([date, totalYen]) => ({ date, totalYen }));
}

async function readSnapshot(env: Env): Promise<AssetSnapshot | null> {
  if (!env.DATA_BUCKET) return null;
  try {
    const object = await env.DATA_BUCKET.get(KEY);
    if (!object) return null;
    return JSON.parse(await object.text()) as AssetSnapshot;
  } catch {
    return null;
  }
}

export async function receiveAssets(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!env.DATA_BUCKET) {
    return json({ error: "asset storage unavailable" }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, { status: 400 });
  }
  const snapshot = parseAssetSnapshot(body, Date.now());
  if (!snapshot) return json({ error: "invalid asset payload" }, { status: 400 });
  const previous = await readSnapshot(env);
  // Stale-overwrite guard: a delayed retry of an older payload
  // must not replace newer balances/payments.
  if (previous && Date.parse(previous.updatedAt)
      > Date.parse(snapshot.updatedAt)) {
    return json({ ok: true, stale: true,
      totalYen: previous.totalYen });
  }
  snapshot.history = mergeHistory(previous?.history ?? [], snapshot.history);
  await env.DATA_BUCKET.put(KEY, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json" },
  });
  return json({
    ok: true,
    totalYen: snapshot.totalYen,
    holdings: snapshot.holdings.length,
    history: snapshot.history.length,
  });
}

export async function readAssets(
  request: Request,
  env: Env,
): Promise<Response> {
  const snapshot = await readSnapshot(env);
  if (!snapshot) return json({ error: "no asset snapshot" }, { status: 404 });
  snapshot.history = mergeHistory(snapshot.history ?? [], []);
  // Repair-on-read: snapshots stored before a repair rule
  // existed get the same dedupe/transfer fixes on the way out,
  // so a broken stored payload heals without a re-aggregation.
  const dedupe = <T,>(rows: T[] | undefined,
      key: (row: T) => string): T[] => {
    const seen = new Set<string>();
    return (rows ?? []).filter((row) => {
      const k = key(row);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  snapshot.debts = dedupe(snapshot.debts,
    (d) => `${d.kind}|${d.name}|${d.nextPaymentDate}`);
  snapshot.recurringPayments = dedupe(snapshot.recurringPayments,
    (r) => `${r.name}|${r.bank}|${r.nextPaymentDate}|${r.amountYen}`);
  snapshot.paidPayments = dedupe(snapshot.paidPayments,
    (r) => `${r.name}|${r.bank}|${r.date}|${r.amountYen}`);
  snapshot.incomes = dedupe(snapshot.incomes,
    (r) => `${r.name}|${r.bank}|${r.date}|${r.amountYen}`);
  snapshot.transfers = (snapshot.transfers ?? []).filter((t) =>
    t.fromBank !== t.toBank && t.creditDate >= t.debitDate);
  for (const t of snapshot.transfers) {
    if (t.creditSettled && !t.debitSettled) {
      t.debitSettled = true;
      t.settled = true;
    }
    if (t.name === "送金" && snapshot.balanceAsOf
        && t.debitDate <= snapshot.balanceAsOf
        && t.creditDate <= snapshot.balanceAsOf) {
      t.debitSettled = true;
      t.creditSettled = true;
      t.settled = true;
    }
  }
  return etagJsonResponse(request, snapshot);
}
