import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import {
  completedSentences,
  CONVERSATION_BRIDGE_URL,
  FELIS2D_CROP_FRACTION,
  felis2dUpperSpot,
  FELIS_OUTFIT_IDS,
  FELIS_OUTFIT_STORAGE_KEY,
  gazeTargetForPoint,
  HUM_TUNES,
  humPlan,
  normalizeOutfitChoice,
  pickRandomOutfit,
  shouldChangeOutfit,
  FELIS_OUTFIT_CHANGE_MS,
  isQuietHour,
  nextPose,
  FELIS_STAGE_SPOTS,
  onFelisBody,
  pickIdleMotion,
  parseConversationMessage,
  sakuraStartDelayMs,
  SAKURA_OVERLAP_MS,
  shouldCuteSound,
  shouldHum,
  tickleZone,
  touchGesture,
  touchPart,
  utteranceToSend,
  voiceToneFor,
  stripEmotionTags,
  FELIS_VOICE_CHOICES,
  normalizeVoiceChoice,
} from '../public/felis.js';

const html = await readFile(new URL('../public/panel.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/panel.css', import.meta.url), 'utf8');
const felisJs = await readFile(new URL('../public/felis.js', import.meta.url), 'utf8');
const ttsWorkerJs = await readFile(
  new URL('../public/felis-tts-worker.js', import.meta.url), 'utf8');

