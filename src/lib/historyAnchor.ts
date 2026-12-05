/**
 * Pure ProseMirror helpers for anchoring History card actions (Insert before,
 * Insert after, Replace, Preview) to the text a tool was run on.
 *
 * Live-test lesson (7236200): a selection's *text* was trimmed but its range
 * kept the trailing space, so Insert after landed after the space ("grey  …
 * keepersheets"), and a stale range fell back to a first-unique-substring
 * search that ignores word boundaries. Everything here works on PM positions
 * and word boundaries, never string offsets.
 */
import type { Node as PMNode } from "@tiptap/pm/model";

export type AnchorRange = { from: number; to: number };

export type AnchorResolution =
  | { ok: true; from: number; to: number; moved: boolean }
  | {
      ok: false;
      reason:
        | "no-editor"
        | "no-snippet"
        | "missing"
        | "ambiguous"
        /** Replace/Preview only: the range starts or ends inside a word. */
        | "split-word";
    };

/** One character of document text at [pos, pos+1): "" at block boundaries. */
function charAt(doc: PMNode, pos: number): string {
  if (pos < 0 || pos + 1 > doc.content.size) return "";
  return doc.textBetween(pos, pos + 1, "", " ");
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}_]/u;
/** Joiners that stay inside a word when a letter follows ("watch-keeper", "Reyes's"). */
const WORD_JOINER = /['’\-]/;

function isWordChar(c: string): boolean {
  return c.length > 0 && LETTER_OR_DIGIT.test(c);
}

function isBlankOrBoundary(c: string): boolean {
  return c === "" || /\s/.test(c);
}

/** Shrink [from, to] past leading/trailing whitespace and block boundaries. */
export function shrinkRangeToContent(
  doc: PMNode,
  from: number,
  to: number,
): AnchorRange | null {
  const size = doc.content.size;
  let a = Math.max(0, Math.min(from, size));
  let b = Math.max(a, Math.min(to, size));
  while (a < b && isBlankOrBoundary(charAt(doc, a))) a += 1;
  while (b > a && isBlankOrBoundary(charAt(doc, b - 1))) b -= 1;
  return b > a ? { from: a, to: b } : null;
}

/** When `pos` sits inside a word, the position just after that word; else `pos`. */
export function wordEndAfter(doc: PMNode, pos: number): number {
  if (!isWordChar(charAt(doc, pos - 1))) return pos;
  let p = pos;
  for (;;) {
    const c = charAt(doc, p);
    if (isWordChar(c)) {
      p += 1;
      continue;
    }
    if (WORD_JOINER.test(c) && isWordChar(charAt(doc, p + 1))) {
      p += 2;
      continue;
    }
    return p;
  }
}

/** When `pos` sits inside a word, the position where that word starts; else `pos`. */
export function wordStartBefore(doc: PMNode, pos: number): number {
  if (!isWordChar(charAt(doc, pos))) return pos;
  let p = pos;
  for (;;) {
    const c = charAt(doc, p - 1);
    if (isWordChar(c)) {
      p -= 1;
      continue;
    }
    if (WORD_JOINER.test(c) && isWordChar(charAt(doc, p - 2))) {
      p -= 2;
      continue;
    }
    return p;
  }
}

/** True when [from, to] starts and ends on word boundaries. */
export function isWholeWordRange(doc: PMNode, from: number, to: number): boolean {
  return wordStartBefore(doc, from) === from && wordEndAfter(doc, to) === to;
}

/** Closing punctuation that belongs to the word before it ("burned.", "said,”"). */
const TRAILING_PUNCT = /[.,;:!?…"”’')\]]/;
/** Opening punctuation that belongs to the word after it ("“Fog", "(the"). */
const LEADING_PUNCT = /["“‘'(\[]/;

/**
 * Selection capture: shrink [from, to] past whitespace, then — only where a
 * boundary falls *inside* a word — grow it to the whole word plus punctuation
 * attached to it. A drag that stops at "still bur|ned." captures
 * "still burned." (live-pass 6648a8a: the uncaptured "ned." survived Replace).
 * Boundaries already between words are left exactly as selected.
 */
export function snapRangeToWords(
  doc: PMNode,
  from: number,
  to: number,
): AnchorRange | null {
  const r = shrinkRangeToContent(doc, from, to);
  if (!r) return null;
  let a = r.from;
  let b = r.to;
  const start = wordStartBefore(doc, a);
  if (start !== a) {
    a = start;
    while (a > 0 && LEADING_PUNCT.test(charAt(doc, a - 1))) a -= 1;
  }
  const end = wordEndAfter(doc, b);
  if (end !== b) {
    b = end;
    const size = doc.content.size;
    while (b < size && TRAILING_PUNCT.test(charAt(doc, b))) b += 1;
  }
  return b > a ? { from: a, to: b } : null;
}

/** End of the whitespace-delimited token containing `pos - 1` (≤ `limit`). */
export function tokenEndAfter(doc: PMNode, pos: number, limit: number): number {
  let p = pos;
  if (isBlankOrBoundary(charAt(doc, p - 1))) return p;
  while (p < limit && !isBlankOrBoundary(charAt(doc, p))) p += 1;
  return p;
}

/**
 * All occurrences of `snippet` (whitespace-insensitive; block boundaries count
 * as whitespace) as PM ranges, in document order.
 */
export function findSnippetOccurrences(
  doc: PMNode,
  snippet: string,
): AnchorRange[] {
  const needle = snippet.replace(/\s+/g, " ").trim();
  if (!needle) return [];
  // Flatten text with whitespace runs collapsed; posAt[i] = PM pos of flat[i]
  // (-1 for virtual separators between blocks).
  const flat: string[] = [];
  const posAt: number[] = [];
  const pushSpace = (pos: number) => {
    if (flat.length === 0 || flat[flat.length - 1] === " ") return;
    flat.push(" ");
    posAt.push(pos);
  };
  doc.descendants((node, pos) => {
    if (node.isBlock) {
      pushSpace(-1);
      return true;
    }
    if (node.isText) {
      const t = node.text ?? "";
      for (let i = 0; i < t.length; i++) {
        if (/\s/.test(t[i]!)) pushSpace(pos + i);
        else {
          flat.push(t[i]!);
          posAt.push(pos + i);
        }
      }
      return false;
    }
    if (node.isLeaf) pushSpace(-1);
    return true;
  });
  const hay = flat.join("");
  const out: AnchorRange[] = [];
  let idx = hay.indexOf(needle);
  while (idx >= 0) {
    const from = posAt[idx]!;
    const to = posAt[idx + needle.length - 1]! + 1;
    if (from >= 0 && to > from) out.push({ from, to });
    idx = hay.indexOf(needle, idx + 1);
  }
  return out;
}

function normalize(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Where a History action should apply, given the stored generation-time range
 * and the text it held (`snippet`):
 * 1. Stored range still holds the snippet → that range (whitespace-trimmed).
 * 2. Otherwise the exact snippet nearest the stored position (edits above it
 *    moved it). Ties prefer whole-word matches; a remaining tie — or several
 *    matches with no stored position — is `ambiguous`.
 * 3. No exact match → `missing`. Callers never fall back to the caret silently.
 */
export function resolveAnchorInDoc(
  doc: PMNode,
  storedFrom: number | null | undefined,
  storedTo: number | null | undefined,
  snippet: string,
  opts?: {
    /**
     * Replace / Preview: refuse (`split-word`) when the resolved range starts
     * or ends inside a word — swapping it would leave word fragments behind
     * ("…burned.ned."). Insert before / after are additive and never need this.
     */
    wholeWords?: boolean;
  },
): AnchorResolution {
  const r = resolveAnchorRange(doc, storedFrom, storedTo, snippet);
  if (r.ok && opts?.wholeWords && !isWholeWordRange(doc, r.from, r.to)) {
    return { ok: false, reason: "split-word" };
  }
  return r;
}

function resolveAnchorRange(
  doc: PMNode,
  storedFrom: number | null | undefined,
  storedTo: number | null | undefined,
  snippet: string,
): AnchorResolution {
  if (!snippet.trim()) return { ok: false, reason: "no-snippet" };
  const size = doc.content.size;
  const hasStored =
    storedFrom != null && storedTo != null && storedTo > storedFrom;
  if (hasStored && storedFrom >= 0 && storedTo <= size) {
    const live = doc.textBetween(storedFrom, storedTo, "\n");
    if (normalize(live) === normalize(snippet)) {
      const r = shrinkRangeToContent(doc, storedFrom, storedTo);
      if (r) return { ok: true, from: r.from, to: r.to, moved: false };
    }
  }
  const hits = findSnippetOccurrences(doc, snippet);
  if (hits.length === 0) return { ok: false, reason: "missing" };
  if (hits.length === 1) return { ok: true, ...hits[0]!, moved: true };
  if (!hasStored) return { ok: false, reason: "ambiguous" };
  const ranked = hits
    .map((h) => ({
      h,
      dist: Math.abs(h.from - storedFrom),
      whole: isWholeWordRange(doc, h.from, h.to) ? 0 : 1,
    }))
    .sort((x, y) => x.dist - y.dist || x.whole - y.whole);
  const [best, next] = ranked;
  if (next && next.dist === best!.dist && next.whole === best!.whole) {
    return { ok: false, reason: "ambiguous" };
  }
  return { ok: true, ...best!.h, moved: true };
}

const OPENER = /[“‘(\[]/;
const STRAIGHT_QUOTE = /["']/;

/**
 * Insert after: does the character at `pos` (right after the selection) open
 * something the insert must keep a space before? Curly openers / brackets do;
 * a straight quote does only when a word follows it (`said"Go` vs `in." Then`).
 */
function opensAfterSelection(doc: PMNode, pos: number): boolean {
  const c = charAt(doc, pos);
  if (OPENER.test(c)) return true;
  return STRAIGHT_QUOTE.test(c) && isWordChar(charAt(doc, pos + 1));
}

/**
 * Insert before: does the character at `pos` (right before the selection)
 * close something the insert must keep a space after? Closing punctuation
 * does; a straight quote only when it isn't opening — i.e. something other
 * than a space / block edge / opener precedes it (`"Go."Mara` vs `said, "Fog`).
 */
function closesBeforeSelection(doc: PMNode, pos: number): boolean {
  const c = charAt(doc, pos);
  if (!TRAILING_PUNCT.test(c)) return false;
  if (!STRAIGHT_QUOTE.test(c)) return true;
  const prev = charAt(doc, pos - 1);
  return !isBlankOrBoundary(prev) && !OPENER.test(prev);
}

/**
 * Insert-after position + separators for `text` after [from, to]: the range is
 * trimmed, a selection ending mid-word moves to the end of that word, and
 * exactly one space separates the insert from the words on either side
 * (none before closing punctuation / at a block edge).
 */
export function insertAfterPlan(
  doc: PMNode,
  from: number,
  to: number,
  text: string,
): { at: number; text: string } | null {
  const size = doc.content.size;
  if (to < 0 || to > size) return null;
  const trimmed = shrinkRangeToContent(doc, Math.min(from, to), to);
  const at = wordEndAfter(doc, trimmed ? trimmed.to : to);
  const body = text.replace(/^[ \t]+|[ \t]+$/g, "");
  if (!body) return null;
  const before = charAt(doc, at - 1);
  const after = charAt(doc, at);
  const lead = isBlankOrBoundary(before) ? "" : " ";
  const trail = isWordChar(after) || opensAfterSelection(doc, at) ? " " : "";
  return { at, text: `${lead}${body}${trail}` };
}

/**
 * Insert-before position + separators for `text` before [from, to] — the
 * mirror of `insertAfterPlan`: the range is trimmed, a selection starting
 * mid-word moves to the start of that word, and exactly one space separates
 * the insert from the words on either side (none after opening punctuation /
 * at a block edge). `source` is where the original text starts and ends
 * before the insert (callers add the insert's size to follow it).
 */
export function insertBeforePlan(
  doc: PMNode,
  from: number,
  to: number,
  text: string,
): { at: number; text: string; source: AnchorRange } | null {
  const size = doc.content.size;
  if (from < 0 || from > size || to < 0 || to > size) return null;
  const trimmed = shrinkRangeToContent(doc, Math.min(from, to), Math.max(from, to));
  if (!trimmed) return null;
  const at = wordStartBefore(doc, trimmed.from);
  const body = text.replace(/^[ \t]+|[ \t]+$/g, "");
  if (!body) return null;
  const before = charAt(doc, at - 1);
  const after = charAt(doc, at);
  const lead = isWordChar(before) || closesBeforeSelection(doc, at - 1) ? " " : "";
  const trail = isBlankOrBoundary(after) ? "" : " ";
  return { at, text: `${lead}${body}${trail}`, source: trimmed };
}
