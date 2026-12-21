# HomePanel Web panel

Web replacement for the native HomePanel dashboard display,
for the Debian Surface Go (4GB RAM). The native app's other
jobs stay outside the browser:

- Stationhead 6 parallel playback: resident process, unchanged.
- CO2 sensor (UD-CO2S serial): resident daemon posts the same
  compact telemetry to HomePanel Cloud; the panel only reads
  the resulting environment history back.
- Hey Muse always-on: resident, unchanged.

The panel itself is display-only and light: one static page,
no images, no framework.

## URL and pairing

- Page: `https://homepanel-cloud.tarematsu.workers.dev/panel.html`
  (static asset of `homepanel-cloud`, source in
  `hp/video/public/panel.{html,css,js}`).
- First open asks for a pairing code. Codes are issued with
  the job-only token (`POST /v1/pairing/code`) and are
  single-use; the page registers as a paired device
  (`HomePanel Web`) and keeps only its per-device secret in
  `localStorage`. No secret is embedded in the page.
- Data: `GET /v1/dashboard.json` with the paired-device
  secret (native device tokens keep working as before).
  One payload carries weather, electricity (Octopus), card
  usage, room CO2/temperature/humidity, SwitchBot plugs,
  Stationhead now-playing and NHK headlines — the same
  snapshot the native panel fetches, so D1 reads/writes do
  not grow.
- Refresh: every 5 minutes with `If-None-Match` (304 when
  unchanged), paused while the page is hidden. The last
  payload is cached in `localStorage` and rendered first on
  startup; a failed refresh keeps showing it with its
  update time. A 401 (revoked pairing) clears the cache and
  returns to the pairing form.
- `#demo` renders sample data without pairing, for layout
  checks.

## Kiosk on Debian

```sh
chromium --kiosk --noerrdialogs --disable-infobars \
  https://homepanel-cloud.tarematsu.workers.dev/panel.html
```

Run it as a user service after the resident Stationhead /
sensor / Hey Muse services; the panel needs no special
permissions and can restart independently.
