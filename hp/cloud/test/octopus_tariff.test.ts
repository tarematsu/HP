import { describe, expect, it } from "vitest";
import { resolveOctopusTariff } from "../src/octopus_tariff";

// Billing periods end on the 2nd (JST); meter month is the end month.
const jst = (iso: string) => Date.parse(`${iso}T00:00:00+09:00`);

describe("resolveOctopusTariff", () => {
  it("resolves Dec 2026 meter month: fuel 8.00, levy 4.18, no subsidy", () => {
    const tariff = resolveOctopusTariff(jst("2026-12-02"));
    expect(tariff?.meterMonth).toBe("2026-12");
    expect(tariff?.fuelAdjustmentYenPerKwh).toBe(8.0);
    expect(tariff?.renewableLevyYenPerKwh).toBe(4.18);
    expect(tariff?.governmentSubsidyYenPerKwh).toBe(0);
    expect(tariff?.planName).toBe("グリーンオクトパス 2026-10");
    expect(tariff?.basicYenPerDay30A).toBe(36.9);
    expect(tariff?.tier1YenPerKwh).toBe(19.95);
    expect(tariff?.tier2YenPerKwh).toBe(25.15);
    expect(tariff?.tier3YenPerKwh).toBe(28.54);
  });

  it("resolves Jan 2027 meter month: fuel 8.44 and subsidy 1.0", () => {
    const tariff = resolveOctopusTariff(jst("2027-01-02"));
    expect(tariff?.fuelAdjustmentYenPerKwh).toBe(8.44);
    expect(tariff?.governmentSubsidyYenPerKwh).toBe(1.0);
    expect(tariff?.renewableLevyYenPerKwh).toBe(4.18);
  });

  it("applies Feb/Mar 2027 subsidy 4.5 and falls back to latest fuel", () => {
    expect(resolveOctopusTariff(jst("2027-02-02"))?.governmentSubsidyYenPerKwh).toBe(4.5);
    expect(resolveOctopusTariff(jst("2027-03-02"))?.governmentSubsidyYenPerKwh).toBe(4.5);
    expect(resolveOctopusTariff(jst("2027-04-02"))?.governmentSubsidyYenPerKwh).toBe(0);
    // No fuel value published yet for Apr: last known month carries over.
    expect(resolveOctopusTariff(jst("2027-04-02"))?.fuelAdjustmentYenPerKwh).toBe(8.44);
  });

  it("selects plan by effective date and levy by fiscal year", () => {
    const data = {
      plans: [
        {
          name: "old", effectiveFrom: "2026-04-01", basicYenPerDay30A: 30,
          tier1LimitKwh: 120, tier2LimitKwh: 300,
          tier1YenPerKwh: 19, tier2YenPerKwh: 24, tier3YenPerKwh: 27,
        },
        {
          name: "new", effectiveFrom: "2027-04-01", basicYenPerDay30A: 40,
          tier1LimitKwh: 120, tier2LimitKwh: 300,
          tier1YenPerKwh: 21, tier2YenPerKwh: 26, tier3YenPerKwh: 29,
        },
      ],
      fuelAdjustmentByMonth: { "2027-04": 9.0, "2027-05": 9.5 },
      renewableLevyByFiscalYear: { "2026": 4.18, "2027": 4.4 },
      governmentSubsidyByMeterMonth: {},
    };
    expect(resolveOctopusTariff(jst("2027-03-02"), data)?.planName).toBe("old");
    const may = resolveOctopusTariff(jst("2027-05-02"), data);
    expect(may?.planName).toBe("new");
    expect(may?.renewableLevyYenPerKwh).toBe(4.4);
    // April meter month still belongs to the previous fiscal year.
    expect(resolveOctopusTariff(jst("2027-04-02"), data)?.renewableLevyYenPerKwh).toBe(4.18);
  });
});
