const collectionContexts = new WeakMap();

export function getCollectionContext(env) {
  return env && (typeof env === 'object' || typeof env === 'function')
    ? collectionContexts.get(env) || null
    : null;
}
