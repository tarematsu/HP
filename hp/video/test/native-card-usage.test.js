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

test('energy card shows month total and recent card items', () => {
  assert.match(sections, /今月の利用額/);
  assert.match(sections, /cardItems\[index\]/);
  // Strip stays hidden until the first summary arrives.
  assert.match(sections, /hasCard = std::isfinite\(nativeDashboard_\.cardMonthTotalYen\)/);
});
