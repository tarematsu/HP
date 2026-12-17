import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';

const repositoryRoot = resolve(import.meta.dirname, '..', '..');
const workerRoot = resolve(repositoryRoot, 'worker');

const workerDefinitions = [
  { name: 'sh-sakurazaka46jp', config: 'worker/wrangler.sakurazaka46jp.jsonc', command: 'deploy:sakurazaka46jp' },
  { name: 'sh-nogizaka46smej', config: 'worker/wrangler.nogizaka46smej.jsonc', command: 'deploy:nogizaka46smej' },
  { name: 'sh-buddies-recovery', config: 'worker/wrangler.buddies-recovery.jsonc', command: 'deploy:buddies-recovery' },
  { name: 'sh-buddies-collector', config: 'worker/wrangler.buddies-collector.jsonc', command: 'deploy:buddies-collector' },
  { name: 'sh-ohisama-collector', config: 'worker/wrangler.ohisama-collector.jsonc', command: 'deploy:ohisama-collector' },
  { name: 'sh-spotify-playcount-collector', config: 'worker/wrangler.spotify-playcount.jsonc', command: 'deploy:spotify-playcount' },
  { name: 'sh-amazon-music-collector', config: 'worker/wrangler.amazon-music.jsonc', command: 'deploy:amazon-music' },
  { name: 'sh-regional-music-collector', config: 'worker/wrangler.regional-music.jsonc', command: 'deploy:regional-music' },
  { name: 'sh-scheduled-collection-jobs', config: 'worker/wrangler.scheduled-collection-jobs.jsonc', command: 'deploy:scheduled-collection-jobs' },
  { name: 'sh-cron-dispatcher', config: 'worker/wrangler.cron-dispatcher.jsonc', command: 'deploy:cron-dispatcher' },
  { name: 'sh-runtime-orchestrator', config: 'worker/wrangler.runtime.jsonc', command: 'deploy:runtime' },
];

const gitConnectedWorkers = new Set(['sh-runtime-orchestrator']);
const recoveryWorker = 'sh-buddies-recovery';
const collectorWorker = 'sh-buddies-collector';
const ohisamaCollectorWorker = 'sh-ohisama-collector';
const spotifyPlaycountWorker = 'sh-spotify-playcount-collector';
const amazonMusicWorker = 'sh-amazon-music-collector';
const regionalMusicWorker = 'sh-regional-music-collector';
const scheduledCollectionJobsWorker = 'sh-scheduled-collection-jobs';
const cronDispatcherWorker = 'sh-cron-dispatcher';
const runtimeWorker = 'sh-runtime-orchestrator';

const deployScriptWorkers = new Map([
  ['worker/scripts/deploy-buddies-recovery.mjs', recoveryWorker],
  ['worker/scripts/deploy-buddies-collector.mjs', collectorWorker],
  ['worker/scripts/deploy-ohisama-collector.mjs', ohisamaCollectorWorker],
  ['worker/scripts/deploy-spotify-playcount.mjs', spotifyPlaycountWorker],
  ['worker/scripts/bootstrap-spotify-read-model.mjs', spotifyPlaycountWorker],
  ['worker/scripts/deploy-amazon-music.mjs', amazonMusicWorker],
  ['worker/scripts/deploy-regional-music.mjs', regionalMusicWorker],
  ['worker/scripts/deploy-scheduled-collection-jobs.mjs', scheduledCollectionJobsWorker],
  ['worker/scripts/history-renderer-revision.mjs', scheduledCollectionJobsWorker],
  ['worker/scripts/deploy-cron-dispatcher.mjs', cronDispatcherWorker],
  ['worker/scripts/deploy-runtime.mjs', runtimeWorker],
  ['worker/scripts/verify-runtime-deployment.mjs', runtimeWorker],
  ['worker/scripts/deploy-sakurazaka46jp.mjs', 'sh-sakurazaka46jp'],
  ['worker/scripts/deploy-nogizaka46smej.mjs', 'sh-nogizaka46smej'],
  // Bootstrap helpers run as part of these Workers' deploy scripts, so a
  // bootstrap-only change must redeploy (and re-bootstrap) its owners
  // instead of falling through to no selection.
  ['worker/scripts/bootstrap-producer-read-model.mjs', [regionalMusicWorker, 'sh-nogizaka46smej']],
  ['worker/scripts/remote-d1-adapter.mjs', [spotifyPlaycountWorker, regionalMusicWorker, 'sh-nogizaka46smej']],
  ['worker/scripts/remote-r2-json-adapter.mjs', [regionalMusicWorker, 'sh-nogizaka46smej']],
  ['worker/scripts/ohisama-legacy-daily-data.mjs', ohisamaCollectorWorker],
]);

const allWorkerDeployScripts = new Set([
  '.github/workflows/deploy-split-pipeline.yml',
  'worker/scripts/cloudflare-build-config.mjs',
  'worker/scripts/cloudflare-queues.mjs',
  'worker/scripts/cloudflare-workers.mjs',
  'worker/scripts/deploy-connected-worker.mjs',
  'worker/scripts/select-worker-deploys.mjs',
  'worker/scripts/wrangler-command.mjs',
  'worker/package.json',
]);

