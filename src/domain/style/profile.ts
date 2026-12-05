import type { Person, ProseMetrics, Tense } from "@/domain/style/measure";
import { rhythmFromText, rhythmGuidance } from "@/domain/style/rhythm";

export const MAX_STYLE_SAMPLES = 5;
export const MAX_SAMPLE_WORDS = 2000;

export type StyleToolId = "write" | "rewrite" | "expand" | "describe" | "brainstorm";

export const STYLE_TOOLS: StyleToolId[] = [
  "write",
  "rewrite",
  "expand",
  "describe",
  "brainstorm",
];

export type StyleSample = {
  id: string;
  title: string;
  text: string;
  source: "paste" | "chapter";
  chapterId?: string;
};

export type StyleProfile = {
  enabled: boolean;
  samples: StyleSample[];
  pov: Person;
  tense: Tense;
  avgSentenceWords: number;
  sentenceLengthSd: number;
  dialogueRatio: number;
  avgParagraphWords: number;
  readingGrade: number | null;
  signatureWords: string[];
  signaturePhrases: string[];
  avoidWords: string[];
  /** Plain-language view. Tools use the fields above unless the writer edits this. */
  summary: string;
  summaryEdited: boolean;
  tools: Record<StyleToolId, boolean>;
};

export function defaultStyleTools(): Record<StyleToolId, boolean> {
  return { write: true, rewrite: true, expand: true, describe: true, brainstorm: true };
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Keep paragraph breaks. A word cap cuts later words, not the line breaks before them. */
function clipWords(text: string, maxWords: number): string {
  const src = text.replace(/\r\n/g, "\n").trim();
  let words = 0;
  let i = 0;
  let end = src.length;
  while (i < src.length) {
    if (/\s/.test(src[i] ?? "")) {
      i += 1;
      continue;
    }
    if (words >= maxWords) {
      end = i;
      break;
    }
    while (i < src.length && !/\s/.test(src[i] ?? "")) i += 1;
    words += 1;
    end = i;
  }
  return src.slice(0, end).trim();
}

export function personLabel(pov: Person): string {
  if (pov === "first") return "first person";
  if (pov === "second") return "second person";
  if (pov === "third") return "third person";
  if (pov === "mixed") return "a mix of persons";
  return "no clear person";
}

export function tenseLabel(tense: Tense): string {
  if (tense === "past") return "past tense";
  if (tense === "present") return "present tense";
  if (tense === "mixed") return "mixed tense";
  return "no clear tense";
}

/** Plain words built only from stored measurements. */
export function describeProfile(profile: Pick<
  StyleProfile,
  | "pov"
  | "tense"
  | "avgSentenceWords"
  | "sentenceLengthSd"
  | "dialogueRatio"
  | "avgParagraphWords"
  | "readingGrade"
  | "signatureWords"
  | "signaturePhrases"
  | "avoidWords"
>): string {
  const grade =
    profile.readingGrade == null
      ? "Reading level could not be measured (not enough sentences)."
      : `Reading level is grade ${round1(profile.readingGrade)}.`;
  const words = profile.signatureWords.length
    ? `Signature words: ${profile.signatureWords.join(", ")}.`
    : "No word repeats often enough to call it a signature.";
  const phrases = profile.signaturePhrases.length
    ? `Phrases: ${profile.signaturePhrases.join("; ")}.`
    : "";
  const avoid = profile.avoidWords.length
    ? `Words to avoid: ${profile.avoidWords.join(", ")}.`
    : "No words marked to avoid.";
  return [
    `Writes in ${personLabel(profile.pov)}, ${tenseLabel(profile.tense)}.`,
    `Sentences average ${round1(profile.avgSentenceWords)} words (spread ${round1(profile.sentenceLengthSd)}, burstiness ${round1(burstinessOf(profile.avgSentenceWords, profile.sentenceLengthSd))}).`,
    `Dialogue is ${Math.round(profile.dialogueRatio * 100)}% of the words.`,
    `Paragraphs average ${round1(profile.avgParagraphWords)} words.`,
    grade,
    words,
    phrases,
    avoid,
  ]
    .filter(Boolean)
    .join(" ");
}

export function profileFromMetrics(
  metrics: ProseMetrics,
  samples: StyleSample[],
  previous?: StyleProfile | null,
): StyleProfile {
  const next: StyleProfile = {
    enabled: previous?.enabled ?? true,
    samples,
    pov: metrics.pov,
    tense: metrics.tense,
    avgSentenceWords: round1(metrics.avgSentenceWords),
    sentenceLengthSd: round1(metrics.sentenceLengthSd),
    dialogueRatio: Math.round(metrics.dialogueRatio * 1000) / 1000,
    avgParagraphWords: round1(metrics.avgParagraphWords),
    readingGrade: metrics.readingGrade == null ? null : round1(metrics.readingGrade),
    signatureWords: [...metrics.signatureWords],
    signaturePhrases: [...metrics.signaturePhrases],
    avoidWords: [...metrics.fillerWords],
    summary: "",
    summaryEdited: false,
    tools: previous?.tools ? { ...defaultStyleTools(), ...previous.tools } : defaultStyleTools(),
  };
  next.summary = describeProfile(next);
  return next;
}

let sampleSeq = 0;

export function newStyleSample(input: {
  title: string;
  text: string;
  source: "paste" | "chapter";
  chapterId?: string;
}): StyleSample {
  sampleSeq += 1;
  return {
    id: `smp-${sampleSeq}-${crypto.randomUUID()}`,
    title: input.title.trim() || "Sample",
    text: clipWords(input.text, MAX_SAMPLE_WORDS),
    source: input.source,
    chapterId: input.chapterId,
  };
}

/**
 * Soft guidance for a local-model prompt. Rhythm and tone, not a checklist.
 * The reading grade stays on the profile for the writer and is not a target here.
 */
export function formatStyleBrief(profile: StyleProfile): string {
  const guidance = [
    "Match this writer's rhythm and tone. This is guidance, not a checklist.",
    `Write in ${personLabel(profile.pov)}, ${tenseLabel(profile.tense)}.`,
    sampleRhythmLine(profile.samples, profile.avgSentenceWords),
    `Dialogue is about ${Math.round(profile.dialogueRatio * 100)}% of the words.`,
    `Paragraphs run about ${round1(profile.avgParagraphWords)} words.`,
    profile.signatureWords.length
      ? `Signature words (${profile.signatureWords.join(", ")}) belong only where they fit naturally. Never force them in.`
      : "",
    profile.signaturePhrases.length
      ? `Phrases from the samples (${profile.signaturePhrases.join("; ")}): use one only when it belongs.`
      : "",
    profile.avoidWords.length ? `Prefer to leave out: ${profile.avoidWords.join(", ")}.` : "",
    "Do not treat these numbers as a quota.",
  ]
    .filter(Boolean)
    .join(" ");
  if (profile.summaryEdited && profile.summary.trim()) {
    return `${profile.summary.trim().slice(0, 600)}\n${guidance}`;
  }
  return guidance;
}

export type ClosenessReport = {
  passage: ProseMetrics;
  target: {
    pov: Person;
    tense: Tense;
    avgSentenceWords: number;
    sentenceLengthSd: number;
    dialogueRatio: number;
    avgParagraphWords: number;
    readingGrade: number | null;
    signatureWords: string[];
    avoidWords: string[];
  };
};

function burstinessOf(average: number, spread: number): number {
  if (spread + average <= 0) return 0;
  return (spread - average) / (spread + average);
}

/** Rhythm line from the sample text, so the brief follows the author's lengths. */
function sampleRhythmLine(samples: StyleSample[], fallbackAverage: number): string {
  const text = samples.map((s) => s.text.trim()).filter(Boolean).join("\n\n");
  if (!text) {
    return `Let sentences sit around ${round1(fallbackAverage)} words.`;
  }
  return rhythmGuidance(rhythmFromText(text));
}

function gap(measured: number, target: number): string {
  const d = round1(measured - target);
  const sign = d > 0 ? "+" : "";
  return `${sign}${d}`;
}

/** Lines a writer can read. Every figure is a measured count or a stored target. */
export function formatCloseness(report: ClosenessReport): string[] {
  const p = report.passage;
  const t = report.target;
  const grade =
    p.readingGrade == null
      ? "Reading grade: not measured (no sentences)."
      : `Reading grade: measured ${round1(p.readingGrade)} (profile ${t.readingGrade == null ? "not set" : round1(t.readingGrade)}).`;
  const counted = (words: string[]) =>
    words.map((w) => `${w} ${p.counts[w.toLowerCase()] ?? 0}`).join(", ");
  return [
    `POV: measured ${p.pov} (${p.povCounts.first} first, ${p.povCounts.second} second, ${p.povCounts.third} third). Profile: ${t.pov}.`,
    `Tense: measured ${p.tense} (${p.tenseCounts.past} past, ${p.tenseCounts.present} present). Profile: ${t.tense}.`,
    `Sentences: measured ${round1(p.avgSentenceWords)} words (profile ${round1(t.avgSentenceWords)}, gap ${gap(p.avgSentenceWords, t.avgSentenceWords)}).`,
    `Sentence variation: measured ${round1(p.sentenceLengthSd)} (profile ${round1(t.sentenceLengthSd)}, gap ${gap(p.sentenceLengthSd, t.sentenceLengthSd)}).`,
    `Dialogue: measured ${p.dialogueWords} of ${p.wordCount} words, ${Math.round(p.dialogueRatio * 100)}% (profile ${Math.round(t.dialogueRatio * 100)}%).`,
    `Paragraphs: measured ${round1(p.avgParagraphWords)} words (profile ${round1(t.avgParagraphWords)}, gap ${gap(p.avgParagraphWords, t.avgParagraphWords)}).`,
    grade,
    `Words counted: ${p.wordCount}. Sentences counted: ${p.sentenceCount}. Syllables counted: ${p.syllableCount}.`,
    `Passage words that repeat: ${p.signatureWords.join(", ") || "none"}.`,
    `Profile signature words in this passage: ${t.signatureWords.length ? counted(t.signatureWords) : "none"}.`,
    `Avoid words in this passage: ${t.avoidWords.length ? counted(t.avoidWords) : "none"}.`,
  ];
}

function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => String(v).trim()).filter(Boolean).slice(0, 24);
}

