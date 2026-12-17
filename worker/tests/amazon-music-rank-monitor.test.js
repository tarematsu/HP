import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AMAZON_MUSIC_TOP_STATE_KEY,
  monitorAmazonTop500,
} from '../src/amazon-music-rank-monitor.js';
import { amazonFetch, top500Pages } from './helpers/amazon-music-fixtures.js';
import { FakeR2 } from './helpers/fake-r2.js';

class FakeDb {
  constructor() {
    this.runs = [];
  }

  prepare(sql) {
    const db = this;
    return {
      bindings: [],
      bind(...values) {
        this.bindings = values;
        return this;
      },
      async run() {
        db.runs.push({ sql, bindings: this.bindings });
        return { success: true };
      },
    };
  }
}

test('hourly top-500 monitor detects a ranking update even when no Sakamichi track is involved', async () => {
  const r2 = new FakeR2();
  const db = new FakeDb();
  const env = { PAGES_RESPONSE_R2: r2, MINUTE_DB: db };

  const initial = await monitorAmazonTop500(env, 1000, amazonFetch(top500Pages()));
  assert.equal(initial.initialized, true);
  assert.equal(initial.updated, false);
  assert.equal(initial.scanned_tracks, 500);
  assert.equal(db.runs.length, 0);

  const changed = await monitorAmazonTop500(env, 2000, amazonFetch(top500Pages({ swap: true })));
  assert.equal(changed.updated, true);
  assert.equal(changed.changed_positions, 2);
  assert.equal(db.runs.length, 1);
  assert.match(db.runs[0].sql, /amazon_music_chart_change_events/);

  const state = JSON.parse(r2.values.get(AMAZON_MUSIC_TOP_STATE_KEY));
  assert.equal(state.tracks.length, 500);
  assert.deepEqual(Object.keys(state.tracks[0]).sort(), ['amazon_music_id', 'rank']);
});

