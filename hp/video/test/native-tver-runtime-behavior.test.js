import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const native = readFileSync(new URL(
  '../../native/src/renderer_panels/media_tver_control_recovery.inc', import.meta.url), 'utf8');
const script = native.match(/LR"JS\(([\s\S]*?)\)JS"\s*$/)?.[1]
  ?.replaceAll(')JS" LR"JS(', '');
assert.ok(script, 'extract the JavaScript executed by the TVer WebView');

function playerScenario(duration, controls = [], portalOptions = [], dialogs = [], poster = null) {
  let clock = 1000;
  const messages = [];
  const stored = new Map();
  let handlers = new Map();
  let playerQueries = 0;
  let dialogQueries = 0;
  const player = { querySelectorAll: () => { playerQueries++; return controls; } };
  let video = {
    isConnected: true, disabled: false, currentSrc: 'program-or-ad',
    duration, currentTime: 0, playbackRate: 1.75, defaultPlaybackRate: 1,
    muted: false, volume: 1, paused: false, ended: false, readyState: 4,
    closest: () => player, parentElement: player,
    getAttribute: () => null,
    getBoundingClientRect: () => ({
      left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360,
    }),
    addEventListener: (name, callback) => handlers.set(name, callback),
  };
  const document = {
    getElementById: id => id === 'episode-play' ? poster : null,
    querySelectorAll: selector => selector === 'video' ? [video]
      : selector === '[role="dialog"]' ? (dialogQueries++, dialogs)
      : selector === 'button[type="submit"][form]' ? submitButtons
      : selector.includes('[role="menu"]') ? portalOptions : [],
    addEventListener: () => {}, elementFromPoint: () => portalOptions[0] || controls[0] || null,
    fullscreenElement: null,
  };
  const submitButtons = [];
  const window = { chrome: { webview: { postMessage: value => messages.push(value) } } };
  const context = vm.createContext({
    window, document, localStorage: {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
    HTMLInputElement: class { set value(value) { this._value = value; } get value() { return this._value || ''; } },
    Event: class { constructor(type, options) { this.type = type; this.bubbles = options.bubbles; } },
    location: {
      hostname: 'tver.jp', pathname: '/episodes/test',
      href: 'https://tver.jp/episodes/test', origin: 'https://tver.jp',
    },
    history: { pushState() {}, replaceState() {} },
    Date: class extends Date { static now() { return clock; } },
    getComputedStyle: element => ({
      display: element.hidden ? 'none' : 'block',
      visibility: 'visible', opacity: element.opacity ?? '1',
    }),
    MutationObserver: class { observe() {} disconnect() {} },
    AbortController, Element: class {},
    setTimeout: () => 1, clearTimeout: () => {},
    innerWidth: 640, innerHeight: 360,
  });
  return {
    get video() { return video; }, messages, window, stored, submitButtons,
    get playerQueries() { return playerQueries; },
    get dialogQueries() { return dialogQueries; },
    removeDialog: dialog => {
      const index = dialogs.indexOf(dialog);
      if (index !== -1) dialogs.splice(index, 1);
    },
    run: () => vm.runInContext(script, context),
    ended: () => handlers.get('ended')?.({ type: 'ended' }),
    timeupdate: () => handlers.get('timeupdate')?.({ type: 'timeupdate' }),
    advance: ms => { clock += ms; },
    replaceVideo: () => {
      handlers = new Map();
      video = { ...video, currentTime: 0, ended: false };
    },
  };
}

// Fullscreen now requires a named control or the native browser gesture.

test('the episode poster receives a trusted click before fullscreen recovery', () => {
  const poster = {
    isConnected: true, disabled: false, parentElement: null,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 200, top: 100, width: 100, height: 50 }),
  };
  const scene = playerScenario(1800, [], [], [], poster);
  assert.deepEqual(Array.from(scene.run()), [250, 125]);
  // Poster visible means not playing yet: media-init (which disarms the
  // native startup watchdog) must not fire before actual playback, but
  // startup progress extends the watchdog inactivity window.
  assert.deepEqual(scene.messages, ['homepanel:tver-startup-progress']);
  scene.advance(1000);
  assert.equal(scene.run(), 'recovery');
  assert.equal(scene.messages.length, 1);
  scene.advance(1200);
  assert.deepEqual(Array.from(scene.run()), [250, 125]);
});

