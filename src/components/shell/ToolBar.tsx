import { Fragment, useCallback, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { usePovStore } from "@/stores/povStore";
import { ChevronDown } from "lucide-react";
import { StoryToolIcon } from "@/components/storyTools/StoryToolIcon";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { BrainstormButton, BrainstormPanel } from "@/components/tools/brainstorm/BrainstormButton";
import { DescribeButton, DescribePanel } from "@/components/tools/describe/DescribeButton";
import { ExpandMoreItem } from "@/components/tools/expand/ExpandPanel";
import { openContinuityCoachPanel } from "@/components/continuity/ContinuityCoachPanel";
import {
  FeedbackPanel,
  MoreToolsMenu,
  QuickEditPanel,
  VisualizePanel,
} from "@/components/tools/extra/ExtraTools";
import { RewriteButton, RewritePanel } from "@/components/tools/rewrite/RewriteButton";
import { WriteButton } from "@/components/tools/write/WriteButton";
import type { ToolbarToolId } from "@/domain/shell/toolbarLayout";
import { TOOLBAR_TOOL_LABELS } from "@/domain/shell/toolbarLayout";
import {
  resolveUnpinnedHost,
  shellDismissableOpenTools,
  type UnpinnedHostKind,
} from "@/domain/shell/toolbarToolRegistry";
import {
  ensureSparkPendingSource,
  runSensoryRewrite,
  runShrinkRay,
  runStoryTool,
} from "@/domain/tools/runStoryTools";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { focusManuscript } from "@/components/ui/focusManuscript";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { usePromiseTrackerStore } from "@/stores/promiseTrackerStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { useToolbarLayoutStore } from "@/stores/toolbarLayoutStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

/** Capture selection before one-shot AI toolbar runs blur the editor. */
function runWithFrozenSource(fn: () => Promise<unknown>): Promise<unknown> {
  ensureSparkPendingSource();
  return fn();
}

const DISMISSABLE = new Set(shellDismissableOpenTools());

export function ToolBar() {
  const openTool = useShellStore((s) => s.openTool);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setMoreToolsSection = useShellStore((s) => s.setMoreToolsSection);
  const moreToolsSection = useShellStore((s) => s.moreToolsSection);
  const openTo = useSettingsStore((s) => s.openTo);
  const setDraftOpen = useDraftStore((s) => s.setPanelOpen);
  const setCanvasOpen = useCanvasStore((s) => s.setBoardOpen);
  const setWorldMapOpen = useWorldMapStore((s) => s.setPanelOpen);
  const setStoryToolsOpen = useStoryToolsStore((s) => s.setPanelOpen);
  const pinnedIds = useStoryToolsStore((s) => s.pinnedIds);
  const allStoryTools = useStoryToolsStore((s) => s.allStoryTools);
  const pinned = allStoryTools().filter((t) => pinnedIds.includes(t.id));
  const pinnedToolIds = useToolbarLayoutStore((s) => s.pinnedToolIds);
  const moreOpen = openTool === "more";
  const expandMoreOpen = openTool === "expand-more";
  const rootRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);

  const unpinned = resolveUnpinnedHost(openTool, pinnedToolIds);

  const closeUnpinned = useCallback(() => {
    if (unpinned?.toolId === "analyze") {
      useAnalyzeStore.getState().closePanel();
    }
    setOpenTool(null);
  }, [unpinned?.toolId, setOpenTool]);

  useEffect(() => {
    if (!openTool || !DISMISSABLE.has(openTool)) return;
    // Unpinned panel hosts dismiss relative to the panel (see UnpinnedToolHost).
    if (unpinned) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      // Portaled menus are not inside the toolbar DOM.
      if (target instanceof Element && target.closest("[data-anchored-menu]")) return;
      if (openTool === "analyze") {
        useAnalyzeStore.getState().closePanel();
      } else {
        setOpenTool(null);
      }
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [openTool, setOpenTool, unpinned]);

  useEffect(() => {
    if (!openTool) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target;
      // A portaled menu or an open dialog handles its own Escape.
      if (
        target instanceof Element &&
        target.closest("[data-anchored-menu], [role='dialog']")
      ) {
        return;
      }
      e.preventDefault();
      closeUnpinned();
      focusManuscript();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTool, closeUnpinned]);

  useEffect(() => {
    if (openTool === "draft") {
      setDraftOpen(true);
      setOpenTool(null);
    } else if (openTool === "canvas") {
      setCanvasOpen(true);
      setOpenTool(null);
    } else if (openTool === "plugins") {
      setStoryToolsOpen(true);
      setOpenTool(null);
    }
  }, [
    openTool,
    setDraftOpen,
    setCanvasOpen,
    setStoryToolsOpen,
    setOpenTool,
  ]);

  function renderToolbarTool(id: ToolbarToolId): ReactNode {
    switch (id) {
      case "write":
        return <WriteButton />;
      case "rewrite":
        return <RewriteButton />;
      case "describe":
        return <DescribeButton />;
      case "brainstorm":
        return <BrainstormButton />;
      case "analyze":
        return (
          <ToolPill
            label={TOOLBAR_TOOL_LABELS.analyze}
            open={openTool === "analyze"}
            onToggle={() => {
              if (openTool === "analyze") {
                useAnalyzeStore.getState().closePanel();
                setOpenTool(null);
              } else {
                useAnalyzeStore.getState().openPanel({ scope: "document" });
              }
            }}
          >
            <AnalyzePanel
              onClose={() => {
                useAnalyzeStore.getState().closePanel();
                setOpenTool(null);
              }}
            />
          </ToolPill>
        );
      case "feedback":
        return (
          <ToolPill
            label={TOOLBAR_TOOL_LABELS.feedback}
            open={openTool === "feedback"}
            onToggle={() => {
              if (openTool !== "feedback") ensureSparkPendingSource();
              setOpenTool(openTool === "feedback" ? null : "feedback");
            }}
          >
            <FeedbackPanel onDone={() => setOpenTool(null)} />
          </ToolPill>
        );
      case "visualize":
        return (
          <ToolPill
            label={TOOLBAR_TOOL_LABELS.visualize}
            open={openTool === "visualize"}
            onToggle={() =>
              setOpenTool(openTool === "visualize" ? null : "visualize")
            }
          >
            <VisualizePanel onDone={() => setOpenTool(null)} />
          </ToolPill>
        );
      case "firstDraft":
        return (
          <button
            type="button"
            onClick={() => setDraftOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.firstDraft}
          </button>
        );
      case "canvas":
        return (
          <button
            type="button"
            onClick={() => setCanvasOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.canvas}
          </button>
        );
      case "worldMap":
        return (
          <button
            type="button"
            onClick={() => setWorldMapOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.worldMap}
          </button>
        );
      case "changePov":
        return (
          <button
            type="button"
            onClick={() => usePovStore.getState().setPanelOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.changePov}
          </button>
        );
      case "recycle":
        return (
          <button
            type="button"
            onClick={() => useRecycleStore.getState().setPanelOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.recycle}
          </button>
        );
      case "expand":
        return (
          <button
            type="button"
            onMouseDown={(e) => {
              ensureSparkPendingSource();
              e.preventDefault();
            }}
            onClick={() => {
              ensureSparkPendingSource();
              setOpenTool("expand-more");
            }}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.expand}
          </button>
        );
      case "quickEdit":
        return (
          <ToolPill
            label={TOOLBAR_TOOL_LABELS.quickEdit}
            open={openTool === "quickEdit"}
            onToggle={() => {
              if (openTool !== "quickEdit") ensureSparkPendingSource();
              setOpenTool(openTool === "quickEdit" ? null : "quickEdit");
            }}
          >
            <QuickEditPanel onDone={() => setOpenTool(null)} />
          </ToolPill>
        );
      case "shrinkRay":
        return (
          <RunAiToolButton
            label={TOOLBAR_TOOL_LABELS.shrinkRay}
            disabled={!canAi || busy}
            title={!canAi ? aiOfflineHint() : undefined}
            onRun={() => runWithFrozenSource(() => runShrinkRay())}
          />
        );
      case "sensoryRewrite":
        return (
          <RunAiToolButton
            label={TOOLBAR_TOOL_LABELS.sensoryRewrite}
            disabled={!canAi || busy}
            title={!canAi ? aiOfflineHint() : undefined}
            onRun={() => runWithFrozenSource(() => runSensoryRewrite())}
          />
        );
      case "continuity":
        return (
          <button
            type="button"
            onClick={() => openContinuityCoachPanel()}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.continuity}
          </button>
        );
      case "promiseTracker":
        return (
          <button
            type="button"
            onClick={() =>
              usePromiseTrackerStore.getState().setPanelOpen(true)
            }
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.promiseTracker}
          </button>
        );
      case "plugins":
        return (
          <button
            type="button"
            onClick={() => setStoryToolsOpen(true)}
            className="dc-pill"
          >
            {TOOLBAR_TOOL_LABELS.plugins}
          </button>
        );
      default: {
        const _exhaustive: never = id;
        return _exhaustive;
      }
    }
  }

  return (
    <div
      className="relative min-w-0"
      data-testid="ai-toolbar"
      ref={rootRef}
    >
      <div className="flex flex-wrap items-center gap-2">
        {pinnedToolIds.map((id) => (
          <Fragment key={id}>{renderToolbarTool(id)}</Fragment>
        ))}

        {pinned.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={!canAi || busy}
            title={!canAi ? aiOfflineHint() : t.description}
            onClick={() => {
              if (!canAi) {
                toast(aiOfflineHint(), "error", {
                  action: {
                    label: "Settings → AI",
                    onClick: () => openTo("ai"),
                  },
                });
                return;
              }
              void runStoryTool(t.id).catch((err) =>
                toast(
                  err instanceof Error ? err.message : "Story tool failed",
                  "error",
                ),
              );
            }}
            className="dc-pill"
          >
            <StoryToolIcon name={t.icon} className="size-3.5" />
            {t.name}
          </button>
        ))}

        <div className="relative" ref={moreRef}>
          <button
            type="button"
            onMouseDown={(e) => {
              // Capture before the button steals focus / collapses PM selection (P2-15).
              if (!(moreOpen || expandMoreOpen)) {
                ensureSparkPendingSource();
              }
              // Keep editor selection highlight while the menu opens.
              e.preventDefault();
            }}
            onClick={() => {
              if (moreOpen || expandMoreOpen) {
                setOpenTool(null);
                return;
              }
              ensureSparkPendingSource();
              setMoreToolsSection("menu");
              setOpenTool("more");
            }}
            aria-expanded={moreOpen || expandMoreOpen}
            aria-haspopup="menu"
            className="dc-pill"
          >
            More Tools
            <ChevronDown className="size-3.5 opacity-60" />
          </button>
          {moreOpen && (
            <AnchoredMenu
              anchorRef={moreRef}
              className="dc-menu dc-anchored-menu p-3"
              // LC-SS-002: Analyze + empty-AI banner needs more vertical room @720p.
              // PR40 M3: a data attribute (unlayered CSS in index.css), because a
              // Tailwind max-h utility loses to the unlayered .dc-anchored-menu
              // max-height and never applied (menu stayed capped at 28rem).
              data-tall={moreToolsSection === "analyze" ? "true" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onEscape={() => {
                setOpenTool(null);
                focusManuscript();
              }}
            >
              <MoreToolsMenu onDone={() => setOpenTool(null)} />
            </AnchoredMenu>
          )}
          {expandMoreOpen && (
            <AnchoredMenu
              anchorRef={moreRef}
              className="dc-menu dc-anchored-menu p-3"
              onMouseDown={(e) => e.preventDefault()}
              onEscape={() => {
                setOpenTool(null);
                focusManuscript();
              }}
            >
              <ExpandMoreItem onDone={() => setOpenTool(null)} />
            </AnchoredMenu>
          )}
          {/* Unpinned tool panels — real panel hosts (no CSS hide-hack). */}
          {unpinned && (
            <UnpinnedToolHost
              host={unpinned.host}
              anchorRef={moreRef}
              onClose={closeUnpinned}
            />
          )}
        </div>

      </div>
    </div>
  );
}

