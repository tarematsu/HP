import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const audit = readFileSync(new URL('../../scripts/audit-pages-live.mjs', import.meta.url), 'utf8');
const compactAudit = readFileSync(new URL('../../scripts/audit-pages-mobile-compact.mjs', import.meta.url), 'utf8');

// Route/viewport coverage itself is exercised by running the audit; here we
// only pin that retired routes stay out and data-quality checks stay in.
test('production browser audit excludes retired routes', () => {
  for (const source of [audit, compactAudit]) {
    assert.doesNotMatch(source, /name: 'first-week'|path: '\/#first-week'/);
    assert.doesNotMatch(source, /name: 'weekly'|name: 'monthly'/);
    assert.doesNotMatch(source, /path: '\/#weekly'|path: '\/#monthly'/);
  }
  assert.doesNotMatch(audit, /path: '\/#unofficial'/);
});

test('production browser audit checks rendered data quality', () => {
  assert.match(audit, /malformedTokens/);
  for (const token of ['NaN', 'undefined', 'Invalid Date']) {
    assert.match(audit, new RegExp(`'${token}'`));
  }
  assert.match(audit, /horizontalOverflow/);
  assert.match(audit, /clippedWithoutScroll\) > 0/);
  assert.match(compactAudit, /clippedTabs > 0 && !layout\.navigationScrollable/);
});

test('full-page screenshots reveal content-visibility sections before capture', () => {
  assert.ok(audit.indexOf('await revealLazyContent(page)') < audit.indexOf('page.screenshot'));
});
