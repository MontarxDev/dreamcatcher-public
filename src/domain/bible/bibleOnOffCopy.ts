/**
 * What the per-project Story Bible switch (story_bibles.enabled) does, in one
 * place so every surface says the same thing. Off gates both directions:
 * AI tools don't read the Bible, and chapter updates (quiet or manual) don't
 * write to it. Cards are kept either way.
 */
export const BIBLE_SWITCH_LABEL = "Story Bible on for this project";

export const BIBLE_ON_DETAIL =
  "On: AI tools read these notes, and chapter updates (quiet or manual) can add new names.";

export const BIBLE_OFF_DETAIL =
  "Off: AI tools don't read these notes, and chapter updates (quiet or manual) won't change them. Your cards are kept.";

export function bibleSwitchDetail(enabled: boolean): string {
  return enabled ? BIBLE_ON_DETAIL : BIBLE_OFF_DETAIL;
}

/** Why a chapter update did nothing / is unavailable while the Bible is off. */
export const BIBLE_OFF_SYNC_MESSAGE =
  "Story Bible is off for this project, so chapter updates won't change it.";
