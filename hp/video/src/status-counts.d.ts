export interface VideoStatusCounts {
  totalVideos: number;
  activeVideos: number;
  activeMp4Videos: number;
  feedVideos: number;
  feedMp4Videos: number;
  feedVerticalVideos: number;
  feedHorizontalVideos: number;
  feedAnimeVideos: number;
  blockedVideos: number;
  deathVideos: number;
  countsDirty: number;
  countsUpdatedAt: string | null;
}

export function emptyStatusCounts(): VideoStatusCounts;
export function prepareStatusCountsRead(db: D1Database): D1PreparedStatement;
export function refreshStatusVideoCounts(db: D1Database, capturedAt?: string): Promise<void>;
export function refreshStatusExclusionCounts(db: D1Database, capturedAt?: string): Promise<void>;

export const STATUS_COUNTS_READ: string;
