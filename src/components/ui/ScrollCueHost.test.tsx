/** @vitest-environment happy-dom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScrollCueHost, scrollCue, updateScrollCue } from "@/components/ui/ScrollCueHost";

afterEach(cleanup);

function pane(scrollTop: number, clientHeight: number, scrollHeight: number, attrs: Record<string, string> = {}) {
  const el = document.createElement("div");
  el.style.overflowY = "auto";
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  Object.defineProperty(el, "clientHeight", { value: clientHeight });
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight });
  el.scrollTop = scrollTop;
  Object.defineProperty(el, "scrollTop", { value: scrollTop });
  document.body.appendChild(el);
  return el;
}

describe("scroll cues (tester: make it obvious a box scrolls)", () => {
  it("knows when there is more above / below", () => {
    expect(scrollCue({ scrollTop: 0, clientHeight: 100, scrollHeight: 300 })).toEqual({ above: false, below: true });
    expect(scrollCue({ scrollTop: 100, clientHeight: 100, scrollHeight: 300 })).toEqual({ above: true, below: true });
    expect(scrollCue({ scrollTop: 200, clientHeight: 100, scrollHeight: 300 })).toEqual({ above: true, below: false });
    expect(scrollCue({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 })).toEqual({ above: false, below: false });
  });

  it("marks a scrolling pane, never text fields, and keeps sticky headers crisp", () => {
    render(<ScrollCueHost />);
    const a = pane(50, 100, 400);
    updateScrollCue(a);
    expect(a.hasAttribute("data-dc-more-below")).toBe(true);
    expect(a.hasAttribute("data-dc-more-above")).toBe(true);
    const b = pane(50, 100, 400, { "data-dc-cue": "below" });
    updateScrollCue(b);
    expect(b.hasAttribute("data-dc-more-above")).toBe(false);
    const ta = document.createElement("textarea");
    document.body.appendChild(ta);
    updateScrollCue(ta);
    expect(ta.hasAttribute("data-dc-more-below")).toBe(false);
  });
});
