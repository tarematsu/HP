void Renderer::DrawEnergySection(HDC dc, const RECT& card) {
  const int width = std::max(1L, card.right - card.left);
  const int height = std::max(1L, card.bottom - card.top);
  const size_t plugRows = std::min<size_t>(4, nativeDashboard_.switchBotDevices.size()) > 2 ? 2 : 1;
  const uint64_t revision = nativeDashboard_.revisions.octopus;
  const bool rebuild = !energyBitmapCache_.bitmap ||
      energyBitmapCache_.width != width || energyBitmapCache_.height != height ||
      energyBitmapCache_.octopusRevision != revision ||
      energyBitmapCache_.plugRows != plugRows;

  if (rebuild) {
    if (energyBitmapCache_.bitmap) {
      DeleteObject(energyBitmapCache_.bitmap);
      energyBitmapCache_ = {};
    }
    HDC memoryDc = CreateCompatibleDC(dc);
    HBITMAP bitmap = memoryDc ? CreateCompatibleBitmap(dc, width, height) : nullptr;
    if (memoryDc && bitmap) {
      HGDIOBJ previousBitmap = SelectObject(memoryDc, bitmap);
      SetBkMode(memoryDc, TRANSPARENT);
      const RECT localCard{0, 0, width, height};
      DrawEnergySectionUncached(memoryDc, localCard);
      SelectObject(memoryDc, previousBitmap);
      energyBitmapCache_.bitmap = bitmap;
      energyBitmapCache_.width = width;
      energyBitmapCache_.height = height;
      energyBitmapCache_.octopusRevision = revision;
      energyBitmapCache_.plugRows = plugRows;
    } else if (bitmap) {
      DeleteObject(bitmap);
    }
    if (memoryDc) DeleteDC(memoryDc);
  }

  if (energyBitmapCache_.bitmap) {
    // The cached energy card is copied to the panel frequently even when its
    // content has not changed. Reuse the source DC instead of creating and
    // destroying a compatible GDI DC for every cached BitBlt. The uncached
    // renderer above must retain its separate DC: it can call helpers which
    // themselves use SourceMemoryDc for icons and translucent fills.
    HDC sourceDc = SourceMemoryDc(dc);
    if (sourceDc) {
      HGDIOBJ previousBitmap = SelectObject(sourceDc, energyBitmapCache_.bitmap);
      if (previousBitmap && previousBitmap != HGDI_ERROR) {
        BitBlt(dc, card.left, card.top, width, height, sourceDc, 0, 0, SRCCOPY);
        SelectObject(sourceDc, previousBitmap);
        return;
      }
    }
  }

  DrawEnergySectionUncached(dc, card);
}

