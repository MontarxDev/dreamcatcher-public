/**
 * Background whole-project Bible sync — shared types. Rows mirror the SQLite
 * V5 tables (`bible_scan_chunks`, `bible_scan_ledger`); no manuscript text is
 * ever stored (hashes, counts and hashed word-bucket sketches only).
 */

/**
 * - `pending`: planned, not checked yet (or reset by Re-check all)
 * - `local`: names checked locally; the AI still owes a check (see `reason`)
 * - `ai`: the AI checked this exact text
 * - `ai_not_needed`: names checked locally, nothing unclear, no AI needed
 * - `failed`: the AI call failed; retried at `nextRetryAt`
 */
export const SCAN_STATUSES = ["pending", "local", "ai", "ai_not_needed", "failed"] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];

export type ScanChunkRow = {
  projectId: string;
  documentId: string;
  /** "v1:<djb2>:<fnv1a>" of the part's normalized text. */
  chunkHash: string;
  /** Position at the last plan (display only). */
  ordinal: number;
  words: number;
  /** ISO time of the last local (heuristic) pass. */
  localAt: string | null;
  /** ISO time of the last pass the AI answered. */
  aiAt: string | null;
  /** Honest model label of that AI pass. */
  aiModel: string | null;
  status: ScanStatus;
  /**
   * Why the AI did not (yet) check it: offline | mode_local | budget |
   * queue_full | paused | breaker | no_key | backfill | gate_clear | recheck |
   * error:<short>.
   */
  reason: string | null;
  failCount: number;
  nextRetryAt: string | null;
  /** Hashed word-bucket sketch of the AI-checked text (no words). */
  sketch: string | null;
};

export type ScanLedger = {
  projectId: string;
  /** Local calendar date YYYY-MM-DD. */
  day: string;
  aiCalls: number;
  estInTokens: number;
  estOutTokens: number;
  autoCreates: number;
};

/**
 * `aiHold`: set when a project is imported with cloud AI available; the AI tier of
 * the background sync stays off (names are still checked locally) until you allow it.
 */
export type ScanPrefs = { paused: boolean; aiHold?: boolean };

export type ScanChunk = {
  ordinal: number;
  text: string;
  words: number;
  hash: string;
};