function asPerson(raw: unknown): Person {
  if (raw === "first" || raw === "second" || raw === "third" || raw === "mixed" || raw === "unknown") {
    return raw;
  }
  return "unknown";
}

function asTense(raw: unknown): Tense {
  if (raw === "past" || raw === "present" || raw === "mixed" || raw === "unknown") return raw;
  return "unknown";
}

function asNum(raw: unknown, fallback = 0): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeStyleProfile(raw: unknown): StyleProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const samples: StyleSample[] = [];
  if (Array.isArray(o.samples)) {
    for (const row of o.samples.slice(0, MAX_STYLE_SAMPLES)) {
      if (!row || typeof row !== "object") continue;
      const s = row as Record<string, unknown>;
      const text = clipWords(typeof s.text === "string" ? s.text : "", MAX_SAMPLE_WORDS);
      if (!text) continue;
      samples.push({
        id: typeof s.id === "string" && s.id ? s.id : `smp-${samples.length + 1}`,
        title: typeof s.title === "string" && s.title.trim() ? s.title.trim() : "Sample",
        text,
        source: s.source === "chapter" ? "chapter" : "paste",
        chapterId: typeof s.chapterId === "string" ? s.chapterId : undefined,
      });
    }
  }
  const tools = defaultStyleTools();
  if (o.tools && typeof o.tools === "object") {
    const t = o.tools as Record<string, unknown>;
    for (const id of STYLE_TOOLS) {
      if (typeof t[id] === "boolean") tools[id] = t[id];
    }
  }
  const reading = o.readingGrade == null || o.readingGrade === "" ? null : asNum(o.readingGrade, NaN);
  return {
    enabled: o.enabled === true,
    samples,
    pov: asPerson(o.pov),
    tense: asTense(o.tense),
    avgSentenceWords: asNum(o.avgSentenceWords),
    sentenceLengthSd: asNum(o.sentenceLengthSd),
    dialogueRatio: asNum(o.dialogueRatio),
    avgParagraphWords: asNum(o.avgParagraphWords),
    readingGrade: reading != null && Number.isFinite(reading) ? reading : null,
    signatureWords: asStringList(o.signatureWords),
    signaturePhrases: asStringList(o.signaturePhrases),
    avoidWords: asStringList(o.avoidWords),
    summary: typeof o.summary === "string" ? o.summary.slice(0, 2000) : "",
    summaryEdited: o.summaryEdited === true,
    tools,
  };
}
