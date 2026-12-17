import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const browserRadar = readFileSync(
  new URL('../../cloud/src/radar_browser_frame.ts', import.meta.url),
  'utf8',
);
const cloudRadar = readFileSync(
  new URL('../../cloud/src/radar_source.ts', import.meta.url),
  'utf8',
);

test('radar location marker is projected from RADAR_CENTER and drawn above rain', () => {
  assert.match(cloudRadar, /radar-frame-v14-z10-640x360-downsampled-next22-next09-nowcast/);
  assert.match(browserRadar, /const x = panelX \+ \(world\.x - panel\.worldLeft\) \* scaleX/);
  assert.match(browserRadar, /const y = \(world\.y - panel\.worldTop\) \* scaleY/);

  const satellite = browserRadar.indexOf('drawBase(satellite, panel, panelX);');
  const rain = browserRadar.indexOf('for (const { tile, bitmap } of loadedTiles)');
  const marker = browserRadar.indexOf('drawLocationMarker(panel, panelX);');
  const label = browserRadar.indexOf('drawPanelLabel(panel, panelX);');

  assert.ok(satellite >= 0, 'satellite layer draw is missing');
  assert.ok(rain > satellite, 'rain must be drawn after satellite');
  assert.ok(marker > rain, 'location marker must be drawn after rain');
  assert.ok(label > marker, 'date/time label must be drawn after the marker');
});

test('location marker uses a Google Maps-style blue dot with white ring and accuracy halo', () => {
  assert.match(browserRadar, /rgba\(66,133,244,0\.20\)/);
  assert.match(browserRadar, /context\.arc\(x, y, 13, 0, fullCircle\)/);
  assert.match(browserRadar, /rgba\(255,255,255,0\.98\)/);
  assert.match(browserRadar, /context\.arc\(x, y, 9, 0, fullCircle\)/);
});
