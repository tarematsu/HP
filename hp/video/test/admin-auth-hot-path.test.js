import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/entry-core.js', import.meta.url), 'utf8');

test('admin authentication avoids repeated string and cookie-array allocation', () => {
  assert.match(source, /let cachedBearerAuthorization = '';/);
  assert.match(source, /source !== cachedAdminTokenSource/);
  assert.match(source, /ADMIN_TOKEN_COOKIE_PREFIX/);
  assert.match(source, /header\.indexOf\(';',/);
  assert.doesNotMatch(source, /header\.split\(';'/);
  assert.doesNotMatch(source, /`Bearer \$\{token\}`/);
});

test('admin token verification does not touch D1', async () => {
  const client = await readFile(
    new URL('../public/admin-token.js', import.meta.url), 'utf8');
  assert.match(client, /fetchWithTimeout\('\/api\/admin\/verify'/);
  assert.doesNotMatch(client, /status\/exclusions/);
  const verifyRoute = source.indexOf("pathname === '/api/admin/verify'");
  assert.ok(verifyRoute >= 0);
  const routeBlock = source.slice(verifyRoute, verifyRoute + 400);
  assert.match(routeBlock, /authorized\(request, env\)/);
  assert.doesNotMatch(routeBlock, /env\.DB|readPlayback/);
});