function ToolPill({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  return (
    <div className="relative" ref={anchorRef}>
      <button
        type="button"
        onMouseDown={(e) => {
          // Preserve editor selection while the pill menu opens (P2-15).
          e.preventDefault();
        }}
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="dc-pill"
      >
        {label}
        <ChevronDown className="size-3.5 opacity-60" />
      </button>
      {open && (
        <AnchoredMenu
          anchorRef={anchorRef}
          className="dc-menu dc-anchored-menu p-3 dc-tool-enter"
          onMouseDown={(e) => e.preventDefault()}
          onEscape={() => {
            onToggle();
            focusManuscript();
          }}
        >
          {children}
        </AnchoredMenu>
      )}
    </div>
  );
}

/**
 * Host unpinned tool UI when openTool is set from More Tools / selection / palette.
 * Prefers dedicated panel components over CSS-hiding composite button roots.
 * Outside-click dismiss is relative to the host panel (not the whole ToolBar),
 * matching prior composite-button behavior.
 */
function UnpinnedToolHost({
  host,
  anchorRef,
  onClose,
}: {
  host: UnpinnedHostKind;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  // WriteButton panelOnly owns its own outside-dismiss listener.
  useDismissOnOutsidePointer(
    host !== "none" && host !== "writePanel",
    [hostRef],
    onClose,
  );

  if (host === "none") return null;

  const close = () => {
    onClose();
    focusManuscript();
  };
  const shell = (className: string, node: ReactNode) => (
    <AnchoredMenu
      ref={hostRef}
      anchorRef={anchorRef}
      className={className}
      onEscape={close}
    >
      {node}
    </AnchoredMenu>
  );

  switch (host) {
    case "writePanel":
      return shell("dc-anchored-menu", <WriteButton panelOnly />);
    case "rewritePanel":
      return shell("dc-anchored-menu", <RewritePanel onClose={onClose} />);
    case "describePanel":
      return shell("dc-anchored-menu", <DescribePanel onClose={onClose} />);
    case "brainstormPanel":
      return shell("dc-anchored-menu", <BrainstormPanel onClose={onClose} />);
    case "analyzePanel":
      return shell(
        "dc-menu dc-anchored-menu p-1",
        <AnalyzePanel className="border-0 shadow-none" onClose={onClose} />,
      );
    case "feedbackPanel":
      return shell(
        "dc-menu dc-anchored-menu p-3",
        <FeedbackPanel onDone={onClose} />,
      );
    case "visualizePanel":
      return shell(
        "dc-menu dc-anchored-menu p-3",
        <VisualizePanel onDone={onClose} />,
      );
    case "quickEditPanel":
      return shell(
        "dc-menu dc-anchored-menu p-3",
        <QuickEditPanel onDone={onClose} />,
      );
    default: {
      const _exhaustive: never = host;
      return _exhaustive;
    }
  }
}

/** One-click AI tools pinned from More Tools (Continuity, Shrink Ray, …). */
function RunAiToolButton({
  label,
  onRun,
  disabled,
  title,
}: {
  label: string;
  onRun: () => Promise<unknown>;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onMouseDown={(e) => {
        // Freeze before focus steal; preventDefault keeps PM highlight.
        ensureSparkPendingSource();
        e.preventDefault();
      }}
      onClick={() => {
        void onRun().catch((err) =>
          toast(err instanceof Error ? err.message : "Tool failed", "error"),
        );
      }}
      className="dc-pill"
    >
      {label}
    </button>
  );
}
