#pragma once
#include "common.h"
#include "electricity_cost.h"
#include <limits>

namespace hp {

struct WeatherHourData {
  int hour;
  std::wstring icon;
  double temperature;
  double rainMm;
};

struct OctopusProfileData {
  std::wstring day;
  double currentTotal = std::numeric_limits<double>::quiet_NaN();
  double previousTotal = std::numeric_limits<double>::quiet_NaN();
};

struct CardUsageItemData {
  std::wstring date;   // display form "12/18"
  std::wstring place;
  int64_t amountYen = 0;
  // Optional short annotation (e.g. abbreviated Amazon product name
  // matched from the order-confirmation mail); shown after place in
  // the recent list only, pie aggregation stays by place.
  std::wstring detail;
};

struct DashboardSectionRevisions {
  uint64_t weather = 0;
  uint64_t octopus = 0;
  uint64_t card = 0;
};

struct DashboardSnapshot {
  std::vector<WeatherHourData> weatherHours;

  double lastMonthUsage = std::numeric_limits<double>::quiet_NaN();
  double projectedUsage = std::numeric_limits<double>::quiet_NaN();
  // Cloud-served tariff (plan/fuel/levy/subsidy); NaN fields fall back to
  // compiled constants in electricity_cost.h.
  electricity_cost::Tariff lastMonthTariff;
  electricity_cost::Tariff forecastTariff;
  std::wstring currentEnergyLabel = L"今週";
  std::wstring previousEnergyLabel = L"先週";
  std::vector<OctopusProfileData> octopusProfile;
  std::vector<std::wstring> switchBotDevices;

  // Credit-card usage summary (SMBC/Olive, pushed daily via cloud).
  // NaN until the first summary arrives; the card strip stays hidden then.
  double cardMonthTotalYen = std::numeric_limits<double>::quiet_NaN();
  std::vector<CardUsageItemData> cardItems;

  // Source-version-backed revisions let unchanged native sections reuse their
  // already-materialized data without stringifying or hashing whole JSON objects.
  DashboardSectionRevisions revisions;
};

bool ParseDashboardSnapshot(const std::string& text, DashboardSnapshot& output,
                            const DashboardSnapshot* previous = nullptr);
bool ParseSwitchBotDevices(const std::string& text,
                           std::vector<std::wstring>& output);

}  // namespace hp
