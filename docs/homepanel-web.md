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
no framework. Felis (below) adds two WebPs (78KB bust-up fallback,
87KB full-body sprite) and a ~37KB 2D module.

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

Felis is the centre stage of the panel
(`hp/video/public/felis.js`): she stands large in the
middle (nearly the full panel height) while the dashboard
cards scatter in the left/right columns around her. Her
stage is fixed at the exact centre of the screen; every
half-minute or so she strolls a little inside it (small
--inner-x/--inner-y offsets, never a move of the stage
itself), facing her direction of travel, and idles there with
irregular blinks (sometimes double), gaze shifts, head
tilts and a slow breathing scale. A speech bubble opens
beside her head. Motion pauses
while the page is hidden or while she is speaking, and
`prefers-reduced-motion` keeps her in her home spot.

She is a full-body 2D figure (`felis2d.js`): the avatar
illustration itself, extended to a full body with balanced
~6-head proportions (smaller head, longer legs, hem above
the knees; earlier extensions read top-heavy). A
five-view turnaround sheet (front / side / back / from
above / from below, `felis/felis-full.webp` plus
`felis-side/back/top/bottom.webp`, 63–107KB each, one scale;
built by `hp/video/scripts/make-felis-fullbody.py --sheet`
from an image-model turnaround of the bust-up avatar on a
magenta background, chroma-keyed and sliced) lets her hold
up from other angles: she walks in profile (leg strip
drawn twice, darkened far leg scissoring against the near
one), turns her back for a few seconds now and then while
idling upright, and a strong look up/down shows her from
above/below. View swaps hide inside a rotation squeeze;
poses, gestures, talking and listening always face front,
where the part animation lives. Each frame the
sprite is clipped into parts — head, arms, skirt, legs,
torso as the remainder — and transformed around their
joints, Live2D-style: hair and skirt sway, blink (eyelid
patches over the painted eyes), gaze (head shift/tilt;
the painted irises do not move), mouth moving with the
voice amplitude (mouth patch over the painted smile),
breathing, walking arm/leg swing, listening lean and tap
hop (~45KB module, ~13KB gzip, 30fps, paused while hidden). No
library, no WASM; the same-origin sprites are the only
added download (turnaround views load after the front), and the earlier procedural figure remains
in the module as the pre-load / load-failure fallback. She also changes pose freely on an irregular timer —
standing, sitting on a cushion with knees bent, lying down
on a pillow, sleeping (eyes closed, slow breath, floating
Zzz), plus stretch and wave gestures — blending continuously
so the transition is the sitting-down / lying-down /
getting-up motion itself. Poses follow context: the sleep
window keeps her asleep or resting, spoken lines and replies
move her body to match (wake = stand + stretch,
おやすみ = sleep), direct voice requests (座って / 寝転んで /
立って / 伸びして / 手を振って) are obeyed and held for a few
minutes, being spoken to wakes her to a sitting listen, a tap
rouses her, and she always gets up before wandering (rarely,
in the sleep window). The bust-up WebP (`felis/felis.webp`,
eyelid/mouth
overlays) remains the fallback when canvas 2D is unavailable.
(The earlier chibi 3D figure was removed 2026-12-22; the 2D
full body is the base for further motion work.) The illustration-based 3D figure and the maid/dirndl/Evies
outfit options were removed 2026-12-22: she is always the
BOOTH 3D Felis below as the base body, with the 2D full
body kept only as a silent WebGL-failure fallback. The stage
stays hidden until the 3D figure is ready (or has failed), so
the old bust-up / 2D figure never flashes while the model
loads.

