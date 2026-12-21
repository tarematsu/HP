#!/usr/bin/env node
// Generate Felis voice clips with chibi-tts, ahead of time.
//
// chibi-tts + chibi-yomi (simulacra-inc, Apache-2.0) run as
// WebAssembly in Node via the chibi-runtime npm package, so
// the fixed phrase bank can be synthesized on any machine in
// seconds -- no GPU, no TTS server. The panel itself only
// plays the committed Opus clips (22 phrases, ~200KB total);
// no model, WASM, or extra fetch reaches the Surface Go, and
// the strict CSP needs no exception for Hugging Face.
//
//   cd hp/video && npm install --no-save chibi-runtime
//   node scripts/generate-felis-voice-chibi.mjs [phrase-id...]
//
// Requires ffmpeg (libopus) on PATH. Voice is "mio", the
// female of the two bundled voices. The designed
// Irodori-TTS voice lives in its own bank
// (scripts/generate-felis-voice.mjs ->
// public/felis/voice-irodori/); the panel settings switch
// between the two banks live.

import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FELIS_PHRASES } from '../public/felis.js';

const run = promisify(execFile);
const outDir = new URL('../public/felis/voice/', import.meta.url);

let load;
try {
  ({ load } = await import('chibi-runtime/tts'));
} catch {
  console.error('chibi-runtime not found: cd hp/video && npm install --no-save chibi-runtime');
  process.exit(1);
}

const only = process.argv.slice(2);
const phrases = only.length
  ? FELIS_PHRASES.filter((p) => only.includes(p.id))
  : FELIS_PHRASES;
if (!phrases.length) {
  console.error(`no matching phrases: ${only.join(', ')}`);
  process.exit(1);
}

function wavBuffer(audio, sampleRate) {
  const buf = Buffer.alloc(44 + audio.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + audio.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(audio.length * 2, 40);
  audio.forEach((v, i) => {
    const clamped = Math.max(-1, Math.min(1, v));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  });
  return buf;
}

await mkdir(outDir, { recursive: true });
const speaker = await load('chibi-tts');
let totalBytes = 0;
for (const phrase of phrases) {
  const { audio, sampleRate } = speaker.speak(phrase.text, { voice: 'mio' });
  const wavPath = join(tmpdir(), `felis-${phrase.id}.wav`);
  const opusPath = new URL(`${phrase.id}.opus`, outDir).pathname;
  await writeFile(wavPath, wavBuffer(audio, sampleRate));
  await run('ffmpeg', [
    '-y', '-v', 'error', '-i', wavPath,
    '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip',
    opusPath,
  ]);
  const { stat } = await import('node:fs/promises');
  const { size } = await stat(opusPath);
  totalBytes += size;
  console.log(`${phrase.id}.opus ${size} bytes  ${phrase.text}`);
}
console.log(`done: ${phrases.length} clips, ${totalBytes} bytes -> hp/video/public/felis/voice/`);
