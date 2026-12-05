import { MarkdownText } from "@/components/ui/MarkdownText";
import { snapshotBeforeAi } from "@/domain/snapshots/autoSnapshot";
import { useVersionsStore } from "@/stores/versionsStore";
import { suggestionPreview, useSuggestionReaderStore } from "@/stores/suggestionReaderStore";
import { LoadingTypewriter } from "@/components/shell/LoadingTypewriter";
import { AiProgress } from "@/components/ui/AiProgress";
import { ThinkingLabel, ThinkingSpinner, thinkingVerb } from "@/components/ui/ThinkingLabel";
import { LookedAtChiclets } from "@/components/bible/LookedAtChiclets";
import { HarvestChips } from "@/components/bibleSync/HarvestChips";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { addBrainstormIdeaToBible } from "@/domain/bible/addBrainstormToBible";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
} from "@/domain/bible/suggestBibleField";
import { outlineSummaryOverwriteNeedsConfirm } from "@/domain/bible/updateOutlineSummaryFromChapter";
import { liveCardRange, setLiveCardRange } from "@/domain/history/rangeTracker";
import type { HistoryCard } from "@/domain/history/types";
import { runWrite } from "@/domain/tools/runWrite";
import {
  clearRewritePreview,
  copyText,
  insertAfterRange,
  insertBeforeRange,
  insertImageIntoEditor,
  insertIntoEditor,
  isRewritePreviewActive,
  previewRewriteInEditor,
  replaceRangeInEditor,
  resolveHistoryAnchor,
  type AnchorResolution,
} from "@/lib/editorRegistry";
import { parseRelatedWords } from "@/domain/history/relatedWords";
import { runVisualize, runVisualizeRefine } from "@/domain/tools/runVisualize";
import { requestConfirm } from "@/stores/confirmStore";
import { PREVIEW_NOTICE_FRESH_MS, useRewritePreviewStore } from "@/stores/rewritePreviewStore";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { CanonWarnings } from "@/components/sidebar-right/CanonWarnings";
import { WhyAiButton } from "@/components/sidebar-right/WhyAiDialog";
import { syncBibleAfterAcceptedChange } from "@/domain/bibleSync/afterAcceptedChange";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { useLightboxStore } from "@/stores/lightboxStore";
import { useCanUseAi } from "@/ai/canUseAi";
import { isSafeImageSrc } from "@/domain/security/urlAllowlist";
import {
  canReplaceFromHistory,
  isBibleSuggestCard,
  isCanvasOutlineCard,
  isCanvasTwistCard,
  isRelatedWordsHistoryCard,
  isSelectionRewriteHistoryTool,
  usesHistorySourceRange,
  usesInsertAfterFromHistory,
  usesInsertBeforeFromHistory,
} from "@/domain/history/historyApply";
import {
  applyKeeperVote,
  isBrainstormDismissed,
  isBrainstormIdeaCard,
  isBrainstormKeeper,
} from "@/domain/history/brainstormKeepers";
import { createBookFromNextIdea } from "@/domain/series/createBookFromNextIdea";
import { isSeriesNextBookCard } from "@/domain/series/startSeriesNextBookBrainstorm";
import { useSeriesStore } from "@/stores/seriesStore";
import { toast } from "@/stores/toastStore";
import { hasValidSourceRange } from "@/domain/tools/resolveToolSource";
import {
  applyProposedOutlineChapters,
  outlineApplyConfirmCopy,
  parseOutlineChaptersFromContent,
  type OutlineApplyMode,
} from "@/domain/tools/outlineWriteback";
import {
  applyCanvasTwistToBoard,
  applyDraftScenesFromCard,
  isDraftGenerateScenesCard,
  parseDraftScenesFromContent,
} from "@/domain/tools/runStoryTools";
import { useDraftStore } from "@/stores/draftStore";
import { useProjectStore } from "@/stores/projectStore";
import { usePromiseTrackerStore } from "@/stores/promiseTrackerStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import {
  applyJourneyFromNames,
  reapplyWorldMapAiContent,
} from "@/domain/worldmap/runWorldMapAi";
import { parseJourneyFromText } from "@/domain/worldmap/parseJourneyFromText";
import { extractJsonObject } from "@/domain/worldmap/parseWorldMapAi";
import { extractPromisesFromContinuity } from "@/domain/continuity/promiseTracker";
import { BRAINSTORM_CATEGORIES } from "@/stores/sparkSettings";
import { cn } from "@/lib/utils";
import {
  ArrowUpToLine,
  BookPlus,
  Library,
  Check,
  Copy,
  CornerDownRight,
  Download,
  Eye,
  Images,
  MoreHorizontal,
  PencilLine,
  RefreshCw,
  Replace,
  ScanSearch,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";

type HistoryCardViewProps = {
  card: HistoryCard;
};

const NO_HARVEST: { name: string; kind: "character" | "location" }[] = [];

export function HistoryCardView({ card }: HistoryCardViewProps) {
  const removeCard = useHistoryStore((s) => s.removeCard);
  const removeChiclet = useHistoryStore((s) => s.removeChiclet);
  const harvestNames =
    card.chiclets.find((c) => c.kind === "unlisted")?.names ?? NO_HARVEST;
  const updateCard = useHistoryStore((s) => s.updateCard);
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const addFromDataUrl = useImageRepoStore((s) => s.addFromDataUrl);
  const showLightbox = useLightboxStore((s) => s.show);
  const [note, setNote] = useState<string | null>(null);
  const [continuing, setContinuing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.content);
  // The one inline Preview (a decoration; never saved) belongs to at most one card.
  const previewing = useRewritePreviewStore((st) => st.ownerId === card.id);
  const previewNotice = useRewritePreviewStore((st) =>
    st.notice?.ownerId === card.id ? st.notice : null,
  );
  const [showRefine, setShowRefine] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [savingRepo, setSavingRepo] = useState(false);
  /** Related Words: the one word the writer picked to Replace / Insert before / after. */
  const [picked, setPicked] = useState<string | null>(null);
  /**
   * The original text can't be found (older card with no stored text, source
   * changed, or ambiguous): one notice with Insert at cursor / Copy / Cancel.
   */
  const [anchorFallback, setAnchorFallback] = useState<{
    kind: "legacy" | "lost";
    message: string;
    text: string;
  } | null>(null);

  const isExpand = card.tool === "expand";
  const isDescribe = card.tool === "describe";
  const isBrainstorm = card.tool === "brainstorm";
  const isBibleSuggest = isBibleSuggestCard(card);
  const isContinuity = card.tool === "continuity";
  const isWorldMap = card.tool === "worldmap";
  /** Stats summary of an Analyze run: reviewed via the Analyze modal, never inserted. */
  const isAnalyze = card.tool === "analyze";
  const isCanvasTwist = isCanvasTwistCard(card);
  const isCanvasOutline = isCanvasOutlineCard(card);
  const outlineChapterCount = useBibleStore(
    (s) => s.data.plot.outlineChapters?.length ?? 0,
  );
  /**
   * Related Words results as single-word picks (chips). Replace here swaps
   * only the selected word for the ONE picked word — describe prose stays off
   * the Replace allowlist (P2-20).
   */
  const isRelatedWords = isRelatedWordsHistoryCard(card);
  const relatedTerms = useMemo(
    () =>
      isRelatedWords && card.status === "complete"
        ? parseRelatedWords(card.content)
        : [],
    [isRelatedWords, card.status, card.content],
  );
  const relatedPicks = relatedTerms.length > 0;
  const pickedWord =
    picked && relatedTerms.includes(picked)
      ? picked
      : relatedTerms.length === 1
        ? relatedTerms[0]!
        : null;
  /** Text an Insert / Replace would put in the manuscript. */
  const applyText = relatedPicks ? (pickedWord ?? "") : card.content;
  /** Closed allowlist: rewrite/expand/sensory/quickEdit/toneRestyle only,
   * plus the Related Words single-word swap above. */
  const showReplace = canReplaceFromHistory(card.tool) || relatedPicks;
  const isImage = card.kind === "image" || card.tool === "visualize";
  /** Selection-anchored allowlisted tools: Replace uses stored from/to. */
  const usesSourceRange = usesHistorySourceRange(card.tool);
  /** In-place rewrites incl. sensory/quickEdit (Before/diff, Insert before/after, Preview). */
  const isSelectionRewrite = isSelectionRewriteHistoryTool(card.tool);
  const brainstormIdea = isBrainstormIdeaCard(card);
  const seriesNextBook = isSeriesNextBookCard(card);
  const [creatingBook, setCreatingBook] = useState(false);
  const isKeeper = isBrainstormKeeper(card);
  const isDismissed = isBrainstormDismissed(card);
  const categoryLabel =
    BRAINSTORM_CATEGORIES.find((c) => c.id === card.brainstormCategory)
      ?.label ?? card.brainstormCategory;

  const openReader = useSuggestionReaderStore((s) => s.open);
  const replaceRequested = useSuggestionReaderStore((s) => s.replaceRequest === card.id);

  const flashTimer = useRef<number | undefined>(undefined);
  const flash = (msg: string, ms = 1500) => {
    setNote(msg);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setNote(null), ms);
  };
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  // The app closed this card's Preview (chapter left, reloaded, original
  // edited): say so — the original text was never touched.
  useEffect(() => {
    if (previewNotice && Date.now() - previewNotice.at < PREVIEW_NOTICE_FRESH_MS) {
      flash(previewNotice.message, PREVIEW_NOTICE_FRESH_MS);
    }
    // Once per notice (seq), not on every re-render.
  }, [previewNotice?.seq]);

  const onKeeperVote = (vote: "up" | "down") => {
    if (!brainstormIdea) return;
    const patch = applyKeeperVote(card, vote);
    updateCard(card.id, patch);
    if (patch.thumbs === "up") flash("Kept");
    else if (patch.thumbs === "down") flash("Dismissed");
    else flash("Cleared");
  };

  const onCreateBookFromIdea = async () => {
    const meta = card.seriesNextBook;
    if (!meta || creatingBook) return;
    setCreatingBook(true);
    try {
      await createBookFromNextIdea({
        seriesId: meta.seriesId,
        idea: meta.idea,
      });
      const seriesName =
        useSeriesStore.getState().seriesById[meta.seriesId]?.name ?? "series";
      const title = meta.idea.title.trim() || "Untitled book";
      toast(`Created “${title}” in series “${seriesName}”.`, "success");
      flash("Book created");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not create book";
      toast(msg, "error");
    } finally {
      setCreatingBook(false);
    }
  };

  const onKeepAndContinue = async () => {
    if (!card.content || !canAi || busy) return;
    insertIntoEditor(card.content);
    setContinuing(true);
    try {
      await runWrite({
        mode: "auto",
        excludeIds: card.removedChicletIds ?? [],
      });
      flash("Continued");
    } catch {
      // card errors handled in History
    } finally {
      setContinuing(false);
    }
  };

  const rangeOk = hasValidSourceRange({
    sourceFrom: card.sourceFrom,
    sourceTo: card.sourceTo,
  });
  const truncatedPartial = card.sourceTruncated === true;
  /**
   * Replace/Preview target the stored **window** range (Partial badge is a
   * heads-up, not a Replace blocker). A truncated card without a stored
   * range (legacy/edge case) still falls through to the no-range flash below.
   */
  const canSafeReplace = (usesSourceRange || relatedPicks) && rangeOk;

  /** Card was generated in another chapter than the one now open. */
  const wrongDocument = (): boolean => {
    const activeDoc = useProjectStore.getState().activeDocumentId;
    return Boolean(
      card.sourceDocumentId && activeDoc && card.sourceDocumentId !== activeDoc,
    );
  };

  const anchorFailMessage = (
    reason: Exclude<AnchorResolution, { ok: true }>["reason"],
  ): string => {
    switch (reason) {
      case "ambiguous":
        return "Original text appears more than once — can't tell which";
      case "split-word":
        // Older card whose selection started/ended mid-word ("… still bur"):
        // swapping it would leave the rest of the word behind ("burned.ned.").
        return "The original selection starts or ends in the middle of a word, so Replace would leave word fragments behind. Re-select whole words and run it again, or copy the text.";
      case "no-snippet":
        // Older cards stored a range but not the text, so the position
        // can't be verified.
        return "This older card didn’t save the text you selected, so DreamCatcher can’t check where it belongs anymore. Place your cursor where it belongs and insert it there, or copy it.";
      default:
        return "Source changed — re-select text and regenerate";
    }
  };

  /**
   * Where Insert before / after, Replace and Preview apply (shared anchor
   * logic): same document, the card's **live** range (mapped through every
   * edit of the chapter — other cards' inserts, typing, Undo; see
   * rangeTracker) still holding the generation-time text.
   * Insert before / after (additive) may also re-anchor on the exact text
   * nearest its old position; Replace / Preview stay fail-closed (AGENTS.md
   * Trust / Replace) and refuse when the text moved. A refusal shows a
   * message and offers Copy / Insert at cursor — never a silent caret insert.
   */
  const resolveAnchor = (
    text: string,
    opts: { allowMove: boolean; wholeWords?: boolean },
  ): { from: number; to: number; moved: boolean } | null => {
    if (wrongDocument()) {
      flash("Wrong document — open the source chapter");
      return null;
    }
    const snippet = card.beforeSnippet ?? "";
    const anchorOpts = opts.wholeWords ? { wholeWords: true } : undefined;
    const range = liveCardRange(card);
    const a = resolveHistoryAnchor(range?.from, range?.to, snippet, anchorOpts);
    if (a.ok && (opts.allowMove || !a.moved)) {
      setAnchorFallback(null);
      return a;
    }
    if (a.ok) {
      setAnchorFallback({ kind: "lost", message: anchorFailMessage("missing"), text });
      return null;
    }
    if (a.reason === "no-editor") {
      flash("No editor");
      return null;
    }
    setAnchorFallback({
      kind: a.reason === "no-snippet" ? "legacy" : "lost",
      message: anchorFailMessage(a.reason),
      text,
    });
    return null;
  };

  /** The writer used this card: keep it, drop the run's other options (Undo offered). */
  const noteApplied = () => {
    // Keep the Story Bible current for this chapter only (no whole-book pass).
    void syncBibleAfterAcceptedChange(card.sourceDocumentId ?? useProjectStore.getState().activeDocumentId);
    const dropped = useHistoryStore.getState().markApplied(card.id);
    if (dropped.length === 0) return;
    toast(
      `Removed ${dropped.length} other option${dropped.length === 1 ? "" : "s"} from this run`,
      "info",
      { action: { label: "Undo", onClick: () => useHistoryStore.getState().restoreCards(dropped) } },
    );
  };

  const onReplace = (partialText?: string) => {
    if (!card.content) return;
    if (isRewritePreviewActive()) clearRewritePreview();
    const newText = partialText ?? applyText;
    if (!newText) {
      flash("Pick a word first");
      return;
    }
    if (!canSafeReplace) {
      flash("No stored selection range — re-select and regenerate");
      return;
    }
    // Rewrite-style Replace swaps the exact stored range, so it must not start
    // or end inside a word; Related Words grows its pick to the whole word.
    const target = resolveAnchor(newText, {
      allowMove: false,
      wholeWords: !relatedPicks,
    });
    if (!target) return;
    if (!relatedPicks) {
      void snapshotBeforeAi(card.tool === "expand" ? "expand" : "rewrite", card.label).then((snap) => {
        if (snap) useHistoryStore.getState().updateCard(card.id, { snapshotId: snap.id, snapshotDocumentId: snap.documentId });
      });
    }
    const ok = relatedPicks
      ? replaceRangeInEditor(target.from, target.to, applyText, {
          wholeWords: true,
        })
      : replaceRangeInEditor(target.from, target.to, newText);
    if (ok) {
      flash(partialText !== undefined ? "Replaced (your highlighted part)" : truncatedPartial ? "Replaced (window)" : "Replaced");
      noteApplied();
      return;
    }
    flash("No editor");
  };

  const insertAfter =
    usesInsertAfterFromHistory(card.tool, card.label, card.presetId) && rangeOk;

  const onInsert = () => {
    if (!card.content) return;
    if (isRewritePreviewActive()) clearRewritePreview();
    if (!applyText) {
      flash("Pick a word first");
      return;
    }
    if (insertAfter) {
      const target = resolveAnchor(applyText, { allowMove: true });
      if (!target) return;
      if (insertAfterRange(target.from, target.to, applyText)) {
        flash(target.moved ? "Inserted after (text had moved)" : "Inserted after");
        noteApplied();
      } else {
        flash("No editor");
      }
      return;
    }
    if (insertIntoEditor(applyText)) {
      flash("Inserted");
      noteApplied();
    } else flash("No editor");
  };

  const insertBefore =
    usesInsertBeforeFromHistory(card.tool, card.label, card.presetId) && rangeOk;

  /**
   * Mirror of Insert after, landing immediately before the original text.
   * The insert pushes that text forward; the range tracker maps the card's
   * live range past it (and back on Undo), so Replace / Preview still pass
   * their integrity check. On a verified anchor the exact shifted range from
   * the editor is also recorded directly. A re-anchored (moved) insert leaves
   * the range alone: Replace / Preview never relocate.
   */
  const onInsertBefore = () => {
    if (!card.content || !insertBefore) return;
    if (isRewritePreviewActive()) clearRewritePreview();
    if (!applyText) {
      flash("Pick a word first");
      return;
    }
    const target = resolveAnchor(applyText, { allowMove: true });
    if (!target) return;
    const shifted = insertBeforeRange(target.from, target.to, applyText);
    if (!shifted) {
      flash("No editor");
      return;
    }
    if (!target.moved) setLiveCardRange(card, shifted);
    flash(target.moved ? "Inserted before (text had moved)" : "Inserted before");
    noteApplied();
  };

  const onInsertAtCursor = () => {
    const text = anchorFallback?.text;
    setAnchorFallback(null);
    if (!text) return;
    if (insertIntoEditor(text)) {
      flash("Inserted at cursor");
      noteApplied();
    } else flash("No editor");
  };

  const onPreview = () => {
    if (!card.content || !card.beforeSnippet) return;
    if (previewing) {
      flash(clearRewritePreview() === "none" ? "Preview already closed" : "Preview cleared");
      return;
    }
    if (!rangeOk) {
      flash("No stored selection range — re-select and regenerate");
      return;
    }
    const target = resolveAnchor(card.content, {
      allowMove: false,
      wholeWords: true,
    });
    if (!target) return;
    if (
      previewRewriteInEditor(
        target.from,
        target.to,
        card.beforeSnippet,
        card.content,
        card.id,
      )
    ) {
      flash(truncatedPartial ? "Preview (window)" : "Preview");
    } else {
      flash("No editor");
    }
  };

  const onApplyDraftScenes = async (mode: "replace" | "append") => {
    if (!card.content) return;
    try {
      const result = applyDraftScenesFromCard(card.content, mode);
      if (result.ok) {
        flash(mode === "append" ? "Scenes appended" : "Scenes applied");
      } else {
        flash(result.error || "Could not apply scenes");
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : "Apply failed");
    }
  };

  const onEditVersion = () => {
    setDraft(card.content);
    setEditing((v) => !v);
  };

  const saveEdit = () => {
    updateCard(card.id, { content: draft });
    setEditing(false);
    flash("Updated");
  };

  const onAddToBible = () => {
    if (!card.content) return;
    void (async () => {
      const target = categoryLabel?.trim() || "Story Bible";
      const preview =
        card.content.length > 160
          ? `${card.content.slice(0, 160).trim()}…`
          : card.content.trim();
      const ok = await requestConfirm({
        title: `Add to ${target}?`,
        description: preview
          ? `Add this idea to the Story Bible (${target}):\n\n${preview}`
          : `Add this idea to the Story Bible (${target})?`,
        confirmLabel: "Add to Bible",
        mode: "generic",
      });
      if (!ok) return;
      const msg = addBrainstormIdeaToBible(
        card.content,
        card.brainstormCategory,
      );
      flash(msg);
    })();
  };

  const onUseInScene = () => {
    if (!card.content) return;
    if (insertIntoEditor(card.content)) flash("Used in scene");
    else flash("No editor");
  };

  const onAcceptBibleSuggest = () => {
    if (!card.content || !card.bibleSuggestTarget) {
      flash("Missing Bible field target — re-run Suggest");
      return;
    }
    const target = card.bibleSuggestTarget;
    void (async () => {
      if (target.kind === "outlineChapterSummary") {
        const existing =
          useBibleStore
            .getState()
            .data.plot.outlineChapters?.find(
              (c) => c.id === target.outlineChapterId,
            )?.summary ?? "";
        if (outlineSummaryOverwriteNeedsConfirm(existing)) {
          const ok = await requestConfirm({
            title: "Replace outline summary?",
            description:
              "This outline row already has a summary. Replace it with the History suggestion? Manuscript is not changed.",
            confirmLabel: "Replace summary",
            mode: "generic",
          });
          if (!ok) return;
        }
      }
      const applied = acceptBibleFieldSuggestion(target, card.content);
      if (applied) {
        flash(bibleSuggestAcceptLabel(target));
        toast(
          target.kind === "outlineChapterSummary"
            ? "Outline summary updated"
            : "Applied suggestion",
          "success",
        );
      } else {
        const msg =
          target.kind === "styleSample"
            ? "Style already set — suggestion kept in History"
            : "Already in Bible — suggestion kept in History";
        flash(msg);
        toast(msg, "info");
      }
    })();
  };

  const onInsertImage = () => {
    if (!card.imageUrl) return;
    if (!isSafeImageSrc(card.imageUrl)) {
      flash("Blocked unsafe image URL");
      return;
    }
    if (insertImageIntoEditor(card.imageUrl, card.label)) flash("Inserted");
    else flash("No editor");
  };

  const onDownloadImage = () => {
    if (!card.imageUrl) return;
    if (!isSafeImageSrc(card.imageUrl)) {
      flash("Blocked unsafe image URL");
      return;
    }
    const a = document.createElement("a");
    a.href = card.imageUrl;
    a.download = `dreamcatcher-${card.id.slice(0, 8)}.png`;
    a.click();
    flash("Download");
  };

  const onRegenerateImage = () => {
    if (busy) return;
    void runVisualize(card.visualizeKind ?? "scene")
      .then(() => flash("Regenerating…"))
      .catch((err) =>
        flash(err instanceof Error ? err.message : "Regenerate failed"),
      );
  };

  const onRefineImage = () => {
    if (busy || !feedback.trim()) return;
    const previous =
      card.imagePrompt?.trim() ||
      card.promptSummary?.trim() ||
      "Previous image";
    void runVisualizeRefine({
      previousPrompt: previous,
      feedback,
      visualizeKind: card.visualizeKind,
    })
      .then(() => {
        flash("Refining…");
        setShowRefine(false);
        setFeedback("");
      })
      .catch((err) =>
        flash(err instanceof Error ? err.message : "Refine failed"),
      );
  };

  const onSaveToRepo = async () => {
    if (!card.imageUrl?.startsWith("data:image/")) {
      flash("Nothing to save");
      return;
    }
    setSavingRepo(true);
    try {
      await addFromDataUrl({
        title: card.label || "Visualize",
        source: "visualize",
        dataUrl: card.imageUrl,
        prompt: card.imagePrompt,
      });
      flash("Saved to Images");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingRepo(false);
    }
  };

  const onReplaceRef = useRef(onReplace);
  onReplaceRef.current = onReplace;
  useEffect(() => {
    if (!replaceRequested) return;
    const partial = useSuggestionReaderStore.getState().replaceText;
    useSuggestionReaderStore.getState().clearReplaceRequest();
    onReplaceRef.current(partial ?? undefined);
  }, [replaceRequested]);
  // Exactly one footer action is inline; the rest live in the overflow menu.
  // Cards with their own apply step (scenes, board, outline, map) lead with
  // it; rewrite cards lead with Replace; everything else leads with Insert.
  const applyCard = card.status === "complete" && Boolean(card.content);
  const specialPrimary =
    applyCard &&
    (isDraftGenerateScenesCard(card) ||
      isCanvasTwist ||
      isCanvasOutline ||
      isWorldMap ||
      isAnalyze);
  const replacePrimary = !specialPrimary && showReplace;
  const insertPrimary = !specialPrimary && !replacePrimary;
  const insertLabel = isContinuity
    ? "Insert notes"
    : insertAfter
      ? "Insert after"
      : isBrainstorm
        ? "Use in scene"
        : "Insert";

  if (isDismissed && brainstormIdea) {
    return (
      <article className="rounded-xl border border-dashed border-[var(--dc-border)] bg-[var(--dc-tool-bar)]/80 px-3 py-2 opacity-70">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-[var(--dc-ink-muted)]">
              Dismissed · {card.label}
            </div>
            <p className="truncate text-xs text-[var(--dc-ink-muted)]">
              {card.content.slice(0, 80)}
              {card.content.length > 80 ? "…" : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              title="Restore idea"
              className="rounded-md px-2 py-1 text-xs hover:bg-[var(--dc-panel-solid,#fff)]"
              onClick={() => onKeeperVote("down")}
            >
              Restore
            </button>
            <button
              type="button"
              title="Delete"
              className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-panel-solid,#fff)]"
              onClick={() => {
                void (async () => {
                  const ok = await requestConfirm({
                    title: "Delete this history card?",
                    description:
                      "History is session-only and is not kept in the Recycling Bin.",
                    confirmLabel: "Delete",
                    mode: "generic",
                  });
                  if (ok) removeCard(card.id);
                })();
              }}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>
        {note && (
          <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]">
            {note}
          </span>
        )}
      </article>
    );
  }

  return (
    <article
      className={cn(
        "rounded-xl border border-[var(--dc-border)] bg-[var(--dc-surface)] p-3 shadow-sm",
        isKeeper &&
          "border-[var(--dc-success-border)] bg-[var(--dc-success-bg)] ring-1 ring-[var(--dc-success-border)]",
      )}
      data-keeper={isKeeper ? "true" : undefined}
    >
      <header className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="text-sm font-medium">{card.label}</div>
            {truncatedPartial && (
              <span
                className="rounded-full bg-[var(--dc-warn-bg)] px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dc-warn-fg)]"
                title="Model only rewrote the first part of a long selection"
              >
                Partial
              </span>
            )}
            {card.providerUsed && (
              <span
                className="rounded-full bg-[var(--dc-chip-bg)] px-2 py-0.5 text-xs text-[var(--dc-chip-fg)] ring-1 ring-[var(--dc-chip-ring)]"
                title={
                  card.providerFallback
                    ? "Hybrid fell back to this provider"
                    : "Provider used for this generation"
                }
              >
                {card.providerFallback ? "via " : ""}
                {card.providerUsed}
              </span>
            )}
            {isKeeper && (
              <span className="rounded-full bg-[var(--dc-success-bg)] px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dc-success-fg)]">
                Keeper
              </span>
            )}
            {isBrainstorm && categoryLabel && (
              <span className="rounded-full bg-[var(--dc-panel-solid,#fff)] px-2 py-0.5 text-xs text-[var(--dc-ink-muted)] ring-1 ring-[var(--dc-border)]">
                {categoryLabel}
              </span>
            )}
          </div>
          {!isSelectionRewrite &&
            !isExpand &&
            !isDescribe &&
            !isBrainstorm && (
              <div className="text-xs italic text-[var(--dc-ink-muted)]">
                {card.promptSummary}
              </div>
            )}
          {isBrainstorm && brainstormIdea && (
            <div className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
              Keep ideas here — Add to Bible or Use in scene when ready
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {card.appliedAt ? (
            <span className="rounded-full bg-[var(--dc-success-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--dc-success-fg)]">
              Used
            </span>
          ) : (
            <StatusPill status={card.status} tool={card.tool} image={isImage} />
          )}
          {card.status !== "pending" ? (
            <button
              type="button"
              aria-label="Close this card"
              data-tooltip="Close this card (Undo in the notice)"
              data-testid="history-card-close"
              className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
              onClick={() => {
                const closed = card;
                removeCard(card.id);
                toast("Card closed", "info", {
                  action: { label: "Undo", onClick: () => useHistoryStore.getState().restoreCards([closed]) },
                });
              }}
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </header>

      {card.snapshotId && card.snapshotDocumentId && (
        <details className="mt-1 text-xs" data-testid="card-versions">
          <summary className="cursor-pointer text-[var(--dc-ink-muted)]">Versions</summary>
          <button
            type="button"
            className="mt-1 underline"
            onClick={() => useVersionsStore.getState().open(card.snapshotDocumentId!, card.snapshotId!)}
          >
            Snapshot before this replace · Compare
          </button>
        </details>
      )}
      {card.chiclets.length > 0 && (
        <div className="mb-2">
          <LookedAtChiclets
            chiclets={card.chiclets}
            onRemove={(id) => removeChiclet(card.id, id)}
          />
          {harvestNames.length > 0 && (
            <HarvestChips candidates={harvestNames} projectId={card.projectId} />
          )}
        </div>
      )}

      {editing ? (
        <div className="space-y-2">
          <VoiceTextarea
            fieldId="history-card-edit"
            className="min-h-[7rem] w-full rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-2 text-sm"
            value={draft}
            onValueChange={(v) => setDraft(v)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-md bg-[var(--dc-ink)] px-2 py-1 text-xs text-[var(--dc-panel-solid,#fff)]"
              onClick={saveEdit}
            >
              Save
            </button>
            <button
              type="button"
              className="rounded-md px-2 py-1 text-xs hover:bg-[var(--dc-panel-solid,#fff)]"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : isImage ? (
        <div className="overflow-hidden rounded-lg bg-[var(--dc-panel-solid,#fff)]">
          {card.status === "pending" && !card.imageUrl ? (
            <div className="flex items-center gap-2 p-4 text-sm">
              <LoadingTypewriter label="Imagining" />
            </div>
          ) : card.imageUrl && isSafeImageSrc(card.imageUrl) ? (
            <button
              type="button"
              className="block w-full"
              onClick={() => showLightbox(card.imageUrl!, card.label)}
              title="Click to enlarge"
            >
              <img
                src={card.imageUrl}
                alt={card.label}
                className="max-h-56 w-full object-contain"
              />
            </button>
          ) : card.imageUrl ? (
            <p className="p-2 text-sm text-[var(--dc-warn-fg)]">
              Blocked unsafe image URL (only in-app data images are shown).
            </p>
          ) : (
            <p className="p-2 text-sm text-[var(--dc-danger-fg)]">{card.error || "No image"}</p>
          )}
          {showRefine && card.imageUrl && isSafeImageSrc(card.imageUrl) && (
            <div className="space-y-2 border-t border-[var(--dc-border)] p-2">
              <p className="text-xs text-[var(--dc-ink-muted)]">
                What to keep or change…
              </p>
              <VoiceTextarea
                aria-label="What to keep or change"
                fieldId="history-card-image-refine"
                className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
                placeholder="e.g. Keep the lighting, make the sky stormier…"
                value={feedback}
                onValueChange={(v) => setFeedback(v)}
              />
              <button
                type="button"
                className="rounded-md bg-[var(--dc-ink)] px-2 py-1 text-xs text-[var(--dc-panel-solid,#fff)] disabled:opacity-55"
                disabled={busy || !feedback.trim()}
                onClick={onRefineImage}
              >
                Apply refine
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- named scroll region must be keyboard reachable (axe scrollable-region-focusable)
          tabIndex={0}
          role="group"
          aria-label="Card text"
          className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--dc-panel-solid,#fff)] p-2 text-sm leading-relaxed">
          {card.status === "pending" && !card.content ? (
            <>
              <AiProgress label={card.label} startedAt={card.createdAt} className="mb-2" />
              <LoadingTypewriter />
            </>
          ) : card.status === "pending" && card.content ? (
            // Stream without wordDiff (LCS is too expensive per token); markdown is cheap.
            <>
              <AiProgress label={card.label} startedAt={card.createdAt} className="mb-2" />
              <MarkdownText text={card.content} className="whitespace-normal" />
            </>
          ) : relatedPicks ? (
            <RelatedWordsPicker
              terms={relatedTerms}
              picked={pickedWord}
              source={card.beforeSnippet}
              onPick={(t) => setPicked((cur) => (cur === t ? null : t))}
            />
          ) : card.content &&
            card.status === "complete" &&
            (isSelectionRewrite || isExpand || isDescribe) ? (
            // No struck-out old text: a short preview; click opens the big reader.
            <button
              type="button"
              className="block w-full text-left hover:underline"
              data-testid="suggestion-preview"
              title="Open the full text"
              onClick={() => openReader(card.id)}
            >
              {suggestionPreview(card.content)}
              <span className="mt-1 block text-sm font-semibold text-[var(--dc-accent-text)]">
                Read full text
              </span>
            </button>
          ) : card.content ? (
            <MarkdownText text={card.content} className="whitespace-normal" />
          ) : (
            card.error || ""
          )}
        </div>
      )}

      {card.error && card.status !== "pending" && (
        <p className="mt-1 text-xs text-[var(--dc-danger-fg)]">{card.error}</p>
      )}
      <CanonWarnings card={card} />
      <WhyAiButton card={card} />

      {seriesNextBook && card.content && card.seriesNextBook && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={creatingBook}
            onClick={() => void onCreateBookFromIdea()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dc-ink)] px-3 py-1.5 text-xs font-semibold text-[var(--dc-panel-solid,#fff)] shadow-sm hover:opacity-90 disabled:opacity-55"
          >
            <Library className="size-3.5" />
            {creatingBook ? "Creating…" : "Create book"}
          </button>
        </div>
      )}

      {brainstormIdea && card.content && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            title={isKeeper ? "Unkeep idea" : "Keep idea (Keeper)"}
            aria-pressed={isKeeper}
            onClick={() => onKeeperVote("up")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition-colors",
              isKeeper
                ? "bg-[var(--dc-success-fg)] text-[var(--dc-panel-solid)] ring-[var(--dc-success-border)]"
                : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] ring-[var(--dc-border)] hover:ring-[var(--dc-success-border)]",
            )}
          >
            <ThumbsUp className="size-3.5" />
            {isKeeper ? "Kept" : "Keep"}
          </button>
          <button
            type="button"
            title="Dismiss idea"
            onClick={() => onKeeperVote("down")}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-panel-solid,#fff)] px-2.5 py-1 text-xs font-medium text-[var(--dc-ink-muted)] ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-danger-bg)] hover:text-[var(--dc-danger-fg)] hover:ring-[var(--dc-danger-border)]"
          >
            <ThumbsDown className="size-3.5" />
            Dismiss
          </button>
        </div>
      )}

      {brainstormIdea && card.content && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onUseInScene}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-sm",
              isKeeper
                ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)] hover:opacity-90"
                : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-surface,#fff)]",
            )}
          >
            <Check className="size-3.5" />
            Use in scene
          </button>
          <button
            type="button"
            onClick={onAddToBible}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-sm",
              isKeeper
                ? "bg-[var(--dc-success-fg)] text-[var(--dc-panel-solid)] hover:opacity-90"
                : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-surface,#fff)]",
            )}
          >
            <BookPlus className="size-3.5" />
            Add to Bible
            {categoryLabel ? (
              <span className="font-normal text-[var(--dc-ink-muted)]">· {categoryLabel}</span>
            ) : null}
          </button>
        </div>
      )}

      {anchorFallback && (
        <div
          role="status"
          aria-label={
            anchorFallback.kind === "legacy"
              ? "Older card: position can't be checked"
              : "Couldn't find the original text"
          }
          className="dc-banner-warn mt-2 rounded-lg px-2 py-1.5 text-xs leading-relaxed"
        >
          <p>{anchorFallback.message}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Action label="Insert at cursor" onClick={onInsertAtCursor}>
              <CornerDownRight className="size-3.5" />
            </Action>
            <Action
              label="Copy"
              ariaLabel="Copy card text"
              onClick={() => {
                const text = anchorFallback.text;
                setAnchorFallback(null);
                void copyText(text).then(() => flash("Copied"));
              }}
            >
              <Copy className="size-3.5" />
            </Action>
            <Action label="Cancel" onClick={() => setAnchorFallback(null)}>
              <XCircle className="size-3.5" />
            </Action>
          </div>
        </div>
      )}

      <CardActions
        cardLabel={card.label}
        note={note}
        working={continuing || savingRepo}
      >
        {isImage ? (
          <>
            <Action
              label="Insert"
              primary
              disabled={!card.imageUrl}
              onClick={onInsertImage}
            >
              <Check className="size-3.5" />
            </Action>
            <Action
              label="Regenerate"
              disabled={busy || card.status === "pending"}
              onClick={onRegenerateImage}
            >
              <RefreshCw className="size-3.5" />
            </Action>
            <Action
              label="Update / Refine"
              disabled={!card.imageUrl || busy || card.status === "pending"}
              onClick={() => setShowRefine((v) => !v)}
            >
              <PencilLine className="size-3.5" />
            </Action>
            <Action
              label={savingRepo ? "Saving…" : "Save to Images"}
              disabled={!card.imageUrl || savingRepo}
              onClick={() => void onSaveToRepo()}
            >
              <Images className="size-3.5" />
            </Action>
            <Action
              label="Download"
              disabled={!card.imageUrl}
              onClick={onDownloadImage}
            >
              <Download className="size-3.5" />
            </Action>
          </>
        ) : (
          <>
            {/* Brainstorm: primary Use in scene / Add to Bible rendered above */}
            {/* bible-suggest: Accept into Bible field — never manuscript Insert */}
            {isBibleSuggest && card.status === "complete" && (
              <Action
                label={
                  card.bibleSuggestTarget
                    ? bibleSuggestAcceptLabel(card.bibleSuggestTarget)
                    : "Accept into field"
                }
                primary
                disabled={!card.content || !card.bibleSuggestTarget}
                onClick={onAcceptBibleSuggest}
              >
                <Check className="size-3.5" />
              </Action>
            )}
            {insertBefore && !isBrainstorm && !isBibleSuggest && (
              <Action
                label="Insert before"
                disabled={!card.content || !applyText}
                disabledReason={
                  !card.content ? "Nothing to insert yet" : "Pick a word first"
                }
                onClick={onInsertBefore}
              >
                <ArrowUpToLine className="size-3.5" />
              </Action>
            )}
            {!isBrainstorm && !isBibleSuggest && !isAnalyze && (
              <Action
                label={insertLabel}
                primary={insertPrimary}
                disabled={!card.content || !applyText}
                disabledReason={
                  !card.content ? "Nothing to insert yet" : "Pick a word first"
                }
                onClick={onInsert}
              >
                <Check className="size-3.5" />
              </Action>
            )}
            {showReplace && (
              <Action
                label="Replace"
                primary={replacePrimary}
                disabled={!card.content || !applyText}
                disabledReason={
                  !card.content ? "Nothing to replace with yet" : "Pick a word first"
                }
                onClick={() => onReplace()}
              >
                <Replace className="size-3.5" />
              </Action>
            )}
            {isDraftGenerateScenesCard(card) &&
              card.status === "complete" &&
              card.content && (
                <>
                  <Action
                    label="Apply scenes"
                    primary
                    onClick={() => {
                      void (async () => {
                        const scenes = parseDraftScenesFromContent(card.content);
                        if (scenes.length === 0) {
                          flash("Could not parse scenes");
                          return;
                        }
                        const projectId =
                          useProjectStore.getState().activeProjectId;
                        if (!projectId) {
                          flash("Open a project");
                          return;
                        }
                        const existing =
                          useDraftStore
                            .getState()
                            .getDraft(projectId).scenes.length;
                        if (existing === 0) {
                          await onApplyDraftScenes("replace");
                          return;
                        }
                        const ok = await requestConfirm({
                          title: "Apply generated scenes?",
                          description: `Replace all ${existing} scene(s) with ${scenes.length} proposed, or append?`,
                          confirmLabel: "Replace all",
                          mode: "generic",
                        });
                        if (ok) await onApplyDraftScenes("replace");
                      })();
                    }}
                  >
                    <BookPlus className="size-3.5" />
                  </Action>
                  <Action
                    label="Append scenes"
                    onClick={() => void onApplyDraftScenes("append")}
                  >
                    <Check className="size-3.5" />
                  </Action>
                </>
              )}
            {isCanvasTwist && card.status === "complete" && card.content && (
              <Action
                label="Apply to board"
                primary
                onClick={() => {
                  const projectId = useProjectStore.getState().activeProjectId;
                  if (!projectId) {
                    flash("Open a project");
                    return;
                  }
                  try {
                    applyCanvasTwistToBoard(projectId, card.content);
                    flash("Added to board");
                  } catch (err) {
                    flash(
                      err instanceof Error ? err.message : "Apply failed",
                    );
                  }
                }}
              >
                <BookPlus className="size-3.5" />
              </Action>
            )}
            {isCanvasOutline && card.status === "complete" && card.content && (
              <>
                <Action
                  label="Apply to outline"
                  primary
                  onClick={() => {
                    void (async () => {
                      const chapters = parseOutlineChaptersFromContent(
                        card.content,
                      );
                      if (chapters.length === 0) {
                        flash("Could not parse outline chapters");
                        return;
                      }
                      const existingCount =
                        useBibleStore.getState().data.plot.outlineChapters
                          ?.length ?? 0;
                      const mode: OutlineApplyMode = "replace";
                      const copy = outlineApplyConfirmCopy({
                        existingCount,
                        proposedCount: chapters.length,
                        mode,
                      });
                      const ok = await requestConfirm({
                        title: copy.title,
                        description: copy.description,
                        confirmLabel: copy.confirmLabel,
                        mode: "generic",
                      });
                      if (!ok) return;
                      try {
                        applyProposedOutlineChapters(chapters, mode);
                        useBibleStore.getState().openModal("plot");
                        flash(
                          existingCount > 0
                            ? "Outline replaced in Plot"
                            : "Outline applied to Plot",
                        );
                      } catch (err) {
                        flash(
                          err instanceof Error ? err.message : "Apply failed",
                        );
                      }
                    })();
                  }}
                >
                  <BookPlus className="size-3.5" />
                </Action>
                {outlineChapterCount > 0 && (
                  <Action
                    label="Append to outline"
                    onClick={() => {
                      void (async () => {
                        const chapters = parseOutlineChaptersFromContent(
                          card.content,
                        );
                        if (chapters.length === 0) {
                          flash("Could not parse outline chapters");
                          return;
                        }
                        const existingCount =
                          useBibleStore.getState().data.plot.outlineChapters
                            ?.length ?? 0;
                        const mode: OutlineApplyMode = "append";
                        const copy = outlineApplyConfirmCopy({
                          existingCount,
                          proposedCount: chapters.length,
                          mode,
                        });
                        const ok = await requestConfirm({
                          title: copy.title,
                          description: copy.description,
                          confirmLabel: copy.confirmLabel,
                          mode: "generic",
                        });
                        if (!ok) return;
                        try {
                          applyProposedOutlineChapters(chapters, mode);
                          useBibleStore.getState().openModal("plot");
                          flash("Chapters appended to Plot outline");
                        } catch (err) {
                          flash(
                            err instanceof Error ? err.message : "Apply failed",
                          );
                        }
                      })();
                    }}
                  >
                    <CornerDownRight className="size-3.5" />
                  </Action>
                )}
              </>
            )}
            {isWorldMap && card.status === "complete" && card.content && (
              <>
                {extractJsonObject(card.content) && (
                  <Action
                    label="Re-apply to map"
                    onClick={() => {
                      void (async () => {
                        const projectId =
                          useProjectStore.getState().activeProjectId;
                        if (!projectId) {
                          flash("Open a project");
                          return;
                        }
                        const ok = await requestConfirm({
                          title: "Re-apply World Map AI result?",
                          description:
                            "Moves pins and merges connections from this History card. You can Undo last AI map on the World Map panel.",
                          confirmLabel: "Re-apply",
                          mode: "generic",
                        });
                        if (!ok) return;
                        try {
                          const result = reapplyWorldMapAiContent(card.content);
                          if (!result) {
                            flash("Could not parse layout from this card");
                            return;
                          }
                          useWorldMapStore.getState().setPanelOpen(true);
                          flash("Map updated from History");
                        } catch (err) {
                          flash(
                            err instanceof Error ? err.message : "Apply failed",
                          );
                        }
                      })();
                    }}
                  >
                    <RefreshCw className="size-3.5" />
                  </Action>
                )}
                <Action
                  label="Apply journey"
                  primary
                  onClick={() => {
                    void (async () => {
                      const projectId =
                        useProjectStore.getState().activeProjectId;
                      if (!projectId) {
                        flash("Open a project");
                        return;
                      }
                      // Prefer structured JSON journey when present
                      if (extractJsonObject(card.content)) {
                        const ok = await requestConfirm({
                          title: "Apply journey to World Map?",
                          description:
                            "Applies journey stops, path connections, and arranges pins when the card includes JSON. Existing edges are merged, not wiped.",
                          confirmLabel: "Apply",
                          mode: "generic",
                        });
                        if (!ok) return;
                        try {
                          const result = reapplyWorldMapAiContent(card.content);
                          if (!result) {
                            flash("Could not parse journey from this card");
                            return;
                          }
                          useWorldMapStore.getState().setPanelOpen(true);
                          flash("Journey applied to map");
                        } catch (err) {
                          flash(
                            err instanceof Error ? err.message : "Apply failed",
                          );
                        }
                        return;
                      }
                      const { title, names } = parseJourneyFromText(
                        card.content,
                      );
                      if (names.length < 2) {
                        flash("Need 2+ named stops");
                        return;
                      }
                      const ok = await requestConfirm({
                        title: "Apply journey to World Map?",
                        description: `Create journey “${title}” with ${names.length} stop(s): ${names.slice(0, 5).join(", ")}${names.length > 5 ? "…" : ""}. Also connects consecutive stops and arranges them along a path.`,
                        confirmLabel: "Apply journey",
                        mode: "generic",
                      });
                      if (!ok) return;
                      const locations =
                        useBibleStore.getState().data.world.locations;
                      applyJourneyFromNames(
                        projectId,
                        title,
                        names,
                        locations,
                      );
                      useWorldMapStore.getState().setPanelOpen(true);
                      flash("Journey applied");
                    })();
                  }}
                >
                  <MapPinIcon />
                </Action>
              </>
            )}
            {isContinuity && card.status === "complete" && card.content && (
              <Action
                label="Track promises"
                onClick={() => {
                  const projectId = useProjectStore.getState().activeProjectId;
                  if (!projectId) {
                    flash("Open a project");
                    return;
                  }
                  const items = extractPromisesFromContinuity(card.content);
                  if (items.length === 0) {
                    flash("No open questions found");
                    return;
                  }
                  usePromiseTrackerStore
                    .getState()
                    .addFromTexts(projectId, items);
                  flash(`Tracked ${items.length}`);
                }}
              >
                <BookPlus className="size-3.5" />
              </Action>
            )}
            <Action
              label="Copy"
              disabled={!card.content}
              disabledReason="Nothing to copy yet"
              onClick={() => {
                const text = relatedPicks && pickedWord ? pickedWord : card.content;
                void copyText(text).then(() => flash("Copied"));
              }}
            >
              <Copy className="size-3.5" />
            </Action>
            {isSelectionRewrite && card.status === "complete" && (
              <>
                <Action
                  label={previewing ? "Clear preview" : "Preview"}
                  disabled={!card.content || !card.beforeSnippet}
                  disabledReason="Needs the original text to compare"
                  onClick={onPreview}
                >
                  <Eye className="size-3.5" />
                </Action>
                <Action
                  label="Edit this version"
                  disabled={!card.content}
                  onClick={onEditVersion}
                >
                  <PencilLine className="size-3.5" />
                </Action>
              </>
            )}
            {card.tool === "write" && card.status === "complete" && (
              <Action
                label={continuing ? "Continuing…" : "Keep & continue"}
                disabled={!card.content || !canAi || busy || continuing}
                disabledReason={
                  !canAi
                    ? "Turn on AI to continue"
                    : busy || continuing
                      ? "Another AI request is running"
                      : "Nothing to continue from yet"
                }
                onClick={() => void onKeepAndContinue()}
              >
                {continuing ? (
                  <ThinkingSpinner />
                ) : (
                  <CornerDownRight className="size-3.5" />
                )}
              </Action>
            )}
            {card.tool === "analyze" && card.status === "complete" && (
              <AnalyzeReviewAction />
            )}
          </>
        )}
        {/* Light thumbs for non-brainstorm complete text cards (menu only) */}
        {!isImage && !brainstormIdea && card.status === "complete" && card.content && (
          <>
            <Action
              label="Thumbs up"
              pressed={card.thumbs === "up"}
              onClick={() =>
                updateCard(card.id, { thumbs: card.thumbs === "up" ? null : "up" })
              }
            >
              <ThumbsUp
                className={cn(
                  "size-3.5",
                  card.thumbs === "up" && "text-[var(--dc-success-fg)]",
                )}
              />
            </Action>
            <Action
              label="Thumbs down"
              pressed={card.thumbs === "down"}
              onClick={() =>
                updateCard(card.id, {
                  thumbs: card.thumbs === "down" ? null : "down",
                })
              }
            >
              <ThumbsDown
                className={cn(
                  "size-3.5",
                  card.thumbs === "down" && "text-[var(--dc-danger-fg)]",
                )}
              />
            </Action>
          </>
        )}
        <Action
          label="Delete"
          danger
          onClick={() => {
            void (async () => {
              const ok = await requestConfirm({
                title: "Delete this history card?",
                description:
                  "History is session-only and is not kept in the Recycling Bin.",
                confirmLabel: "Delete",
                mode: "generic",
              });
              if (ok) removeCard(card.id);
            })();
          }}
        >
          <Trash2 className="size-3.5" />
        </Action>
      </CardActions>
    </article>
  );
}