test('felis shell is wired into the panel under the strict CSP', () => {
  assert.match(html, /id="felis"/);
  assert.match(html, /<img src="\/felis\/felis-avatar.webp"/);
  assert.match(html, /<script type="module" src="\/felis\.js"><\/script>/);
  assert.doesNotMatch(html, /<style(?:\s|>)/i);
  // Blink / mouth overlays exist and motion stays subtle.
  assert.match(css, /\.felisLid/);
  assert.match(css, /#felis\.blinking \.felisLid/);
  assert.match(css, /\.felisMouth/);
  assert.match(css, /prefers-reduced-motion/);
});

test('avatar asset stays light for the 4GB kiosk', async () => {
  const { size } = await stat(new URL('../public/felis/felis-avatar.webp', import.meta.url));
  assert.ok(size < 400_000, `felis-avatar.webp is ${size} bytes`);
});

test('quiet hours cover the night-shift sleep window', () => {
  assert.equal(isQuietHour(11), false);
  assert.equal(isQuietHour(12), true);
  assert.equal(isQuietHour(19), true);
  assert.equal(isQuietHour(20), false);
  assert.equal(isQuietHour(3), false);
});

test('felis stage is fixed at centre, she stays in it', () => {
  // Home stage is pinned to the exact centre; walking
  // only happens on bridge presence transitions to/from
  // the TV box (2026-12-23), never as a wander scheduler.
  assert.doesNotMatch(felisJs, /function wander\(\)/);
  assert.match(felisJs, /figureApi\.setMoving\?\.\(dir, 1\)/);
  assert.match(felisJs, /type === 'presence'/);
  assert.doesNotMatch(felisJs, /FELIS_SPOTS|nextSpot/);
  assert.match(felisJs, /\(innerWidth - width\) \/ 2/);
  assert.match(felisJs, /--inner-x', '0px'/);
  assert.match(css, /#pairing \{[\s\S]*?left: \.8rem;[\s\S]*?bottom: \.8rem;[\s\S]*?z-index: 40;/);
});

test('fixed phrase voice is gone; conversation is free-form', () => {
  // No phrase bank, keyword replies, clip playback or Web
  // Speech API ear anywhere in the panel (removed
  // 2026-12-22 for the Gadget voice-call route).
  assert.doesNotMatch(felisJs, /FELIS_PHRASES|replyToUtterance|pickPhrase/);
  assert.doesNotMatch(felisJs, /SpeechRecognition|playClip|\.opus/);
  assert.doesNotMatch(html, /voiceEngine|felisEar|felisMute/);
  // Settings gear now reports the conversation bridge state.
  assert.match(html, /id="panelSettingsButton"/);
  assert.match(html, /id="conversationStatus"/);
  assert.match(css, /#panelSettingsButton \{[^}]*position: fixed;[^}]*left: [^;]+;[^}]*top: /s);
  assert.doesNotMatch(html, /data-figure=/);
  assert.doesNotMatch(felisJs, /indexedDB/);
  assert.match(html, /id="felis" class="figure-loading"/);
  assert.doesNotMatch(html, /modulepreload" href="\/felis3d\.js"/);
  assert.match(html, /rel="preload" as="image" href="\/felis\/felis-avatar\.webp"/);
  assert.match(felisJs, /export const FELIS_USE_3D = false;/);
  // 3D dress model removed 2026-12-24 (archived on the
  // gaming PC); outfit layer/bar/random change stay off
  // while the 2D figure is shown.
  assert.match(felisJs, /export const FELIS_OUTFIT_ENABLED = false;/);
  // Dual figure off: 2D Live2D-style figure alone.
  assert.match(felisJs, /export const FELIS_DUAL_FIGURE = false;/);
  // Static bust-up avatar (2026-12-24 user request);
  // generated-3D comparison and Iki code retained, off.
  assert.match(felisJs, /export const FELIS_GEN3D_COMPARE = false;/);
  assert.match(felisJs, /export const FELIS_STATIC_AVATAR = true;/);
  assert.match(css, /#felis\.modeavatar \.felisStage/);
  assert.doesNotMatch(felisJs, /felis-dress/);
  assert.match(css, /#felis\.mode3d\.mode2d \.felisCanvas3d/);
  assert.match(css, /#felis\.mode3d\.mode2d \.felisCanvas2d/);
  assert.match(css, /body:has\(#felis\.mode3d\) #outfitBar \{ display: none; \}/);
  // Upper body only (2026-12-23): the screen bottom cuts
  // the sprite at the crop fraction, legs below it, and
  // the width cap keeps the side cards readable.
  assert.equal(FELIS2D_CROP_FRACTION, 0.60);
  {
    const width = 613, height = 896, viewW = 1280, viewH = 800;
    const spot = felis2dUpperSpot(width, height, viewW, viewH);
    const visualTop = spot.y + (height / 2) * (1 - spot.scale);
    const cropBottom = visualTop
      + height * spot.scale * FELIS2D_CROP_FRACTION;
    assert.ok(Math.abs(cropBottom - viewH) < 1,
      `crop bottom ${cropBottom} != screen bottom ${viewH}`);
    assert.ok(visualTop > 0, `head clipped: top ${visualTop}`);
    assert.ok(width * spot.scale <= viewW * 0.60 + 1,
      'figure wider than the 60vw cap');
    assert.ok(spot.scale > (viewH * 0.97) / height,
      'upper body should be larger than the full-body fit');
  }
  assert.match(css, /body:has\(#felis\.mode2d\) #outfitBar \{ display: none; \}/);
  assert.match(css, /#felis\.figure-loading \.felisStage \{ visibility: hidden; \}/);
  assert.match(felisJs, /classList\.remove\('figure-loading'\)/);
  assert.doesNotMatch(felisJs, /fetch\(/);
  // Bust: enlarged on the base body, morph back to the
  // original size while an outfit is worn.
});

test('conversation bridge messages are validated', () => {
  assert.equal(CONVERSATION_BRIDGE_URL,
    'ws://127.0.0.1:17321/felis-conversation');
  assert.deepEqual(parseConversationMessage({ type: 'state', state: 'listening' }),
    { type: 'state', state: 'listening' });
  assert.deepEqual(
    parseConversationMessage('{"type":"transcript","text":"こんにちは","final":true}'),
    { type: 'transcript', text: 'こんにちは', final: true });
  assert.deepEqual(parseConversationMessage({ type: 'user', text: 'ただいま' }),
    { type: 'user', text: 'ただいま', final: true });
  assert.deepEqual(parseConversationMessage({ type: 'scene', scene: 'joy' }),
    { type: 'scene', scene: 'joy' });
  // Playback-frame mouth levels are clamped, delay capped.
  assert.deepEqual(
    parseConversationMessage({ type: 'mouth', level: 0.6, delayMs: 120 }),
    { type: 'mouth', level: 0.6, delayMs: 120 });
  assert.deepEqual(
    parseConversationMessage({ type: 'mouth', level: 2, delayMs: 9999 }),
    { type: 'mouth', level: 1, delayMs: 500 });
  assert.equal(parseConversationMessage({ type: 'mouth', level: 'x' }), null);
  // Sakura tsukkomi: text required, audio optional/capped.
  assert.deepEqual(
    parseConversationMessage({ type: 'sakura', text: '……ふーん。' }),
    { type: 'sakura', text: '……ふーん。', audio: '' });
  assert.deepEqual(
    parseConversationMessage(
      { type: 'sakura', text: 'x', audio: 'AAAA' }),
    { type: 'sakura', text: 'x', audio: 'AAAA' });
  assert.equal(
    parseConversationMessage({ type: 'sakura', text: '' }), null);
  // Sakura overlaps Felis's tail by 0.4s (2026-12-26):
  // idle = now, final sentence = start 0.4s before its
  // end, more sentences ahead = re-check later.
  assert.equal(SAKURA_OVERLAP_MS, 400);
  assert.equal(sakuraStartDelayMs(0, null), 0);
  assert.equal(sakuraStartDelayMs(1, 2000), 1600);
  assert.equal(sakuraStartDelayMs(1, 400), 0);
  assert.equal(sakuraStartDelayMs(1, 100), 0);
  assert.equal(sakuraStartDelayMs(1, null), null);
  assert.equal(sakuraStartDelayMs(3, 100), null);
  assert.deepEqual(
    parseConversationMessage(
      { type: 'presence', where: 'leaving', dir: -1, ms: 3200 }),
    { type: 'presence', where: 'leaving', dir: -1, ms: 3200, run: false });
  assert.deepEqual(
    parseConversationMessage(
      { type: 'presence', where: 'returning', dir: 1, ms: 1600, run: true }),
    { type: 'presence', where: 'returning', dir: 1, ms: 1600, run: true });
  assert.equal(
    parseConversationMessage({ type: 'presence', where: 'mars' }), null);
  assert.equal(parseConversationMessage({ type: 'state', state: 'bogus' }), null);
  assert.equal(parseConversationMessage({ type: 'scene', scene: 'bogus' }), null);
  assert.equal(parseConversationMessage({ type: 'transcript', text: 42 }), null);
  assert.equal(parseConversationMessage('not json'), null);
  assert.equal(parseConversationMessage(null), null);
  // No talk button: Hey Muse wake word starts the call.
  // Bridge messages can also be injected as CustomEvents.
  assert.doesNotMatch(html, /class="felisTalk"/);
  assert.match(felisJs, /new WebSocket\(CONVERSATION_BRIDGE_URL\)/);
  assert.match(felisJs, /addEventListener\('felis-conversation'/);
  assert.doesNotMatch(felisJs, /type: 'talk'/);
  // No blue listening ring around the figure (2026-12-22).
  assert.doesNotMatch(css, /#felis\.listening \.felisFigure/);
});

test('live voice gates the mic and speaks a little faster', () => {
  // Queue start, playback start (actual duration) and
  // queue empty all notify the bridge, which gates the
  // mic so she does not recognize her own chibi voice.
  assert.match(felisJs, /type: 'speaking', active, ms:/);
  assert.match(felisJs, /notifySpeaking\(true, text\.length \* 220 \+ 2000\)/);
  assert.match(felisJs,
    /notifySpeaking\(true, buffer\.duration \* 1000 \+ 500\)/);
  assert.match(felisJs, /notifySpeaking\(false, 0\)/);
  assert.match(ttsWorkerJs, /clamp\(tone\?\.speed, 0\.8, 1\.8, 1\.0\)/);
});

test('a tap anywhere turns her gaze toward that spot', () => {
  // Face at screen centre-ish on a 1920x1280 tablet.
  const face = [960, 384, 1920, 1280];
  assert.deepEqual(gazeTargetForPoint(960, 384, ...face),
    { x: 0, y: 0 }); // tap on her face: centre
  assert.equal(gazeTargetForPoint(0, 384, ...face).x, -1);
  assert.equal(gazeTargetForPoint(1920, 384, ...face).x, 1);
  assert.ok(gazeTargetForPoint(960, 0, ...face).y < -0.5);
  assert.equal(gazeTargetForPoint(960, 1280, ...face).y, 1);
  const corner = gazeTargetForPoint(1920, 0, ...face);
  assert.equal(corner.x, 1);
  assert.ok(corner.y < -0.5);
  // Wiring: pointerdown anywhere looks, without consuming
  // the tap (buttons / tickle click still fire).
  assert.match(felisJs, /addEventListener\('pointerdown'/);
  assert.match(felisJs, /lookAtPointer\(event, 6000\)/);
  assert.doesNotMatch(felisJs,
    /pointerdown'[\s\S]{0,200}preventDefault/);
});

test('tickle zones follow the tapped body part', () => {
  assert.deepEqual(tickleZone(0.5, 0.08), { zone: 'head', side: 1 });
  assert.deepEqual(tickleZone(0.44, 0.24), { zone: 'cheek', side: -1 });
  assert.deepEqual(tickleZone(0.72, 0.36), { zone: 'armpit', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.55), { zone: 'belly', side: 1 });
  assert.deepEqual(tickleZone(0.66, 0.08), { zone: 'ear', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.34), { zone: 'neck', side: 1 });
  assert.deepEqual(tickleZone(0.5, 0.8), { zone: 'side', side: 1 });
  assert.deepEqual(tickleZone(0.6, 0.8), { zone: 'tail', side: 1 });
  assert.deepEqual(tickleZone(0.2, 0.8), { zone: 'hand', side: -1 });
});

test('touch report names the place, reply must not', () => {
  // The place goes in on our side (injection + chat),
  // but her response must not mention or explain where
  // she was touched; the bridge adds that instruction
  // to the injected text (2026-12-22).
  assert.equal(touchPart(0.5, 0.05), '頭のてっぺん');
  assert.equal(touchPart(0.58, 0.10), '頭の右側');
  assert.equal(touchPart(0.5, 0.17), 'おでこ');
  assert.equal(touchPart(0.34, 0.05), '左の猫耳');
  assert.equal(touchPart(0.5, 0.40), '胸');
  assert.equal(touchPart(0.5, 0.60), 'お腹');
  assert.match(felisJs, /avatarTouchPart\(tapX, tapY\)/);
  assert.match(felisJs, /reportTouch\(x, y, action, \{/);
  // 5s cooldown only: consecutive petting still reacts.
  assert.match(felisJs, /now - lastTouchReport < 5_000/);
  // Petting reaction runs at half strength.
});


test('phantom touches never report as petting', () => {
  const base = {
    pointerType: 'touch', isTrusted: true,
    startOnBody: true, endOnBody: true,
    travelPx: 80, durationMs: 400,
  };
  assert.equal(touchGesture(base), '撫でた');
  assert.equal(touchGesture(
    { ...base, travelPx: 4, durationMs: 200 }), '触った');
  // Mouse / synthetic verification taps are not touching.
  assert.equal(touchGesture(
    { ...base, pointerType: 'mouse' }), null);
  assert.equal(touchGesture(
    { ...base, isTrusted: false }), null);
  // A drag that started off her, or ended off her, is not
  // petting even if it crosses her body.
  assert.equal(touchGesture(
    { ...base, startOnBody: false }), null);
  assert.equal(touchGesture(
    { ...base, endOnBody: false }), null);
  // A stale pointerdown cannot pair with a late pointerup.
  assert.equal(touchGesture(
    { ...base, durationMs: 30_000 }), null);
  // No dead zone: short strokes and slow presses on her
  // body still count (2026-12-22 no-reaction fix).
  assert.equal(touchGesture(
    { ...base, travelPx: 4, durationMs: 2_000 }), '触った');
  assert.equal(touchGesture(
    { ...base, travelPx: 25 }), '撫でた');
  // Wiring: reports come from the gated pointerup path,
  // matched by pointerId and cleared on cancel; the
  // click handler must not report (mouse/synthetic).
  assert.match(felisJs, /strokeStart\.id !== event\.pointerId/);
  assert.match(felisJs, /pointercancel/);
  assert.doesNotMatch(felisJs,
    /addEventListener\('click'[\s\S]{0,900}reportTouch\(/);
});

test('voice tone follows the feeling of the sentence', () => {
  assert.equal(voiceToneFor('今日は晴れだね。').emotion, 'neutral');
  assert.equal(voiceToneFor('今日は晴れだね。').speed, 1.05);
  assert.match(felisJs, /TABLET_MUTED = true;/);
  assert.match(felisJs, /FELIS_GAIN = 0;/);
  assert.match(felisJs, /SAKURA_GAIN = 0;/);
  assert.match(ttsWorkerJs, /COMMA_PAUSE_MS = 160;/);
    assert.equal(voiceToneFor('今日は晴れだね。').pitchShift, 0);
  assert.equal(voiceToneFor('今日は晴れだね。').style, 'base');
  assert.equal(voiceToneFor('えへへ、照れるなあ。').style, 'love');
  assert.equal(voiceToneFor('内緒だよ。').style, 'love');
  assert.equal(voiceToneFor('やった、嬉しい！').emotion, 'joy');
  assert.equal(voiceToneFor('えへへ、照れるなあ。').emotion, 'shy');
  assert.equal(voiceToneFor('内緒だよ。').gain, 0.55);
  assert.equal(voiceToneFor('えっ、本当に？').emotion, 'surprised');
  assert.equal(voiceToneFor('無理しないで休んでね。').emotion, 'worried');
  assert.equal(voiceToneFor('おやすみ、眠いよ。').emotion, 'sleepy');
  // Sleepy is slower and lower than joy; every tone stays
  // inside the worker's intelligible clamps.
  const sleepy = voiceToneFor('おやすみ。');
  const joy = voiceToneFor('嬉しい！');
  assert.ok(sleepy.speed < joy.speed);
  assert.ok(sleepy.pitchShift < joy.pitchShift);
  assert.ok(sleepy.pitchRange < joy.pitchRange);
  for (const text of ['。', '嬉しい！', '眠い。', '内緒。']) {
    const tone = voiceToneFor(text);
    assert.ok(tone.speed >= 0.8 && tone.speed <= 1.8);
    assert.ok(Math.abs(tone.pitchShift) <= 0.5);
    assert.ok(tone.pitchRange >= 0.55 && tone.pitchRange <= 1.5);
  }
  // An explicit emotion tag wins over the keyword guess
  // and is stripped before display and synthesis.
  assert.equal(voiceToneFor('[shy]今日は晴れだね。').emotion, 'shy');
  assert.equal(voiceToneFor('[joy]悲しい話だね。').emotion, 'joy');
  assert.equal(stripEmotionTags('[joy]やった。[shy]えへへ。'),
    'やった。えへへ。');
  assert.equal(stripEmotionTags('[unknown]そのまま。'), '[unknown]そのまま。');
  // Worker forwards prosody instead of hardcoding it.
  assert.match(ttsWorkerJs, /pitchShift: clamp/);
  assert.match(ttsWorkerJs, /pitchRange: clamp/);
  assert.match(felisJs, /setExpression\?\.\(tone\.expression\)/);
});

test('completed sentences stream to realtime synthesis', () => {
  assert.deepEqual(completedSentences('こんにちは。今日は'),
    { sentences: ['こんにちは。'], rest: '今日は' });
  assert.deepEqual(completedSentences('まだ途中'),
    { sentences: [], rest: 'まだ途中' });
  assert.deepEqual(completedSentences('終わり', true),
    { sentences: ['終わり'], rest: '' });
  assert.deepEqual(
    completedSentences('一つ目！二つ目？三つ目').sentences,
    ['一つ目！', '二つ目？']);
});

test('occasional humming uses short original/traditional tunes, idle only', () => {
  assert.ok(HUM_TUNES.length >= 4);
  for (const tune of HUM_TUNES) {
    assert.ok(tune.length >= 8 && tune.length <= 16);
    for (const [midi, beats] of tune) {
      assert.ok(midi === 0 || (midi >= 69 && midi <= 84));
      assert.ok(beats > 0 && beats <= 2);
    }
  }
  const plan = humPlan(() => 0.5);
  assert.ok(plan.totalMs > 1200 && plan.totalMs < 6000);
  assert.ok(plan.notes.length >= 4 && plan.notes.length <= 8);
  assert.ok(plan.notes.every((n) => n.freq === 0
    || (n.freq > 300 && n.freq < 1200)));
  assert.equal(plan.notes[0].atMs, 0);
  // Sleep hours, calls, hidden pages and offline stay silent.
  const base = { hour: 22, state: 'idle', hidden: false, reduced: false };
  assert.equal(shouldHum(base), true);
  assert.equal(shouldHum({ ...base, hour: 13 }), false);
  assert.equal(shouldHum({ ...base, state: 'speaking' }), false);
  assert.equal(shouldHum({ ...base, state: 'listening' }), false);
  assert.equal(shouldHum({ ...base, state: 'offline' }), false);
  assert.equal(shouldHum({ ...base, hidden: true }), false);
  assert.equal(shouldHum({ ...base, reduced: true }), false);
  assert.equal(shouldHum({ ...base, present: false }), false);
  // Wiring: irregular timer, mic-gate notice, stop on call.
  assert.match(felisJs, /function humTick\(\)/);
  assert.match(felisJs, /type: 'speaking', active: true/);
  assert.match(felisJs, /if \(conversationState !== 'idle'\) stopHum\(\)/);
});

test('cute ear/tail sounds are throttled and idle-only', () => {
  const base = { hour: 22, state: 'idle', hidden: false,
    reduced: false, lastAt: 0, now: 100_000 };
  assert.equal(shouldCuteSound(base), true);
  assert.equal(shouldCuteSound({ ...base, now: 10_000 }), false);
  assert.equal(shouldCuteSound({ ...base, hour: 13 }), false);
  assert.equal(shouldCuteSound({ ...base, state: 'speaking' }), false);
  assert.match(felisJs, /function cuteSound\(kind\)/);
  assert.match(felisJs, /cuteSound\('tail'\)/);
  assert.match(felisJs, /type: 'env'/);
});

test('local ASR gate: only three-plus characters are sent', () => {
  assert.equal(utteranceToSend(''), null);
  assert.equal(utteranceToSend('うん'), null);
  assert.equal(utteranceToSend('はい。'), null);
  assert.equal(utteranceToSend('Help'), null);
  assert.equal(utteranceToSend('ただいま'), 'ただいま');
  assert.equal(utteranceToSend(' 今日は暑いね。 '), '今日は暑いね。');
  assert.equal(utteranceToSend(null), null);
});

test('voice: chibi synthesized only, fixed and unchangeable', () => {
  assert.equal(FELIS_VOICE_CHOICES.length, 1);
  assert.equal(FELIS_VOICE_CHOICES[0].id, 'chibi');
  assert.match(FELIS_VOICE_CHOICES[0].label, /chibi・アミ2スタイル/);
  // Any stored legacy choice maps back to chibi.
  for (const c of 'abcdefghij') {
    assert.equal(normalizeVoiceChoice(`felis-${c}`), 'chibi');
  }
  assert.equal(normalizeVoiceChoice(null), 'chibi');
  // Settings show the fixed voice; no select/toggle to change it,
  // and no gaming-PC synthesis relay in the panel.
  assert.match(html, /id="voiceChoiceFixed"/);
  assert.doesNotMatch(html, /voiceChoiceSelect|liveVoiceToggle/);
  assert.doesNotMatch(html, /felis-[a-j](?![a-z])/);
  assert.doesNotMatch(felisJs, /irodori/i);
  assert.doesNotMatch(felisJs, /type: 'tts'/);
  assert.doesNotMatch(felisJs, /felisVoiceChoice|felisLiveVoice/);
});
