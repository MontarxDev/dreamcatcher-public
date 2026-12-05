import type { ProseModeId } from "@/stores/writeSettings";

/**
 * Craft-level guidance for each Prose Mode label (Q7 / prose-mode-honesty).
 * These are prompt suites / quality profiles — not separate cloud model SKUs.
 * Routing is always via the app AI provider (Local Ollama or Cloud BYOK);
 * prose mode never switches a cloud model suite.
 */
export const PROSE_MODE_HINTS: Record<ProseModeId, string> = {
  "muse-1.5":
    "Prose mode Literary craft: literary, emotionally intelligent, character-interior, " +
    "precise diction, avoid purple clichés, favor subtext and lived sensory detail.",
  "claude-sonnet-4.5":
    "Prose mode Commercial Excellent craft: clean modern commercial fiction, strong scene craft, " +
    "clear beats, readable paragraphs, natural dialogue, tight continuity.",
  "gpt-4o":
    "Prose mode Clear & Direct craft: direct and accessible, solid plot motion, plain-but-vivid " +
    "description, prioritize clarity and momentum over ornament.",
  experimental:
    "Prose mode Experimental craft: bolder voice, riskier metaphors, surprising structure " +
    "when it serves the story; still stay coherent with established characters and world.",
};

/** Short UI blurbs (not model brand claims). */
export const PROSE_MODE_UI_BLURBS: Record<ProseModeId, string> = {
  "muse-1.5": "Literary · interior · subtext",
  "claude-sonnet-4.5": "Commercial · scene craft · clarity",
  "gpt-4o": "Direct · momentum · accessible",
  experimental: "Bold · surprising · still coherent",
};

/** Parenthetical next to “Prose Mode” heading in Write / Draft. */
export const PROSE_MODE_CRAFT_SUFFIX = "(craft profile)";

/**
 * Lead honesty line for Prose Mode UI (Write settings + Draft).
 * Followed by “Will run: {describeProseModeBackend(...)}”.
 */
export const PROSE_MODE_HONESTY_LEAD =
  "Craft guidance only — not a separate cloud model.";

/** Prefix before the live backend label from describeProseModeBackend. */
export const PROSE_MODE_WILL_RUN_PREFIX = "Will run:";

/**
 * Optional note when proseModeAutoModel may prefer an installed Ollama tag.
 * Local prefer only — never claims a cloud SKU switch.
 */
export const PROSE_MODE_AUTO_MODEL_NOTE =
  "Matching local Ollama models may auto-select when available.";

/**
 * Patterns that must not appear in user-facing prose-mode labels/blurbs.
 * Internal ids may still use legacy keys for persistence stability.
 */
export const PROSE_MODE_FORBIDDEN_UI_CLAIMS =
  /\b(muse(\s*1\.5)?|claude|sonnet|gpt-?4o?|openai|anthropic|model\s*suite|hosted\s*weight)\b/i;

export function proseModeInstruction(id: string): string {
  return (
    PROSE_MODE_HINTS[id as ProseModeId] ??
    `Prose mode craft profile: ${id}. Match the requested voice quality.`
  );
}

/**
 * True only if this string is safe as a craft UI label (not a fake SKU claim).
 * Used by honesty tests and any future UI validation.
 */
export function isHonestProseModeUiCopy(text: string): boolean {
  return !PROSE_MODE_FORBIDDEN_UI_CLAIMS.test(text);
}
