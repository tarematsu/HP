// Felis resident on the HomePanel Web panel.
//
// A light companion over the dashboard: the Iki 2D
// Live2D-style illustration. The 3D dress model tried
// on 2026-12-24 was removed from the tablet and repo at
// the user's request and archived on the gaming PC
// (Documents/felis-3d-model-archive); FELIS_USE_3D=false
// keeps felis3d.js and any 3D model unloaded entirely.
// pinned to the centre of the screen and framed from the
// knees up. Irregular motion (blinks, gaze shifts, head
// tilts, stretch/wave gestures) runs on randomized timers
// that pause while the page is hidden. She no longer walks,
// sits, lies down or sleeps (removed 2026-12-22): standing
// only. Tapping her tickles the tapped zone; she wriggles
// in place and never hops. Standing is the default pose
// (2026-12-23: no sitting/sleeping poses); when she gets
// bored the bridge sends her walking off-screen to play
// on the TV box, and a voice call sends her running back.
//
// Conversation is free-form, not canned: the fixed phrase
// bank, keyword replies, pre-generated voice clips and the
// Web Speech API ear were all removed 2026-12-22 in favour
// of a real Muse voice-call session. The Surface runs the
// Muse Gadget SDK Linux client (Hey Muse wake word +
// voice-call) under a restricted account, and a small
// bridge daemon on the same machine forwards call state and
// TranscriptDelta text to this panel over a loopback
// WebSocket, so the right-hand chat and her mouth follow the actual
// conversation. The same messages may also arrive as
// `felis-conversation` CustomEvents, which keeps the
// panel usable where the loopback socket is blocked. Her voice is realtime local
// synthesis (2026-12-22): each completed transcript
// sentence is spoken by chibi-tts with the Felis add-voice
// model (G reference) in a Web Worker (felis-tts-worker.js,
// chibi-runtime WASM, self-hosted models, lazy ~10MB first
// load then browser-cached), so arbitrary replies play in
// her own voice with no gaming PC involved. The bridge is
// told {type:'voice', engine:'live'} so it can discard the
// official voice instead of playing it; turning the voice
// setting off restores bridge playback. Synthesis failure
// falls back to bridge mouth frames / flutter, never to
// silence-blocking errors.
// No dashboard polling is added and D1 reads/writes do not
// grow; when no bridge is running (phone, plain browser)
// she simply stays present and silent and the settings
// panel reports that the conversation bridge is offline.

// Sakura's start overlaps Felis's end by ~0.4s
// (2026-12-26 user request), same as kurashi: she
// begins over the tail of Felis's final sentence
// instead of waiting for silence. Pure for tests:
// queue = Felis sentences queued+playing, remainingMs
// = ms left in the sentence now playing (null when
// unknown). Returns ms to wait, or null = re-check
// later (more Felis sentences still ahead of her).
export const SAKURA_OVERLAP_MS = 400;
// Sakura temporarily removed (2026-12-28 user
// request): figure hidden, her lines ignored.
export const SAKURA_ENABLED = false;
// Tablet muted (2026-12-26 user request): display and
// bubbles stay, voice comes from the phone only. Silent
// playback keeps speaking/combo timing identical. Unmute:
// TABLET_MUTED=false, FELIS_GAIN=1, SAKURA_GAIN=0.95.
export const TABLET_MUTED = true;
export const FELIS_GAIN = 0;
export const SAKURA_GAIN = 0;
export function sakuraStartDelayMs(queue, remainingMs) {
  if (queue <= 0) return 0;
  if (queue === 1 && remainingMs != null
      && Number.isFinite(remainingMs)) {
    return Math.max(0, remainingMs - SAKURA_OVERLAP_MS);
  }
  return null;
}
export const FELIS_USE_3D = false;
export const FELIS_OUTFIT_ENABLED = false;
// Dual figure was the 3D dress model beside the 2D
// figure (2026-12-24); the 3D model is archived on the
// gaming PC now, so the 2D figure stands alone.
export const FELIS_DUAL_FIGURE = false;
// Generated-3D comparison (2026-12-24): TRELLIS /
// Hunyuan3D / SF3D side by side instead of the Iki
// figure. Flip to false to return to the 2D figure.
export const FELIS_GEN3D_COMPARE = false;
// Static avatar (2026-12-24 user request): the Muse app
// bust-up avatar image alone, breathing bob only, touch
// map matched to the bust-up framing. Flip to false to
// return to the Iki 2D figure.
export const FELIS_STATIC_AVATAR = true;
// Depth parallax (2026-12-24 user request): pseudo-3D
// sway of the static avatar via a hand-tuned depth map
// (felis-avatar-depth.webp) and a WebGL shader. The
// illustration itself is untouched; flip to false to
// return to the plain static image.
export const FELIS_DEPTH_PARALLAX = true;

// Upper-body framing for the standing illustration
// (2026-12-23 user request: no lower body). The sprite
// is scaled up and anchored so the screen's bottom edge
// cuts it at 60% of the stage -- skirt hem and
// hands at the bottom edge, legs below the screen -- instead
// of fitting the whole figure head-to-shoes. Width is
// capped so she does not swallow the side cards.
// Transform-origin is the stage centre, hence the y
// term compensating the scale about that centre.
export const FELIS2D_CROP_FRACTION = 0.60;
export function felis2dUpperSpot(width, height, viewW, viewH) {
  const scale = Math.min(
    viewH / (height * FELIS2D_CROP_FRACTION),
    (viewW * 0.60) / width);
  return {
    scale,
    x: Math.max(0, (viewW - width) / 2),
    y: viewH - height * scale * FELIS2D_CROP_FRACTION
      - (height / 2) * (1 - scale),
  };
}

// Loopback bridge on the resident device. The CSP allows
// exactly this origin in connect-src; nothing else local.
export const CONVERSATION_BRIDGE_URL =
  'ws://127.0.0.1:17321/felis-conversation';

// Outfit bar (bottom of the panel): outfits plus the
// base body. The pick persists in localStorage and is
// re-applied once the 3D figure is ready; felis3d.js
// lazy-loads and caches each outfit GLB. Pure helpers.
export const FELIS_OUTFIT_STORAGE_KEY = 'felis-outfit';
export const FELIS_OUTFIT_IDS = ['winter',
  'wafuku', 'saint', 'kedaruge', 'bunny-a', 'bunny-b',
  'uchinoko', 'space', 'swimsuit', 'seifuku', 'lethal', 'mono-seifuku',
  'dress-blue', 'sailor-black'];
export function normalizeOutfitChoice(value) {
  return FELIS_OUTFIT_IDS.includes(value) ? value : null;
}

// Random outfit changes (2026-12-23 user request):
// every few minutes she walks off-screen, changes into
// a random outfit (base body included) and walks back.
// Pure chooser/gate so the rules stay testable: never
// during sleep hours, a call, or while she is away on
// the TV box / already changing.
export const FELIS_OUTFIT_CHANGE_MS = [5 * 60_000, 10 * 60_000];
export function pickRandomOutfit(current, random = Math.random) {
  const choices = [null, ...FELIS_OUTFIT_IDS]
    .filter((id) => id !== current);
  return choices[Math.min(choices.length - 1,
    Math.floor(random() * choices.length))];
}
export function shouldChangeOutfit({
  hour, state, hidden, reduced, present = true,
  changing = false,
}) {
  return present && !changing && !isQuietHour(hour)
    && (state === 'idle' || state === 'offline')
    && !hidden && !reduced;
}

const CONVERSATION_STATES = ['idle', 'listening', 'speaking', 'offline'];
const CONVERSATION_SCENES = [
  'joy', 'anger', 'sorrow', 'pleasure', 'greeting', 'listening',
  'explaining', 'surprised', 'shy', 'thinking', 'sleepy', 'worried',
];

// Validate one bridge message (object or JSON string).
// Returns a normalized message or null; the panel never
// trusts the socket blindly, and unknown shapes are dropped
// instead of breaking the resident figure. Pure for tests.
export function parseConversationMessage(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== 'object') return null;
  if (data.type === 'state') {
    return CONVERSATION_STATES.includes(data.state)
      ? { type: 'state', state: data.state } : null;
  }
  if (data.type === 'transcript') {
    if (typeof data.text !== 'string') return null;
    return {
      type: 'transcript',
      text: data.text.slice(0, 2000),
      final: data.final === true,
    };
  }
  if (data.type === 'user') {
    if (typeof data.text !== 'string') return null;
    return {
      type: 'user',
      text: data.text.slice(0, 2000),
      final: data.final !== false,
    };
  }
  if (data.type === 'scene') {
    return CONVERSATION_SCENES.includes(data.scene)
      ? { type: 'scene', scene: data.scene } : null;
  }
  if (data.type === 'presence') {
    // Tablet <-> TV-box linkage (2026-12-23): the bridge
    // owns where she is; the panel only animates the walk.
    if (!['tablet', 'leaving', 'away', 'returning']
      .includes(data.where)) return null;
    const ms = typeof data.ms === 'number'
      && Number.isFinite(data.ms) ? data.ms : 0;
    return {
      type: 'presence',
      where: data.where,
      dir: data.dir < 0 ? -1 : 1,
      ms: Math.min(10_000, Math.max(0, ms)),
      run: data.run === true,
    };
  }
  if (data.type === 'volume') {
    if (typeof data.value !== 'number'
        || !Number.isFinite(data.value)) return null;
    return {
      type: 'volume',
      value: Math.min(100, Math.max(0, Math.round(data.value))),
    };
  }
  if (data.type === 'filler') {
    if (typeof data.text !== 'string') return null;
    return { type: 'filler', text: data.text.slice(0, 100) };
  }
  if (data.type === 'sakura') {
    // Sakura's tsukkomi (2026-12-26 user request): one
    // short line, optionally with bridge-synthesized WAV
    // (base64) in her own voice once her model lands;
    // without audio she still shows in the dialogue bar.
    if (typeof data.text !== 'string' || !data.text) {
      return null;
    }
    return {
      type: 'sakura',
      text: data.text.slice(0, 300),
      audio: typeof data.audio === 'string'
        && data.audio.length <= 2_000_000
        ? data.audio : '',
    };
  }
  if (data.type === 'mouth') {
    // One playback frame's loudness from the bridge sink,
    // with how long until that frame is actually heard
    // (the device queue backlog), so the mouth moves with
    // the audio instead of the ahead-of-audio transcript.
    if (typeof data.level !== 'number'
        || !Number.isFinite(data.level)) return null;
    const delayMs = typeof data.delayMs === 'number'
      && Number.isFinite(data.delayMs) ? data.delayMs : 0;
    return {
      type: 'mouth',
      level: Math.min(1, Math.max(0, data.level)),
      delayMs: Math.min(500, Math.max(0, delayMs)),
    };
  }
  return null;
}

// Split newly arrived transcript text into completed
// sentences for realtime synthesis: everything up to the
// last sentence terminator is speakable now, the tail
// waits for more delta (or final). Pure for tests.
export function completedSentences(text, final = false) {
  if (final) return { sentences: text ? [text] : [], rest: '' };
  const cut = Math.max(
    text.lastIndexOf('。'), text.lastIndexOf('！'),
    text.lastIndexOf('？'), text.lastIndexOf('\n'));
  if (cut < 0) return { sentences: [], rest: text };
  const head = text.slice(0, cut + 1);
  const sentences = head.match(/[^。！？\n]+[。！？\n]/g) ?? [];
  return { sentences, rest: text.slice(cut + 1) };
}

