import type { BibleSuggestTarget } from "@/domain/bible/suggestBibleField";
import type { BibleChiclet } from "@/domain/bible/types";
import type { VisualizeKind } from "@/ai/types";
import type { SeriesNextBookIdea } from "@/domain/series/runSeriesNextBookBrainstorm";

export type HistoryCardStatus = "pending" | "complete" | "error" | "cancelled";

export type HistoryCard = {
  id: string;
  projectId: string | null;
  tool: string;
  label: string;
  promptSummary: string;
  content: string;
  status: HistoryCardStatus;
  error?: string;
  chiclets: BibleChiclet[];
  /** Chiclet ids removed by the user on this card (for Keep & continue). */
  removedChicletIds: string[];
  createdAt: string;
  pinned?: boolean;
  /** Set when the writer used this card (Replace / Insert). Kept by "Clear all". */
  appliedAt?: string;
  /** Original text for Rewrite / Expand / Describe cards (for Replace match / wordDiff) */
  beforeSnippet?: string;
  /**
   * Generation-time PM range of the original text. Actions use the card's
   * live range (`liveCardRange`, domain/history/rangeTracker), which follows
   * later edits of the chapter for the session; this stored value is its
   * starting point.
   */
  /** Chapter snapshot saved right before this card replaced text (Versions). */
  snapshotId?: string;
  snapshotDocumentId?: string;
  sourceFrom?: number;
  sourceTo?: number;
  /**
   * True when the model only saw a windowed head of a longer selection.
   * Replace/Preview target that window (sourceFrom/sourceTo), shown as Partial.
   */
  sourceTruncated?: boolean;
  /** Provider that actually served this generation (for hybrid honesty). */
  providerUsed?: string;
  /** True when hybrid fell back from the primary provider. */
  providerFallback?: boolean;
  /** Document id when generation ran (range integrity). */
  sourceDocumentId?: string | null;
  /** Brainstorm category for Add to Bible routing */
  brainstormCategory?: string;
  /** Tool preset (e.g. Describe "related-words") — routing never relies on the label. */
  presetId?: string;
  /** Bible field target for bible-suggest Accept (not manuscript Insert). */
  bibleSuggestTarget?: BibleSuggestTarget;
  thumbs?: "up" | "down" | null;
  kind?: "text" | "image";
  imageUrl?: string;
  imageMime?: string;
  visualizeKind?: VisualizeKind;
  /** Full prompt used to generate this image (for refine). */
  imagePrompt?: string;
  /** Series next-book brainstorm idea + series id (Create book). */
  seriesNextBook?: { seriesId: string; idea: SeriesNextBookIdea };
};
