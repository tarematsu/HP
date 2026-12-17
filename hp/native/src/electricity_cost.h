#pragma once

// Tariff values are refreshed from the cloud payload; compiled values are fallback only.

#include <algorithm>
#include <cmath>
#include <limits>

// Octopus Energy Japan electricity cost estimate (tax included).
// Assumption: Green Octopus, Tokyo area, 30A contract. Plan/area/amperage
// are not stored anywhere in this repository.
// Tariff components that change over time (plan basic/tier rates, monthly
// fuel adjustment, yearly renewable levy, government subsidy) are served
// by HomePanel Cloud in the octopus payload (octopus.tariff), refreshed
// weekly from official sources. The constants below are the last-resort
// fallback used only when the payload is missing or a field is invalid.
// Fallback values checked 2026-12-18: Green Octopus 2026-10 (effective
// 2026-10-01), fuel adjustment Dec 2026 = 8.00 / Jan 2027 = 8.44 yen/kWh,
// renewable levy FY2026 = 4.18 yen/kWh, government subsidy Jan 2027 meter
// month = 1.0 yen/kWh.
namespace electricity_cost {

inline constexpr double kBasicChargeYenPerDay30A = 36.90;
inline constexpr double kAssumedBillingDays = 30.0;
inline constexpr double kTier1LimitKwh = 120.0;
inline constexpr double kTier2LimitKwh = 300.0;
inline constexpr double kTier1YenPerKwh = 19.95;
inline constexpr double kTier2YenPerKwh = 25.15;
inline constexpr double kTier3YenPerKwh = 28.54;
inline constexpr double kRenewableLevyYenPerKwh = 4.18;
// Last completed billing period (Dec 2026 meter month fuel adjustment).
inline constexpr double kLastMonthFuelAdjustmentYenPerKwh = 8.00;
// Forecast uses the latest announced fuel adjustment (Jan 2027).
inline constexpr double kForecastFuelAdjustmentYenPerKwh = 8.44;
inline constexpr double kForecastSubsidyYenPerKwh = 1.0;

// One billing period's tariff as delivered by the cloud. NaN fields fall
// back to the compiled constants above, per field.
struct Tariff {
  double basicYenPerDay30A = std::numeric_limits<double>::quiet_NaN();
  double tier1LimitKwh = std::numeric_limits<double>::quiet_NaN();
  double tier2LimitKwh = std::numeric_limits<double>::quiet_NaN();
  double tier1YenPerKwh = std::numeric_limits<double>::quiet_NaN();
  double tier2YenPerKwh = std::numeric_limits<double>::quiet_NaN();
  double tier3YenPerKwh = std::numeric_limits<double>::quiet_NaN();
  double fuelAdjustmentYenPerKwh = std::numeric_limits<double>::quiet_NaN();
  double renewableLevyYenPerKwh = std::numeric_limits<double>::quiet_NaN();
  double governmentSubsidyYenPerKwh =
      std::numeric_limits<double>::quiet_NaN();
};

namespace detail {
inline double ValidOr(double value, double fallback, double low, double high) {
  return std::isfinite(value) && value >= low && value <= high ? value
                                                                 : fallback;
}
}  // namespace detail

inline double EstimateYen(double usageKwh, const Tariff& tariff) {
  if (!std::isfinite(usageKwh) || usageKwh <= 0) return 0.0;
  const double basic = detail::ValidOr(tariff.basicYenPerDay30A,
                                       kBasicChargeYenPerDay30A, 0.0, 1000.0);
  const double tier1Limit =
      detail::ValidOr(tariff.tier1LimitKwh, kTier1LimitKwh, 1.0, 10000.0);
  const double tier2Limit = std::max(
      tier1Limit,
      detail::ValidOr(tariff.tier2LimitKwh, kTier2LimitKwh, 1.0, 10000.0));
  const double tier1Rate =
      detail::ValidOr(tariff.tier1YenPerKwh, kTier1YenPerKwh, 0.0, 500.0);
  const double tier2Rate =
      detail::ValidOr(tariff.tier2YenPerKwh, kTier2YenPerKwh, 0.0, 500.0);
  const double tier3Rate =
      detail::ValidOr(tariff.tier3YenPerKwh, kTier3YenPerKwh, 0.0, 500.0);
  const double fuel = detail::ValidOr(tariff.fuelAdjustmentYenPerKwh,
                                      kForecastFuelAdjustmentYenPerKwh,
                                      -50.0, 100.0);
  const double levy = detail::ValidOr(tariff.renewableLevyYenPerKwh,
                                      kRenewableLevyYenPerKwh, 0.0, 50.0);
  const double subsidy = detail::ValidOr(tariff.governmentSubsidyYenPerKwh,
                                         0.0, 0.0, 50.0);
  const double tier1 = std::min(usageKwh, tier1Limit);
  const double tier2 = std::min(std::max(usageKwh - tier1Limit, 0.0),
                                tier2Limit - tier1Limit);
  const double tier3 = std::max(usageKwh - tier2Limit, 0.0);
  const double energy =
      tier1 * tier1Rate + tier2 * tier2Rate + tier3 * tier3Rate;
  const double adjustments = usageKwh * (fuel + levy - subsidy);
  return std::max(0.0, basic * kAssumedBillingDays + energy + adjustments);
}

inline Tariff FallbackLastMonthTariff() {
  Tariff tariff;
  tariff.fuelAdjustmentYenPerKwh = kLastMonthFuelAdjustmentYenPerKwh;
  tariff.governmentSubsidyYenPerKwh = 0.0;
  return tariff;
}

inline Tariff FallbackForecastTariff() {
  Tariff tariff;
  tariff.fuelAdjustmentYenPerKwh = kForecastFuelAdjustmentYenPerKwh;
  tariff.governmentSubsidyYenPerKwh = kForecastSubsidyYenPerKwh;
  return tariff;
}

}  // namespace electricity_cost
