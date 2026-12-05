import { isToastedSelectionError } from "@/domain/tools/selectionRules";
import { useEffect, useRef, useState } from "react";
import { FloatingLayer, pointAnchor } from "@/components/ui/FloatingLayer";
import type { FloatRect } from "@/lib/floatingPosition";
import { Expand } from "lucide-react";
import { CardCountSelect } from "@/components/tools/shared/CardCountSelect";
import { StyleToolToggle } from "@/components/tools/shared/StyleToolToggle";
import { QuickToolPanel } from "@/components/tools/shared/QuickToolPanel";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import { runExpand } from "@/domain/tools/runSpark";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { EXPAND_PRESETS, useSparkSettings } from "@/stores/sparkSettings";
import { EXPAND_HELP } from "@/content/helpText";

export function ExpandPanel({
  onClose,
  className,
}: {
  onClose?: () => void;
  className?: string;
}) {
  const expandPresetId = useSparkSettings((s) => s.expandPresetId);
  const setExpandPresetId = useSparkSettings((s) => s.setExpandPresetId);
  const expandLength = useSparkSettings((s) => s.expandLength);
  const setExpandLength = useSparkSettings((s) => s.setExpandLength);
  const keepTone = useSparkSettings((s) => s.expandKeepTone);
  const setKeepTone = useSparkSettings((s) => s.setExpandKeepTone);
  const cardCount = useSparkSettings((s) => s.expandCardCount);
  const setCardCount = useSparkSettings((s) => s.setExpandCardCount);
  const setPendingSource = useSparkSettings((s) => s.setPendingSource);
  const pendingSnippet = useSparkSettings((s) => s.pendingSource?.text ?? "");
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);

  const run = async (presetId: string) => {
    setError(null);
    const source = resolveToolSource({
      pending: useSparkSettings.getState().pendingSource,
      allowCursorExpand: false,
    });
    if (source) setPendingSource(source);
    if (!source?.text) {
      setError("Select text to expand.");
      return;
    }
    if (!canAi) {
      setError(aiOfflineHint());
      return;
    }
    setExpandPresetId(presetId);
    onClose?.();
    try {
      await runExpand({
        presetId,
        sourceText: source.text,
        sourceFrom: source.from,
        sourceTo: source.to,
      });
    } catch (err) {
      if (!isToastedSelectionError(err)) setError(err instanceof Error ? err.message : "Expand failed");
    }
  };

  return (
    <QuickToolPanel
      title="Expand"
      subtitle="Makes the passage longer. To reword at the same length, use Rewrite."
      className={className}
      activePresetId={expandPresetId}
      disabled={busy || !canAi}
      thinkingLabel={busy ? "Expanding…" : undefined}
      disabledReason={
        busy
          ? "AI is busy — wait for the current generation to finish."
          : !canAi
            ? aiOfflineHint()
            : undefined
      }
      presets={EXPAND_PRESETS.map((p) => ({ id: p.id, label: p.label, help: EXPAND_HELP[p.id] }))}
      onSelectPreset={(id) => void run(id)}
      beforePresets={
        <>
          <StyleToolToggle tool="expand" />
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
              <span>Length</span>
              <span className="text-[var(--dc-ink-muted)]">short → long</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              disabled={busy}
              value={Math.round(expandLength * 100)}
              onChange={(e) => setExpandLength(Number(e.target.value) / 100)}
              className="w-full"
            />
          </label>
          <label
            className={cn(
              "flex items-center justify-between gap-2 text-xs",
              busy && "pointer-events-none opacity-50",
            )}
          >
            <span>Keep tone</span>
            <input
              type="checkbox"
              disabled={busy}
              checked={keepTone}
              onChange={(e) => setKeepTone(e.target.checked)}
            />
          </label>
          {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
        </>
      }
    />
  );
}

/** Expand lives under More Tools in the toolbar. */
export function ExpandMoreItem({ onDone }: { onDone?: () => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Expand className="size-4" />
        Expand
      </div>
      <ExpandPanel onClose={onDone} className="w-full border-0 p-0 shadow-none" />
    </div>
  );
}

export function FloatingExpandPanel({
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
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [onClose]);

  return (
    <FloatingLayer
      ref={rootRef}
      className="dc-menu dc-float-menu"
      data-spark-panel
      onMouseDown={(e) => e.preventDefault()}
      anchor={anchor ?? pointAnchor(top, left)}
      align={anchor ? "center" : "start"}
      gap={anchor ? 8 : 0}
    >
      <ExpandPanel onClose={onClose} />
    </FloatingLayer>
  );
}
