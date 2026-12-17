#pragma once

#include <algorithm>
#include <cmath>

// Octopus Energy Japan electricity cost estimate (tax included).
// Assumption: Green Octopus 2026-10, Tokyo area, 30A contract.
// Verify against the actual contract; plan/area/amperage are not stored
// anywhere in this repository.
// Sources (checked 2026-12-18):
// - Menu definition "Green Octopus 2026-10" (effective 2026-10-01):
//   basic charge 12.30 yen/day per 10A, tiered unit rates below.
// - Fuel adjustment (Tokyo): Nov 2026 = 7.22, Dec 2026 = 8.00,
//   Jan 2027 = 8.44 yen/kWh. Changes monthly; update these constants.
// - Renewable energy levy FY2026 (2026-05 to 2027-04 metering):
//   4.18 yen/kWh.
// Government electricity/gas subsidy discounts are not included.
namespace electricity_cost {

inline constexpr double kBasicChargeYenPerDay30A = 36.90;
inline constexpr double kAssumedBillingDays = 30.0;
inline constexpr double kTier1LimitKwh = 120.0;
inline constexpr double kTier2LimitKwh = 300.0;
inline constexpr double kTier1YenPerKwh = 19.95;
inline constexpr double kTier2YenPerKwh = 25.15;
inline constexpr double kTier3YenPerKwh = 28.54;
inline constexpr double kRenewableLevyYenPerKwh = 4.18;
// Last completed billing period (Nov 2026 fuel adjustment).
inline constexpr double kLastMonthFuelAdjustmentYenPerKwh = 7.22;
// Forecast uses the latest announced fuel adjustment (Jan 2027).
inline constexpr double kForecastFuelAdjustmentYenPerKwh = 8.44;

inline double EstimateYen(double usageKwh, double fuelAdjustmentYenPerKwh) {
  if (!std::isfinite(usageKwh) || usageKwh <= 0) return 0.0;
  const double tier1 = std::min(usageKwh, kTier1LimitKwh);
  const double tier2 =
      std::min(std::max(usageKwh - kTier1LimitKwh, 0.0),
               kTier2LimitKwh - kTier1LimitKwh);
  const double tier3 = std::max(usageKwh - kTier2LimitKwh, 0.0);
  const double energy = tier1 * kTier1YenPerKwh + tier2 * kTier2YenPerKwh +
                        tier3 * kTier3YenPerKwh;
  const double adjustments =
      usageKwh * (fuelAdjustmentYenPerKwh + kRenewableLevyYenPerKwh);
  return kBasicChargeYenPerDay30A * kAssumedBillingDays + energy + adjustments;
}

}  // namespace electricity_cost
