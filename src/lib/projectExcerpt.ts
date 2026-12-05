import type { DocumentNode } from "@/domain/projects/types";

/** Longest excerpt a Home card shows (characters, before the ellipsis). */
export const EXCERPT_MAX_CHARS = 140;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/** Stored bodies are Tiptap HTML or legacy plain text; return readable text. */
export function bodyToPlainText(body: string): string {
  const withBreaks = body
    .replace(/<\s*(br|\/p|\/h[1-6]|\/li|\/blockquote)\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "");
  return withBreaks
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * First readable words of a project's manuscript, cut on a word boundary.
 * Returns "" when there is no text yet (the card then says so honestly
 * instead of inventing a blurb).
 */
export function projectExcerpt(
  documents: Pick<DocumentNode, "kind" | "body" | "sortOrder" | "deletedAt" | "createdAt">[],
  max = EXCERPT_MAX_CHARS,
): string {
  const ordered = documents
    .filter((d) => d.kind === "document" && !d.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  for (const doc of ordered) {
    const text = bodyToPlainText(doc.body ?? "");
    if (!text) continue;
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const lastSpace = cut.lastIndexOf(" ");
    return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
  }
  return "";
}
