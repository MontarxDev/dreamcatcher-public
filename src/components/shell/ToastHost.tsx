import { useToastStore } from "@/stores/toastStore";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { AiProgress } from "@/components/ui/AiProgress";

/**
 * Toasts are built for older eyes: larger text, a solid accent-tinted panel
 * with a strong edge (never white on white), and a short attention flash when
 * a toast appears or changes kind (info → success/error). Reduced motion gets
 * a static heavy outline instead of the flash.
 */
export function ToastHost() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-6 left-1/2 z-[var(--dc-z-toast)] flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((t) => (
        <div
          // Re-mount on a kind change so the flash runs again for the result.
          key={`${t.id}:${t.kind}`}
          data-testid="toast"
          data-kind={t.kind}
          className={cn(
            "dc-toast-in dc-toast-flash pointer-events-auto flex items-start gap-2 rounded-xl border-2 px-4 py-3 text-base font-medium shadow-xl",
            t.kind === "error"
              ? "dc-toast-error border-[var(--dc-danger-fg)] bg-[var(--dc-danger-bg)] text-[var(--dc-danger-fg)]"
              : t.kind === "success"
                ? "dc-toast-success border-[var(--dc-success-fg)] bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)]"
                : "dc-toast-info border-[var(--dc-accent-text)] bg-[var(--dc-toast-info-bg)] text-[var(--dc-ink)]",
          )}
        >
          <div className="flex flex-1 flex-col gap-2 leading-snug">
            <span>{t.message}</span>
            {t.progress != null ? (
              <AiProgress
                label={t.message}
                fraction={t.progress === "busy" ? null : t.progress}
                startedAt={t.startedAt}
              />
            ) : null}
            {(t.action || t.secondaryAction) && (
              <div className="flex flex-wrap gap-1.5">
                {[t.action, t.secondaryAction].map(
                  (a) =>
                    a && (
                      <button
                        key={a.label}
                        type="button"
                        className="self-start rounded-md border border-current bg-[var(--dc-panel-solid,#fff)] px-2.5 py-1 text-sm font-semibold underline-offset-2 hover:underline"
                        onClick={() => {
                          a.onClick();
                          dismiss(t.id);
                        }}
                      >
                        {a.label}
                      </button>
                    ),
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            className="dc-icon-btn-sm opacity-80 hover:opacity-100"
            onClick={() => dismiss(t.id)}
            aria-label="Dismiss"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
