import { useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { swapDirection } from "@/lib/motion";

/**
 * Direction of the next swap, from the previous key. Updating a ref during
 * render keeps the direction in the same commit as the new child.
 */
export function useKeyedDirection(key: string, order: readonly string[]): 1 | -1 {
  const prev = useRef(key);
  const dir = useRef<1 | -1>(1);
  if (key !== prev.current) {
    dir.current = swapDirection(order, prev.current, key);
    prev.current = key;
  }
  return dir.current;
}

/**
 * 160ms cross-fade plus a short slide (`travel` px, default 6). The key
 * remounts the panel so the animation runs once per view. Transform and
 * opacity only. Reduced motion clears `.dc-swap-in` in `index.css`.
 */
export function SwapFade({
  viewKey,
  direction = 1,
  travel = 6,
  className,
  children,
}: {
  viewKey: string;
  direction?: 1 | -1;
  /** Horizontal travel in px. Callers keep the default unless a larger panel needs a longer glide. */
  travel?: number;
  className?: string;
  children: ReactNode;
}) {
  const style = {
    "--dc-swap-x": `${direction * travel}px`,
  } as CSSProperties;
  return (
    <div
      key={viewKey}
      data-swap-key={viewKey}
      className={cn("dc-swap-in", className)}
      style={style}
    >
      {children}
    </div>
  );
}
