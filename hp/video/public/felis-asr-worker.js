// Local chibi-asr (2026-12-23): the panel microphone is
// recognized on-device in this Worker (chibi-runtime WASM,
// self-hosted int4 model, browser-cached after first load).
// Only finished utterances leave the worker; felis.js sends
// the ones with at least three characters to the bridge as
// a text message. Silence and noise cost nothing and no
// audio ever leaves the tablet.
import { load } from './felis/chibi-runtime/js/asr.mjs';

let listenerPromise = null;

function listener() {
  listenerPromise ??= (async () => {
    const response = await fetch('/felis/chibi/chibi-asr-int4.gguf');
    if (!response.ok) throw new Error(`model fetch ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const recognizer = await load(bytes);
    return { recognizer, ear: recognizer.listen() };
  })();
  listenerPromise.catch(() => { listenerPromise = null; });
  return listenerPromise;
}

self.addEventListener('message', async (event) => {
  const { type, samples } = event.data ?? {};
  try {
    const state = await listener();
    if (type === 'reset') {
      // She is speaking: drop whatever was heard of her own
      // voice and start a clean utterance.
      try { state.ear.finish(); } catch { /* already done */ }
      try { state.ear.free(); } catch { /* already freed */ }
      state.ear = state.recognizer.listen();
      return;
    }
    if (type !== 'audio' || !samples?.length) return;
    const heard = JSON.parse(state.ear.push(samples));
    for (const utterance of heard.utterances ?? []) {
      if (utterance.text) {
        self.postMessage({ type: 'utterance', text: utterance.text });
      }
    }
    self.postMessage({ type: 'partial', text: heard.partial ?? '' });
  } catch (error) {
    self.postMessage({
      type: 'error', error: String(error?.message ?? error),
    });
  }
});

// Warm the model as soon as the worker starts so the first
// utterance is not stuck behind an 18MB download.
listener()
  .then(() => self.postMessage({ type: 'ready' }))
  .catch((error) => self.postMessage({
    type: 'error', error: String(error?.message ?? error),
  }));
