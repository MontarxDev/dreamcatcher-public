/**
 * Lightweight word-level diff for History rewrite cards.
 * Marks tokens present only in `next` as additions (purple).
 */

export type DiffPart = { text: string; kind: "same" | "add" | "del" };

/** Skip full LCS when the DP matrix would exceed this cell count. */
const MAX_LCS_CELLS = 50_000;

/**
 * Word-level LCS diff. Falls back to treating the whole after-text as "add"
 * when the pair is too large for a full DP matrix (avoids multi‑million cell allocs).
 */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.trim().split(/(\s+)/).filter((t) => t.length > 0);
  const b = after.trim().split(/(\s+)/).filter((t) => t.length > 0);
  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return [{ text: after, kind: "add" }];
  if (b.length === 0) return [{ text: before, kind: "del" }];

  // LCS DP on non-whitespace tokens only for speed, then rehydrate
  const aWords = a.filter((t) => !/^\s+$/.test(t));
  const bWords = b.filter((t) => !/^\s+$/.test(t));
  const n = aWords.length;
  const m = bWords.length;

  // Guard: O(n×m) matrix can freeze the UI on long Expand/Describe pairs.
  if (n * m > MAX_LCS_CELLS) {
    return [
      { text: before.trim(), kind: "del" },
      { text: " ", kind: "same" },
      { text: after.trim(), kind: "add" },
    ];
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (aWords[i] === bWords[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (aWords[i] === bWords[j]) {
      parts.push({ text: bWords[j], kind: "same" });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      parts.push({ text: aWords[i], kind: "del" });
      i++;
    } else {
      parts.push({ text: bWords[j], kind: "add" });
      j++;
    }
  }
  while (i < n) {
    parts.push({ text: aWords[i], kind: "del" });
    i++;
  }
  while (j < m) {
    parts.push({ text: bWords[j], kind: "add" });
    j++;
  }

  // Join with spaces between word tokens
  const out: DiffPart[] = [];
  for (let k = 0; k < parts.length; k++) {
    if (k > 0) out.push({ text: " ", kind: "same" });
    out.push(parts[k]);
  }
  return out;
}
