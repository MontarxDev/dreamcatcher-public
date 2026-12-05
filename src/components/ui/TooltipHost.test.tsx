/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipHost, tooltipTextFor } from "@/components/ui/TooltipHost";

function over(el: Element) {
  fireEvent.pointerOver(el, { pointerType: "mouse" });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mount() {
  return render(
    <>
      <button type="button" aria-label="Open settings">
        <svg />
      </button>
      <button type="button" aria-label="Save">
        Save
      </button>
      <button type="button" title="Hide documents sidebar" aria-label="Hide documents sidebar">
        <svg />
      </button>
      <button type="button" title="Only a title">
        <svg />
      </button>
      <button type="button" data-no-tooltip aria-label="Quiet">
        <svg />
      </button>
      <input aria-label="Search" title="field title" />
      <TooltipHost />
    </>,
  );
}

describe("tooltipTextFor", () => {
  it("icon-only aria-label buttons get a tooltip; text buttons and inputs do not", () => {
    mount();
    expect(tooltipTextFor(screen.getByRole("button", { name: "Open settings" }))).toBe(
      "Open settings",
    );
    expect(tooltipTextFor(screen.getByRole("button", { name: "Save" }))).toBeNull();
    expect(tooltipTextFor(screen.getByRole("button", { name: "Quiet" }))).toBeNull();
    expect(tooltipTextFor(screen.getByLabelText("Search"))).toBeNull();
  });
});

describe("TooltipHost", () => {
  it("shows after a delay on hover, as a themed role=tooltip, and hides on leave", () => {
    mount();
    const btn = screen.getByRole("button", { name: "Open settings" });
    over(btn);
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("Open settings");
    fireEvent.pointerOut(btn, { pointerType: "mouse", relatedTarget: document.body });
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  });

  it("is hidden from assistive tech (the control's own name is the announcement)", () => {
    mount();
    over(screen.getByRole("button", { name: "Open settings" }));
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip", { hidden: true }).getAttribute("aria-hidden")).toBe("true");
  });

  it("ignores touch pointers", () => {
    mount();
    fireEvent.pointerOver(screen.getByRole("button", { name: "Open settings" }), {
      pointerType: "touch",
    });
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  });

  it("keyboard focus shows it sooner; Esc dismisses it without moving focus", () => {
    mount();
    const btn = screen.getByRole("button", { name: "Open settings" });
    btn.focus();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByRole("tooltip", { hidden: true })).toBeTruthy();
    fireEvent.keyDown(btn, { key: "Escape" });
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it("parks the native title while hovered (no double tooltip) and restores it", () => {
    mount();
    const btn = screen.getByRole("button", { name: "Hide documents sidebar" });
    over(btn);
    expect(btn.hasAttribute("title")).toBe(false);
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe(
      "Hide documents sidebar",
    );
    fireEvent.pointerOut(btn, { pointerType: "mouse", relatedTarget: document.body });
    act(() => void vi.advanceTimersByTime(200));
    expect(btn.getAttribute("title")).toBe("Hide documents sidebar");
  });

  it("a title-only control keeps an accessible name while its title is parked", () => {
    mount();
    const btn = screen.getByTitle("Only a title");
    over(btn);
    expect(btn.getAttribute("aria-label")).toBe("Only a title");
    fireEvent.pointerOut(btn, { pointerType: "mouse", relatedTarget: document.body });
    act(() => void vi.advanceTimersByTime(200));
    expect(btn.hasAttribute("aria-label")).toBe(false);
    expect(btn.getAttribute("title")).toBe("Only a title");
  });

  it("the next tooltip appears quickly while scanning a toolbar", () => {
    mount();
    const a = screen.getByRole("button", { name: "Open settings" });
    const b = screen.getByRole("button", { name: "Hide documents sidebar" });
    over(a);
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.pointerOut(a, { pointerType: "mouse", relatedTarget: b });
    over(b);
    act(() => void vi.advanceTimersByTime(130));
    expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe(
      "Hide documents sidebar",
    );
  });

  it("is hoverable: moving onto the tooltip keeps it", () => {
    mount();
    const btn = screen.getByRole("button", { name: "Open settings" });
    over(btn);
    act(() => void vi.advanceTimersByTime(500));
    const tip = screen.getByRole("tooltip", { hidden: true });
    fireEvent.pointerOut(btn, { pointerType: "mouse", relatedTarget: tip });
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByRole("tooltip", { hidden: true })).toBeTruthy();
  });

  it("fades with the shared motion tokens and stands still under reduced motion", () => {
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../index.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.dc-tooltip\[data-ready="true"\][\s\S]*?animation:\s*dc-tooltip-in\s+var\(--dc-motion-fast[\s\S]*?var\(--dc-ease-enter/,
    );
    const reduced = css.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.dc-tooltip\[data-ready="true"\]\s*\{[^}]*animation:\s*none/,
    );
    expect(reduced).toBeTruthy();
  });
});
