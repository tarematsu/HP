import { describe, expect, it } from "vitest";
import { authorizedAssetsWrite } from "../src/auth";
import { authorizedAssetsRead } from "../src/pairing";
import { mergeHistory, parseAssetSnapshot } from "../src/assets";
import type { Env } from "../src/sources";

const NOW = Date.parse("2026-12-19T08:00:00+09:00");

describe("asset snapshot payload", () => {
  it("normalizes a Money Forward snapshot", () => {
    expect(parseAssetSnapshot({
      total_yen: 1234567,
      day_change_yen: -8901,
      categories: [{
        name: "株式",
        amount_yen: 1000000,
        accounts: [{ name: "SBI証券", amount_yen: 1000000 }],
      }],
      recurring_payments: [{
        name: "家賃",
        amount_yen: 35330,
        bank: "ゆうちょ銀行",
        next_payment_date: "2026-12-28",
        interval_months: 1,
        day_of_month: 27,
      }],
      paid_payments: [{
        name: "水道代",
        amount_yen: 2438,
        bank: "ゆうちょ銀行",
        date: "2026-12-15",
      }],
      transfers: [{
        name: "定額自動入金（Olive）",
        amount_yen: 30000,
        from_bank: "ゆうちょ銀行",
        to_bank: "三井住友銀行",
        debit_date: "2026-12-28",
        credit_date: "2027-01-05",
      }, {
        name: "送金",
        amount_yen: 4700,
        from_bank: "ゆうちょ銀行",
        to_bank: "三井住友銀行",
        debit_date: "2026-12-19",
        credit_date: "2026-12-19",
        settled: true,
      }],
      incomes: [{
        name: "給料",
        amount_yen: 263390,
        bank: "ゆうちょ銀行",
        date: "2026-12-10",
        actual: true,
      }, {
        name: "給料",
        amount_yen: 263390,
        bank: "ゆうちょ銀行",
        date: "2027-01-08",
        actual: false,
      }],
      holdings: [{
        name: "eMAXIS Slim 全世界株式",
        category: "投資信託",
        institution: "SBI証券",
        account: "特定口座",
        value_yen: 234567,
      }],
      debts: [{
        name: "楽天カード リボ",
        balance_yen: 481674,
        monthly_payment_yen: 16080,
        principal_yen: 9000,
        fee_yen: 7080,
        rate_bps: 1764,
        next_payment_date: "2026-12-28",
      }],
      history: [
        { date: "2026-12-18", total_yen: 1243468 },
        { date: "2026-12-19", total_yen: 1234567 },
      ],
      updated_at: "2026-12-19T08:00:00+09:00",
    }, NOW)).toEqual({
      totalYen: 1234567,
      dayChangeYen: -8901,
      categories: [{
        name: "株式",
        amountYen: 1000000,
        accounts: [{ name: "SBI証券", amountYen: 1000000 }],
      }],
      debts: [{
        name: "楽天カード リボ",
        kind: "rakuten-sliding",
        balanceYen: 481674,
        monthlyPaymentYen: 16080,
        principalYen: 9000,
        feeYen: 7080,
        rateBps: 1764,
        nextPaymentDate: "2026-12-28",
      }],
      holdings: [{
        name: "eMAXIS Slim 全世界株式",
        category: "投資信託",
        institution: "SBI証券",
        account: "特定口座",
        valueYen: 234567,
      }],
      recurringPayments: [{
        name: "家賃",
        amountYen: 35330,
        bank: "ゆうちょ銀行",
        nextPaymentDate: "2026-12-28",
        intervalMonths: 1,
        dayOfMonth: 27,
      }],
      paidPayments: [{
        name: "水道代",
        amountYen: 2438,
        bank: "ゆうちょ銀行",
        date: "2026-12-15",
        detail: "",
      }],
      transfers: [{
        name: "定額自動入金（Olive）",
        amountYen: 30000,
        fromBank: "ゆうちょ銀行",
        toBank: "三井住友銀行",
        debitDate: "2026-12-28",
        creditDate: "2027-01-05",
        settled: false,
        debitSettled: false,
        creditSettled: false,
      }, {
        name: "送金",
        amountYen: 4700,
        fromBank: "ゆうちょ銀行",
        toBank: "三井住友銀行",
        debitDate: "2026-12-19",
        creditDate: "2026-12-19",
        settled: true,
        debitSettled: true,
        creditSettled: true,
      }],
      incomes: [{
        name: "給料",
        amountYen: 263390,
        bank: "ゆうちょ銀行",
        date: "2026-12-10",
        actual: true,
      }, {
        name: "給料",
        amountYen: 263390,
        bank: "ゆうちょ銀行",
        date: "2027-01-08",
        actual: false,
      }],
      history: [
        { date: "2026-12-18", totalYen: 1243468 },
        { date: "2026-12-19", totalYen: 1234567 },
      ],
      balanceAsOf: "",
      updatedAt: "2026-12-18T23:00:00.000Z",
    });
  });

  it("repairs an unsettled executed ad-hoc transfer and dedupes", () => {
    // 2026-12-20 double-count: settled flag dropped for an
    // executed ¥4,700 送金 already inside both balances.
    const parsed = parseAssetSnapshot({
      total_yen: 100,
      categories: [],
      holdings: [],
      balance_as_of: "2026-12-20",
      transfers: [{
        name: "送金", amount_yen: 4700,
        from_bank: "ゆうちょ銀行", to_bank: "三井住友銀行",
        debit_date: "2026-12-19", credit_date: "2026-12-19",
        settled: false,
      }, {
        name: "送金", amount_yen: 4700,
        from_bank: "ゆうちょ銀行", to_bank: "三井住友銀行",
        debit_date: "2026-12-19", credit_date: "2026-12-19",
        settled: false,
      }, {
        name: "定額自動入金（Olive）", amount_yen: 30000,
        from_bank: "ゆうちょ銀行", to_bank: "三井住友銀行",
        debit_date: "2026-12-28", credit_date: "2027-01-05",
        debit_settled: true, credit_settled: false,
      }],
    }, NOW);
    expect(parsed?.balanceAsOf).toBe("2026-12-20");
    expect(parsed?.transfers).toEqual([{
      name: "送金", amountYen: 4700,
      fromBank: "ゆうちょ銀行", toBank: "三井住友銀行",
      debitDate: "2026-12-19", creditDate: "2026-12-19",
      settled: true, debitSettled: true, creditSettled: true,
    }, {
      name: "定額自動入金（Olive）", amountYen: 30000,
      fromBank: "ゆうちょ銀行", toBank: "三井住友銀行",
      debitDate: "2026-12-28", creditDate: "2027-01-05",
      settled: false, debitSettled: true, creditSettled: false,
    }]);
  });

  it("allows negative liability amounts and omitted day change", () => {
    const parsed = parseAssetSnapshot({
      total_yen: 100,
      categories: [{ name: "負債", amount_yen: -50, accounts: [] }],
      holdings: [],
    }, NOW);
    expect(parsed?.dayChangeYen).toBeNull();
    expect(parsed?.categories[0]?.amountYen).toBe(-50);
    expect(parsed?.history).toEqual([]);
  });

  it("rejects invalid totals, names and dates", () => {
    const base = { total_yen: 100, categories: [], holdings: [] };
    expect(parseAssetSnapshot({ ...base, total_yen: 1.5 }, NOW)).toBeNull();
    expect(parseAssetSnapshot({
      ...base,
      categories: [{ name: " ", amount_yen: 1, accounts: [] }],
    }, NOW)).toBeNull();
    expect(parseAssetSnapshot({
      ...base,
      holdings: [{ name: "x", value_yen: "many" }],
    }, NOW)).toBeNull();
    expect(parseAssetSnapshot({
      ...base,
      history: [{ date: "2026-13-01", total_yen: 1 }],
    }, NOW)).toBeNull();
    expect(parseAssetSnapshot({ total_yen: 100 }, NOW)).toBeNull();
  });
});

