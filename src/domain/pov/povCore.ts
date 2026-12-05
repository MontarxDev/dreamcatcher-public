/**
 * Change point of view — pure helpers (no stores, no AI): chunking at scene /
 * paragraph breaks, dialogue masking, per-chapter ledger, hashes, estimates.
 */

export type PovTarget = "first" | "second" | "third-limited" | "third-omniscient";

export const POV_LABELS: Record<PovTarget, string> = {
  first: "First person (I)",
  second: "Second person (you)",
  "third-limited": "Third person limited (she/he/they, one character)",
  "third-omniscient": "Third person omniscient",
};

export const POV_SHORT: Record<PovTarget, string> = {
  first: "First person",
  second: "Second person",
  "third-limited": "Third limited",
  "third-omniscient": "Third omniscient",
};

export const CHUNK_MIN_WORDS = 600;
export const CHUNK_MAX_WORDS = 900;
export const LEDGER_TAIL_WORDS = 150;

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

export function splitParagraphs(plain: string): string[] {
  return plain
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** `***`, `* * *`, `#`, `~~~`, `---` and similar scene breaks. */
export function isSceneBreak(p: string): boolean {
  return /^\s*([*#~\-–—•]\s*){1,5}\s*$/.test(p);
}

/**
 * 600–900 word chunks: prefer to end at a scene break once ≥600 words, never
 * exceed 900 unless a single paragraph is longer. Joining chunks with a blank
 * line gives back the same paragraphs.
 */
export function chunkForPov(plain: string): string[] {
  const paras = splitParagraphs(plain);
  const out: string[] = [];
  let cur: string[] = [];
  let n = 0;
  const flush = () => {
    if (cur.length) out.push(cur.join("\n\n"));
    cur = [];
    n = 0;
  };
  for (const p of paras) {
    const w = words(p);
    if (n > 0 && n + w > CHUNK_MAX_WORDS) flush();
    cur.push(p);
    n += w;
    if (isSceneBreak(p) && n >= CHUNK_MIN_WORDS) flush();
  }
  flush();
  return out;
}

const DIALOGUE_RE = /“[^”]*”|"[^"\n]*"/g;
const TOKEN_RE = /⟦D(\d+)⟧/g;

export type Masked = { text: string; lines: string[] };

/** Swap every quoted line for ⟦Dn⟧ so the model cannot touch dialogue. */
export function maskDialogue(text: string): Masked {
  const lines: string[] = [];
  const masked = text.replace(DIALOGUE_RE, (m) => {
    lines.push(m);
    return `⟦D${lines.length}⟧`;
  });
  return { text: masked, lines };
}

/** True when every token is present exactly once (and no stray ones). */
export function tokensIntact(out: string, count: number): boolean {
  const seen = new Map<number, number>();
  for (const m of out.matchAll(TOKEN_RE)) {
    const k = Number(m[1]);
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  if (seen.size !== count) return false;
  for (let i = 1; i <= count; i++) if (seen.get(i) !== 1) return false;
  return true;
}

export function restoreDialogue(out: string, lines: string[]): string {
  return out.replace(TOKEN_RE, (m, k: string) => lines[Number(k) - 1] ?? m);
}

export type PovLedger = {
  narrator: string;
  person: PovTarget;
  tense: "past" | "present";
  pronounMap: Record<string, string>;
  prevTail: string;
};

/** Guess tense from common verbs (heuristic; the model is told to keep it). */
export function detectTense(plain: string): "past" | "present" {
  const past = (plain.match(/\b(was|were|had|said|walked|looked|felt|thought|turned)\b/gi) ?? []).length;
  const present = (plain.match(/\b(is|are|has|says|walks|looks|feels|thinks|turns)\b/gi) ?? []).length;
  return present > past * 1.3 ? "present" : "past";
}

export function pronounMapFor(target: PovTarget, narrator: string): Record<string, string> {
  switch (target) {
    case "first":
      return { [narrator]: "I / me / my / mine / myself (narration only)" };
    case "second":
      return { [narrator]: "you / your / yours / yourself (narration only)" };
    case "third-limited":
      return { [narrator]: `${narrator} / she·he·they as before; only ${narrator}'s thoughts and senses` };
    case "third-omniscient":
      return { [narrator]: `${narrator} by name or pronoun; the narrator may enter any character's mind` };
  }
}

export function lastWords(text: string, n: number): string {
  const w = text.split(/\s+/).filter(Boolean);
  return w.slice(Math.max(0, w.length - n)).join(" ");
}

export function newLedger(target: PovTarget, narrator: string, plain: string): PovLedger {
  return {
    narrator,
    person: target,
    tense: detectTense(plain),
    pronounMap: pronounMapFor(target, narrator),
    prevTail: "",
  };
}

/** FNV-1a — input hash for the resumable job file. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export type PovEstimate = { words: number; requests: number; chapters: number };

export function estimatePov(chapters: { plain: string }[]): PovEstimate {
  let w = 0;
  let r = 0;
  for (const c of chapters) {
    w += words(c.plain);
    r += chunkForPov(c.plain).length;
  }
  return { words: w, requests: r, chapters: chapters.length };
}

export function povSystemPrompt(l: PovLedger, bible: string): string {
  const map = Object.entries(l.pronounMap)
    .map(([k, v]) => `${k} → ${v}`)
    .join("; ");
  return (
    `You convert fiction to a new point of view. Target: ${POV_LABELS[l.person]}. ` +
    `Focal character / narrator: ${l.narrator}. Keep ${l.tense} tense. Pronoun map: ${map}. ` +
    "Change ONLY narration needed for the new point of view (pronouns, verb agreement, what the narrator can know or perceive). " +
    "Keep every event, detail, name, paragraph and paragraph order. Do not summarize, add or improve prose. " +
    "Tokens like ⟦D1⟧ stand for dialogue: copy each one exactly once, unchanged, in the same place. " +
    "Return only the converted passage as plain text, paragraphs separated by blank lines, no commentary." +
    (bible.trim() ? `\n\nStory Bible (reference only):\n${bible.trim()}` : "")
  );
}

export function povUserPrompt(l: PovLedger, chapterTitle: string, chunk: string): string {
  return (
    (l.prevTail ? `Previous converted text (context only, do not repeat):\n${l.prevTail}\n\n` : "") +
    `Chapter: ${chapterTitle}\n\nPassage to convert:\n${chunk}`
  );
}

/** Paragraphs most likely to change: they mention the narrator or narration pronouns. */
export function samplePassages(plain: string, narrator: string): { paragraphs: string[]; lines: string[] } {
  const first = narrator.split(/\s+/)[0] ?? narrator;
  const re = new RegExp(`\\b(${escapeRe(first)}|I|me|my|she|he|her|his|they|you)\\b`);
  const paras = splitParagraphs(plain).filter((p) => !isSceneBreak(p));
  const hits = paras.filter((p) => re.test(maskDialogue(p).text));
  const paragraphs = (hits.length ? hits : paras).slice(0, 2).map((p) => clipWords(p, 120));
  const rest = (hits.length ? hits : paras).slice(2);
  const lines: string[] = [];
  for (const p of rest) {
    const s = p.match(/[^.!?]+[.!?]/g)?.find((x) => re.test(maskDialogue(x).text) && words(x) <= 25);
    if (s) lines.push(s.trim());
    if (lines.length >= 2) break;
  }
  return { paragraphs, lines };
}

function clipWords(p: string, n: number): string {
  const w = p.split(/\s+/);
  return w.length <= n ? p : `${w.slice(0, n).join(" ")}…`;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
