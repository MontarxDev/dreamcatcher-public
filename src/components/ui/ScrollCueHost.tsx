import { useEffect } from "react";

/**
 * One app-wide "there is more here" cue for anything that scrolls: when a pane
 * has more content below (or above) it gets `data-dc-more-below` /
 * `data-dc-more-above`, and CSS softly fades that edge (index.css). Together
 * with the always-visible scrollbars this tells older eyes a box scrolls
 * without big arrows.
 *
 * Delegated (like TooltipHost): updated when the pointer enters a pane, when
 * it scrolls and on resize — no per-component wiring. Skips the manuscript
 * editor and text fields (never fade text being typed), anything under
 * `[data-no-scroll-cue]`, and only cues the bottom for `data-dc-cue="below"`
 * panes (a sticky header at the top must stay crisp).
 */
const ABOVE = "data-dc-more-above";
const BELOW = "data-dc-more-below";
const SLACK = 4;

export function scrollCue(el: { scrollTop: number; clientHeight: number; scrollHeight: number }): {
  above: boolean;
  below: boolean;
} {
  if (el.scrollHeight <= el.clientHeight + SLACK) return { above: false, below: false };
  return {
    above: el.scrollTop > SLACK,
    below: el.scrollTop + el.clientHeight < el.scrollHeight - SLACK,
  };
}

function eligible(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable) return false;
  if (el.closest("[data-no-scroll-cue]")) return false;
  if (el.querySelector(":scope .ProseMirror")) return false;
  const oy = getComputedStyle(el).overflowY;
  return oy === "auto" || oy === "scroll";
}

export function updateScrollCue(el: Element): void {
  if (!eligible(el)) return;
  const { above, below } = scrollCue(el);
  const belowOnly = el.getAttribute("data-dc-cue") === "below";
  el.toggleAttribute(ABOVE, above && !belowOnly);
  el.toggleAttribute(BELOW, below);
}

export function ScrollCueHost() {
  useEffect(() => {
    const onScroll = (e: Event) => {
      if (e.target instanceof Element) updateScrollCue(e.target);
    };
    const onOver = (e: PointerEvent) => {
      let el = e.target instanceof Element ? e.target : null;
      for (let depth = 0; el && depth < 12; depth++, el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + SLACK) updateScrollCue(el);
      }
    };
    const onResize = () => {
      document.querySelectorAll(`[${ABOVE}], [${BELOW}]`).forEach(updateScrollCue);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("pointerover", onOver, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("pointerover", onOver, { capture: true });
      window.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