test('required questionnaire stays visible and playback waits for an answer', () => {
  const form = {
    addEventListener() {}, querySelector: () => null, id: 'questionnaire-test',
  };
  const dialog = {
    querySelector: selector => selector.includes('questionnaire-') ? form : null,
    getAttribute: () => null, textContent: 'アンケート 回答後に再生 閉じる',
  };
  const scene = playerScenario(1800, [], [], [dialog]);
  scene.video.playbackRate = 1;
  const action = scene.run();
  assert.equal(action, 'recovery');
  assert.equal(scene.video.playbackRate, 1);
  // Questionnaire autofill reports startup progress, never media-init.
  assert.deepEqual(scene.messages, ['homepanel:tver-startup-progress']);
  scene.removeDialog(dialog);
  assert.equal(scene.run(), 'recovery');
  assert.equal(scene.video.playbackRate, 1.75);
  assert.equal(scene.messages.filter(value => value === 'homepanel:tver-media-init').length, 1);
  assert.equal(scene.messages.includes('homepanel:tver-fullscreen-key'), true);
});

test('saved questionnaire answers are filled and submitted before player controls', () => {
  const values = new Map();
  const inputs = Object.fromEntries(['birthYear', 'birthMonth', 'postCode']
    .map(name => [name, {
      get value() { return this._value || ''; },
      dispatchEvent: event => values.set(name, event.type),
    }]));
  let selectedGender = '';
  const gender = {
    getAttribute: name => name === 'value' ? '9' : name === 'aria-checked'
      ? String(selectedGender === '9') : null,
    click: () => { selectedGender = '9'; },
    getBoundingClientRect: () => ({ left: 50, top: 50, width: 50, height: 50 }),
  };
  const form = {
    id: 'questionnaire-test', addEventListener() {},
    querySelector: selector => selector.includes('birthYear') ? inputs.birthYear
      : selector.includes('birthMonth') ? inputs.birthMonth
      : selector.includes('postCode') ? inputs.postCode
      : selector.includes('aria-checked') && selectedGender ? gender : null,
    querySelectorAll: () => [gender],
  };
  const submit = {
    getAttribute: name => name === 'form' ? form.id : null,
    disabled: false,
    getBoundingClientRect: () => ({ left: 100, top: 200, width: 100, height: 40 }),
  };
  const dialog = {
    querySelector: () => form, querySelectorAll: () => [submit],
    getAttribute: () => null, textContent: 'アンケート',
  };
  const scene = playerScenario(1800, [], [], [dialog]);
  scene.stored.set('homepanel:tver:questionnaire:v1', JSON.stringify({
    year: '2000', month: '4', postCode: '1050004', genderCode: '9',
  }));
  assert.equal(scene.run(), 'recovery');
  assert.equal(inputs.birthYear.value, '2000');
  assert.equal(inputs.birthMonth.value, '4');
  assert.equal(inputs.postCode.value, '1050004');
  scene.advance(400);
  assert.deepEqual(Array.from(scene.run()), [75, 75]);
  gender.click(); // The host dispatches the returned trusted click.
  scene.advance(400);
  assert.equal(selectedGender, '9');
  assert.deepEqual(Array.from(scene.run()), [150, 220]);
  scene.removeDialog(dialog);
  assert.equal(scene.run(), 'recovery');
  assert.equal(scene.messages.includes('homepanel:tver-fullscreen-key'), true);
});

test('a manually submitted questionnaire supplies future automatic answers', () => {
  let onSubmit;
  const fields = { birthYear: '2000', birthMonth: '4', postCode: '1050004' };
  const form = {
    id: 'questionnaire-test',
    addEventListener: (name, callback) => { if (name === 'submit') onSubmit = callback; },
    querySelector: selector => selector.includes('aria-checked')
      ? { getAttribute: () => '9' }
      : Object.entries(fields).find(([name]) => selector.includes(name))
        ? { value: Object.entries(fields).find(([name]) => selector.includes(name))[1] }
        : null,
  };
  const scene = playerScenario(1800, [], [], [{
    querySelector: () => form, getAttribute: () => null, textContent: 'アンケート',
  }]);
  scene.run();
  onSubmit();
  assert.deepEqual(JSON.parse(scene.stored.get('homepanel:tver:questionnaire:v1')), {
    year: '2000', month: '4', postCode: '1050004', genderCode: '9',
  });
});

test('a short pre-roll with inherited 1.75x cannot advance the episode', () => {
  const scene = playerScenario(8);
  scene.run();
  scene.video.currentTime = 8;
  scene.video.ended = true;
  scene.ended();
  scene.run();
  assert.equal(scene.messages.includes('homepanel:tver-ended'), false);
});

test('a hidden ad skip control cannot suppress program setup or receive a click', () => {
  const skip = {
    isConnected: true, disabled: false, hidden: true,
    getAttribute: name => name === 'aria-label' ? '広告をスキップ' : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 30 }),
  };
  const scene = playerScenario(1800, [skip]);
  scene.video.playbackRate = 1;
  const action = scene.run();
  assert.equal(scene.video.playbackRate, 1.75);
  assert.equal(action, 'recovery');
  assert.equal(scene.messages.includes('homepanel:tver-fullscreen-key'), true);
});

