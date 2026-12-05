/** @vitest-environment happy-dom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FloatingLayer } from "@/components/ui/FloatingLayer";

function mockSize(width: number, height: number) {
  return vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-floating-layer")) {
        return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width, height, toJSON: () => ({}) } as DOMRect;
      }
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
    });
}

describe("FloatingLayer", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders in a portal on document.body so no container can clip it", () => {
    mockSize(300, 40);
    const { container } = render(
      <div style={{ overflow: "hidden" }}>
        <FloatingLayer anchor={() => ({ top: 100, bottom: 120, left: 600, right: 660 })}>
          <button type="button">Item</button>
        </FloatingLayer>
      </div>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    expect(layer).toBeTruthy();
    expect(container.contains(layer)).toBe(false);
    expect(layer.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(layer.parentElement?.parentElement).toBe(document.body);
    expect(layer.style.position).toBe("fixed");
  });

  it("flips above an anchor at the bottom edge and shifts in from the right edge", () => {
    mockSize(400, 200);
    render(
      <FloatingLayer anchor={() => ({ top: 770, bottom: 790, left: 1250, right: 1275 })}>
        <p>menu</p>
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    expect(layer.dataset.side).toBe("above");
    expect(parseFloat(layer.style.top) + 200).toBeLessThanOrEqual(800 - 8);
    expect(parseFloat(layer.style.left) + 400).toBeLessThanOrEqual(1280 - 8);
    expect(layer.style.visibility).not.toBe("hidden");
  });

  it("caps the height and scrolls inside when taller than the room on either side", () => {
    mockSize(400, 900);
    render(
      <FloatingLayer anchor={() => ({ top: 300, bottom: 320, left: 600, right: 660 })}>
        <p>tall</p>
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    const top = parseFloat(layer.style.top);
    const maxH = parseFloat(layer.style.maxHeight);
    expect(maxH).toBeGreaterThan(0);
    expect(top + maxH).toBeLessThanOrEqual(800 - 8);
    expect(layer.style.overflowY).toBe("auto");
  });

  it("repositions on window resize", async () => {
    mockSize(300, 40);
    let anchor = { top: 100, bottom: 120, left: 600, right: 660 };
    render(<FloatingLayer anchor={() => anchor}><p>m</p></FloatingLayer>);
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    expect(parseFloat(layer.style.top)).toBe(128);
    anchor = { top: 400, bottom: 420, left: 600, right: 660 };
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(parseFloat(layer.style.top)).toBe(428);
  });

  it("tells the owner when the anchor scrolls out of view", async () => {
    mockSize(300, 40);
    let visible = true;
    const onAnchorLost = vi.fn();
    render(
      <FloatingLayer
        anchor={() => (visible ? { top: 100, bottom: 120, left: 600, right: 660 } : null)}
        onAnchorLost={onAnchorLost}
      >
        <p>m</p>
      </FloatingLayer>,
    );
    visible = false;
    await act(async () => {
      document.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(onAnchorLost).toHaveBeenCalled();
  });

  it("scrolling inside the surface does not re-place it (keeps the user's scroll position)", async () => {
    mockSize(300, 40);
    const anchor = vi.fn(() => ({ top: 100, bottom: 120, left: 600, right: 660 }));
    render(<FloatingLayer anchor={anchor}><p>m</p></FloatingLayer>);
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    const calls = anchor.mock.calls.length;
    await act(async () => {
      layer.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(anchor.mock.calls.length).toBe(calls);
  });

  it("places a submenu to the left of an anchor against the right edge", () => {
    mockSize(200, 120);
    render(
      <FloatingLayer
        placement="beside"
        anchor={() => ({ top: 100, bottom: 132, left: 1100, right: 1240 })}
      >
        <button type="button">Continuity</button>
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    expect(layer.dataset.side).toBe("left");
    expect(parseFloat(layer.style.left) + 200).toBeLessThanOrEqual(1100);
    expect(parseFloat(layer.style.left)).toBeGreaterThanOrEqual(8);
  });

  it("flips a submenu up when the anchor is at the bottom", () => {
    mockSize(160, 140);
    render(
      <FloatingLayer
        placement="beside"
        anchor={() => ({ top: 740, bottom: 768, left: 400, right: 520 })}
      >
        <button type="button">Insert before</button>
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    const top = parseFloat(layer.style.top);
    expect(top).toBeLessThan(740);
    expect(top + 140).toBeLessThanOrEqual(800 - 8);
  });

  it("keeps the last item inside a viewport-tall scroller", () => {
    mockSize(280, 2000);
    render(
      <FloatingLayer anchor={() => ({ top: 40, bottom: 60, left: 100, right: 180 })}>
        {Array.from({ length: 40 }, (_, i) => (
          <button key={i} type="button">
            Item {i + 1}
          </button>
        ))}
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    expect(layer.style.overflowY).toBe("auto");
    const max = parseFloat(layer.style.maxHeight);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(800 - 8);
    expect(layer.contains(document.querySelector("button:last-of-type"))).toBe(true);
  });

  it("re-placing keeps the internal scroll offset", () => {
    mockSize(400, 900);
    let n = 0;
    const { rerender } = render(
      <FloatingLayer anchor={() => ({ top: 300, bottom: 320, left: 600, right: 660 })}>
        <p>{n}</p>
      </FloatingLayer>,
    );
    const layer = document.querySelector("[data-floating-layer]") as HTMLElement;
    let top = 0;
    Object.defineProperty(layer, "scrollTop", { configurable: true, get: () => top, set: (v) => { top = v; } });
    layer.scrollTop = 120;
    n += 1;
    // a re-render re-places; clearing the max-height must not lose the offset
    rerender(
      <FloatingLayer anchor={() => ({ top: 300, bottom: 320, left: 600, right: 660 })}>
        <p>{n}</p>
      </FloatingLayer>,
    );
    expect(layer.scrollTop).toBe(120);
  });
});
