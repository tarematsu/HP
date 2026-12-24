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
  base: '/felis/chibi/chibi-tts-felis-ami-int4.gguf?v=2',
  love: '/felis/chibi/chibi-tts-felis-ami-love-int4.gguf?v=2',
};
const speakerPromises = {};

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
    const { audio, sampleRate } = voice.speak(text, {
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
