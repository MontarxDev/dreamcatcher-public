/**
 * Chapter Continuity (Q6): assemble prior linked outline docs for Write/Draft.
 * Budget ~20k words / up to ~25 docs. Pure — no store I/O.
 */

import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import type { BibleChiclet, OutlineChapter } from "@/domain/bible/types";

/** typical first-ship budget (Q6=C). */
export const CHAPTER_CONTINUITY_MAX_WORDS = 20_000;
export const CHAPTER_CONTINUITY_MAX_DOCS = 25;

/** Chiclet id prefix for continuity sources (Keep & continue exclusions). */
export const CHAPTER_CONTINUITY_CHICLET_PREFIX = "cc:";

export type ContinuityDocument = {
  id: string;
  title: string;
  body: string;
  kind?: string;
  deletedAt?: string | null;
  /** When true, never inject into AI context (rank 17 / honor in assembler). */
  excludeFromAi?: boolean;
};

export type ContinuitySource = {
  /** Stable chiclet id: `cc:doc:{id}` or `cc:outline:{id}` */
  id: string;
  documentId?: string;
  outlineChapterId: string;
  title: string;
  wordCount: number;
  kind: "document" | "summary";
  /** Included text (may be tail-windowed for budget). */
  text: string;
};

export type AssembleChapterContinuityInput = {
  /** Active manuscript doc; prior outline chapters relative to this. */
  activeDocId: string | null;
  /**
   * Soft-bound outline chapter (Draft P2-09). When set, priors are chapters
   * before this row even if it has no documentId yet.
   */
  activeOutlineChapterId?: string | null;
  outlineChapters: OutlineChapter[];
  documents: ContinuityDocument[];
  maxWords?: number;
  maxDocs?: number;
  /** Chiclet ids removed on a prior card (Keep & continue). */
  excludeIds?: string[];
};

export type AssembleChapterContinuityResult = {
  /** Prompt block, or empty when nothing to inject. */
  block: string;
  sources: ContinuitySource[];
  totalWords: number;
  /** True when a doc was tail-windowed or older docs dropped for budget. */
  truncated: boolean;
  chiclets: BibleChiclet[];
};

function chicletIdForDoc(documentId: string): string {
  return `${CHAPTER_CONTINUITY_CHICLET_PREFIX}doc:${documentId}`;
}

function chicletIdForOutline(outlineChapterId: string): string {
  return `${CHAPTER_CONTINUITY_CHICLET_PREFIX}outline:${outlineChapterId}`;
}

function isUsableDoc(d: ContinuityDocument | undefined): d is ContinuityDocument {
  if (!d) return false;
  if (d.deletedAt) return false;
  if (d.kind && d.kind !== "document") return false;
  if (d.excludeFromAi) return false;
  return true;
}

/** Keep the **end** of long chapter text (most recent events for continuity). */
export function takeTrailingWords(text: string, maxWords: number): {
  text: string;
  wordCount: number;
  truncated: boolean;
} {
  const plain = text.replace(/\s+/g, " ").trim();
  if (!plain) return { text: "", wordCount: 0, truncated: false };
  const words = plain.split(" ").filter(Boolean);
  if (words.length <= maxWords) {
    return { text: words.join(" "), wordCount: words.length, truncated: false };
  }
  return {
    text: words.slice(words.length - maxWords).join(" "),
    wordCount: maxWords,
    truncated: true,
  };
}

/**
 * Resolve which outline index is "current" (everything before is prior continuity).
 * - activeOutlineChapterId match → that chapter index (Draft soft bind)
 * - activeDocId linked in outline → that chapter index
 * - activeDocId null (and no outline id) → after last chapter (all linked as prior)
 * - activeDocId set but not linked → null (inject nothing; avoid treating future outline as prior)
 */
export function resolveActiveOutlineIndex(
  outlineChapters: OutlineChapter[],
  activeDocId: string | null,
  activeOutlineChapterId?: string | null,
): number | null {
  if (activeOutlineChapterId) {
    const byOutline = outlineChapters.findIndex(
      (c) => c.id === activeOutlineChapterId,
    );
    if (byOutline >= 0) return byOutline;
  }
  if (activeDocId == null) return outlineChapters.length;
  const idx = outlineChapters.findIndex((c) => c.documentId === activeDocId);
  if (idx >= 0) return idx;
  return null;
}

type Candidate = {
  outlineChapterId: string;
  outlineTitle: string;
  documentId?: string;
  title: string;
  plain: string;
  kind: "document" | "summary";
  chicletId: string;
};

/**
 * Build prior-chapter candidates in outline order (oldest → newest).
 * Prefers linked manuscript bodies; falls back to outline summaries.
 */
