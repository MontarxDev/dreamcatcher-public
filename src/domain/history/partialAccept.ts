/**
 * Partial accept (tester round, item 14): the writer highlights part of an AI
 * rewrite and keeps only the changes inside that highlight; everything else
 * stays as they wrote it.
 *
 * Word alignment (LCS) between original and suggestion groups the edits into
 * hunks. A hunk is taken from the suggestion when its new words touch the
 * highlight (a pure deletion: when it sits strictly inside the highlight);
 * otherwise the original words stay. Whitespace travels with each word, so
 * paragraph breaks survive.
 */

type Tok = { raw: string; key: string; start: number; end: number };

const MAX_CELLS = 250_000;

function tokens(text: string): Tok[] {
  const out: Tok[] = [];
  const re = /\S+\s*/g;
  const lead = /^\s*/.exec(text)?.[0] ?? "";
  if (lead) out.push({ raw: lead, key: "", start: 0, end: lead.length });
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push({ raw: m[0], key: m[0].trim(), start: m.index, end: m.index + m[0].length });
  }
  return out.filter((t) => t.key || t.raw);
}

type Op = { kind: "same"; a: Tok } | { kind: "del"; a: Tok } | { kind: "add"; b: Tok };

function align(a: Tok[], b: Tok[]): Op[] | null {
  const n = a.length;
  const m = b.length;
  if (n * m > MAX_CELLS) return null;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = a[i]!.key === b[j]!.key ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i]!.key === b[j]!.key) {
      ops.push({ kind: "same", a: a[i]! });
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i]![j + 1]! >= dp[i + 1]![j]!)) {
      ops.push({ kind: "add", b: b[j++]! });
    } else {
      ops.push({ kind: "del", a: a[i++]! });
    }
  }
  return ops;
}

/**
 * Original text with only the suggestion's edits inside `[selStart, selEnd)`
 * (offsets into `suggestion`) applied. `null` when the pair is too large to
 * align — the caller falls back to the full suggestion.
 */
export function mergePartialRewrite(
  original: string,
  suggestion: string,
  selStart: number,
  selEnd: number,
): string | null {
  const ops = align(tokens(original), tokens(suggestion));
  if (!ops) return null;
  let out = "";
  let k = 0;
  let cursor = 0; // suggestion offset at the current op
  while (k < ops.length) {
    const op = ops[k]!;
    if (op.kind === "same") {
      out += op.a.raw;
      cursor = op.a.end; // approximate; updated by adds below
      k++;
      continue;
    }
    const hunk: Op[] = [];
    while (k < ops.length && ops[k]!.kind !== "same") hunk.push(ops[k++]!);
    const adds = hunk.filter((h): h is Extract<Op, { kind: "add" }> => h.kind === "add");
    const dels = hunk.filter((h): h is Extract<Op, { kind: "del" }> => h.kind === "del");
    let take: boolean;
    if (adds.length) {
      take = adds.some((h) => h.b.start < selEnd && h.b.end > selStart);
      cursor = adds[adds.length - 1]!.b.end;
    } else {
      take = cursor > selStart && cursor < selEnd;
    }
    out += take ? adds.map((h) => h.b.raw).join("") : dels.map((h) => h.a.raw).join("");
  }
  return out;
}

/** Where the highlighted text sits in the suggestion (whitespace-tolerant). */
export function locateHighlight(suggestion: string, highlighted: string): { start: number; end: number } | null {
  const h = highlighted.trim();
  if (!h) return null;
  const exact = suggestion.indexOf(h);
  if (exact >= 0) return { start: exact, end: exact + h.length };
  const words = h.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = new RegExp(words.join("[\\s*_]+")).exec(suggestion);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}