test('an ad skip control inside a transparent parent is not an active ad', () => {
  const skip = {
    isConnected: true, disabled: false,
    parentElement: { opacity: '0', parentElement: null, getAttribute: () => null },
    getAttribute: name => name === 'aria-label' ? '広告をスキップ' : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 80, height: 30 }),
  };
  const scene = playerScenario(1800, [skip]);
  scene.video.playbackRate = 1;
  scene.run();
  assert.equal(scene.video.playbackRate, 1.75);
});

test('program speed applies while unavailable fullscreen controls trigger native retries', () => {
  const scene = playerScenario(1800);
  scene.video.playbackRate = 1;
  assert.equal(scene.run(), 'recovery');
  assert.equal(scene.video.playbackRate, 1.75);
  const requests = () => scene.messages.filter(
    value => value === 'homepanel:tver-fullscreen-key').length;
  assert.equal(requests(), 1);
  scene.advance(5000);
  assert.equal(scene.run(), 'recovery');
  assert.equal(requests(), 2);
  assert.equal(scene.window.__homePanelTverRuntime.qualityApplied, false);
});

test('a long program cannot advance after ten seconds or a source replacement', () => {
  const scene = playerScenario(120);
  scene.run();
  scene.video.currentTime = 2;
  scene.advance(2000);
  scene.run();
  scene.video.currentTime = 120;
  scene.advance(6000);
  scene.ended();
  scene.run();
  assert.equal(scene.messages.includes('homepanel:tver-ended'), false);
  scene.video.currentSrc = 'next-source';
  scene.run();
  assert.equal(scene.window.__homePanelTverRuntime.programEndPending, false);
});

test('a thirty second startup cannot advance an episode after a premature ended event', () => {
  const scene = playerScenario(1800);
  scene.run();
  scene.video.currentTime = 2;
  scene.advance(1000);
  scene.run();
  for (let second = 3; second <= 30; second++) {
    scene.video.currentTime = second;
    scene.advance(1000);
    scene.timeupdate();
  }
  scene.video.currentTime = 1800;
  scene.advance(1000);
  scene.ended();
  scene.run();
  assert.equal(scene.messages.includes('homepanel:tver-ended'), false);
  assert.ok(scene.window.__homePanelTverRuntime.programPlayedSeconds < 60);
});

test('quality menu is retried past four attempts without claiming low quality', () => {
  const properties = new Map();
  const menu = {
    isConnected: true, disabled: false, parentElement: null,
    getAttribute: key => key === 'aria-label' ? '画質' : null,
    removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    contains: element => element === menu,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 40, height: 40 }),
    style: {
      cssText: '',
      getPropertyValue: key => properties.get(key) || '',
      getPropertyPriority: () => '',
      setProperty: (key, value) => properties.set(key, value),
      removeProperty: key => properties.delete(key),
    },
  };
  const scene = playerScenario(1800, [menu]);
  for (let attempt = 0; attempt < 6; attempt++) {
    scene.run();
    scene.advance(2000);
  }
  assert.equal(scene.window.__homePanelTverRuntime.qualityApplied, false);
  assert.ok(scene.window.__homePanelTverRuntime.qualityLastAttemptAt > 9000);
});

test('settings menu finds low quality when TVer portals its options outside the player', () => {
  const makeControl = label => ({
    isConnected: true, disabled: false, parentElement: null,
    getAttribute: name => name === 'aria-label' ? label : null,
    removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    contains: () => false,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 40, height: 40 }),
    style: {
      cssText: '', getPropertyValue: () => '', getPropertyPriority: () => '',
      setProperty() {}, removeProperty() {},
    },
  });
  const settings = makeControl('設定');
  const low = makeControl('低');
  const scene = playerScenario(1800, [settings], [low]);
  assert.equal(Array.isArray(scene.run()), true);
  scene.advance(2000);
  assert.equal(Array.isArray(scene.run()), true);
  assert.equal(scene.window.__homePanelTverRuntime.qualityApplied, false);
  low.getAttribute = name => name === 'aria-label' ? '低'
    : name === 'aria-checked' ? 'true' : null;
  scene.advance(2000);
  scene.run();
  assert.equal(scene.window.__homePanelTverRuntime.qualityApplied, true);
});

test('replacement video with the same source starts fresh program completion state', () => {
  const scene = playerScenario(120);
  scene.run();
  scene.video.currentTime = 2;
  scene.advance(31000);
  scene.run();
  assert.equal(scene.window.__homePanelTverRuntime.programKey, scene.video.currentSrc);
  scene.replaceVideo();
  scene.run();
  assert.equal(scene.window.__homePanelTverRuntime.programKey, '');
  scene.video.currentTime = 120;
  scene.video.ended = true;
  scene.ended();
  scene.run();
  assert.equal(scene.messages.includes('homepanel:tver-ended'), false);
});

