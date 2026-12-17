const RUNTIME_ENVS = new WeakMap();

export function runtimeEnvForDb(db) {
  return db && (typeof db === 'object' || typeof db === 'function')
    ? RUNTIME_ENVS.get(db) || null
    : null;
}
