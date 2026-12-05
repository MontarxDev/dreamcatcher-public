/**
 * Deterministic, offline "disfluency cleanup" for dictated text.
 *
 * No AI, no network, no randomness: plain token rules. Designed to be
 * conservative — when a rule is not confident it leaves the words alone,
 * and anything that could be a legitimate repeat ("very very", "had had",
 * "that that was", "No, no, no", "bye-bye", a repeated proper name) is kept.
 *
 * Levels:
 *  - "off":   keep verbatim (only recognizer artefacts like "[Music]" go).
 *  - "light": fillers (um/uh/er/hmm, set-off "you know"/"like"), stutter
 *             repeats ("I I I", "b-b-but", "w- want") and clear phrase
 *             restarts ("I want to I want to").
 *  - "full":  light + conservative false-start / self-correction removal
 *             ("He opened the, no wait, he closed the door").
 */

export type DisfluencyLevel = "off" | "light" | "full";

export type DisfluencyOptions = {
  level: DisfluencyLevel;
  /** Words that must never be removed or collapsed (case-insensitive). */
  keepWords?: string[];
  /** Extra words/phrases to always remove (case-insensitive). Keep wins. */
  removeWords?: string[];
};

type Chunk = { lead: string; core: string; trail: string };

const NON_SPEECH_WORDS =
  "music|applause|laughter|laughs|laughing|silence|noise|inaudible|blank_audio|sighs|sigh|coughs|cough|singing|clapping|crosstalk|static|typing";

/** Remove recognizer artefacts that are not speech. Applied at every level. */
export function stripNonSpeechTags(text: string): string {
  let t = text;
  // Whisper emits [Music], [BLANK_AUDIO], [MUS], [ Silence ] … never real speech.
  t = t.replace(/\[[^\]\n]{1,30}\]/g, " ");
  t = t.replace(new RegExp(`\\((?:${NON_SPEECH_WORDS})\\)`, "gi"), " ");
  t = t.replace(new RegExp(`\\*(?:${NON_SPEECH_WORDS})\\*`, "gi"), " ");
  return t.replace(/\s+/g, " ").trim();
}

const FILLER_RE = /^(?:u+m+|u+h+m*|e+r+m+|er|h+m+|m{2,}|a+h+)$/i;
const SENTENCE_END_RE = /[.!?…;:]/;
const QUOTE_RE = /["“”‘’]/;

/** Words after which a comma is a natural discourse break — keep that comma. */
const OPENERS = new Set([
  "so", "well", "and", "but", "now", "then", "okay", "ok", "anyway", "yes",
  "no", "oh", "however", "actually", "basically", "honestly", "first", "next",
  "finally", "also", "still", "yet", "alright", "right",
]);

/** Single words that can legitimately be doubled — never collapsed. */
const LEGIT_DOUBLE = new Set([
  "very", "really", "had", "is", "no", "yes", "well", "so", "bye", "ha", "knock",
  "going", "much", "many", "chop", "tick", "tock", "ding", "dong", "boom",
  "hush", "tut", "far", "long", "more", "ever",
]);

/** Subject/determiner starts that follow a stuttered "that that". */
const CLAUSE_STARTERS = new Set([
  "the", "a", "an", "she", "he", "it", "they", "we", "i", "you", "there",
  "my", "his", "her", "their", "our", "this",
]);

/** Closed-class words that may be repeated as a 2-word phrase stutter. */
const FUNCTION_WORDS = new Set([
  "i", "we", "you", "he", "she", "they", "it", "the", "a", "an", "to", "of",
  "in", "on", "at", "and", "but", "so", "going", "was", "is", "are", "am",
  "i'm", "it's", "that", "there", "my", "his", "her", "our", "their", "want",
  "wanted", "will", "would", "can", "could", "should", "do", "don't", "have",
  "has", "not", "for", "with", "if", "then", "as", "be", "been", "just",
  "we're", "you're", "they're", "he's", "she's", "that's", "what", "when",
  "where", "who", "how", "because", "or", "i'll", "i've", "i'd",
]);

/** Words that, right before a comma + restart, show an abandoned clause. */
const DANGLING = new Set([
  "the", "a", "an", "to", "of", "in", "on", "at", "and", "but", "that", "his",
  "her", "their", "my", "our", "with", "for", "was", "is", "were", "are",
  "going", "who", "which", "if", "as", "by", "from", "into", "i", "he", "she",
  "they", "we",
]);
const SUBJECT_PRONOUNS = new Set(["he", "she", "they", "it", "i", "we", "you"]);

const CUES: string[][] = [
  ["no", "wait"],
  ["wait", "no"],
  ["scratch", "that"],
  ["or", "rather"],
  ["actually", "no"],
  ["sorry"],
  ["i", "mean"],
];
const CUES_NEEDING_COMMA = new Set(["no wait", "wait no", "scratch that", "or rather", "actually no", "sorry"]);

const SHORT_FULL_WORDS = new Set([
  "i", "we", "you", "he", "she", "they", "it", "the", "a", "an", "and", "but", "to", "my",
]);

function lc(s: string): string {
  return s.toLowerCase().replace(/[’]/g, "'");
}

function tokenize(text: string): Chunk[] {
  const out: Chunk[] = [];
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    const m = raw.match(/^([("“‘[*]*)(.*?)([,.;:!?…)"”’\]*\-–—]*)$/);
    if (!m) {
      out.push({ lead: "", core: raw, trail: "" });
      continue;
    }
    const [, lead, core, trail] = m as unknown as [string, string, string, string];
    if (core === "" && out.length > 0) {
      // standalone punctuation — glue to previous chunk
      out[out.length - 1]!.trail += lead + trail;
      continue;
    }
    out.push({ lead, core, trail });
  }
  return out;
}

