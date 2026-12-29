import {
  beginCollectionRun,
  ensureCollectionTimingTable,
  persistMergedFeed as persistUnfilteredFeed,
  PLAYBACK_FEED_LIMIT,
  recordCollectionFailure
} from './source-feed-unlimited.js';
import { getCollectionContext } from './collection-context.js';
import { throwIfCollectionAborted } from './collection-abort.js';
import {
  normalizeCollectionCandidates,
  splitKnownCollectionItems
} from './collection-candidates.js';
import { filterExcludedItems } from './collection-exclusions.js';
import { finishExcludedOnlyRun } from './filtered-feed-completion.js';
import { resolveMediaHost } from './media-host.js';

function resolveCollectionSeenKeys(env, options) {
  const shared = getCollectionContext(env);
  const value = options.collectionSeenKeys || shared?.collectionSeenKeys;
  return value instanceof Set ? value : null;
}

export async function persistMergedFeed(env, options) {
  throwIfCollectionAborted(options.signal);
  const run = options.run || await beginCollectionRun(env, options);
  const candidates = normalizeCollectionCandidates(options.urls, resolveMediaHost(env));
  const seenKeys = resolveCollectionSeenKeys(env, options);
  const { knownItems, uncheckedItems } = splitKnownCollectionItems(candidates, seenKeys);
  const filtered = await filterExcludedItems(env.DB, uncheckedItems);
  throwIfCollectionAborted(options.signal);
  const eligibleKeys = new Set([
    ...knownItems.map((item) => item.key),
    ...filtered.items.map((item) => item.key)
  ]);
  const eligibleItems = candidates.filter((item) => eligibleKeys.has(item.key));

  if (candidates.length && !eligibleItems.length) {
    return finishExcludedOnlyRun(
      env,
      run,
      options,
      filtered.blockedCount,
      filtered.deathCount,
      filtered.retiredCount || 0
    );
  }

  const result = await persistUnfilteredFeed(env, {
    ...options,
    run,
    urls: eligibleItems.map((item) => item.url)
  });
  return {
    ...result,
    blockedSkipped: filtered.blockedCount,
    deathSkipped: filtered.deathCount,
    resolutionSkipped: filtered.retiredCount || 0,
    reusedCollectionItems: knownItems.length
  };
}

export {
  beginCollectionRun,
  ensureCollectionTimingTable,
  filterExcludedItems,
  PLAYBACK_FEED_LIMIT,
  recordCollectionFailure,
  splitKnownCollectionItems
};
