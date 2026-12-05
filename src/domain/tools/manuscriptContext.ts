import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { proseTextBetween } from "@/domain/tools/selectionLookback";
import { getAiSettings } from "@/ai/router";
import { getActiveEditor } from "@/lib/editorRegistry";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { countWords } from "@/domain/tools/selectionBudget";
import { useProjectStore } from "@/stores/projectStore";

/**
 * Whole-manuscript context for rewrite-class tools (Rewrite, Expand, Describe…).
 *
 * The 250-word lookback only sees text right before the selection. Facts set
 * up anywhere else (a costume in chapter one, a scar described later) never
 * reached the model, so it invented its own (live test, "Harvest": the Harvest
 * King's red speedo and cape were in paragraph 2; Expand on the last section
 * made up new clothes). This picks the passages from the rest of the
 * manuscript that share the most story words with the selection, plus the
 * opening of the current chapter, inside a fixed word budget.
 */

export const MANUSCRIPT_CONTEXT_MAX_WORDS = 900;
const PASSAGE_MAX_WORDS = 160;

const STOP = new Set(
  (
    "the and that with from this have they were them then than there their what when where which while would could should " +
    "into onto over under about after before again also been being just like more most much only other some such very your " +
    "said says each even ever every here how its it's his her him she he you our out off not but for are was had has did does " +
    "done going gone well yes okay ok now one two all any can will shall may might must too who whom whose why let lets get got " +
    "back down still away upon"
  ).split(/\s+/),
);

/** Words that usually mark an established physical/story fact worth keeping. */
const FACT_CUES =
  /\b(costume|wear|wears|wore|wearing|worn|dress|dressed|dresses|clothes|clothing|outfit|uniform|cape|cloak|robe|gown|shirt|boots|hat|crown|speedo|armor|armour|hair|eyes|scar|tattoo|named|called|name|ring|sword|necklace)\b/gi;

export type ManuscriptPassage = { text: string; docOrder: number; index: number };

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z'’]{3,}/g) ?? []).filter((w) => !STOP.has(w));
}

/** Split prose into passages of at most ~PASSAGE_MAX_WORDS (sentence-aligned). */
export function splitPassages(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n\s*\n|\n/)) {
    const p = para.replace(/\s+/g, " ").trim();
    if (!p) continue;
    const sentences = p.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) ?? [p];
    let cur: string[] = [];
    let n = 0;
    for (const s of sentences) {
      const w = s.trim().split(" ").filter(Boolean).length;
      if (n + w > PASSAGE_MAX_WORDS && cur.length) {
        out.push(cur.join(" ").trim());
        cur = [];
        n = 0;
      }
      cur.push(s.trim());
      n += w;
    }
    if (cur.length) out.push(cur.join(" ").trim());
  }
  return out;
}

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

type CachedPassage = { text: string; norm: string; toks: string[] };
const PASSAGE_CACHE_MAX = 200;
const passageCache = new Map<string, CachedPassage[]>();

/** Cheap content key (length + FNV-1a hash): one entry per distinct chapter text. */
export function contentKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** Split + tokenize once per chapter text (typing in one chapter never re-tokenizes the rest). */
function cachedPassages(src: string): CachedPassage[] {
  const key = contentKey(src);
  const hit = passageCache.get(key);
  if (hit) return hit;
  const out = splitPassages(src).map((text) => ({ text, norm: normalize(text), toks: tokens(text) }));
  if (passageCache.size >= PASSAGE_CACHE_MAX) {
    const first = passageCache.keys().next().value;
    if (first !== undefined) passageCache.delete(first);
  }
  passageCache.set(key, out);
  return out;
}

const plainCache = new Map<string, string>();
/** Chapter HTML → prose plain, cached by document id + updatedAt. */
function docPlain(d: { id: string; updatedAt?: string; body?: string }): string {
  const key = `${d.id}:${d.updatedAt ?? ""}:${(d.body ?? "").length}`;
  const hit = plainCache.get(key);
  if (hit != null) return hit;
  const text = htmlToProsePlain(d.body ?? "");
  if (plainCache.size >= PASSAGE_CACHE_MAX) {
    const first = plainCache.keys().next().value;
    if (first !== undefined) plainCache.delete(first);
  }
  plainCache.set(key, text);
  return text;
}

export const FOLLOWING_MAX_WORDS = 250;
export const NEXT_SUMMARY_MAX_WORDS = 80;
/** Related passages when the text may go to a cloud provider (cost). */
export const MANUSCRIPT_CONTEXT_CLOUD_MAX_WORDS = 400;

