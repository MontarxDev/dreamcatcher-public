/**
 * Deterministic prose measurements. Every number comes from the text:
 * counts, ratios, and the Flesch-Kincaid grade. Nothing is guessed.
 *
 * POV: pronoun hits (I/we, you, he/she/they). A person wins at 60% or more
 * and strictly ahead of the others; otherwise mixed, or unknown if none.
 * Tense: past auxiliaries, a fixed irregular list, and words longer than
 * 4 letters ending in "ed", against present auxiliaries and irregulars.
 * Same 60% rule. Dialogue: words inside straight or curly double quotes.
 * Sentence length variation: population standard deviation.
 * Reading grade: 0.39*(words/sentences) + 11.8*(syllables/words) - 15.59.
 * Signature words and phrases are tokens that actually repeat (2+ times).
 */

const STOPWORDS = new Set(
  `a an the and or but if then so because as of to in on at by for with from into over under about after before between through during without within he she they it his her their him them we you i me my our your was were is are am been be being had has have did do does not no yes this that these those there here when where what who which how why just very really said says say like one up down out all some any more most other than too also only even still back away off again once would could should might must will can may its`.split(
    /\s+/,
  ),
);

const PAST = new Set(
  `was were had did been said went looked saw came took made knew thought felt told found left kept held stood sat ran gave got became began heard meant met paid rose spoke wrote drew watched waited`.split(
    /\s+/,
  ),
);

const PRESENT = new Set(
  `is are am has have do does says goes looks sees comes takes makes knows thinks feels tells finds leaves keeps holds stands sits runs gives gets becomes begins hears means meets pays rises speaks writes draws watches waits`.split(
    /\s+/,
  ),
);

const FILLERS = ["very", "really", "just", "suddenly", "actually", "basically", "literally", "quite", "rather"];

const FIRST = new Set("i me my mine myself we us our ours ourselves".split(" "));
const SECOND = new Set("you your yours yourself yourselves".split(" "));
const THIRD = new Set(
  "he she him her his hers they them their theirs himself herself themselves".split(" "),
);

export type Person = "first" | "second" | "third" | "mixed" | "unknown";
export type Tense = "past" | "present" | "mixed" | "unknown";

export type ProseMetrics = {
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  syllableCount: number;
  pov: Person;
  povCounts: { first: number; second: number; third: number };
  tense: Tense;
  tenseCounts: { past: number; present: number };
  avgSentenceWords: number;
  sentenceLengthSd: number;
  /** Word counts, in sentence order. Rhythm measurement reads this list. */
  sentenceLengths: number[];
  dialogueWords: number;
  dialogueRatio: number;
  avgParagraphWords: number;
  /** Null when there is no sentence to measure. */
  readingGrade: number | null;
  signatureWords: string[];
  signaturePhrases: string[];
  /** Filler words that actually appear at least twice. */
  fillerWords: string[];
  /** Count of every word, lowercased. Lookups that miss are absent (count 0). */
  counts: Record<string, number>;
};

export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const stem = /[^l]e$/.test(w) ? w.slice(0, -1) : w;
  const groups = stem.match(/[aeiouy]+/g);
  return Math.max(1, groups?.length ?? 1);
}

