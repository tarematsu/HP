#include "dashboard_data.h"
#include "json_helpers.h"
#include <winrt/Windows.Data.Json.h>

namespace hp {
namespace {
using winrt::Windows::Data::Json::JsonArray;
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValueType;

uint64_t SourceRevision(const JsonObject& object) {
  const double rawVersion = json::Number(object, L"__version", -1);
  if (std::isfinite(rawVersion) && rawVersion >= 0 &&
      rawVersion <= static_cast<double>(std::numeric_limits<uint64_t>::max() >> 2)) {
    const std::wstring status = json::Text(object, L"__status", L"ok");
    const uint64_t statusCode = status == L"ok" ? 0 :
        status == L"stale" ? 1 : status == L"error" ? 2 : 3;
    return (static_cast<uint64_t>(rawVersion) << 2) | statusCode;
  }

  // Compatibility fallback for old cached dashboard files that predate
  // source-level __version metadata. Normal cloud payloads never take this path.
  return Fnv1a64(WideToUtf8(std::wstring{object.Stringify().c_str()}));
}

double NumberOrNaN(const JsonObject& object, const wchar_t* name) {
  return json::Number(object, name, std::numeric_limits<double>::quiet_NaN());
}

electricity_cost::Tariff ParseTariff(const JsonObject& object) {
  electricity_cost::Tariff tariff;
  tariff.basicYenPerDay30A = NumberOrNaN(object, L"basicYenPerDay30A");
  tariff.tier1LimitKwh = NumberOrNaN(object, L"tier1LimitKwh");
  tariff.tier2LimitKwh = NumberOrNaN(object, L"tier2LimitKwh");
  tariff.tier1YenPerKwh = NumberOrNaN(object, L"tier1YenPerKwh");
  tariff.tier2YenPerKwh = NumberOrNaN(object, L"tier2YenPerKwh");
  tariff.tier3YenPerKwh = NumberOrNaN(object, L"tier3YenPerKwh");
  tariff.fuelAdjustmentYenPerKwh =
      NumberOrNaN(object, L"fuelAdjustmentYenPerKwh");
  tariff.renewableLevyYenPerKwh =
      NumberOrNaN(object, L"renewableLevyYenPerKwh");
  tariff.governmentSubsidyYenPerKwh =
      NumberOrNaN(object, L"governmentSubsidyYenPerKwh");
  return tariff;
}

double CompleteTotal(const JsonObject& object, const wchar_t* complete,
                     const wchar_t* total) {
  return json::Boolean(object, complete) ? NumberOrNaN(object, total)
                                         : std::numeric_limits<double>::quiet_NaN();
}
}  // namespace

bool ParseDashboardSnapshot(const std::string& text, DashboardSnapshot& output,
                            const DashboardSnapshot* previous) {
  try {
    if (text.empty()) return false;

    const JsonObject root = JsonObject::Parse(Utf8ToWide(text));
    DashboardSnapshot next = previous ? *previous : DashboardSnapshot{};

    const JsonObject weather = json::Object(root, L"weather");
    next.revisions.weather = SourceRevision(weather);
    if (!previous || previous->revisions.weather != next.revisions.weather) {
      next.weatherHours.clear();
      if (json::Text(weather, L"__status", L"ok") == L"ok") {
        const JsonObject hourly = json::Object(weather, L"hourly");
        const int startHour = static_cast<int>(json::Number(weather, L"startHour", 22));
        for (int offset = 0; offset < 12; ++offset) {
          const int hour = (startHour + offset) % 24;
          const JsonObject item = json::Object(hourly, std::to_wstring(hour).c_str());
          if (item.Size() == 0) continue;
          next.weatherHours.push_back({
              hour,
              json::Text(item, L"icon"),
              NumberOrNaN(item, L"temp"),
              NumberOrNaN(item, L"rainMm"),
          });
        }
      }
    }

    const JsonObject octopus = json::Object(root, L"octopus");
    next.revisions.octopus = SourceRevision(octopus);
    if (!previous || previous->revisions.octopus != next.revisions.octopus) {
      next.lastMonthUsage = NumberOrNaN(json::Object(octopus, L"lastMonth"), L"usage");
      next.projectedUsage =
          NumberOrNaN(json::Object(octopus, L"thisMonth"), L"projectedUsage");
      const JsonObject tariff = json::Object(octopus, L"tariff");
      next.lastMonthTariff = ParseTariff(json::Object(tariff, L"lastMonth"));
      next.forecastTariff = ParseTariff(json::Object(tariff, L"forecast"));
      // Older cloud payloads carry no tariff; keep period-correct
      // compiled fallbacks for fuel adjustment and subsidy.
      const auto lastFallback = electricity_cost::FallbackLastMonthTariff();
      if (!std::isfinite(next.lastMonthTariff.fuelAdjustmentYenPerKwh)) {
        next.lastMonthTariff.fuelAdjustmentYenPerKwh =
            lastFallback.fuelAdjustmentYenPerKwh;
      }
      if (!std::isfinite(next.lastMonthTariff.governmentSubsidyYenPerKwh)) {
        next.lastMonthTariff.governmentSubsidyYenPerKwh =
            lastFallback.governmentSubsidyYenPerKwh;
      }
      const auto forecastFallback = electricity_cost::FallbackForecastTariff();
      if (!std::isfinite(next.forecastTariff.fuelAdjustmentYenPerKwh)) {
        next.forecastTariff.fuelAdjustmentYenPerKwh =
            forecastFallback.fuelAdjustmentYenPerKwh;
      }
      if (!std::isfinite(next.forecastTariff.governmentSubsidyYenPerKwh)) {
        next.forecastTariff.governmentSubsidyYenPerKwh =
            forecastFallback.governmentSubsidyYenPerKwh;
      }
      const JsonObject comparison = json::Object(octopus, L"comparison");
      next.currentEnergyLabel = json::Text(comparison, L"currentLabel", L"今週");
      next.previousEnergyLabel = json::Text(comparison, L"previousLabel", L"先週");

      next.octopusProfile.clear();
      const JsonArray profile = json::Array(octopus, L"profile");
      next.octopusProfile.reserve(7);
      for (uint32_t index = 0;
           index < profile.Size() && next.octopusProfile.size() < 7; ++index) {
        const auto value = profile.GetAt(index);
        if (value.ValueType() != JsonValueType::Object) continue;
        const JsonObject item = value.GetObject();
        const std::wstring day = json::Text(item, L"day");
        if (day.empty()) continue;
        next.octopusProfile.push_back({
            day,
            CompleteTotal(item, L"currentComplete", L"currentTotal"),
            CompleteTotal(item, L"previousComplete", L"previousTotal"),
        });
      }
    }

    const JsonObject card = json::Object(root, L"card");
    next.revisions.card = SourceRevision(card);
    if (!previous || previous->revisions.card != next.revisions.card) {
      next.cardMonthTotalYen = NumberOrNaN(card, L"monthTotalYen");
      next.cardItems.clear();
      const JsonArray items = json::Array(card, L"items");
      next.cardItems.reserve(31);
      for (uint32_t index = 0;
           index < items.Size() && next.cardItems.size() < 31; ++index) {
        const auto value = items.GetAt(index);
        if (value.ValueType() != JsonValueType::Object) continue;
        const JsonObject item = value.GetObject();
        std::wstring date = json::Text(item, L"date");
        // "2026-12-18" -> "12/18"; "12/17" stays as-is.
        if (date.size() == 10 && date[4] == L'-' && date[7] == L'-') {
          date = std::to_wstring(std::stoi(date.substr(5, 2))) + L"/" +
              std::to_wstring(std::stoi(date.substr(8, 2)));
        }
        const std::wstring place = json::Text(item, L"place");
        const double amount = NumberOrNaN(item, L"amountYen");
        if (date.empty() || place.empty() || !std::isfinite(amount)) continue;
        next.cardItems.push_back(
            {date, place, static_cast<int64_t>(std::llround(amount)),
             json::Text(item, L"detail")});
      }
    }

    output = std::move(next);
    return true;
  } catch (...) {
    return false;
  }
}

bool ParseSwitchBotDevices(const std::string& text,
                           std::vector<std::wstring>& output) {
  try {
    if (text.empty()) return false;
    const JsonArray devices = json::Array(JsonObject::Parse(Utf8ToWide(text)), L"devices");
    std::vector<std::wstring> next;
    next.reserve(4);
    for (uint32_t index = 0; index < devices.Size() && next.size() < 4; ++index) {
      const auto value = devices.GetAt(index);
      if (value.ValueType() != JsonValueType::Object) continue;
      const JsonObject item = value.GetObject();
      if (json::Text(item, L"deviceType").find(L"Plug") == std::wstring::npos) continue;
      const double watts = NumberOrNaN(item, L"watts");
      next.push_back(
          json::Text(item, L"deviceName", json::Text(item, L"deviceId", L"SwitchBot")) + L" " +
          (std::isfinite(watts)
              ? std::to_wstring(static_cast<int>(std::round(watts))) + L"W" : L"--W"));
    }
    output = std::move(next);
    return true;
  } catch (...) {
    return false;
  }
}

}  // namespace hp
