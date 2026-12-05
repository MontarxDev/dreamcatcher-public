/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HideUntilChapterSelect, ItemStatesEditor } from "@/components/bible/ChapterGateEditors";
import { useProjectStore } from "@/stores/projectStore";

const doc = (id: string, title: string, sortOrder: number) => ({ id, title, sortOrder, kind: "document", projectId: "p1", body: "" });

describe("chapter gate editors (extras 1 + 3)", () => {
  afterEach(cleanup);
  useProjectStore.setState({ documents: [doc("d1", "Arrival", 0), doc("d2", "The Reveal", 1)] as never, activeDocumentId: "d2" });

  it("Hide-until picks a reveal chapter and can go back to 'from the start'", () => {
    const onChange = vi.fn();
    render(<HideUntilChapterSelect value={undefined} entryLabel="Silas" onChange={onChange} />);
    const sel = screen.getByLabelText("Silas: hide from AI until") as HTMLSelectElement;
    expect(sel.value).toBe("");
    expect(screen.getByText("only from The Reveal on")).toBeTruthy();
    fireEvent.change(sel, { target: { value: "d2" } });
    expect(onChange).toHaveBeenLastCalledWith("d2");
    fireEvent.change(sel, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it("item tracker adds a 'lost' change from the open chapter", () => {
    const onChange = vi.fn();
    render(<ItemStatesEditor value={undefined} entryLabel="Dawnblade" onChange={onChange} />);
    fireEvent.click(screen.getByText("+ Track what happens to it"));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ fromDocumentId: "d2", state: "lost" })]);
  });
});