The figure keeps the BOOTH free avatar Felis (Ryuku Labo,
item 5385176, chosen because she shares Felis's name) for
the head, hair, cat ears and tail, transplanted onto the
RINNE Sotai S body (rinne-official, item 6227959) below the
neck, whose proportions and cross-sections read far better
without lilToon. The Felis VN3 licence (ver.20250426)
permits modification, redistribution of modified data, and
embedding in software; the RINNE terms permit free use,
modification and redistribution for personal and commercial
purposes with credit optional, so the base model is bundled
(~970KB) and needs no per-device import.
`scripts/build-felis-rinne.py` does the transplant: the
Felis armature keeps its bone orientations (the renderer's
measured animation axes) while every body joint pivot moves
to the RINNE position scaled to Felis's neck height, RINNE
skin weights ride along by bone name (fingers renamed,
breast/toe-end weights folded into Chest/Toes, its ~70
OFF/shape-change keys dropped after baking the bust from
the author's own BreastSlim key in reverse (factor -1.8,
so the bust grows fuller along the designed vector field,
front only with the back extent unchanged), mesh gently
decimated), the
lilToon-authored skin texture is retoned warm like the face
with a COLOR_0 AO bake (underbust, armpits, inner thighs),
and the white base underwear was removed (2026-12-22). Hair,
cat ears and tail stay gold. The renderer skins her on the
GPU and drives the real joints: walk swing, stand/sit/lie/
sleep poses, wave, stretch, head gaze/tilt, ear twitches,
tail sway, and blink/mouth/smile morphs, sharing the 2D state
API. Skin weights remap to 26 core bones (every tail
segment included, fitting the WebGL1 minimum uniform
budget); finger bones join when the GPU reports uniform
room (46 joints at 200+ vec4, all 56 at 240+), so palms
curl on real finger joints where the hardware allows and
ride the hand where it does not. The tail and each palm
have ten patterns of their own (2026-12-22), rolled and
crossfaded independently of the pose patterns: the tail
curls up, rolls tight, stretches straight, hooks like a
question mark, drags low, wraps to the other side or wags
fast (most patterns keep a sideways curl bias so it flows
beside one leg from the front; sleep damps the sway and
the body-wrap survives per pattern), and her fingers open
flat or spread, half-close, make a soft fist, a fist, a
cat paw, a point, a pinky sign or a cup, each hand on its
own clock with context layered over (wave/stretch open
the hand, listening clasps it, talking opens it a little,
sleep relaxes it). Lying/sleeping rolls her
sideways into one of ten cat-like sleeping patterns
(hand-pillow curl, hug-knees, sprawl, tight ball, loose
spoon, arms by her head, supine star, knee pillow,
mermaid, diagonal sprawl), repositioning slowly between
them while asleep with a small stir; the curled body
sits in the middle of the stage instead of along its
bottom edge. Standing, sitting and lying awake likewise
have ten patterns each (2026-12-22), all soft and
feminine -- clasped hands, hand on hip, pigeon toes and
contrapposto standing; knees together, mermaid sweep,
knee hug, diamond and perched sitting; propped elbow,
cheek pillow, figure-four and starfish lying -- picked
fresh on entering a pose and crossfaded every so often
while she stays in it (never while walking, talking or
listening, so gestures layer over the pattern). On top of
the stance patterns sit pre-made scene pose libraries
(2026-12-22): ten saved poses per scene for joy, anger,
sorrow and pleasure (喜怒哀楽) plus greeting, listening,
explaining, surprise, shyness, thinking, sleepiness and
worry. A spoken line or reply picks its scene
(`sceneForPhrase` / the reply's `scene`), `setScene` rolls
one of the ten (never the same twice in a row for that
scene), crossfades it over the loose base animation --
arms, head, ears, tail, palms, eyelid droop, a small
bounce/sway and the smile morph (scene base values joy
1.0, greeting 0.9, pleasure 0.85, shy 0.8, listening
0.6, explaining 0.55, surprised/thinking 0.3, sleepy
0.2, worried 0.05, sorrow -0.55, anger -0.7 around the
neutral 0.55; sleep melts it to 0.15 and speech energy
brightens it a touch, cap 1.05, negatives compressed
0.5x into a pout) -- holds it a few seconds and lets it melt
away; lying, sleeping and walking fade it out, and direct
requests (喜んで / 怒ってみて / 悲しい / 楽しい / びっくり /
照れて / 考えて) play the matching scene. Toon-step shading with a warm
pink shadow tint, rim light and an inverted-hull outline
stand in for lilToon. Animation was reworked from recorded
single-joint and full-motion renders, which caught mirrored
leg axes (thigh forward z+ left / z- right, knee flexion
opposite) that had both legs swinging together and the sit
splitting front/back, and arm raises overshooting behind
her back: now a blended gait with mid-swing knee flexion,
heel-strike/toe-off feet, hips yaw/roll with chest
counter-rotation and head stabilisation, centre-of-mass bob
(twice per stride, lowest at double support) and weight
shift over the stance leg, idle weight wandering countered
up the spine, breathing (slower/deeper asleep), hop with
anticipation crouch, tuck and landing absorption,
wave/stretch envelopes with overshoot and hold, sitting
hands toward thighs, layered talking gestures, listening
lean, and asymmetric blink. Verified by software-rendering
the base figure from eight angles, in idle/walk/wave/stretch/
hop/sit/lie/talk poses, and recording the motion; real-device
display is unconfirmed. Bounds are normalised to the panel
figure; talk/listen/voice switching stay shared. Face skin is
matched to the body skin by `scripts/retone-felis-face.py`
(skin-median gain on the face texture, eyes/blush untouched),
since the head and body packs sat at different tones.
Animation follow-through includes transition-velocity lean
(sitting down / lying down / standing up), speech-energy
gestures, listening nod pulses, idle micro-actions (glance /
shrug / head tilt), spring head lag with settle, arm swing
lag, sitting foot-tap, sleeping sigh and occasional double
blink. Hands, feet and tail also carry loose micro-motion:
layered incommensurate-sine drift per side (resting flare,
elbow bend, wrist roll, stance width, soft knees, tail curl)
so nothing holds a fixed or mirrored pose. At rest her arms
hang beside her thighs -- hands just touching or just clear
as the drift wanders, elbows softly bent -- rather than
held out on a diagonal. Forearms and
hands trail their targets on underdamped springs and flop
into place, the listening clasp eases in unevenly and keeps
re-gripping, talking gestures ride noise, toes tap, sitting
knees sway with alternating foot-taps, lying legs scissor a
touch, the tail tip flicks now and then, and idle fidgets
fold one arm up, shake a hand out, shuffle a foot or sway
sitting knees. A recorded-motion self-critique (2026-12-22)
also fixed the idle back-turn carrying into stretch/sit/
lie/sleep (poses, gestures, talking and listening face the
room again), sitting dropping her feet out of frame, the
walk stride scissoring too wide for the centre stage, and
the listening clasp sitting too low with flared elbows;
talking now lifts her hands to waist/chest height on soft
elbows. The bust is fuller than the RINNE base only via
the reverse BreastSlim bake above: an ad-hoc displacement
enlargement read unnatural (back inflation, shelving) and
was reverted (2026-12-22); do not re-apply a bust
enlargement. The one sanctioned follow-up is
`scripts/smooth-felis-bust.py` (2026-12-22): the apex
drops a touch and the upper slope is filled and
Laplacian-smoothed so the bust origin runs in one line
up to the collarbone instead of stepping, with the AO
band softened to match; it does not enlarge the bust.
`scripts/refine-felis-bust.py` (2026-12-22, gaming-PC
Blender multi-angle check) then settles the lobes (apex
a touch back/down, valley softened, slight widening)
and Laplacian-smooths the lobe-to-chest crease ring
that read as hemispheres attached to the chest; the
back is untouched (measured delta 0.0).
`scripts/merihari-felis-bust.py` (2026-12-22, user
feedback: too round overall) then settles the upper
slope back so it descends gently from the collarbone,
swells the lower lobe round and forward with a
re-defined underbust crease, slightly larger overall
(front max z 0.087 -> 0.096, upper slope at y0.895
0.067 -> 0.061); back delta 0.0 and the seam weld
keeps the armpit closed, checked in gaming-PC Blender
front/diag/side/top/bottom plus side close-up.
`scripts/repair-felis-armpit.py` (2026-12-22, user
feedback: the arm root looked broken) then fixes the
shoulder itself: the earlier fan fill tore into a star
flap when the arm moved, and flat-material renders showed
the shoulder shell was open where arm meets torso (bind-
pose side shots had hidden both). The armpit is rebuilt
as a weight-blended membrane, a deltoid cap fills the
joint, and shoulder weights are diffused across the seam;
checked in Blender T-pose/half/down/up. Model checks now
include arm-moving poses, not the bind pose alone.
`scripts/refine-felis-shoulder.py` (2026-12-22, user
feedback: the arm area still looked wrong, possibly
embedded / too far in) then reshapes that cap: measured
against the arm (axis y 0.913, z -0.008, radius 0.023)
the cap sat forward and low (front z 0.030, bottom
y 0.873, ending |x| 0.104 before the first arm ring)
and read as a ball joint. It is now an arm-aligned
teardrop (centre |x| 0.095, radii 0.055/0.023/0.021,
ends buried in torso and arm), UVs come from the
nearest skin vertex instead of one flat texel, the
armpit membrane is pulled into the hollow, and the
whole arm chain shifts outward 0.010 (mesh by
arm-weight share, UpperArm pivots and inverse bind
matrices to match). The RINNE original was measured
and photographed for this: transplant joints and
shoulder cross-sections match the scaled original
exactly, so the merge shifted nothing inward -- but
the original UpperArm joint (|x| 0.064) sits inside
the torso half-width (0.075 at chest height), so
hanging arms read as embedded in the original too;
the outward shift is a deliberate deviation.
`scripts/rebuild-felis-shoulder.py` (2026-12-22,
close-up audit) then removes the grey "petals" that
still showed on the shoulder front: they were the
armpit membrane vertices (colour 230/206/205 against
skin 255, bulging forward) plus the cap (224-240)
lagging rotation into a grey ellipse on the outer arm.
Membrane and cap are deleted for one skin-coloured
(255) deltoid shell per side (centre |x| 0.080, y
0.907, z -0.003; radii 0.042/0.031/0.028 with the outer
yz taper; UpperArm weight smoothstep capped 0.85,
front-inner 0.35, remainder Shoulder/Chest 0.35/0.65;
UV from nearest skin), front-skin UpperArm weights cap
at 0.55, the shoulder-top shelf drops up to 0.005, the
arm tapers radially about its axis (1.06 at |x| 0.09,
0.88 at the elbow, wrist y 0.85 / z 0.72 blending to
the unchanged hand at 0.38), normals are recomputed,
and the arm chain shifts out a further 0.006
(cumulative armOutward 0.016). `scripts/add-felis-
smile.py` (same day) adds the smile morph the head
never shipped: an analytic Gaussian field (mouth
corners lift/spread, cheeks swell, centre and chin
settle, the 46 mouth-interior vertices recess) evaluated
at pos + f * aa_delta (f 1 interior, 0.3 skin) behind a
front mask, stored sparse. Both checked in gaming-PC
Blender arm poses (down/half/T/up/front/back, front/
diag/side/back, shoulder and face close-ups, smile
0/0.55/1/negative with mouth open) plus an arm-motion
recording; real-device display is unconfirmed.
`scripts/polish-felis-shoulder.py` (same day, "exceed
the limit") then removes the seams that rebuild left:
the pink petal on the shoulder front was the shell's
nearest-vertex UVs scattered across the skin sheet
(u 0.315..0.685, v 0.005..0.649) sampling blush/shadow
texels, so shell UVs move to a plain-skin patch
(u ~0.508, v ~0.20); the shell front/bottom flatten
(z x0.85, y x0.88) to meet chest and armpit
tangentially; and the original shoulder region gets
staged Taubin smoothing (front 301 verts x40, wider
355 x40, full 470 x25), which fairs the flap triangles
without the arm-root shrinkage plain Laplacian caused
(21 variants compared in Blender close-ups; raising
UpperArm weights and an armpit plug both made it
worse). Weights and topology are untouched.
`scripts/soften-felis-armpit.py` (same day, "erase the
unnaturalness further") then attacks the two limits
polish left: the side-view grey crescent (the front
armpit fold gap between chest slope and shell, pure
shading -- vertex colour there is already 255) and the
thin under-arm line in T/up poses (shell crossing the
armpit bottom). The shell scales about its centre
(y x1.18, z x1.30) so front/bottom fill the fold, and
armpit fold normals blend toward outward/up. 26
variants compared in Blender close-ups; hollow raise,
torso bulge, arm chain inward, weight diffusion, shell
front extension and a recessed armpit patch primitive
(read as a plate) were all rejected. Weights and
topology untouched; real-device display unconfirmed.
`scripts/pink-felis-texture.py` (same day, user feedback)
adds a pink blood-flush to both skin sheets (median
251,227,215 -> 251,220,202 on face and body alike, so
the match holds) with a soft cheek blush masked to skin
pixels.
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
toggle in the settings gear (top-left) mutes her (persisted
in `localStorage`).

She answers speech, too. Tapping her or the 話す button
listens for one utterance (Web Speech API, `ja-JP`, interim
transcript shown in the bubble) and replies from the phrase
bank, using the same dashboard payload for data questions:
time, CO2, room temperature/humidity, rain, card total,
electricity, and the Stationhead track. Greetings and small
talk get their own replies; anything else gets an
acknowledgement and she keeps listening for the continuation.
The heard text is shown with her reply so mishearings are
visible. The optional 聞き耳 toggle in settings (off by default,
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

Voice clips are pre-generated per engine and committed as
Opus files, one bank each: chibi-tts + chibi-yomi
(simulacra-inc, Apache-2.0; voice "mio") in
`public/felis/voice/`, and a designed Irodori-TTS voice in
`public/felis/voice-irodori/`. The settings gear (top-left)
switches engines live — the next line, plus an immediate
sample line, uses the new voice — and the choice persists
in `localStorage`. No TTS model or WASM runs on the Surface
Go or in the Worker, and the strict CSP needs no exception
for an external model host: running chibi-tts in the
browser would cost a ~10MB first download (3.1MB tts +
6.8MB yomi, int4) plus ~21MB of WASM memory, and
Irodori-TTS is a ~1.19B-parameter flow-matching model whose
browser ONNX ports need WebGPU and a 0.65GB+ download, far
past a 4GB kiosk. Synthesis therefore stays at build time:

```sh
cd hp/video && npm install --no-save chibi-runtime
node scripts/generate-felis-voice-chibi.mjs  # public/felis/voice/*.opus
# On a machine that can run Irodori-TTS-Server:
node scripts/generate-felis-voice.mjs        # public/felis/voice-irodori/*.opus
```

CPU generation was assessed 2026-12-21: the official
PyTorch route is fp32-only on CPU (weights alone ~4.7GB,
peak an estimated 6-8GB), which the build VM (8GB total,
~0.3GB available at assessment time) cannot run without
OOM risk to other work. A community CPU runtime
(irodori-cpu, Q8_0/int8) with DeNA's PDD4 distilled model
peaks around 1.3GB in third-party Muse VM measurements,
so generating there is realistic once ~2.5-3GB is
available, run under a memory cap (e.g. systemd-run
MemoryMax=2G, MemorySwapMax=0) with one short phrase
first. Note the voice-caption-only flow may not keep one
consistent voice across 51 different texts; pick a
winning sample first and generate the bank from it as
reference audio. Colab's free T4 is the fallback.

Until the irodori bank is generated and committed, selecting
it in settings falls back to the chibi clip line by line
and the settings panel says the clips are not generated
yet; once the bank lands, the same switch starts using it
with no code change. Playback is a plain audio element;
WebAudio amplitude drives the mouth. When
audio is locked/muted, the bubble plus timed mouth motion
carry the line, so the panel never breaks on a missing
clip.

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
