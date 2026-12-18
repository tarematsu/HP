// Rain-radar card rendering for the lower main-row radar region.
// The composed frame is 640x360 (three time panels side by side) while the
// card is much closer to square, so center-cropping it to fill the card
// clipped the outer panels' time labels. Fit the whole frame inside the
// card instead and use the leftover top band for a caption.
void Renderer::DrawRadarSection(HDC dc, const RECT& card) {
  const RECT& bounds = card;
  const int radius = CardRadius(bounds);
  DrawSectionCard(dc, bounds);

  const int cardWidth = std::max(1L, bounds.right - bounds.left);
  const int cardHeight = std::max(1L, bounds.bottom - bounds.top);
  const int fitWidth = std::min(
      cardWidth, cardHeight * kRadarCanvasWidth / kRadarCanvasHeight);
  const int fitHeight = std::max(
      1, fitWidth * kRadarCanvasHeight / kRadarCanvasWidth);
  const RECT fitRect{
      bounds.left + (cardWidth - fitWidth) / 2,
      bounds.top + (cardHeight - fitHeight) / 2,
      bounds.left + (cardWidth + fitWidth) / 2,
      bounds.top + (cardHeight + fitHeight) / 2};

  bool hasFrame = false;
  {
    std::lock_guard lock(radarFrameMutex_);
    hasFrame = radarFrameBitmap_ != nullptr;
    if (hasFrame) {
      HRGN rounded = CreateRoundRectRgn(
          bounds.left, bounds.top, bounds.right + 1, bounds.bottom + 1,
          radius, radius);
      ExtSelectClipRgn(dc, rounded, RGN_AND);
      DeleteObject(rounded);
      StretchRadarInto(dc, fitRect, radarFrameBitmap_);
      SelectClipRgn(dc, nullptr);
    }
  }
  if (!hasFrame) {
    HGDIOBJ previousFont = SelectObject(dc, TierFont(FontTier::Small));
    SetTextColor(dc, kWidgetMuted);
    DrawTextInRect(
        dc, L"レーダー画像を準備中", fitRect,
        DT_CENTER | DT_SINGLELINE | DT_VCENTER);
    SelectObject(dc, previousFont);
  }

  const int topBand = static_cast<int>(fitRect.top - bounds.top);
  const int bandPad = std::clamp(cardWidth * 40 / 1000, 8, 20);
  if (topBand >= 24) {
    HGDIOBJ previousFont = SelectObject(dc, TierFont(FontTier::Small));
    SetTextColor(dc, kWidgetMuted);
    RECT captionRect{bounds.left + bandPad, bounds.top,
                     bounds.right - bandPad, fitRect.top};
    DrawTextInRect(dc, L"現在・22時・9時", captionRect,
                   DT_LEFT | DT_SINGLELINE | DT_VCENTER);
    SelectObject(dc, previousFont);
  }
  DrawCardOutline(dc, bounds, radius);
}
