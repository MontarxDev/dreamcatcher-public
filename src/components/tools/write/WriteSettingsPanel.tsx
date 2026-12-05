import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { describeProseModeBackend } from "@/domain/prompt/proseModeBackend";
import {
  PROSE_MODE_AUTO_MODEL_NOTE,
  PROSE_MODE_CRAFT_SUFFIX,
  PROSE_MODE_HONESTY_LEAD,
  PROSE_MODE_UI_BLURBS,
  PROSE_MODE_WILL_RUN_PREFIX,
} from "@/domain/prompt/proseModeHints";
import {
  WRITE_CARD_COUNT_MAX,
  WRITE_CARD_COUNT_MIN,
  WRITE_CUSTOM_LENGTH_MAX,
  WRITE_CUSTOM_LENGTH_MIN,
} from "@/domain/tools/writeSettingsLogic";
import { useBibleStore } from "@/stores/bibleStore";
import { useSelectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  PROSE_MODES,
  useWriteSettings,
  type ProseModeId,
  type WriteLengthPreset,
} from "@/stores/writeSettings";
import { useEffect } from "react";
import { X } from "lucide-react";

export function WriteSettingsPanel() {
  const open = useWriteSettings((s) => s.settingsOpen);
  const setSettingsOpen = useWriteSettings((s) => s.setSettingsOpen);
  const cardCount = useWriteSettings((s) => s.cardCount);
  const setCardCount = useWriteSettings((s) => s.setCardCount);
  const lengthPreset = useWriteSettings((s) => s.lengthPreset);
  const setLengthPreset = useWriteSettings((s) => s.setLengthPreset);
  const customLength = useWriteSettings((s) => s.customLength);
  const setCustomLength = useWriteSettings((s) => s.setCustomLength);
  const creativity = useWriteSettings((s) => s.creativity);
  const setCreativity = useWriteSettings((s) => s.setCreativity);
  const proseMode = useWriteSettings((s) => s.proseMode);
  const setProseMode = useWriteSettings((s) => s.setProseMode);
  const keyDetailsEnabled = useWriteSettings((s) => s.keyDetailsEnabled);
  const setKeyDetailsEnabled = useWriteSettings((s) => s.setKeyDetailsEnabled);
  const keyDetails = useWriteSettings((s) => s.keyDetails);
  const setKeyDetails = useWriteSettings((s) => s.setKeyDetails);
  const useStoryBible = useWriteSettings((s) => s.useStoryBible);
  const setUseStoryBible = useWriteSettings((s) => s.setUseStoryBible);
  const bibleEnabled = useBibleStore((s) => s.enabled);
  const setBibleEnabled = useBibleStore((s) => s.setEnabled);

  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const hybridToolSource = useSettingsStore((s) => s.hybridToolSource);
  const ollamaConnected = useOllamaStatusStore((s) => s.connected);
  const cloudKeyPresent = useSelectedCloudKeyPresent();

  const backendLabel = describeProseModeBackend({
    mode: aiMode,
    cloudProvider,
    ollamaModel,
    hybridToolSource,
    tool: "write",
    ollamaConnected,
    cloudKeyPresent,
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setSettingsOpen]);

  if (!open) return null;

  return (
    <OverlayDialog
      open={open}
      onClose={() => setSettingsOpen(false)}
      titleId="dc-write-settings-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(90vh,40rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
        <div data-dialog-header="" className="flex shrink-0 items-center justify-between border-b border-[var(--dc-border)] px-5 py-4">
          <h2 id="dc-write-settings-title" className="dc-serif text-xl">Write settings</h2>
          <button
            type="button"
            className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
            aria-label="Close"
            onClick={() => setSettingsOpen(false)}
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Number of cards</span>
            <select
              className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2"
              value={cardCount}
              onChange={(e) => setCardCount(Number(e.target.value))}
              aria-label="Number of cards"
            >
              {Array.from(
                { length: WRITE_CARD_COUNT_MAX - WRITE_CARD_COUNT_MIN + 1 },
                (_, i) => WRITE_CARD_COUNT_MIN + i,
              ).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <div>
            <span className="mb-1 block text-sm font-medium">Length of cards</span>
            <div className="flex flex-wrap gap-2">
              {([50, 150, 300, "custom"] as WriteLengthPreset[]).map((p) => (
                <button
                  key={String(p)}
                  type="button"
                  onClick={() => setLengthPreset(p)}
                  className={`rounded-full px-3 py-1.5 text-sm ${
                    lengthPreset === p
                      ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                      : "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-border)]"
                  }`}
                >
                  {p === "custom" ? "Custom" : `~${p}`}
                </button>
              ))}
            </div>
            {lengthPreset === "custom" && (
              <input
                type="range"
                min={WRITE_CUSTOM_LENGTH_MIN}
                max={WRITE_CUSTOM_LENGTH_MAX}
                value={customLength}
                onChange={(e) => setCustomLength(Number(e.target.value))}
                className="mt-3 w-full"
                aria-label="Custom card length in words"
              />
            )}
            {lengthPreset === "custom" && (
              <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
                {customLength} words ({WRITE_CUSTOM_LENGTH_MIN}–
                {WRITE_CUSTOM_LENGTH_MAX})
              </p>
            )}
          </div>

          <label className="block text-sm">
            <span className="mb-1 flex justify-between font-medium">
              <span>Creativity</span>
              <span className="text-[var(--dc-ink-muted)]">
                Least ——— Most
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(creativity * 100)}
              onChange={(e) => setCreativity(Number(e.target.value) / 100)}
              className="w-full"
            />
          </label>

          <div>
            <span className="mb-2 block text-sm font-medium">
              Prose Mode{" "}
              <span className="font-normal text-[var(--dc-ink-muted)]">
                {PROSE_MODE_CRAFT_SUFFIX}
              </span>
            </span>
            <div className="space-y-2">
              {PROSE_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setProseMode(mode.id as ProseModeId);
                    const auto =
                      useWriteSettings.getState().proseModeAutoModel;
                    if (!auto) return;
                    void import("@/stores/ollamaStatusStore").then(
                      ({ useOllamaStatusStore: ollamaStore }) => {
                        const installed = ollamaStore.getState().models;
                        void import("@/domain/prompt/proseModeModels").then(
                          ({ pickInstalledModelForProseMode }) => {
                            const pick = pickInstalledModelForProseMode(
                              mode.id as ProseModeId,
                              installed,
                            );
                            if (pick) {
                              useSettingsStore.getState().setOllamaModel(pick);
                            }
                          },
                        );
                      },
                    );
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left ${
                    proseMode === mode.id
                      ? "border-[var(--dc-accent)] bg-[var(--dc-surface)]"
                      : "border-[var(--dc-border)]"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{mode.label}</span>
                    <span className="block text-xs text-[var(--dc-ink-muted)]">
                      {PROSE_MODE_UI_BLURBS[mode.id as ProseModeId]}
                    </span>
                  </span>
                  <div className="flex shrink-0 gap-1">
                    <MiniBar value={mode.bars.creativity} title="Creativity" />
                    <MiniBar value={mode.bars.instruction} title="Instruction" />
                    <MiniBar value={mode.bars.unfiltered} title="Unfiltered" />
                  </div>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--dc-ink-muted)]">
              {PROSE_MODE_HONESTY_LEAD} {PROSE_MODE_WILL_RUN_PREFIX}{" "}
              <span className="font-medium text-[var(--dc-ink)]">
                {backendLabel}
              </span>
              . {PROSE_MODE_AUTO_MODEL_NOTE}
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">Key Details</span>
            <input
              type="checkbox"
              checked={keyDetailsEnabled}
              onChange={(e) => setKeyDetailsEnabled(e.target.checked)}
            />
          </label>
          {keyDetailsEnabled && (
            <VoiceTextarea
              aria-label="Extra details for every Write"
              fieldId="write-settings-key-details"
              className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              placeholder="Extra details for every Write…"
              value={keyDetails}
              onValueChange={(v) => setKeyDetails(v)}
            />
          )}

          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">Use Story Bible</span>
            <input
              type="checkbox"
              checked={useStoryBible}
              onChange={(e) => {
                const on = e.target.checked;
                // Per-tool only — never force master Bible off for other tools.
                setUseStoryBible(on);
                // Optional delight: enabling Write Bible when master is off offers global enable.
                if (on && !bibleEnabled) {
                  void (async () => {
                    const { requestConfirm } = await import(
                      "@/stores/confirmStore"
                    );
                    const ok = await requestConfirm({
                      title: "Enable Story Bible globally?",
                      description:
                        "Story Bible is currently off for all tools. Turn it on so Write (and other tools) can use it?",
                      confirmLabel: "Enable Story Bible",
                      mode: "generic",
                    });
                    if (ok) void setBibleEnabled(true);
                  })();
                }
              }}
            />
          </label>
        </div>

        <div data-dialog-footer="" className="flex shrink-0 justify-end border-t border-[var(--dc-border)] px-5 py-3">
          <Button type="button" onClick={() => setSettingsOpen(false)}>
            Done
          </Button>
        </div>
    </OverlayDialog>
  );
}

function MiniBar({ value, title }: { value: number; title: string }) {
  return (
    <span
      title={title}
      className="inline-block h-8 w-1.5 overflow-hidden rounded-full bg-[var(--dc-track)]"
    >
      <span
        className="block w-full bg-[var(--dc-accent)]"
        style={{ height: `${Math.round(value * 100)}%`, marginTop: `${100 - Math.round(value * 100)}%` }}
      />
    </span>
  );
}
