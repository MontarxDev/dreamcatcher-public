import { chipText } from "@/domain/bibleScan/statusText";
import { useBibleScanStore } from "@/stores/bibleScanStore";
import { useBibleStore } from "@/stores/bibleStore";

const TONE: Record<string, string> = {
  ok: "text-[var(--dc-ink-muted)]",
  busy: "text-[var(--dc-ink)]",
  warn: "text-[var(--dc-warn,#b45309)]",
  muted: "text-[var(--dc-ink-muted)]",
};

/** Background Bible sync status, next to the AI status pill. Opens the Background sync panel. */
export function BibleScanChip() {
  // Small component: re-rendering on any status change is fine.
  const status = useBibleScanStore();
  const chip = chipText(status);
  if (!chip) return null;
  return (
    <button
      type="button"
      className={`dc-chrome-btn max-w-[22rem] truncate px-2 ${TONE[chip.tone] ?? ""}`}
      title={`${chip.tooltip}\nClick for Background sync details.`}
      aria-label={`${chip.text}. Open Background sync`}
      data-testid="bible-scan-chip"
      data-tone={chip.tone}
      onClick={() => {
        useBibleScanStore.getState().setPanelOpen(true);
        useBibleStore.getState().openModal();
      }}
    >
      {chip.text}
    </button>
  );
}
