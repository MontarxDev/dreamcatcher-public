import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * One app-wide tooltip for icon-only controls (and anything with a `title`).
 *
 * Delegated listeners, so every existing `aria-label` / `title` button gets the
 * same styled tooltip without touching each component:
 *   - hover (mouse/pen) after a short delay; keyboard focus (focus-visible) sooner;
 *   - dismissable (Esc, scroll, press, leaving) and hoverable (pointer may move onto it);
 *   - portalled to <body> above dialogs, so dialogs/popovers never clip it;
 *   - fades in with `--dc-motion-fast` / `--dc-ease-enter` (no fade under reduced motion);
 *   - the native `title` bubble is parked while ours is eligible so you never get two.
 * The accessible name is untouched (aria-label / title stay), so screen readers
 * hear exactly what they did before; the tooltip itself is presentational.
 *
 * Opt out per element with `data-no-tooltip`; force one with `data-tooltip="…"`.
 */

const HOVER_DELAY_MS = 450;
const FOCUS_DELAY_MS = 150;
/** After one tooltip, the next appears quickly (scanning a toolbar). */
const WARM_WINDOW_MS = 400;
const WARM_DELAY_MS = 120;
const GAP = 8;
const MARGIN = 8;
const PARKED = "data-tooltip-title";

const CANDIDATE =
  "[data-tooltip], [title], button[aria-label], [role='button'][aria-label], a[aria-label], summary[aria-label], [role='tab'][aria-label], [role='menuitem'][aria-label]";

/** Text for an element's tooltip, or null when it should not get one. */
export function tooltipTextFor(el: Element): string | null {
  if (el.closest("[data-no-tooltip]")) return null;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return null;
  const explicit = el.getAttribute("data-tooltip");
  if (explicit?.trim()) return explicit.trim();
  const title = (el.getAttribute("title") ?? el.getAttribute(PARKED) ?? "").trim();
  if (title) return title;
  const label = el.getAttribute("aria-label")?.trim();
  if (!label) return null;
  // aria-label only earns a tooltip on controls with no visible text (icon-only).
  const visible = (el.textContent ?? "").replace(/\s+/g, "");
  return visible.length === 0 ? label : null;
}

function candidateFor(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  let el: Element | null = target.closest(CANDIDATE);
  while (el) {
    if (tooltipTextFor(el)) return el;
    el = el.parentElement?.closest(CANDIDATE) ?? null;
  }
  return null;
}

const NAMED = "data-tooltip-named";

function park(el: Element) {
  const t = el.getAttribute("title");
  if (t === null) return;
  el.setAttribute(PARKED, t);
  el.removeAttribute("title");
  // A control whose only name was its title keeps that name while the title is parked.
  if (
    t.trim() &&
    !el.hasAttribute("aria-label") &&
    !el.hasAttribute("aria-labelledby") &&
    (el.textContent ?? "").trim() === ""
  ) {
    el.setAttribute("aria-label", t);
    el.setAttribute(NAMED, "");
  }
}

function unpark(el: Element) {
  if (el.hasAttribute(NAMED)) {
    el.removeAttribute(NAMED);
    el.removeAttribute("aria-label");
  }
  const t = el.getAttribute(PARKED);
  if (t === null) return;
  el.removeAttribute(PARKED);
  if (!el.hasAttribute("title")) el.setAttribute("title", t);
}

type Shown = { el: Element; text: string };

export function TooltipHost() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; place: "below" | "above" } | null>(
    null,
  );
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const parked = useRef<Element | null>(null);
  const overTip = useRef(false);
  const lastHiddenAt = useRef(0);
  const visible = useRef(false);

  useEffect(() => {
    const clear = () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(hideTimer.current);
    };
    const hide = () => {
      clear();
      overTip.current = false;
      if (parked.current) {
        unpark(parked.current);
        parked.current = null;
      }
      if (visible.current) lastHiddenAt.current = Date.now();
      visible.current = false;
      setShown(null);
    };
    const schedule = (el: Element, delay: number) => {
      clear();
      if (parked.current && parked.current !== el) unpark(parked.current);
      park(el);
      parked.current = el;
      // Moving along a toolbar: drop the old tip now and show the next one quickly.
      const warm = visible.current || Date.now() - lastHiddenAt.current < WARM_WINDOW_MS;
      if (visible.current) {
        visible.current = false;
        setShown(null);
      }
      timer.current = window.setTimeout(
        () => {
          const text = tooltipTextFor(el);
          if (!text || !el.isConnected) return hide();
          setPos(null);
          visible.current = true;
          setShown({ el, text });
        },
        warm ? Math.min(delay, WARM_DELAY_MS) : delay,
      );
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = candidateFor(e.target);
      if (!el) return;
      if (parked.current === el) {
        window.clearTimeout(hideTimer.current);
        return;
      }
      schedule(el, HOVER_DELAY_MS);
    };
    const onOut = (e: PointerEvent) => {
      const cur = parked.current;
      if (!cur) return;
      const to = e.relatedTarget;
      if (to instanceof Node && (cur.contains(to) || tipRef.current?.contains(to))) return;
      // Hoverable: give the pointer a beat to reach the tooltip itself.
      window.clearTimeout(timer.current);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => {
        if (!overTip.current) hide();
      }, 100);
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = candidateFor(e.target);
      if (!el) return;
      // Keyboard focus only: a mouse click's focus must not pop a tooltip.
      let focusVisible = false;
      try {
        focusVisible = (e.target as Element).matches(":focus-visible");
      } catch {
        focusVisible = true;
      }
      if (!focusVisible) return;
      schedule(el, FOCUS_DELAY_MS);
    };
    const onFocusOut = () => hide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") hide();
    };
    const dismiss = () => hide();

    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("pointerout", onOut, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      hide();
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("pointerout", onOut, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, []);

  // Place after render so we can measure: below by default, flip above near the bottom, clamp to viewport.
  useEffect(() => {
    if (!shown) return;
    const tip = tipRef.current;
    if (!tip) return;
    const a = shown.el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let place: "below" | "above" = "below";
    let top = a.bottom + GAP;
    if (top + h > vh - MARGIN && a.top - GAP - h >= MARGIN) {
      place = "above";
      top = a.top - GAP - h;
    }
    top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN));
    const left = Math.max(MARGIN, Math.min(a.left + a.width / 2 - w / 2, vw - w - MARGIN));
    setPos({ left, top, place });
  }, [shown]);

  if (!shown || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      // Presentational: the control's own aria-label/title already names it, so
      // hiding this from the accessibility tree avoids double announcements.
      aria-hidden="true"
      className="dc-tooltip"
      data-place={pos?.place ?? "below"}
      data-ready={pos ? "true" : "false"}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
      onPointerEnter={() => {
        overTip.current = true;
        window.clearTimeout(hideTimer.current);
      }}
      onPointerLeave={() => {
        overTip.current = false;
        hideTimer.current = window.setTimeout(() => {
          if (parked.current) unpark(parked.current);
          parked.current = null;
          lastHiddenAt.current = Date.now();
          visible.current = false;
          setShown(null);
        }, 100);
      }}
    >
      {shown.text}
    </div>,
    document.body,
  );
}
