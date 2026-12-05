import { useEffect, useRef, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { focusManuscript } from "@/components/ui/focusManuscript";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import {
  ChevronDown,
  GitBranch,
  PenLine,
  Settings2,
  Sparkles,
  VenetianMask,
  WandSparkles,
} from "lucide-react";
import { StyleToolToggle } from "@/components/tools/shared/StyleToolToggle";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
  suggestBibleField,
} from "@/domain/bible/suggestBibleField";
import { runToneRestyle, runWrite } from "@/domain/tools/runWrite";
import { hasValidSourceRange } from "@/domain/tools/resolveToolSource";
import { getExactEditorSelection } from "@/lib/editorRegistry";
import { cn } from "@/lib/utils";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { CardCountSelect } from "@/components/tools/shared/CardCountSelect";
import { TONE_TAGS, useWriteSettings } from "@/stores/writeSettings";

/**
 * Write toolbar control: primary click = Auto; chevron opens mode menu.
 * Tone Shift offers dual modes (Q4): Continue in tone | Restyle selection.
 *
 * @param panelOnly When true, only the options dropdown is rendered (unpinned host
 * under More Tools / palette). openTool must already be "write".
 */
export function WriteButton({ panelOnly = false }: { panelOnly?: boolean } = {}) {
  const openTool = useShellStore((s) => s.openTool);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setSettingsOpen = useWriteSettings((s) => s.setSettingsOpen);
  const dropdownPanel = useWriteSettings((s) => s.dropdownPanel);
  const setDropdownPanel = useWriteSettings((s) => s.setDropdownPanel);
  const setPendingToneSource = useWriteSettings((s) => s.setPendingToneSource);
  const cardCount = useWriteSettings((s) => s.cardCount);
  const setCardCount = useWriteSettings((s) => s.setCardCount);
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const styleSampleSet = useBibleStore((s) =>
    Boolean(s.data.overview.styleSample.trim()),
  );
  /** panelOnly hosts always treat the options UI as open. */
  const open = panelOnly || openTool === "write";
  const panel = open ? dropdownPanel : "menu";
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const canGenerate = useCanUseAi();

  useEffect(() => {
    if (!open) setDropdownPanel("menu");
  }, [open, setDropdownPanel]);

  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpenTool(null));

  const close = () => setOpenTool(null);

  const startWrite = async (
    mode: "auto" | "guided" | "toneShift",
    opts?: { instruction?: string; tones?: string[] },
  ) => {
    if (!canGenerate) {
      toast(aiOfflineHint(), "error", {
        action: {
          label: "Settings → AI",
          onClick: () => useSettingsStore.getState().openTo("ai"),
        },
      });
      return;
    }
    close();
    try {
      await runWrite({
        mode,
        instruction: opts?.instruction,
        tones: opts?.tones,
      });
    } catch {
      // errors land on History cards
    }
  };

  const openTonePanel = () => {
    // Freeze exact selection for Restyle before menu clicks dismiss highlight
    const exact = getExactEditorSelection();
    if (exact?.text.trim() && hasValidSourceRange(exact)) {
      setPendingToneSource({
        text: exact.text.trim(),
        from: exact.from,
        to: exact.to,
      });
    } else if (exact?.text.trim()) {
      setPendingToneSource({ text: exact.text.trim() });
    } else {
      // Keep prior freeze if any; clear only when nothing was selected at open
      // (user may re-select after opening). Prefer live check at run time too.
      setPendingToneSource(null);
    }
    setDropdownPanel("tones");
  };

  const optionsPanel = open ? (
      <div
        className={cn(
          "dc-menu p-2",
          panelOnly && "max-h-[min(70vh,28rem)] w-80 overflow-auto",
        )}
      >
        {panel === "menu" && (
          <>
            {busy && (
              <p className="dc-banner-warn mb-1 rounded-lg px-2 py-1.5 text-xs">
                AI is busy — wait for the current generation to finish.
              </p>
            )}
            {!busy && !canGenerate && (
              <p className="dc-banner-warn mb-1 rounded-lg px-2 py-1.5 text-xs">
                {aiOfflineHint()}
              </p>
            )}
            <StyleToolToggle tool="write" />
            <div className="mb-1 space-y-1 border-b border-[var(--dc-border)] px-1 pb-2">
              <CardCountSelect
                value={cardCount}
                onChange={setCardCount}
                min={1}
                max={5}
                disabled={busy}
                variant="segmented"
                label="Cards"
              />
              <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
                Set cards first, then choose Auto (runs now) or Guided / Tone
                Shift.
              </p>
            </div>
            <ModeRow
              icon={<Sparkles className="size-4" />}
              title="Auto"
              description="Autocomplete plus magic"
              disabled={busy || !canGenerate}
              titleAttr={!canGenerate ? aiOfflineHint() : undefined}
              onClick={() => void startWrite("auto")}
            />
            <ModeRow
              icon={<GitBranch className="size-4" />}
              title="Guided"
              description="Follows your instructions"
              disabled={busy || !canGenerate}
              titleAttr={!canGenerate ? aiOfflineHint() : undefined}
              onClick={() => setDropdownPanel("guided")}
            />
            <ModeRow
              icon={<VenetianMask className="size-4" />}
              title="Tone Shift"
              description="Continue in a tone · or restyle selection"
              disabled={busy || !canGenerate}
              titleAttr={!canGenerate ? aiOfflineHint() : undefined}
              onClick={openTonePanel}
            />
            <div className="my-1 border-t border-[var(--dc-border)]" />
            <p className="px-3 pb-0.5 pt-1 text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
              Style / Bible
            </p>
            <ModeRow
              icon={<WandSparkles className="size-4" />}
              title="Match My Style"
              description={
                styleSampleSet
                  ? "Style already set in Story Bible"
                  : "Build Style from your prose → History"
              }
              disabled={busy || !canGenerate || styleSampleSet}
              titleAttr={
                styleSampleSet
                  ? "Style already set — clear Story Bible Style to match again"
                  : !canGenerate
                    ? aiOfflineHint()
                    : "Match My Style from selection or chapter prose (review in History)"
              }
              onClick={() => {
                if (styleSampleSet) return;
                if (!canGenerate) {
                  toast(aiOfflineHint(), "error", {
                    action: {
                      label: "Settings → AI",
                      onClick: () => useSettingsStore.getState().openTo("ai"),
                    },
                  });
                  return;
                }
                close();
                const target = { kind: "styleSample" as const };
                void suggestBibleField(target)
                  .then((suggestionText) => {
                    toast("Bible suggestion ready in History", "success", {
                      ttlMs: 8000,
                      action: {
                        label: bibleSuggestAcceptLabel(target),
                        onClick: () => {
                          const applied = acceptBibleFieldSuggestion(
                            target,
                            suggestionText,
                          );
                          if (applied) {
                            toast("Applied suggestion", "success");
                          } else {
                            toast(
                              "Style already set — suggestion kept in History",
                              "info",
                            );
                          }
                        },
                      },
                    });
                  })
                  .catch((err) =>
                    toast(
                      err instanceof Error ? err.message : "Suggest failed",
                      "error",
                    ),
                  );
              }}
            />
            <ModeRow
              icon={<Settings2 className="size-4" />}
              title="Write settings"
              description="Length, creativity, prose mode…"
              onClick={() => {
                close();
                setSettingsOpen(true);
              }}
            />
          </>
        )}
        {panel === "guided" && (
          <GuidedPanel
            disabled={busy || !canGenerate}
            onBack={() => setDropdownPanel("menu")}
            onRun={(instruction) => void startWrite("guided", { instruction })}
          />
        )}
        {panel === "tones" && (
          <TonePanel
            disabled={busy || !canGenerate}
            onBack={() => setDropdownPanel("menu")}
            onContinue={(tones) => void startWrite("toneShift", { tones })}
            onRestyle={async (tones) => {
              if (!canGenerate) {
                toast(aiOfflineHint(), "error", {
                  action: {
                    label: "Settings → AI",
                    onClick: () => useSettingsStore.getState().openTo("ai"),
                  },
                });
                return;
              }
              close();
              try {
                await runToneRestyle({ tones });
              } catch (err) {
                toast(
                  err instanceof Error
                    ? err.message
                    : "Select text to restyle.",
                  "error",
                );
              }
            }}
          />
        )}
      </div>
    ) : null;

  if (panelOnly) {
    // Force open semantics when hosted unpinned (openTool already "write").
    return <div ref={rootRef}>{optionsPanel}</div>;
  }

  return (
    <div className="relative" ref={rootRef}>
      <div className="dc-tool" data-open={open ? "true" : undefined}>
        <button
          type="button"
          disabled={busy || !canGenerate}
          title={canGenerate ? "Write • Auto" : aiOfflineHint()}
          onClick={() => void startWrite("auto")}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-[var(--dc-hover-fill)] disabled:opacity-40"
        >
          <PenLine className="size-3.5 opacity-70" />
          Write
        </button>
        <button
          type="button"
          aria-label="Write options"
          onClick={() => setOpenTool(open ? null : "write")}
          className="dc-icon-btn border-l border-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)]"
        >
          <ChevronDown className="size-3.5 opacity-60" />
        </button>
      </div>
      {open && (
        <AnchoredMenu
          ref={menuRef}
          anchorRef={rootRef}
          className="dc-anchored-menu"
          onEscape={() => {
            setOpenTool(null);
            focusManuscript();
          }}
        >
          {optionsPanel}
        </AnchoredMenu>
      )}
    </div>
  );
}

