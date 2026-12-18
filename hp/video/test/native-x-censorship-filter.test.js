import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const raw = readFileSync(
  new URL('../../native/src/renderer_panels/media_x_following_like.inc', import.meta.url),
  'utf8',
);
const source = [...raw.matchAll(/LR"JS\(([\s\S]*?)\)JS"/g)]
  .map(([, chunk]) => chunk).join('');

const defaultsMatch = source.match(
  /const defaultCensorshipWords = \[([\s\S]*?)\n  \];/,
);
assert.ok(defaultsMatch, 'default censorship vocabulary exists');
const defaults = runInNewContext('([' + defaultsMatch[1] + '])');

const helperStart = source.indexOf('  const normalizeCensorshipText =');
const helperEnd = source.indexOf('  try {', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart);
const helpers = runInNewContext(
  '(() => { const censorshipWords = new Set(defaults); ' +
  source.slice(helperStart, helperEnd) +
  ' return { normalizeCensorshipText, matchesCensorshipWords }; })()',
  { defaults },
);

test('default vocabulary covers general abuse and Japanese idol-fandom attacks', () => {
  for (const word of ['死ね', 'きもい', 'ブス', '劣化', '音痴', 'ダンス下手',
    'ゴリ押し', 'ミーグリ爆死', '卒業しろ', '運営無能', '彼氏バレ']) {
    assert.ok(defaults.includes(word), 'missing default term: ' + word);
  }
  assert.ok(defaults.length >= 90, 'default list should be broad enough to be useful');
});

test('default vocabulary covers Hinatazaka46 and Nogizaka46 terms and members', () => {
  for (const word of ['日向坂46', 'ひなた坂', 'けやき坂46', '乃木坂46', '乃木坂工事中',
    '小坂菜緒', '金村美玖', '正源司陽子', '齊藤京子', '佐々木久美',
    '賀喜遥香', '井上和', '菅原咲月', '白石麻衣', '齋藤飛鳥', '久保史緒里']) {
    assert.ok(defaults.includes(word), 'missing default term: ' + word);
  }
  assert.equal(new Set(defaults).size, defaults.length, 'no duplicate defaults');
  assert.equal(helpers.matchesCensorshipWords('日向坂46の新曲'), true);
  assert.equal(helpers.matchesCensorshipWords('乃木坂46時間TV'), true);
  assert.equal(helpers.matchesCensorshipWords('今日の坂道は急だ'), false);
});

test('saved vocabulary merges new defaults once per defaults version', () => {
  assert.match(source, /homepanel:x-censorship-defaults-version/);
  assert.match(source, /censorshipDefaultsVersion = 2/);
  assert.match(source,
    /for \(const word of defaultCensorshipWords\) censorshipWords\.add\(word\)/);
});

test('censorship matching normalizes Japanese width, Latin case, and whitespace', () => {
  assert.equal(helpers.matchesCensorshipWords('このメンバー、ﾌﾞｽだな'), true);
  assert.equal(helpers.matchesCensorshipWords('THIS IS FUCKING STUPID'), true);
  assert.equal(helpers.matchesCensorshipWords('歌 が 下 手'), true);
  assert.equal(helpers.matchesCensorshipWords('今日のライブ最高だった'), false);
});

test('censorship settings persist as editable localStorage vocabulary', () => {
  assert.match(source, /homepanel:x-censorship-words:v1/);
  assert.match(source, /検閲設定/);
  assert.match(source, /保存・再判定/);
  assert.match(source, /初期設定に戻す/);
  assert.match(source, /slice\(0, 500\)/);
});

test('censored posts are hidden and independently blocked at the final like guard', () => {
  assert.match(source, /const isCensored = article =>/);
  assert.match(source, /data-homepanel-x-censored/);
  assert.match(source, /const hidden = filtered \|\| authorFiltered \|\| censored/);
  assert.match(source, /isCensored\(freshArticle\) \|\| !isOrganic\(freshArticle\)/);
  assert.match(source, /scanTimeline\(timelineArticles\(\)\)/);
});

const nativeHost = readFileSync(
  new URL('../../native/src/renderer_panels/media_host.inc', import.meta.url), 'utf8',
);
const nativeWrapper = readFileSync(
  new URL('../../native/src/renderer_panels/media_section.inc', import.meta.url), 'utf8',
);

test('native host injects the separate X runtime with bounded C++ string literals', () => {
  const parts = [...raw.matchAll(/LR"JS\(([\s\S]*?)\)JS"/g)]
    .map(([, part]) => part);
  assert.equal(parts.length, 6);
  // MSVC caps a wide string literal at 16380 bytes = 8190 wchar_t
  // (error C2026); part.length counts characters, so bound it by 8190.
  assert.ok(parts.every(part => part.length < 8190));
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart1/);
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart2/);
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart3/);
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart4/);
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart5/);
  assert.match(raw, /kNativeMediaXFollowingLikeScriptPart6/);
  assert.match(nativeHost, /AddScriptToExecuteOnDocumentCreated\([\s\S]*kNativeMediaXFollowingLikeScript\.c_str\(\)/);
  assert.match(nativeWrapper, /script == kNativeMediaXFollowingLikeScript\.c_str\(\)/);
});
