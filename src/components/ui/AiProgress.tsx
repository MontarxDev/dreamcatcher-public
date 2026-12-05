import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * "Step 3 of 9" / "Pass A 3/9" / "chapter 2 of 5" anywhere in a label → 3, 9.
 * The first such pair wins. Null when the label carries no step count.
 */
export function parseStepProgress(label: string | null | undefined): { done: number; total: number } | null {
  if (!label) return null;
  const m = label.match(/(\d+)\s*(?:\/|of)\s*(\d+)/i);
  if (!m) return null;
  const done = Number(m[1]);
  const total = Number(m[2]);
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0 || done < 0 || done > total) return null;
  return { done, total };
}

/** Seconds since `startedAt` (ISO string or epoch ms), ticking once a second. */
function useElapsedSeconds(startedAt: string | number | undefined): number | null {
  const start = typeof startedAt === "string" ? Date.parse(startedAt) : startedAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (start == null || !Number.isFinite(start)) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [start]);
  if (start == null || !Number.isFinite(start)) return null;
  return Math.max(0, Math.round((now - start) / 1000));
}

function formatElapsed(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(s % 60).padStart(2, "0")} s`;
}

/**
 * The one progress bar for AI jobs (local or cloud). Determinate when the
 * caller passes a fraction or the label carries "N of M"; otherwise a moving
 * bar, so a slow step never looks frozen. Elapsed time ticks either way.
 */
export function AiProgress({
  label,
  fraction,
  startedAt,
  className,
  showLabel = true,
}: {
  label?: string;
  /** 0–1. Wins over a step count parsed from the label. */
  fraction?: number | null;
  startedAt?: string | number;
  className?: string;
  showLabel?: boolean;
}) {
  const steps = parseStepProgress(label);
  // A step that is running counts half, so "1 of 9" already moves the bar.
  const value =
    fraction != null && Number.isFinite(fraction)
      ? Math.min(1, Math.max(0, fraction))
      : steps
        ? Math.min(1, Math.max(0, (steps.done - 0.5) / steps.total))
        : null;
  const elapsed = useElapsedSeconds(startedAt);
  const pct = value == null ? null : Math.round(value * 100);
  const detail = [
    steps ? `Step ${steps.done} of ${steps.total}` : pct != null ? `${pct}%` : "Working",
    elapsed != null ? formatElapsed(elapsed) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className={cn("w-full", className)} data-testid="ai-progress">
      <div
        className="dc-progress-track h-2.5 w-full overflow-hidden rounded-full"
        role="progressbar"
        aria-label={label || "AI progress"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        aria-valuetext={detail}
      >
        {pct == null ? (
          <div className="dc-progress-indeterminate h-full w-1/3 rounded-full" />
        ) : (
          <div
            className="dc-progress-fill h-full w-full origin-left rounded-full"
            style={{ transform: `scaleX(${Math.max(0.03, value!)})` }}
          />
        )}
      </div>
      {showLabel ? (
        <p className="mt-1 text-xs font-medium text-[var(--dc-ink)]" data-testid="ai-progress-detail">
          {detail}
        </p>
      ) : null}
    </div>
  );
}
