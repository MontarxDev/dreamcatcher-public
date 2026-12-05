/** Strip HTML tags to plain text, preserving paragraph breaks. */
export function htmlToPlain(input: string): string {
  if (!input) return "";
  let text = input
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*p\s*>/gi, "\n\n")
    .replace(/<\/\s*div\s*>/gi, "\n")
    .replace(/<\/\s*h[1-6]\s*>/gi, "\n\n")
    .replace(/<\/\s*li\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  text = text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

/** A literal markdown heading line left in prose ("## Chapter 2: …"). */
const MD_HEADING_LINE = /^[ \t]*#{1,6}[ \t]+\S.*$/gm;

/**
 * Prose-only plain text: like {@link htmlToPlain} but without heading
 * elements (<h1>…<h6>) or literal markdown heading lines. Chapter titles and
 * section headings are not story prose — name harvesting, chapter Bible sync
 * and Analyze use this so a title like "The Harbor Bell" never becomes a
 * character/location (names must come from capitalized mentions in prose).
 */
export function htmlToProsePlain(input: string): string {
  if (!input) return "";
  const noHeadings = input
    .replace(/<div\b[^>]*\bdata-beat\b[^>]*>[\s\S]*?<\/div>/gi, "\n\n")
    .replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]\s*>/gi, "\n\n");
  return htmlToPlain(noHeadings)
    .replace(MD_HEADING_LINE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countPlainWords(text: string): number {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return 0;
  return t.split(" ").filter(Boolean).length;
}