function ModeRow({
  icon,
  title,
  description,
  onClick,
  disabled,
  titleAttr,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  onClick: () => void;
  disabled?: boolean;
  titleAttr?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={titleAttr}
      onClick={onClick}
      className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--dc-hover-fill)] hover:ring-1 hover:ring-[var(--dc-accent)] disabled:opacity-40 disabled:hover:ring-0"
    >
      <span className="mt-0.5 text-[var(--dc-ink)]">{icon}</span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        {description && (
          <span className="block text-xs text-[var(--dc-ink-muted)]">
            {description}
          </span>
        )}
      </span>
    </button>
  );
}

function GuidedPanel({
  onBack,
  onRun,
  disabled,
}: {
  onBack: () => void;
  onRun: (instruction: string) => void;
  disabled: boolean;
}) {
  const instruction = useWriteSettings((s) => s.guidedInstruction);
  const setGuidedInstruction = useWriteSettings((s) => s.setGuidedInstruction);

  return (
    <div className="space-y-3 p-2">
      <button
        type="button"
        className="text-xs text-[var(--dc-ink-muted)] hover:underline"
        onClick={onBack}
      >
        ← Back
      </button>
      <p className="text-sm font-semibold">Guided</p>
      <VoiceTextarea
        fieldId="write-guided-instruction"
        className="min-h-[6rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
        placeholder="Tell it exactly what should happen next…"
        value={instruction}
        onValueChange={(v) => setGuidedInstruction(v)}
      />
      <Button
        type="button"
        className="w-full"
        disabled={disabled || !instruction.trim()}
        onClick={() => onRun(instruction.trim())}
      >
        Generate
      </Button>
    </div>
  );
}