describe("asset history merge", () => {
  it("merges by date with incoming winning, sorted ascending", () => {
    // History starts 2026-12-19: older points are truncated.
    expect(mergeHistory(
      [
        { date: "2026-12-17", totalYen: 100 },
        { date: "2026-12-19", totalYen: 110 },
      ],
      [
        { date: "2026-12-18", totalYen: 111 },
        { date: "2026-12-19", totalYen: 120 },
        { date: "2026-12-20", totalYen: 130 },
      ],
    )).toEqual([
      { date: "2026-12-19", totalYen: 120 },
      { date: "2026-12-20", totalYen: 130 },
    ]);
  });
});

describe("assets auth", () => {
  const env = {
    ASSETS_TOKEN: "assets-write",
    API_TOKEN: "api",
    CARD_USAGE_TOKEN: "card",
    DEVICE_TOKEN: "device",
  } as Env;
  const request = (token?: string) => new Request(
    "https://example.test/v1/assets",
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );

  it("writes accept only the job-only ASSETS_TOKEN", () => {
    expect(authorizedAssetsWrite(request("assets-write"), env)).toBe(true);
    expect(authorizedAssetsWrite(request("assets-read"), env)).toBe(false);
    expect(authorizedAssetsWrite(request("api"), env)).toBe(false);
    expect(authorizedAssetsWrite(request("card"), env)).toBe(false);
    expect(authorizedAssetsWrite(request("device"), env)).toBe(false);
    expect(authorizedAssetsWrite(request(), env)).toBe(false);
  });

  it("reads accept only the write token here "
      + "(paired devices are covered in pairing.test)", async () => {
    // The retired embedded read token reads nothing.
    expect(await authorizedAssetsRead(request("assets-read"), env)).toBe(false);
    expect(await authorizedAssetsRead(request("assets-write"), env)).toBe(true);
    expect(await authorizedAssetsRead(request("api"), env)).toBe(false);
    expect(await authorizedAssetsRead(request("card"), env)).toBe(false);
    expect(await authorizedAssetsRead(request("device"), env)).toBe(false);
    expect(await authorizedAssetsRead(request(), env)).toBe(false);
  });

  it("rejects everything when both tokens are unset", async () => {
    const unset = { API_TOKEN: "api" } as Env;
    expect(authorizedAssetsWrite(request("api"), unset)).toBe(false);
    expect(authorizedAssetsWrite(request("assets-write"), unset)).toBe(false);
    expect(await authorizedAssetsRead(request("assets-read"), unset)).toBe(false);
    expect(await authorizedAssetsRead(request("assets-write"), unset)).toBe(false);
  });
});