function AnalyzeReviewAction() {
  const canReview = useAnalyzeStore(
    (s) => s.proposalReady || s.proposal != null,
  );
  const openReview = useAnalyzeStore((s) => s.openReview);
  return (
    <Action
      label="Review again"
      primary
      disabled={!canReview}
      disabledReason="No analysis to review yet"
      onClick={() => openReview()}
    >
      <ScanSearch className="size-3.5" />
    </Action>
  );
}

function MapPinIcon() {
  return (
    <svg
      className="size-3.5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden
    >
      <path d="M12 21s-6-5.5-6-10a6 6 0 1 1 12 0c0 4.5-6 10-6 10z" />
      <circle cx="12" cy="11" r="2" />
    </svg>
  );
}

/** standard purple adds + muted strike-through deletions. */
function RelatedWordsPicker({
  terms,
  picked,
  source,
  onPick,
}: {
  terms: string[];
  picked: string | null;
  source?: string;
  onPick: (term: string) => void;
}) {
  const on = source?.trim() ? `“${source.trim()}”` : "the selection";
  return (
    <div className="space-y-1.5 whitespace-normal">
      <div role="group" aria-label="Pick a word" className="flex flex-wrap gap-1.5">
        {terms.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={picked === t}
            onClick={() => onPick(t)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs ring-1 transition-colors",
              picked === t
                ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)] ring-[var(--dc-ink)]"
                : "bg-[var(--dc-surface)] text-[var(--dc-ink)] ring-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)]",
            )}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        {picked
          ? `Replace ${on} with “${picked}”, or insert it before or after.`
          : `Pick one word, then Replace ${on} or insert it before or after.`}
      </p>
    </div>
  );
}

