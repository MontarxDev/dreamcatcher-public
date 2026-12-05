export type HarvestCandidate = {
  name: string;
  kind: "character" | "location" | "faction";
  note?: string;
};

/** Every review item kind (persisted queues are validated against this). */
export const BIBLE_SYNC_REVIEW_KINDS = [
  "update",
  "promote",
  "relationship",
  "world",
  "faction",
  "delete",
  "ambiguous",
] as const;

export type BibleSyncReviewItem = {
  id: string;
  /** Content dedupe key `(kind|normalized target|field)`; falls back to id. */
  key?: string;
  /** Project the item belongs to (dismissed-key memory is per project). */
  projectId?: string | null;
  kind: (typeof BIBLE_SYNC_REVIEW_KINDS)[number];
  title: string;
  detail: string;
  payload: unknown;
  createdAt: number;
};

export type SafeCreateResult = {
  addedCharacters: number;
  addedLocations: number;
  addedFactions: number;
  reviewQueued: number;
};
