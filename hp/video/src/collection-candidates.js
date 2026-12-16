import {
  normalizeVideoCandidates,
  splitKnownVideoCandidates
} from './video-candidates.js';
import { inferVideoOrientation } from './video-orientation.js';

export function normalizeCollectionCandidates(urls, host) {
  return normalizeVideoCandidates(urls, host).map((item) => ({
    ...item,
    orientation: inferVideoOrientation(item.url)
  }));
}

export function splitKnownCollectionItems(items, seenKeys) {
  return splitKnownVideoCandidates(items, seenKeys);
}
