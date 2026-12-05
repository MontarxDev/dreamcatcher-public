/**
 * Durations match the CSS tokens in `src/styles/themes.css`
 * (`--dc-motion-*`, `--dc-ease-*`). JS delays (sidebar exit, dialog exit,
 * word-count settle) must stay in lockstep with those tokens.
 */
export const MOTION = {
  fast: 150,
  enter: 180,
  base: 240,
  slow: 420,
  swap: 160,
  /** ~70% of `--dc-motion-base`, used for overlay exit. */
  exit: 168,
  stagger: 40,
  /** Word-count / goal counters update only after typing pauses. */
  settle: 600,
} as const;

export const STAGGER_CAP = 8;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Real browsers play `ms`. Reduced motion and unit tests resolve immediately
 * so dialogs unmount in the same turn tests already expect. A test that wants
 * the timeline sets `globalThis.__DC_FORCE_MOTION__`.
 */
export function motionDuration(ms: number): number {
  if (prefersReducedMotion()) return 0;
  const force = (globalThis as { __DC_FORCE_MOTION__?: boolean }).__DC_FORCE_MOTION__;
  if (import.meta.env.VITEST && !force) return 0;
  return ms;
}

/** Index into a staggered enter, or null when this item should appear at rest. */
export function staggerDelayMs(index: number): number | null {
  if (index < 0 || index >= STAGGER_CAP) return null;
  return index * MOTION.stagger;
}

/** 1 when `to` is at or after `from` in `order`, otherwise -1. */
export function swapDirection(
  order: readonly string[],
  from: string,
  to: string,
): 1 | -1 {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a < 0 || b < 0) return 1;
  return b >= a ? 1 : -1;
}