/** First ≤maxWords of `text`, cut at a paragraph (or sentence) boundary. */
export function leadingParagraphs(text: string, maxWords = FOLLOWING_MAX_WORDS): string {
  const paras = text.split(/\n\s*\n|\n/).map(normalize).filter(Boolean);
  const out: string[] = [];
  let n = 0;
  for (const p of paras) {
    const w = p.split(" ").length;
    if (n + w <= maxWords) {
      out.push(p);
      n += w;
      continue;
    }
    if (!out.length) {
      const sentences = p.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) ?? [p];
      const cut: string[] = [];
      for (const sentence of sentences) {
        const sw = sentence.trim().split(" ").length;
        if (n + sw > maxWords && cut.length) break;
        cut.push(sentence.trim());
        n += sw;
      }
      out.push(cut.join(" "));
    }
    break;
  }
  return out.join("\n\n");
}

const summaryCache = new Map<string, string>();
/** Heuristic ~80-word "what happens next" from a chapter opening, cached by content hash. */
export function nextChapterSummary(text: string): string {
  const key = contentKey(text);
  const hit = summaryCache.get(key);
  if (hit != null) return hit;
  const out = leadingParagraphs(text, NEXT_SUMMARY_MAX_WORDS);
  summaryCache.set(key, out);
  return out;
}

/**
 * Pure: choose passages from `sources` (in manuscript order) most related to
 * `selection`, never including text that is part of the selection itself.
 * `currentIndex` marks the chapter being edited (its opening passage is kept).
 */
export function selectManuscriptContext(opts: {
  selection: string;
  /** Plain text per chapter in manuscript order; current chapter excludes the selection. */
  sources: string[];
  currentIndex?: number;
  /** Text already sent as lookback (skip duplicates). */
  alreadySent?: string;
  maxWords?: number;
  /**
   * Forward context: source index holding the text right AFTER the selection
   * (same chapter) and the next chapter. Facts established later (Harvest: the
   * costume turns out to be a red speedo and a cape) must reach Expand.
   */
  afterIndex?: number;
  nextIndex?: number;
}): string {
  const maxWords = opts.maxWords ?? MANUSCRIPT_CONTEXT_MAX_WORDS;
  const selNorm = normalize(opts.selection);
  const sentNorm = normalize(opts.alreadySent ?? "");
  const selTokens = new Set(tokens(opts.selection));
  if (!selNorm || maxWords <= 0) return "";

  type Scored = ManuscriptPassage & { score: number; words: number };
  const scored: Scored[] = [];
  opts.sources.forEach((src, docOrder) => {
    cachedPassages(src).forEach(({ text, norm: n, toks }, index) => {
      if (!n || selNorm.includes(n) || (sentNorm && sentNorm.includes(n))) return;
      const shared = new Set(toks.filter((t) => selTokens.has(t))).size;
      let score = shared / Math.sqrt(Math.max(8, toks.length));
      const cues = new Set((text.match(FACT_CUES) ?? []).map((m) => m.toLowerCase())).size;
      // Fact cues only count for passages that share a story word with the selection.
      if (shared >= 1) score += 0.5 * Math.min(3, cues);
      if (docOrder === opts.currentIndex && index === 0) score += 0.5;
      if (docOrder === opts.afterIndex) score += index === 0 ? 1.2 : index < 3 ? 0.5 : 0.2;
      if (docOrder === opts.nextIndex) score += index === 0 ? 0.6 : 0.2;
      if (score <= 0) return;
      scored.push({ text, docOrder, index, score, words: n.split(" ").length });
    });
  });

  scored.sort((a, b) => b.score - a.score);
  const picked: Scored[] = [];
  let used = 0;
  for (const p of scored) {
    if (used + p.words > maxWords) continue;
    picked.push(p);
    used += p.words;
  }
  picked.sort((a, b) => a.docOrder - b.docOrder || a.index - b.index);
  return picked.map((p) => p.text).join("\n…\n");
}

export function followingTextBlock(parts: Pick<ManuscriptContextParts, "following" | "nextChapter" | "nextChapterTitle">): string {
  if (parts.following.trim()) {
    return (
      "Text that comes right AFTER this selection (later in the same chapter — for continuity only: " +
      "do not contradict, repeat, narrate or reveal it; at most lead toward it in your last line):\n" +
      parts.following.trim()
    );
  }
  if (parts.nextChapter.trim()) {
    return (
      `Coming LATER (opening of the next chapter${parts.nextChapterTitle ? `, “${parts.nextChapterTitle}”` : ""} — ` +
      "for continuity only — this has NOT happened yet. Do not narrate, reveal, foreshadow or resolve it; " +
      "at most lead toward it in your last line):\n" +
      parts.nextChapter.trim()
    );
  }
  return "";
}

