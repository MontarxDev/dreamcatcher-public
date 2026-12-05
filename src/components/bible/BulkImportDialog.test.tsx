/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BulkImportDialog } from "@/components/bible/BulkImportDialog";
import { NOTHING_FILLED_MESSAGE } from "@/domain/bibleImport/aiFill";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";

const ollamaChat = vi.hoisted(() => vi.fn());
vi.mock("@/ai/ollama", () => ({ ollamaChat }));

const MARKDOWN = `# Characters

## Mira Voss
Role: Protagonist
Personality: Dry and watchful

## Tomas Reed
Role: Mentor

## Nell Quinn
Role: Supporting

## Ivo Marsh
Role: Antagonist

# Places

## Old Harbor
Notes: Fog every morning

## Glass Market
Notes: Sells broken clocks

## North Pier
Notes: Creaks

# Items

## Lantern of Glass
Kind: artifact

## Salt Knife
Kind: weapon

# Lore

## The Pact
Summary: A promise the harbor keeps

## First Tide
Summary: The night the docks burned

## Second Tide
Summary: The morning the bells rang
`;

beforeEach(() => {
  useBibleStore.setState({
    data: emptyStoryBibleData(),
    undoStack: [],
    projectId: "p-import",
  });
});

describe("BulkImportDialog", () => {
  it("previews twelve entries and imports them as one undo", async () => {
    render(<BulkImportDialog open onClose={() => {}} />);
    const input = screen.getByLabelText("Choose files");
    const file = new File([MARKDOWN], "cast.md", { type: "text/markdown" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText("Mira Voss")).toBeTruthy();
    expect(screen.getAllByRole("checkbox").length).toBe(12);
    expect(screen.getAllByText("character").length).toBe(4);
    expect(screen.getAllByText("place").length).toBe(3);
    expect(screen.getAllByText("item").length).toBe(2);
    expect(screen.getAllByText("lore").length).toBe(3);

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => {
      expect(useBibleStore.getState().data.characters.map((c) => c.name)).toEqual([
        "Mira Voss",
        "Tomas Reed",
        "Nell Quinn",
        "Ivo Marsh",
      ]);
    });
    expect(useBibleStore.getState().data.world.locations).toHaveLength(3);
    expect(useBibleStore.getState().data.items).toHaveLength(2);
    expect(useBibleStore.getState().data.lore).toHaveLength(3);
    expect(useBibleStore.getState().undoStack).toHaveLength(1);

    expect(useBibleStore.getState().undoBible()).toBe("Import Story Bible entries");
    expect(useBibleStore.getState().data.characters).toHaveLength(0);
    expect(useBibleStore.getState().data.world.locations).toHaveLength(0);
    expect(useBibleStore.getState().data.items).toHaveLength(0);
    expect(useBibleStore.getState().data.lore).toHaveLength(0);
  });
});

const PELL = "# Pell Venn\n\nNotes: Mara's older brother in the harbor house.\n";

describe("local fill in the preview", () => {
  beforeEach(() => {
    cleanup();
    useBibleStore.setState({
      data: emptyStoryBibleData(),
      undoStack: [],
      projectId: "p-import",
    });
    useOllamaStatusStore.setState({ connected: true });
    ollamaChat.mockReset();
  });

  async function loadPell() {
    render(<BulkImportDialog open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Choose files"), {
      target: { files: [new File([PELL], "notes.md", { type: "text/markdown" })] },
    });
    expect(await screen.findByText("Pell Venn")).toBeTruthy();
  }

  it("marks an inferred field and says when the model added nothing", async () => {
    await loadPell();
    ollamaChat.mockResolvedValue({
      kind: "text",
      text: JSON.stringify({ entries: [{ name: "Pell Venn", fields: { summary: "" } }] }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Use local AI to fill fields" }));
    expect(await screen.findByText(NOTHING_FILLED_MESSAGE)).toBeTruthy();

    ollamaChat.mockResolvedValue({
      kind: "text",
      text: JSON.stringify({
        entries: [{ name: "Pell Venn", fields: { role: "Mara's older brother" } }],
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Use local AI to fill fields" }));
    expect(await screen.findByText(/role: Mara's older brother \(inferred\)/)).toBeTruthy();
  });

  it("cancels an in-flight fill", async () => {
    await loadPell();
    let finish: (value: { kind: "text"; text: string }) => void = () => {};
    ollamaChat.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Use local AI to fill fields" }));
    expect(screen.getByRole("button", { name: "Filling…" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel fill" }));
    finish({
      kind: "text",
      text: JSON.stringify({
        entries: [{ name: "Pell Venn", fields: { summary: "Too late" } }],
      }),
    });
    expect(await screen.findByText("Fill cancelled.")).toBeTruthy();
    expect(screen.queryByText(/Too late/)).toBeNull();
  });
});
