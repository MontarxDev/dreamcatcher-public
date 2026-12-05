import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  placeBeside,
  placeFloating,
  type BesideOptions,
  type FloatOptions,
  type FloatRect,
} from "@/lib/floatingPosition";

export type FloatingLayerProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> &
  Pick<FloatOptions, "prefer" | "align" | "margin" | "gap"> & {
    /**
     * `block` hangs below/above the anchor (toolbars, popovers).
     * `beside` hangs to the right and flips left / up (submenus).
     */
    placement?: "block" | "beside";
    /** Side to prefer when `placement` is `beside`. */
    preferSide?: BesideOptions["prefer"];
    /**
     * Live anchor in viewport coordinates (selection rect, click point). Read
     * again on every scroll / resize / size change; return null when the
     * anchor is no longer visible.
     */
    anchor: () => FloatRect | null;
    /** Anchor gone (scrolled out of view): the owner usually closes. When
     * omitted the surface keeps its last on-screen position. */
    onAnchorLost?: () => void;
    children: ReactNode;
  };

/**
 * A menu / popover surface that opens at a text selection or click point and
 * always stays fully on screen: rendered in a portal on document.body (no
 * overflow container can clip it), placed with collision detection on both
 * axes (flip above/below, shift left/right), given a max-height with internal
 * scrolling when taller than the room, and re-placed on resize, scroll and
 * content size changes.
 */
