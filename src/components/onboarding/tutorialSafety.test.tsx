/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_RUN_SLIDES, FirstRunTutorialModal } from "./FirstRunTutorialModal";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

const here = dirname(fileURLToPath(import.meta.url));
const slidesSrc = readFileSync(join(here, "tutorialSlides.tsx"), "utf8");
const appSrc = readFileSync(join(here, "../../App.tsx"), "utf8");

describe("tutorialSlides dead-control safety (static)", () => {
  it("does not import AI modules, project store, or createProject", () => {
    expect(slidesSrc).not.toMatch(/from\s+["']@\/ai\b/);
    expect(slidesSrc).not.toMatch(/from\s+["']@\/stores\//);
    expect(slidesSrc).not.toMatch(/createProject/);
    expect(slidesSrc).not.toMatch(/useProjectStore|useAi|runRewrite|startRewrite/);
    expect(slidesSrc).not.toMatch(/from\s+["']@\/domain\//);
  });

  it("every <button> in mock slides declares type=\"button\"", () => {
    const buttons = slidesSrc.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const tag of buttons) {
      expect(tag).toMatch(/\btype=["']button["']/);
    }
  });

  it("hero tool labels are not interactive buttons", () => {
    // Selection tools must be inert presentation (spans), not clickable AI triggers.
    expect(slidesSrc).toMatch(/HERO_TOOL_LABELS/);
    expect(slidesSrc).toMatch(/className=\{[\s\S]*dc-tutorial-tool/);
    const heroSection = slidesSrc.slice(
      slidesSrc.indexOf("function SelectionHeroScene"),
      slidesSrc.indexOf("function BibleContinuityScene"),
    );
    expect(heroSection).not.toMatch(/<button\b/);
  });
});

describe("App nests ErrorBoundary around FirstRunTutorialModal", () => {
  it("wraps FirstRunTutorialModal in ErrorBoundary (in addition to outer)", () => {
    expect(appSrc).toMatch(/import\s+\{\s*ErrorBoundary\s*\}\s+from/);
    // Nested wrap: ErrorBoundary … FirstRunTutorialModal … /ErrorBoundary
    expect(appSrc).toMatch(
      /<ErrorBoundary>\s*<FirstRunTutorialModal\s*\/>\s*<\/ErrorBoundary>/,
    );
  });
});

describe("FirstRunTutorialModal Skip/Finish do not create projects", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    useSettingsStore.setState({ tutorialCompleted: false, tutorialIntroSeen: true });
    useShellStore.setState({ tutorialOpen: true });
  });

  it("Skip does not call createProject", () => {
    const createProject = vi.fn(async () => ({
      id: "p1",
      name: "Should not create",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
    useProjectStore.setState({ createProject } as never);

    render(<FirstRunTutorialModal />);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));

    expect(createProject).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });

  it("Finish (Start writing) does not call createProject", () => {
    const createProject = vi.fn(async () => ({
      id: "p1",
      name: "Should not create",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
    useProjectStore.setState({ createProject } as never);

    render(<FirstRunTutorialModal />);
    for (let i = 0; i < FIRST_RUN_SLIDES.length - 1; i++) {
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
    }
    fireEvent.click(screen.getByRole("button", { name: /start writing|finish/i }));

    expect(createProject).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });

  it("mock New project control does not call createProject", () => {
    const createProject = vi.fn(async () => ({
      id: "p1",
      name: "Should not create",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
    useProjectStore.setState({ createProject } as never);

    render(<FirstRunTutorialModal />);
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.click(screen.getByRole("button", { name: /next/i })); // library slide
    // Mock chrome is aria-hidden; still assert the inert button cannot create projects.
    const mockNew = screen.getByRole("button", {
      name: /new project/i,
      hidden: true,
    });
    fireEvent.click(mockNew);

    expect(createProject).not.toHaveBeenCalled();
    expect(useShellStore.getState().tutorialOpen).toBe(true);
  });
});
