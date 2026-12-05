/**
 * Word-boundary-ish mention detection for Bible cast/location gating (Q5).
 * Case-insensitive; requires name/alias length ≥ 2 to avoid noise.
 */

function isTokenChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9]/.test(ch);
}

/**
 * True when `needle` appears in `haystack` as a whole-token match
 * (not embedded mid-word). Multi-word names match as a contiguous phrase.
 */
export function isNameMentioned(haystack: string, needle: string): boolean {
  const name = needle.trim();
  if (name.length < 2) return false;
  const text = haystack ?? "";
  if (!text) return false;

  const lowerText = text.toLowerCase();
  const lowerName = name.toLowerCase();
  let from = 0;
  while (from <= lowerText.length - lowerName.length) {
    const idx = lowerText.indexOf(lowerName, from);
    if (idx < 0) return false;
    const before = idx > 0 ? lowerText[idx - 1] : undefined;
    const after =
      idx + lowerName.length < lowerText.length
        ? lowerText[idx + lowerName.length]
        : undefined;
    if (!isTokenChar(before) && !isTokenChar(after)) return true;
    from = idx + 1;
  }
  return false;
}

/** True if name or any alias is mentioned in context. */
export function isEntityMentioned(
  contextText: string | undefined | null,
  name: string,
  aliases?: string[] | null,
): boolean {
  const ctx = (contextText ?? "").trim();
  if (!ctx) return false;
  if (isNameMentioned(ctx, name)) return true;
  for (const a of aliases ?? []) {
    if (isNameMentioned(ctx, a)) return true;
  }
  return false;
}