export function manuscriptContextBlock(context: string): string {
  if (!context.trim()) return "";
  return (
    "Established details from elsewhere in the manuscript (facts to stay consistent with — " +
    "clothing, names, objects, events; do not rewrite or repeat these. Some come from later " +
    "chapters: use them only so facts match, never mention or hint at those later events):\n" +
    context.trim()
  );
}

/**
 * Live wrapper: reads every chapter that is not hidden from AI (the active one
 * from the live editor, minus the selection) and returns the context text.
 */
export type ManuscriptContextParts = {
  /** Text right after the selection in the same chapter (≤250 words, paragraph cut). */
  following: string;
  /** At chapter end: a short opening of the next chapter instead. */
  nextChapter: string;
  nextChapterTitle?: string;
  /** Related passages from anywhere else (budgeted). */
  related: string;
};

const NO_CONTEXT: ManuscriptContextParts = { following: "", nextChapter: "", related: "" };

export function manuscriptContextForSelection(opts: {
  selectionText: string;
  from?: number | null;
  to?: number | null;
  alreadySent?: string;
  maxWords?: number;
}): ManuscriptContextParts {
  const project = useProjectStore.getState();
  const active = project.activeDocument();
  if (active?.excludeFromAi) return NO_CONTEXT;
  const docs = project.documents
    .filter(
      (d) =>
        d.kind === "document" &&
        !d.deletedAt &&
        !d.excludeFromAi &&
        (!active || d.projectId === active.projectId),
    )
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const ed = getActiveEditor();
  const live = ed && !ed.isDestroyed ? ed.state.doc : null;
  const hasRange = opts.from != null && opts.to != null && opts.to > opts.from;
  const sources: string[] = [];
  let currentIndex: number | undefined;
  let afterIndex: number | undefined;
  let nextIndex: number | undefined;
  let nextTitle: string | undefined;
  const pushCurrent = () => {
    if (!live) return;
    const size = live.content.size;
    currentIndex = sources.length;
    if (hasRange) {
      sources.push(proseTextBetween(live, 0, Math.max(0, opts.from!)));
      afterIndex = sources.length;
      sources.push(proseTextBetween(live, Math.min(size, opts.to!), size));
    } else {
      sources.push(proseTextBetween(live, 0, size));
    }
  };
  let sawCurrent = false;
  for (const d of docs) {
    if (active && d.id === active.id && live) {
      pushCurrent();
      sawCurrent = true;
      continue;
    }
    if (sawCurrent && nextIndex == null) {
      nextIndex = sources.length;
      nextTitle = d.title;
    }
    sources.push(docPlain(d));
  }
  if (active && !sawCurrent && live) pushCurrent();

  const following = afterIndex != null ? leadingParagraphs(sources[afterIndex] ?? "") : "";
  const nextChapter =
    !following.trim() && nextIndex != null ? nextChapterSummary(sources[nextIndex] ?? "") : "";
  const related = selectManuscriptContext({
    selection: opts.selectionText,
    sources,
    currentIndex,
    alreadySent: [opts.alreadySent ?? "", following, nextChapter].join("\n"),
    maxWords: opts.maxWords ?? relatedBudget(),
    afterIndex,
    nextIndex,
  });
  return { following, nextChapter, nextChapterTitle: nextChapter ? nextTitle : undefined, related };
}

/** 900 words when the call stays on a local model, 400 when it may reach a cloud provider. */
function relatedBudget(): number {
  const s = getAiSettings();
  const local =
    s.mode === "local" && useOllamaStatusStore.getState().models.length > 0;
  return local ? MANUSCRIPT_CONTEXT_MAX_WORDS : MANUSCRIPT_CONTEXT_CLOUD_MAX_WORDS;
}

/** Words in the chapter open in the editor (0 when none). */
export function activeChapterWords(): number {
  const ed = getActiveEditor();
  if (!ed || ed.isDestroyed) return 0;
  const doc = ed.state.doc;
  // Same separators as selection text, counted with the same countWords.
  return countWords(doc.textBetween(0, doc.content.size, "\n\n", " "));
}
