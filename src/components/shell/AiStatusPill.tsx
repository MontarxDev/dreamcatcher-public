import { useAiConnectionChrome } from "@/ai/canUseAi";
import { useSettingsStore } from "@/stores/settingsStore";

type AiStatusPillProps = {
  /** Optional test id — home uses `homepage-ai-status`, footer `ai-status-pill`. */
  "data-testid"?: string;
  className?: string;
};

/**
 * Shared AI connection chrome (dot + pill label). Used on the home header
 * and inside the editor footer StatusBadge so both surfaces share one look.
 */
export function AiStatusPill({
  "data-testid": testId,
  className,
}: AiStatusPillProps) {
  const openTo = useSettingsStore((s) => s.openTo);
  const { status } = useAiConnectionChrome();

  // Look follows the typed ConnectivityState only (honest-status rule).
  const pillClass = status.state === "checking"
    ? "inline-flex items-center gap-2 rounded-full bg-[var(--dc-panel)] px-2.5 py-1 font-medium text-[var(--dc-ink-muted)] ring-1 ring-[var(--dc-border)]"
    : status.state === "local" || status.state === "cloud-key"
      ? "inline-flex items-center gap-2 rounded-full bg-[var(--dc-success-bg)] px-2.5 py-1 font-medium text-[var(--dc-success-fg)] ring-1 ring-[var(--dc-success-border)]"
      : "inline-flex items-center gap-2 rounded-full bg-[var(--dc-warn-bg)] px-2.5 py-1 font-medium text-[var(--dc-warn-fg)] ring-1 ring-[var(--dc-warn-border)]";

  const dotClass = status.state === "checking"
    ? "size-1.5 rounded-full bg-[var(--dc-ink-muted)]"
    : status.state === "local" || status.state === "cloud-key"
      ? "size-1.5 rounded-full bg-[var(--dc-success-dot)]"
      : "size-1.5 rounded-full bg-[var(--dc-warn-dot)]";

  return (
    <button
      type="button"
      onClick={() => openTo("ai")}
      title={
        [status.footer, status.detail].filter(Boolean).join(" — ") ||
        "Open AI settings"
      }
      data-testid={testId}
      className={[pillClass, "text-xs", className].filter(Boolean).join(" ")}
    >
      <span className={dotClass} aria-hidden />
      {status.pill}
    </button>
  );
}
