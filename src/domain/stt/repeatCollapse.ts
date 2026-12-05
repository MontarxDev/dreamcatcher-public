/**
 * Offline, deterministic repeat / loop collapse for dictated text.
 * No AI, no network. Conservative on purpose: short emphatic repeats, quoted
 * speech and parallel sentences are never touched, and everything removed is
 * returned so the UI can show it and put it back.
 */

export type RepeatLevel = "on" | "off";
export type RepeatKind = "loop" | "duplicate" | "near-duplicate";

export type RemovedRepeat = {
  kind: RepeatKind;
  /** Exactly what was taken out. */
  text: string;
  /** The wording that was kept in its place. */
  keptText: string;
};

export type RepeatResult = { text: string; removed: RemovedRepeat[] };

const MIN_SENTENCE_WORDS = 4;
/** Only sentences this close together count as one being "said twice". */
const SENTENCE_WINDOW = 8;
const SIMILARITY_THRESHOLD = 0.9;
const CONTAINMENT_MIN_WORDS = 6;
const PREFIX_MIN_WORDS = 5;
const ABBREV = new Set(["mr", "mrs", "ms", "dr", "st", "vs", "etc", "jr", "sr", "prof", "mt", "no"]);

export type Sentence = { text: string; gap: string };

/** Split into sentences; `text + gap` of all sentences rebuilds the input. */
export function splitSentences(input: string): Sentence[] {
  const out: Sentence[] = [];
  const re = /[.!?…]+["'”’)\]]*(?=\s|$)/g;
  let start = 0;
  let m: RegExpExecArray | null;
  const push = (end: number) => {
    const raw = input.slice(start, end);
    const body = raw.replace(/\s+$/, "");
    out.push({ text: body, gap: raw.slice(body.length) });
    start = end;
  };
  while ((m = re.exec(input))) {
    const end = m.index + m[0].length;
    const before = input.slice(start, m.index);
    const lastWord = /([A-Za-z]+)$/.exec(before)?.[1]?.toLowerCase();
    if (m[0] === "." && lastWord && ABBREV.has(lastWord) && input[end] === " ") continue;
    let gapEnd = end;
    while (gapEnd < input.length && /\s/.test(input[gapEnd]!)) gapEnd++;
    push(gapEnd);
    re.lastIndex = gapEnd;
  }
  if (start < input.length) push(input.length);
  return out;
}

function words(text: string): string[] {
  return text.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z0-9']+/g) ?? [];
}

function lcsLength(a: string[], b: string[]): number {
  const dp = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j]!, dp[j - 1]!);
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** 0..1 word-level similarity (LCS based), ignoring case and punctuation. */
export function sentenceSimilarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.length === 0 || wb.length === 0) return 0;
  return (2 * lcsLength(wa, wb)) / (wa.length + wb.length);
}