test('regular TVer timeupdates reuse recent ad detection without losing played seconds', () => {
  const scene = playerScenario(1800);
  scene.run();
  scene.video.currentTime = 2;
  scene.advance(2000);
  scene.run();
  assert.equal(scene.window.__homePanelTverRuntime.programKey, 'program-or-ad');
  const before = scene.playerQueries;
  for (let i = 0; i < 20; i++) {
    scene.advance(100);
    scene.video.currentTime += 0.1;
    scene.timeupdate();
  }
  assert.ok(scene.playerQueries - before <= 4,
    'twenty timeupdates should run at most two full ad scans');
  assert.ok(scene.window.__homePanelTverRuntime.programPlayedSeconds > 1,
    'normal playback time must still accumulate');
});

test('healthy TVer recovery does not repeatedly write defaultPlaybackRate', () => {
  const scene = playerScenario(1800);
  let defaultRate = 1;
  let writes = 0;
  Object.defineProperty(scene.video, 'defaultPlaybackRate', {
    configurable: true,
    get: () => defaultRate,
    set: value => { writes++; defaultRate = value; },
  });

  scene.run();
  assert.equal(defaultRate, 1.75);
  assert.equal(writes, 1);
  scene.advance(2000);
  scene.run();
  assert.equal(writes, 1, 'steady-state probes must not write the unchanged default');
  defaultRate = 1;
  scene.advance(2000);
  scene.run();
  assert.equal(defaultRate, 1.75);
  assert.equal(writes, 2, 'site resets must still be repaired');
});

test('single TVer media selection bypasses visibility geometry without changing fallback', () => {
  const start = script.indexOf('  const videos = document.querySelectorAll(\'video\');');
  const end = script.indexOf('  let questionnaire = null;', start);
  assert.ok(start >= 0 && end > start);
  const selection = script.slice(start, end);
  const select = videos => {
    let visibilityChecks = 0;
    const chosen = vm.runInNewContext(
      '(() => { ' + selection + '\nreturn video; })()',
      { document: { querySelectorAll: () => videos },
        visible: video => { visibilityChecks++; return video.visible; } },
    );
    return { chosen, visibilityChecks };
  };

  const lone = { id: 1, visible: false };
  assert.equal(select([lone]).chosen, lone);
  assert.equal(select([lone]).visibilityChecks, 0);
  assert.equal(select([]).chosen, null);
  assert.deepEqual(
    { id: select([{ id: 1, visible: false }, { id: 2, visible: true }]).chosen.id },
    { id: 2 },
  );
  assert.equal(select([{ id: 1, visible: false }, { id: 2, visible: false }]).chosen.id, 1);
});

test('TVer recovery ad button scan avoids visibility checks for unrelated controls', () => {
  const start = script.indexOf('    const skipPattern =', script.indexOf('  if (adActive) {'));
  const end = script.indexOf('    if (!fullscreen()) return requestFullscreen();', start);
  assert.ok(start >= 0 && end > start);
  const scan = script.slice(start, end);
  let visibilityChecks = 0;
  const controls = [
    ...Array.from({ length: 100 }, () => ({ label: '再生' })),
    { label: '広告をスキップ' },
  ];
  vm.runInNewContext('(() => { ' + scan + '\nreturn null; })()', {
    controls: () => controls,
    text: item => item.label,
    visible: () => { visibilityChecks++; return true; },
    arm: () => null,
  });
  assert.equal(visibilityChecks, 1);
});


test('normal TVer playback amortizes global questionnaire scans without delaying an active dialog', () => {
  const scene = playerScenario(1800);
  scene.run();
  assert.equal(scene.dialogQueries, 1);
  scene.advance(1000);
  scene.run();
  assert.equal(scene.dialogQueries, 1,
    'healthy playback must avoid a global dialog scan at every progress wake');

  scene.advance(4000);
  scene.run();
  assert.equal(scene.dialogQueries, 2,
    'a periodic fallback still discovers newly opened questionnaires');

  scene.video.paused = true;
  scene.advance(100);
  scene.run();
  assert.equal(scene.dialogQueries, 3,
    'a paused player must check for blocking questionnaires immediately');
});

test('active TVer questionnaire is never throttled while collecting answers', () => {
  const form = { id: 'questionnaire-test', addEventListener() {}, querySelector: () => null };
  const dialog = {
    querySelector: selector => selector.includes('questionnaire-') ? form : null,
    getAttribute: () => null,
    textContent: 'アンケート',
  };
  const scene = playerScenario(1800, [], [], [dialog]);
  assert.equal(scene.run(), 'recovery');
  assert.equal(scene.dialogQueries, 1);
  scene.advance(100);
  scene.run();
  assert.equal(scene.dialogQueries, 2);
  scene.removeDialog(dialog);
  scene.run();
  assert.equal(scene.dialogQueries, 3);
});