function StatusPill({
  status,
  tool,
  image,
}: {
  status: HistoryCard["status"];
  tool?: string;
  image?: boolean;
}) {
  if (status === "pending") {
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--dc-warn-bg)] px-2 py-0.5 text-xs text-[var(--dc-warn-fg)]">
        <ThinkingLabel label={thinkingVerb(tool, image)} className="text-[var(--dc-warn-fg)]" />
      </span>
    );
  }
  if (status === "error" || status === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-danger-bg)] px-2 py-0.5 text-xs text-[var(--dc-danger-fg)]">
        <XCircle className="size-3" />
        {status === "cancelled" ? "Cancelled" : "Error"}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-[var(--dc-success-bg)] px-2 py-0.5 text-xs text-[var(--dc-success-fg)]">
      Done
    </span>
  );
}

type ActionSurface =
  | { mode: "plain" }
  | { mode: "inline" }
  | { mode: "menu"; close: () => void };

const ActionSurfaceContext = createContext<ActionSurface>({ mode: "plain" });

const MENU_ITEM_CLASS =
  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] disabled:cursor-not-allowed disabled:opacity-55";

/**
 * One card action. Inside `CardActions` the same declaration renders twice:
 * a `primary` action shows inline as a button, every other action shows as a
 * menu item in the card's overflow menu. Outside `CardActions` it is a plain
 * inline button (the anchor-fallback banner uses it that way).
 */