// Emotion prosody for chibi-tts (2026-12-23, user asked
// whether tone can follow the feeling). The model has no
// emotion input; tone is shaped per sentence with speed,
// pitchShift (log ratio), pitchRange (intonation width)
// and playback gain, and the face pins the matching
// expression preset while that sentence plays. Base speed
// is the user's 1.5 (2026-12-24, raised from 1.3) and the
// bends are deliberately a little exaggerated. Felis tags
// each sentence with its feeling ([joy] etc, same day);
// the tag wins over the keyword guess below and is never
// shown or spoken. Pure for tests.
// Two trained styles (2026-12-24, SBV2 Koharune Ami teacher):
// base = sasayaki-B/yofukashi blend for everyday talk,
// love = sasayaki-B strong for shy/whisper (love) lines.
// Pitch is the natural 0 the user picked; bends are relative.
// v2 retrain (2026-12-24, teacher clipping fixed) speaks
// faster at 1.0, so neutral speed is 1.0 (was 1.2 in v1)
// and emotion speeds scale by the same 1.0/1.2 ratio.
// 2026-12-26: user asked for slightly faster speech, so
// every tone is scaled by VOICE_SPEED (neutral 1.05).
const VOICE_TONES = {
  neutral: { speed: 1.0, pitchShift: 0, pitchRange: 1, gain: 1, expression: null, style: 'base' },
  joy: { speed: 1.1, pitchShift: 0.085, pitchRange: 1.28, gain: 1.1, expression: 'joy', style: 'base' },
  shy: { speed: 0.9, pitchShift: 0.03, pitchRange: 0.85, gain: 0.85, expression: 'shy', style: 'love' },
  whisper: { speed: 0.83, pitchShift: 0.02, pitchRange: 0.7, gain: 0.55, expression: 'shy', style: 'love' },
  surprised: { speed: 1.16, pitchShift: 0.13, pitchRange: 1.45, gain: 1.18, expression: 'surprised', style: 'base' },
  worried: { speed: 0.88, pitchShift: -0.04, pitchRange: 0.72, gain: 0.8, expression: 'worried', style: 'base' },
  sorrow: { speed: 0.83, pitchShift: -0.07, pitchRange: 0.65, gain: 0.75, expression: 'sorrow', style: 'base' },
  sleepy: { speed: 0.8, pitchShift: -0.09, pitchRange: 0.58, gain: 0.7, expression: 'sleepy', style: 'base' },
  thinking: { speed: 0.9, pitchShift: -0.02, pitchRange: 0.8, gain: 0.92, expression: 'thinking', style: 'base' },
  anger: { speed: 1.1, pitchShift: -0.03, pitchRange: 1.28, gain: 1.12, expression: 'anger', style: 'base' },
};
const EMOTION_TAG_RE =
  /\[(neutral|joy|shy|whisper|surprised|worried|sorrow|sleepy|thinking|anger)\]/g;
export function stripEmotionTags(text) {
  return String(text ?? '').replace(EMOTION_TAG_RE, '');
}
const VOICE_SPEED = 1.05;
export function voiceToneFor(text) {
  const raw = String(text ?? '');
  const pick = (emotion) => ({
    emotion,
    ...VOICE_TONES[emotion],
    speed: VOICE_TONES[emotion].speed * VOICE_SPEED,
  });
  const tagged = raw.match(
    /^\s*\[(neutral|joy|shy|whisper|surprised|worried|sorrow|sleepy|thinking|anger)\]/);
  if (tagged) return pick(tagged[1]);
  const t = stripEmotionTags(raw);
  if (/内緒|ひそひそ|囁|ないしょ/.test(t)) return pick('whisper');
  if (/眠い|ねむい|おやすみ|ふぁ[あぁ]|あくび/.test(t)) return pick('sleepy');
  if (/えっ|わっ|きゃ|！？|\?!|びっくり|まじ|本当に？/.test(t)) {
    return pick('surprised');
  }
  if (/えへへ|照れ|恥ずかし|大好き|愛して|好きだよ|好き。|もっとしていい/.test(t)) {
    return pick('shy');
  }
  if (/悲しい|つらい|寂しい|さみしい|泣|ごめんね|ごめんなさい/.test(t)) {
    return pick('sorrow');
  }
  if (/心配|大丈夫|無理しない|疲れ|休んで|気をつけ/.test(t)) {
    return pick('worried');
  }
  if (/もう！|ぷん|怒|むかつ|許さない/.test(t)) return pick('anger');
  if (/うーん|考え|どうしよう|かな[？。]|かも[？。]/.test(t)) {
    return pick('thinking');
  }
  if (/嬉しい|うれしい|やった|ありがとう|楽しい|♪|！|!/.test(t)) {
    return pick('joy');
  }
  return pick('neutral');
}

// Local chibi-asr gate (2026-12-23): an utterance is sent
// to Muse as a text message only when at least three real
// characters were recognized -- silence, noise and short
// back-channels stay on the tablet and cost nothing. A
// lone "Help" is the known ambient misrecognition. Pure
// for tests.
export function utteranceToSend(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (/^help$/i.test(trimmed)) return null;
  const counted = trimmed.replace(/[\s。、！？!?・…,.]/g, '');
  return counted.length >= 3 ? trimmed : null;
}

// Voice (2026-12-24 user request): the chibi-tts
// synthesized Felis voice only, fixed as the default
// with no settings switch and no gaming-PC
// relay. normalizeVoiceChoice maps any stored legacy
// choice back to chibi.
export const FELIS_VOICE_CHOICES = [
  { id: 'chibi', label: 'フェリス（chibi・アミ2スタイル）' },
];
export function normalizeVoiceChoice() {
  return 'chibi';
}

// The user works nights and sleeps roughly 12:00-20:00 JST.
// The bridge stops wake-word listening in that window; the
// panel only mirrors the state it is told about.
export function isQuietHour(hour) {
  return hour >= 12 && hour < 20;
}

// Occasional humming (2026-12-22): short original or
// traditional (public-domain) melodies only -- never a
// current song's tune or lyrics. Notes are [midi, beats],
// 0 is a rest. Pure plan so the choice stays testable;
// the panel renders it with a soft WebAudio sine +
// vibrato, no audio files and no network.
export const HUM_TUNES = [
  // Original pentatonic phrase.
  [[76, 1], [79, 1], [81, 1.5], [79, 0.5], [76, 1],
    [74, 1], [72, 2], [74, 1], [76, 1], [79, 2]],
  // Original waltz-ish phrase.
  [[72, 1], [76, 1], [79, 1], [81, 2], [79, 1],
    [76, 1], [74, 1], [72, 2], [0, 1]],
  // Twinkle Twinkle Little Star (traditional).
  [[72, 1], [72, 1], [79, 1], [79, 1], [81, 1], [81, 1],
    [79, 2], [77, 1], [77, 1], [76, 1], [76, 1],
    [74, 1], [74, 1], [72, 2]],
  // Mary Had a Little Lamb (traditional).
  [[76, 1], [74, 1], [72, 1], [74, 1], [76, 1], [76, 1],
    [76, 2], [74, 1], [74, 1], [74, 2], [76, 1], [79, 1],
    [79, 2]],
  // Original closing phrase.
  [[79, 1], [76, 1], [72, 1], [74, 1], [76, 2], [0, 0.5],
    [76, 0.5], [79, 1], [81, 1], [79, 2]],
];

export function humPlan(random = Math.random) {
  const tune = HUM_TUNES[
    Math.min(HUM_TUNES.length - 1,
      Math.floor(random() * HUM_TUNES.length))];
  const transpose = Math.floor(random() * 5) - 2;
  const beatMs = 380 + random() * 140;
  // Not a tidy performance (2026-12-22: 「鼻歌が整いすぎ
  // てる、喋り混じりぐらいがちょうどいい」): only the
  // first few notes slip out, sometimes stopping mid-
  // phrase, with pitch drift and uneven rhythm -- the
  // kind of humming that escapes between words.
  const count = 4 + Math.floor(random() * 5);
  const phrase = tune.slice(0, count);
  let atMs = 0;
  const notes = phrase.map(([midi, beats]) => {
    const jitter = 0.78 + random() * 0.5;
    const durMs = beats * beatMs * jitter;
    const detuneCents = (random() * 2 - 1) * 32;
    const note = {
      freq: midi === 0 ? 0
        : 440 * 2 ** ((midi + transpose - 69) / 12
          + detuneCents / 1200),
      atMs,
      durMs,
      midi: midi === 0 ? 0 : midi + transpose,
    };
    atMs += durMs * (0.92 + random() * 0.2);
    return note;
  });
  return { notes, totalMs: atMs };
}

// Hum only while resident and idle: bridge connected
// (so phones/plain browsers stay silent), no call in
// progress, page visible, outside sleep hours.
export function shouldHum({
  hour, state, hidden, reduced, present = true,
}) {
  return present && !isQuietHour(hour) && state === 'idle'
    && !hidden && !reduced;
}

// Cute little ear/tail sounds (2026-12-22): same idle
// gating as humming, plus a throttle so they stay an
// occasional accent, never a jingle loop. Pure.
export function shouldCuteSound({
  hour, state, hidden, reduced, lastAt, now,
}) {
  return shouldHum({ hour, state, hidden, reduced })
    && now - lastAt >= 20_000;
}

// Irregular sneeze/cough/scratch motions (2026-12-22):
// same idle gating as humming, modest frequency.
// Pure chooser so weighting stays testable.
export const IDLE_MOTIONS = ['sneeze', 'cough',
  'scratch-ear', 'scratch-hair', 'scratch-body'];
export function pickIdleMotion(random = Math.random) {
  const table = [['sneeze', 0.22], ['cough', 0.22],
    ['scratch-ear', 0.20], ['scratch-hair', 0.18],
    ['scratch-body', 0.18]];
  let roll = random();
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return 'scratch-body';
}

// Irregular gestures while standing (2026-12-23: sitting
// and sleeping poses retired, standing is the default;
// quiet hours keep her standing quietly). Pure so the
// weighting stays testable. Returns { pose } or { gesture }.
export function nextPose({ quiet = false, random = Math.random } = {}) {
  if (quiet) return { pose: 'stand' };
  const table = [['stand', 0.62],
    ['gesture:stretch', 0.10], ['gesture:wave', 0.10],
    ['gesture:panel:-1', 0.09], ['gesture:panel:1', 0.09]];
  const total = table.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) {
      if (!name.startsWith('gesture:')) return { pose: name };
      const [, gesture, side] = name.split(':');
      return side === undefined
        ? { gesture } : { gesture, side: Number(side) };
    }
  }
  return { pose: 'stand' };
}

// Where her stage sits for each room pose, as a scale
// and a stage-centre fraction of the screen. Standing
// keeps the large thigh-up centre framing; sitting on
// the sofa and sleeping in the bed shrink her to room
// scale and centre her on that furniture (the room
// camera in room3d.js frames the same spot). Pure.
export const FELIS_STAGE_SPOTS = {
  stand: { scale: 1, cx: 0.5, cy: null },
  // Across the dining table (2026-12-22): she sits on
  // the FAR chair, so the tabletop must occlude her
  // thighs/shins -- drawn over it she read as sitting
  // ON the table. clipY is the screen fraction where
  // the table's far edge crosses her; place() clips
  // the stage there and the room canvas (behind her)
  // shows the table in front of her lower body.
  'sit-chair': { scale: 0.66, cx: 0.54, cy: 0.42, clipY: 0.635 },
  'sit-sofa': { scale: 0.66, cx: 0.5, cy: 0.50 },
  sleep: { scale: 0.72, cx: 0.5, cy: 0.54 },
};

// Which body zone a tap landed on, in figure-relative
// coordinates (0..1 across the knees-up stage: head at the
// top, knees at the bottom edge). A tap tickles that zone
// -- she wriggles and grins in place (the old tap hop was
// removed 2026-12-22). Pure so the boundaries stay
// testable. side is -1 viewer-left, +1 viewer-right.
export function tickleZone(x, y) {
  const side = x < 0.5 ? -1 : 1;
  const centre = Math.abs(x - 0.5);
  let zone = 'side';
  if (y < 0.14) zone = centre > 0.12 ? 'ear' : 'head';
  else if (y < 0.30) zone = centre < 0.11 ? 'cheek' : 'head';
  else if (y < 0.37) {
    zone = centre < 0.07 ? 'neck'
      : centre > 0.16 ? 'armpit' : 'side';
  } else if (y < 0.44) zone = centre > 0.16 ? 'armpit' : 'side';
  else if (y < 0.66) zone = centre < 0.13 ? 'belly' : 'side';
  else zone = centre > 0.14 ? 'hand'
    : centre > 0.07 ? 'tail' : 'side';
  return { zone, side };
}

