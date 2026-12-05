/**
 * Repetition checker (offline, no model): finds a word echoed close to itself,
 * three-word phrases used again and again in a chapter, and words on the
 * writer's own watch list. Pure: positions are offsets into the given text.
 */

export const ECHO_WINDOW_WORDS = 120;
export const PHRASE_MIN_COUNT = 3;

const STOP = new Set(
  (
    "the a an and or but if then than that this these those with without from into onto upon about above below over under " +
    "was were is are be been being have has had do does did not no nor so too very just can could would should will shall may might must " +
    "his her hers him he she they them their theirs its it we us our you your yours i me my mine of to in on at by for as up out off down " +
    "what when where which who whom whose why how all any some each every more most other such only own same there here back still even " +
    "said says say like then again around through after before while because against between into toward towards"
  ).split(/\s+/),
);

export type RepetitionHit = { from: number; to: number; word: string; reason: "echo" | "phrase" | "watch"; count: number };

type Tok = { w: string; lower: string; from: number; to: number; capitalized: boolean; sentenceStart: boolean };

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  const re = /[\p{L}][\p{L}'’-]*/gu;
  let m: RegExpExecArray | null;
  let lastEnd = 0;
  while ((m = re.exec(text))) {
    const between = text.slice(lastEnd, m.index);
    const sentenceStart = out.length === 0 || /[.!?]["”’)]*\s*$/.test(between) || /\n/.test(between);
    out.push({
      w: m[0],
      lower: m[0].toLowerCase().replace(/[’']s$/, ""),
      from: m.index,
      to: m.index + m[0].length,
      capitalized: /^\p{Lu}/u.test(m[0]),
      sentenceStart,
    });
    lastEnd = m.index + m[0].length;
  }
  return out;
}

export function parseWatchList(raw: string): string[] {
  return [...new Set(raw.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean))];
}

export function findRepetitions(
  text: string,
  opts: { watch?: string[]; ignore?: string[]; window?: number } = {},
): RepetitionHit[] {
  const toks = tokenize(text);
  const window = opts.window ?? ECHO_WINDOW_WORDS;
  const ignore = new Set((opts.ignore ?? []).map((w) => w.toLowerCase()));
  // Names: words that are always capitalized (Mara, Old Harbor) are not echoes.
  const lowerUse = new Set(toks.filter((t) => !t.capitalized).map((t) => t.lower));
  const names = new Set(toks.filter((t) => t.capitalized && !lowerUse.has(t.lower)).map((t) => t.lower));
  const hits = new Map<number, RepetitionHit>();

  // 1. Echoes: same content word again within the window.
  const lastSeen = new Map<string, number[]>();
  toks.forEach((t, i) => {
    if (t.lower.length < 4 || STOP.has(t.lower) || names.has(t.lower) || ignore.has(t.lower)) return;
    const seen = (lastSeen.get(t.lower) ?? []).filter((j) => i - j <= window);
    if (seen.length >= 1) {
      const count = seen.length + 1;
      for (const j of [...seen, i]) {
        const k = toks[j]!;
        hits.set(k.from, { from: k.from, to: k.to, word: k.lower, reason: "echo", count });
      }
    }
    seen.push(i);
    lastSeen.set(t.lower, seen);
  });

  // 2. Three-word phrases repeated in the chapter.
  const grams = new Map<string, number[]>();
  for (let i = 0; i + 2 < toks.length; i++) {
    const g = [toks[i]!, toks[i + 1]!, toks[i + 2]!];
    if (g.every((x) => STOP.has(x.lower))) continue;
    const key = g.map((x) => x.lower).join(" ");
    grams.set(key, [...(grams.get(key) ?? []), i]);
  }
  for (const [key, starts] of grams) {
    if (starts.length < PHRASE_MIN_COUNT) continue;
    for (const s of starts) {
      const a = toks[s]!;
      const b = toks[s + 2]!;
      hits.set(a.from, { from: a.from, to: b.to, word: key, reason: "phrase", count: starts.length });
    }
  }

  // 3. Watch list (single words or short phrases), every use.
  const lowerText = text.toLowerCase();
  for (const w of opts.watch ?? []) {
    const re = new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "gu");
    const all = [...lowerText.matchAll(re)];
    for (const m of all) hits.set(m.index!, { from: m.index!, to: m.index! + m[0].length, word: w, reason: "watch", count: all.length });
  }

  // Drop hits nested inside an earlier, longer hit.
  const sorted = [...hits.values()].sort((a, b) => a.from - b.from || b.to - a.to);
  const out: RepetitionHit[] = [];
  let end = -1;
  for (const h of sorted) {
    if (h.from < end) continue;
    out.push(h);
    end = h.to;
  }
  return out;
}

export function repetitionTitle(h: RepetitionHit): string {
  if (h.reason === "watch") return `On your watch list (${h.count} in this chapter)`;
  if (h.reason === "phrase") return `This phrase appears ${h.count} times in this chapter`;
  return `“${h.word}” is used ${h.count} times close together`;
}