function Action({
  label,
  ariaLabel,
  onClick,
  disabled,
  disabledReason,
  primary,
  danger,
  pressed,
  children,
}: {
  label: string;
  /** Accessible name when the visible label alone is ambiguous. */
  ariaLabel?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Shown as a tooltip while disabled, so a greyed-out item explains itself. */
  disabledReason?: string;
  /** Inline in the footer (at most one per card); everything else is in the menu. */
  primary?: boolean;
  /** Destructive: menu shows it last, after a separator. */
  danger?: boolean;
  /** Toggle state (thumbs). */
  pressed?: boolean;
  children: ReactNode;
}) {
  const surface = useContext(ActionSurfaceContext);
  const title = disabled && disabledReason ? disabledReason : undefined;
  if (surface.mode === "inline" && !primary) return null;
  if (surface.mode === "menu") {
    if (primary) return null;
    return (
      <button
        type="button"
        role={pressed === undefined ? "menuitem" : "menuitemcheckbox"}
        aria-checked={pressed}
        aria-label={ariaLabel}
        disabled={disabled}
        title={title}
        data-danger={danger ? "true" : undefined}
        onClick={() => {
          surface.close();
          onClick();
        }}
        className={cn(
          MENU_ITEM_CLASS,
          danger &&
            "mt-1 rounded-t-none border-t border-[var(--dc-border)] text-[var(--dc-danger-fg)]",
          pressed && "font-semibold",
        )}
      >
        <span className="inline-flex size-3.5 shrink-0 items-center justify-center" aria-hidden>
          {children}
        </span>
        {label}
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      data-primary-action={primary ? "true" : undefined}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-[var(--dc-panel-solid,#fff)] disabled:opacity-40",
        primary && surface.mode === "inline" && "font-semibold ring-1 ring-[var(--dc-border)]",
      )}
    >
      {children}
      {label}
    </button>
  );
}

/**
 * History card footer: the declared actions split into one primary button and
 * an overflow menu holding the rest. Nothing is dropped; each item is a real
 * menu item, disabled ones say why, and the destructive one sits last.
 */
function CardActions({
  cardLabel,
  note,
  working,
  children,
}: {
  cardLabel: string;
  note: string | null;
  /** A menu action is still running (keep & continue, save to images). */
  working: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpen(false));
  const close = () => {
    setOpen(false);
    rootRef.current?.querySelector("button")?.focus();
  };
  const menuSurface = useMemo<ActionSurface>(
    () => ({ mode: "menu", close }),
    // close only touches refs and a stable setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <footer className="mt-2 flex flex-wrap items-center gap-1">
      <ActionSurfaceContext.Provider value={{ mode: "inline" }}>
        {children}
      </ActionSurfaceContext.Provider>
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          className="dc-icon-btn-sm inline-flex items-center"
          aria-label={
            working ? `More actions for ${cardLabel} (working…)` : `More actions for ${cardLabel}`
          }
          aria-haspopup="menu"
          aria-expanded={open}
          title="More actions"
          data-testid="history-card-more"
          onClick={() => setOpen((v) => !v)}
        >
          {working ? (
            <ThinkingSpinner />
          ) : (
            <MoreHorizontal className="size-3.5" aria-hidden />
          )}
        </button>
        {open && (
          <AnchoredMenu
            ref={menuRef}
            anchorRef={rootRef}
            align="end"
            role="menu"
            focusFirst
            aria-label={`Actions for ${cardLabel}`}
            className="min-w-[12rem] max-w-[18rem] rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-1 shadow-lg"
            onEscape={close}
          >
            <ActionSurfaceContext.Provider value={menuSurface}>
              {children}
            </ActionSurfaceContext.Provider>
          </AnchoredMenu>
        )}
      </div>
      {note && (
        <span className="ml-auto text-xs text-[var(--dc-ink-muted)]">{note}</span>
      )}
    </footer>
  );
}
