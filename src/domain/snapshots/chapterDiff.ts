import { wordDiff, type DiffPart } from "@/domain/tools/textDiff";

export type ParaDiff =
  | { kind: "same"; text: string }
  | { kind: "add"; text: string }
  | { kind: "del"; text: string }
  | { kind: "change"; parts: DiffPart[] };

const paras = (t: string) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Paragraph LCS, then a word diff inside changed paragraph pairs (cheap on long chapters). */
export function chapterDiff(before: string, after: string): ParaDiff[] {
  const a = paras(before);
  const b = paras(after);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const raw: ParaDiff[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      raw.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i]![j + 1]! >= dp[i + 1]![j]!)) {
      raw.push({ kind: "add", text: b[j++]! });
    } else {
      raw.push({ kind: "del", text: a[i++]! });
    }
  }
  // Inside each run of changed paragraphs, pair the k-th removed paragraph
  // with the k-th added one and word-diff the pair (an edit touching every
  // paragraph still shows word-level marks, not whole paragraphs struck out).
  const out: ParaDiff[] = [];
  let k = 0;
  while (k < raw.length) {
    if (raw[k]!.kind === "same") {
      out.push(raw[k++]!);
      continue;
    }
    const dels: string[] = [];
    const adds: string[] = [];
    while (k < raw.length && raw[k]!.kind !== "same") {
      const r = raw[k++]! as { kind: "add" | "del"; text: string };
      (r.kind === "del" ? dels : adds).push(r.text);
    }
    const pairs = Math.min(dels.length, adds.length);
    for (let x = 0; x < pairs; x++) {
      if (words(dels[x]!) + words(adds[x]!) <= 1200) out.push({ kind: "change", parts: wordDiff(dels[x]!, adds[x]!) });
      else out.push({ kind: "del", text: dels[x]! }, { kind: "add", text: adds[x]! });
    }
    for (const t of dels.slice(pairs)) out.push({ kind: "del", text: t });
    for (const t of adds.slice(pairs)) out.push({ kind: "add", text: t });
  }
  return out;
}

export function diffStats(d: ParaDiff[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const p of d) {
    if (p.kind === "add") added += words(p.text);
    else if (p.kind === "del") removed += words(p.text);
    else if (p.kind === "change")
      for (const x of p.parts) {
        if (x.kind === "add") added += words(x.text);
        else if (x.kind === "del") removed += words(x.text);
      }
  }
  return { added, removed };
}
