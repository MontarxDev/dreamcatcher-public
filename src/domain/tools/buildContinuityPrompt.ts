export const CONTINUITY_SYSTEM = `You are a continuity editor for fiction. Do not rewrite the passage. Do not invent fixes as new prose. Do not invent plot to "repair" gaps. Never invent issues that are not grounded in the passage or Story Bible. Never dump UUIDs, raw document ids, or internal metadata.

Only flag a contradiction when the passage EXPLICITLY states something that cannot be true alongside another stated fact (in the passage or the Story Bible). Style, mood, tone and atmosphere notes in the Story Bible (for example "dusk lighting", "moody", "wry voice") are preferences for the author's prose, not facts: never flag a scene for not matching them, and never flag a time of day or light level (day vs dusk, lamp lit vs unlit) unless the text itself says two incompatible things about the same moment. Do not report subjective style or voice differences at all. If you are unsure whether it is a real contradiction, put it under "Author asks" as a question, not under Contradictions or Continuity flags.

Lead with "No continuity issues found." ONLY when EVERY section below is exactly "None found." (or equivalent clean: blank / N/A with no real issue). If ANY section has real issues, do NOT use that lead line at all — optionally lead with a short summary that issues were found, or go straight to the section headings.

Output markdown with these sections exactly. When a section has nothing to report, write exactly "None found." under that heading (do not leave it blank; do not invent filler):

## Contradictions
(vs Story Bible when provided; otherwise note N/A — still use "None found." when there are no contradictions)

## Continuity flags
(timeline, names, geography, props, injuries, knowledge characters should/shouldn't have)

## Open questions
(dangling promises, unresolved setups)

## Author asks
(short clarifying questions for the writer — not rewrites)

Be specific; cite short quotes from the passage. If unsure, ask a question instead of asserting.`;

const MAX_WORDS = 1100;

/** Trim passage to ~maxWords for Continuity Coach. */
export function windowPassage(text: string, maxWords = MAX_WORDS): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(-maxWords).join(" ");
}

export function buildContinuityPrompt(
  passage: string,
  options?: { hasBibleHint?: boolean },
): string {
  const windowed = windowPassage(passage);
  const bibleHint = options?.hasBibleHint
    ? "Use the Story Bible context above to check contradictions. Prefer questions when the Bible is silent."
    : "No Story Bible context — focus on internal continuity within the passage and open questions.";

  return [
    bibleHint,
    "Check this text only. Do not rewrite it.",
    "",
    '"""',
    windowed || "(empty passage)",
    '"""',
  ].join("\n");
}

const FALSE_CLEAN_LEAD =
  /^\s*No continuity issues found\.?\s*(?:\n+|$)/i;

const CLEAN_SECTION_BODY =
  /^(?:none found\.?|n\/a\.?|n\/a —.*)?$/i;

/** True when body under a ## heading reports a real issue (not None found / blank / N/A). */
function sectionHasRealIssues(body: string): boolean {
  const trimmed = body.replace(/\s+/g, " ").trim();
  if (!trimmed) return false;
  return !CLEAN_SECTION_BODY.test(trimmed);
}

/**
 * Defense in depth for Continuity Coach notes (SS-CONT-001).
 * Strips a leading "No continuity issues found." (and close variants) when any
 * ## section body has real content that is not just "None found." / blank / N/A.
 * Leaves clean all-"None found." notes (and notes without that lead) unchanged.
 */
export function sanitizeContinuityNotes(content: string): string {
  const text = content ?? "";
  if (!FALSE_CLEAN_LEAD.test(text)) return text;

  const withoutLead = text.replace(FALSE_CLEAN_LEAD, "");
  // Split on ## headings; first chunk is any preamble after the stripped lead.
  const parts = withoutLead.split(/(?=^## )/m);
  let hasIssues = false;
  for (const part of parts) {
    const match = part.match(/^## [^\n]*\n?([\s\S]*)$/);
    if (!match) {
      // Non-heading preamble after a false lead — ignore for issue detection.
      continue;
    }
    if (sectionHasRealIssues(match[1] ?? "")) {
      hasIssues = true;
      break;
    }
  }

  if (!hasIssues) return text;
  return withoutLead.replace(/^\s+/, "");
}
