import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('native monitor uploads hourly and on error, dashboard screenshot only', () => {
  const app = read('hp/native/src/app.cpp');
  const commands = read('hp/native/src/app_commands.cpp');
  assert.match(app, /3'600'000/);
  assert.match(app, /SendNativeMonitorAsync\(first \? "startup" : "hourly"\)/);
  assert.match(app, /SendNativeMonitorAsync\("error"\)/);
  // Privacy: screenshot only on the main (dashboard) tab.
  assert.match(commands, /includeScreenshot = selectedTab_ == WorkspaceTab::Main/);
  assert.match(read('hp/native/src/native_monitor.cpp'), /1280/);
  assert.match(read('hp/cloud/src/native_monitor.ts'), /native-monitor\/\$\{deviceId\}\/latest\.json/);
});

test('forced update floor with persisted loop prevention', () => {
  const update = read('hp/native/src/app_update.cpp');
  assert.match(update, /minimumVersion/);
  assert.match(update, /attempts >= 3/);
  assert.match(update, /forced-update-state\.txt/);
  // Always-latest: the manifest release itself is the forced-update floor;
  // a stored floor may only raise it, never pin below the latest release.
  const proxy = read('hp/cloud/src/update_proxy.ts');
  assert.match(proxy, /manifest\.minimumVersion = manifest\.version/);
  assert.match(proxy, /minimumVersion > manifest\.minimumVersion/);
  // Rollback stays in the updater backup-restore path.
  assert.match(read('hp/native/src/updater_entry.cpp'), /RestoreBackupChecked/);
});
