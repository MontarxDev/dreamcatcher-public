/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalmCount } from "@/components/shell/CalmCount";
import { EditorTopBar } from "@/components/shell/EditorTopBar";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CalmCount", () => {
  it("shows the first value immediately and later values only after a pause", () => {
    vi.useFakeTimers();
    const { rerender } = render(<CalmCount value={10} />);
    expect(screen.getByText("10")).toBeTruthy();
    rerender(<CalmCount value={11} />);
    expect(screen.queryByText("11")).toBeNull();
    expect(screen.getByText("10")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(599);
    });
    expect(screen.queryByText("11")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText("11")).toBeTruthy();
  });
});

describe("EditorTopBar save status fades between Saving and Saved", () => {
  it("labels Saving… without a per-keystroke spinner, then Saved", () => {
    useProjectStore.setState({
      projects: [],
      activeProjectId: "p",
      documents: [
        {
          id: "b",
          projectId: "p",
          title: "Beta",
          kind: "document",
          body: "",
          sortOrder: 0,
          createdAt: "",
          updatedAt: "",
        },
      ],
      activeDocumentId: "b",
      unsavedBodies: {},
      localRevisions: { b: 2 },
      savedRevisions: { b: 1 },
      savingCounts: {},
      liveWordCount: 4,
    } as never);
    useSettingsStore.setState({ showWordCount: true });
    const { rerender } = render(<EditorTopBar />);
    const saving = screen.getByTestId("save-status");
    expect(saving.textContent).toContain("Saving…");
    expect(saving.className).toContain("dc-status-fade");
    expect(saving.querySelector(".dc-thinking-spin")).toBeNull();
    useProjectStore.setState({ localRevisions: { b: 1 }, savedRevisions: { b: 1 } });
    rerender(<EditorTopBar />);
    expect(screen.getByTestId("save-status").textContent).toContain("Saved");
  });
});
