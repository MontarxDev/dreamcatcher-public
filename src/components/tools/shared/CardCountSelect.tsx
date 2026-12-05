import { cn } from "@/lib/utils";

/** Shared 1–N card count control (never hide lower options). */
export function CardCountSelect({
  value,
  onChange,
  min = 1,
  max = 5,
  className,
  label = "Cards",
  disabled = false,
  /** Prominent strip above presets (default for configure-before-run UX). */
  variant = "row",
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  className?: string;
  label?: string;
  disabled?: boolean;
  /** `row` = label + select; `segmented` = 1…N button group */
  variant?: "row" | "segmented";
}) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const options = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const safe = Math.min(hi, Math.max(lo, value));

  if (variant === "segmented") {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-2 text-xs",
          disabled && "opacity-50",
          className,
        )}
      >
        <span className="font-medium text-[var(--dc-ink)]">{label}</span>
        <div
          className="inline-flex overflow-hidden rounded-md border border-[var(--dc-accent)]"
          role="group"
          aria-label={label}
        >
          {options.map((n) => (
            <button
              key={n}
              type="button"
              disabled={disabled}
              aria-pressed={safe === n}
              onClick={() => onChange(n)}
              className={cn(
                "min-h-8 min-w-8 px-2 text-xs tabular-nums disabled:cursor-not-allowed",
                safe === n
                  ? "bg-[var(--dc-accent)]/30 font-semibold text-[var(--dc-ink)]"
                  : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <label
      className={cn(
        "flex items-center justify-between gap-2 text-xs",
        disabled && "opacity-50",
        className,
      )}
    >
      <span className="font-medium">{label}</span>
      <select
        className="rounded-md border border-[var(--dc-accent)] bg-[var(--dc-panel-solid,#fff)] px-1.5 py-0.5 disabled:cursor-not-allowed"
        value={safe}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
