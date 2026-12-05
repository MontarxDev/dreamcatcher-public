import { useEffect, useRef, type RefObject } from "react";

/**
 * Close a portaled menu on an outside press. Pass every root that should
 * count as inside (the toggle and the portaled surface).
 */
export function useDismissOnOutsidePointer(
  open: boolean,
  roots: Array<RefObject<HTMLElement | null>>,
  onOutside: () => void,
): void {
  const rootsRef = useRef(roots);
  rootsRef.current = roots;
  const onOutsideRef = useRef(onOutside);
  onOutsideRef.current = onOutside;
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (rootsRef.current.some((root) => root.current?.contains(target))) return;
      onOutsideRef.current();
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [open]);
}
