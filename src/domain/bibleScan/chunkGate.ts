import { harvestNameEvidence } from "@/domain/bibleSync/harvestProperNames";
import { IDLE_MIN_CHANGED_WORDS } from "@/domain/bibleSync/idleSyncGate";
import { foldName, type NameIndex } from "@/domain/bibleSync/names";
import { changedWordsSince } from "@/domain/bibleScan/sketch";
import type { BackgroundBibleBackfill } from "@/stores/settingsStore";

export type ChunkGateWhy =
  /** Unlisted name candidates remain after the evidence cut + dismissed filter. */
  | "new_names"
  /** ≥ 150 changed words vs the part's last AI-checked text. */
  | "changed"
  /** Backfill "everything": a part never AI-checked gets one check. */
  | "backfill_all"
  /** Re-check all. */
  | "recheck"
  /** Unlisted names in never-checked text, but first-time checks are off. */
  | "backfill_off"
  /** Nothing unclear: local check is enough. */
  | "clear";

export type ChunkGateDecision = {
  unclear: boolean;
  why: ChunkGateWhy;
  newNames: string[];
  changedWords: number | null;
};

/**
 * Per-part version of the idle gate (heuristics first; AI only when unclear).
 * - Re-check all (`forceAi`) → unclear.
 * - New unlisted names (Bible + Series Codex known, dismissed review items
 *   ignored, one sentence-initial hit dropped) → unclear.
 * - Part AI-checked before (a sketch exists) and ≥ 150 words changed → unclear.
 * - Never AI-checked: backfill "all" → unclear; "newNames" / "none" → only
 *   the new-name rule above ("none" still applies it to chapters edited this
 *   session — new writing is not backfill).
 */
export function chunkGate(opts: {
  text: string;
  known: Set<string>;
  knownIndex?: NameIndex;
  dismissed: Set<string>;
  /** Sketch of the part's last AI-checked text (inherited across edits). */
  prevSketch: string | null;
  backfill: BackgroundBibleBackfill;
  editedThisSession: boolean;
  forceAi?: boolean;
}): ChunkGateDecision {
  const changedWords = changedWordsSince(opts.prevSketch, opts.text);
  if (opts.forceAi) return { unclear: true, why: "recheck", newNames: [], changedWords };
  const newNames = harvestNameEvidence(opts.text, opts.known, {
    skipFragments: true,
    knownIndex: opts.knownIndex,
  })
    .filter((e) => !(e.total <= 1 && e.nonInitial === 0))
    .filter((e) => !opts.dismissed.has(foldName(e.name)))
    .map((e) => e.name);
  const backfillBlocksNames =
    opts.backfill === "none" && !opts.prevSketch && !opts.editedThisSession;
  if (newNames.length > 0 && !backfillBlocksNames) {
    return { unclear: true, why: "new_names", newNames, changedWords };
  }
  if (changedWords !== null && changedWords >= IDLE_MIN_CHANGED_WORDS) {
    return { unclear: true, why: "changed", newNames, changedWords };
  }
  if (!opts.prevSketch && opts.backfill === "all") {
    return { unclear: true, why: "backfill_all", newNames, changedWords };
  }
  if (newNames.length > 0 && backfillBlocksNames) {
    return { unclear: false, why: "backfill_off", newNames, changedWords };
  }
  return { unclear: false, why: "clear", newNames, changedWords };
}