const QUOTE_RE = /["“”]/;

/* ----------------------------- loop collapse ----------------------------- */

type Tok = { key: string; start: number; end: number; quoted: boolean };

function tokenize(text: string): Tok[] {
  const toks: Tok[] = [];
  const re = /[A-Za-z0-9’']+(?:-[A-Za-z0-9]+)*/g;
  let quoteOpen = false;
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    for (; pos < m.index; pos++) {
      const c = text[pos]!;
      if (c === '"') quoteOpen = !quoteOpen;
      else if (c === "“") quoteOpen = true;
      else if (c === "”") quoteOpen = false;
    }
    pos = m.index;
    toks.push({
      key: m[0].toLowerCase().replace(/’/g, "'"),
      start: m.index,
      end: m.index + m[0].length,
      quoted: quoteOpen,
    });
  }
  return toks;
}

const CONTINUATION = new Set(["and then", "and so", "so then", "you know", "i mean", "and and"]);

/** Laughter, knocking, counting: repeated on purpose, so only a huge run is a loop. */
const PROTECTED_WORDS = new Set([
  "ha", "haha", "hee", "ho", "heh", "la", "na", "no", "yes", "oh", "ah", "uh", "bye", "go",
  "knock", "tick", "tock", "ding", "dong", "boom", "bang", "run", "come", "more", "please",
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
]);

function minRepsFor(unit: string[]): number {
  if (unit.length === 1) return PROTECTED_WORDS.has(unit[0]!) ? 12 : 6;
  if (unit.length >= 5) return 3;
  for (let i = 0; i + 1 < unit.length; i++) {
    if (CONTINUATION.has(`${unit[i]} ${unit[i + 1]}`)) return 3;
  }
  return 4;
}

function collapseLoops(text: string, removed: RemovedRepeat[]): string {
  const toks = tokenize(text);
  const cuts: Array<[number, number]> = [];
  let i = 0;
  while (i < toks.length) {
    let hit = false;
    for (let n = 1; n <= 12 && i + 2 * n <= toks.length; n++) {
      if (toks.slice(i, i + n).some((t) => t.quoted)) break;
      const unit = toks.slice(i, i + n).map((t) => t.key);
      let reps = 1;
      while (
        i + (reps + 1) * n <= toks.length &&
        toks
          .slice(i + reps * n, i + (reps + 1) * n)
          .every((t, k) => t.key === unit[k] && !t.quoted)
      ) {
        reps++;
      }
      if (reps >= minRepsFor(unit)) {
        const from = toks[i + n - 1]!.end;
        const to = toks[i + reps * n - 1]!.end;
        cuts.push([from, to]);
        removed.push({
          kind: "loop",
          text: text.slice(toks[i + n]!.start, to),
          keptText: text.slice(toks[i]!.start, toks[i + n - 1]!.end),
        });
        i += reps * n;
        hit = true;
        break;
      }
    }
    if (!hit) i++;
  }
  if (cuts.length === 0) return text;
  let out = "";
  let last = 0;
  for (const [a, b] of cuts) {
    out += text.slice(last, a);
    last = b;
  }
  return out + text.slice(last);
}

/* ---------------------------- sentence repeats ---------------------------- */

type Cand = { s: Sentence; w: string[]; skip: boolean; dead: boolean };

const STOP = new Set([
  "_det", "a", "an", "the", "that", "this", "and", "but", "so", "then", "to", "of", "in", "on", "at",
  "it", "its", "is", "was", "just", "really", "very", "like", "well", "now", "also", "all",
]);
const NEGATIONS = new Set([
  "not", "no", "never", "none", "nothing", "nobody", "neither", "nor", "without", "cannot",
  "can't", "won't", "don't", "didn't", "doesn't", "isn't", "wasn't", "weren't", "aren't",
  "couldn't", "wouldn't", "shouldn't", "hadn't", "hasn't", "haven't",
]);
const NUMBER_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "twenty", "thirty", "forty", "fifty", "hundred", "thousand", "million",
  "first", "second", "third", "half", "double", "twice", "once",
]);

function isPolar(w: string): boolean {
  return NEGATIONS.has(w) || NUMBER_WORDS.has(w) || /\d/.test(w);
}

function count(ws: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of ws) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
}

/** Words of `a` that `b` does not account for (multiset difference). */
function unmatched(a: string[], b: string[]): string[] {
  const left = count(b);
  const out: string[] = [];
  for (const w of a) {
    const n = left.get(w) ?? 0;
    if (n > 0) left.set(w, n - 1);
    else out.push(w);
  }
  return out;
}

function polarKey(ws: string[]): string {
  return ws.filter(isPolar).sort().join(" ");
}

const DETERMINERS = new Set(["a", "an", "the", "this", "that"]);

/** Edit distance is exactly 1? Returns the kind of edit, or null. */
function oneEdit(a: string, b: string): "sub" | "indel" | null {
  if (a === b) return null;
  const d = a.length - b.length;
  if (Math.abs(d) > 1) return null;
  if (d === 0) {
    let diff = -1;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        if (diff >= 0) return null;
        diff = i;
      }
    }
    // A changed first letter is usually a different word (wooden/golden).
    return diff > 0 ? "sub" : null;
  }
  const [s, l] = d < 0 ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1) ? "indel" : null;
}

/** ASR often re-spells a repeated word (plural, one letter). Long words only. */
function sameWordFuzzy(a: string, b: string): boolean {
  if (isPolar(a) || isPolar(b)) return false;
  const e = oneEdit(a, b);
  if (e === "indel") return Math.min(a.length, b.length) >= 5;
  if (e === "sub") return a.length >= 6 && b.length >= 6;
  return false;
}

