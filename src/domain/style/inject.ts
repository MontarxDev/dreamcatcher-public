import { formatStyleBrief, type StyleProfile, type StyleToolId } from "@/domain/style/profile";
import { useBibleStore } from "@/stores/bibleStore";

export const STYLE_BRIEF_HEADER = "Style brief:";

/** Prepend a compact brief. An empty brief leaves the prompt unchanged. */
export function injectStyleBrief(prompt: string, brief: string): string {
  const text = brief.trim();
  if (!text) return prompt;
  return `${STYLE_BRIEF_HEADER}\n${text}\n\n${prompt}`;
}

/**
 * Brief for one tool. Empty unless the project profile is on and that tool's
 * toggle is on. Numbers come from the stored profile, not a new measurement.
 */
export function activeStyleBrief(
  tool: StyleToolId,
  profile: StyleProfile | null = useBibleStore.getState().data.styleProfile,
): string {
  if (!profile?.enabled) return "";
  if (!profile.tools[tool]) return "";
  return formatStyleBrief(profile);
}
