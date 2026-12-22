// Realtime chibi-tts (Felis voice, add-voice from the G
// reference) in a Web Worker: chibi-runtime WASM reads the
// text with chibi-yomi and synthesizes 24kHz audio locally.
// Models are self-hosted under /felis/chibi/ and fetched
// once, lazily, when the live engine is first used; the
// browser cache keeps them after that. Nothing is sent to
// a server, so this also works with the gaming PC off --
// the fixed-phrase clips remain the fallback in felis.js.
import { load } from './felis/chibi-runtime/js/tts.mjs';

let speakerPromise = null;

function speaker() {
  speakerPromise ??= (async () => {
    const response = await fetch('/felis/chibi/chibi-tts-felis-int4.gguf');
    if (!response.ok) throw new Error(`model fetch ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return load(bytes, { base: '/felis/chibi/models' });
  })();
  speakerPromise.catch(() => { speakerPromise = null; });
  return speakerPromise;
}

self.addEventListener('message', async (event) => {
  const { id, text } = event.data ?? {};
  const started = performance.now();
  try {
    const voice = await speaker();
    const loadMs = performance.now() - started;
    const synthStarted = performance.now();
    const { audio, sampleRate } = voice.speak(text,
      { voice: 'felis', speed: 1.15 });
    self.postMessage(
      { id, ok: true, audio, sampleRate, loadMs, synthMs: performance.now() - synthStarted },
      [audio.buffer]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message ?? error) });
  }
});
