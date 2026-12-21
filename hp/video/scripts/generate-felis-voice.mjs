#!/usr/bin/env node
// Generate Felis voice clips with Irodori-TTS, ahead of time.
//
// The model (Aratako/Irodori-TTS-v5-Small, ~1.19B params)
// never runs on the Surface Go or in the Worker: run an
// Irodori-TTS-Server on a capable machine, generate the fixed
// phrase bank once, and commit the small Opus clips as static
// assets under public/felis/voice-irodori/. The panel's
// settings gear then switches between this bank and the
// chibi-tts bank (public/felis/voice/) live; until these
// clips exist, selecting irodori falls back to chibi per
// line. Playback is local, with no runtime inference cost
// and no D1 reads/writes.
//
//   git clone https://github.com/Aratako/Irodori-TTS-Server
//   cd Irodori-TTS-Server && uv sync --extra cu128  # or cpu
//   uv run --no-sync python -m irodori_openai_tts --port 8088
//   node hp/video/scripts/generate-felis-voice.mjs
//
// Env: IRODORI_TTS_URL (default http://127.0.0.1:8088),
//      IRODORI_SEED (default 20261221, fixed so every phrase
//      keeps the same designed voice).

import { mkdir, writeFile } from 'node:fs/promises';
import { FELIS_PHRASES } from '../public/felis.js';

const base = (process.env.IRODORI_TTS_URL ?? 'http://127.0.0.1:8088')
  .replace(/\/$/, '');
const seed = Number(process.env.IRODORI_SEED ?? 20261221);
const outDir = new URL('../public/felis/voice-irodori/', import.meta.url);

// Voice design for Felis: a bright young lady with a slightly
// ojou-sama lilt, speaking casually to someone she lives with.
const VOICE_CAPTION =
  '明るく可愛らしい若い女性の声。少しお嬢様らしい上品さがあり、' +
  '親しい相手にタメ口で話しかけるような距離の近さ。';
const STYLE_CAPTION = '穏やかで優しく、自然な会話の話し方。';

await mkdir(outDir, { recursive: true });
const only = process.argv.slice(2);
const phrases = only.length
  ? FELIS_PHRASES.filter((p) => only.includes(p.id))
  : FELIS_PHRASES;
if (!phrases.length) {
  console.error(`no matching phrases: ${only.join(', ')}`);
  process.exit(1);
}

for (const phrase of phrases) {
  const response = await fetch(`${base}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'irodori-tts',
      input: phrase.text,
      voice: 'none',
      response_format: 'opus',
      irodori: {
        voice_caption: VOICE_CAPTION,
        style_caption: STYLE_CAPTION,
        seed,
      },
    }),
  });
  if (!response.ok) {
    console.error(`${phrase.id}: HTTP ${response.status} ${await response.text()}`);
    process.exit(1);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(new URL(`${phrase.id}.opus`, outDir), bytes);
  console.log(`${phrase.id}.opus ${bytes.length} bytes  ${phrase.text}`);
}
console.log(`done: ${phrases.length} clips -> hp/video/public/felis/voice-irodori/`);
