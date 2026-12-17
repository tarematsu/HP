import tariffData from "./octopus_tariff.json";
import { JST_MS } from "./source_types";

// Electricity tariff components that change over time (plan revisions,
// monthly fuel adjustment, yearly renewable levy, government subsidy).
// Values live in octopus_tariff.json, refreshed weekly from official
// sources by .github/workflows/update-octopus-tariff.yml; a failed refresh
// leaves the last-good JSON untouched. Native keeps compiled constants as
// a final fallback and validates every field it receives.

export interface OctopusTariffPlan {
  name: string;
  effectiveFrom: string;
  basicYenPerDay30A: number;
  tier1LimitKwh: number;
  tier2LimitKwh: number;
  tier1YenPerKwh: number;
  tier2YenPerKwh: number;
  tier3YenPerKwh: number;
}

export interface ResolvedOctopusTariff {
  planName: string;
  planEffectiveFrom: string;
  basicYenPerDay30A: number;
  tier1LimitKwh: number;
  tier2LimitKwh: number;
  tier1YenPerKwh: number;
  tier2YenPerKwh: number;
  tier3YenPerKwh: number;
  // Month key (YYYY-MM, meter-reading month) the adjustment values apply to.
  meterMonth: string;
  fuelAdjustmentYenPerKwh: number;
  renewableLevyYenPerKwh: number;
  governmentSubsidyYenPerKwh: number;
}

interface TariffData {
  plans: OctopusTariffPlan[];
  fuelAdjustmentByMonth: Record<string, number>;
  renewableLevyByFiscalYear: Record<string, number>;
  governmentSubsidyByMeterMonth: Record<string, number>;
}

const DATA = tariffData as TariffData;

function monthKeyOf(timestampMs: number): string {
  const date = new Date(timestampMs + JST_MS);
  const month = date.getUTCMonth() + 1;
  return `${date.getUTCFullYear()}-${month < 10 ? "0" : ""}${month}`;
}

function latestAtOrBefore<T>(
  entries: Array<[string, T]>,
  key: string,
): [string, T] | undefined {
  let best: [string, T] | undefined;
  for (const entry of entries) {
    if (entry[0] <= key && (!best || entry[0] > best[0])) best = entry;
  }
  return best;
}

// Resolve the tariff for a billing period ending at periodEndMs. Fuel
// adjustment and subsidy are published by meter-reading month, which is
// the month containing the period end; the renewable levy fiscal year
// runs May (meter month) through the following April.
export function resolveOctopusTariff(
  periodEndMs: number,
  data: TariffData = DATA,
): ResolvedOctopusTariff | null {
  const meterMonth = monthKeyOf(periodEndMs);
  const periodEndDay = new Date(periodEndMs + JST_MS).toISOString().slice(0, 10);
  const plans = [...data.plans]
    .filter(plan => plan.effectiveFrom <= periodEndDay)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const plan = plans[plans.length - 1] ?? data.plans[0];
  if (!plan) return null;

  const fuel = latestAtOrBefore(
    Object.entries(data.fuelAdjustmentByMonth),
    meterMonth,
  );
  const [yearText, monthText] = meterMonth.split("-");
  const fiscalYear = Number(monthText) >= 5 ? Number(yearText) : Number(yearText) - 1;
  const levy = latestAtOrBefore(
    Object.entries(data.renewableLevyByFiscalYear),
    String(fiscalYear),
  );
  return {
    planName: plan.name,
    planEffectiveFrom: plan.effectiveFrom,
    basicYenPerDay30A: plan.basicYenPerDay30A,
    tier1LimitKwh: plan.tier1LimitKwh,
    tier2LimitKwh: plan.tier2LimitKwh,
    tier1YenPerKwh: plan.tier1YenPerKwh,
    tier2YenPerKwh: plan.tier2YenPerKwh,
    tier3YenPerKwh: plan.tier3YenPerKwh,
    meterMonth,
    fuelAdjustmentYenPerKwh: fuel?.[1] ?? 0,
    renewableLevyYenPerKwh: levy?.[1] ?? 0,
    governmentSubsidyYenPerKwh:
      data.governmentSubsidyByMeterMonth[meterMonth] ?? 0,
  };
}
