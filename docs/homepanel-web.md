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
no framework. Felis (below) adds one 78KB WebP.

## URL and pairing

- Page: `https://homepanel-cloud.tarematsu.workers.dev/panel`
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

## Felis resident

Felis wanders around the panel
(`hp/video/public/felis.js` + `felis/felis.webp`): every
half-minute or so she glides to another corner or edge,
facing her direction of travel, and idles there with
irregular blinks (sometimes double), gaze shifts, head
tilts and a slow breathing scale. A speech bubble opens
toward the panel centre from wherever she is. Motion pauses
while the page is hidden or while she is speaking, and
`prefers-reduced-motion` keeps her in her home corner.

She speaks up on her own every 12-25 minutes, choosing a line
from the dashboard payload the panel already fetched (CO2
over 1000ppm asks for ventilation, rain, card total, music,
time of day), so there is no extra polling and no D1 growth.
Urgent lines have a 1-hour cooldown. During the night-shift
sleep window (12:00-20:00 JST) she is bubble-only. Tapping
her makes her answer; the 声オン/声オフ button mutes her
(persisted in `localStorage`).

Voice clips are pre-generated with chibi-tts + chibi-yomi
(simulacra-inc, Apache-2.0; voice "mio") and committed as
Opus files: the fixed 22-phrase bank is ~200KB total, so no
TTS model or WASM runs on the Surface Go or in the Worker,
and the strict CSP needs no exception for an external model
host. Running chibi-tts in the browser instead would cost a
~10MB first download (3.1MB tts + 6.8MB yomi, int4) plus
~21MB of WASM memory to speak lines that are already known
ahead of time, so synthesis stays at build time:

```sh
cd hp/video && npm install --no-save chibi-runtime
node scripts/generate-felis-voice-chibi.mjs  # writes public/felis/voice/*.opus
```

Playback is a plain audio element; WebAudio amplitude drives
the mouth overlay. When audio is locked/muted, the bubble
plus timed mouth motion carry the line, so the panel never
breaks on a missing clip. A designed Irodori-TTS voice can
replace the clips later via
`scripts/generate-felis-voice.mjs` (same paths); its
~1.19B-parameter model likewise never runs on the device.

## Kiosk on Debian

```sh
chromium --kiosk --noerrdialogs --disable-infobars \
  --autoplay-policy=no-user-gesture-required \
  https://homepanel-cloud.tarematsu.workers.dev/panel
```

The autoplay flag lets Felis speak without a first tap;
without it, any tap on the panel unlocks audio.

Run it as a user service after the resident Stationhead /
sensor / Hey Muse services; the panel needs no special
permissions and can restart independently.
