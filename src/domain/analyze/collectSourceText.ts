import { countPlainWords, htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { corpusWordCount } from "@/domain/analyze/chunkText";
import type {
  AnalyzeScope,
  SourceChapter,
  SourceCorpus,
} from "@/domain/analyze/types";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";

export type DocumentLike = {
  id: string;
  title: string;
  kind: string;
  body: string;
  deletedAt?: string | null;
  /** When true, never enter Analyze / multi-doc AI context. */
  excludeFromAi?: boolean | null;
};

export type CollectSourceInput = {
  scope: AnalyzeScope;
  documents: DocumentLike[];
  /** Active document id for scope=document */
  activeDocumentId?: string | null;
  /** Selected document ids for scope=documents */
  documentIds?: string[];
  /** Plain selection text for scope=selection */
  selectionText?: string;
  /** Live editor plain text override for active document */
  liveEditorText?: string | null;
};

function activeDocs(docs: DocumentLike[]): DocumentLike[] {
  return docs.filter(
    (d) =>
      d.kind === "document" && !d.deletedAt && !isExcludedFromAi(d),
  );
}

/**
 * Build a plain-text corpus for Analyze from project documents / selection.
 */
export function collectSourceText(input: CollectSourceInput): SourceCorpus {
  const chapters: SourceChapter[] = [];

  if (input.scope === "selection") {
    const text = (input.selectionText ?? "").trim();
    if (text) {
      chapters.push({
        documentId: input.activeDocumentId ?? "selection",
        title: "Selection",
        text,
      });
    }
    return { chapters, totalWords: corpusWordCount(chapters) };
  }

  const docs = activeDocs(input.documents);

  if (input.scope === "document") {
    // Do not fall back to another chapter when the active doc is excludeFromAi
    // (it is filtered out of `docs` and must not silently leak in).
    const doc = input.activeDocumentId
      ? docs.find((d) => d.id === input.activeDocumentId)
      : docs[0];
    if (doc) {
      const text =
        input.liveEditorText?.trim() ||
        htmlToProsePlain(doc.body);
      if (text.trim()) {
        chapters.push({
          documentId: doc.id,
          title: doc.title || "Untitled",
          text: text.trim(),
        });
      }
    }
    return { chapters, totalWords: corpusWordCount(chapters) };
  }

  if (input.scope === "documents") {
    const ids = new Set(input.documentIds ?? []);
    for (const doc of docs) {
      if (!ids.has(doc.id)) continue;
      const text =
        doc.id === input.activeDocumentId && input.liveEditorText?.trim()
          ? input.liveEditorText.trim()
          : htmlToProsePlain(doc.body);
      if (!text.trim()) continue;
      chapters.push({
        documentId: doc.id,
        title: doc.title || "Untitled",
        text: text.trim(),
      });
    }
    return { chapters, totalWords: corpusWordCount(chapters) };
  }

  // project
  for (const doc of docs) {
    const text =
      doc.id === input.activeDocumentId && input.liveEditorText?.trim()
        ? input.liveEditorText.trim()
        : htmlToProsePlain(doc.body);
    if (!text.trim()) continue;
    chapters.push({
      documentId: doc.id,
      title: doc.title || "Untitled",
      text: text.trim(),
    });
  }
  return { chapters, totalWords: corpusWordCount(chapters) };
}

export function estimateChunkCount(
  corpus: SourceCorpus,
  chunkWords: number,
): number {
  if (corpus.totalWords === 0) return 0;
  let n = 0;
  for (const ch of corpus.chapters) {
    const w = countPlainWords(ch.text);
    n += Math.max(1, Math.ceil(w / Math.max(chunkWords, 1)));
  }
  return n;
}
