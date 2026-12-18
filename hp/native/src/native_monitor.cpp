#include "native_monitor.h"

namespace hp {
namespace {

std::string JsonEscape(const std::string& value) {
  std::string out;
  out.reserve(value.size() + 8);
  for (const unsigned char ch : value) {
    switch (ch) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (ch < 0x20) {
          char buffer[8]{};
          std::snprintf(buffer, sizeof(buffer), "\\u%04x", ch);
          out += buffer;
        } else {
          out.push_back(static_cast<char>(ch));
        }
    }
  }
  return out;
}

std::string Base64(const std::vector<uint8_t>& bytes) {
  static constexpr char kAlphabet[] =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out;
  out.reserve((bytes.size() + 2) / 3 * 4);
  for (size_t i = 0; i < bytes.size(); i += 3) {
    const uint32_t a = bytes[i];
    const uint32_t b = i + 1 < bytes.size() ? bytes[i + 1] : 0;
    const uint32_t c = i + 2 < bytes.size() ? bytes[i + 2] : 0;
    const uint32_t triple = (a << 16) | (b << 8) | c;
    out.push_back(kAlphabet[(triple >> 18) & 63]);
    out.push_back(kAlphabet[(triple >> 12) & 63]);
    out.push_back(i + 1 < bytes.size() ? kAlphabet[(triple >> 6) & 63] : '=');
    out.push_back(i + 2 < bytes.size() ? kAlphabet[triple & 63] : '=');
  }
  return out;
}

// Process CPU percent since the previous snapshot (all cores = 100% per core
// is normalized by processor count). Returns -1 on the first sample.
double ProcessCpuPercent() {
  static ULONGLONG lastWallMs = 0;
  static ULONGLONG lastCpuMs = 0;
  FILETIME created{}, exited{}, kernel{}, user{};
  if (!GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user)) return -1;
  const auto toMs = [](const FILETIME& value) {
    ULARGE_INTEGER ticks{};
    ticks.LowPart = value.dwLowDateTime;
    ticks.HighPart = value.dwHighDateTime;
    return ticks.QuadPart / 10'000ULL;
  };
  const ULONGLONG cpuMs = toMs(kernel) + toMs(user);
  const ULONGLONG wallMs = GetTickCount64();
  double percent = -1;
  if (lastWallMs != 0 && wallMs > lastWallMs && cpuMs >= lastCpuMs) {
    SYSTEM_INFO info{};
    GetSystemInfo(&info);
    const double cores = info.dwNumberOfProcessors > 0 ? info.dwNumberOfProcessors : 1;
    percent = 100.0 * static_cast<double>(cpuMs - lastCpuMs) /
              static_cast<double>(wallMs - lastWallMs) / cores;
    if (percent > 100.0) percent = 100.0;
  }
  lastWallMs = wallMs;
  lastCpuMs = cpuMs;
  return percent;
}

bool EncodeJpeg(const std::vector<uint8_t>& bgra, int width, int height,
                std::vector<uint8_t>& jpeg) {
  using Microsoft::WRL::ComPtr;
  ComPtr<IWICImagingFactory> factory;
  if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER,
                              IID_PPV_ARGS(&factory)))) {
    return false;
  }
  ComPtr<IWICBitmap> bitmap;
  if (FAILED(factory->CreateBitmapFromMemory(
          static_cast<UINT>(width), static_cast<UINT>(height),
          GUID_WICPixelFormat32bppBGRA, static_cast<UINT>(width * 4),
          static_cast<UINT>(bgra.size()), const_cast<BYTE*>(bgra.data()), &bitmap))) {
    return false;
  }
  ComPtr<IStream> stream;
  if (FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream))) return false;
  ComPtr<IWICBitmapEncoder> encoder;
  if (FAILED(factory->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &encoder)) ||
      FAILED(encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache))) {
    return false;
  }
  ComPtr<IWICBitmapFrameEncode> frame;
  ComPtr<IPropertyBag2> properties;
  if (FAILED(encoder->CreateNewFrame(&frame, &properties))) return false;
  PROPBAG2 option{};
  option.pstrName = const_cast<LPOLESTR>(L"ImageQuality");
  VARIANT quality{};
  VariantInit(&quality);
  quality.vt = VT_R4;
  quality.fltVal = 0.7f;
  properties->Write(1, &option, &quality);
  VariantClear(&quality);
  if (FAILED(frame->Initialize(properties.Get())) ||
      FAILED(frame->SetSize(static_cast<UINT>(width), static_cast<UINT>(height)))) {
    return false;
  }
  WICPixelFormatGUID format = GUID_WICPixelFormat32bppBGRA;
  if (FAILED(frame->SetPixelFormat(&format)) ||
      FAILED(frame->WriteSource(bitmap.Get(), nullptr)) ||
      FAILED(frame->Commit()) || FAILED(encoder->Commit())) {
    return false;
  }
  HGLOBAL memory = nullptr;
  if (FAILED(GetHGlobalFromStream(stream.Get(), &memory)) || !memory) return false;
  const SIZE_T size = GlobalSize(memory);
  const void* data = GlobalLock(memory);
  if (!data || size == 0 || size > 1'500'000) {
    if (data) GlobalUnlock(memory);
    return false;
  }
  jpeg.assign(static_cast<const uint8_t*>(data),
              static_cast<const uint8_t*>(data) + size);
  GlobalUnlock(memory);
  return true;
}

