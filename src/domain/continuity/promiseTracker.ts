/**
 * Extract open questions / promises from Continuity Coach markdown digests.
 * Advisory only — never mutates manuscript or Bible.
 *
 * Prefer bullets under ## Open questions (and optionally ## Author asks).
 * Do NOT grab every `?` line outside those sections (main noise source).
 */

export type ExtractedPromise = {
  text: string;
  /** Section heading the bullet came from, when known. */
  sourceLabel?: string;
};

const MAX_PROMISE_LEN = 280;
const MIN_PROMISE_LEN = 8;
const MAX_PROMISES = 40;

/** Headings that open a collectible section. */
function sectionLabel(line: string): string | null {
  // ## Open questions / Open questions:
  if (
    /^#{1,3}\s*open\s*questions\b/i.test(line) ||
    /^open\s*questions\s*:?\s*$/i.test(line)
  ) {
    return "Open questions";
  }
  // ## Author asks / Author asks:
  if (
    /^#{1,3}\s*author\s*asks?\b/i.test(line) ||
    /^author\s*asks?\s*:?\s*$/i.test(line)
  ) {
    return "Author asks";
  }
  return null;
}

/** True when line is a new markdown/section heading that ends the current section. */
function isSectionBoundary(line: string): boolean {
  if (/^#{1,3}\s+\S/.test(line)) return true;
  // Bare Continuity section titles without #
  if (
    /^(contradictions|continuity(\s+flags?)?|open\s*questions|author\s*asks?)\s*:?\s*$/i.test(
      line,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Extract promise texts (backward-compatible string list).
 * Section-scoped only — no global `?` / wh-word capture outside sections.
 */
export function extractPromisesFromContinuity(content: string): string[] {
  return extractPromisesDetailed(content).map((p) => p.text);
}

/**
 * Extract promises with optional sourceLabel (section heading).
 */
export function extractPromisesDetailed(content: string): ExtractedPromise[] {
  const lines = content.split(/\r?\n/);
  const out: ExtractedPromise[] = [];
  let activeSection: string | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const label = sectionLabel(line);
    if (label) {
      activeSection = label;
      continue;
    }

    if (activeSection && isSectionBoundary(line)) {
      // Switching to another collectible section is handled above;
      // any other heading exits.
      if (!sectionLabel(line)) activeSection = null;
    }

    if (!activeSection) continue;

    const bullet = line.match(/^(?:[-*•]|\d+[\).])\s+(.+)$/);
    if (!bullet) continue;
    const text = bullet[1].trim().replace(/\s+/g, " ");
    if (text.length < MIN_PROMISE_LEN || text.length > MAX_PROMISE_LEN) continue;

    out.push({ text, sourceLabel: activeSection });
    if (out.length >= MAX_PROMISES) break;
  }

  // Dedupe (case-insensitive)
  const seen = new Set<string>();
  return out.filter((p) => {
    const k = p.text.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