/**
 * Re-spell `b` so words that are only an ASR variant of a word in `a` read
 * exactly like it, and articles are interchangeable. Negation / number words
 * are never touched. Used for comparing only; the output text is never edited.
 */
function alignTo(a: string[], b: string[]): string[] {
  const exact = new Set(a);
  const used = new Set<string>();
  return b.map((w) => {
    if (DETERMINERS.has(w)) return "_det";
    if (exact.has(w) || w.length < 5) return w;
    const hit = a.find((x) => !used.has(x) && !exact.has(w) && sameWordFuzzy(x, w));
    if (hit) {
      used.add(hit);
      return hit;
    }
    return w;
  });
}

/**
 * Two sentences are "the same thing said twice" only when the shorter one is
 * (nearly) contained in the longer one: the longer adds words, but nothing the
 * shorter says is swapped for something else, and no negation or number differs.
 * Words that are just an ASR re-spelling (the/a, spiral/spirals) count as equal.
 */
function matchKind(a: Cand, b: Cand): "duplicate" | "near-duplicate" | null {
  if (a.w.join(" ") === b.w.join(" ")) return "duplicate";
  if (polarKey(a.w) !== polarKey(b.w)) return null;
  const aw = a.w.map((w) => (DETERMINERS.has(w) ? "_det" : w));
  const bw = alignTo(aw, b.w);
  if (aw.join(" ") === bw.join(" ")) return "near-duplicate";
  const [short, long] = aw.length <= bw.length ? [aw, bw] : [bw, aw];
  const lostFromShort = unmatched(short, long);
  if (lostFromShort.some((w) => !STOP.has(w))) return null;
  if (aw.length === bw.length && unmatched(long, short).some((w) => !STOP.has(w))) return null;
  const lcs = lcsLength(aw, bw);
  const sim = (2 * lcs) / (aw.length + bw.length);
  if (sim >= SIMILARITY_THRESHOLD) return "near-duplicate";
  const min = short.length;
  const max = long.length;
  if (min >= CONTAINMENT_MIN_WORDS && lcs >= 0.9 * min && max <= 2 * min) {
    return "near-duplicate";
  }
  // The speaker restarted the sentence and then finished it.
  if (min >= PREFIX_MIN_WORDS && short.every((w, i) => long[i] === w)) {
    return "near-duplicate";
  }
  return null;
}

function collapseSentences(text: string, removed: RemovedRepeat[]): string {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return text;
  const cands: Cand[] = sentences.map((s) => {
    const w = words(s.text);
    return { s, w, skip: QUOTE_RE.test(s.text) || w.length < MIN_SENTENCE_WORDS, dead: false };
  });
  for (let i = 1; i < cands.length; i++) {
    const cur = cands[i]!;
    if (cur.skip) continue;
    for (let j = i - 1; j >= 0 && i - j <= SENTENCE_WINDOW; j--) {
      const prev = cands[j]!;
      if (prev.skip || prev.dead) continue;
      const kind = matchKind(prev, cur);
      if (!kind) continue;
      if (prev.w.length >= cur.w.length) {
        cur.dead = true;
        removed.push({ kind, text: cur.s.text, keptText: prev.s.text });
      } else {
        prev.dead = true;
        removed.push({ kind, text: prev.s.text, keptText: cur.s.text });
      }
      break;
    }
  }
  if (!cands.some((c) => c.dead)) return text;
  const trailing = sentences[sentences.length - 1]!.gap;
  const kept = cands.filter((c) => !c.dead);
  let out = "";
  kept.forEach((c, idx) => {
    out += c.s.text + (idx === kept.length - 1 ? trailing : c.s.gap);
  });
  return out;
}

export function collapseRepeats(
  text: string,
  opts: { level?: RepeatLevel } = {},
): RepeatResult {
  if ((opts.level ?? "on") === "off" || !text.trim()) return { text, removed: [] };
  const removed: RemovedRepeat[] = [];
  const afterLoops = collapseLoops(text, removed);
  const afterSentences = collapseSentences(afterLoops, removed);
  return { text: afterSentences, removed };
}
