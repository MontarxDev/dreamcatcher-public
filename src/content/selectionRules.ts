/**
 * One source for the selection limits: the refusal (selectionBudget) and the
 * tutorial step both read these, so the wording can never drift.
 */
export const SELECTION_MAX_WORDS = 1500;
/** A selection that covers this share of a long chapter counts as "the whole thing". */
export const WHOLE_CHAPTER_SHARE = 0.85;
export const WHOLE_CHAPTER_MIN_WORDS = 600;

export const SELECTION_RULES_TEXT =
  `Rewrite and Expand work best on a scene or a few paragraphs: up to ${SELECTION_MAX_WORDS.toLocaleString("en-US")} words at a time, ` +
  `and not nearly a whole chapter (about ${Math.round(WHOLE_CHAPTER_SHARE * 100)}% or more of a long chapter). Highlight a smaller part and try again.`;
