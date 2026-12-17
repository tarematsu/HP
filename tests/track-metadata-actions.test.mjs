import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const workflow = readFileSync(new URL('.github/workflows/run-track-metadata-repair.yml', root), 'utf8');
const script = readFileSync(new URL('worker/scripts/repair-track-metadata-actions.mjs', root), 'utf8');
const committed = readFileSync(new URL('worker/src/committed-metadata-enrichment.js', root), 'utf8');

test('track metadata backlog repair is a bounded safety net, not chained off other workflows', () => {
  assert.doesNotMatch(workflow, /workflow_run:/);
  assert.match(workflow, /cancel-in-progress: true/);
  assert.match(workflow, /TRACK_METADATA_ACTIONS_LIMIT:/);
});

test('Actions repair reads bounded candidate windows instead of grouping occurrence history', () => {
  assert.match(script, /candidateScanLimit = Math\.min\(2_000, Math\.max\(candidateLimit, candidateLimit \* 4\)\)/);
  assert.doesNotMatch(script, /FROM sh_queue_items[\s\S]*GROUP BY spotify_id/);
});

test('Actions repair treats missing artwork as incomplete and retries it promptly', () => {
  assert.match(script, /return presentationComplete\(row\) && Boolean\(text\(row\?\.thumbnail_url\)\)/);
  assert.match(script, /PRESENTATION_RETRY_MS = 15 \* 60_000/);
});

test('Worker playback repair no longer imports the removed sync pipeline', () => {
  assert.doesNotMatch(committed, /buddies-facts-sync\.js/);
});