const actionsOnlySources = new Set([
  'worker/src/minute-facts-backfill-stages.js',
  'worker/src/minute-facts-gap-scan.js',
  'worker/src/minute-maintenance-entry.js',
  'worker/src/minute-rebuild-entry.js',
]);

function repositoryPath(path) {
  return relative(repositoryRoot, path).split(sep).join('/');
}

function configMain(configPath) {
  const source = readFileSync(resolve(repositoryRoot, configPath), 'utf8');
  const match = source.match(/"main"\s*:\s*"([^"]+)"/);
  if (!match) throw new Error(`Worker main is missing from ${configPath}`);
  return resolve(workerRoot, match[1]);
}

function existingModule(path) {
  const candidates = extname(path)
    ? [path]
    : [path, `${path}.js`, `${path}.mjs`, resolve(path, 'index.js'), resolve(path, 'index.mjs')];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) || null;
}

function importedSpecifiers(source) {
  const result = [];
  const patterns = [
    /(?:import|export)\s+(?:[^'\"]*?\s+from\s*)?['\"]([^'\"]+)['\"]/g,
    /import\s*\(\s*['\"]([^'\"]+)['\"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) result.push(match[1]);
  }
  return result;
}

function resolveImport(importer, specifier) {
  if (specifier === 'sh-shared') return resolve(repositoryRoot, 'packages/sh-shared/index.mjs');
  if (!specifier.startsWith('.')) return null;
  return existingModule(resolve(dirname(importer), specifier));
}

function dependencySet(entrypoint) {
  const pending = [entrypoint];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (!current || visited.has(current) || !existsSync(current)) continue;
    visited.add(current);
    const source = readFileSync(current, 'utf8');
    for (const specifier of importedSpecifiers(source)) {
      const imported = resolveImport(current, specifier);
      if (imported && !visited.has(imported)) pending.push(imported);
    }
  }
  return new Set([...visited].map(repositoryPath));
}

const definitions = workerDefinitions.map((definition) => ({
  ...definition,
  dependencies: dependencySet(configMain(definition.config)),
}));

function normalizeChangedPath(value) {
  return String(value || '').trim().replaceAll('\\', '/').replace(/^\.\//, '');
}

function readChangedPaths() {
  if (process.argv.includes('--all')) return { all: true, paths: [] };
  const input = readFileSync(0, 'utf8');
  return {
    all: false,
    paths: [...new Set(input.split(/\r?\n/).map(normalizeChangedPath).filter(Boolean))],
  };
}

function affectedByPath(definition, changedPath) {
  if (changedPath === definition.config) return true;
  if (changedPath.startsWith('packages/sh-shared/')) {
    return [...definition.dependencies].some((dependency) => dependency.startsWith('packages/sh-shared/'));
  }
  return definition.dependencies.has(changedPath);
}

function changesMinuteDbSchema(changedPath) {
  return changedPath === 'database/facts-db.json'
    || changedPath.startsWith('database/facts-migrations/');
}

function changesOhisamaDbSchema(changedPath) {
  return changedPath === 'worker/scripts/ohisama-schema.sql';
}

const changed = readChangedPaths();
const selected = new Set();
const warnings = [];

if (changed.all) {
  for (const definition of definitions) selected.add(definition.name);
} else {
  for (const changedPath of changed.paths) {
    if (changedPath === 'worker/package-lock.json' || allWorkerDeployScripts.has(changedPath)) {
      for (const definition of definitions) selected.add(definition.name);
      continue;
    }

    if (changesMinuteDbSchema(changedPath)) {
      selected.add(runtimeWorker);
      continue;
    }

    if (changesOhisamaDbSchema(changedPath)) {
      selected.add(ohisamaCollectorWorker);
      continue;
    }

    const deployWorker = deployScriptWorkers.get(changedPath);
    if (deployWorker) {
      for (const name of [deployWorker].flat()) selected.add(name);
      continue;
    }

    if (actionsOnlySources.has(changedPath)) continue;

    let matched = false;
    for (const definition of definitions) {
      if (affectedByPath(definition, changedPath)) {
        selected.add(definition.name);
        matched = true;
      }
    }

    if (!matched
        && changedPath.startsWith('worker/src/')
        && !changedPath.startsWith('worker/src/__fixtures__/')) {
      // No Worker bundle imports this module (all imports, including
      // literal dynamic imports, are in the dependency sets). It is a
      // deleted module whose importers changed in the same push, a new
      // not-yet-imported module, or test-only code: redeploying all 11
      // Workers (and their deploy bootstraps) cannot change any bundle.
      warnings.push(`unmatched worker source selects no Workers: ${changedPath}`);
    }

    if (!matched && /^worker\/wrangler.*\.jsonc$/.test(changedPath)) {
      for (const definition of definitions) selected.add(definition.name);
    }
  }
}

const workers = definitions.filter((definition) => selected.has(definition.name));
process.stdout.write(`${JSON.stringify({
  changed_paths: changed.paths,
  workers: workers.map((definition) => definition.name),
  commands: workers.map((definition) => definition.command),
  diagnostics: workers
    .map((definition) => definition.name)
    .filter((name) => gitConnectedWorkers.has(name)),
  warnings,
})}\n`);
for (const warning of warnings) process.stderr.write(`::warning::${warning}\n`);
