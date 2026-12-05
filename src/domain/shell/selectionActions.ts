/**
 * Selection menu action identifiers (domain-level).
 * Lives outside components so toolbarLayout / pure layout can type action lists
 * without importing UI.
 */
export type SelectionActionId =
  | "comment"
  | "describe"
  | "quickEdit"
  | "relatedWords"
  | "rewrite"
  | "expand"
  | "visualize"
  | "feedback"
  | "analyze"
  | "continuity"
  | "brainstorm";

/** Exhaustive list of selection action ids (for tests / validation). */
export const ALL_SELECTION_ACTION_IDS: readonly SelectionActionId[] = [
  "comment",
  "describe",
  "quickEdit",
  "relatedWords",
  "rewrite",
  "expand",
  "visualize",
  "feedback",
  "analyze",
  "continuity",
  "brainstorm",
] as const;
