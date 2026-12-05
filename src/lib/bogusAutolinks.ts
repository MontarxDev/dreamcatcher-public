/**
 * Load-time cleanup for bogus autolinks saved before PR #46 (live-pass r2).
 *
 * TipTap's old autolink accepted bare domains, so prose like "stern." + a new
 * paragraph "At dawn…" saved `<a href="http://stern.At">stern.</a>` (the
 * linkifier saw "stern.At" across the block boundary), and "end.The" inside
 * a paragraph became a link too. This unwraps such anchors (the text stays)
 * and is conservative: it only touches anchors whose
 * - href is exactly `http://<host>` (no https, path, query, port or user),
 * - visible text is plain (no nested markup), has no scheme, `www.`, `/` or `@`,
 * - host is the visible text plus trailing letters after a final "."
 *   ("stern." + "At"), or equals the text with a Capitalized prose word as
 *   its last label ("end.The").
 * Real URLs ("https://…", "example.com", "docs.python.org", "www.…") are never
 * touched. Idempotent. The editor loads the cleaned HTML; nothing is written
 * until the user's next real edit (no silent manuscript write).
 */

const ANCHOR_RE = /<a\b([^>]*)>([^<]*)<\/a>/gi;
const HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const HOST_HREF_RE = /^http:\/\/([\p{L}\p{N}.-]+)\/?$/iu;

function decodeText(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** True when `<a {attrs}>{inner}</a>` is a bogus prose autolink. */
export function isBogusAutolink(attrs: string, inner: string): boolean {
  const m = HREF_RE.exec(attrs);
  const href = (m?.[1] ?? m?.[2] ?? "").trim();
  const hostMatch = HOST_HREF_RE.exec(href);
  if (!hostMatch) return false;
  const host = hostMatch[1]!;
  const text = decodeText(inner).trim();
  if (!text || /:\/\/|[/@\s]/.test(text) || /^www\./i.test(text)) return false;
  // "stern." + next block "At…": host = text + trailing letters.
  if (text.endsWith(".") && host.startsWith(text)) {
    return /^\p{L}+$/u.test(host.slice(text.length));
  }
  // "end.The" glued inside one paragraph: last label is a Capitalized word.
  if (host === text) {
    const labels = host.split(".");
    const last = labels[labels.length - 1] ?? "";
    return labels.length === 2 && /^\p{L}+$/u.test(labels[0]!) && /^\p{Lu}\p{Ll}+$/u.test(last);
  }
  return false;
}

/** Unwrap bogus prose autolinks in saved HTML (see module doc). */
export function unwrapBogusAutolinks(html: string): string {
  if (!html || !/<a\b/i.test(html)) return html;
  return html.replace(ANCHOR_RE, (whole, attrs: string, inner: string) =>
    isBogusAutolink(attrs, inner) ? inner : whole,
  );
}
