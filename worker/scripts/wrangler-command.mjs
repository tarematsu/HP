import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const WRANGLER_SCRIPT = fileURLToPath(
  new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url),
);

export function wranglerCommand(
  args = [],
  { nodeExecutable = process.execPath, scriptPath = WRANGLER_SCRIPT } = {},
) {
  return {
    executable: nodeExecutable,
    args: [scriptPath, ...args],
  };
}

// Shared leaf helpers for the Actions/manual scripts that shell out to
// Wrangler or build SQL literals. Per-script wrappers keep their historical
// stdio/capture choices and error-label lengths via these parameters.
export function runWranglerSync(args, { cwd, stdio = ['ignore', 'pipe', 'pipe'] } = {}) {
  return execFileSync(process.execPath, [WRANGLER_SCRIPT, ...args], {
    cwd,
    env: process.env,
    encoding: 'utf8',
    stdio,
  });
}

export function parseWranglerJsonOutput(output, errorLimit = 300) {
  const text = String(output || '').trim();
  const starts = [text.indexOf('['), text.indexOf('{')].filter((index) => index >= 0);
  if (!starts.length) throw new Error(`Wrangler did not return JSON: ${text.slice(0, errorLimit)}`);
  return JSON.parse(text.slice(Math.min(...starts)));
}

export function rowsFromWranglerJsonOutput(output) {
  const parsed = parseWranglerJsonOutput(output);
  return (Array.isArray(parsed) ? parsed : [parsed])
    .flatMap((container) => container?.results || []);
}

// Repair/report scripts historically also accept the nested result shapes
// Wrangler emits for some D1 execute invocations.
export function d1RowsFromWranglerJsonOutput(output) {
  const parsed = parseWranglerJsonOutput(output);
  return (Array.isArray(parsed) ? parsed : [parsed])
    .flatMap((container) => container?.results
      || container?.result?.results
      || container?.result?.[0]?.results
      || []);
}

export function wranglerD1ExecuteArgs(database, command, options = {}) {
  const args = ['d1', 'execute', database, '--remote', '--yes'];
  if (options.file) args.push('--file', options.file);
  else args.push('--json', '--command', command);
  return args;
}

// Synchronous remote-D1 executor shared by the repair scripts. Stderr stays
// inherited so Wrangler progress/errors remain visible in Actions logs.
export function createWranglerD1Executor({ cwd } = {}) {
  return (database, command, options = {}) => runWranglerSync(
    wranglerD1ExecuteArgs(database, command, options),
    { cwd, stdio: ['ignore', 'pipe', 'inherit'] },
  );
}

export function quoteSqlValue(value) {
  if (value == null) return 'NULL';
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  return `'${String(value).replaceAll('\u0000', '').replaceAll("'", "''")}'`;
}

export function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Math.trunc(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}
