/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { afterEach, describe, expect, it } from "vitest";
import { EditorTopBar } from "@/components/shell/EditorTopBar";
import { useProjectStore } from "@/stores/projectStore";

const doc = (id: string, title: string) => ({
  id,
  projectId: "p",
  title,
  kind: "document",
  body: "",
  sortOrder: 0,
  createdAt: "",
  updatedAt: "",
});

function state(patch: Record<string, unknown>) {
  useProjectStore.setState({
    projects: [],
    activeProjectId: "p",
    documents: [doc("a", "Alpha"), doc("b", "Beta")],
    activeDocumentId: "b",
    unsavedBodies: {},
    localRevisions: {},
    savedRevisions: {},
    savingCounts: {},
    ...patch,
  });
}

afterEach(cleanup);

describe("EditorTopBar save status is the open chapter's (M7)", () => {
  it("shows Saved for the open chapter and flags another chapter's failed save", () => {
    state({ unsavedBodies: { a: "<p>kept</p>" } });
    render(<EditorTopBar />);
    expect(screen.getByText("Saved")).toBeTruthy();
    const hint = screen.getByText("Other chapter not saved");
    expect(hint.getAttribute("title")).toContain("Alpha");
  });

  it("shows Saving… while the open chapter has unconfirmed edits", () => {
    state({ localRevisions: { b: 3 }, savedRevisions: { b: 2 } });
    render(<EditorTopBar />);
    expect(screen.getByText("Saving…")).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("shows Not saved with the reason and Retry, and does not claim Saved", () => {
    state({
      unsavedBodies: { b: "<p>kept</p>" },
      saveErrors: { b: "disk full" },
    });
    render(<EditorTopBar />);
    expect(screen.getByText("Not saved")).toBeTruthy();
    expect(screen.getByText("disk full")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(screen.queryByText("Saved just now")).toBeNull();
    expect(screen.queryByText("Other chapter not saved")).toBeNull();
  });

  it("says Saved 2 min ago from the last confirmed save", () => {
    state({
      lastSavedAt: { b: Date.now() - 2 * 60_000 - 5_000 },
    });
    render(<EditorTopBar />);
    expect(screen.getByText("Saved 2 min ago")).toBeTruthy();
  });

  it("Retry sends the kept chapter text", () => {
    const persistDocumentBody = vi.fn(async () => false);
    state({
      unsavedBodies: { b: "<p>kept</p>" },
      saveErrors: { b: "disk full" },
      persistDocumentBody,
    });
    render(<EditorTopBar />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(persistDocumentBody).toHaveBeenCalledWith("b", "<p>kept</p>");
  });
});
