import { useState, type ReactNode } from "react";
import { Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { VisualizePanel } from "@/components/tools/extra/VisualizePanel";
import { openContinuityCoachPanel } from "@/components/continuity/ContinuityCoachPanel";
import {
  ensureSparkPendingSource,
  runFeedback,
  runQuickEdit,
  runSensoryRewrite,
  runShrinkRay,
} from "@/domain/tools/runStoryTools";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import type { ToolbarToolId } from "@/domain/shell/toolbarLayout";
import {
  moreToolsMenuGroups,
  toolbarToolMoreLabel,
  type ToolInvokeIntent,
  type ToolbarToolDef,
} from "@/domain/shell/toolbarToolRegistry";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useShellStore } from "@/stores/shellStore";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { usePromiseTrackerStore } from "@/stores/promiseTrackerStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import { useToolbarLayoutStore } from "@/stores/toolbarLayoutStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import { usePovStore } from "@/stores/povStore";
import { cn } from "@/lib/utils";

export { VisualizePanel } from "@/components/tools/extra/VisualizePanel";

export function FeedbackPanel({ onDone }: { onDone?: () => void }) {
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-2 p-1">
      <p className="text-sm font-medium">Feedback</p>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        5-point critique of the selection (or recent prose).
      </p>
      <Button
        type="button"
        size="sm"
        className="w-full"
        disabled={busy || !canAi}
        title={!canAi ? aiOfflineHint() : undefined}
        onClick={() => {
          setError(null);
          // Freeze selection before panel/button steals focus (P2-15).
          ensureSparkPendingSource();
          void runFeedback()
            .then(() => onDone?.())
            .catch((err) =>
              setError(err instanceof Error ? err.message : "Failed"),
            );
        }}
      >
        Run Feedback
      </Button>
      {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}

export function QuickEditPanel({ onDone }: { onDone?: () => void }) {
  const [instruction, setInstruction] = useState("");
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const pending = useSparkSettings((s) => s.pendingSource);
  const [error, setError] = useState<string | null>(null);
  const source = resolveToolSource({
    pending,
    allowCursorExpand: true,
  });

  return (
    <div className="space-y-2 p-1">
      <p className="text-sm font-medium">Quick Edit</p>
      <p className="text-xs italic text-[var(--dc-ink-muted)] line-clamp-2">
        {source?.text || "Select text first (or place cursor in a sentence)."}
      </p>
      <VoiceTextarea
        aria-label="Quick Edit instruction"
        fieldId="extra-quick-edit-instruction"
        className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
        placeholder="Tell Quick Edit what to change…"
        value={instruction}
        onValueChange={(v) => setInstruction(v)}
      />
      <Button
        type="button"
        size="sm"
        className="w-full"
        disabled={busy || !canAi || !instruction.trim()}
        title={!canAi ? aiOfflineHint() : undefined}
        onClick={() => {
          setError(null);
          void runQuickEdit(instruction.trim())
            .then(() => onDone?.())
            .catch((err) =>
              setError(err instanceof Error ? err.message : "Failed"),
            );
        }}
      >
        Apply
      </Button>
      {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}

function SectionBack({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      className="mb-2 text-xs text-[var(--dc-ink-muted)] hover:underline"
      onClick={onBack}
    >
      ← Back
    </button>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <p className="mb-0.5 mt-2 px-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)] first:mt-0">
      {children}
    </p>
  );
}

const RUN_AI: Record<
  "shrinkRay" | "sensoryRewrite",
  () => Promise<unknown>
> = {
  shrinkRay: runShrinkRay,
  sensoryRewrite: runSensoryRewrite,
};

/** Apply a registry intent from More Tools (close menu / open panel / run). */
export function applyMoreToolsIntent(
  intent: ToolInvokeIntent,
  opts: {
    onDone?: () => void;
    setSection: (s: "menu" | "quickEdit" | "feedback" | "visualize" | "analyze") => void;
    setOpenTool: (tool: string | null) => void;
    run: (fn: () => Promise<unknown>) => void;
  },
): void {
  const { onDone, setSection, setOpenTool, run } = opts;
  switch (intent.kind) {
    case "shellTool": {
      onDone?.();
      // Next tick so More close (openTool null) does not wipe the new tool.
      void Promise.resolve().then(() => {
        useShellStore.getState().setOpenTool(intent.tool);
      });
      return;
    }
    case "moreSection":
      // Panel sections (Quick Edit / Feedback) still need the freeze from More open.
      ensureSparkPendingSource();
      setSection(intent.section);
      return;
    case "analyzeInMore":
      // openPanel sets openTool to "analyze" (for pinned ToolPill); keep More open
      // and show AnalyzePanel inline so it works when Analyze is unpinned.
      useAnalyzeStore.getState().openPanel({ scope: "document" });
      useShellStore.setState({
        openTool: "more",
        moreToolsSection: "analyze",
      });
      return;
    case "storePanel": {
      onDone?.();
      switch (intent.panel) {
        case "draft":
          useDraftStore.getState().setPanelOpen(true);
          break;
        case "canvas":
          useCanvasStore.getState().setBoardOpen(true);
          break;
        case "worldMap":
          useWorldMapStore.getState().setPanelOpen(true);
          break;
        case "plugins":
          useStoryToolsStore.getState().setPanelOpen(true);
          break;
        case "promiseTracker":
          usePromiseTrackerStore.getState().setPanelOpen(true);
          break;
        case "recycle":
          useRecycleStore.getState().setPanelOpen(true);
          break;
        case "continuityCoach":
          openContinuityCoachPanel();
          break;
        case "changePov":
          usePovStore.getState().setPanelOpen(true);
          break;
        default: {
          const _exhaustive: never = intent.panel;
          return _exhaustive;
        }
      }
      return;
    }
    case "expandMore":
      ensureSparkPendingSource();
      setOpenTool("expand-more");
      return;
    case "runAi":
      // Freeze selection before More menu closes / focus blurs (P2-15).
      ensureSparkPendingSource();
      run(() => RUN_AI[intent.run]());
      return;
    default: {
      const _exhaustive: never = intent;
      return _exhaustive;
    }
  }
}

export function MoreToolsMenu({ onDone }: { onDone?: () => void }) {
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const section = useShellStore((s) => s.moreToolsSection);
  const setSection = useShellStore((s) => s.setMoreToolsSection);
  const resetToDefaults = useToolbarLayoutStore((s) => s.resetToDefaults);
  const pinnedIds = useToolbarLayoutStore((s) => s.pinnedToolIds);
  const unpin = useToolbarLayoutStore((s) => s.unpin);
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);

  const backToMenu = () => setSection("menu");

  if (section === "quickEdit") {
    return (
      <div>
        <SectionBack onBack={backToMenu} />
        <QuickEditPanel onDone={onDone} />
      </div>
    );
  }

  if (section === "feedback") {
    return (
      <div>
        <SectionBack onBack={backToMenu} />
        <FeedbackPanel onDone={onDone} />
      </div>
    );
  }

  if (section === "visualize") {
    return (
      <div>
        <SectionBack onBack={backToMenu} />
        <VisualizePanel onDone={onDone} />
      </div>
    );
  }

  if (section === "analyze") {
    // LC-SS-002: let parent .dc-anchored-menu own scrolling; avoid nested clip.
    return (
      <div className="min-h-0">
        <SectionBack onBack={backToMenu} />
        <AnalyzePanel
          className="w-full border-0 p-1 shadow-none"
          onClose={() => {
            useAnalyzeStore.getState().closePanel();
            onDone?.();
          }}
        />
      </div>
    );
  }

  const run = (fn: () => Promise<unknown>) => {
    setError(null);
    void fn()
      .then(() => onDone?.())
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed"),
      );
  };

  const groups = moreToolsMenuGroups()
    .map((g) => ({
      ...g,
      tools: g.tools.filter((tool) => !pinnedIds.includes(tool.id)),
    }))
    .filter((g) => g.tools.length > 0);

  return (
    <div className="space-y-0.5">
      <p className="mb-2 text-xs font-semibold uppercase text-[var(--dc-ink-muted)]">
        More tools
      </p>
      <p className="mb-2 text-xs text-[var(--dc-ink-muted)]">
        Tools that are not already on the tray. Pin one to add it.
      </p>
      {!canAi && (
        <p className="dc-banner-warn mb-2 rounded-lg px-2.5 py-1.5 text-xs leading-snug">
          {aiOfflineHint()}
        </p>
      )}

      {groups.map((g) => (
        <div key={g.group}>
          <SectionHeading>{g.label}</SectionHeading>
          {g.tools.map((tool) => (
            <MenuToolRowFromDef
              key={tool.id}
              tool={tool}
              canAi={canAi}
              busy={busy}
              onInvoke={() =>
                applyMoreToolsIntent(tool.moreIntent, {
                  onDone,
                  setSection,
                  setOpenTool,
                  run,
                })
              }
            />
          ))}
        </div>
      ))}

      {pinnedIds.length > 0 && (
        <div className="mt-3 border-t border-[var(--dc-border)] pt-2">
          <p className="mb-1 text-xs text-[var(--dc-ink-muted)]">On the tray</p>
          <div className="flex flex-wrap gap-1">
            {pinnedIds.map((id) => (
              <button
                key={id}
                type="button"
                className="rounded-full px-2 py-0.5 text-xs text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
                onClick={() => unpin(id)}
              >
                Unpin {toolbarToolMoreLabel(id)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 border-t border-[var(--dc-border)] pt-2">
        <button
          type="button"
          className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
          onClick={() => resetToDefaults()}
        >
          Reset toolbar to defaults
        </button>
      </div>

      {error && <p className="pt-1 text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}

function MenuToolRowFromDef({
  tool,
  canAi,
  busy,
  onInvoke,
}: {
  tool: ToolbarToolDef;
  canAi: boolean;
  busy: boolean;
  onInvoke: () => void;
}) {
  const needsAi = tool.requiresAi === true;
  const disabled = needsAi && (busy || !canAi);
  return (
    <MenuToolRow
      label={toolbarToolMoreLabel(tool.id)}
      toolbarId={tool.id}
      disabled={disabled}
      title={needsAi && !canAi ? aiOfflineHint() : undefined}
      onClick={onInvoke}
    />
  );
}

/** Menu row with pin-to-toolbar control (every More Tools item). */
function MenuToolRow({
  label,
  onClick,
  disabled,
  title,
  toolbarId,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  toolbarId: ToolbarToolId;
}) {
  const pinned = useToolbarLayoutStore((s) =>
    s.pinnedToolIds.includes(toolbarId),
  );
  const pin = useToolbarLayoutStore((s) => s.pin);
  const unpin = useToolbarLayoutStore((s) => s.unpin);

  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        disabled={disabled}
        title={title}
        onMouseDown={() => {
          // Belt-and-suspenders: freeze again in case More open missed (P2-15).
          ensureSparkPendingSource();
        }}
        onClick={onClick}
        className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)] disabled:opacity-40"
      >
        {label}
      </button>
      <button
        type="button"
        aria-label={pinned ? "Unpin from toolbar" : "Pin to toolbar"}
        title={pinned ? "Unpin from toolbar" : "Pin to toolbar"}
        className={cn(
          "dc-icon-btn-sm shrink-0 text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]",
          pinned && "text-[var(--dc-accent-text)]",
        )}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (pinned) unpin(toolbarId);
          else pin(toolbarId);
        }}
      >
        <Pin
          className={cn("size-3.5", pinned && "fill-current")}
          aria-hidden
        />
      </button>
    </div>
  );
}
