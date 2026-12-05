/**
 * Compact spoken/dictated guidance shared by Brainstorm + Raise the Stakes.
 * Ports Match My Style intent: treat rough speech as intent, not prose to fix.
 */
export const SPOKEN_DRAFT_HINT =
  "If the context looks spoken or dictated (rambling, false starts, plain spoken diction), " +
  "treat it as intent — do not polish grammar or lecture about dictation.";

/**
 * Returns the shared spoken-draft clause.
 * Always-on and short so Brainstorm / Raise the Stakes stay cheap.
 */
export function spokenDraftHint(_contextText?: string): string {
  return SPOKEN_DRAFT_HINT;
}
