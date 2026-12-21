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

She speaks up on her own at irregular intervals (mostly
10-30 minutes, sometimes 3-8, sometimes 30-55, occasionally
with a short follow-up line half a minute later), choosing a
line from the dashboard payload the panel already fetched
(CO2 over 1000ppm asks for ventilation, rain, card total,
music, time of day) and never repeating her previous line,
so there is no extra polling and no D1 growth. Dashboard
changes also prompt remarks of their own: CO2 crossing
1000ppm (and clearing after ventilation), rain probability
reaching 60%, a new card charge, and sometimes a track
change. Urgent lines have a 1-hour cooldown, event lines
30 minutes. During the night-shift sleep window
(12:00-20:00 JST) she is bubble-only. The 声オン/声オフ
button mutes her (persisted in `localStorage`).

She answers speech, too. Tapping her or the 話す button
listens for one utterance (Web Speech API, `ja-JP`, interim
transcript shown in the bubble) and replies from the phrase
bank, using the same dashboard payload for data questions:
time, CO2, room temperature/humidity, rain, card total,
electricity, and the Stationhead track. Greetings and small
talk get their own replies; anything else gets an
acknowledgement and she keeps listening for the continuation.
The heard text is shown with her reply so mishearings are
visible. The optional 聞き耳 toggle (off by default,
persisted) keeps recognition running and answers when she
hears 「フェリス」 plus a command, or prompts and waits for
the next utterance when only called. The ear pauses while
she is speaking (she must not trigger herself, and the music
is right there), while the page is hidden, and during the
sleep window, resuming on its own afterwards; push-to-talk
works at any hour. Caveats: Chrome's `SpeechRecognition`
sends audio to Google's speech service, so the ear means a
live mic stream to Google while it is on; plain Chromium
builds usually lack the service entirely, in which case the
buttons disable themselves after the first failure and she
falls back to tap phrases. Replies are keyword-matched
against the fixed phrase bank, not a language model, so
free-form conversation beyond the topics above stays at
acknowledgement level; the resident Hey Muse process remains
the route to the real assistant.

Voice clips are pre-generated with chibi-tts + chibi-yomi
(simulacra-inc, Apache-2.0; voice "mio") and committed as
Opus files: the fixed 51-phrase bank is ~480KB total, so no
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
  --use-fake-ui-for-media-stream \
  https://homepanel-cloud.tarematsu.workers.dev/panel
```

The autoplay flag lets Felis speak without a first tap;
without it, any tap on the panel unlocks audio. The
media-stream flag pre-accepts the microphone permission so
voice input works in kiosk mode; note the SpeechRecognition
caveat above (a Google Chrome build may be needed for it to
function at all).

Run it as a user service after the resident Stationhead /
sensor / Hey Muse services; the panel needs no special
permissions and can restart independently.
