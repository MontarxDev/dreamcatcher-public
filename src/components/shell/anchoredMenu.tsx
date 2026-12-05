import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { FloatingLayer } from "@/components/ui/FloatingLayer";
import type { FloatRect } from "@/lib/floatingPosition";

/** Menu width used when deciding whether to flip under the toggle. */
const MENU_WIDTH_PX = 26 * 16;

/**
 * True when a left-aligned menu under `anchor` would run past the window.
 * Kept for callers that still set `data-align`; portaled menus use
 * `AnchoredMenu`, which shifts instead of relying on this flag.
 */
export function menuAlignsEnd(
  anchor: HTMLElement | null,
  menuWidth = MENU_WIDTH_PX,
): boolean {
  if (!anchor || typeof window === "undefined") return false;
  const rect = anchor.getBoundingClientRect();
  return rect.left + menuWidth > window.innerWidth - 12;
}

export function useAnchoredAlign(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
): boolean {
  const [alignEnd, setAlignEnd] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    setAlignEnd(menuAlignsEnd(anchorRef.current));
  }, [open, anchorRef]);
  return alignEnd;
}

/** Viewport rect of a toggle. Null once it has scrolled fully off screen. */
export function anchorFromElement(el: HTMLElement | null): FloatRect | null {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if ((r.width > 0 || r.height > 0) && vw > 0 && vh > 0) {
    if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return null;
  }
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
}

function menuItems(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      "button:not([disabled]), [role='menuitem']:not([disabled])",
    ),
  );
}

export type AnchoredMenuProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  /** Toggle (or other click point) the menu hangs from. */
  anchorRef: RefObject<HTMLElement | null>;
  prefer?: "below" | "above";
  align?: "center" | "start" | "end";
  /** Escape: caller closes and usually returns focus. */
  onEscape?: () => void;
  /** Anchor scrolled away. Defaults to `onEscape`. */
  onAnchorLost?: () => void;
  /** Arrow keys move between items and Enter activates the focused one. */
  keyboard?: boolean;
  /** Move focus into the menu when it opens (status / character menus). */
  focusFirst?: boolean;
  children: ReactNode;
};

/**
 * Toolbar / popover surface. Portaled to document.body and placed with
 * `placeFloating`, so a parent with overflow:hidden cannot clip it and it
 * stays inside the window near every edge.
 */
export const AnchoredMenu = forwardRef<HTMLDivElement | null, AnchoredMenuProps>(
  function AnchoredMenu(
    {
      anchorRef,
      prefer = "below",
      align = "start",
      onEscape,
      onAnchorLost,
      keyboard = true,
      focusFirst = false,
      children,
      onKeyDown,
      style,
      ...rest
    },
    forwardedRef,
  ) {
    const layerRef = useRef<HTMLDivElement | null>(null);
    useImperativeHandle(forwardedRef, () => layerRef.current as HTMLDivElement);
    const anchor = useCallback(
      () => anchorFromElement(anchorRef.current),
      [anchorRef],
    );
    const lost = onAnchorLost ?? onEscape;

    useLayoutEffect(() => {
      if (!focusFirst) return;
      layerRef.current
        ?.querySelector<HTMLElement>(
          "[role='menuitem']:not([disabled]), button:not([disabled])",
        )
        ?.focus();
    }, [focusFirst]);

    // A menu opened with the mouse leaves focus on its toggle (a portaled
    // surface is outside the toggle's DOM subtree). Arrow / Home / End on the
    // toggle move into the menu; Escape on it closes. Menus opened with
    // `focusFirst` already have focus inside and never hit this path.
    const onEscapeRef = useRef(onEscape);
    onEscapeRef.current = onEscape;
    useEffect(() => {
      const host = anchorRef.current;
      const enter = (e: globalThis.KeyboardEvent, layer: HTMLElement): boolean => {
        const items = menuItems(layer);
        if (!items.length) return false;
        if (e.key === "ArrowDown" || e.key === "Home") {
          e.preventDefault();
          items[0].focus();
          return true;
        }
        if (e.key === "ArrowUp" || e.key === "End") {
          e.preventDefault();
          items[items.length - 1].focus();
          return true;
        }
        return false;
      };
      const plain = (e: globalThis.KeyboardEvent) =>
        !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey;
      const onHostKey = (e: globalThis.KeyboardEvent) => {
        if (!plain(e)) return;
        const layer = layerRef.current;
        if (!layer) return;
        const target = e.target as HTMLElement | null;
        if (!target || layer.contains(target)) return;
        if (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.getAttribute("role") === "slider"
        ) {
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onEscapeRef.current?.();
          return;
        }
        enter(e, layer);
      };
      // A toggle that cancels mousedown (to keep the editor selection) never
      // takes focus, so after a mouse open the keyboard target is <body>.
      const onDocKey = (e: globalThis.KeyboardEvent) => {
        if (!plain(e)) return;
        const t = e.target as HTMLElement | null;
        if (t !== document.body && t !== document.documentElement) return;
        const layer = layerRef.current;
        if (layer) enter(e, layer);
      };
      host?.addEventListener("keydown", onHostKey);
      document.addEventListener("keydown", onDocKey);
      return () => {
        host?.removeEventListener("keydown", onHostKey);
        document.removeEventListener("keydown", onDocKey);
      };
    }, [anchorRef]);

    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onEscape?.();
        return;
      }
      if (!keyboard || typing) return;
      const items = menuItems(e.currentTarget);
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      let next = -1;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        next = (Math.max(i, -1) + 1) % items.length;
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        next = (i <= 0 ? items.length : i) - 1;
      } else if (e.key === "Home") {
        next = 0;
      } else if (e.key === "End") {
        next = items.length - 1;
      } else if (e.key === "Enter" && i >= 0) {
        e.preventDefault();
        items[i].click();
        return;
      }
      if (next >= 0) {
        e.preventDefault();
        items[next].focus();
      }
    };

    return (
      <FloatingLayer
        {...rest}
        ref={layerRef}
        anchor={anchor}
        onAnchorLost={lost}
        prefer={prefer}
        align={align}
        data-anchored-menu=""
        onKeyDown={onKey}
        // Above Story Bible (overlay z 80) and still under confirms (200).
        style={{ ...style, zIndex: 140 }}
      >
        {children}
      </FloatingLayer>
    );
  },
);