void Renderer::DrawEnergySectionUncached(HDC dc, const RECT& card) {
  DrawSectionCard(dc, card);
  const RECT content = CardContentRect(card);
  HGDIOBJ previousFont = SelectObject(dc, TierFont(FontTier::Small));
  const RECT body = content;

  const auto usageText = [](double value) {
    return std::isfinite(value) ? Fixed(value, 1) + L" kWh" : L"-- kWh";
  };
  const auto costText = [](double value,
                           const electricity_cost::Tariff& tariff) {
    if (!std::isfinite(value) || value <= 0) return std::wstring{};
    const double yen = electricity_cost::EstimateYen(value, tariff);
    return L"約¥" + std::to_wstring(static_cast<int>(std::round(yen)));
  };

  const std::array<std::tuple<std::wstring, std::wstring, std::wstring>, 2> summary{{
      {L"先月", usageText(nativeDashboard_.lastMonthUsage),
       costText(nativeDashboard_.lastMonthUsage,
                nativeDashboard_.lastMonthTariff)},
      {L"今月見込み", usageText(nativeDashboard_.projectedUsage),
       costText(nativeDashboard_.projectedUsage,
                nativeDashboard_.forecastTariff)},
  }};

  const int summaryHeight = SpanY(body, 300);
  const int summaryGap = std::max(4, SpanX(body, 40));
  const int summaryWidth = (static_cast<int>(body.right - body.left) - summaryGap) / 2;
  for (int i = 0; i < 2; ++i) {
    const int left = body.left + i * (summaryWidth + summaryGap);
    RECT labelRect{left, body.top, left + summaryWidth, body.top + summaryHeight * 30 / 100};
    SetTextColor(dc, kWidgetSubtle);
    SelectObject(dc, TierFont(FontTier::Small));
    DrawTextInRect(dc, std::get<0>(summary[static_cast<size_t>(i)]), labelRect,
                   DT_CENTER | DT_SINGLELINE | DT_VCENTER);
    RECT valueRect{left, labelRect.bottom, left + summaryWidth,
                   body.top + summaryHeight * 75 / 100};
    SetTextColor(dc, kWidgetText);
    SelectObject(dc, TierFont(FontTier::Medium));
    DrawTextInRect(dc, std::get<1>(summary[static_cast<size_t>(i)]), valueRect,
                   DT_CENTER | DT_SINGLELINE | DT_VCENTER);
    RECT costRect{left, valueRect.bottom, left + summaryWidth, body.top + summaryHeight};
    SetTextColor(dc, kWidgetSubtle);
    SelectObject(dc, TierFont(FontTier::Small));
    DrawTextInRect(dc, std::get<2>(summary[static_cast<size_t>(i)]), costRect,
                   DT_CENTER | DT_SINGLELINE | DT_VCENTER);
  }

  const RECT plugRect = EnergySwitchBotRectFromCard(
      card, nativeDashboard_.switchBotDevices.size());
  const int plugHeight = std::max(1L, plugRect.bottom - plugRect.top);
  RECT chart{body.left, body.top + summaryHeight + SpanY(body, 40),
             body.right, body.bottom - plugHeight - SpanY(body, 25)};
  if (chart.bottom > chart.top + 30 && !nativeDashboard_.octopusProfile.empty()) {
    double maximum = 0.1;
    double currentUsage = 0.0;
    double previousUsage = 0.0;
    bool currentComplete = nativeDashboard_.octopusProfile.size() == 7;
    bool previousComplete = currentComplete;
    for (const auto& point : nativeDashboard_.octopusProfile) {
      if (std::isfinite(point.currentTotal)) {
        currentUsage += point.currentTotal;
        maximum = std::max(maximum, point.currentTotal);
      } else {
        currentComplete = false;
      }
      if (std::isfinite(point.previousTotal)) {
        previousUsage += point.previousTotal;
        maximum = std::max(maximum, point.previousTotal);
      } else {
        previousComplete = false;
      }
    }
    maximum *= 1.1;
    const std::wstring currentLegend = nativeDashboard_.currentEnergyLabel + L" " +
        (currentComplete ? Fixed(currentUsage, 1) : L"--.-");
    const std::wstring previousLegend = nativeDashboard_.previousEnergyLabel + L" " +
        (previousComplete ? Fixed(previousUsage, 1) : L"--.-");

    const int chartHeight = static_cast<int>(chart.bottom - chart.top);
    const int legendHeight = std::clamp(chartHeight * 22 / 100, 14, 26);
    const int axisHeight = std::clamp(chartHeight * 16 / 100, 12, 20);
    const int yLabelWidth = std::max(44, SpanX(body, 120));
    RECT legend{chart.left, chart.top, chart.right, chart.top + legendHeight};
    SelectObject(dc, TierFont(FontTier::Small));

    const int swatchWidth = std::max(14, SpanX(body, 45));
    const int swatchHeight = std::max(3, legendHeight * 20 / 100);
    HPEN dottedPen = CreatePen(PS_DOT, 1, kWidgetSubtle);
    const auto drawPreviousOverlay = [&](const RECT& rect) {
      AlphaBlendSolidColor(dc, rect, kWidgetBlack, 110);
      HGDIOBJ previousPen = dottedPen ? SelectObject(dc, dottedPen) : nullptr;
      HGDIOBJ previousBrush = SelectObject(dc, GetStockObject(NULL_BRUSH));
      Rectangle(dc, rect.left, rect.top, rect.right, rect.bottom);
      SelectObject(dc, previousBrush);
      if (previousPen) SelectObject(dc, previousPen);
    };

    SIZE currentTextSize{};
    SIZE previousTextSize{};
    GetTextExtentPoint32W(dc, currentLegend.c_str(), static_cast<int>(currentLegend.size()),
                          &currentTextSize);
    GetTextExtentPoint32W(dc, previousLegend.c_str(), static_cast<int>(previousLegend.size()),
                          &previousTextSize);
    const int legendWidth = static_cast<int>(legend.right - legend.left);
    const int legendPadding = std::max(2, SpanX(body, 10));
    const int swatchGap = std::max(4, SpanX(body, 15));
    const int groupGap = std::max(12, SpanX(body, 45));
    const int fixedWidth = swatchWidth * 2 + swatchGap * 2 + groupGap;
    const int textWidth =
        std::max(0, legendWidth - legendPadding * 2 - fixedWidth);
    const int reservedPreviousWidth = std::min(static_cast<int>(previousTextSize.cx), textWidth / 2);
    const int currentTextWidth =
        std::min(static_cast<int>(currentTextSize.cx), textWidth - reservedPreviousWidth);
    const int previousTextWidth =
        std::min(static_cast<int>(previousTextSize.cx), textWidth - currentTextWidth);
    const int currentGroupWidth = swatchWidth + swatchGap + currentTextWidth;
    const int previousGroupWidth = swatchWidth + swatchGap + previousTextWidth;
    const int comparisonWidth = previousGroupWidth + groupGap + currentGroupWidth;
    const int comparisonLeft =
        legend.left + std::max(legendPadding, (legendWidth - comparisonWidth) / 2);
    const int swatchTop = legend.top + (legendHeight - swatchHeight) / 2;
    RECT previousSwatch{comparisonLeft, swatchTop, comparisonLeft + swatchWidth,
                        swatchTop + swatchHeight};
    RECT previousLegendRect{previousSwatch.right + swatchGap, legend.top,
                            previousSwatch.right + swatchGap + previousTextWidth, legend.bottom};
    RECT currentSwatch{previousLegendRect.right + groupGap, swatchTop,
                       previousLegendRect.right + groupGap + swatchWidth,
                       swatchTop + swatchHeight};
    RECT currentLegendRect{currentSwatch.right + swatchGap, legend.top,
                           currentSwatch.right + swatchGap + currentTextWidth, legend.bottom};
    drawPreviousOverlay(previousSwatch);
    DrawWidgetCard(dc, currentSwatch, kWidgetCyan, 2, 220);

    SetTextColor(dc, kWidgetMuted);
    DrawTextInRect(dc, previousLegend, previousLegendRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
    DrawTextInRect(dc, currentLegend, currentLegendRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);

    RECT plot{chart.left + yLabelWidth, legend.bottom + SpanY(body, 15),
              chart.right - SpanX(body, 10), chart.bottom - axisHeight};
    if (plot.right > plot.left + 20 && plot.bottom > plot.top + 10) {
      for (int line = 0; line <= 4; ++line) {
        const int y = plot.bottom - static_cast<int>((plot.bottom - plot.top) * line / 4.0);
        RECT grid{plot.left, y, plot.right, y + 1};
        AlphaBlendSolidColor(dc, grid, RGB(255, 255, 255), line == 0 ? 70 : 35);
      }

      SetTextColor(dc, kWidgetSubtle);
      const int axisPrecision = maximum >= 1.0 ? 1 : 2;
      const int labelRight = plot.left - SpanX(body, 6);
      RECT maxLabel{chart.left, plot.top - SpanY(body, 20),
                    labelRight, plot.top + SpanY(body, 50)};
      DrawTextInRect(dc, Fixed(maximum, axisPrecision), maxLabel,
                     DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
      const int middleY = plot.top + (plot.bottom - plot.top) / 2;
      RECT middleLabel{chart.left, middleY - SpanY(body, 35),
                       labelRight, middleY + SpanY(body, 35)};
      DrawTextInRect(dc, Fixed(maximum / 2.0, axisPrecision), middleLabel,
                     DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
      RECT zeroLabel{chart.left, plot.bottom - SpanY(body, 35),
                     labelRight, plot.bottom + SpanY(body, 35)};
      DrawTextInRect(dc, L"0", zeroLabel, DT_RIGHT | DT_SINGLELINE | DT_VCENTER);

      const int count = static_cast<int>(nativeDashboard_.octopusProfile.size());
      const auto yFor = [&](double value) {
        const double ratio = std::clamp(value / maximum, 0.0, 1.0);
        return static_cast<int>(plot.bottom - (plot.bottom - plot.top) * ratio);
      };
      const int groupWidth = count > 0
          ? static_cast<int>((plot.right - plot.left) / static_cast<double>(count)) : 0;
      const int barGap = std::max(2, SpanX(body, 6));
      const int barWidth = std::max(3, groupWidth - barGap * 2);

      SelectObject(dc, TierFont(FontTier::Small));
      for (int index = 0; index < count; ++index) {
        const auto& point = nativeDashboard_.octopusProfile[static_cast<size_t>(index)];
        const int groupLeft = plot.left + index * groupWidth;
        const int currentLeft = groupLeft + barGap;

        if (std::isfinite(point.currentTotal)) {
          RECT bar{currentLeft, yFor(point.currentTotal), currentLeft + barWidth, plot.bottom};
          if (bar.bottom > bar.top) DrawWidgetCard(dc, bar, kWidgetCyan, 3, 220);
        }
        if (std::isfinite(point.previousTotal)) {
          RECT bar{currentLeft, yFor(point.previousTotal), currentLeft + barWidth, plot.bottom};
          if (bar.bottom > bar.top) drawPreviousOverlay(bar);
        }

        SetTextColor(dc, kWidgetSubtle);
        RECT dayLabel{groupLeft, plot.bottom, groupLeft + groupWidth, chart.bottom};
        DrawTextInRect(dc, point.day, dayLabel, DT_CENTER | DT_SINGLELINE | DT_VCENTER);
      }
    }
    if (dottedPen) DeleteObject(dottedPen);
  } else if (chart.bottom > chart.top + 30) {
    SelectObject(dc, TierFont(FontTier::Small));
    SetTextColor(dc, kWidgetSubtle);
    DrawTextInRect(dc, L"使用量プロファイルを取得中", chart,
                   DT_CENTER | DT_SINGLELINE | DT_VCENTER);
  }

  SelectObject(dc, previousFont);
}


// Card pie merchant style, unified with the Kurashi app: the slice takes the
// bundled official icon's brand color, and the legend marker is that icon
// framed in the slice color. Merchants without an icon fall back to the
// Kurashi palette rotation and a plain slice-color square.
struct CardMerchantStyle {
  const wchar_t* iconFile = nullptr;
  COLORREF brandColor = 0;
  bool hasBrandColor = false;
};

CardMerchantStyle CardMerchantStyleFor(const std::wstring& name) {
  const auto contains = [&name](const wchar_t* needle) {
    return name.find(needle) != std::wstring::npos;
  };
  std::wstring upper = name;
  for (wchar_t& ch : upper) {
    if (ch >= L'a' && ch <= L'z') ch = static_cast<wchar_t>(ch - L'a' + L'A');
  }
  const auto containsUpper = [&upper](const wchar_t* needle) {
    return upper.find(needle) != std::wstring::npos;
  };
  if (contains(L"ゆうちょ")) return {L"service_yucho.png", RGB(80, 185, 70), true};
  if (contains(L"Olive") || contains(L"定額自動入金")) {
    return {L"service_olive.png", RGB(20, 175, 110), true};
  }
  if (contains(L"三井住友銀行")) return {L"service_smbc_bank.png", RGB(0, 135, 85), true};
  if (contains(L"三井住友") || contains(L"Vpass")) {
    return {L"service_smbc_card.png", RGB(20, 165, 140), true};
  }
  if (contains(L"楽天")) return {L"service_rakuten_card.png", RGB(215, 25, 30), true};
  if (contains(L"エポス")) return {L"service_epos.png", RGB(190, 80, 110), true};
  if (contains(L"イオン")) return {L"service_aeon.png", RGB(200, 0, 140), true};
  if (contains(L"奨学金") || contains(L"日本学生支援機構") || contains(L"JASSO")) {
    return {L"service_jasso.png", RGB(0, 175, 155), true};
  }
  if (contains(L"オクトパス") || contains(L"電気代")) {
    return {L"service_octopus.png", RGB(240, 85, 205), true};
  }
  if (contains(L"SBI")) return {L"service_sbi.png", RGB(45, 115, 205), true};
  if (contains(L"ファミリーマート") || containsUpper(L"FAMILYMART")) {
    return {L"service_familymart.png", RGB(0, 165, 75), true};
  }
  if (containsUpper(L"AMAZON")) return {L"service_amazon.png", RGB(245, 146, 0), true};
  if (contains(L"ヤオコー")) return {L"service_yaoko.png", RGB(230, 35, 35), true};
  return {};
}

COLORREF ShiftCardColorLightness(COLORREF color, double amount) {
  const double target = amount > 0 ? 255.0 : 0.0;
  const double f = amount > 0 ? amount : -amount;
  const auto mix = [target, f](int channel) {
    return static_cast<int>(std::lround(channel + (target - channel) * f));
  };
  return RGB(mix(GetRValue(color)), mix(GetGValue(color)),
             mix(GetBValue(color)));
}

std::vector<COLORREF> CardPieSliceColors(
    const std::vector<std::pair<std::wstring, int64_t>>& slices) {
  static constexpr COLORREF kPalette[] = {
      RGB(0, 184, 169), RGB(84, 150, 235), RGB(245, 146, 0),
      RGB(235, 90, 90), RGB(155, 109, 235), RGB(90, 200, 120),
      RGB(235, 200, 80), RGB(120, 130, 145)};
  std::vector<COLORREF> colors;
  colors.reserve(slices.size());
  for (size_t index = 0; index < slices.size(); ++index) {
    const CardMerchantStyle style = CardMerchantStyleFor(slices[index].first);
    const COLORREF base = style.hasBrandColor
        ? style.brandColor
        : kPalette[index % std::size(kPalette)];
    std::vector<COLORREF> candidates = {
        base, ShiftCardColorLightness(base, 0.4),
        ShiftCardColorLightness(base, -0.4),
        ShiftCardColorLightness(base, 0.65),
        ShiftCardColorLightness(base, -0.6)};
    if (!style.hasBrandColor) {
      std::vector<COLORREF> paletteFirst;
      for (size_t offset = 0; offset < std::size(kPalette); ++offset) {
        paletteFirst.push_back(kPalette[(index + offset) % std::size(kPalette)]);
      }
      paletteFirst.insert(paletteFirst.end(), candidates.begin(), candidates.end());
      candidates = std::move(paletteFirst);
    }
    COLORREF best = candidates.front();
    double bestMin = -1.0;
    for (const COLORREF candidate : candidates) {
      double minDistance = 1e18;
      for (const COLORREF used : colors) {
        const double dr = static_cast<double>(GetRValue(candidate)) - GetRValue(used);
        const double dg = static_cast<double>(GetGValue(candidate)) - GetGValue(used);
        const double db = static_cast<double>(GetBValue(candidate)) - GetBValue(used);
        minDistance = std::min(minDistance, std::sqrt(dr * dr + dg * dg + db * db));
      }
      if (minDistance >= 110.0) { best = candidate; break; }
      if (minDistance > bestMin) { bestMin = minDistance; best = candidate; }
    }
    colors.push_back(best);
  }
  return colors;
}


void Renderer::DrawCardSection(HDC dc, const RECT& card) {
  DrawSectionCard(dc, card);
  const RECT body = CardContentRect(card);
  HGDIOBJ previousFont = SelectObject(dc, TierFont(FontTier::Small));
  const auto yenText = [](int64_t yen) {
    std::wstring digits = std::to_wstring(yen < 0 ? -yen : yen);
    std::wstring grouped;
    for (size_t index = 0; index < digits.size(); ++index) {
      if (index > 0 && (digits.size() - index) % 3 == 0) grouped += L",";
      grouped += digits[index];
    }
    return (yen < 0 ? L"-" : L"") + grouped + L"円";
  };

  if (!std::isfinite(nativeDashboard_.cardMonthTotalYen)) {
    SetTextColor(dc, kWidgetSubtle);
    DrawTextInRect(dc, L"利用額を取得中", body,
                   DT_CENTER | DT_SINGLELINE | DT_VCENTER);
    SelectObject(dc, previousFont);
    return;
  }

  const int64_t monthTotal = static_cast<int64_t>(
      std::llround(nativeDashboard_.cardMonthTotalYen));
  constexpr int64_t kCardCapYen = 30000;
  const int bodyHeight = std::max(1L, body.bottom - body.top);
  const int titleHeight = std::clamp(bodyHeight * 16 / 100, 20, 44);
  RECT titleRect{body.left, body.top, body.right, body.top + titleHeight};
  SelectObject(dc, TierFont(FontTier::Medium));
  SetTextColor(dc, kWidgetText);
  DrawTextInRect(dc, L"クレカ利用額 " + yenText(monthTotal), titleRect,
                 DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);

  // Remaining headroom against the 30,000 yen cap.
  const int remainingHeight = std::clamp(bodyHeight * 12 / 100, 16, 32);
  RECT remainingRect{body.left, titleRect.bottom, body.right,
                     titleRect.bottom + remainingHeight};
  SelectObject(dc, TierFont(FontTier::Small));
  if (monthTotal > kCardCapYen) {
    SetTextColor(dc, kWidgetOrange);
    DrawTextInRect(dc,
                   L"あと使える額 0円（超過 " +
                       yenText(monthTotal - kCardCapYen) + L"）",
                   remainingRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
  } else {
    SetTextColor(dc, kWidgetMuted);
    DrawTextInRect(dc, L"あと使える額 " + yenText(kCardCapYen - monthTotal),
                   remainingRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
  }

  // Recent three items.
  const int listTop = remainingRect.bottom + SpanY(body, 20);
  const int lineHeight = std::clamp(SpanY(body, 80), 13, 26);
  const size_t rows = std::min<size_t>(3, nativeDashboard_.cardItems.size());
  SelectObject(dc, TierFont(FontTier::Small));
  const int amountWidth = std::max(60, SpanX(body, 210));
  for (size_t index = 0; index < rows; ++index) {
    const auto& item = nativeDashboard_.cardItems[index];
    const int top = listTop + static_cast<int>(index) * lineHeight;
    int labelLeft = body.left;
    const CardMerchantStyle itemStyle = CardMerchantStyleFor(item.place);
    if (itemStyle.iconFile) {
      const int iconSize = std::clamp(lineHeight - 2, 12, 22);
      const RECT iconRect{body.left, top + (lineHeight - iconSize) / 2,
                          body.left + iconSize,
                          top + (lineHeight + iconSize) / 2};
      DrawPremultipliedBitmap(
          dc, NativeServiceIconBitmap(itemStyle.iconFile, iconSize, iconSize),
          iconRect);
      labelLeft = iconRect.right + SpanX(body, 16);
    }
    RECT labelRect{labelLeft, top, body.right - amountWidth, top + lineHeight};
    RECT amountRect{body.right - amountWidth, top, body.right,
                    top + lineHeight};
    SetTextColor(dc, kWidgetMuted);
    DrawTextInRect(dc,
                   item.date + L" " + item.place +
                       (item.detail.empty()
                            ? std::wstring()
                            : L" (" + item.detail + L")"),
                   labelRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
    SetTextColor(dc, kWidgetText);
    DrawTextInRect(dc, yenText(item.amountYen), amountRect,
                   DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
  }

  // Merchant pie chart aggregated from the received items (up to 31).
  // Anything beyond the received items (month total above their sum) and
  // merchants past the top four fold into その他.
  std::map<std::wstring, int64_t> byPlace;
  int64_t itemsSum = 0;
  for (const auto& item : nativeDashboard_.cardItems) {
    if (item.amountYen <= 0) continue;
    byPlace[item.place] += item.amountYen;
    itemsSum += item.amountYen;
  }
  std::vector<std::pair<std::wstring, int64_t>> slices(
      byPlace.begin(), byPlace.end());
  std::sort(slices.begin(), slices.end(),
            [](const auto& a, const auto& b) { return a.second > b.second; });
  int64_t otherYen = std::max<int64_t>(0, monthTotal - itemsSum);
  if (slices.size() > 4) {
    for (size_t index = 4; index < slices.size(); ++index) {
      otherYen += slices[index].second;
    }
    slices.resize(4);
  }
  if (otherYen > 0) slices.emplace_back(L"その他", otherYen);
  const int64_t chartTotal = std::max<int64_t>(monthTotal, itemsSum);
  // Slices are scaled against a 30,000 yen cap: below the cap the rest of
  // the circle stays empty (未使用), above it the cap is ignored and the
  // actual total fills the circle.
  const int64_t chartDenominator = std::max(kCardCapYen, chartTotal);

  const int chartTop = listTop + static_cast<int>(rows) * lineHeight +
                       SpanY(body, 30);
  const int chartHeight = static_cast<int>(body.bottom - chartTop);
  if (!slices.empty() && chartTotal > 0 && chartHeight >= 48) {
    const std::vector<COLORREF> sliceColors = CardPieSliceColors(slices);
    const int diameter = std::min(chartHeight, SpanX(body, 300));
    const int pieTop = chartTop + std::max(0, (chartHeight - diameter) / 2);
    RECT pieRect{body.left, pieTop, body.left + diameter,
                 pieTop + diameter};
    const double centerX = (pieRect.left + pieRect.right) / 2.0;
    const double centerY = (pieRect.top + pieRect.bottom) / 2.0;
    const double radius = diameter / 2.0;
    constexpr double kPi = 3.14159265358979323846;
    HGDIOBJ previousPen =
        SelectObject(dc, CachedPen(PS_SOLID, 1, kWidgetSurface));
    if (chartTotal < chartDenominator) {
      // Empty remainder up to the 30,000 yen cap.
      SelectObject(dc, CachedSolidBrush(kWidgetTrack));
      Ellipse(dc, pieRect.left, pieRect.top, pieRect.right, pieRect.bottom);
    }
    double angle = -kPi / 2.0;  // start at twelve o'clock
    for (size_t index = 0; index < slices.size(); ++index) {
      const double sweep =
          2.0 * kPi * static_cast<double>(slices[index].second) /
          static_cast<double>(chartDenominator);
      SelectObject(dc, CachedSolidBrush(
          sliceColors[index]));
      if (slices.size() == 1 && chartTotal >= chartDenominator) {
        Ellipse(dc, pieRect.left, pieRect.top, pieRect.right, pieRect.bottom);
      } else {
        // GDI Pie draws counter-clockwise from the first radial to the
        // second, so pass end then start to sweep clockwise on screen.
        const int x1 = static_cast<int>(
            centerX + radius * std::cos(angle + sweep));
        const int y1 = static_cast<int>(
            centerY + radius * std::sin(angle + sweep));
        const int x2 =
            static_cast<int>(centerX + radius * std::cos(angle));
        const int y2 =
            static_cast<int>(centerY + radius * std::sin(angle));
        Pie(dc, pieRect.left, pieRect.top, pieRect.right, pieRect.bottom,
            x1, y1, x2, y2);
      }
      angle += sweep;
    }
    SelectObject(dc, previousPen);

    // Legend with amounts, right of the pie.
    const int legendLeft = pieRect.right + SpanX(body, 40);
    const int legendLineHeight =
        std::clamp(chartHeight / static_cast<int>(slices.size()), 13, 26);
    const int legendTop = chartTop + std::max(
        0, (chartHeight -
            legendLineHeight * static_cast<int>(slices.size())) / 2);
    const int swatch = std::clamp(legendLineHeight - 2, 14, 24);
    for (size_t index = 0; index < slices.size(); ++index) {
      const int top = legendTop + static_cast<int>(index) * legendLineHeight;
      RECT swatchRect{legendLeft, top + (legendLineHeight - swatch) / 2,
                      legendLeft + swatch,
                      top + (legendLineHeight + swatch) / 2};
      const CardMerchantStyle style = CardMerchantStyleFor(slices[index].first);
      HBITMAP icon = style.iconFile
          ? NativeServiceIconBitmap(style.iconFile, swatch - 4, swatch - 4)
          : nullptr;
      if (icon) {
        // Official icon framed in its slice color (Kurashi legend parity).
        HGDIOBJ previousBrush = SelectObject(dc, CachedSolidBrush(sliceColors[index]));
        HGDIOBJ previousMarkerPen = SelectObject(dc, CachedPen(PS_SOLID, 1, sliceColors[index]));
        RoundRect(dc, swatchRect.left, swatchRect.top, swatchRect.right,
                  swatchRect.bottom, 6, 6);
        SelectObject(dc, previousMarkerPen);
        SelectObject(dc, previousBrush);
        const RECT iconRect{swatchRect.left + 2, swatchRect.top + 2,
                            swatchRect.right - 2, swatchRect.bottom - 2};
        DrawPremultipliedBitmap(dc, icon, iconRect);
      } else {
        FillRect(dc, &swatchRect, CachedSolidBrush(sliceColors[index]));
      }
      RECT labelRect{swatchRect.right + SpanX(body, 20), top,
                     body.right - amountWidth, top + legendLineHeight};
      RECT amountRect{body.right - amountWidth, top, body.right,
                      top + legendLineHeight};
      SetTextColor(dc, kWidgetMuted);
      DrawTextInRect(dc, slices[index].first, labelRect,
                     DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS);
      SetTextColor(dc, kWidgetText);
      DrawTextInRect(dc, yenText(slices[index].second), amountRect,
                     DT_RIGHT | DT_SINGLELINE | DT_VCENTER);
    }
  }
  SelectObject(dc, previousFont);
}

void Renderer::DrawEnergySwitchBotSection(HDC dc, const RECT& card) {
  const RECT body = CardContentRect(card);
  const size_t plugDeviceCount = std::min<size_t>(4, nativeDashboard_.switchBotDevices.size());
  const int plugLineHeight = std::clamp(SpanY(body, 110), 12, 22);
  const int plugRowGap = std::max(1, SpanY(body, 10));
  const RECT plugRect = EnergySwitchBotRectFromCard(
      card, nativeDashboard_.switchBotDevices.size());

  HGDIOBJ previousFont = SelectObject(dc, TierFont(FontTier::Small));
  SetTextColor(dc, kWidgetSubtle);
  if (plugDeviceCount == 0) {
    DrawTextInRect(dc, L"Plug Mini情報なし", plugRect,
                   DT_CENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_VCENTER);
  } else {
    const int plugColumnGap = std::max(8, SpanX(body, 24));
    const int plugRectWidth = static_cast<int>(plugRect.right - plugRect.left);
    for (size_t i = 0; i < plugDeviceCount; ++i) {
      const int plugRow = static_cast<int>(i / 2);
      const int plugColumn = static_cast<int>(i % 2);
      const int rowStartIndex = plugRow * 2;
      const int devicesInRow =
          std::min(2, static_cast<int>(plugDeviceCount) - rowStartIndex);
      const int plugRowWidth =
          devicesInRow == 2 ? plugRectWidth * 80 / 100 : plugRectWidth;
      const int plugRowLeft = plugRect.left + (plugRectWidth - plugRowWidth) / 2;
      const int plugColumnWidth =
          (plugRowWidth - plugColumnGap * (devicesInRow - 1)) / devicesInRow;
      const int left = plugRowLeft + plugColumn * (plugColumnWidth + plugColumnGap);
      const int top = plugRect.top + plugRow * (plugLineHeight + plugRowGap);
      RECT deviceRect{left, top, left + plugColumnWidth, top + plugLineHeight};
      DrawTextInRect(dc, nativeDashboard_.switchBotDevices[i], deviceRect,
                     DT_CENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_VCENTER);
    }
  }
  SelectObject(dc, previousFont);
}

}  // namespace hp