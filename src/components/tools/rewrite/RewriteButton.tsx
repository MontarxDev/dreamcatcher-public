import { REWRITE_HELP } from "@/content/helpText";
import { isToastedSelectionError } from "@/domain/tools/selectionRules";
import { toast } from "@/stores/toastStore";
import { useRef, useState, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { FloatingLayer, pointAnchor } from "@/components/ui/FloatingLayer";
import { focusManuscript } from "@/components/ui/focusManuscript";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import type { FloatRect } from "@/lib/floatingPosition";
import { ChevronDown, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { StyleToolToggle } from "@/components/tools/shared/StyleToolToggle";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import { runRewrite } from "@/domain/tools/runRewrite";
import { countWords } from "@/lib/wordCount";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { useShellStore } from "@/stores/shellStore";
import {
  BUILTIN_REWRITE_PRESETS,
  REWRITE_TONE_TAGS,
  useRewriteSettings,
  type RewriteLengthMode,
  type RewritePreset,
  type RewriteSource,
} from "@/stores/rewriteSettings";

type RewritePanelProps = {
  /** When true, render as floating panel near selection */
  floating?: boolean;
  className?: string;
  onClose?: () => void;
};

/**
 * Rewrite preset panel (toolbar dropdown or floating from selection).
 */
export function RewritePanel({ floating, className, onClose }: RewritePanelProps) {
  const cardCount = useRewriteSettings((s) => s.cardCount);
  const setCardCount = useRewriteSettings((s) => s.setCardCount);
  const lengthMode = useRewriteSettings((s) => s.lengthMode);
  const setLengthMode = useRewriteSettings((s) => s.setLengthMode);
  const keepOriginalStyle = useRewriteSettings((s) => s.keepOriginalStyle);
  const setKeepOriginalStyle = useRewriteSettings((s) => s.setKeepOriginalStyle);
  const toneTags = useRewriteSettings((s) => s.toneTags);
  const toggleToneTag = useRewriteSettings((s) => s.toggleToneTag);
  const customPresets = useRewriteSettings((s) => s.customPresets);
  const customDraft = useRewriteSettings((s) => s.customDraft);
  const setCustomDraft = useRewriteSettings((s) => s.setCustomDraft);
  const addCustomPreset = useRewriteSettings((s) => s.addCustomPreset);
  const removeCustomPreset = useRewriteSettings((s) => s.removeCustomPreset);
  const lastPresetId = useRewriteSettings((s) => s.lastPresetId);
  const setPendingSource = useRewriteSettings((s) => s.setPendingSource);
  const pendingSource = useRewriteSettings((s) => s.pendingSource);
  const canGenerate = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingSnippet = pendingSource?.text?.trim() ?? "";
  const pendingWords = pendingSnippet ? countWords(pendingSnippet) : 0;

  const resolveSource = (): RewriteSource | null => {
    const source = resolveToolSource({
      pending: useRewriteSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (source) setPendingSource(source);
    return source;
  };

  const runPreset = async (preset: RewritePreset) => {
    setError(null);
    const source = resolveSource();
    if (!source) {
      setError("Select text (or place the cursor in a sentence) to rewrite.");
      return;
    }
    if (!canGenerate) {
      setError(aiOfflineHint());
      return;
    }
    onClose?.();
    try {
      await runRewrite({
        preset,
        sourceText: source.text,
        sourceFrom: source.from,
        sourceTo: source.to,
      });
    } catch (err) {
      if (!isToastedSelectionError(err)) setError(err instanceof Error ? err.message : "Rewrite failed");
    }
  };

  const runCustom = async (save: boolean) => {
    const instruction = customDraft.trim();
    if (!instruction) {
      setError("Describe how to rewrite the selection.");
      return;
    }
    let preset: RewritePreset = {
      id: "customize",
      label: "Customize",
      instruction,
    };
    if (save) {
      const id = addCustomPreset(
        instruction.slice(0, 40),
        instruction,
      );
      preset = { id, label: instruction.slice(0, 40), instruction };
    }
    await runPreset(preset);
  };

  return (
    <div
      className={cn(
        "w-80 rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-3 shadow-lg",
        floating && "max-h-[min(70vh,32rem)] overflow-auto",
        className,
      )}
    >
      <div className="mb-2">
        <p className="mb-2 text-sm font-semibold">Rewrite</p>
        <div className="space-y-1.5 border-b border-[var(--dc-border)] pb-2">
          <div
            className={cn(
              "flex items-center justify-between gap-2 text-xs",
              busy && "opacity-50",
            )}
          >
            <span className="font-medium">Cards</span>
            <div
              className="inline-flex overflow-hidden rounded-md border border-[var(--dc-accent)]"
              role="group"
              aria-label="Number of rewrite cards"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={busy}
                  aria-pressed={cardCount === n}
                  onClick={() => setCardCount(n)}
                  className={cn(
                    "min-h-8 min-w-8 px-2 text-xs tabular-nums disabled:cursor-not-allowed",
                    cardCount === n
                      ? "bg-[var(--dc-accent)]/30 font-semibold text-[var(--dc-ink)]"
                      : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
            Set cards (and advanced options below), then click a style to run.
          </p>
        </div>
      </div>

      <p className="mb-1 text-sm font-medium text-[var(--dc-ink)]" data-testid="rewrite-role">
        Same length, new wording. To make a passage longer, use Expand.
      </p>
      <p className="mb-2 text-xs leading-snug text-[var(--dc-ink-muted)]">
        Suggestions land in History. The manuscript stays untouched until you apply a card.
      </p>
      {busy && (
        <p className="dc-banner-warn mb-2 rounded-lg px-2 py-1.5 text-xs">
          AI is busy — wait for the current generation to finish.
        </p>
      )}
      {!busy && !canGenerate && (
        <p className="dc-banner-warn mb-2 rounded-lg px-2 py-1.5 text-xs">
          {aiOfflineHint()}
        </p>
      )}
      <div className="mb-2">
        <StyleToolToggle tool="rewrite" />
      </div>

      {pendingSnippet ? (
        <p
          className="mb-2 line-clamp-2 text-xs italic text-[var(--dc-ink-muted)]"
          title={pendingSnippet}
        >
          On: {pendingSnippet}
          <span className="not-italic text-[var(--dc-ink-muted)]">
            {" "}
            · {pendingWords} word{pendingWords === 1 ? "" : "s"}
          </span>
        </p>
      ) : null}

      <div className="max-h-56 space-y-0.5 overflow-auto">
        {BUILTIN_REWRITE_PRESETS.map((preset) => (
          <PresetRow
            key={preset.id}
            help={REWRITE_HELP[preset.id]}
            label={preset.label}
            active={lastPresetId === preset.id}
            disabled={busy || !canGenerate}
            onClick={() => void runPreset(preset)}
          />
        ))}
        {customPresets.map((preset) => (
          <div key={preset.id} className="flex items-center gap-1">
            <PresetRow
              help={preset.instruction}
              label={preset.label}
              active={lastPresetId === preset.id}
              disabled={busy || !canGenerate}
              onClick={() => void runPreset(preset)}
              className="flex-1"
            />
            <button
              type="button"
              className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-danger-fg)]"
              aria-label={`Remove ${preset.label}`}
              onClick={() => {
                void (async () => {
                  const { requestConfirm } = await import(
                    "@/stores/confirmStore"
                  );
                  const ok = await requestConfirm({
                    title: `Delete preset “${preset.label}”?`,
                    description: "This removes the custom Rewrite preset.",
                    confirmLabel: "Delete",
                    mode: "generic",
                  });
                  if (ok) removeCustomPreset(preset.id);
                })();
              }}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
        <PresetRow
          help="Write your own instruction for how to change the selection, and save it as a preset if you like."
          label="Customize…"
          active={customizeOpen}
          disabled={false}
          onClick={() => setCustomizeOpen((v) => !v)}
        />
      </div>

      {customizeOpen && (
        <div className="mt-2 space-y-2 border-t border-[var(--dc-border)] pt-2">
          <VoiceTextarea
            fieldId="rewrite-custom-draft"
            className="min-h-[4.5rem] w-full rounded-lg border border-[var(--dc-border)] px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
            placeholder="Tell Rewrite exactly how to change the selection…"
            value={customDraft}
            onValueChange={(v) => setCustomDraft(v)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !canGenerate}
              onClick={() => void runCustom(false)}
            >
              Rewrite
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !canGenerate || !customDraft.trim()}
              onClick={() => void runCustom(true)}
            >
              Add to my presets
            </Button>
          </div>
        </div>
      )}

      <div
        className={cn(
          "mt-3 space-y-2 border-t border-[var(--dc-border)] pt-3",
          busy && "pointer-events-none opacity-50",
        )}
      >
        <p className="text-xs font-medium text-[var(--dc-ink-muted)]">
          Advanced options
        </p>
        <div className="flex flex-wrap gap-1">
          {REWRITE_TONE_TAGS.map((tag) => {
            const on = toneTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                disabled={busy}
                onClick={() => toggleToneTag(tag)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs disabled:cursor-not-allowed",
                  on
                    ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                    : "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-border)]",
                )}
              >
                {tag}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["same", "Keep length"],
              ["shorter", "Shorter"],
            ] as Array<[RewriteLengthMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              disabled={busy}
              onClick={() => setLengthMode(mode)}
              className={cn(
                "rounded-full px-2 py-0.5 text-xs disabled:cursor-not-allowed",
                lengthMode === mode
                  ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                  : "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-border)]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span>Keep original style</span>
          <input
            type="checkbox"
            disabled={busy}
            checked={keepOriginalStyle}
            onChange={(e) => setKeepOriginalStyle(e.target.checked)}
          />
        </label>
      </div>

      {error && <p className="mt-2 text-xs text-[var(--dc-danger-fg)]">{error}</p>}
    </div>
  );
}

function PresetRow({
  label,
  active,
  disabled,
  onClick,
  className,
  help,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  help?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      data-tooltip={help}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)] disabled:opacity-40",
        active && "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-accent)]",
        className,
      )}
    >
      <Sparkles className="size-3.5 shrink-0 opacity-60" />
      <span className="font-medium">{label}</span>
    </button>
  );
}

/**
 * Toolbar Rewrite control: primary opens presets (defaults Rephrase path via panel).
 */
export function RewriteButton() {
  const openTool = useShellStore((s) => s.openTool);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setPendingSource = useRewriteSettings((s) => s.setPendingSource);
  const canGenerate = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const open = openTool === "rewrite";
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpenTool(null));

  const openPanel = () => {
    const source = resolveToolSource({
      pending: useRewriteSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (source) setPendingSource(source);
    setOpenTool(open ? null : "rewrite");
  };

  const quickRephrase = async () => {
    const source = resolveToolSource({
      pending: useRewriteSettings.getState().pendingSource,
      allowCursorExpand: true,
    });
    if (!source || !canGenerate || busy) {
      openPanel();
      return;
    }
    setPendingSource(source);
    setOpenTool(null);
    try {
      await runRewrite({
        preset: BUILTIN_REWRITE_PRESETS[0],
        sourceText: source.text,
        sourceFrom: source.from,
        sourceTo: source.to,
      });
    } catch (err) {
      // Generation errors land in History; anything thrown before a card is
      // created (e.g. bad selection / prompt build) must not vanish (QA r3).
      if (!isToastedSelectionError(err))
        toast(err instanceof Error ? err.message : "Rewrite failed", "error");
    }
  };

  return (
    <div className="relative" ref={rootRef}>
      <div className="dc-tool" data-open={open ? "true" : undefined}>
        <button
          type="button"
          disabled={busy || !canGenerate}
          title={canGenerate ? "Rewrite • Rephrase" : aiOfflineHint()}
          onClick={() => void quickRephrase()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-[var(--dc-hover-fill)] disabled:opacity-40"
        >
          <RefreshCw className="size-3.5 opacity-70" />
          Rewrite
        </button>
        <button
          type="button"
          aria-label="Rewrite options"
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
          className="dc-menu dc-anchored-menu p-3"
          onEscape={() => {
            setOpenTool(null);
            focusManuscript();
          }}
        >
          <RewritePanel onClose={() => setOpenTool(null)} />
        </AnchoredMenu>
      )}
    </div>
  );
}

export function FloatingRewritePanel({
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
}): ReactNode {
  return (
    <FloatingLayer
      className="dc-menu dc-float-menu p-3"
      data-rewrite-panel
      onMouseDown={(e) => e.preventDefault()}
      anchor={anchor ?? pointAnchor(top, left)}
      align={anchor ? "center" : "start"}
      gap={anchor ? 8 : 0}
    >
      <RewritePanel floating onClose={onClose} />
    </FloatingLayer>
  );
}