export function collectPriorContinuityCandidates(
  input: AssembleChapterContinuityInput,
): Candidate[] {
  const {
    activeDocId,
    activeOutlineChapterId,
    outlineChapters,
    documents,
    excludeIds = [],
  } = input;
  const exclude = new Set(excludeIds);
  const byId = new Map(documents.map((d) => [d.id, d]));
  const activeIdx = resolveActiveOutlineIndex(
    outlineChapters,
    activeDocId,
    activeOutlineChapterId,
  );
  // Unlinked active doc: do not inject all outline chapters (would spoil future beats).
  if (activeIdx == null) return [];
  const prior = outlineChapters.slice(0, activeIdx);
  const out: Candidate[] = [];
  const seenDocIds = new Set<string>();

  for (const ch of prior) {
    const title = (ch.title || "Untitled chapter").trim();
    if (ch.documentId) {
      const chicletId = chicletIdForDoc(ch.documentId);
      if (exclude.has(chicletId)) continue;
      if (seenDocIds.has(ch.documentId)) continue;
      // Never re-inject the active open document as "prior"
      if (activeDocId && ch.documentId === activeDocId) continue;

      const doc = byId.get(ch.documentId);
      if (!isUsableDoc(doc)) {
        // Link present but doc unusable — fall back to outline summary if any
        const summary = (ch.summary || "").trim();
        if (!summary) continue;
        const sumId = chicletIdForOutline(ch.id);
        if (exclude.has(sumId)) continue;
        out.push({
          outlineChapterId: ch.id,
          outlineTitle: title,
          title,
          plain: summary,
          kind: "summary",
          chicletId: sumId,
        });
        continue;
      }

      const plain = htmlToPlain(doc.body || "").trim();
      if (!plain) {
        const summary = (ch.summary || "").trim();
        if (!summary) continue;
        const sumId = chicletIdForOutline(ch.id);
        if (exclude.has(sumId)) continue;
        out.push({
          outlineChapterId: ch.id,
          outlineTitle: title,
          title: (doc.title || title).trim() || title,
          plain: summary,
          kind: "summary",
          chicletId: sumId,
        });
        continue;
      }

      seenDocIds.add(ch.documentId);
      out.push({
        outlineChapterId: ch.id,
        outlineTitle: title,
        documentId: ch.documentId,
        title: (doc.title || title).trim() || title,
        plain,
        kind: "document",
        chicletId,
      });
      continue;
    }

    // No document link — graceful summary fallback
    const summary = (ch.summary || "").trim();
    if (!summary) continue;
    const sumId = chicletIdForOutline(ch.id);
    if (exclude.has(sumId)) continue;
    out.push({
      outlineChapterId: ch.id,
      outlineTitle: title,
      title,
      plain: summary,
      kind: "summary",
      chicletId: sumId,
    });
  }

  return out;
}

/**
 * Assemble Chapter Continuity block for prompts.
 * Fills from **most recent prior** chapter first so budget keeps freshest context,
 * then emits sources in chronological outline order.
 */
export function assembleChapterContinuity(
  input: AssembleChapterContinuityInput,
): AssembleChapterContinuityResult {
  const maxWords = input.maxWords ?? CHAPTER_CONTINUITY_MAX_WORDS;
  const maxDocs = input.maxDocs ?? CHAPTER_CONTINUITY_MAX_DOCS;
  const candidates = collectPriorContinuityCandidates(input);

  if (candidates.length === 0 || maxWords <= 0 || maxDocs <= 0) {
    return {
      block: "",
      sources: [],
      totalWords: 0,
      truncated: false,
      chiclets: [],
    };
  }

  // Cap doc count from the most recent end of the prior chain
  const capped =
    candidates.length > maxDocs
      ? candidates.slice(candidates.length - maxDocs)
      : candidates;
  const droppedForDocCap = candidates.length > maxDocs;

  // Allocate words newest-first, then restore chronological order
  let remaining = maxWords;
  let anyTailTruncate = false;
  const includedNewestFirst: ContinuitySource[] = [];

  for (let i = capped.length - 1; i >= 0 && remaining > 0; i--) {
    const c = capped[i]!;
    const fullWords = countPlainWords(c.plain);
    if (fullWords === 0) continue;

    const take = takeTrailingWords(c.plain, remaining);
    if (take.wordCount === 0) continue;
    if (take.truncated) anyTailTruncate = true;

    includedNewestFirst.push({
      id: c.chicletId,
      documentId: c.documentId,
      outlineChapterId: c.outlineChapterId,
      title: c.title,
      wordCount: take.wordCount,
      kind: c.kind,
      text: take.text,
    });
    remaining -= take.wordCount;
  }

  // Chronological (outline order among included)
  const orderIndex = new Map(capped.map((c, i) => [c.chicletId, i]));
  const sources = includedNewestFirst.sort(
    (a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
  );

  const totalWords = sources.reduce((n, s) => n + s.wordCount, 0);
  const droppedOlderInCap = sources.length < capped.length;
  const truncatedFinal =
    droppedForDocCap || anyTailTruncate || droppedOlderInCap;

  const chiclets: BibleChiclet[] = sources.map((s) => ({
    id: s.id,
    label:
      s.kind === "summary"
        ? `Outline: ${s.title}`
        : `Ch: ${s.title}`,
    kind: "chapter" as const,
  }));

  const block =
    sources.length === 0
      ? ""
      : formatContinuityBlock(sources, truncatedFinal);

  return {
    block,
    sources,
    totalWords,
    truncated: truncatedFinal,
    chiclets,
  };
}

export function formatContinuityBlock(
  sources: ContinuitySource[],
  truncated: boolean,
): string {
  if (sources.length === 0) return "";
  const header = [
    "## Chapter Continuity (prior linked chapters)",
    "Use these earlier chapters for plot, character, and world continuity only.",
    "Do not rewrite or summarize them back; continue consistently from recent prose.",
    truncated
      ? "(Budget-limited: older or mid-chapter material may be truncated.)"
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const sections = sources.map((s) => {
    const tag = s.kind === "summary" ? "outline summary" : "manuscript";
    return `### ${s.title} (${tag})\n${s.text}`;
  });

  return [header, ...sections].join("\n\n");
}
