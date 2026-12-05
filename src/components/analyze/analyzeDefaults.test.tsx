/** @vitest-environment happy-dom */
/** Journey rec #8: Analyze defaults to Bible (+ its writing style); Canvas/Draft/World Map are opt-in. */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/canUseAi", () => ({
  AI_OFFLINE_HINT: "AI offline",
  aiOfflineHint: () => "AI offline",
  useCanUseAi: () => true,
}));
vi.mock("@/lib/editorRegistry", () => ({
  getRecentEditorText: () => "",
  getRecentEditorProseText: () => "",
}));

import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { useAnalyzeStore } from "@/stores/analyzeStore";

afterEach(() => {
  cleanup();
  useAnalyzeStore.getState().reset();
});

const checked = (name: string) => (screen.getByLabelText(name) as HTMLInputElement).checked;

describe("Analyze surfaces default", () => {
  it("opens with Story Bible + Writing style ticked, Canvas / Draft / World Map off", () => {
    useAnalyzeStore.getState().openPanel({ scope: "project", depth: "quick" });
    render(<AnalyzePanel />);
    expect(checked("Story Bible")).toBe(true);
    expect(checked("Writing style")).toBe(true);
    expect(checked("Canvas")).toBe(false);
    expect(checked("Draft")).toBe(false);
    expect(checked("World Map")).toBe(false);
  });

  it("deep depth defaults the same way", () => {
    useAnalyzeStore.getState().openPanel({ scope: "project", depth: "deep" });
    expect(useAnalyzeStore.getState().surfaces).toEqual({
      bible: true, style: true, canvas: false, draft: false, worldMap: false,
    });
  });

  it("the extra surfaces stay one click away", () => {
    useAnalyzeStore.getState().openPanel({ scope: "project" });
    useAnalyzeStore.getState().setSurfaces({ canvas: true });
    expect(useAnalyzeStore.getState().surfaces.canvas).toBe(true);
  });

  it("the panel intro says what runs by default", () => {
    useAnalyzeStore.getState().openPanel({ scope: "project" });
    render(<AnalyzePanel />);
    expect(document.body.textContent).toMatch(/Story Bible and writing style by default/i);
  });
});
