/**
 * History card apply policies — pure helpers for Replace gating and tool-specific actions.
 * Manuscript is sacred: only selection-rewrite tools may offer Replace.
 *
 * Closed allowlist — do NOT widen to Feedback / Continuity / canvas / write / story tools.
 */

/** Tools whose History cards may show Replace (selection rewrite path). */
export const HISTORY_REPLACE_ALLOWLIST = [
  "rewrite",
  "expand",
  // describe demoted (P2-20): Copy/Insert only — description ≠ safe prose replace.
  // Exception (not on this list): a Related Words card may Replace the selected
  // word with ONE picked word from its chips (HistoryCardView, wholeWords swap).
  "sensory",
  "quickEdit",
  /** Tone Shift · Restyle selection (Q4) */
  "toneRestyle",
] as const;

export type HistoryReplaceTool = (typeof HISTORY_REPLACE_ALLOWLIST)[number];

const REPLACE_ALLOWLIST = new Set<string>(HISTORY_REPLACE_ALLOWLIST);

/**
 * In-place selection rewrites: Before/diff, Insert before/after, Preview.
 * Subset of HISTORY_REPLACE_ALLOWLIST (expand keeps distinct insert UX).
 */
const SELECTION_REWRITE_TOOLS = new Set<string>([
  "rewrite",
  "toneRestyle",
  "sensory",
  "quickEdit",
]);

/** True when History Replace is appropriate for this tool. */
export function canReplaceFromHistory(tool: string): boolean {
  return REPLACE_ALLOWLIST.has(tool);
}

/**
 * True when Replace should prefer stored sourceFrom/sourceTo when valid.
 * All Replace-allowlisted tools may store a range (including sensory / quickEdit).
 */
export function usesHistorySourceRange(tool: string): boolean {
  return REPLACE_ALLOWLIST.has(tool);
}

/**
 * Rewrite-class selection tools (not expand/describe insert variants).
 * Drives Before snippet, word-diff, Insert before/after, and Preview actions.
 */
export function isSelectionRewriteHistoryTool(tool: string): boolean {
  return SELECTION_REWRITE_TOOLS.has(tool);
}

/** Canvas Generate Twist lands as tool "canvas" + label containing Twist. */
export function isCanvasTwistCard(card: {
  tool: string;
  label?: string;
}): boolean {
  return (
    card.tool === "canvas" &&
    typeof card.label === "string" &&
    /twist/i.test(card.label)
  );
}

/**
 * Canvas Generate Outline lands as tool "canvas" + label containing Outline.
 * Apply writes plot.outlineChapters only after Confirm (never silent).
 * Not on HISTORY_REPLACE_ALLOWLIST — manuscript Replace stays closed.
 */
export function isCanvasOutlineCard(card: {
  tool: string;
  label?: string;
}): boolean {
  return (
    card.tool === "canvas" &&
    typeof card.label === "string" &&
    /outline/i.test(card.label) &&
    !/twist/i.test(card.label)
  );
}

/** Bible field suggestions — Accept into Bible field, never manuscript Insert. */
export function isBibleSuggestCard(card: { tool: string }): boolean {
  return card.tool === "bible-suggest";
}


/** Related Words History cards land as tool "describe" + Related Words label/preset. */
export function isRelatedWordsHistoryCard(card: {
  tool: string;
  label?: string;
  presetId?: string;
}): boolean {
  if (card.tool !== "describe") return false;
  if (card.presetId === "related-words") return true;
  return typeof card.label === "string" && /related\s*words/i.test(card.label);
}

/**
 * Insert after stored sourceFrom/sourceTo (label "Insert after").
 * Selection-rewrite tools, expand, and Related Words describe cards.
 */
export function usesInsertAfterFromHistory(
  tool: string,
  label?: string,
  presetId?: string,
): boolean {
  if (isSelectionRewriteHistoryTool(tool) || tool === "expand") return true;
  return isRelatedWordsHistoryCard({ tool, label, presetId });
}

/**
 * Insert before stored sourceFrom/sourceTo (label "Insert before"): the same
 * tools as Insert after, incl. Related Words (proposal 2026-09-25 §8, Q10 a).
 * A separate name so the two policies can diverge later.
 */
export function usesInsertBeforeFromHistory(
  tool: string,
  label?: string,
  presetId?: string,
): boolean {
  return usesInsertAfterFromHistory(tool, label, presetId);
}
