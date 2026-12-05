import { BibleScanChip } from "@/components/shell/BibleScanChip";
import { useRef, useState } from "react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import { useAiConnectionChrome } from "@/ai/canUseAi";
import { AiStatusPill } from "@/components/shell/AiStatusPill";
import { useSelectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { useDepsStore } from "@/stores/depsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { Maximize2, MoreHorizontal, RefreshCw, Sparkles } from "lucide-react";

export function StatusBadge() {
  const focusMode = useShellStore((s) => s.focusMode);
  const toggleFocusMode = useShellStore((s) => s.toggleFocusMode);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const openTo = useSettingsStore((s) => s.openTo);
  const { status, checking, refresh } = useAiConnectionChrome();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(moreOpen, [moreRef, menuRef], () => setMoreOpen(false));

  const cloudOnly = aiMode === "cloud";
  const cloudKeyPresent = useSelectedCloudKeyPresent();

  /** Local path offline with no cloud key → offer one-stop Ollama setup.
   * Never dominate when a cloud key makes AI ready. */
  const offerOllamaSetup =
    !status.connected &&
    !status.checking &&
    !cloudOnly &&
    !cloudKeyPresent;

  const depChecks = useDepsStore((s) => s.result?.checks);
  const openSystemCheck = useDepsStore((s) => s.openAndRefresh);
  const needsSystemCheck = (depChecks ?? []).some(
    (check) => check.status === "fail" || check.status === "warn",
  );

  const waiting: string[] = [];
  if (offerOllamaSetup) waiting.push("set up local AI available");
  if (needsSystemCheck) waiting.push("system check recommended");
  const waitingLabel = waiting.join(", ");

  return (
    <div className="flex items-center justify-between gap-2 border-t border-[var(--dc-border)] bg-[var(--dc-panel)] px-3 py-1.5 text-xs text-[var(--dc-ink-muted)]">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <AiStatusPill data-testid="ai-status-pill" />
        <BibleScanChip />
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            aria-label={
              waitingLabel ? `Status actions — ${waitingLabel}` : "Status actions"
            }
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            title={waitingLabel ? `Status actions: ${waitingLabel}` : "More status actions"}
            data-testid="status-overflow"
            onClick={() => setMoreOpen((v) => !v)}
            className="dc-chrome-btn relative"
          >
            <MoreHorizontal className="size-3.5" />
            {waitingLabel ? (
              <span
                aria-hidden
                data-testid="status-overflow-dot"
                className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-[var(--dc-accent)]"
              />
            ) : null}
          </button>
          {moreOpen && (
            <AnchoredMenu
              ref={menuRef}
              anchorRef={moreRef}
              prefer="above"
              align="start"
              role="menu"
              focusFirst
              aria-label="Status actions"
              className="min-w-[10rem] rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-1 shadow-lg"
              onEscape={() => {
                setMoreOpen(false);
                moreRef.current?.querySelector("button")?.focus();
              }}
            >
              <p
                data-testid="status-popover-detail"
                className="max-w-[18rem] px-2 pb-1.5 pt-1 text-xs leading-snug text-[var(--dc-ink-muted)]"
              >
                {[status.footer, status.detail].filter(Boolean).join(" — ") ||
                  status.pill}
              </p>
              {offerOllamaSetup && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="status-setup-ai"
                  title="Install Ollama and download a writing model sized for this PC"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-medium text-[var(--dc-accent-text)] hover:bg-[var(--dc-hover-fill)]"
                  onClick={() => {
                    setMoreOpen(false);
                    openTo("ai");
                  }}
                >
                  <Sparkles className="size-3.5" />
                  Set up local AI
                </button>
              )}
              {needsSystemCheck && (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-[var(--dc-hover-fill)]"
                  onClick={() => {
                    setMoreOpen(false);
                    void openSystemCheck();
                  }}
                >
                  System check
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-[var(--dc-hover-fill)]"
                onClick={() => {
                  setMoreOpen(false);
                  refresh();
                }}
              >
                <RefreshCw
                  className={`size-3.5 ${checking ? "animate-spin" : ""}`}
                />
                Refresh status
              </button>
            </AnchoredMenu>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={toggleFocusMode}
        className="dc-chrome-btn shrink-0"
        title="Focus mode (F11)"
        aria-label={focusMode ? "Exit focus mode" : "Focus mode"}
        data-testid="status-focus"
      >
        <Maximize2 className="size-3.5" />
      </button>
    </div>
  );
}
