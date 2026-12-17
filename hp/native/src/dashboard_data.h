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

struct DashboardSectionRevisions {
  uint64_t weather = 0;
  uint64_t octopus = 0;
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

  // Source-version-backed revisions let unchanged native sections reuse their
  // already-materialized data without stringifying or hashing whole JSON objects.
  DashboardSectionRevisions revisions;
};

bool ParseDashboardSnapshot(const std::string& text, DashboardSnapshot& output,
                            const DashboardSnapshot* previous = nullptr);
bool ParseSwitchBotDevices(const std::string& text,
                           std::vector<std::wstring>& output);

}  // namespace hp
