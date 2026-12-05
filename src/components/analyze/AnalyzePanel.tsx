import { useEffect, useMemo, useRef } from "react";
import { Loader2, ScanSearch, X } from "lucide-react";
import {
  collectSourceText,
  estimateChunkCount,
} from "@/domain/analyze/collectSourceText";
import {
  emptyAiContextBanner,
  emptyProseBanner,
} from "@/domain/analyze/emptyAiContext";
import {
  DEEP_CHUNK_WORDS,
  isLargeAnalyzeJob,
  largeAnalyzeWarningMessage,
  QUICK_CHUNK_WORDS,
} from "@/domain/analyze/types";
import { getRecentEditorProseText } from "@/lib/editorRegistry";
import { cn } from "@/lib/utils";
import { ANALYZE_LOG_PATH_HINT } from "@/domain/analyze/analyzeLog";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { UpdateBibleFromChapterButton } from "@/components/bibleSync/UpdateBibleFromChapterButton";

export function AnalyzePanel({
  onClose,
  className,
}: {
  onClose?: () => void;
  className?: string;
}) {
  const scope = useAnalyzeStore((s) => s.scope);
  const depth = useAnalyzeStore((s) => s.depth);
  const surfaces = useAnalyzeStore((s) => s.surfaces);
  const documentIds = useAnalyzeStore((s) => s.documentIds);
  const selectionText = useAnalyzeStore((s) => s.selectionText);
  const phase = useAnalyzeStore((s) => s.phase);
  const progressLabel = useAnalyzeStore((s) => s.progressLabel);
  const error = useAnalyzeStore((s) => s.error);
  const setScope = useAnalyzeStore((s) => s.setScope);
  const setDepth = useAnalyzeStore((s) => s.setDepth);
  const setSurfaces = useAnalyzeStore((s) => s.setSurfaces);
  const setDocumentIds = useAnalyzeStore((s) => s.setDocumentIds);
  const start = useAnalyzeStore((s) => s.start);
  const cancel = useAnalyzeStore((s) => s.cancel);
  const openReview = useAnalyzeStore((s) => s.openReview);
  const proposalReady = useAnalyzeStore((s) => s.proposalReady);
  const lastLogPath = useAnalyzeStore((s) => s.lastLogPath);

  const documents = useProjectStore((s) => s.documents);
  const activeDocumentId = useProjectStore((s) => s.activeDocumentId);
  const chapters = documents.filter(
    (d) => d.kind === "document" && !d.deletedAt,
  );

  const chunkOverride = useSettingsStore((s) => s.analyzeChunkWords);
  const backgroundSyncOn = useSettingsStore((s) => s.backgroundBibleScan !== "off");
  const canGenerate = useCanUseAi();
  const running = phase === "running";

  const preview = useMemo(() => {
    const live =
      scope === "document" || scope === "project" || scope === "documents"
        ? getRecentEditorProseText(50_000)
        : null;
    const corpus = collectSourceText({
      scope,
      documents,
      activeDocumentId,
      documentIds,
      selectionText,
      liveEditorText: live || null,
    });
    const chunkWords =
      chunkOverride ||
      (depth === "quick" ? QUICK_CHUNK_WORDS : DEEP_CHUNK_WORDS);
    return {
      words: corpus.totalWords,
      chapters: corpus.chapters.length,
      chunks: estimateChunkCount(corpus, chunkWords),
    };
  }, [
    scope,
    documents,
    activeDocumentId,
    documentIds,
    selectionText,
    depth,
    chunkOverride,
  ]);

  const emptyAiBanner = useMemo(
    () =>
      emptyAiContextBanner({
        previewWords: preview.words,
        previewChapters: preview.chapters,
        scope,
        documents,
        activeDocumentId,
        selectedDocumentIds: documentIds,
      }),
    [
      preview.words,
      preview.chapters,
      scope,
      documents,
      activeDocumentId,
      documentIds,
    ],
  );

  const proseEmptyBanner = useMemo(
    () =>
      emptyProseBanner({
        previewWords: preview.words,
        emptyAiBanner,
      }),
    [preview.words, emptyAiBanner],
  );

  const statusBanner = emptyAiBanner ?? proseEmptyBanner;

  const startRef = useRef<HTMLButtonElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);

  // LC-SS-002: keep Start reachable in short More Tools hosts when banner mounts.
  useEffect(() => {
    if (!statusBanner) return;
    const el = startRef.current ?? bannerRef.current;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [statusBanner]);

  const onStart = () => {
    const live = getRecentEditorProseText(50_000);
    void start(live || null);
  };

  return (
    <div
      className={cn(
        "w-[min(92vw,26rem)] rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4 shadow-lg",
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="dc-serif flex items-center gap-2 text-lg">
          <ScanSearch className="size-5 opacity-70" />
          Analyze Story
        </h2>
        <button
          type="button"
          className="dc-icon-btn-sm opacity-60 hover:opacity-100"
          onClick={() => onClose?.()}
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* PR40 M3: Quick update sits near the top so it is visible without
          scrolling the height-capped Analyze menu. */}
      <div className="mb-3 rounded-lg border border-[var(--dc-border)] px-2.5 py-2">
        <p className="mb-1.5 text-xs leading-snug text-[var(--dc-muted)]">
          Quick update: add new names from just the open chapter (no full Analyze pass).
        </p>
        <UpdateBibleFromChapterButton className="px-2.5 py-1 text-xs" />
        {backgroundSyncOn && (
          <p className="mt-1.5 text-xs leading-snug text-[var(--dc-muted)]" data-testid="analyze-bg-sync-hint">
            Background sync also checks the whole project for new names, part by part.
          </p>
        )}
      </div>

      <p className="mb-3 text-xs text-[var(--dc-muted)]">
        Extracts the Story Bible and writing style by default; tick Canvas,
        Draft or World Map below to include them. Review before applying.
      </p>

      <label htmlFor="dc-analyze-scope" className="mb-2 block text-xs font-medium">Scope</label>
      <select
        id="dc-analyze-scope"
        className="mb-3 w-full rounded-md border border-[var(--dc-border)] px-2 py-1.5 text-sm"
        value={scope}
        disabled={running}
        onChange={(e) =>
          setScope(e.target.value as typeof scope)
        }
      >
        <option value="document">This chapter</option>
        <option value="project">Full project</option>
        <option value="documents">Selected chapters</option>
        <option value="selection">Selection</option>
      </select>

      {scope === "documents" && (
        <div className="mb-3 max-h-28 overflow-auto rounded-md border border-[var(--dc-border)] p-2 text-xs">
          {chapters.map((c) => (
            <label key={c.id} className="flex items-center gap-2 py-0.5">
              <input
                type="checkbox"
                checked={documentIds.includes(c.id)}
                disabled={running}
                onChange={(e) => {
                  if (e.target.checked) {
                    setDocumentIds([...documentIds, c.id]);
                  } else {
                    setDocumentIds(documentIds.filter((id) => id !== c.id));
                  }
                }}
              />
              {c.title || "Untitled"}
            </label>
          ))}
        </div>
      )}

      <p id="dc-analyze-depth-label" className="mb-2 block text-xs font-medium">Depth</p>
      <div className="mb-3 flex gap-2" role="group" aria-labelledby="dc-analyze-depth-label">
        {(["quick", "deep"] as const).map((d) => (
          <button
            key={d}
            type="button"
            disabled={running}
            onClick={() => setDepth(d)}
            aria-pressed={depth === d}
            className={cn(
              "flex-1 rounded-full border px-3 py-1.5 text-sm capitalize",
              depth === d
                ? "border-[var(--dc-accent)] bg-[var(--dc-accent)]/10"
                : "border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)]",
            )}
          >
            {d}
          </button>
        ))}
      </div>

      <p id="dc-analyze-surfaces-label" className="mb-2 block text-xs font-medium">Surfaces</p>
      <div
        role="group"
        aria-labelledby="dc-analyze-surfaces-label"
        className={cn(
          "mb-3 grid grid-cols-2 gap-1 text-xs",
          statusBanner && "mb-2 max-h-14 gap-0 overflow-hidden",
        )}
      >
        {(
          [
            ["bible", "Story Bible"],
            ["style", "Writing style"],
            ["canvas", "Canvas"],
            ["draft", "Draft"],
            ["worldMap", "World Map"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={surfaces[key]}
              disabled={running}
              onChange={(e) => setSurfaces({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>

      {!emptyAiBanner && (
        <p className="mb-3 text-xs text-[var(--dc-muted)]">
          ~{preview.words} words · {preview.chapters} chapter(s) · ~{preview.chunks}{" "}
          chunk(s)
        </p>
      )}
      {!emptyAiBanner && isLargeAnalyzeJob(preview.chunks, preview.words) && (
        <p className="dc-banner-warn mb-3 rounded-lg px-2 py-1.5 text-xs text-[var(--dc-warn-fg)]">
          {largeAnalyzeWarningMessage(preview.chunks)}
        </p>
      )}
      {statusBanner && (
        <div
          ref={bannerRef}
          role="status"
          className="dc-banner-warn mb-3 rounded-lg px-2 py-1.5 text-xs text-[var(--dc-warn-fg)]"
        >
          <p className="font-semibold">{statusBanner.title}</p>
          <p className="mt-0.5">{statusBanner.help}</p>
        </div>
      )}

      {error && (
        <p className="mb-2 text-xs text-[var(--dc-danger-fg)]">{error}</p>
      )}
      {running && (
        <p className="mb-2 flex items-center gap-2 text-xs text-[var(--dc-muted)]">
          <Loader2 className="size-3.5 animate-spin" />
          {progressLabel || "Working…"}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {!running ? (
          <button
            ref={startRef}
            type="button"
            disabled={!canGenerate || preview.words === 0 || Boolean(emptyAiBanner)}
            title={statusBanner ? statusBanner.title : undefined}
            onClick={onStart}
            className="rounded-full bg-[var(--dc-ink)] px-4 py-1.5 text-sm text-[var(--dc-panel-solid,#fff)] disabled:opacity-55"
          >
            Start
          </button>
        ) : (
          <button
            type="button"
            onClick={cancel}
            className="rounded-full border border-[var(--dc-danger-border)] px-4 py-1.5 text-sm text-[var(--dc-danger-fg)]"
          >
            Cancel
          </button>
        )}
        {proposalReady && phase === "review" && (
          <button
            type="button"
            onClick={openReview}
            className="rounded-full border border-[var(--dc-border)] px-4 py-1.5 text-sm"
          >
            Review proposal
          </button>
        )}
      </div>
      {!canGenerate && (
        <p className="mt-2 text-xs leading-snug break-words text-[var(--dc-warn-fg)]">{aiOfflineHint()}</p>
      )}
      <p className="mt-3 text-xs leading-snug text-[var(--dc-muted)]">
        Processing log:{" "}
        <code className="text-xs">
          {lastLogPath ?? ANALYZE_LOG_PATH_HINT}
        </code>
      </p>
    </div>
  );
}