// Dashboard window only, downscaled to at most 1280px wide.
bool CaptureDashboardJpeg(HWND window, std::vector<uint8_t>& jpeg) {
  if (!window || !IsWindowVisible(window) || IsIconic(window)) return false;
  RECT rect{};
  if (!GetWindowRect(window, &rect)) return false;
  const int srcWidth = rect.right - rect.left;
  const int srcHeight = rect.bottom - rect.top;
  if (srcWidth < 64 || srcHeight < 64) return false;
  const int width = std::min(srcWidth, 1280);
  const int height = std::max(1, srcHeight * width / srcWidth);

  HDC screenDc = GetDC(nullptr);
  HDC memoryDc = CreateCompatibleDC(screenDc);
  BITMAPINFO info{};
  info.bmiHeader.biSize = sizeof(info.bmiHeader);
  info.bmiHeader.biWidth = width;
  info.bmiHeader.biHeight = -height;  // top-down
  info.bmiHeader.biPlanes = 1;
  info.bmiHeader.biBitCount = 32;
  info.bmiHeader.biCompression = BI_RGB;
  void* bits = nullptr;
  HBITMAP bitmap = CreateDIBSection(memoryDc, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
  bool ok = false;
  if (screenDc && memoryDc && bitmap && bits) {
    HGDIOBJ previous = SelectObject(memoryDc, bitmap);
    SetStretchBltMode(memoryDc, HALFTONE);
    if (StretchBlt(memoryDc, 0, 0, width, height, screenDc, rect.left, rect.top,
                   srcWidth, srcHeight, SRCCOPY)) {
      std::vector<uint8_t> bgra(static_cast<size_t>(width) * height * 4);
      std::memcpy(bgra.data(), bits, bgra.size());
      for (size_t i = 3; i < bgra.size(); i += 4) bgra[i] = 0xff;
      ok = EncodeJpeg(bgra, width, height, jpeg);
    }
    SelectObject(memoryDc, previous);
  }
  if (bitmap) DeleteObject(bitmap);
  if (memoryDc) DeleteDC(memoryDc);
  if (screenDc) ReleaseDC(nullptr, screenDc);
  return ok;
}

}  // namespace

std::string BuildNativeMonitorPayload(const NativeMonitorInput& input) {
  try {
    PROCESS_MEMORY_COUNTERS counters{};
    counters.cb = sizeof(counters);
    const bool haveMemory =
        GetProcessMemoryInfo(GetCurrentProcess(), &counters, sizeof(counters)) != FALSE;
    MEMORYSTATUSEX systemMemory{};
    systemMemory.dwLength = sizeof(systemMemory);
    const bool haveSystemMemory = GlobalMemoryStatusEx(&systemMemory) != FALSE;
    const double cpu = ProcessCpuPercent();

    std::string json;
    json.reserve(4096);
    json += "{\"deviceId\":\"" + JsonEscape(WideToUtf8(input.deviceId)) + "\"";
    json += ",\"appVersion\":\"" + JsonEscape(WideToUtf8(input.appVersion)) + "\"";
    json += ",\"capturedAt\":" + std::to_string(UnixMillis());
    json += ",\"reason\":\"" + JsonEscape(input.reason) + "\"";
    json += ",\"screenState\":\"" + JsonEscape(input.screenState) + "\"";
    if (cpu >= 0) {
      char buffer[32]{};
      std::snprintf(buffer, sizeof(buffer), "%.1f", cpu);
      json += ",\"cpuPercent\":";
      json += buffer;
    }
    if (haveMemory) {
      json += ",\"memoryMb\":" +
              std::to_string(counters.WorkingSetSize / (1024 * 1024));
    }
    if (haveSystemMemory) {
      json += ",\"systemMemoryPercent\":" + std::to_string(systemMemory.dwMemoryLoad);
    }
    json += ",\"uptimeSec\":" + std::to_string(input.uptimeSec);
    json += ",\"cloudFailures\":" + std::to_string(input.cloudFailures);
    if (!input.forcedUpdate.empty()) {
      json += ",\"forcedUpdate\":\"" + JsonEscape(WideToUtf8(input.forcedUpdate)) + "\"";
    }
    json += ",\"errors\":[";
    bool first = true;
    for (const std::wstring& error : input.errors) {
      if (!first) json.push_back(',');
      first = false;
      json += "\"" + JsonEscape(WideToUtf8(error)) + "\"";
    }
    json += "]";
    if (input.includeScreenshot) {
      std::vector<uint8_t> jpeg;
      if (CaptureDashboardJpeg(input.window, jpeg)) {
        json += ",\"screenshotBase64\":\"" + Base64(jpeg) + "\"";
      }
    }
    json += "}";
    return json;
  } catch (...) {
    return {};
  }
}

}  // namespace hp
