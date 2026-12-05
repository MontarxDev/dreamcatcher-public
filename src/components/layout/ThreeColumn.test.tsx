/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThreeColumn } from "@/components/layout/ThreeColumn";
import { act } from "@testing-library/react";
import {
  LEFT_DOCK_MIN_WIDTH,
  RIGHT_DOCK_MIN_WIDTH,
} from "@/components/layout/ThreeColumn";
import { LEFT_WIDTH, RIGHT_WIDTH, useShellStore } from "@/stores/shellStore";

afterEach(cleanup);

function setup(over: Partial<React.ComponentProps<typeof ThreeColumn>> = {}) {
  const onL = vi.fn();
  const onR = vi.fn();
  render(
    <ThreeColumn
      left={<div>L</div>}
      center={<div>C</div>}
      right={<div>R</div>}
      leftWidth={240}
      rightWidth={320}
      focusMode={false}
      leftCollapsed={false}
      rightCollapsed={false}
      onLeftWidthChange={onL}
      onRightWidthChange={onR}
      onExpandLeft={() => {}}
      onExpandRight={() => {}}
      viewportWidth={1440}
      {...over}
    />,
  );
  return { onL, onR };
}

describe("ThreeColumn resizers", () => {
  it("expose slider semantics and distinct names for the two dividers", () => {
    setup();
    const left = screen.getByRole("separator", { name: "Resize chapter sidebar" });
    expect(left.getAttribute("aria-valuenow")).toBe("240");
    expect(left.getAttribute("aria-valuemin")).toBe(String(LEFT_WIDTH.min));
    expect(left.getAttribute("aria-valuemax")).toBe(String(LEFT_WIDTH.max));
    expect(screen.getByRole("separator", { name: "Resize history sidebar" })).toBeTruthy();
  });

  it("keyboard: arrows resize (Shift = bigger step), Home/End hit the limits, Enter/double-click reset", () => {
    const { onL, onR } = setup();
    const left = screen.getByRole("separator", { name: "Resize chapter sidebar" });
    fireEvent.keyDown(left, { key: "ArrowRight" });
    expect(onL).toHaveBeenLastCalledWith(256);
    fireEvent.keyDown(left, { key: "ArrowLeft", shiftKey: true });
    expect(onL).toHaveBeenLastCalledWith(192);
    fireEvent.keyDown(left, { key: "Home" });
    expect(onL).toHaveBeenLastCalledWith(LEFT_WIDTH.min);
    fireEvent.keyDown(left, { key: "End" });
    expect(onL).toHaveBeenLastCalledWith(LEFT_WIDTH.max);
    fireEvent.keyDown(left, { key: "Enter" });
    expect(onL).toHaveBeenLastCalledWith(LEFT_WIDTH.default);
    onL.mockClear();
    fireEvent.doubleClick(left);
    expect(onL).toHaveBeenLastCalledWith(LEFT_WIDTH.default);

    const right = screen.getByRole("separator", { name: "Resize history sidebar" });
    // ArrowRight moves the divider right => the right panel gets narrower.
    fireEvent.keyDown(right, { key: "ArrowRight" });
    expect(onR).toHaveBeenLastCalledWith(304);
    fireEvent.keyDown(right, { key: "ArrowLeft" });
    expect(onR).toHaveBeenLastCalledWith(336);
    fireEvent.doubleClick(right);
    expect(onR).toHaveBeenLastCalledWith(RIGHT_WIDTH.default);
  });

  it("dragging the left divider follows the pointer and never animates width", () => {
    const { onL } = setup();
    const left = screen.getByRole("separator", { name: "Resize chapter sidebar" });
    const aside = screen.getByTestId("left-sidebar-aside");
    expect(aside.className).not.toMatch(/transition-\[width/);
    expect(screen.getByTestId("left-sidebar-panel").className).toContain(
      "dc-sidebar-in-left",
    );
    fireEvent.pointerDown(left, { clientX: 240, pointerId: 1 });
    expect(aside.getAttribute("data-resizing")).toBe("true");
    fireEvent.pointerMove(left, { clientX: 290, pointerId: 1 });
    expect(onL).toHaveBeenLastCalledWith(290);
    fireEvent.pointerUp(left, { pointerId: 1 });
    expect(aside.hasAttribute("data-resizing")).toBe(false);
    expect(aside.className).not.toMatch(/transition-\[width/);
  });

  it("caps the sidebar at a share of the window so the writing column survives small windows", () => {
    setup({ leftWidth: 420 });
    expect(screen.getByTestId("left-sidebar-aside").style.maxWidth).toBe("34%");
  });

  it("collapsed sidebar is fully hidden and an expand tab is offered", () => {
    setup({ leftCollapsed: true });
    expect(screen.queryByRole("separator", { name: "Resize chapter sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show documents sidebar" })).toBeTruthy();
  });

  it("hidden sidebars are inert so Tab can't reach offscreen controls (QA r3)", () => {
    setup({ leftCollapsed: true, viewportWidth: 640 });
    expect(screen.getByTestId("left-sidebar-aside").hasAttribute("inert")).toBe(true);
    expect(screen.getByTestId("right-sidebar-aside").hasAttribute("inert")).toBe(true);
    cleanup();
    setup();
    expect(screen.getByTestId("left-sidebar-aside").hasAttribute("inert")).toBe(false);
  });
});

describe("shell store sidebar widths persist", () => {
  beforeEach(() => {
    localStorage.clear();
    useShellStore.setState({ leftWidth: LEFT_WIDTH.default, rightWidth: RIGHT_WIDTH.default });
  });

  it("writes only the two widths to localStorage, clamped and rounded", () => {
    useShellStore.getState().setLeftWidth(301.6);
    useShellStore.getState().setRightWidth(9999);
    useShellStore.getState().setOpenTool("more");
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.shell")!);
    expect(saved.state).toEqual({ leftWidth: 302, rightWidth: RIGHT_WIDTH.max });
  });

  it("restores saved widths on load and clamps corrupt values", async () => {
    localStorage.setItem(
      "dreamcatcher.shell",
      JSON.stringify({ state: { leftWidth: 333, rightWidth: 5 }, version: 0 }),
    );
    await useShellStore.persist.rehydrate();
    expect(useShellStore.getState().leftWidth).toBe(333);
    expect(useShellStore.getState().rightWidth).toBe(RIGHT_WIDTH.min);
    localStorage.setItem(
      "dreamcatcher.shell",
      JSON.stringify({ state: { leftWidth: "wide", rightWidth: null }, version: 0 }),
    );
    useShellStore.setState({ leftWidth: LEFT_WIDTH.default, rightWidth: RIGHT_WIDTH.default });
    await useShellStore.persist.rehydrate();
    expect(useShellStore.getState().leftWidth).toBe(LEFT_WIDTH.default);
    expect(useShellStore.getState().rightWidth).toBe(RIGHT_WIDTH.default);
  });

  it("does not persist overlay / tool state", () => {
    useShellStore.getState().setAboutOpen(true);
    useShellStore.getState().setLeftWidth(260);
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.shell")!);
    expect(Object.keys(saved.state).sort()).toEqual(["leftWidth", "rightWidth"]);
    useShellStore.getState().setAboutOpen(false);
  });
});

describe("narrow windows: side panels become overlay drawers (audit F02)", () => {
  it("below the dock width the right panel is hidden, offered as an edge tab, and opens as an overlay", () => {
    setup({ viewportWidth: RIGHT_DOCK_MIN_WIDTH - 1 });
    expect(screen.queryByRole("separator", { name: "Resize history sidebar" })).toBeNull();
    const right = screen.getByTestId("right-sidebar-aside");
    // The track snaps to 0. Width is not a class and is not transitioned.
    expect((right as HTMLElement).style.width).toBe("0px");
    expect(right.className).not.toMatch(/transition-\[width/);
    fireEvent.click(screen.getByRole("button", { name: "Show history sidebar" }));
    expect(right.className).toContain("absolute");
    expect((right as HTMLElement).style.width).not.toBe("0px");
    // Esc inside the drawer closes it without touching the stored collapsed flag.
    fireEvent.keyDown(right, { key: "Escape" });
    expect((right as HTMLElement).style.width).toBe("0px");
  });

  it("clicking the manuscript closes an open drawer", () => {
    setup({ viewportWidth: 900 });
    fireEvent.click(screen.getByRole("button", { name: "Show history sidebar" }));
    const right = screen.getByTestId("right-sidebar-aside");
    expect(right.className).toContain("absolute");
    fireEvent.pointerDown(screen.getByTestId("manuscript-main"));
    expect((right as HTMLElement).style.width).toBe("0px");
    expect(right.className).not.toMatch(/transition-\[width/);
  });

  it("the left panel stays docked at 900px but drawers below its own threshold", () => {
    setup({ viewportWidth: 900 });
    expect(screen.getByRole("separator", { name: "Resize chapter sidebar" })).toBeTruthy();
    cleanup();
    setup({ viewportWidth: LEFT_DOCK_MIN_WIDTH - 1 });
    expect(screen.queryByRole("separator", { name: "Resize chapter sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show documents sidebar" })).toBeTruthy();
  });

  it("something landing in History dots the edge tab instead of covering the page", () => {
    setup({ viewportWidth: 900 });
    expect(screen.queryByTestId("expand-tab-unread")).toBeNull();
    act(() => useShellStore.getState().setRightSidebarCollapsed(false));
    expect(screen.getByTestId("expand-tab-unread")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show history sidebar" }));
    expect(screen.queryByTestId("expand-tab-unread")).toBeNull();
  });

  it("an explicit request for the panel opens the drawer", () => {
    setup({ viewportWidth: 900 });
    act(() => useShellStore.getState().openRightSidebar());
    expect(screen.getByTestId("right-sidebar-aside").className).toContain("absolute");
  });

  it("the centre is the <main> landmark and both side regions are named", () => {
    setup();
    expect(screen.getByRole("main", { name: "Manuscript" })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Chapters" })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "History and chat" })).toBeTruthy();
  });
});
