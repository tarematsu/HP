import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dataSections = readFileSync(
  new URL('../../native/src/renderer_panels/data_sections.inc', import.meta.url),
  'utf8',
);
const radarSection = readFileSync(
  new URL('../../native/src/renderer_panels/radar_section.inc', import.meta.url),
  'utf8',
);
const environment = readFileSync(
  new URL('../../native/src/renderer_panels/environment_sections.inc', import.meta.url),
  'utf8',
);

test('card pie leaves the legend enough width for merchant names', () => {
  // Pie is capped at 30% of the body width and the amount column at 21%,
  // so legend labels are not truncated to a few characters.
  assert.match(dataSections, /SpanX\(body, 300\)/);
  assert.match(dataSections, /SpanX\(body, 210\)/);
  assert.match(dataSections, /legendTop/);
});

test('radar fits the whole three-panel frame so time labels stay visible', () => {
  assert.match(radarSection, /kRadarCanvasWidth \/ kRadarCanvasHeight/);
  assert.match(radarSection, /StretchRadarInto\(dc, fitRect, radarFrameBitmap_\)/);
  assert.doesNotMatch(radarSection, /StretchRadarInto\(dc, bounds/);
  assert.match(radarSection, /現在・22時・9時/);
});

test('air graph labels its CO2 range and 24h window', () => {
  assert.match(environment, /CO2 /);
  assert.match(environment, /24時間/);
});
