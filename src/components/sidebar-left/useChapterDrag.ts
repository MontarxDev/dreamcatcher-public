import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { insertionSlot, slotToIndex } from "@/lib/chapterOrder";

/** Pixels the pointer must travel before a press on the grip becomes a drag. */
export const DRAG_THRESHOLD_PX = 4;
const EDGE_SCROLL_PX = 28;

export type ChapterDragState = { id: string; slot: number; x: number; y: number } | null;

/**
 * Pointer-driven chapter drag. Pointer events (not HTML5 drag-and-drop) so it
 * behaves the same in WebKitGTK/Tauri and Chromium. Nothing moves until the
 * pointer has travelled DRAG_THRESHOLD_PX from the grip, so a plain click can
 * never reorder; Escape cancels; the parent's `onMove` is only called on drop.
 */
export function useChapterDrag({
  ids,
  containerRef,
  onMove,
}: {
  ids: readonly string[];
  containerRef: RefObject<HTMLElement | null>;
  /** Called on drop with the dragged id and its final index in the new order. */
  onMove: (id: string, toIndex: number) => void;
}) {
  const [drag, setDrag] = useState<ChapterDragState>(null);
  const press = useRef<{ id: string; startY: number; active: boolean } | null>(null);
  const suppressClick = useRef(false);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const rowRects = useCallback(() => {
    const root = containerRef.current;
    if (!root) return [];
    return idsRef.current.map((id) => {
      const el = root.querySelector<HTMLElement>(
        `[data-chapter-row="${id.replace(/"/g, '\\"')}"]`,
      );
      const r = el?.getBoundingClientRect();
      return { top: r?.top ?? 0, bottom: r?.bottom ?? 0 };
    });
  }, [containerRef]);

  const cancel = useCallback(() => {
    press.current = null;
    setDrag(null);
  }, []);

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
        suppressClick.current = true;
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drag, cancel]);

  const gripHandlers = (id: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      press.current = { id, startY: e.clientY, active: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || p.id !== id) return;
      if (!p.active) {
        if (Math.abs(e.clientY - p.startY) < DRAG_THRESHOLD_PX) return;
        p.active = true;
      }
      const root = containerRef.current;
      if (root) {
        const box = root.getBoundingClientRect();
        if (e.clientY < box.top + EDGE_SCROLL_PX) root.scrollTop -= 12;
        else if (e.clientY > box.bottom - EDGE_SCROLL_PX) root.scrollTop += 12;
      }
      const slot = insertionSlot(rowRects(), e.clientY);
      setDrag((d) =>
        d && d.id === id && d.slot === slot && d.x === e.clientX && d.y === e.clientY
          ? d
          : { id, slot, x: e.clientX, y: e.clientY },
      );
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const p = press.current;
      press.current = null;
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      if (!p || p.id !== id || !p.active) return;
      suppressClick.current = true;
      const slot = insertionSlot(rowRects(), e.clientY);
      setDrag(null);
      const from = idsRef.current.indexOf(id);
      if (from < 0) return;
      const to = slotToIndex(from, slot);
      if (to !== from) onMove(id, to);
    },
    onPointerCancel: () => {
      cancel();
    },
  });

  /** True once (and only once) right after a drag ended: swallow the click. */
  const consumeClick = () => {
    if (!suppressClick.current) return false;
    suppressClick.current = false;
    return true;
  };

  return { drag, gripHandlers, consumeClick, cancel };
}