export const FloatingLayer = forwardRef<HTMLDivElement | null, FloatingLayerProps>(
  function FloatingLayer(
    {
      anchor,
      onAnchorLost,
      prefer,
      align,
      margin,
      gap,
      placement = "block",
      preferSide = "right",
      style,
      children,
      ...rest
    },
    forwardedRef,
  ) {
    const ref = useRef<HTMLDivElement | null>(null);
    useImperativeHandle(forwardedRef, () => ref.current as HTMLDivElement);
    const anchorRef = useRef(anchor);
    anchorRef.current = anchor;
    const lostRef = useRef(onAnchorLost);
    lostRef.current = onAnchorLost;
    const optsRef = useRef<FloatOptions>({ prefer, align, margin, gap });
    optsRef.current = { prefer, align, margin, gap };
    const placementRef = useRef(placement);
    placementRef.current = placement;
    const preferSideRef = useRef(preferSide);
    preferSideRef.current = preferSide;
    // Child layout effects run before the parent's ref is assigned, so the
    // first read of a toggle ref can be null. That is not "scrolled away".
    const anchorReady = useRef(false);
    const anchorRetry = useRef(false);

    const place = useCallback(() => {
      const el = ref.current;
      if (!el) return;
      const rect = anchorRef.current();
      if (!rect) {
        if (!anchorReady.current) {
          if (anchorRetry.current) return;
          anchorRetry.current = true;
          queueMicrotask(() => {
            anchorRetry.current = false;
            anchorReady.current = true;
            place();
          });
          return;
        }
        if (lostRef.current) {
          lostRef.current();
          return;
        }
      } else {
        anchorReady.current = true;
      }
      const s = el.style;
      // Clearing max-height to measure would reset an internal scroll.
      const scrollTop = el.scrollTop;
      // Measure the natural size with no inline caps, at the left edge (so a
      // shrink-to-fit surface is not squeezed by its previous position).
      s.maxHeight = "";
      s.maxWidth = "";
      s.left = "0px";
      s.top = "0px";
      const box = el.getBoundingClientRect();
      const borderY = Math.max(0, el.offsetHeight - el.clientHeight);
      let height = Math.max(box.height, el.scrollHeight + borderY);
      const cssMax = parseFloat(getComputedStyle(el).maxHeight);
      if (Number.isFinite(cssMax) && cssMax > 0) height = Math.min(height, cssMax);
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const at =
        rect ??
        // No anchor and no owner callback: keep where we were, clamped.
        (() => {
          const top = Number(el.dataset.lastTop ?? 8);
          const left = Number(el.dataset.lastLeft ?? 8);
          return { top, bottom: top, left, right: left + box.width };
        })();
      const size = { width: box.width, height };
      const p =
        placementRef.current === "beside"
          ? placeBeside(at, size, viewport, {
              margin: optsRef.current.margin,
              gap: optsRef.current.gap,
              prefer: preferSideRef.current,
            })
          : placeFloating(at, size, viewport, {
              ...optsRef.current,
              ...(rect ? {} : { gap: 0, align: "start" }),
            });
      s.top = `${p.top}px`;
      s.left = `${p.left}px`;
      if (p.maxHeight !== undefined) s.maxHeight = `${p.maxHeight}px`;
      if (p.maxWidth !== undefined) s.maxWidth = `${p.maxWidth}px`;
      s.visibility = "";
      if (scrollTop) el.scrollTop = scrollTop;
      el.dataset.side = p.side;
      el.dataset.lastTop = String(p.top);
      el.dataset.lastLeft = String(p.left);
    }, []);

    // Place synchronously before paint, and again whenever React re-renders
    // the content (More expanded, panel phase change…).
    useLayoutEffect(() => {
      place();
    });

    useLayoutEffect(() => {
      let frame = 0;
      const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          place();
        });
      };
      // Page / editor scroll moves the anchor; the surface's own scrolling does not.
      const onScroll = (e: Event) => {
        const t = e.target;
        if (t instanceof Node && ref.current?.contains(t)) return;
        schedule();
      };
      window.addEventListener("resize", schedule);
      window.addEventListener("scroll", onScroll, true);
      const ro =
        typeof ResizeObserver !== "undefined" && ref.current
          ? new ResizeObserver(schedule)
          : null;
      if (ro && ref.current) ro.observe(ref.current);
      return () => {
        if (frame) cancelAnimationFrame(frame);
        window.removeEventListener("resize", schedule);
        window.removeEventListener("scroll", onScroll, true);
        ro?.disconnect();
      };
    }, [place]);

    if (typeof document === "undefined") return null;
    return createPortal(
      <div
        // A popover is content outside every page landmark; as a non-modal dialog it is
        // a named region of its own (axe `region`). Callers with a real role (menu) keep it.
        {...(rest.role
          ? {}
          : { role: "dialog", "aria-modal": false, "aria-label": "Tool panel" })}
        {...rest}
        ref={ref}
        data-floating-layer=""
        style={{
          ...style,
          position: "fixed",
          top: 0,
          left: 0,
          // Class rules like .dc-anchored-menu's margin-top must not shove
          // the placed box past the viewport margin.
          margin: 0,
          overflowY: "auto",
          visibility: "hidden",
        }}
      >
        {children}
      </div>,
      popupLayer(),
    );
  },
);

/**
 * Popovers portal into one zero-size container that is a labelled landmark while something is
 * open in it, so their content is never "outside every landmark" (axe `region`). The landmark
 * attributes are dropped when it is empty, so screen readers do not list an empty region.
 */
let popupHost: HTMLDivElement | null = null;
function popupLayer(): HTMLElement {
  if (popupHost && popupHost.isConnected) return popupHost;
  popupHost = document.createElement("div");
  popupHost.id = "dc-popups";
  document.body.appendChild(popupHost);
  new MutationObserver(syncPopupLandmark).observe(popupHost, { childList: true });
  return popupHost;
}
function syncPopupLandmark() {
  if (!popupHost) return;
  if (popupHost.childElementCount > 0) {
    popupHost.setAttribute("role", "region");
    popupHost.setAttribute("aria-label", "Open menu or panel");
  } else {
    popupHost.removeAttribute("role");
    popupHost.removeAttribute("aria-label");
  }
}

/** A fixed point as an anchor (callers that only know top/left). */
export function pointAnchor(top: number, left: number): () => FloatRect {
  return () => ({ top, bottom: top, left, right: left });
}
