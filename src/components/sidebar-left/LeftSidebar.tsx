import {
  BIBLE_SWITCH_LABEL,
  bibleSwitchDetail,
} from "@/domain/bible/bibleOnOffCopy";
import {
  ReviewCountBadge,
  reviewCountLabel,
  useBibleSyncReviewCount,
} from "@/components/bibleSync/BibleSyncReviewQueue";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import {
  BookOpen,
  Eye,
  EyeOff,
  GripVertical,
  PanelLeftClose,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { countWords } from "@/lib/wordCount";
import { moveId } from "@/lib/chapterOrder";
import { planFlip } from "@/lib/flipRows";
import { MOTION, motionDuration } from "@/lib/motion";
import { useChapterDrag } from "@/components/sidebar-left/useChapterDrag";
import { suggestChapterTitles } from "@/domain/tools/suggestChapterTitles";
import { useBibleStore } from "@/stores/bibleStore";
import { requestConfirm, softDeleteCopy } from "@/stores/confirmStore";
import { useCanUseAi } from "@/ai/canUseAi";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";

/** Per-chapter word counts, recomputed only for chapters whose text changed. */
const wordCountCache = new Map<string, { body: string; count: number }>();
function cachedWordCount(id: string, body: string): number {
  const hit = wordCountCache.get(id);
  if (hit && hit.body === body) return hit.count;
  const count = countWords(body);
  wordCountCache.set(id, { body, count });
  return count;
}

export function formatChapterWords(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "word" : "words"}`;
}

export function LeftSidebar() {
  const documents = useProjectStore((s) => s.documents);
  const activeDocumentId = useProjectStore((s) => s.activeDocumentId);
  const selectDocument = useProjectStore((s) => s.selectDocument);
  const createDocument = useProjectStore((s) => s.createDocument);
  const deleteDocument = useProjectStore((s) => s.deleteDocument);
  const reorderDocuments = useProjectStore((s) => s.reorderDocuments);
  const bibleEnabled = useBibleStore((s) => s.enabled);
  const setEnabled = useBibleStore((s) => s.setEnabled);
  const openModal = useBibleStore((s) => s.openModal);
  const bibleReviewCount = useBibleSyncReviewCount();
  const toggleLeftSidebar = useShellStore((s) => s.toggleLeftSidebar);
  const renameDocument = useProjectStore((s) => s.renameDocument);
  const setDocumentExcludeFromAi = useProjectStore(
    (s) => s.setDocumentExcludeFromAi,
  );
  const canAi = useCanUseAi();
  const liveWordCount = useProjectStore((s) => s.liveWordCount);
  const listRef = useRef<HTMLDivElement>(null);
  /**
   * Roving tab stop: the chapter list is ONE Tab stop (the open chapter, or the
   * last row focused). ↑/↓/Home/End move between chapters; once a row has
   * focus its own controls (reorder grip, suggest, recycle, eye) join the Tab
   * order, so a 40-chapter book no longer costs 200 Tab presses before the
   * manuscript.
   */
  const [rovingId, setRovingId] = useState<string | null>(null);
  const [focusRowId, setFocusRowId] = useState<string | null>(null);
  const openRefs = useRef(new Map<string, HTMLButtonElement>());
  const [titlePicks, setTitlePicks] = useState<{
    docId: string;
    titles: string[];
  } | null>(null);

  const ids = useMemo(() => documents.map((d) => d.id), [documents]);

  /**
   * Reorder = drag the grip, or focus the grip and press ↑ / ↓. Nothing moves
   * on a plain click (live-pass r2: a click aimed at a title must never
   * reorder), a drag needs a few pixels of travel, and every move offers Undo.
   */
  const moveTo = async (id: string, toIndex: number) => {
    const before = documents.map((d) => d.id);
    const next = moveId(before, id, toIndex);
    if (!next) return;
    await reorderDocuments(next);
    const title =
      documents.find((d) => d.id === id)?.title.trim() || "Untitled";
    const pos = next.indexOf(id) + 1;
    toast(`Moved “${title}” to position ${pos} of ${next.length}`, "success", {
      action: {
        label: "Undo",
        onClick: () => {
          const now = useProjectStore.getState().documents.map((d) => d.id);
          // Only undo onto the same set of chapters (none added/removed since).
          if (
            now.length !== before.length ||
            !before.every((x) => now.includes(x))
          )
            return;
          void reorderDocuments(before);
        },
      },
    });
  };

  const { drag, gripHandlers, consumeClick } = useChapterDrag({
    ids,
    containerRef: listRef,
    onMove: (id, to) => void moveTo(id, to),
  });
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const flipBefore = useRef<Map<string, number>>(new Map());
  const flipHadList = useRef(false);
  useLayoutEffect(() => {
    const root = listRef.current;
    const before = flipBefore.current;
    const had = flipHadList.current;
    const after = new Map<string, number>();
    if (root) {
      for (const id of ids) {
        const el = root.querySelector<HTMLElement>(
          `[data-chapter-row="${CSS.escape(id)}"]`,
        );
        if (!el) continue;
        after.set(id, el.getBoundingClientRect().top);
      }
      if (!drag) {
        for (const plan of planFlip(before, after, had)) {
          const el = root.querySelector<HTMLElement>(
            `[data-chapter-row="${CSS.escape(plan.id)}"]`,
          );
          if (!el) continue;
          if (plan.entered) {
            el.classList.add("dc-row-enter");
            continue;
          }
          el.style.transition = "none";
          el.style.transform = `translateY(${plan.dy}px)`;
          requestAnimationFrame(() => {
            el.style.transition = `transform var(--dc-motion-base, ${MOTION.base}ms) var(--dc-ease-standard, ease)`;
            el.style.transform = "";
          });
        }
      }
    }
    flipBefore.current = after;
    flipHadList.current = ids.length > 0;
  }, [ids, drag]);

  const effectiveRovingId =
    rovingId && documents.some((d) => d.id === rovingId)
      ? rovingId
      : documents.some((d) => d.id === activeDocumentId)
        ? activeDocumentId
        : (documents[0]?.id ?? null);

  const onRowKeyNav = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let to = -1;
    if (e.key === "ArrowDown") to = Math.min(documents.length - 1, index + 1);
    else if (e.key === "ArrowUp") to = Math.max(0, index - 1);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = documents.length - 1;
    if (to < 0) return;
    e.preventDefault();
    const target = documents[to];
    if (!target) return;
    setRovingId(target.id);
    openRefs.current.get(target.id)?.focus();
  };

  const chapters = documents.filter((d) => d.kind !== "folder");
  const totalWords = chapters.reduce(
    (sum, d) =>
      sum +
      (d.id === activeDocumentId
        ? liveWordCount
        : cachedWordCount(d.id, d.body)),
    0,
  );

  return (
    <div className="flex h-full flex-col bg-[var(--dc-surface)]">
      <div className="border-b border-[var(--dc-border)] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="dc-serif min-w-0 flex-1 truncate text-base">
            Chapters
          </h2>
          <button
            type="button"
            onClick={() => void createDocument("Untitled", "document")}
            className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-[var(--dc-panel-solid)] px-2.5 text-sm shadow-[var(--dc-shadow-sm)] hover:bg-[var(--dc-hover-fill)]"
          >
            <Plus className="size-3.5" />
            New
          </button>
          <button
            type="button"
            title="Hide documents sidebar"
            aria-label="Hide documents sidebar"
            onClick={toggleLeftSidebar}
            className="dc-icon-btn shrink-0"
          >
            <PanelLeftClose className="size-4" />
          </button>
        </div>
        <p
          className="mt-0.5 truncate text-xs text-[var(--dc-ink-muted)] dc-nums"
          data-testid="chapter-totals"
        >
          {chapters.length} {chapters.length === 1 ? "chapter" : "chapters"} ·{" "}
          {formatChapterWords(totalWords)}
        </p>
      </div>

      {drag && (
        <div
          data-testid="chapter-drag-ghost"
          aria-hidden
          className="pointer-events-none fixed z-[var(--dc-z-dropdown)] max-w-[14rem] truncate rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid)] px-2 py-1 text-sm text-[var(--dc-ink)] shadow-[var(--dc-shadow-md)]"
          style={{ transform: `translate(${drag.x + 12}px, ${drag.y - 12}px)` }}
        >
          {documents.find((d) => d.id === drag.id)?.title || "Chapter"}
        </div>
      )}
      <div
        ref={listRef}
        className="flex-1 overflow-auto px-2 py-3 text-sm"
        data-testid="chapter-list"
      >
        {documents.map((doc, index) => {
          const words =
            doc.kind === "folder"
              ? null
              : doc.id === activeDocumentId
                ? liveWordCount
                : cachedWordCount(doc.id, doc.body);
          const grip = gripHandlers(doc.id);
          const isRoving = doc.id === effectiveRovingId;
          // Secondary controls join the Tab order only once their row has focus.
          const rowTab = focusRowId === doc.id ? 0 : -1;
          return (
            <div
              key={doc.id}
              role="presentation"
              data-chapter-row={doc.id}
              onFocus={() => {
                setRovingId(doc.id);
                setFocusRowId(doc.id);
              }}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setFocusRowId((cur) => (cur === doc.id ? null : cur));
              }}
              className={cn(
                "group relative flex items-center gap-0.5 rounded-lg px-0.5 py-0.5",
                activeDocumentId === doc.id &&
                  "bg-[var(--dc-panel-solid)] shadow-[var(--dc-shadow-sm)]",
                drag?.id === doc.id && "opacity-40",
                leavingId === doc.id && "dc-row-leave",
              )}
            >
              {drag && drag.slot === index && (
                <span
                  aria-hidden
                  data-testid="chapter-drop-indicator"
                  className="dc-drop-line pointer-events-none absolute inset-x-1 -top-px h-0.5 rounded-full bg-[var(--dc-accent)]"
                />
              )}
              {drag &&
                index === documents.length - 1 &&
                drag.slot === documents.length && (
                  <span
                    aria-hidden
                    data-testid="chapter-drop-indicator"
                    className="dc-drop-line pointer-events-none absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-[var(--dc-accent)]"
                  />
                )}
              {documents.length > 1 ? (
                <button
                  type="button"
                  tabIndex={rowTab}
                  aria-label={`Reorder ${doc.title}`}
                  aria-roledescription="draggable chapter"
                  title="Drag to reorder — or press ↑ / ↓"
                  data-chapter-grip=""
                  className="dc-chrome-btn shrink-0 cursor-grab touch-none px-0 opacity-60 hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
                  onClick={(e) => e.preventDefault()}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      void moveTo(doc.id, index - 1);
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      void moveTo(doc.id, index + 1);
                    } else if (e.key === "Home") {
                      e.preventDefault();
                      void moveTo(doc.id, 0);
                    } else if (e.key === "End") {
                      e.preventDefault();
                      void moveTo(doc.id, documents.length - 1);
                    }
                  }}
                  {...grip}
                >
                  <GripVertical className="size-4" />
                </button>
              ) : null}
              <button
                type="button"
                ref={(el) => {
                  if (el) openRefs.current.set(doc.id, el);
                  else openRefs.current.delete(doc.id);
                }}
                tabIndex={isRoving ? 0 : -1}
                onKeyDown={(e) => onRowKeyNav(e, index)}
                onClick={() => {
                  if (consumeClick()) return;
                  void selectDocument(doc.id);
                }}
                title={doc.title}
                aria-current={activeDocumentId === doc.id ? "true" : undefined}
                aria-describedby={
                  words == null ? undefined : `dc-ch-words-${doc.id}`
                }
                className="flex min-w-0 flex-1 flex-col rounded-md px-1.5 pb-0 pt-1 text-left hover:bg-[var(--dc-hover-fill)]"
              >
                <span
                  className={cn(
                    // Whole words wrap to a second line; a word is only split
                    // when it cannot fit a line by itself. The hover actions
                    // sit on the word-count line, never over the title.
                    "min-w-0 line-clamp-2 break-words leading-snug",
                    doc.excludeFromAi && "italic text-[var(--dc-ink-muted)]",
                  )}
                >
                  {doc.title}
                </span>
                {words != null && (
                  <span
                    id={`dc-ch-words-${doc.id}`}
                    aria-hidden="true"
                    data-testid="chapter-words"
                    className="dc-nums flex min-h-6 items-center text-xs text-[var(--dc-ink-muted)]"
                  >
                    {formatChapterWords(words)}
                  </span>
                )}
              </button>
              <button
                type="button"
                tabIndex={rowTab}
                className={cn(
                  "dc-icon-btn-sm invisible absolute bottom-0.5 right-[3.5rem] !min-h-6 !min-w-6 opacity-80 group-focus-within:visible group-hover:visible hover:opacity-100",
                )}
                aria-label={`Suggest titles for ${doc.title}`}
                title="Suggest chapter titles"
                disabled={!canAi}
                onClick={() => {
                  void suggestChapterTitles(doc.id)
                    .then((titles) => {
                      setTitlePicks({ docId: doc.id, titles });
                      toast("Pick a title below (or in History)", "success");
                    })
                    .catch((err) =>
                      toast(
                        err instanceof Error
                          ? err.message
                          : "Title suggest failed",
                        "error",
                      ),
                    );
                }}
              >
                <Sparkles className="size-3.5" />
              </button>
              <button
                type="button"
                tabIndex={rowTab}
                className={cn(
                  "dc-icon-btn-sm invisible absolute bottom-0.5 right-[2rem] !min-h-6 !min-w-6 opacity-80 group-focus-within:visible group-hover:visible hover:opacity-100",
                )}
                aria-label={`Move ${doc.title} to Recycling Bin`}
                onClick={() => {
                  void (async () => {
                    const name = doc.title.trim() || "Untitled";
                    const ok = await requestConfirm(softDeleteCopy(name));
                    if (!ok) return;
                    setLeavingId(doc.id);
                    await new Promise((resolve) =>
                      window.setTimeout(resolve, motionDuration(MOTION.fast)),
                    );
                    await deleteDocument(doc.id);
                    setLeavingId(null);
                    toast(`Moved “${name}” to Recycling Bin`, "success");
                  })();
                }}
              >
                <Trash2 className="size-3.5" />
              </button>
              {/*
              Eye stays LAST and always visible, vertically centred at the row's
              right edge. The two hover-only actions are absolutely placed on
              the word-count line, so revealing them never moves anything and
              never covers the title (live test: a click aimed at a long title
              once hit the eye).
            */}
              {/*
              Tooltip is rendered from state, not a native `title`: WebKitGTK
              keeps a native tooltip on screen after the click, so a visible
              chapter still read "Show to AI" after hide → show (live-pass).
            */}
              <span className="group/eye relative ml-0.5 inline-flex shrink-0">
                <button
                  type="button"
                  tabIndex={rowTab}
                  className={cn(
                    // SSJ-002: included eye was easy to miss at ~50% resting opacity.
                    "dc-icon-btn-sm shrink-0 opacity-80 hover:bg-[var(--dc-hover-fill)] hover:opacity-100",
                    doc.excludeFromAi &&
                      "text-[var(--dc-caution-text)] opacity-90",
                  )}
                  aria-label={doc.excludeFromAi ? "Show to AI" : "Hide from AI"}
                  aria-pressed={Boolean(doc.excludeFromAi)}
                  data-no-tooltip
                  onClick={(e) => {
                    e.stopPropagation();
                    const hide = !doc.excludeFromAi;
                    void setDocumentExcludeFromAi(doc.id, hide).then(() => {
                      toast(
                        hide
                          ? `“${doc.title}” hidden from AI`
                          : `“${doc.title}” shown to AI again`,
                        "success",
                      );
                    });
                  }}
                >
                  {doc.excludeFromAi ? (
                    <EyeOff className="size-3.5" />
                  ) : (
                    <Eye className="size-3.5" />
                  )}
                </button>
                <span
                  role="tooltip"
                  className="pointer-events-none absolute right-0 top-full z-20 mt-1 hidden whitespace-nowrap rounded bg-[var(--dc-ink)] px-2 py-0.5 text-xs text-[var(--dc-panel-solid,#fff)] shadow-[var(--dc-shadow-sm)] group-hover/eye:block group-focus-within/eye:block"
                >
                  {doc.excludeFromAi ? "Show to AI" : "Hide from AI"}
                </span>
              </span>
            </div>
          );
        })}
        {titlePicks && (
          <div className="mt-2 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-2 text-xs shadow-sm">
            <p className="mb-1 font-medium">Pick a chapter title</p>
            <ul className="space-y-1">
              {titlePicks.titles.map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1 text-left hover:bg-[var(--dc-surface)]"
                    onClick={() => {
                      void renameDocument(titlePicks.docId, t).then(() => {
                        toast(`Renamed to “${t}”`, "success");
                        setTitlePicks(null);
                      });
                    }}
                  >
                    {t}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-1 text-[var(--dc-muted)] underline"
              onClick={() => setTitlePicks(null)}
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-[var(--dc-border)] px-3 py-2">
        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            className="inline-flex min-h-6 min-w-0 items-center gap-1.5 font-medium hover:underline"
            onClick={() => openModal()}
            title="Open Story Bible (Ctrl+B)"
            aria-label="Open Story Bible"
          >
            <BookOpen className="size-4 shrink-0" />
            <span className="truncate">Story Bible</span>
          </button>
          {bibleReviewCount > 0 && (
            <button
              type="button"
              className="shrink-0 rounded-full"
              title="Chapter-update suggestions to review"
              aria-label={`${reviewCountLabel(bibleReviewCount)} — open Story Bible`}
              onClick={() => {
                useBibleSyncStore.getState().setReviewPanelOpen(true);
                openModal();
              }}
            >
              <ReviewCountBadge count={bibleReviewCount} />
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={bibleEnabled}
            aria-label={BIBLE_SWITCH_LABEL}
            title={bibleSwitchDetail(bibleEnabled)}
            onClick={() => void setEnabled(!bibleEnabled)}
            className={`dc-switch ${
              bibleEnabled ? "bg-[var(--dc-accent)]" : "bg-[var(--dc-border)]"
            }`}
          >
            <span />
          </button>
        </div>
      </div>
    </div>
  );
}
