import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { canonCheck } from "@/domain/canon/canonCheck";
import type { HistoryCard } from "@/domain/history/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useLocalCanonStore } from "@/domain/canon/localCanonCheck";

const CHECKED_TOOLS = new Set(["rewrite", "expand", "describe", "write", "draft", "shrink", "quickEdit", "toneRestyle", "sensory"]);

/** Flag-only canon check under a finished suggestion (never edits the text). */
export function CanonWarnings({ card }: { card: HistoryCard }) {
  const documents = useProjectStore((s) => s.documents);
  const bible = useBibleStore((s) => (s.enabled ? s.data : null));
  const local = useLocalCanonStore((s) => s.results[card.id]);
  const quick = useMemo(() => {
    if (card.status !== "complete" || !card.content || !CHECKED_TOOLS.has(card.tool)) return [];
    const chapters = documents
      .filter((d) => d.projectId === card.projectId && d.kind === "document" && !d.deletedAt && !d.excludeFromAi)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const i = chapters.findIndex((d) => d.id === card.sourceDocumentId);
    const chapter = i >= 0 ? htmlToPlain(chapters[i]!.body ?? "") : "";
    const next = i >= 0 && chapters[i + 1] ? htmlToPlain(chapters[i + 1]!.body ?? "") : "";
    const src = (card.beforeSnippet ?? "").trim();
    const at = src ? chapter.indexOf(src.slice(0, 80)) : -1;
    const restOfChapter = at >= 0 ? chapter.slice(at + src.length) : "";
    const idx = new Map(chapters.map((d, n) => [d.id, n]));
    return canonCheck({
      output: card.content,
      selection: src,
      chapterPosition: i >= 0 ? { current: i, indexOf: (id) => idx.get(id) ?? -1 } : null,
      established: `${src}\n${chapter}`,
      bible,
      later: `${restOfChapter}\n${next}`,
    });
  }, [card, documents, bible]);
  const warnings = Array.isArray(local) ? [...quick, ...local] : quick;
  if (local === "checking" && warnings.length === 0) {
    return (
      <p className="mt-2 text-sm text-[var(--dc-ink-muted)]" data-testid="canon-local-checking">
        Checking against your Story Bible with the local AI…
      </p>
    );
  }
  if (warnings.length === 0) return null;
  return (
    <div
      role="note"
      data-testid="canon-warning"
      className="mt-2 rounded-lg border-2 border-[var(--dc-warn-fg)] bg-[var(--dc-warn-bg)] px-2.5 py-2 text-sm text-[var(--dc-ink)]"
    >
      <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-[var(--dc-warn-fg)]">
        <AlertTriangle className="size-4" aria-hidden /> Canon check
      </div>
      <ul className="list-disc space-y-0.5 pl-5">
        {warnings.map((w, i) => (
          <li key={`${w.kind}-${i}`}>
            {w.kind === "local" ? <span className="font-semibold">Local AI: </span> : null}
            {w.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
