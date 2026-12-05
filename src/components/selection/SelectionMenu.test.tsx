/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectionMenu } from "@/components/selection/SelectionMenu";

describe("SelectionMenu progressive disclosure", () => {
  afterEach(() => {
    cleanup();
  });

  it("sentence mode shows primary tools and hides Continuity until More", () => {
    render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", top: 100, left: 100 }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /rewrite/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^continuity$/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /more/i }));
    expect(screen.getByRole("button", { name: /continuity/i })).toBeTruthy();
  });

  it("word mode keeps a short primary row", () => {
    render(
      <SelectionMenu
        state={{ text: "dragon", top: 100, left: 100 }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /related words/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^rewrite$/i })).toBeNull();
  });
});

describe("SelectionMenu edges + keyboard", () => {
  afterEach(() => {
    cleanup();
  });
  const anchor = () => ({ top: 100, bottom: 120, left: 600, right: 660 });

  it("renders in a portal on document.body (no editor container can clip it)", () => {
    const { container } = render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", getAnchor: anchor }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    const bar = screen.getByRole("toolbar");
    expect(container.contains(bar)).toBe(false);
    expect(bar.closest("[data-floating-layer]")).toBeTruthy();
  });

  it("keyboard open focuses the first tool; arrows, Home and End move and wrap", () => {
    render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", getAnchor: anchor, focusFirst: true }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    const bar = screen.getByRole("toolbar");
    const buttons = () => Array.from(bar.querySelectorAll("button"));
    expect(document.activeElement).toBe(buttons()[0]);
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(document.activeElement).toBe(buttons()[1]);
    fireEvent.keyDown(bar, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(buttons()[0]);
    fireEvent.keyDown(bar, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(buttons()[buttons().length - 1]);
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    expect(document.activeElement).toBe(buttons()[0]);
    fireEvent.keyDown(bar, { key: "End" });
    expect(document.activeElement).toBe(buttons()[buttons().length - 1]);
    fireEvent.keyDown(bar, { key: "Home" });
    expect(document.activeElement).toBe(buttons()[0]);
    fireEvent.keyDown(bar, { key: "ArrowDown" });
    expect(document.activeElement).toBe(buttons()[1]);
    fireEvent.keyDown(bar, { key: "ArrowUp" });
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it("Enter activates the focused item", () => {
    const onAction = vi.fn();
    render(
      <SelectionMenu
        state={{ text: "dragon", getAnchor: anchor, focusFirst: true }}
        onAction={onAction}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.keyDown(screen.getByRole("toolbar"), { key: "Enter" });
    expect(onAction).toHaveBeenCalledWith("comment", "dragon");
  });

  it("More opens a side submenu outside the toolbar so the bar cannot clip it", () => {
    render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", getAnchor: anchor }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /more/i }));
    const item = screen.getByRole("button", { name: /^continuity$/i });
    const sub = item.closest("[data-submenu='selection-more']");
    const bar = screen.getByRole("toolbar");
    expect(sub).toBeTruthy();
    expect(bar.contains(item)).toBe(false);
    expect(sub?.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(sub?.parentElement?.parentElement).toBe(document.body);
  });

  it("the More submenu flips left against the right edge and up at the bottom", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.submenu === "selection-more") {
        return { x: 0, y: 0, top: 0, left: 0, right: 180, bottom: 160, width: 180, height: 160, toJSON() { return {}; } } as DOMRect;
      }
      if (this.getAttribute("aria-haspopup") === "menu") {
        return { x: 1200, y: 740, top: 740, left: 1200, right: 1264, bottom: 768, width: 64, height: 28, toJSON() { return {}; } } as DOMRect;
      }
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() { return {}; } } as DOMRect;
    });
    render(
      <SelectionMenu
        state={{ text: "A longer sentence of words.", getAnchor: anchor }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /more/i }));
    const sub = document.querySelector("[data-submenu='selection-more']") as HTMLElement;
    try {
      expect(sub.dataset.side).toBe("left");
      expect(parseFloat(sub.style.left) + 180).toBeLessThanOrEqual(1200);
      expect(parseFloat(sub.style.top)).toBeLessThan(740);
      expect(parseFloat(sub.style.top) + 160).toBeLessThanOrEqual(800 - 8);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("a submenu click does not bubble to the workspace", () => {
    const outer = vi.fn();
    const onAction = vi.fn();
    render(
      <div onClick={outer}>
        <SelectionMenu
          state={{ text: "A longer sentence of words.", getAnchor: anchor }}
          onAction={onAction}
          onDismiss={vi.fn()}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /more/i }));
    fireEvent.click(screen.getByRole("button", { name: /^continuity$/i }));
    expect(onAction).toHaveBeenCalledWith("continuity", "A longer sentence of words.");
    expect(outer).not.toHaveBeenCalled();
  });

  it("Escape closes and hands focus back to the editor", () => {
    const onDismiss = vi.fn();
    const onReturnFocus = vi.fn();
    render(
      <SelectionMenu
        state={{ text: "dragon", getAnchor: anchor, focusFirst: true }}
        onAction={vi.fn()}
        onDismiss={onDismiss}
        onReturnFocus={onReturnFocus}
      />,
    );
    fireEvent.keyDown(screen.getByRole("toolbar"), { key: "Escape" });
    expect(onDismiss).toHaveBeenCalled();
    expect(onReturnFocus).toHaveBeenCalled();
  });

  it("a tool click does not bubble to the workspace (whose click closes the tool it opens)", () => {
    const outer = vi.fn();
    const onAction = vi.fn();
    render(
      <div onClick={outer}>
        <SelectionMenu
          state={{ text: "A longer sentence of words.", getAnchor: anchor }}
          onAction={onAction}
          onDismiss={vi.fn()}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /quick edit/i }));
    expect(onAction).toHaveBeenCalledWith("quickEdit", "A longer sentence of words.");
    expect(outer).not.toHaveBeenCalled();
  });
});
