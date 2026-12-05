/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useProjectStore } from "@/stores/projectStore";

vi.mock("@/ai/canUseAi", () => ({
  AI_OFFLINE_HINT: "AI offline",
  aiOfflineHint: () => "AI offline",
  useCanUseAi: () => true,
}));

vi.mock("@/lib/editorRegistry", () => ({
  getRecentEditorText: () => "",
  getRecentEditorProseText: () => "",
}));

describe("AnalyzePanel empty AI context meter", () => {
  afterEach(() => {
    cleanup();
    useAnalyzeStore.getState().reset();
    useProjectStore.setState({
      activeProjectId: null,
      activeDocumentId: null,
      documents: [],
    } as never);
  });

  it("hides the ~0 words meter when emptyAiBanner is showing", () => {
    useProjectStore.setState({
      activeProjectId: "proj-1",
      activeDocumentId: "doc-a",
      documents: [
        {
          id: "doc-a",
          projectId: "proj-1",
          title: "Excluded chapter",
          kind: "document",
          body: "<p>Plenty of prose but excluded.</p>",
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
          excludeFromAi: true,
        },
      ],
    } as never);
    useAnalyzeStore.setState({ scope: "document" });

    render(<AnalyzePanel />);

    expect(screen.getByText("No chapters in AI context")).toBeTruthy();
    expect(screen.queryByText(/~0 words/)).toBeNull();
    expect(screen.queryByText(/0 chapter\(s\)/)).toBeNull();
    const start = screen.getByRole("button", { name: "Start" });
    expect(start).toHaveProperty("disabled", true);
  });

  it("shows the meter when chapters are eligible", () => {
    useProjectStore.setState({
      activeProjectId: "proj-1",
      activeDocumentId: "doc-a",
      documents: [
        {
          id: "doc-a",
          projectId: "proj-1",
          title: "Included chapter",
          kind: "document",
          body: "<p>One two three four five six seven eight nine ten.</p>",
          sortOrder: 0,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
          excludeFromAi: false,
        },
      ],
    } as never);
    useAnalyzeStore.setState({ scope: "document" });

    render(<AnalyzePanel />);

    expect(screen.queryByText("No chapters in AI context")).toBeNull();
    expect(screen.getByText(/words ·/)).toBeTruthy();
  });
});
