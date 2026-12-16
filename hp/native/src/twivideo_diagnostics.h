#pragma once
#include "common.h"
namespace hp {
inline void AppendTwivideoDiagnostic(const fs::path& logPath, std::wstring_view message) noexcept {
  try {
    static std::mutex logMutex;
    std::lock_guard lock(logMutex);
    std::error_code error;
    fs::create_directories(logPath.parent_path(), error);
    if (error) return;
    const auto size = fs::file_size(logPath, error);
    if (!error && size > 256 * 1024) { fs::remove(logPath, error); if (error) return; }
    SYSTEMTIME now{}; GetLocalTime(&now);
    wchar_t timestamp[32]{};
    swprintf_s(timestamp, L"%04u-%02u-%02u %02u:%02u:%02u", now.wYear, now.wMonth, now.wDay, now.wHour, now.wMinute, now.wSecond);
    std::wstring line = timestamp; line += L" "; line.append(message); line += L"\r\n";
    const std::string utf8 = WideToUtf8(line);
    if (utf8.empty()) return;
    std::ofstream output(logPath, std::ios::binary | std::ios::app);
    if (output) output.write(utf8.data(), static_cast<std::streamsize>(utf8.size()));
  } catch (...) {}
}
}  // namespace hp