function TonePanel({
  onBack,
  onContinue,
  onRestyle,
  disabled,
}: {
  onBack: () => void;
  onContinue: (tones: string[]) => void;
  onRestyle: (tones: string[]) => void | Promise<void>;
  disabled: boolean;
}) {
  const selectedTones = useWriteSettings((s) => s.selectedTones);
  const toggleTone = useWriteSettings((s) => s.toggleTone);
  const customTone = useWriteSettings((s) => s.customTone);
  const setCustomTone = useWriteSettings((s) => s.setCustomTone);
  const pendingToneSource = useWriteSettings((s) => s.pendingToneSource);

  const tones = [
    ...selectedTones,
    ...(customTone.trim() ? [customTone.trim()] : []),
  ];
  const hasTones = tones.length > 0;
  // Live selection or freeze from panel open
  const live = getExactEditorSelection();
  const hasSelection = Boolean(
    (live?.text.trim() && live.text.trim().length > 0) ||
      pendingToneSource?.text.trim(),
  );
  const selectionPreview = (
    live?.text.trim() ||
    pendingToneSource?.text.trim() ||
    ""
  ).replace(/\s+/g, " ");

  return (
    <div className="space-y-3 p-2">
      <button
        type="button"
        className="text-xs text-[var(--dc-ink-muted)] hover:underline"
        onClick={onBack}
      >
        ← Back
      </button>
      <div>
        <p className="text-sm font-semibold">Tone Shift</p>
        <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
          Two modes — continue new prose in a tone, or restyle a highlight for
          History Replace.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TONE_TAGS.map((tone) => {
          const on = selectedTones.includes(tone);
          return (
            <button
              key={tone}
              type="button"
              onClick={() => toggleTone(tone)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs",
                on
                  ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                  : "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-border)]",
              )}
            >
              {tone}
            </button>
          );
        })}
      </div>
      <input
        className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
        placeholder="Custom tone…"
        value={customTone}
        onChange={(e) => setCustomTone(e.target.value)}
      />
      <div className="space-y-2">
        <Button
          type="button"
          className="w-full"
          disabled={disabled || !hasTones}
          title={
            !hasTones
              ? "Pick at least one tone"
              : "Continue writing from the cursor in this tone"
          }
          onClick={() => onContinue(tones)}
        >
          Continue in this tone
        </Button>
        <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
          Writes new prose from the cursor (History Insert / Keep &amp;
          continue). Does not change existing text.
        </p>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={disabled || !hasTones || !hasSelection}
          title={
            !hasTones
              ? "Pick at least one tone"
              : !hasSelection
                ? "Select text in the manuscript, then restyle"
                : "Restyle the selection → History with Replace"
          }
          onClick={() => void onRestyle(tones)}
        >
          Restyle selection
        </Button>
        <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
          {hasSelection ? (
            <>
              On:{" "}
              <span className="italic">
                {selectionPreview.length > 80
                  ? `${selectionPreview.slice(0, 80)}…`
                  : selectionPreview}
              </span>
              {" — "}History cards support Replace (manuscript stays sacred until
              you apply).
            </>
          ) : (
            <>
              Needs a text highlight (frozen when this panel opens, or select
              before running). Results go to History for Replace — never
              auto-overwrites.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
