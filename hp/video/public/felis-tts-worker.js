// Realtime chibi-tts (Felis voice, add-voice from the G
// reference) in a Web Worker: chibi-runtime WASM reads the
// text with chibi-yomi and synthesizes 24kHz audio locally.
// Models are self-hosted under /felis/chibi/ and fetched
// once, lazily, when the live engine is first used; the
// browser cache keeps them after that. Nothing is sent to
// a server, so this also works with the gaming PC off --
// the fixed-phrase clips remain the fallback in felis.js.
import { load } from './felis/chibi-runtime/js/tts.mjs';

// Two styles trained 2026-12-24 from a Style-BertVITS2
// Koharune Ami teacher (amitaro): base for everyday talk,
// love (stronger sasayaki) for shy/whisper lines.
const MODEL_FILES = {
  // Sakura's chibi-tts is Felis's reading voice now
  // (2026-12-28 user request), both styles.
  base: '/felis/chibi/chibi-tts-sakura-int4.gguf?v=1',
  love: '/felis/chibi/chibi-tts-sakura-int4.gguf?v=1',
};
const speakerPromises = {};
// Comma pause halved (2026-12-26 user request): a 、
// gap measured ~0.28-0.42s; synthesize per comma
// segment and trim the join to half a beat. Period
// pauses are left as synthesized.
const COMMA_PAUSE_MS = 160;
function speakWithCommaPause(voice, text, opts) {
  const raw = text.match(/[^、]*、|[^、]+$/g) ?? [text];
  const segments = [];
  for (const seg of raw) {
    if (!seg.replace(/[、\s]/g, '') && segments.length) {
      segments[segments.length - 1] += seg;
    } else if (seg.trim()) segments.push(seg);
  }
  if (segments.length < 2) return voice.speak(text, opts);
  const parts = [];
  let sampleRate = 24000;
  segments.forEach((seg, i) => {
    const out = voice.speak(seg, opts);
    sampleRate = out.sampleRate;
    let audio = out.audio;
    const loud = (s) => Math.abs(s) >= 0.01;
    if (i > 0) {  // drop leading silence; pause is kept
      let start = 0;  // on the previous segment's tail
      while (start < audio.length && !loud(audio[start])) start++;
      audio = audio.slice(Math.max(0, start - 240));
    }
    if (i < segments.length - 1) {
      let end = audio.length;
      while (end > 0 && !loud(audio[end - 1])) end--;
      const keep = Math.min(audio.length,
        end + Math.round(sampleRate * COMMA_PAUSE_MS / 1000));
      audio = audio.slice(0, keep);
    }
    parts.push(audio);
  });
  const audio = new Float32Array(
    parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) { audio.set(part, offset); offset += part.length; }
  return { audio, sampleRate };
}


function speaker(style = 'base') {
  const key = MODEL_FILES[style] ? style : 'base';
  speakerPromises[key] ??= (async () => {
    const response = await fetch(MODEL_FILES[key]);
    if (!response.ok) throw new Error(`model fetch ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return load(bytes, { base: '/felis/chibi/models' });
  })();
  speakerPromises[key].catch(() => { speakerPromises[key] = null; });
  return speakerPromises[key];
}

// Emotion prosody (2026-12-23): chibi-tts has no emotion
// parameter, but speed / pitchShift (log ratio) /
// pitchRange (intonation width) shape the tone. Clamp to
// ranges that stay intelligible and recognizably her.
const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

self.addEventListener('message', async (event) => {
  const { id, text, tone } = event.data ?? {};
  if (event.data?.type === 'warm') {
    // Load the model ahead of the first sentence.
    speaker('base').catch(() => {});
    speaker('love').catch(() => {});
    return;
  }
  const started = performance.now();
  try {
    const voice = await speaker(tone?.style);
    const loadMs = performance.now() - started;
    const synthStarted = performance.now();
    const { audio, sampleRate } = speakWithCommaPause(voice, text, {
      voice: 'felis',
      speed: clamp(tone?.speed, 0.8, 1.8, 1.0),
      pitchShift: clamp(tone?.pitchShift, -0.5, 0.5, 0),
      pitchRange: clamp(tone?.pitchRange, 0.55, 1.5, 1),
    });
    self.postMessage(
      { id, ok: true, audio, sampleRate, loadMs, synthMs: performance.now() - synthStarted },
      [audio.buffer]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message ?? error) });
  }
});