describe("asset snapshot self-repair (2026-12-20 error patterns)", () => {
  it("dedupes duplicate rows and drops invalid transfers", () => {
    const parsed = parseAssetSnapshot({
      total_yen: 100, categories: [], holdings: [],
      balance_as_of: "2026-12-19",
      recurring_payments: [
        { name: "家賃", amount_yen: 35330, bank: "ゆうちょ銀行",
          next_payment_date: "2026-12-28", interval_months: 1, day_of_month: 27 },
        { name: "家賃", amount_yen: 35330, bank: "ゆうちょ銀行",
          next_payment_date: "2026-12-28", interval_months: 1, day_of_month: 27 },
      ],
      incomes: [
        { name: "給料", amount_yen: 200000, bank: "ゆうちょ銀行",
          date: "2027-01-08", actual: false },
        { name: "給料", amount_yen: 200000, bank: "ゆうちょ銀行",
          date: "2027-01-08", actual: false },
      ],
      transfers: [
        { name: "送金", amount_yen: 1000, from_bank: "ゆうちょ銀行",
          to_bank: "ゆうちょ銀行", debit_date: "2026-12-19",
          credit_date: "2026-12-19" },
        { name: "定額自動入金（Olive）", amount_yen: 30000,
          from_bank: "ゆうちょ銀行", to_bank: "三井住友銀行",
          debit_date: "2026-12-28", credit_date: "2027-01-05",
          debit_settled: false, credit_settled: true },
      ],
    }, NOW);
    expect(parsed?.recurringPayments).toHaveLength(1);
    expect(parsed?.incomes).toHaveLength(1);
    expect(parsed?.transfers).toHaveLength(1);
    expect(parsed?.transfers[0]?.debitSettled).toBe(true);
  });

  it("rejects impossible calendar dates", () => {
    expect(parseAssetSnapshot({
      total_yen: 100, categories: [], holdings: [],
      recurring_payments: [{ name: "x", amount_yen: 1, bank: "b",
        next_payment_date: "2027-02-31" }],
    }, NOW)).toBeNull();
  });
});