function render(chunks: Chunk[]): string {
  return chunks
    .map((c) => c.lead + c.core + c.trail)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasTerminal(c: Chunk | undefined): boolean {
  return !!c && SENTENCE_END_RE.test(c.trail.replace(/["”’)\]*]/g, ""));
}

function hasComma(c: Chunk | undefined): boolean {
  return !!c && c.trail.includes(",");
}

function stripComma(trail: string): string {
  return trail.replace(",", "");
}

function isLetterWord(core: string): boolean {
  return /^[A-Za-z][A-Za-z']*$/.test(core.replace(/’/g, "'"));
}

function quotesBalanced(text: string): boolean {
  const n = (text.match(/["“”]/g) ?? []).length;
  return n > 0 && n % 2 === 0;
}

type Ctx = {
  keep: Set<string>;
  remove: Set<string>;
  removePhrases: string[][];
  balancedQuotes: boolean;
  changed: boolean;
};

function removeRange(chunks: Chunk[], i: number, len: number, ctx: Ctx): void {
  const first = chunks[i]!;
  const last = chunks[i + len - 1]!;
  const prev = i > 0 ? chunks[i - 1] : undefined;
  const next = chunks[i + len];
  const terminalMatch = last.trail.match(/[.!?…]+/);
  const comma = last.trail.includes(",");
  if (prev) {
    if (terminalMatch) {
      if (!hasTerminal(prev)) {
        prev.trail = stripComma(prev.trail) + terminalMatch[0];
      }
    } else if (comma && hasComma(prev)) {
      // "So, uh, she…" keeps the opener's comma; "pier and, uh, counted" drops it.
      const prevPrev = chunks[i - 2];
      const prevAtStart = i - 1 === 0 || hasTerminal(prevPrev);
      if (!(prevAtStart && OPENERS.has(lc(prev.core)))) {
        prev.trail = stripComma(prev.trail);
      }
    }
    if (ctx.balancedQuotes && /["”’)]/.test(last.trail)) {
      const closers = last.trail.replace(/[^"”’)]/g, "");
      prev.trail += closers;
    }
  }
  if (next && ctx.balancedQuotes && /["“‘(]/.test(first.lead)) {
    next.lead = first.lead.replace(/[^"“‘(]/g, "") + next.lead;
  }
  chunks.splice(i, len);
  ctx.changed = true;
}

function isFillerWord(core: string, ctx: Ctx): boolean {
  const w = lc(core);
  if (ctx.keep.has(w)) return false;
  if (ctx.remove.has(w)) return true;
  if (FILLER_RE.test(w)) return true;
  if (w.includes("-")) {
    const parts = w.split("-").filter(Boolean);
    return (
      parts.length > 1 &&
      parts.every((p) => !ctx.keep.has(p) && FILLER_RE.test(p))
    );
  }
  return false;
}

function removeFillers(chunks: Chunk[], ctx: Ctx): void {
  let i = 0;
  while (i < chunks.length) {
    const c = chunks[i]!;
    const prev = chunks[i - 1];
    const sentenceStart = i === 0 || hasTerminal(prev);

    // user phrases
    let consumed = 0;
    for (const ph of ctx.removePhrases) {
      if (ph.length < 2 || i + ph.length > chunks.length) continue;
      if (ph.every((w, k) => lc(chunks[i + k]!.core) === w) && !ph.some((w) => ctx.keep.has(w))) {
        consumed = ph.length;
        break;
      }
    }
    if (consumed) {
      removeRange(chunks, i, consumed, ctx);
      continue;
    }

    const w = lc(c.core);
    if (c.core && isFillerWord(c.core, ctx)) {
      // sentence-initial "Ah," is a real interjection; mid-sentence "ah" is noise
      if (/^a+h+$/.test(w) && sentenceStart && !ctx.remove.has(w)) {
        i++;
        continue;
      }
      removeRange(chunks, i, 1, ctx);
      continue;
    }

    // "you know" set off as a filler
    if (
      w === "you" &&
      !ctx.keep.has("you") &&
      !ctx.keep.has("know") &&
      lc(chunks[i + 1]?.core ?? "") === "know" &&
      (hasComma(chunks[i + 1]) || hasTerminal(chunks[i + 1])) &&
      (i === 0 || hasComma(prev) || hasTerminal(prev))
    ) {
      removeRange(chunks, i, 2, ctx);
      continue;
    }

    // "like" only when commas set it off on both sides
    if (
      w === "like" &&
      !ctx.keep.has("like") &&
      hasComma(c) &&
      hasComma(prev) &&
      !hasTerminal(prev)
    ) {
      removeRange(chunks, i, 1, ctx);
      continue;
    }
    i++;
  }
}

function sameCore(a: Chunk, b: Chunk): boolean {
  return a.core !== "" && lc(a.core) === lc(b.core);
}

function betweenOk(a: Chunk): boolean {
  // copies may be joined by a comma/hyphen only — never a sentence end or quote
  return !hasTerminal(a) && !QUOTE_RE.test(a.trail);
}

function collapsePartialWords(chunks: Chunk[], ctx: Ctx): void {
  // 1. hyphen-chained: b-b-but, cap-cap-captain, T-t-tell, I-I-I
  for (const c of chunks) {
    if (!c.core.includes("-")) continue;
    const parts = c.core.split("-");
    if (parts.length < 2 || parts.some((p) => p === "")) continue;
    const last = parts[parts.length - 1]!;
    const heads = parts.slice(0, -1);
    const lastL = lc(last);
    if (ctx.keep.has(lastL)) continue;
    const ok = heads.every((h) => {
      const hl = lc(h);
      if (hl === lastL) return SHORT_FULL_WORDS.has(hl);
      return hl.length < lastL.length && lastL.startsWith(hl);
    });
    if (!ok) continue;
    const upper = heads[0]![0] === heads[0]![0]!.toUpperCase() && /[A-Z]/.test(heads[0]![0]!);
    c.core = upper && !/^[A-Z]/.test(last) ? last[0]!.toUpperCase() + last.slice(1) : last;
    ctx.changed = true;
  }
  // 2. spaced fragments: "w- want"
  for (let i = 0; i < chunks.length - 1; i++) {
    const c = chunks[i]!;
    const n = chunks[i + 1]!;
    if (!/^[-–—]+$/.test(c.trail) || !c.core || c.core.includes("-")) continue;
    const f = lc(c.core);
    const nl = lc(n.core);
    if (ctx.keep.has(nl)) continue;
    if (f.length < nl.length && nl.startsWith(f) && isLetterWord(c.core)) {
      n.lead = c.lead + n.lead;
      if (/^[A-Z]/.test(c.core) && /^[a-z]/.test(n.core)) {
        n.core = n.core[0]!.toUpperCase() + n.core.slice(1);
      }
      chunks.splice(i, 1);
      ctx.changed = true;
      i--;
    }
  }
}

function collapseSingleRepeats(chunks: Chunk[], ctx: Ctx): void {
  let i = 0;
  while (i < chunks.length) {
    const c = chunks[i]!;
    const w = lc(c.core);
    if (!c.core || !isLetterWord(c.core) || ctx.keep.has(w) || LEGIT_DOUBLE.has(w)) {
      i++;
      continue;
    }
    let j = i;
    while (
      j + 1 < chunks.length &&
      sameCore(chunks[j]!, chunks[j + 1]!) &&
      betweenOk(chunks[j]!) &&
      !chunks[j + 1]!.lead
    ) {
      j++;
    }
    if (j === i) {
      i++;
      continue;
    }
    // A repeated capitalized name mid-sentence ("Bora Bora") is kept.
    const midSentence = i > 0 && !hasTerminal(chunks[i - 1]);
    if (midSentence && /^[A-Z]/.test(c.core) && w !== "i") {
      i = j + 1;
      continue;
    }
    if (w === "that") {
      const after = lc(chunks[j + 1]?.core ?? "");
      if (!CLAUSE_STARTERS.has(after)) {
        i = j + 1;
        continue;
      }
    }
    // keep first copy's lead/core, last copy's trail
    chunks[i]!.trail = chunks[j]!.trail;
    chunks.splice(i + 1, j - i);
    ctx.changed = true;
    i++;
  }
}

function collapsePhraseRepeats(chunks: Chunk[], ctx: Ctx): void {
  let again = true;
  while (again) {
    again = false;
    outer: for (let n = 6; n >= 2; n--) {
      for (let i = 0; i + 2 * n <= chunks.length; i++) {
        let match = true;
        for (let k = 0; k < n; k++) {
          const a = chunks[i + k]!;
          const b = chunks[i + n + k]!;
          if (!sameCore(a, b) || ctx.keep.has(lc(a.core))) {
            match = false;
            break;
          }
          if (k < n - 1 && (hasTerminal(a) || QUOTE_RE.test(a.trail))) {
            match = false;
            break;
          }
        }
        if (!match) continue;
        const lastOfFirst = chunks[i + n - 1]!;
        if (hasTerminal(lastOfFirst) || QUOTE_RE.test(lastOfFirst.trail)) continue;
        const words = chunks.slice(i, i + n).map((c) => lc(c.core));
        if (!words.every((w) => isLetterWord(w))) continue;
        if (n === 2) {
          // short phrases: closed-class words only, and no comma between copies
          if (!words.every((w) => FUNCTION_WORDS.has(w))) continue;
          if (hasComma(lastOfFirst)) continue;
        }
        // drop first copy; the second copy keeps its own trail
        const lead = chunks[i]!.lead;
        const cap = /^[A-Z]/.test(chunks[i]!.core) && /^[a-z]/.test(chunks[i + n]!.core);
        chunks.splice(i, n);
        if (lead) chunks[i]!.lead = lead + chunks[i]!.lead;
        if (cap) chunks[i]!.core = chunks[i]!.core[0]!.toUpperCase() + chunks[i]!.core.slice(1);
        ctx.changed = true;
        again = true;
        break outer;
      }
    }
  }
}

function clauseStart(chunks: Chunk[], idx: number): number {
  for (let k = idx - 1; k >= 0; k--) {
    if (hasTerminal(chunks[k])) return k + 1;
  }
  return 0;
}

function hasQuote(chunks: Chunk[], from: number, to: number): boolean {
  for (let k = from; k <= to && k < chunks.length; k++) {
    const c = chunks[k]!;
    if (QUOTE_RE.test(c.lead) || QUOTE_RE.test(c.trail)) return true;
  }
  return false;
}

function dropFalseStarts(chunks: Chunk[], ctx: Ctx): void {
  let again = true;
  let guard = 0;
  while (again && guard++ < 50) {
    again = false;

    // A. explicit cues ("no wait", "sorry", "I mean", "scratch that", "or rather")
    for (let c = 1; c < chunks.length && !again; c++) {
      for (const cue of CUES) {
        if (c + cue.length > chunks.length) continue;
        if (!cue.every((w, k) => lc(chunks[c + k]!.core) === w)) continue;
        if (cue.some((w) => ctx.keep.has(w))) continue;
        const prev = chunks[c - 1]!;
        if (!hasComma(prev) || hasTerminal(prev)) continue;
        const s = clauseStart(chunks, c);
        if (s >= c) continue;
        const cueLast = chunks[c + cue.length - 1]!;
        const r0 = c + cue.length;
        if (r0 >= chunks.length) continue;
        const key = cue.join(" ");
        const cueComma = hasComma(cueLast) && !hasTerminal(cueLast);
        // find end of replacement: next chunk with a comma/terminal
        let rEnd = r0;
        while (rEnd < chunks.length - 1 && !hasComma(chunks[rEnd]) && !hasTerminal(chunks[rEnd])) rEnd++;
        if (hasQuote(chunks, s, rEnd)) continue;

        // (i) clause restart: replacement begins with the clause's first word
        if (sameCore(chunks[r0]!, chunks[s]!) && c - s >= 1 && rEnd - r0 >= 1) {
          chunks.splice(s, r0 - s);
          ctx.changed = true;
          again = true;
          break;
        }
        // (ii) word-level swap: "at five, scratch that, at six" / "Tuesday, I mean Wednesday,"
        if (CUES_NEEDING_COMMA.has(key) && !cueComma) continue;
        if (!cueComma && key !== "i mean") continue;
        const k = rEnd - r0 + 1;
        if (k > 4 || c - k < s) continue;
        if (!isLetterWord(chunks[r0]!.core) && !/^\d/.test(chunks[r0]!.core)) continue;
        const target = chunks.slice(c - k, c);
        if (target.some((t, idx) => idx < k - 1 && hasTerminal(t))) continue;
        const repl = chunks.slice(r0, r0 + k);
        // the replacement must look like the thing it replaces: same first word
        // class (both start with the same function word) or the same length of 1
        const sameShape =
          k === 1 || lc(target[0]!.core) === lc(repl[0]!.core);
        if (!sameShape) continue;
        const outTrail = repl[k - 1]!.trail;
        const merged: Chunk[] = repl.map((r) => ({ ...r }));
        merged[0]!.lead = target[0]!.lead + merged[0]!.lead;
        const first = merged[0]!;
        if (/^[A-Z]/.test(target[0]!.core) && /^[a-z]/.test(first.core)) {
          first.core = first.core[0]!.toUpperCase() + first.core.slice(1);
        }
        merged[k - 1]!.trail = outTrail;
        chunks.splice(c - k, k + cue.length + k, ...merged);
        ctx.changed = true;
        again = true;
        break;
      }
    }
    if (again) continue;

    // B. cue-less abandoned clause: "She walked to the, she ran to the market"
    for (let c = 1; c < chunks.length; c++) {
      const prev = chunks[c - 1]!;
      if (!hasComma(prev) || hasTerminal(prev)) continue;
      if (!DANGLING.has(lc(prev.core)) || ctx.keep.has(lc(prev.core))) continue;
      const s = clauseStart(chunks, c);
      if (s >= c) continue;
      const nx = lc(chunks[c]!.core);
      const restart = sameCore(chunks[c]!, chunks[s]!) || SUBJECT_PRONOUNS.has(nx);
      if (!restart) continue;
      if (c - s < 2) continue;
      if (hasQuote(chunks, s, c)) continue;
      // there must be a real clause after the restart
      if (chunks.length - c < 3) continue;
      chunks.splice(s, c - s);
      ctx.changed = true;
      again = true;
      break;
    }
  }
}

function tidy(text: string): string {
  return text
    .replace(/,(\s*,)+/g, ",")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/^\s*[,;:]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function capitalize(text: string): string {
  let t = text.replace(/^([("“‘\[*]*)([a-z])/, (_, q: string, c: string) => q + c.toUpperCase());
  t = t.replace(/([.!?]["”’)]?\s+["“‘(]?)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return t;
}

/**
 * Clean dictated text. Deterministic and offline.
 * Non-speech recognizer tags are removed at every level.
 */
export function cleanDisfluencies(
  raw: string,
  opts: DisfluencyOptions = { level: "light" },
): string {
  const base = stripNonSpeechTags(raw);
  if (!base || opts.level === "off") return base;

  const keep = new Set((opts.keepWords ?? []).map((w) => lc(w.trim())).filter(Boolean));
  const removeAll = (opts.removeWords ?? [])
    .map((w) => lc(w.trim()))
    .filter((w) => w && !keep.has(w));
  const ctx: Ctx = {
    keep,
    remove: new Set(removeAll.filter((w) => !w.includes(" "))),
    removePhrases: removeAll.filter((w) => w.includes(" ")).map((w) => w.split(/\s+/)),
    balancedQuotes: quotesBalanced(base),
    changed: false,
  };

  const chunks = tokenize(base);
  removeFillers(chunks, ctx);
  collapsePartialWords(chunks, ctx);
  collapseSingleRepeats(chunks, ctx);
  collapsePhraseRepeats(chunks, ctx);
  if (opts.level === "full") dropFalseStarts(chunks, ctx);

  if (!ctx.changed) return base;
  const out = capitalize(tidy(render(chunks)));
  return out;
}
