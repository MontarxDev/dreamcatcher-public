import { unwrapBogusAutolinks } from "@/lib/bogusAutolinks";
/** Count words in plain text or lightly strip HTML tags first. */
export function countWords(input: string): number {
  const text = input
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

/** True when the selection is a single token (one word). */
export function isSingleWordSelection(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return trimmed.split(/\s+/).length === 1;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Convert stored body (HTML or legacy plain text) into Tiptap HTML. */
export function bodyToEditorHtml(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return "";
  // Live-pass r2: drop pre-#46 bogus autolinks ("stern." → http://stern.At).
  if (trimmed.startsWith("<")) return unwrapBogusAutolinks(body);
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return paragraphs || `<p>${escapeHtml(body)}</p>`;
}