function tokens(text: string): string[] {
  return text.match(/[A-Za-z0-9’']+/g) ?? [];
}

function wordKey(word: string): string {
  return word.toLowerCase().replace(/^['’]+|['’]+$/g, "");
}

function splitSentences(text: string): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [];
  return (flat.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => tokens(s).length > 0);
}

function splitParagraphs(text: string): string[] {
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts;
}

function dialogueWords(text: string): number {
  let inside = false;
  let buf = "";
  let count = 0;
  const take = () => {
    count += tokens(buf).length;
    buf = "";
  };
  for (const ch of text) {
    if (!inside && (ch === '"' || ch === "\u201C")) {
      inside = true;
      continue;
    }
    if (inside && (ch === '"' || ch === "\u201D")) {
      take();
      inside = false;
      continue;
    }
    if (inside) buf += ch;
  }
  if (inside && buf) take();
  return count;
}

function populationSd(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function dominant<T extends string>(
  counts: Record<T, number>,
  order: T[],
): T | "mixed" | "unknown" {
  const total = order.reduce((n, k) => n + counts[k], 0);
  if (total === 0) return "unknown";
  const ranked = [...order].sort((a, b) => counts[b] - counts[a] || order.indexOf(a) - order.indexOf(b));
  const top = ranked[0]!;
  const second = ranked[1];
  const secondN = second ? counts[second] : 0;
  if (counts[top] / total >= 0.6 && counts[top] > secondN) return top;
  return "mixed";
}

export function measureProse(text: string): ProseMetrics {
  const words = tokens(text);
  const keys = words.map(wordKey).filter(Boolean);
  const sentences = splitSentences(text);
  const paragraphs = splitParagraphs(text);
  const sentenceLengths = sentences.map((s) => tokens(s).length);
  const paragraphLengths = paragraphs.map((p) => tokens(p).length);
  const povCounts = { first: 0, second: 0, third: 0 };
  const tenseCounts = { past: 0, present: 0 };
  const freq = new Map<string, number>();
  const phraseFreq = new Map<string, number>();
  const counts: Record<string, number> = {};

  for (const key of keys) {
    counts[key] = (counts[key] ?? 0) + 1;
    if (FIRST.has(key)) povCounts.first += 1;
    else if (SECOND.has(key)) povCounts.second += 1;
    else if (THIRD.has(key)) povCounts.third += 1;

    if (PAST.has(key) || (key.length > 4 && key.endsWith("ed"))) tenseCounts.past += 1;
    else if (PRESENT.has(key)) tenseCounts.present += 1;

    if (key.length >= 4 && !STOPWORDS.has(key) && !/^\d+$/.test(key)) {
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
  }

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (a.length < 3 || b.length < 3) continue;
    if (STOPWORDS.has(a) && STOPWORDS.has(b)) continue;
    const phrase = `${a} ${b}`;
    phraseFreq.set(phrase, (phraseFreq.get(phrase) ?? 0) + 1);
  }

  const byCount = (map: Map<string, number>, min: number, limit: number) =>
    [...map.entries()]
      .filter(([, n]) => n >= min)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([w]) => w);

  const wordCount = keys.length;
  const sentenceCount = sentences.length;
  const syllableCount = keys.reduce((n, w) => n + countSyllables(w), 0);
  const quoted = dialogueWords(text);
  const readingGrade =
    wordCount > 0 && sentenceCount > 0
      ? 0.39 * (wordCount / sentenceCount) + 11.8 * (syllableCount / wordCount) - 15.59
      : null;

  const pov = dominant(povCounts, ["first", "second", "third"]);
  const tense = dominant(tenseCounts, ["past", "present"]);

  return {
    wordCount,
    sentenceCount,
    paragraphCount: paragraphs.length,
    syllableCount,
    pov,
    povCounts,
    tense,
    tenseCounts,
    avgSentenceWords: sentenceCount > 0 ? wordCount / sentenceCount : 0,
    sentenceLengthSd: populationSd(sentenceLengths),
    sentenceLengths,
    dialogueWords: quoted,
    dialogueRatio: wordCount > 0 ? quoted / wordCount : 0,
    avgParagraphWords:
      paragraphLengths.length > 0
        ? paragraphLengths.reduce((a, b) => a + b, 0) / paragraphLengths.length
        : 0,
    readingGrade,
    signatureWords: byCount(freq, 2, 8),
    signaturePhrases: byCount(phraseFreq, 2, 6),
    fillerWords: FILLERS.filter((w) => (counts[w] ?? 0) >= 2),
    counts,
  };
}
