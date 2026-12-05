export type CleanTranscriptOptions = {
  stripFillers?: boolean;
  collapseRepeats?: boolean;
};

/**
 * Smart trailing space for TipTap dictation inserts (P2-16 / STT-03).
 * Avoid forced trailing space when the next character is punctuation
 * (or already whitespace). At end of doc, still add a space for continued typing.
 */
export function withDictationTrailingSpace(
  text: string,
  nextChar: string | null | undefined,
): string {
  if (!text) return text;
  if (/\s$/.test(text)) return text;
  if (nextChar != null && nextChar !== "") {
    if (/^\s/.test(nextChar)) return text;
    if (/^[.,!?;:)\]}'"…]/.test(nextChar)) return text;
  }
  return text + " ";
}

/** Splice transcript into a string at caret, or append. */
export function spliceTranscript(
  current: string,
  transcript: string,
  selectionStart?: number,
  selectionEnd?: number,
  cleanOpts?: CleanTranscriptOptions,
): { next: string; caret: number } {
  const t = cleanTranscript(transcript, cleanOpts);
  if (!t) return { next: current, caret: current.length };

  const start =
    typeof selectionStart === "number" ? selectionStart : current.length;
  const end = typeof selectionEnd === "number" ? selectionEnd : start;
  const before = current.slice(0, start);
  const after = current.slice(end);
  const needsSpaceBefore =
    before.length > 0 &&
    !/\s$/.test(before) &&
    !/^[.,!?;:]/.test(t);
  const needsSpaceAfter =
    after.length > 0 && !/^\s/.test(after) && !/[.!?]$/.test(t);
  const mid =
    (needsSpaceBefore ? " " : "") + t + (needsSpaceAfter ? " " : "");
  const next = before + mid + after;
  return { next, caret: before.length + mid.length };
}

export function normalizeTranscript(raw: string): string {
  let t = raw.replace(/\s+/g, " ").trim();
  if (!t) return "";
  t = fixSpaceBeforePunct(t);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

/** Collapse spaces before common punctuation: `word .` → `word.` */
export function fixSpaceBeforePunct(text: string): string {
  return text.replace(/\s+([.,!?;:])/g, "$1");
}

/** Optional filler collapse (off by default in settings). */
export function stripFillers(text: string): string {
  return text
    .replace(/\b(um+|uh+|erm+|hmm+)\b[,.]?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Collapse immediately repeated words (STT stutter): "the the" → "the". */
export function collapseRepeatedWords(text: string): string {
  return text
    .replace(/\b(\w+)(?:\s+\1\b)+/gi, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Shared cleanup pipeline for TipTap / textarea / chat inserts.
 * Order: whitespace → fillers → repeats → punct spacing → capitalize.
 */
export function cleanTranscript(
  raw: string,
  opts: CleanTranscriptOptions = {},
): string {
  let t = raw.replace(/\s+/g, " ").trim();
  if (!t) return "";
  if (opts.stripFillers) t = stripFillers(t);
  if (opts.collapseRepeats) t = collapseRepeatedWords(t);
  t = fixSpaceBeforePunct(t);
  if (!t) return "";
  t = t.charAt(0).toUpperCase() + t.slice(1);
  // Capitalize after sentence end within the chunk
  t = t.replace(/([.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return t;
}
