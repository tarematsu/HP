import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const parser = readFileSync(
  new URL('../../native/src/dashboard_data.cpp', import.meta.url), 'utf8');
const header = readFileSync(
  new URL('../../native/src/dashboard_data.h', import.meta.url), 'utf8');
const sections = readFileSync(
  new URL('../../native/src/renderer_panels/data_sections.inc', import.meta.url),
  'utf8');

test('native parses card usage from the dashboard payload', () => {
  assert.match(header, /cardMonthTotalYen/);
  assert.match(header, /struct CardUsageItemData/);
  assert.match(parser, /json::Object\(root, L"card"\)/);
  assert.match(parser, /L"monthTotalYen"/);
  assert.match(parser, /revisions\.card/);
});

test('dedicated card panel shows month total and recent items', () => {
  assert.match(sections, /DrawCardSection/);
  assert.match(sections, /今月のクレカ利用額/);
  assert.match(sections, /あと使える額/);
  assert.match(sections, /kCardCapYen - monthTotal/);
  assert.match(sections, /monthTotal > kCardCapYen/);
  assert.match(sections, /超過/);
  assert.match(sections, /cardItems\[index\]/);
  assert.match(sections, /!std::isfinite\(nativeDashboard_\.cardMonthTotalYen\)/);
  // The energy card no longer embeds the card strip.
  assert.doesNotMatch(sections, /hasCard/);
});

test('card panel adds a merchant pie chart under the recent three items', () => {
  // Parser keeps all 31 received items so the chart can aggregate them.
  assert.match(parser, /cardItems\.size\(\) < 31/);
  // Recent list is three rows; the rest feeds the pie aggregation.
  assert.match(sections, /std::min<size_t>\(3, nativeDashboard_\.cardItems\.size\(\)\)/);
  assert.match(sections, /byPlace\[item\.place\] \+= item\.amountYen/);
  assert.match(sections, /slices\.emplace_back\(L"その他", otherYen\)/);
  assert.match(sections, /monthTotal - itemsSum/);
  assert.match(sections, /Pie\(dc, pieRect\.left/);
});

test('card pie chart scales against a 30,000 yen cap', () => {
  // Denominator is the cap below it, the actual total above it.
  assert.match(sections, /kCardCapYen = 30000/);
  assert.match(sections,
    /chartDenominator = std::max\(kCardCapYen, chartTotal\)/);
  assert.match(sections, /static_cast<double>\(chartDenominator\)/);
  // The unused remainder up to the cap is drawn as an empty track circle,
  // and a single slice only becomes a full ellipse at/above the cap.
  assert.match(sections, /chartTotal < chartDenominator/);
  assert.match(sections, /CachedSolidBrush\(kWidgetTrack\)/);
  assert.match(sections,
    /slices\.size\(\) == 1 && chartTotal >= chartDenominator/);
});

test('recent items show the optional detail annotation', () => {
  // Amazon product abbreviation matched in the morning aggregation;
  // pie aggregation stays by place.
  assert.match(header, /std::wstring detail/);
  assert.match(parser, /json::Text\(item, L"detail"\)/);
  assert.match(sections, /item\.detail\.empty\(\)/);
  assert.match(sections, /L" \(" \+ item\.detail \+ L"\)"/);
});