// Fine body-part map for touch reporting (2026-12-22):
// coordinates only, precomputed bands over the same
// figure-relative stage as tickleZone, so a tap or stroke
// can be named precisely -- head right vs left, forehead,
// cat ear, cheek, neck, shoulder, chest, belly, side,
// arm, hand, tail, thigh -- and sent to the conversation
// bridge, which relays it into the voice call with the
// place named ("(頭を撫でられた)") plus an instruction
// not to mention the place in her reply (2026-12-22:
// the place goes in on our side, but her response must
// not explain where she was touched). The right-hand
// chat still shows the place.
// side is viewer-left/right as seen on screen. Pure.
export function touchPart(x, y) {
  const side = x < 0.5 ? '左' : '右';
  const centre = Math.abs(x - 0.5);
  let part;
  if (y < 0.07) {
    part = centre > 0.10 ? `${side}の猫耳` : '頭のてっぺん';
  } else if (y < 0.14) {
    part = centre > 0.14 ? `${side}の猫耳`
      : centre > 0.06 ? `頭の${side}側` : '頭のてっぺん';
  } else if (y < 0.20) {
    part = centre < 0.08 ? 'おでこ'
      : centre < 0.14 ? `頭の${side}側` : `${side}の髪`;
  } else if (y < 0.27) {
    part = centre < 0.045 ? '鼻のあたり'
      : centre < 0.11 ? `${side}の頬` : `${side}の髪`;
  } else if (y < 0.32) {
    part = centre < 0.06 ? 'あごのあたり'
      : centre < 0.11 ? `${side}の頬` : `${side}の髪`;
  } else if (y < 0.37) {
    part = centre < 0.06 ? '首'
      : centre < 0.13 ? `${side}の鎖骨のあたり`
        : centre < 0.20 ? `${side}の肩` : `${side}の腕`;
  } else if (y < 0.44) {
    part = centre < 0.10 ? '胸'
      : centre < 0.16 ? `胸の${side}側`
        : centre < 0.21 ? `${side}の脇` : `${side}の腕`;
  } else if (y < 0.55) {
    part = centre < 0.11 ? 'お腹の上あたり'
      : centre < 0.16 ? `${side}の脇腹` : `${side}の腕`;
  } else if (y < 0.66) {
    part = centre < 0.11 ? 'お腹'
      : centre < 0.16 ? `${side}の脇腹` : `${side}の手`;
  } else if (y < 0.80) {
    part = centre < 0.07 ? '腰のあたり'
      : centre < 0.14 ? '尻尾' : `${side}の手`;
  } else {
    part = `${side}の太もも`;
  }
  return part;
}

// Is a figure-relative point (0..1 across the stage) on
// her body? The stage rectangle is much wider than she
// is; taps and drags in the empty space around her must
// not tickle or orbit her (2026-12-22). Piecewise
// half-widths measured off the knees-up framing: ears,
// hair, arms/torso, hips/thighs. felis3d.js carries the
// same predicate for drag-orbit; keep them in sync.
export function onFelisBody(x, y) {
  if (y < 0.02 || y > 1) return false;
  const half = y < 0.16 ? 0.20
    : y < 0.37 ? 0.25
      : y < 0.75 ? 0.22 : 0.19;
  return Math.abs(x - 0.5) <= half;
}

// Bust-up avatar framing: the square image is shifted
// left 5% to centre her (alpha bbox x .11-1.0), so
// screen x maps to image x + .05. Bands measured off
// the avatar: ears/hair top, face middle, chest bottom.
export function onAvatarBody(x, y) {
  const ix = x + 0.05;
  if (y < 0.02 || y > 1) return false;
  const half = y < 0.15 ? 0.24
    : y < 0.45 ? 0.30
      : y < 0.65 ? 0.36 : 0.44;
  return Math.abs(ix - 0.55) <= half;
}
export function avatarTouchPart(x, y) {
  const ix = x + 0.05;
  const side = ix < 0.55 ? '左' : '右';
  const centre = Math.abs(ix - 0.55);
  if (y < 0.10) return centre > 0.12 ? `${side}の猫耳` : '頭のてっぺん';
  if (y < 0.20) return centre > 0.16 ? `${side}の髪`
    : centre > 0.07 ? `頭の${side}側` : 'おでこ';
  if (y < 0.32) return centre < 0.05 ? '鼻のあたり'
    : centre < 0.13 ? `${side}の頬` : `${side}の髪`;
  if (y < 0.42) return centre < 0.06 ? 'あごのあたり'
    : centre < 0.14 ? `${side}の頬` : `${side}の髪`;
  if (y < 0.52) return centre < 0.07 ? '首'
    : centre < 0.16 ? `${side}の鎖骨のあたり`
      : centre < 0.26 ? `${side}の肩` : `${side}の髪`;
  if (y < 0.68) return centre < 0.12 ? '胸'
    : centre < 0.24 ? `胸の${side}側` : `${side}の腕`;
  return centre < 0.14 ? 'お腹の上あたり'
    : centre < 0.28 ? `${side}の脇腹` : `${side}の腕`;
}

// Classify a finished pointer gesture for touch
// reporting, or null when it must not count as touching
// her (2026-12-22 phantom-pet fix). Only a real finger
// or pen counts: mouse and synthetic clicks (xdotool
// verification taps, reload scripts, dispatched events)
// used to report "(撫でた)" when nobody had touched her.
// The gesture must also start AND end on her body -- a
// drag that began on a card and merely ended over her
// is not petting -- and finish promptly, so a stale
// pointerdown cannot pair with a much later pointerup.
// Pure for tests.
export function touchGesture({
  pointerType, isTrusted, startOnBody, endOnBody,
  travelPx, durationMs,
}) {
  if (!isTrusted) return null;
  if (pointerType !== 'touch' && pointerType !== 'pen') {
    return null;
  }
  if (!startOnBody || !endOnBody) return null;
  if (durationMs > 4000) return null;
  // No dead zone (2026-12-22): a short stroke or a slow
  // press on her body is still touching her -- the old
  // 15-41px / long-press gap read as "no reaction",
  // especially at room scale when she sits small.
  return travelPx > 14 ? '撫でた' : '触った';
}

// Where she should look for a tap / pointer at a screen
// point, relative to her face: -1..1 on each axis (left /
// up negative, right / down positive), saturating at the
// screen edges so a corner tap gets a full look that way
// and a tap on her face stays near centre. Pure for tests.
export function gazeTargetForPoint(
  clientX, clientY, faceX, faceY, viewportWidth, viewportHeight) {
  const clampUnit = (v) => Math.max(-1, Math.min(1, v));
  return {
    x: clampUnit((clientX - faceX)
      / Math.max(240, viewportWidth / 2)),
    y: clampUnit((clientY - faceY)
      / Math.max(240, viewportHeight / 2)),
  };
}

