/** @vitest-environment happy-dom */
import { act, cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_RUN_SLIDES as TUTORIAL_SLIDES, FirstRunTutorialModal } from "./FirstRunTutorialModal";
import { useShellStore } from "@/stores/shellStore";
import { useSettingsStore } from "@/stores/settingsStore";

describe("FirstRunTutorialModal", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    useSettingsStore.setState({ tutorialCompleted: false, tutorialIntroSeen: true });
    useShellStore.setState({ tutorialOpen: true });
  });

  it("first run: logo intro alone, then the dedication, then the tutorial (shown once)", () => {
    vi.useFakeTimers();
    useSettingsStore.setState({ tutorialIntroSeen: false });
    render(<FirstRunTutorialModal />);
    const intro = screen.getByTestId("tutorial-intro");
    expect(intro.getAttribute("data-phase")).toBe("logo");
    expect(screen.getByRole("img", { name: /dreamcatcher being woven/i })).toBeTruthy();
    expect(screen.queryByText(/Dedicated to my father/)).toBeNull();
    expect(screen.queryByText(/welcome to dreamcatcher/i)).toBeNull();
    act(() => vi.advanceTimersByTime(3400));
    expect(screen.getByTestId("tutorial-intro").getAttribute("data-phase")).toBe("dedication");
    expect(screen.getByText(/Dedicated to my father, David Davis\./)).toBeTruthy();
    act(() => vi.advanceTimersByTime(3800));
    expect(screen.queryByTestId("tutorial-intro")).toBeNull();
    expect(screen.getAllByText(/welcome to dreamcatcher/i).length).toBeGreaterThan(0);
    expect(useSettingsStore.getState().tutorialIntroSeen).toBe(true);
    vi.useRealTimers();
  });

  it("Skip intro goes straight to the tutorial", () => {
    useSettingsStore.setState({ tutorialIntroSeen: false });
    render(<FirstRunTutorialModal />);
    fireEvent.click(screen.getByRole("button", { name: /skip intro/i }));
    expect(screen.queryByTestId("tutorial-intro")).toBeNull();
    expect(screen.getAllByText(/welcome to dreamcatcher/i).length).toBeGreaterThan(0);
  });

  it("'Show me the rules' opens on the selection step with the limits", () => {
    useSettingsStore.setState({ tutorialIntroSeen: false, tutorialCompleted: true });
    useShellStore.getState().openTutorialAt("selection-hero");
    render(<FirstRunTutorialModal />);
    expect(screen.queryByTestId("tutorial-intro")).toBeNull();
    expect(screen.getByTestId("tutorial-selection-rules").textContent).toMatch(/1,500 words/);
    expect(screen.getByTestId("tutorial-selection-rules").textContent).toMatch(/85%/);
  });

  it("Skip marks tutorialCompleted and closes", () => {
    render(<FirstRunTutorialModal />);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });

  it("Next advances slides; Finish on last completes", () => {
    render(<FirstRunTutorialModal />);
    for (let i = 0; i < TUTORIAL_SLIDES.length - 1; i++) {
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
    }
    fireEvent.click(screen.getByRole("button", { name: /start writing|finish/i }));
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });

  it("hero slide exposes real selection tool labels", () => {
    useShellStore.setState({ tutorialOpen: true });
    render(<FirstRunTutorialModal />);
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
    }
    expect(screen.getByText("Comment")).toBeTruthy();
    expect(screen.getByText("Rewrite")).toBeTruthy();
    expect(screen.getByText("Expand")).toBeTruthy();
    expect(screen.getByText("Describe")).toBeTruthy();
  });

  it("announces slide progress and fills the meter as you move", () => {
    render(<FirstRunTutorialModal />);
    const status = screen.getByRole("status");
    const meter = screen.getByRole("progressbar", { name: /tutorial progress/i });
    expect(status.textContent).toMatch(/Slide 1 of 7/);
    expect(status.getAttribute("aria-label")).toMatch(/Slide 1 of 7: Welcome to DreamCatcher/);
    expect(meter.getAttribute("aria-valuenow")).toBe("1");
    expect(meter.getAttribute("aria-valuemax")).toBe("7");
    expect(meter.getAttribute("aria-valuetext")).toMatch(/Slide 1 of 7/);
    fireEvent.click(screen.getByRole("button", { name: /^next$/i }));
    expect(status.textContent).toMatch(/Slide 2 of 7/);
    expect(status.getAttribute("aria-label")).toMatch(/Set up AI/);
    expect(meter.getAttribute("aria-valuenow")).toBe("2");
    expect(meter.getAttribute("aria-valuetext")).toMatch(/Set up AI/);
  });

  it("moves with the keyboard and keeps focus on the primary action", () => {
    render(<FirstRunTutorialModal />);
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(screen.getByTestId("tutorial-ai-setup")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    expect(screen.queryByTestId("tutorial-ai-setup")).toBeNull();
    fireEvent.keyDown(dialog, { key: "End" });
    expect(screen.getByRole("button", { name: /start writing/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^next$/i })).toBeNull();
    fireEvent.keyDown(dialog, { key: "Home" });
    const next = screen.getByRole("button", { name: /^next$/i });
    next.focus();
    for (let i = 0; i < TUTORIAL_SLIDES.length - 1; i++) {
      fireEvent.click(screen.getByRole("button", { name: /^next$/i }));
    }
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /start writing/i }));
  });

  it("arrow keys from a progress tab move selection and focus", () => {
    render(<FirstRunTutorialModal />);
    const first = screen.getByRole("tab", { name: /slide 1 of 7/i });
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(first.getAttribute("tabindex")).toBe("0");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = screen.getByRole("tab", { name: /slide 2 of 7/i });
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(second);
    expect(screen.getByTestId("tutorial-ai-setup")).toBeTruthy();
  });

  it("slides sideways with the shared swap and shows art plus a finale", () => {
    render(<FirstRunTutorialModal />);
    for (let i = 0; i < TUTORIAL_SLIDES.length; i++) {
      const stage = document.querySelector("[data-slide]");
      expect(stage?.getAttribute("data-slide")).toBe(TUTORIAL_SLIDES[i].id);
      expect(stage?.querySelector("[data-art]")?.getAttribute("data-art")).toBe(
        TUTORIAL_SLIDES[i].id,
      );
      const swap = stage?.querySelector("[data-swap-key]") as HTMLElement | null;
      expect(swap?.getAttribute("data-swap-key")).toBe(TUTORIAL_SLIDES[i].id);
      if (i === 1) expect(swap?.style.getPropertyValue("--dc-swap-x")).toBe("16px");
      if (i < TUTORIAL_SLIDES.length - 1) {
        fireEvent.click(screen.getByRole("button", { name: /^next$/i }));
      }
    }
    expect(document.querySelector("[data-celebrate='ready']")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^back$/i }));
    const swap = document.querySelector("[data-swap-key]") as HTMLElement;
    expect(swap.style.getPropertyValue("--dc-swap-x")).toBe("-16px");
  });
});
