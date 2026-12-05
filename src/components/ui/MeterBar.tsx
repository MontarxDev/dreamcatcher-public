import { cn } from "@/lib/utils";

/** 0–1 scale for a full-width bar. Values outside the range clamp. */
export function meterScale(fraction: number): number {
  if (!Number.isFinite(fraction)) return 0;
  return Math.min(1, Math.max(0, fraction));
}

/** "70%" / "12%" → 0–1. Used by bars that already speak in CSS percents. */
export function scaleFromPercent(width: string): number {
  const n = Number.parseFloat(width);
  return meterScale(n / 100);
}

/**
 * Progress / level fill. Scales on X from the left so the track never
 * animates width or height.
 */
export function MeterBar({
  fraction,
  className,
  label,
}: {
  fraction: number;
  className?: string;
  label?: string;
}) {
  const scale = meterScale(fraction);
  return (
    <div
      className="h-full w-full overflow-hidden"
      role={label ? "progressbar" : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(scale * 100) : undefined}
      aria-label={label}
    >
      <div
        className={cn("h-full w-full origin-left", className)}
        style={{ transform: `scaleX(${scale})` }}
      />
    </div>
  );
}