function initFelis() {
  const root = document.getElementById('felis');
  if (!root) return;
  const figure = root.querySelector('.felisFigure');
  const chatLog = document.getElementById('chatLog');
  const chatState = document.getElementById('chatState');
  const settingsButton = document.getElementById('panelSettingsButton');
  const settingsPanel = document.getElementById('panelSettings');
  const conversationStatus = document.getElementById('conversationStatus');
  const volumeSlider = document.getElementById('volumeSlider');
  const volumeValue = document.getElementById('volumeValue');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let conversationState = 'offline';
  let bridge = null;
  let bridgeRetryMs = 2000;
  let mouthFrame = 0;
  let mouthUntil = 0;
  let mouthTimers = [];
  let mouthWatchdog = 0;
  let sawMouthFrames = false;
  let lastTranscriptLen = 0;
  // Fixed: chibi-tts synthesized voice only, not
  // changeable from settings (2026-12-24).
  const liveVoice = true;
  let spokenTranscript = '';
  let ttsWorker = null;
  let ttsSeq = 0;
  const ttsPending = new Map();
  let ttsChain = Promise.resolve();
  let liveQueue = 0;
  // Sakura overlap (2026-12-26): when Felis's current
  // sentence ends, plus Sakura lines waiting for her
  // tail window. One Sakura at a time.
  let felisEndsAt = 0;
  const pendingSakura = [];
  let sakuraPlaying = false;
  let sakuraTimer = null;
  let audioContext = null;
  let asrStarted = false;
  let asrWorker = null;
  let asrGateUntil = 0;
  // Standing is the default and only pose (2026-12-23).
  let currentPose = 'stand';
  // Where she is: tablet (home) / leaving / away (TV box)
  // / returning. The bridge owns transitions; see
  // applyPresence below.
  let presence = 'tablet';
  let presenceDir = 1;
  let presenceTimer = 0;
  // Sitting alternates between the dining chair opposite
  // the user and the sofa (2026-12-22), rolled each time
  // she sits; #sit-chair / #sit-sofa pin one for photos.
  let sitSpot = location.hash.includes('sit-sofa')
    ? 'sit-sofa' : 'sit-chair';
  let poseHoldUntil = 0;
  const timers = new Set();

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };
  const rand = (min, max) => min + Math.random() * (max - min);

  // The figure is the registered avatar standing
  // illustration (2D, part-animated). The 3D figure and
  // its outfit layer stay dormant while FELIS_USE_3D is
  // false; the stage reveals as soon as the 2D figure is
  // up (its procedural drawing covers sprite load).
  // Behaviour code talks to figureApi, which broadcasts
  // to both figures (dual display); both share the state
  // API, and the 3D figure's return value wins where a
  // call returns one (consumeDrag).
  // Iki 2D / 3D / gen3d figures removed 2026-12-24
  // (unused-asset cleanup); static avatar only.
  const felis2d = null;
  if (FELIS_STATIC_AVATAR) {
    root.classList.add('modeavatar');
    root.classList.remove('mode2d', 'modegen3d');
    const img = root.querySelector('.felisStage img');
    if (img) img.src = '/felis/felis-avatar.webp';
  }
  if (FELIS_STATIC_AVATAR && FELIS_DEPTH_PARALLAX) {
    startDepthParallax(root).catch(() => {});
  }

  let felis3d = null;
  const figureApi = new Proxy({}, {
    get: (_target, prop) => {
      const figures = FELIS_DUAL_FIGURE
        ? [felis3d, felis2d].filter(Boolean)
        : [felis3d || felis2d].filter(Boolean);
      const primary = figures[0];
      const value = primary?.[prop];
      // Static avatar: no figure object, every call no-ops.
      if (!primary) return () => undefined;
      if (typeof value !== 'function') return value;
      return (...args) => {
        let result;
        for (const figure of figures) {
          if (typeof figure[prop] === 'function') {
            const r = figure[prop](...args);
            if (figure === primary) result = r;
          }
        }
        return result;
      };
    },
  });
  root.classList.toggle('mode2d', Boolean(felis2d));
  figureApi.setReduced(reduced);
  figureApi.setEnabled(true);
  figureApi.setPose(currentPose);

  // Outfit bar: paint the stored pick immediately, apply
  // it when the 3D figure lands, and keep the buttons,
  // localStorage and the figure in agreement. A pick
  // whose GLB fails to load rolls back to what she is
  // actually wearing; a stored pick that fails on restore
  // is kept (the GLB may arrive with a later deploy).
  const outfitBar = document.getElementById('outfitBar');
  const outfitButtons = outfitBar
    ? [...outfitBar.querySelectorAll('[data-outfit]')] : [];
  const readStoredOutfit = () => {
    try {
      return normalizeOutfitChoice(
        localStorage.getItem(FELIS_OUTFIT_STORAGE_KEY));
    } catch { return null; }
  };
  const storeOutfit = (id) => {
    try {
      if (id) localStorage.setItem(FELIS_OUTFIT_STORAGE_KEY, id);
      else localStorage.removeItem(FELIS_OUTFIT_STORAGE_KEY);
    } catch { /* storage unavailable; pick still applies */ }
  };
  let outfitChoice = FELIS_OUTFIT_ENABLED
    ? readStoredOutfit() : null;
  let outfitApplySeq = 0;
  let outfitChanging = false;
  let outfitChangeTimer = 0;
  const paintOutfitBar = () => {
    for (const button of outfitButtons) {
      button.setAttribute('aria-pressed',
        String(normalizeOutfitChoice(button.dataset.outfit)
          === outfitChoice));
    }
  };
  const outfitWait = (ms) => new Promise(
    (resolve) => { setTimeout(resolve, ms); });
  // Walk off-screen, swap while nobody can see, walk
  // back (2026-12-23). Reuses the TV-trip travel spot /
  // walk cycle. If the bridge takes her to the TV box
  // mid-change, the swap lands directly while she is
  // away and the bridge keeps owning the stage.
  async function walkOutfitChange(id, seq) {
    outfitChanging = true;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const spot = travelSpot();
    const offX = dir > 0
      ? innerWidth + spot.width * 0.2 : -spot.width * 1.2;
    const walkMs = 1700;
    try {
      root.style.visibility = '';
      figureApi.setEnabled(true);
      setPose('stand');
      root.style.transitionDuration = '650ms';
      root.style.transitionTimingFunction = '';
      root.style.transform = `translate(${spot.homeX.toFixed(0)}px, `
        + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
      await outfitWait(680);
      if (seq !== outfitApplySeq || presence !== 'tablet') return null;
      figureApi.setMoving?.(dir, 1.15);
      root.style.transitionDuration = `${walkMs}ms`;
      root.style.transitionTimingFunction = 'linear';
      root.style.transform = `translate(${offX.toFixed(0)}px, `
        + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
      await outfitWait(walkMs + 40);
      figureApi.setMoving?.(0);
      // Off-screen now: the actual change.
      const ok = await felis3d.setOutfit(id).catch(() => false);
      await outfitWait(350);
      if (seq !== outfitApplySeq || presence !== 'tablet') return ok;
      figureApi.setMoving?.(-dir, 1.15);
      root.style.transitionDuration = `${walkMs}ms`;
      root.style.transform = `translate(${spot.homeX.toFixed(0)}px, `
        + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
      await outfitWait(walkMs + 40);
      figureApi.setMoving?.(0);
      if (seq !== outfitApplySeq || presence !== 'tablet') return ok;
      root.style.transitionDuration = '750ms';
      root.style.transitionTimingFunction = '';
      place();
      await outfitWait(760);
      return ok;
    } finally {
      outfitChanging = false;
      figureApi.setMoving?.(0);
      if (presence === 'tablet'
          && seq === outfitApplySeq) place();
    }
  }
  async function applyOutfit(id,
    { revertTo = undefined, instant = false } = {}) {
    const seq = ++outfitApplySeq;
    outfitChoice = id;
    paintOutfitBar();
    storeOutfit(id);
    scheduleOutfitChange();
    if (!felis3d) return; // applied once the figure is ready
    outfitBar?.classList.add('loading');
    // A visible change walks off-screen first; restore
    // on load, reduced motion, hidden page and away on
    // the TV box swap directly (nobody sees it anyway).
    const walk = !instant && !reduced && !document.hidden
      && presence === 'tablet' && !outfitChanging;
    let ok = walk ? await walkOutfitChange(id, seq) : null;
    if (ok === null && seq === outfitApplySeq) {
      ok = await felis3d.setOutfit(id).catch(() => false);
    }
    if (seq !== outfitApplySeq) return; // a newer pick owns the bar
    outfitBar?.classList.remove('loading');
    if (!ok && revertTo !== undefined) {
      outfitChoice = revertTo;
      paintOutfitBar();
      storeOutfit(revertTo);
    }
  }
  // Random change timer: re-rolled after every change
  // (manual picks included), deferred while busy.
  function scheduleOutfitChange() {
    clearTimeout(outfitChangeTimer);
    if (!FELIS_OUTFIT_ENABLED) return;
    outfitChangeTimer = setTimeout(() => {
      if (!felis3d || !shouldChangeOutfit({
        hour: new Date().getHours(),
        state: conversationState,
        hidden: document.hidden,
        reduced,
        present: presence === 'tablet',
        changing: outfitChanging,
      })) {
        scheduleOutfitChange();
        return;
      }
      applyOutfit(pickRandomOutfit(outfitChoice),
        { revertTo: outfitChoice });
    }, rand(FELIS_OUTFIT_CHANGE_MS[0],
      FELIS_OUTFIT_CHANGE_MS[1]));
  }
  paintOutfitBar();
  // The bar scrolls horizontally; bring a restored pick
  // at the far end into view instead of hiding it.
  outfitButtons.find((button) =>
    normalizeOutfitChoice(button.dataset.outfit) === outfitChoice)
    ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  // Mouse wheel scrolls the bar sideways too (touch drag
  // already does via overflow-x in panel.css).
  outfitBar?.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    outfitBar.scrollLeft += event.deltaY;
    event.preventDefault();
  }, { passive: false });
  for (const button of outfitButtons) {
    button.addEventListener('click', () => {
      const id = normalizeOutfitChoice(button.dataset.outfit);
      if (id === outfitChoice) return;
      applyOutfit(id, { revertTo: outfitChoice });
    });
  }

  root.classList.remove('figure-loading');
  function setPose(pose, { holdMs = 0 } = {}) {
    // Standing only (2026-12-23): any stale sit/sleep
    // request lands on standing.
    pose = 'stand';
    currentPose = pose;
    if (holdMs) poseHoldUntil = Date.now() + holdMs;
    root.classList.remove('pose-sit', 'pose-sleep');
    figureApi.setPose(pose);
    if (presence === 'tablet') place();
  }
  let panelPlayTimer = 0;
  function applyPoseAction(action, { holdMs = 0 } = {}) {
    if (!action) return;
    if (action.pose) setPose(action.pose, { holdMs });
    if (action.gesture) {
      if (presence !== 'tablet') return;
      setPose('stand', { holdMs });
      figureApi.gesture(action.gesture, action.side ?? 1);
      // Her tail sways with every gesture: soft swish.
      cuteSound('tail');
      if (action.gesture === 'panel') {
        // Slide the whole stage toward that side's panel
        // so her reaching hand actually lands over the
        // cards/chat (the stage already renders above
        // them), light that panel up while she plays,
        // then drift back to centre. The slide rides the
        // stage's own translate transition; place() on
        // resize recentres everything.
        const side = action.side < 0 ? -1 : 1;
        // Static avatar: position is fixed, never slide
        // sideways (2026-12-24 user request).
        const shift = FELIS_STATIC_AVATAR
          ? 0 : Math.min(innerWidth * 0.17, 340);
        root.style.setProperty('--inner-ms', '1500ms');
        root.style.setProperty('--inner-x',
          `${(side * shift).toFixed(0)}px`);
        document.body.classList.toggle(
          'panel-play-left', side < 0);
        document.body.classList.toggle(
          'panel-play-right', side > 0);
        clearTimeout(panelPlayTimer);
        panelPlayTimer = setTimeout(() => {
          root.style.setProperty('--inner-x', '0px');
          document.body.classList.remove(
            'panel-play-left', 'panel-play-right');
        }, 4300);
      }
    }
  }
  function setSettingsOpen(open) {
    if (!settingsPanel || !settingsButton) return;
    settingsPanel.hidden = !open;
    settingsButton.setAttribute('aria-expanded', String(open));
    if (open && bridge && bridge.readyState === 1) {
      try {
        bridge.send(JSON.stringify({ type: 'volume_get' }));
      } catch { /* keep last shown volume */ }
    }
  }
  settingsButton?.addEventListener('click', (event) => {
    event.stopPropagation();
    setSettingsOpen(settingsPanel.hidden);
  });
  settingsPanel?.addEventListener('click', (event) => event.stopPropagation());
  document.addEventListener('click', () => setSettingsOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setSettingsOpen(false);
  });
  // System volume (2026-12-24): the slider shows the
  // tablet's actual sink volume from the bridge and sets
  // it back through the bridge; the bridge persists the
  // value and reapplies it after a reboot.
  let volumeSendTimer = 0;
  function showVolume(value) {
    if (!volumeSlider || !volumeValue) return;
    const percent = Math.max(0, Math.min(100,
      Math.round(Number(value) || 0)));
    volumeSlider.value = String(percent);
    volumeValue.textContent = `${percent}%`;
  }
  volumeSlider?.addEventListener('input', () => {
    showVolume(volumeSlider.value);
    clearTimeout(volumeSendTimer);
    volumeSendTimer = setTimeout(() => {
      if (!bridge || bridge.readyState !== 1) return;
      try {
        bridge.send(JSON.stringify({
          type: 'volume_set',
          value: Number(volumeSlider.value),
        }));
      } catch { /* bridge went away */ }
    }, 120);
  });

  // --- irregular idle motion ---------------------------------
  function blink() {
    if (document.hidden || reduced || presence !== 'tablet')
      return scheduleBlink();
    figureApi.blink();
    root.classList.add('blinking');
    later(() => {
      root.classList.remove('blinking');
      // Occasional double blink keeps it from feeling metronomic.
      if (Math.random() < 0.18) {
        later(() => {
          root.classList.add('blinking');
          later(() => root.classList.remove('blinking'), 110);
        }, 190);
      }
    }, rand(100, 160));
    scheduleBlink();
  }
  function scheduleBlink() {
    later(blink, rand(2200, 6500));
  }

  let pointerGazeUntil = 0;
  function gaze() {
    if (!document.hidden && !reduced
        && presence === 'tablet'
        && Date.now() > pointerGazeUntil) {
      const x = rand(-3.5, 3.5);
      const tilt = rand(-1.1, 1.1);
      if (activeFigure()) {
        // Mostly a soft glance; sometimes a strong look
        // up or down, which turns her to the from-above /
        // from-below view for a few seconds.
        const gy = Math.random() < 0.18
          ? (Math.random() < 0.5 ? -1 : 1) * rand(0.65, 0.95)
          : rand(-0.35, 0.35);
        figureApi.gaze(x / 3.5, gy, tilt * 0.05);
      } else {
        // Static avatar stays put horizontally
        // (2026-12-24 user request): tilt only, no
        // sideways drift.
        figure.style.transform =
          `rotate(${tilt.toFixed(2)}deg)`;
      }
    }
    later(gaze, rand(4000, 11000));
  }
  // She looks wherever the screen is tapped (2026-12-22):
  // a tap anywhere -- cards, empty space, her own body --
  // turns her eyes/head toward that spot for a few
  // seconds, and dragging / moving the pointer keeps her
  // gaze following it. The tap itself is never consumed,
  // so buttons still work and a tap on her body still
  // tickles her (the click handler below). Idle gaze
  // shifts pause while a tap-look is fresh.
  let lastPointerGaze = 0;
  function lookAtPointer(event, holdMs) {
    if (!activeFigure()) return;
    const now = Date.now();
    lastPointerGaze = now;
    const rect = root.getBoundingClientRect();
    const { x, y } = gazeTargetForPoint(
      event.clientX, event.clientY,
      rect.left + rect.width / 2,
      rect.top + rect.height * 0.3,
      innerWidth, innerHeight);
    pointerGazeUntil = now + holdMs;
    figureApi.gaze(x, y, 0);
  }
  addEventListener('pointerdown', (event) => {
    lookAtPointer(event, 6000);
  }, { passive: true });
  addEventListener('pointermove', (event) => {
    if (reduced) return;
    // Hover follows on mouse; touch follows while the
    // finger drags (buttons held). Plain touch taps are
    // covered by pointerdown above.
    if (event.pointerType === 'touch' && !event.buttons) return;
    if (Date.now() - lastPointerGaze < 120) return;
    lookAtPointer(event, 4000);
  }, { passive: true });

  // --- stage placement ----------------------------------
  // The stage itself never moves: it is pinned to the
  // exact centre of the screen, and she stays in the
  // middle of it (no walking spots any more).
  function place(instant = false) {
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    const spot = FELIS_STAGE_SPOTS[
      currentPose === 'sit' ? sitSpot : currentPose]
      || FELIS_STAGE_SPOTS.stand;
    if (spot.cy !== null) {
      // Sitting on the sofa / sleeping in the bed: room
      // scale, stage centre on the furniture the room
      // camera has framed. Scale is about the stage
      // centre (default transform-origin), so the centre
      // stays put while she shrinks.
      const x = innerWidth * spot.cx - width / 2;
      const y = innerHeight * spot.cy - height / 2;
      if (instant) root.style.transitionDuration = '0s';
      root.style.transform = `translate(${x.toFixed(0)}px, `
        + `${y.toFixed(0)}px) scale(${spot.scale})`;
      if (instant) requestAnimationFrame(
        () => { root.style.transitionDuration = ''; });
      root.style.setProperty('--inner-x', '0px');
      root.style.setProperty('--inner-y', '0px');
      // Foreground occlusion (sit-chair): clip the stage
      // at the tabletop line so the table renders in
      // front of her lower body. Wide polygon so hands
      // reaching over the side cards stay unclipped.
      const clipPx = spot.clipY
        ? ((spot.clipY * innerHeight
          - (innerHeight * spot.cy
            - height * spot.scale / 2))
          / spot.scale)
        : height * 2;
      const clipBottom = Math.max(0, height - clipPx);
      root.style.clipPath = 'inset(-2000px -2000px '
        + `${clipBottom.toFixed(0)}px -2000px)`;
      return { x, y };
    }
    root.style.clipPath = 'inset(-2000px -2000px -2000px -2000px)';
    const x = Math.max(0, (innerWidth - width) / 2);
    // Anchor the screen's bottom edge at 84% of the
    // stage (2026-12-22): that is the top of her thighs
    // in the thigh-up camera frame, so she is shown from
    // the upper thighs up and her legs continue off the
    // bottom instead of ending in a visible cut above
    // it. Moving the whole stage (rather than zooming
    // the camera) keeps the touch-part map, which is in
    // stage-relative coordinates, exactly where it was,
    // and adds no render pixels. A stage that fits the
    // screen (narrow windows) stays centred.
    if (FELIS_STATIC_AVATAR) {
      // Bust-up square anchored so its bottom sits just
      // below the screen edge. Sakura stands to her left
      // (2026-12-26 user request), so Felis shifts right
      // by 42% of her stage width: the pair's centres sit
      // symmetrically about the screen centre, facing
      // each other. Sakura's CSS mirrors this offset.
      const y = innerHeight - height * 0.94;
      const xRight = x + width * 0.42;
      if (instant) root.style.transitionDuration = '0s';
      root.style.transform = `translate(${xRight.toFixed(0)}px, `
        + `${y.toFixed(0)}px)`;
      if (instant) requestAnimationFrame(
        () => { root.style.transitionDuration = ''; });
      root.style.setProperty('--inner-x', '0px');
      root.style.setProperty('--inner-y', '0px');
      return { x, y };
    }
    if (!FELIS_USE_3D) {
      // Standing illustration, upper body only: scaled
      // up with the lower body below the screen edge
      // (felis2dUpperSpot), centred horizontally.
      const spot2d = felis2dUpperSpot(
        width, height, innerWidth, innerHeight);
      if (instant) root.style.transitionDuration = '0s';
      root.style.transform = `translate(${spot2d.x.toFixed(0)}px, `
        + `${spot2d.y.toFixed(0)}px) scale(${spot2d.scale.toFixed(3)})`;
      if (instant) requestAnimationFrame(
        () => { root.style.transitionDuration = ''; });
      root.style.setProperty('--inner-x', '0px');
      root.style.setProperty('--inner-y', '0px');
      return { x: spot2d.x, y: spot2d.y };
    }
    const y = height > innerHeight
      ? innerHeight - height * 0.84
      : (innerHeight - height) / 2;
    if (instant) root.style.transitionDuration = '0s';
    root.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) scale(1)`;
    if (instant) requestAnimationFrame(() => { root.style.transitionDuration = ''; });
    root.style.setProperty('--inner-x', '0px');
    root.style.setProperty('--inner-y', '0px');
    return { x, y };
  }
  place(true);
  addEventListener('resize', () => {
    if (presence === 'tablet') place(true);
    else if (presence === 'away') placeAway(true);
  });

  // --- tablet <-> TV-box presence (2026-12-23) ----------
  // She waits standing on the tablet; bored, she walks
  // off one side of the screen and pops in on the TV box.
  // Coming back she walks in from that same side; called
  // while away, she runs. The bridge sequences both ends
  // (panel walk first, TV pop after she is off-screen;
  // TV duck-out first, then the walk back in), so she is
  // never visible in two places at once.
  function travelSpot() {
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    if (!FELIS_USE_3D) {
      // Same upper-body framing as home: she slides out
      // and back in without the lower body ever showing.
      const spot2d = felis2dUpperSpot(
        width, height, innerWidth, innerHeight);
      return {
        width, height, scale: spot2d.scale,
        homeX: spot2d.x, y: spot2d.y,
      };
    }
    const scale = 0.72;
    // Room scale with the stage bottom on the screen
    // bottom, so her legs (below the thigh-up crop) show
    // while she walks.
    return {
      width, height, scale,
      homeX: Math.max(0, (innerWidth - width) / 2),
      y: innerHeight - height * scale,
    };
  }
  function placeAway(instant = false) {
    const { width, scale, y } = travelSpot();
    const x = presenceDir > 0
      ? innerWidth + width * 0.2 : -width * 1.2;
    if (instant) root.style.transitionDuration = '0s';
    root.style.transform = `translate(${x.toFixed(0)}px, `
      + `${y.toFixed(0)}px) scale(${scale})`;
    root.style.visibility = 'hidden';
  }
  function applyPresence(message) {
    // Static avatar never leaves or walks sideways
    // (2026-12-24 user request): always home position.
    if (FELIS_STATIC_AVATAR) {
      presence = 'tablet';
      root.style.visibility = '';
      root.classList.remove('away');
      place();
      return;
    }
    const { where, dir, ms, run } = message;
    const wasAway = presence === 'away';
    presenceDir = dir;
    clearTimeout(presenceTimer);
    root.classList.toggle('away', where === 'away');
    if (where === 'tablet') {
      presence = 'tablet';
      root.style.visibility = '';
      figureApi.setEnabled(true);
      figureApi.setMoving?.(0);
      root.style.transitionDuration = '';
      place();
      return;
    }
    if (where === 'away') {
      presence = 'away';
      stopHum();
      figureApi.setMoving?.(0);
      placeAway(true);
      // Off playing on the TV: stop rendering here.
      figureApi.setEnabled(false);
      return;
    }
    const spot = travelSpot();
    const offX = dir > 0
      ? innerWidth + spot.width * 0.2 : -spot.width * 1.2;
    const dur = reduced ? 60 : Math.max(300, ms || 3200);
    root.style.visibility = '';
    figureApi.setEnabled(true);
    setPose('stand');
    if (where === 'leaving') {
      presence = 'leaving';
      // Settle at travel scale first (a no-op in the 2D
      // upper-body framing), turn toward the exit, then
      // walk off-screen.
      root.style.transitionDuration = '650ms';
      root.style.transform = `translate(${spot.homeX.toFixed(0)}px, `
        + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
      presenceTimer = setTimeout(() => {
        if (presence !== 'leaving') return;
        figureApi.setMoving?.(dir, 1);
        root.style.transitionDuration = `${dur}ms`;
        root.style.transitionTimingFunction = 'linear';
        root.style.transform = `translate(${offX.toFixed(0)}px, `
          + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
      }, reduced ? 30 : 680);
      return;
    }
    // returning: walk (or run, when called) in from the
    // side she left by, then grow back to home framing.
    presence = 'returning';
    if (wasAway) {
      placeAway(true);
      root.style.visibility = '';
      void root.offsetWidth;
    }
    figureApi.setMoving?.(-dir, run ? 2.1 : 1);
    root.style.transitionDuration = `${dur}ms`;
    root.style.transitionTimingFunction = run
      ? 'cubic-bezier(.3,.7,.4,1)' : 'linear';
    root.style.transform = `translate(${spot.homeX.toFixed(0)}px, `
      + `${spot.y.toFixed(0)}px) scale(${spot.scale})`;
    presenceTimer = setTimeout(() => {
      if (presence !== 'returning') return;
      figureApi.setMoving?.(0);
      root.style.transitionDuration = '750ms';
      root.style.transitionTimingFunction = '';
      presence = 'tablet';
      place();
    }, dur + 40);
  }

  // --- conversation surface ----------------------------------
  // The fixed right-hand chat + mouth follow the real
  // voice-call session via the bridge, Muse-chat style:
  // her TranscriptDelta text streams into one left-hand
  // message a little ahead of the audio, and the user's
  // recognized speech lands as a right-hand bubble when
  // the bridge sends it. The mouth itself is driven by
  // the bridge's playback frames ({type:'mouth'}: frame
  // loudness + queue delay), NOT by the transcript --
  // transcript-driven flutter ran ahead of the voice and
  // kept flapping long after playback ended
  // (2026-12-22). A watchdog closes the mouth promptly
  // once frames stop arriving.
  function setMouth(open) {
    root.style.setProperty('--mouth', open.toFixed(3));
    figureApi.setMouth(open);
  }

  function closeMouth() {
    for (const id of mouthTimers) clearTimeout(id);
    mouthTimers = [];
    clearTimeout(mouthWatchdog);
    mouthWatchdog = 0;
    mouthUntil = 0;
    cancelAnimationFrame(mouthFrame);
    setMouth(0);
  }

  function applyMouthFrame(level, delayMs) {
    sawMouthFrames = true;
    const at = performance.now() + delayMs;
    mouthUntil = Math.max(mouthUntil, at + 40);
    const id = setTimeout(() => {
      mouthTimers = mouthTimers.filter((t) => t !== id);
      if (conversationState === 'speaking') setMouth(level);
    }, delayMs);
    mouthTimers.push(id);
    // Playback frames arrive every ~40ms while she talks;
    // if none has been scheduled past the watchdog, the
    // audio has ended -- close right away instead of
    // waiting for a state flip.
    clearTimeout(mouthWatchdog);
    mouthWatchdog = setTimeout(() => {
      if (performance.now() >= mouthUntil - 40) closeMouth();
    }, delayMs + 160);
  }

  // Fallback for a bridge too old to send mouth frames:
  // flutter for the newly arrived delta's reading time
  // only (the old cumulative-length version overshot the
  // end of every reply by seconds).
  function flutterMouth(ms) {
    mouthUntil = Math.max(mouthUntil, performance.now() + ms);
    cancelAnimationFrame(mouthFrame);
    const step = () => {
      if (performance.now() > mouthUntil
          || conversationState !== 'speaking') {
        setMouth(0);
        return;
      }
      setMouth(0.25 + Math.random() * 0.75);
      mouthFrame = requestAnimationFrame(() => later(step, rand(70, 150)));
    };
    step();
  }

  // Game-style dialogue tab (2026-12-22): only Felis's
  // latest message shows under the static name plate,
  // streaming in place. The user's recognized speech and
  // pet notes are not displayed here any more.
  let felisMsg = null; // streaming Felis message body element
  const chatCard = document.getElementById('chatCard');
  const chatSpeaker = document.getElementById('chatSpeaker');
  const sakuraRoot = document.getElementById('sakura');
  function setChatSpeaker(speaker) {
    // Bubble colour split (2026-12-26 user request):
    // Felis rose, Sakura black-purple, same as kurashi.
    chatCard?.classList.toggle(
      'speaker-sakura', speaker === 'sakura');
    if (chatSpeaker) {
      chatSpeaker.textContent =
        speaker === 'sakura' ? 'サクラ' : 'フェリス';
    }
  }
  function showFelisChat(text, final, speaker = 'felis') {
    if (!chatLog) return;
    setChatSpeaker(speaker);
    if (!felisMsg) {
      chatLog.querySelector('.chatEmpty')?.remove();
      const msg = document.createElement('div');
      msg.className = `chatMsg ${speaker} streaming`;
      felisMsg = document.createElement('span');
      felisMsg.className = 'chatBody';
      msg.append(felisMsg);
      felisMsg.textContent = text;
      const previous = [...chatLog.children];
      chatLog.append(msg);
      // Cap the kept lines; the oldest are already
      // clipped above the two-line frame.
      while (chatLog.children.length > 4) {
        chatLog.firstElementChild.remove();
      }
      // A new line pushes the earlier ones up inside
      // the frame (2026-12-24): animate the whole log
      // from one line-height below its resting place
      // so the old lines slide up and fade at the top
      // edge (the .overflowing mask) instead of jumping.
      if (previous.length && msg.animate) {
        const shift = msg.offsetHeight;
        for (const el of chatLog.children) {
          el.animate(
            [{ transform: `translateY(${shift}px)` },
             { transform: 'translateY(0)' }],
            { duration: 500, easing: 'ease-out' });
        }
      }
    } else {
      felisMsg.textContent = text;
    }
    felisMsg.parentElement.classList.toggle('streaming', !final);
    chatLog.classList.toggle(
      'overflowing', chatLog.scrollHeight > chatLog.clientHeight + 1);
    if (final) felisMsg = null;
  }
  function showUserChat() { /* not shown in the dialogue tab */ }
  function renderChatState() {
    if (!chatState) return;
    const labels = {
      listening: '聞いてるよ…',
      speaking: '話してるよ',
    };
    chatState.textContent = labels[conversationState] || '';
    chatState.hidden = !labels[conversationState];
  }

  function renderConversationStatus() {
    if (!conversationStatus) return;
    const labels = {
      offline: '会話ブリッジ未接続。タブレット側のGadget常駐が起動すると、'
        + '「フェリス」と呼んで自由に話せるようになるよ。',
      idle: '会話ブリッジ接続済み。「フェリス」と呼んでね。',
      listening: '聞いてるよ。',
      speaking: '話してるよ。',
    };
    conversationStatus.textContent = labels[conversationState];
  }

  const voiceStatus = document.getElementById('liveVoiceStatus');
  const voiceFixed = document.getElementById('voiceChoiceFixed');
  function renderVoiceSetting() {
    if (voiceFixed) {
      voiceFixed.textContent = FELIS_VOICE_CHOICES[0].label;
    }
    if (voiceStatus) {
      voiceStatus.textContent =
        'フェリスの声（chibi-tts合成版）で任意の文をその場で合成して喋るよ。'
        + '初回だけモデルを読み込むね。';
    }
  }
  renderVoiceSetting();

  function applyConversationState() {
    root.classList.toggle('listening', conversationState === 'listening');
    root.classList.toggle('talking', conversationState === 'speaking');
    figureApi.setListening(conversationState === 'listening');
    figureApi.setTalking(conversationState === 'speaking');
    if (conversationState === 'listening') {
      figureApi.setScene?.('listening', 12);
    }
    if (conversationState === 'listening'
        || conversationState === 'speaking') {
      setPose('stand', { holdMs: 120_000 });
    }
    if (conversationState !== 'speaking') closeMouth();
    if (conversationState !== 'idle') stopHum();
    renderConversationStatus();
    renderChatState();
  }


  // --- realtime voice (chibi add-voice, worker WASM) -----
  function liveSynthesize(text, tone) {
    return new Promise((resolve, reject) => {
      try {
        ttsWorker ??= new Worker('/felis-tts-worker.js',
          { type: 'module' });
      } catch (error) { reject(error); return; }
      const id = ++ttsSeq;
      const timer = setTimeout(() => {
        ttsPending.delete(id);
        reject(new Error('live tts timeout'));
      }, 30_000);
      ttsPending.set(id, { resolve, reject, timer });
      ttsWorker.onmessage = (event) => {
        const pending = ttsPending.get(event.data?.id);
        if (!pending) return;
        ttsPending.delete(event.data.id);
        clearTimeout(pending.timer);
        if (event.data.ok) pending.resolve(event.data);
        else pending.reject(
          new Error(event.data.error ?? 'live tts failed'));
      };
      ttsWorker.onerror = (event) => {
        for (const pending of ttsPending.values()) {
          clearTimeout(pending.timer);
          pending.reject(
            new Error(event.message ?? 'live tts worker failed'));
        }
        ttsPending.clear();
        ttsWorker = null;
      };
      ttsWorker.postMessage({ id, text, tone });
    });
  }
  // Warm the TTS worker/model while Muse is still
  // generating the reply, so the first sentence does not
  // pay the model load (2026-12-24 latency work).
  function warmLiveVoice() {
    if (!liveVoice) return;
    try {
      ttsWorker ??= new Worker('/felis-tts-worker.js',
        { type: 'module' });
      ttsWorker.postMessage({ type: 'warm' });
    } catch { /* synthesis will retry on demand */ }
  }
  // Tell the bridge while chibi audio is queued/playing
  // so it gates the mic (silence frames) and she does not
  // recognize her own voice (2026-12-22). ms is how long
  // the gate should hold from now; active:false (queue
  // empty) cuts it back to the bridge's short tail.
  function notifySpeaking(active, ms) {
    if (!bridge || bridge.readyState !== 1) return;
    try {
      bridge.send(JSON.stringify({
        type: 'speaking', active, ms: Math.round(ms),
      }));
    } catch { /* bridge went away */ }
  }
  async function playLiveSentence(rawText, prefetched, opts) {
    const tone = voiceToneFor(rawText);
    const text = stripEmotionTags(rawText).trim();
    if (!text) return;
    audioContext ??= new (window.AudioContext
      || window.webkitAudioContext)();
    await audioContext.resume();
    const { audio, sampleRate } = await prefetched;
    const buffer = audioContext.createBuffer(
      1, audio.length, sampleRate);
    buffer.copyToChannel(audio, 0);
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    const gain = audioContext.createGain();
    // Felis gain (0 while tablet muted), capped by the
    // buffer peak so playback never clips past 0.99.
    let peak = 0;
    for (const s of audio) {
      peak = Math.max(peak, Math.abs(s));
    }
    const wanted = tone.gain * (opts?.gainBoost || 1)
      * FELIS_GAIN;
    gain.gain.value = peak > 0
      ? Math.min(wanted, 0.99 / peak) : wanted;
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    source.connect(gain).connect(analyser)
      .connect(audioContext.destination);
    const levels = new Uint8Array(analyser.fftSize);
    const follow = () => {
      analyser.getByteTimeDomainData(levels);
      let peak = 0;
      for (const v of levels) {
        peak = Math.max(peak, Math.abs(v - 128) / 128);
      }
      setMouth(Math.min(1, peak * 2.6));
      mouthFrame = requestAnimationFrame(follow);
    };
    await new Promise((resolve) => {
      source.addEventListener('ended', resolve, { once: true });
      // Actual playback length, so the mic gate covers
      // the whole sentence even if the queue estimate
      // was short.
      notifySpeaking(true, buffer.duration * 1000 + 500);
      // Face follows the voice: pin the sentence's
      // expression while it plays, release after.
      if (tone.expression) {
        figureApi.setExpression?.(tone.expression);
      }
      felisEndsAt = performance.now()
        + buffer.duration * 1000;
      source.start();
      follow();
    });
    if (tone.expression) figureApi.setExpression?.(null);
    closeMouth();
  }
  // Queue sentences so synthesis of the next overlaps
  // playback of the current only through the worker's own
  // serial handling; failures drop that sentence (bridge
  // mouth frames / flutter still show her talking).
  function speakLive(text, opts) {
    if (!liveVoice || !text.trim()) return;
    liveQueue += 1;
    // Queue start: gate from now, generously estimated
    // (synthesis + playback); the playback-start notice
    // refines it and queue-empty cuts it to the tail.
    notifySpeaking(true, text.length * 220 + 2000);
    // Synthesize now, play in queue order: the next
    // sentence's synthesis overlaps this one's playback
    // instead of leaving a silent gap between sentences.
    const tone = voiceToneFor(text);
    const stripped = stripEmotionTags(text).trim();
    const prefetched = stripped
      ? liveSynthesize(stripped, tone)
      : Promise.resolve({ audio: new Float32Array(0), sampleRate: 24000 });
    prefetched.catch(() => {});
    ttsChain = ttsChain
      .then(() => playLiveSentence(text, prefetched, opts))
      .catch(() => {})
      .finally(() => {
        liveQueue -= 1;
        if (liveQueue <= 0) {
          liveQueue = 0;
          notifySpeaking(false, 0);
        }
        checkSakura();
      });
  }
  function feedLiveVoice(fullText, final) {
    if (!liveVoice) return;
    if (!fullText.startsWith(spokenTranscript)) {
      spokenTranscript = '';
    }
    const fresh = fullText.slice(spokenTranscript.length);
    const { sentences, rest } = completedSentences(fresh, final);
    for (const sentence of sentences) speakLive(sentence);
    spokenTranscript = final
      ? '' : fullText.slice(0, fullText.length - rest.length);
  }

  function speakSakura(message) {
    felisMsg = null;
    showFelisChat(message.text, true, 'sakura');
    sakuraRoot?.classList.add('speaking');
    sakuraPlaying = true;
    const done = () => {
      sakuraRoot?.classList.remove('speaking');
      sakuraPlaying = false;
      checkSakura();
    };
    if (message.audio) {
      const audio = new Audio(
        `data:audio/wav;base64,${message.audio}`);
      audio.volume = SAKURA_GAIN;
      audio.addEventListener('ended', done);
      audio.addEventListener('error', done);
      audio.play().catch(done);
    } else {
      later(done, Math.min(6000,
        1200 + message.text.length * 140));
    }
  }
  // Hold Sakura until Felis's final sentence reaches
  // its last SAKURA_OVERLAP_MS, then start her over
  // the tail in parallel (2026-12-26 user request,
  // same overlap as kurashi). Direct replies (Felis
  // idle) start at once; a stuck queue unblocks her
  // after 20s instead of swallowing the line.
  function checkSakura() {
    if (sakuraTimer != null) {
      clearTimeout(sakuraTimer);
      sakuraTimer = null;
    }
    const head = pendingSakura[0];
    if (!head || sakuraPlaying) return;
    const remaining = felisEndsAt
      ? felisEndsAt - performance.now() : null;
    const delay = sakuraStartDelayMs(liveQueue, remaining);
    if (delay === 0
        || Date.now() - head.since >= 20_000) {
      pendingSakura.shift();
      speakSakura(head.message);
      return;
    }
    sakuraTimer = setTimeout(checkSakura,
      delay == null ? 100 : Math.max(1, delay));
  }
  function queueSakura(message) {
    if (!SAKURA_ENABLED) return;
    pendingSakura.push({ message, since: Date.now() });
    checkSakura();
  }

  function handleConversationMessage(raw) {
    const message = parseConversationMessage(raw);
    if (!message) return;
    if (message.type === 'state') {
      conversationState = message.state;
      applyConversationState();
    } else if (message.type === 'mouth') {
      if (conversationState !== 'speaking') {
        conversationState = 'speaking';
        applyConversationState();
      }
      applyMouthFrame(message.level, message.delayMs);
    } else if (message.type === 'transcript') {
      // Text streams ahead of the audio: show it in chat,
      // but do not start the talking pose/mouth from it
      // when playback frames drive the mouth.
      if (!sawMouthFrames && conversationState !== 'speaking') {
        conversationState = 'speaking';
        applyConversationState();
      }
      showFelisChat(stripEmotionTags(message.text), message.final);
      feedLiveVoice(message.text, message.final);
      if (!sawMouthFrames && !liveVoice) {
        const delta = Math.max(0,
          message.text.length - lastTranscriptLen);
        flutterMouth(Math.min(4000, Math.max(500, delta * 170)));
      }
      lastTranscriptLen = message.final ? 0 : message.text.length;
    } else if (message.type === 'sakura') {
      // Sakura's tsukkomi: black-purple dialogue bar, her
      // figure highlights while she speaks, and the
      // bridge-synthesized WAV plays here in her own
      // voice. Never fed to Felis's TTS. She starts over
      // the tail of Felis's final sentence (queueSakura).
      queueSakura(message);
    } else if (message.type === 'filler') {
      // Back-channel while the reply generates: speak it,
      // never show it in the dialogue tab.
      if (message.text) speakLive(message.text, { gainBoost: 1.3 });
    } else if (message.type === 'user') {
      showUserChat(message.text, message.final);
    } else if (message.type === 'presence') {
      applyPresence(message);
    } else if (message.type === 'volume') {
      showVolume(message.value);
    } else if (message.type === 'scene') {
      figureApi.setScene?.(message.scene);
      // Scene changes perk/droop her ears.
      cuteSound('ear');
    }
  }

  // --- local speech recognition (chibi-asr) ----------------
  // Message-only conversation (2026-12-23 user request):
  // the microphone is recognized on-device, utterances of
  // three or more characters go to the bridge as text, and
  // her reply comes back as text for chibi-tts. No voice
  // call, no wake word, no audio leaves the tablet. While
  // she speaks the mic is gated so she does not hear
  // herself; the worker drops the partial utterance then.
  function startLocalAsr() {
    if (asrStarted) return;
    asrStarted = true;
    (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      const context = new (window.AudioContext
        || window.webkitAudioContext)({ sampleRate: 16000 });
      await context.resume();
      await context.audioWorklet.addModule('/felis-mic-worklet.js');
      const source = context.createMediaStreamSource(stream);
      const tap = new AudioWorkletNode(context, 'felis-mic');
      // Keep the graph pulled without audible output.
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(tap).connect(mute)
        .connect(context.destination);
      asrWorker = new Worker('/felis-asr-worker.js',
        { type: 'module' });
      asrWorker.onmessage = (event) => {
        const { type, text } = event.data ?? {};
        if (type === 'partial') {
          if (chatState && text) {
            chatState.textContent = text;
            chatState.hidden = false;
          }
          return;
        }
        if (type !== 'utterance') return;
        const send = utteranceToSend(text);
        if (!send || !bridge || bridge.readyState !== 1) return;
        warmLiveVoice();
        try {
          bridge.send(JSON.stringify(
            { type: 'utterance', text: send }));
        } catch { /* bridge went away */ }
      };
      asrWorker.onerror = () => { asrWorker = null; };
      // Energy gate before the ASR worker: running the
      // model on silence costs over a core on this tablet
      // (measured 2026-12-23), so only speech-level audio
      // is fed, with 0.6s of pre-roll so word onsets are
      // not clipped and 0.65s of hangover (the listener
      // itself finalizes after ~0.5s of silence, measured
      // 2026-12-24; the hangover only forces closure when
      // room noise keeps it open).
      let pending = [];
      let pendingSamples = 0;
      let preroll = [];
      let prerollSamples = 0;
      let asrActive = false;
      let quietSince = 0;
      let noiseFloor = 0.002;
      const sendChunks = (chunks, total) => {
        const samples = new Int16Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          for (let i = 0; i < chunk.length; i += 1) {
            const v = Math.max(-1, Math.min(1, chunk[i]));
            samples[offset] = Math.round(v * 32767);
            offset += 1;
          }
        }
        asrWorker?.postMessage(
          { type: 'audio', samples }, [samples.buffer]);
      };
      tap.port.onmessage = (event) => {
        const chunk = event.data;
        if (liveQueue > 0
            || conversationState === 'speaking'
            || Date.now() < asrGateUntil) {
          if (asrActive || pendingSamples) {
            pending = [];
            pendingSamples = 0;
            asrActive = false;
            asrWorker?.postMessage({ type: 'reset' });
          }
          preroll = [];
          prerollSamples = 0;
          asrGateUntil = Date.now() + 600;
          return;
        }
        let sum = 0;
        for (let i = 0; i < chunk.length; i += 1) {
          sum += chunk[i] * chunk[i];
        }
        const rms = Math.sqrt(sum / Math.max(1, chunk.length));
        const loud = rms > Math.max(0.02, noiseFloor * 5);
        if (!asrActive) {
          if (!loud) {
            noiseFloor = noiseFloor * 0.98 + rms * 0.02;
            preroll.push(chunk);
            prerollSamples += chunk.length;
            while (prerollSamples > 9600 && preroll.length > 1) {
              prerollSamples -= preroll[0].length;
              preroll.shift();
            }
            return;
          }
          asrActive = true;
          quietSince = 0;
          pending = preroll;
          pendingSamples = prerollSamples;
          preroll = [];
          prerollSamples = 0;
        }
        pending.push(chunk);
        pendingSamples += chunk.length;
        if (loud) {
          quietSince = 0;
        } else if (!quietSince) {
          quietSince = Date.now();
        }
        if (pendingSamples >= 800) {
          sendChunks(pending, pendingSamples);
          pending = [];
          pendingSamples = 0;
        }
        if (quietSince && Date.now() - quietSince > 650) {
          if (pendingSamples) {
            sendChunks(pending, pendingSamples);
            pending = [];
            pendingSamples = 0;
          }
          const silence = new Int16Array(9600);
          asrWorker?.postMessage(
            { type: 'audio', samples: silence },
            [silence.buffer]);
          asrActive = false;
          quietSince = 0;
        }
      };
    })().catch(() => {
      // No mic / no permission: she stays touch-and-chatter
      // only, exactly as before local ASR.
      asrStarted = false;
    });
  }

  // Loopback bridge client with quiet backoff: on devices
  // without the bridge this simply never connects and she
  // stays a silent resident figure. No cloud traffic.
  function connectBridge() {
    let socket;
    try {
      socket = new WebSocket(CONVERSATION_BRIDGE_URL);
    } catch {
      later(connectBridge, bridgeRetryMs);
      return;
    }
    bridge = socket;
    socket.addEventListener('open', () => {
      bridgeRetryMs = 2000;
      try {
        socket.send(JSON.stringify({
          type: 'voice', engine: liveVoice ? 'live' : 'bridge',
        }));
        socket.send(JSON.stringify({ type: 'volume_get' }));
        if (liveQueue > 0) {
          socket.send(JSON.stringify({
            type: 'speaking', active: true, ms: 10_000,
          }));
        }
      } catch { /* bridge may not accept notices */ }
      if (conversationState === 'offline') {
        conversationState = 'idle';
        applyConversationState();
      }
      sendEnv();
      startLocalAsr();
    });
    socket.addEventListener('message', (event) => {
      handleConversationMessage(event.data);
    });
    socket.addEventListener('close', () => {
      if (bridge === socket) bridge = null;
      if (presence !== 'tablet') {
        applyPresence({ where: 'tablet', dir: presenceDir, ms: 0 });
      }
      conversationState = 'offline';
      applyConversationState();
      bridgeRetryMs = Math.min(60_000, bridgeRetryMs * 2);
      later(connectBridge, bridgeRetryMs);
    });
    socket.addEventListener('error', () => {
      try { socket.close(); } catch { /* already closing */ }
    });
  }
  connectBridge();
  // CustomEvent injection path: same messages, no socket.
  addEventListener('felis-conversation', (event) => {
    handleConversationMessage(event.detail);
  });

  // Touch reporting: a tap or a petting stroke names the
  // body part (touchPart, coordinates only) and sends it
  // to the bridge, which relays it into the voice call
  // with the place included, plus an instruction that
  // her reply must not mention or explain the place
  // (2026-12-22). The chat display keeps the place. A
  // short 5s cooldown (2026-12-23): consecutive petting
  // still gets a reaction each time, just not faster
  // than the replies can be spoken in series.
  let lastTouchReport = 0;
  function reportTouch(tapX, tapY, action, metrics) {
    const now = Date.now();
    if (now - lastTouchReport < 5_000) return;
    if (!bridge || bridge.readyState !== 1) return;
    lastTouchReport = now;
    try {
      bridge.send(JSON.stringify({
        type: 'touch', part: FELIS_STATIC_AVATAR
          ? avatarTouchPart(tapX, tapY)
          : touchPart(tapX, tapY), action,
        // Stroke shape (2026-12-24): how she was petted,
        // not just where, so replies can vary by manner.
        travelPx: Math.round(metrics?.travelPx || 0),
        durationMs: Math.round(metrics?.durationMs || 0),
        reversals: metrics?.reversals || 0,
      }));
    } catch { /* bridge went away; she stays silent */ }
  }
  function figurePoint(event) {
    const rect = figure.getBoundingClientRect();
    return {
      x: rect.width ? (event.clientX - rect.left) / rect.width : 0.5,
      y: rect.height ? (event.clientY - rect.top) / rect.height : 0.5,
    };
  }
  // One tracked finger at a time, matched by pointerId,
  // cleared on cancel: a second finger, a cancelled
  // gesture or a pointerup with no matching down can
  // never be misread as petting her.
  let strokeStart = null;
  figure.addEventListener('pointerdown', (event) => {
    const { x, y } = figurePoint(event);
    strokeStart = {
      id: event.pointerId,
      x: event.clientX, y: event.clientY,
      lastX: event.clientX, lastY: event.clientY,
      travel: 0, reversals: 0, lastDir: 0,
      at: performance.now(),
      onBody: FELIS_STATIC_AVATAR ? onAvatarBody(x, y) : onFelisBody(x, y),
    };
  }, { passive: true });
  addEventListener('pointermove', (event) => {
    if (!strokeStart || strokeStart.id !== event.pointerId) return;
    const dx = event.clientX - strokeStart.lastX;
    const dy = event.clientY - strokeStart.lastY;
    strokeStart.travel += Math.hypot(dx, dy);
    const dir = Math.abs(dx) > Math.abs(dy)
      ? Math.sign(dx) : Math.sign(dy) * 2;
    if (dir && strokeStart.lastDir
        && Math.sign(dir) !== Math.sign(strokeStart.lastDir)
        && Math.abs(dir) === Math.abs(strokeStart.lastDir)) {
      strokeStart.reversals += 1;
    }
    if (dir) strokeStart.lastDir = dir;
    strokeStart.lastX = event.clientX;
    strokeStart.lastY = event.clientY;
  }, { passive: true });
  addEventListener('pointercancel', (event) => {
    if (strokeStart?.id === event.pointerId) strokeStart = null;
  }, { passive: true });
  addEventListener('pointerup', (event) => {
    if (!strokeStart || strokeStart.id !== event.pointerId) return;
    const start = strokeStart;
    strokeStart = null;
    const { x, y } = figurePoint(event);
    const action = touchGesture({
      pointerType: event.pointerType,
      isTrusted: event.isTrusted,
      startOnBody: start.onBody,
      endOnBody: FELIS_STATIC_AVATAR ? onAvatarBody(x, y) : onFelisBody(x, y),
      travelPx: Math.hypot(event.clientX - start.x,
        event.clientY - start.y),
      durationMs: performance.now() - start.at,
    });
    // Report where the finger ended up, and how the
    // stroke felt; lean/bounce toward the stroke.
    if (action) {
      const durationMs = performance.now() - start.at;
      reportTouch(x, y, action, {
        travelPx: Math.max(start.travel,
          Math.hypot(event.clientX - start.x,
            event.clientY - start.y)),
        durationMs, reversals: start.reversals,
      });
      const lean = Math.max(-1, Math.min(1,
        (event.clientX - start.x) / 220));
      root.style.setProperty('--pet-lean',
        `${(lean * 2.2).toFixed(2)}deg`);
      root.classList.remove('pet-bounce');
      void root.offsetWidth;
      root.classList.add('pet-bounce');
      setTimeout(() => root.classList.remove('pet-bounce'), 650);
    }
  }, { passive: true });

  figure.addEventListener('click', (event) => {
    if (figureApi.consumeDrag?.()) return;
    // A tap pets wherever it lands -- head, ear, cheek,
    // neck, armpit, belly, side, tail or hand -- and she
    // reacts by body part, wriggling a little
    // with a grin, in place. No hop, no bouncing.
    const { x: tapX, y: tapY } = figurePoint(event);
    // Empty space around her is not her: no tickle unless
    // the tap actually lands on her body.
    if (!(FELIS_STATIC_AVATAR ? onAvatarBody(tapX, tapY)
      : onFelisBody(tapX, tapY))) return;
    const { zone, side } = tickleZone(tapX, tapY);
    figureApi.tickle(zone, side);
    if (zone === 'ear' || zone === 'tail') cuteSound(zone);
    // No touch report here: click also fires for mouse
    // and synthetic taps, which must not count as
    // touching her. Real finger taps report from the
    // pointerup handler above (touchGesture).
  });

  // --- occasional humming ----------------------------------
  // Every so often she hums a short original/traditional
  // tune to herself (2026-12-22; own chibi voice since
  // 2026-12-24): a soft "んー" per note, small mouth
  // movement, a ♪ in the chat. Only while idle on the
  // resident panel (shouldHum); a call starting stops it
  // at once, and the bridge is told she is making sound
  // so its mic gate does not let her hear herself.
  let humNodes = null;
  function stopHum() {
    if (!humNodes) return;
    const { master, timers: humTimers, sources } = humNodes;
    humNodes = null;
    for (const id of humTimers) clearTimeout(id);
    for (const src of sources ?? []) {
      try { src.stop(); } catch { /* already ended */ }
    }
    try {
      const now = audioContext.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.05);
    } catch { /* context already gone */ }
    closeMouth();
    if (bridge?.readyState === 1) {
      try {
        bridge.send(JSON.stringify(
          { type: 'speaking', active: false }));
      } catch { /* ignore */ }
    }
  }
  async function humNow() {
    if (TABLET_MUTED || humNodes) return false;
    if (!shouldHum({
      hour: new Date().getHours(),
      state: conversationState,
      hidden: document.hidden,
      reduced,
      present: presence === 'tablet',
    })) return false;
    const plan = humPlan();
    audioContext ??= new (window.AudioContext
      || window.webkitAudioContext)();
    await audioContext.resume().catch(() => {});
    const ctx = audioContext;
    const master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    const hum = { master, timers: [], sources: [] };
    humNodes = hum;
    if (bridge?.readyState === 1) {
      try {
        bridge.send(JSON.stringify({
          type: 'speaking', active: true,
          ms: Math.round(plan.totalMs + 2500),
        }));
      } catch { /* older bridge: ignore */ }
    }
    const body = chatAppend('felis', 'フェリス');
    if (body) body.textContent = '♪ 〜 ♪';
    console.info('[felis] humming (voice)',
      Math.round(plan.totalMs / 100) / 10, 's');
    // Her own chibi voice per note (2026-12-24 request):
    // synthesize a soft "んー" at the note's pitch.
    // Semitones are compressed (x0.7) around midi 76 so
    // the voice stays natural at the extremes.
    const base = VOICE_TONES.neutral;
    try {
      for (const note of plan.notes) {
        if (humNodes !== hum) return true;
        if (!note.freq) {
          await new Promise((r) => setTimeout(r, note.durMs));
          continue;
        }
        const semis = (note.midi - 76) * 0.7;
        const tone = {
          ...base,
          speed: Math.min(1.8, Math.max(0.85,
            620 / Math.max(280, note.durMs))),
          pitchShift: base.pitchShift
            + semis * Math.LN2 / 12,
          pitchRange: 0.7,
          gain: 0.8,
          expression: null,
        };
        const { audio, sampleRate } =
          await liveSynthesize('んー', tone);
        if (humNodes !== hum) return true;
        const buffer = ctx.createBuffer(
          1, audio.length, sampleRate);
        buffer.copyToChannel(audio, 0);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        const t0 = ctx.currentTime;
        const dur = buffer.duration;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(1, t0 + 0.05);
        gain.gain.setValueAtTime(
          1, Math.max(t0 + 0.05, t0 + dur - 0.09));
        gain.gain.linearRampToValueAtTime(0, t0 + dur);
        source.connect(gain).connect(master);
        hum.sources.push(source);
        setMouth(0.16 + Math.random() * 0.18);
        await new Promise((resolve) => {
          source.addEventListener(
            'ended', resolve, { once: true });
          source.start();
        });
      }
    } catch { /* synth failed: stay silent */ }
    if (humNodes === hum) stopHum();
    return true;
  }
  function humTick() {
    later(humTick, rand(25 * 60_000, 70 * 60_000));
    humNow();
  }
  // Verification hook, like #panel-play: #hum hums once
  // shortly after load (still gated by shouldHum).
  if (location.hash.includes('hum')) {
    later(humNow, 2500);
  }
  later(humTick, rand(2 * 60_000, 6 * 60_000));

  // --- cute ear/tail sounds --------------------------------
  // A tiny bell ping when her ears perk (scene change,
  // ear tickle) and a soft swish when her tail moves
  // (gestures, tail tickle), plus an irregular idle one
  // now and then. WebAudio synthesis only, very quiet,
  // throttled, never in sleep hours or during a call;
  // the bridge mic gate is told so she does not hear it.
  let lastCuteSoundAt = 0;
  function cuteSound(kind) {
    const now = Date.now();
    if (TABLET_MUTED || humNodes || !shouldCuteSound({
      hour: new Date().getHours(),
      state: conversationState,
      hidden: document.hidden,
      reduced,
      present: presence === 'tablet',
      lastAt: lastCuteSoundAt,
      now,
    })) return false;
    lastCuteSoundAt = now;
    audioContext ??= new (window.AudioContext
      || window.webkitAudioContext)();
    audioContext.resume().catch(() => {});
    const ctx = audioContext;
    const t0 = ctx.currentTime + 0.03;
    if (kind === 'ear') {
      // Two soft bell pings, rising.
      for (const [offset, freq] of [[0, 1568], [0.11, 2093]]) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, t0 + offset);
        gain.gain.linearRampToValueAtTime(0.045, t0 + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(
          0.0001, t0 + offset + 0.32);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0 + offset);
        osc.stop(t0 + offset + 0.36);
      }
    } else {
      // Tail swish: filtered noise sweeping up, very soft.
      const length = Math.floor(ctx.sampleRate * 0.38);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1)
          * Math.sin(Math.PI * i / length);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 2.2;
      band.frequency.setValueAtTime(650, t0);
      band.frequency.exponentialRampToValueAtTime(1900, t0 + 0.34);
      const gain = ctx.createGain();
      gain.gain.value = 0.05;
      source.connect(band).connect(gain).connect(ctx.destination);
      source.start(t0);
    }
    if (bridge?.readyState === 1) {
      try {
        bridge.send(JSON.stringify(
          { type: 'speaking', active: true, ms: 700 }));
      } catch { /* older bridge: ignore */ }
    }
    console.info('[felis] cute sound', kind);
    return true;
  }
  function cuteTick() {
    later(cuteTick, rand(50_000, 150_000));
    if (Math.random() < 0.55) {
      cuteSound(Math.random() < 0.5 ? 'ear' : 'tail');
    }
  }
  later(cuteTick, rand(30_000, 90_000));

  // --- irregular sneeze / cough / scratch ------------------
  // Now and then she sneezes or coughs (synthesised
  // noise burst + soft voice-ish tone, no files) or
  // scratches her ear, hair or body, with matching
  // body motion from felis3d. Idle only, never in
  // sleep hours or during a call; the bridge mic gate
  // is told so she does not hear herself.
  function noiseBurst({ at, dur, freq, q, gain }) {
    const ctx = audioContext;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1)
        * Math.sin(Math.PI * i / length) ** 1.5;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    source.connect(band).connect(g).connect(ctx.destination);
    source.start(at);
  }
  function voiceBlip({ at, dur, from, to, gain }) {
    const ctx = audioContext;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1600;
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }
  function idleMotionNow(kind = pickIdleMotion()) {
    if (humNodes || !shouldHum({
      hour: new Date().getHours(),
      state: conversationState,
      hidden: document.hidden,
      reduced,
      present: presence === 'tablet',
    })) return false;
    const side = Math.random() < 0.5 ? -1 : 1;
    figureApi.gesture(kind, side);
    let soundMs = 0;
    if (!TABLET_MUTED
        && (kind === 'sneeze' || kind === 'cough')) {
      audioContext ??= new (window.AudioContext
        || window.webkitAudioContext)();
      audioContext.resume().catch(() => {});
      const t0 = audioContext.currentTime + 0.05;
      if (kind === 'sneeze') {
        // Inhale hiss, then the burst with a little voice.
        noiseBurst({ at: t0 + 0.08, dur: 0.42, freq: 3200, q: 0.8, gain: 0.035 });
        noiseBurst({ at: t0 + 0.58, dur: 0.34, freq: 1900, q: 0.7, gain: 0.16 });
        voiceBlip({ at: t0 + 0.58, dur: 0.30, from: 880, to: 520, gain: 0.07 });
        soundMs = 1800;
      } else {
        for (const offset of [0.18, 0.58]) {
          noiseBurst({ at: t0 + offset, dur: 0.20, freq: 1100, q: 1.1, gain: 0.11 });
          voiceBlip({ at: t0 + offset, dur: 0.18, from: 620, to: 430, gain: 0.05 });
        }
        soundMs = 1500;
      }
      if (bridge?.readyState === 1) {
        try {
          bridge.send(JSON.stringify(
            { type: 'speaking', active: true, ms: soundMs }));
        } catch { /* older bridge: ignore */ }
      }
      const body = chatAppend('felis', 'フェリス');
      if (body) {
        body.textContent = kind === 'sneeze' ? 'はくしょん！' : 'こほん…';
      }
    }
    console.info('[felis] idle motion', kind);
    return true;
  }
  function idleMotionTick() {
    later(idleMotionTick, rand(14 * 60_000, 38 * 60_000));
    idleMotionNow();
  }
  // Verification hooks: #sneeze / #cough / #scratch.
  if (location.hash.includes('sneeze')) later(() => idleMotionNow('sneeze'), 2500);
  if (location.hash.includes('cough')) later(() => idleMotionNow('cough'), 2500);
  if (location.hash.includes('scratch')) {
    later(() => idleMotionNow('scratch-ear'), 2500);
  }
  later(idleMotionTick, rand(3 * 60_000, 9 * 60_000));

  // --- room/electricity numbers for chatter ----------------
  // panel.js hands over the dashboard's CO2 / room
  // temperature / electricity figures on every render;
  // forward the latest to the bridge (and again on
  // reconnect) so its irregular chatter can mention
  // them. Numbers only, validated again bridge-side.
  let latestEnv = null;
  function sendEnv() {
    if (!latestEnv || bridge?.readyState !== 1) return;
    try {
      bridge.send(JSON.stringify({ type: 'env', ...latestEnv }));
    } catch { /* bridge went away */ }
  }
  function acceptEnv(detail) {
    const pick = (v) => (typeof v === 'number'
      && Number.isFinite(v) ? v : null);
    latestEnv = {
      co2: pick(detail.co2),
      temperature: pick(detail.temperature),
      humidity: pick(detail.humidity),
      elecMonthKwh: pick(detail.elecMonthKwh),
      elecTodayKwh: pick(detail.elecTodayKwh),
    };
    sendEnv();
  }
  addEventListener('felis-env', (event) => acceptEnv(event.detail ?? {}));
  if (window.__felisEnv) acceptEnv(window.__felisEnv);

  // Irregular pose changes between conversations. Speaking
  // or listening, hidden pages and reduced-motion pause it.
  // No fetch, no polling: a plain timer.
  function poseTick() {
    const demo = location.hash === '#demo';
    later(poseTick, demo ? rand(6000, 10000) : rand(45000, 110000));
    if (document.hidden || reduced) return;
    if (presence !== 'tablet') return;
    if (conversationState === 'speaking'
        || conversationState === 'listening') return;
    if (Date.now() < poseHoldUntil) return;
    const quiet = isQuietHour(new Date().getHours());
    applyPoseAction(nextPose({ quiet, current: currentPose }));
  }

  renderConversationStatus();
  renderChatState();
  if (location.hash === '#demo') {
    showUserChat('フェリス、今日の天気はどう？', true);
    showFelisChat('今は5度で曇りだよ。夜は冷えるから、'
      + '暖かくして出かけてね。', true);
  }
  scheduleBlink();
  // Verification hook: #panel-play-left / -right plays
  // the panel gesture once shortly after load, so the
  // reach can be photographed on the real panel.
  if (location.hash.includes('panel-play')) {
    const side = location.hash.includes('left') ? -1 : 1;
    // Wait for the 3D figure: firing before it loads
    // would slide the stage with no arm reaching.
    const playWhenReady = (tries) => {
      if (root.classList.contains('mode3d') || tries <= 0) {
        applyPoseAction({ gesture: 'panel', side });
      } else {
        later(() => playWhenReady(tries - 1), 700);
      }
    };
    later(() => playWhenReady(20), 1500);
  }
  later(gaze, rand(1500, 4000));
  later(poseTick, location.hash === '#demo' ? 3000 : rand(7000, 12000));
}

// Depth-parallax pseudo-3D for the static avatar.
// One fullscreen quad, two textures, 10fps cap (2026-12-24 perf); the
// view sways slowly, nods while talking, and takes a
// small impulse from the pet bounce. Strength is in
// UV units: face-vs-ponytail depth differs by ~0.6, so
// 0.03 gives roughly a 1.8%-of-width relative shift
// (raised from 0.02 on 2026-12-24 for more depth).
async function startDepthParallax(root) {
  const canvas = root.querySelector('.felisCanvasDepth');
  const gl = canvas?.getContext('webgl',
    { alpha: true, antialias: false });
  if (!gl) return;
  const load = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  const [colorImg, depthImg] = await Promise.all([
    load('/felis/felis-avatar.webp'),
    load('/felis/felis-avatar-depth.webp'),
  ]);
  const vs = `attribute vec2 p; varying vec2 v;
    void main(){ v = p * .5 + .5;
      gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
  const fs = `precision mediump float; varying vec2 v;
    uniform sampler2D colorTex; uniform sampler2D depthTex;
    uniform vec2 view; uniform float strength;
    void main(){
      float d = texture2D(depthTex, v).r;
      vec2 uv = v + (d - .45) * view * strength;
      vec4 c = texture2D(colorTex, uv);
      gl_FragColor = vec4(c.rgb * c.a, c.a);
    }`;
  const shader = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1,-1, 1,-1, -1,1, 1,1]),
    gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit, img) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,
      gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA,
      gl.RGBA, gl.UNSIGNED_BYTE, img);
  };
  tex(0, colorImg); tex(1, depthImg);
  gl.uniform1i(gl.getUniformLocation(prog, 'colorTex'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'depthTex'), 1);
  gl.uniform1f(gl.getUniformLocation(prog, 'strength'), 0.03);
  const viewLoc = gl.getUniformLocation(prog, 'view');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  root.classList.add('depth-on');
  let impulse = 0, wasPet = false, last = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (now - last < 100 || document.hidden) return;
    last = now;
    const t = now / 1000;
    const pet = root.classList.contains('pet-bounce');
    if (pet && !wasPet) impulse = 1;
    wasPet = pet;
    impulse *= 0.88;
    const talking = root.classList.contains('talking');
    const vx = Math.sin(t * 0.35) * 0.55
      + Math.sin(t * 0.13) * 0.25
      + impulse * Math.sin(t * 14) * 0.5;
    const vy = Math.sin(t * 0.27 + 1.3) * 0.30
      + (talking ? Math.sin(t * 5.2) * 0.18 : 0)
      + impulse * 0.35;
    gl.uniform2f(viewLoc, vx, vy);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') initFelis();
