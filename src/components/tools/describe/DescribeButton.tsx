import { useRef, useState, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { FloatingLayer, pointAnchor } from "@/components/ui/FloatingLayer";
import { focusManuscript } from "@/components/ui/focusManuscript";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import type { FloatRect } from "@/lib/floatingPosition";
import {
  ChevronDown,
  Coffee,
  Ear,
  Eye,
  Hand,
  Sparkles,
  Waves,
  Wind,
} from "lucide-react";
import { CardCountSelect } from "@/components/tools/shared/CardCountSelect";
import { StyleToolToggle } from "@/components/tools/shared/StyleToolToggle";
import { QuickToolPanel } from "@/components/tools/shared/QuickToolPanel";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import { runDescribe } from "@/domain/tools/runSpark";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { useShellStore } from "@/stores/shellStore";
import { DESCRIBE_HELP } from "@/content/helpText";
import {
  DESCRIBE_PRESETS,
  DESCRIBE_TAGS,
  useSparkSettings,
  type DescribePresetId,
  type DescribeSense,
} from "@/stores/sparkSettings";

const SENSE_ROWS: Array<{
  id: DescribeSense;
  label: string;
  icon: ReactNode;
}> = [
  { id: "sight", label: "Sight", icon: <Eye className="size-4" /> },
  { id: "smell", label: "Smell", icon: <Wind className="size-4" /> },
  { id: "taste", label: "Taste", icon: <Coffee className="size-4" /> },
  { id: "sound", label: "Sound", icon: <Ear className="size-4" /> },
  { id: "touch", label: "Touch", icon: <Hand className="size-4" /> },
  { id: "metaphor", label: "Metaphor", icon: <Waves className="size-4" /> },
];

export function DescribePanel({
  onClose,
  className,
}: {
  onClose?: () => void;
  className?: string;
}) {
  const describePreset = useSparkSettings((s) => s.describePreset);
  const setDescribePreset = useSparkSettings((s) => s.setDescribePreset);
  const intensity = useSparkSettings((s) => s.describeIntensity);
  const setIntensity = useSparkSettings((s) => s.setDescribeIntensity);
  const senses = useSparkSettings((s) => s.describeSenses);
  const toggleSense = useSparkSettings((s) => s.toggleDescribeSense);
  const tags = useSparkSettings((s) => s.describeTags);
  const toggleTag = useSparkSettings((s) => s.toggleDescribeTag);
  const cardCount = useSparkSettings((s) => s.describeCardCount);
  const setCardCount = useSparkSettings((s) => s.setDescribeCardCount);
  const setPendingSource = useSparkSettings((s) => s.setPendingSource);
  const pendingSnippet = useSparkSettings((s) => s.pendingSource?.text ?? "");
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);
  const [showSenses, setShowSenses] = useState(false);

  const resolveSource = () => {
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      // Prefer captured highlight over accidental cursor expansion
      allowCursorExpand: false,
    });
    if (source) setPendingSource(source);
    return source;
  };

  const run = async (presetId: DescribePresetId) => {
    // Always apply the chosen mode first so the menu never silently no-ops.
    setDescribePreset(presetId);
    setError(null);
    const source = resolveSource();
    if (!source?.text) {
      setError("Mode set. Select text to describe, then click the style again.");
      return;
    }
    if (!canAi) {
      setError(aiOfflineHint());
      return;
    }
    onClose?.();
    try {
      await runDescribe({
        presetId,
        sourceText: source.text,
        sourceFrom: source.from,
        sourceTo: source.to,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Describe failed");
    }
  };

  const activePresetLabel =
    DESCRIBE_PRESETS.find((p) => p.id === describePreset)?.label ?? "Describe";

  return (
    <QuickToolPanel
      title="Describe"
      className={className}
      activePresetId={describePreset}
      disabled={busy || !canAi}
      thinkingLabel={busy ? "Writing…" : undefined}
      disabledReason={
        busy
          ? "AI is busy — wait for the current generation to finish."
          : !canAi
            ? aiOfflineHint()
            : undefined
      }
      presets={DESCRIBE_PRESETS.map((p) => ({ id: p.id, label: p.label, help: DESCRIBE_HELP[p.id] }))}
      onSelectPreset={(id) => void run(id as DescribePresetId)}
      beforePresets={
        <>
          <StyleToolToggle tool="describe" />
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Selected:{" "}
            <span className="font-medium text-[var(--dc-ink)]">
              {activePresetLabel}
            </span>
          </p>
          {pendingSnippet ? (
            <p className="line-clamp-2 text-xs italic text-[var(--dc-ink-muted)]">
              On: {pendingSnippet}
            </p>
          ) : null}
          <CardCountSelect
            value={cardCount}
            onChange={setCardCount}
            min={1}
            max={5}
            disabled={busy}
            variant="segmented"
          />
        </>
      }
      footer={
        <>
          <label
            className={cn("block text-xs", busy && "pointer-events-none opacity-50")}
          >
            <span className="mb-1 flex justify-between">
              <span>Intensity</span>
              <span className="text-[var(--dc-ink-muted)]">subtle → vivid</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              disabled={busy}
              value={Math.round(intensity * 100)}
              onChange={(e) => setIntensity(Number(e.target.value) / 100)}
              className="w-full"
            />
          </label>
          <div
            className={cn(
              "flex flex-wrap gap-1",
              busy && "pointer-events-none opacity-50",
            )}
          >
            {DESCRIBE_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                disabled={busy}
                onClick={() => toggleTag(tag)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs disabled:cursor-not-allowed",
                  tags.includes(tag)
                    ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                    : "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-border)]",
                )}
              >
                {tag}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            className="text-xs font-medium text-[var(--dc-accent-text)] hover:underline disabled:opacity-50"
            onClick={() => setShowSenses((v) => !v)}
          >
            {showSenses ? "Hide senses" : "Sense settings"}
          </button>
          {showSenses && (
            <div
              className={cn(
                "space-y-1.5",
                busy && "pointer-events-none opacity-50",
              )}
            >
              {SENSE_ROWS.map((row) => (
                <label
                  key={row.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="inline-flex items-center gap-2">
                    {row.icon}
                    {row.label}
                  </span>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={senses[row.id]}
                    onChange={() => toggleSense(row.id)}
                  />
                </label>
              ))}
            </div>
          )}
          {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
        </>
      }
    />
  );
}

export function DescribeButton() {
  const openTool = useShellStore((s) => s.openTool);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setPendingSource = useSparkSettings((s) => s.setPendingSource);
  const describePreset = useSparkSettings((s) => s.describePreset);
  const describePresetLabel =
    DESCRIBE_PRESETS.find((p) => p.id === describePreset)?.label ?? "Describe";
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const open = openTool === "describe";
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpenTool(null));

  const openPanel = () => {
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (source) setPendingSource(source);
    setOpenTool(open ? null : "describe");
  };

  const quickDefault = async () => {
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      allowCursorExpand: false,
    });
    if (!source || !canAi || busy) {
      openPanel();
      return;
    }
    setPendingSource(source);
    setOpenTool(null);
    const presetId = useSparkSettings.getState().describePreset;
    try {
      await runDescribe({
        presetId,
        sourceText: source.text,
        sourceFrom: source.from,
        sourceTo: source.to,
      });
    } catch {
      // History holds errors
    }
  };

  return (
    <div className="relative" ref={rootRef}>
      <div className="dc-tool" data-open={open ? "true" : undefined}>
        <button
          type="button"
          disabled={busy || !canAi}
          title={
            canAi
              ? `Describe (${describePresetLabel})`
              : aiOfflineHint()
          }
          onClick={() => void quickDefault()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-[var(--dc-hover-fill)] disabled:opacity-40"
        >
          <Sparkles className="size-3.5 opacity-70" />
          Describe
        </button>
        <button
          type="button"
          aria-label="Describe options"
          onClick={openPanel}
          className="dc-icon-btn border-l border-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)]"
        >
          <ChevronDown className="size-3.5 opacity-60" />
        </button>
      </div>
      {open && (
        <AnchoredMenu
          ref={menuRef}
          anchorRef={rootRef}
          className="dc-menu dc-anchored-menu"
          onEscape={() => {
            setOpenTool(null);
            focusManuscript();
          }}
        >
          <DescribePanel onClose={() => setOpenTool(null)} />
        </AnchoredMenu>
      )}
    </div>
  );
}

export function FloatingDescribePanel({
  top,
  left,
  anchor,
  onClose,
}: {
  top: number;
  left: number;
  /** Live selection rect; the panel flips/shifts to stay fully on screen. */
  anchor?: () => FloatRect | null;
  onClose: () => void;
}) {
  return (
    <FloatingLayer
      className="dc-menu dc-float-menu"
      data-spark-panel
      onMouseDown={(e) => e.preventDefault()}
      anchor={anchor ?? pointAnchor(top, left)}
      align={anchor ? "center" : "start"}
      gap={anchor ? 8 : 0}
    >
      <DescribePanel onClose={onClose} />
    </FloatingLayer>
  );
}
