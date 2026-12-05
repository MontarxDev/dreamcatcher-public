/** @vitest-environment happy-dom */
/**
 * Factions tab (between World and Plot): cards with name, aliases, type
 * (free text + suggestions), description, goals, members (Character cards),
 * allies / rivals (other factions, kept symmetric) and hide-from-AI toggles.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => true,
  useCanUseAi: () => true,
}));
vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  getRecentEditorText: () => "",
  getRecentEditorProseText: () => "",
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

import { BibleModal } from "@/components/bible/BibleModal";
import {
  emptyStoryBibleData,
  FACTION_TYPE_SUGGESTIONS,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useConfirmStore } from "@/stores/confirmStore";
import { useProjectStore } from "@/stores/projectStore";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters = [
    newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }),
    newEmptyCharacter({ id: "c-tob", name: "Tobias Crane", role: "Supporting" }),
  ];
  d.factions = [
    newEmptyFaction({ id: "f-iron", name: "Iron Company", type: "company", description: "Sellswords" }),
    newEmptyFaction({ id: "f-guild", name: "Old Guild", aliases: ["the Guild"], type: "guild" }),
  ];
  return d;
}
const data = () => useBibleStore.getState().data;
const faction = (id: string) => data().factions.find((f) => f.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useBibleStore.setState({
    projectId: "p1",
    hydrated: true,
    enabled: true,
    data: bible(),
    modalOpen: true,
    modalTab: "factions",
  });
  useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: "d1", documents: [] } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: false });
});

afterEach(() => {
  cleanup();
  useBibleStore.setState({ modalOpen: false });
});

describe("Factions tab", () => {
  it("sits between World and Plot", () => {
    render(<BibleModal />);
    const strip = screen.getByRole("button", { name: /^Overview/ }).parentElement!;
    const labels = within(strip).getAllByRole("button").map((b) => b.textContent);
    expect(labels).toEqual(["Overview", "Characters", "World", "Factions", "Plot", "Images", "Series"]);
  });

  it("lists faction cards and adds a new one", () => {
    render(<BibleModal />);
    expect(within(screen.getByTestId("faction-card-f-iron")).getAllByText("Iron Company").length).toBeGreaterThan(0);
    expect(within(screen.getByTestId("faction-card-f-guild")).getAllByText("Old Guild").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Add Faction" }));
    expect(data().factions.map((f) => f.name)).toEqual(["Iron Company", "Old Guild", "New Faction"]);
  });

  it("edits name, aliases, type (with suggestions), description and goals", () => {
    render(<BibleModal />);
    fireEvent.change(screen.getByLabelText("Name of Iron Company"), { target: { value: "Iron Company of Veyle" } });
    expect(faction("f-iron").name).toBe("Iron Company of Veyle");
    fireEvent.change(screen.getByLabelText("Aliases for Old Guild"), { target: { value: "the Guild, Chartmakers" } });
    expect(faction("f-guild").aliases).toEqual(["the Guild", "Chartmakers"]);
    const type = screen.getByLabelText("Type of Old Guild") as HTMLInputElement;
    const list = document.getElementById(type.getAttribute("list")!)!;
    expect([...list.querySelectorAll("option")].map((o) => o.getAttribute("value"))).toEqual([...FACTION_TYPE_SUGGESTIONS]);
    fireEvent.change(type, { target: { value: "trade house" } });
    expect(faction("f-guild").type).toBe("trade house");
    fireEvent.change(screen.getByLabelText("Description of Old Guild"), { target: { value: "Holds the charts" } });
    fireEvent.change(screen.getByLabelText("Goals of Old Guild"), { target: { value: "Keep the harbor monopoly" } });
    expect(faction("f-guild")).toMatchObject({ description: "Holds the charts", goals: "Keep the harbor monopoly" });
  });

  it("links members from existing Character cards and removes them", () => {
    render(<BibleModal />);
    const pick = screen.getByLabelText("Add member to Iron Company") as HTMLSelectElement;
    expect([...pick.options].map((o) => o.textContent)).toEqual(["Select a character…", "Mara Voss · Protagonist", "Tobias Crane · Supporting"]);
    fireEvent.change(pick, { target: { value: "c-mara" } });
    expect(faction("f-iron").memberIds).toEqual(["c-mara"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove Mara Voss from Iron Company" }));
    expect(faction("f-iron").memberIds).toEqual([]);
  });

  it("links allies and rivals symmetrically", () => {
    render(<BibleModal />);
    fireEvent.change(screen.getByLabelText("Add ally of Iron Company"), { target: { value: "f-guild" } });
    expect(faction("f-iron").allyIds).toEqual(["f-guild"]);
    expect(faction("f-guild").allyIds).toEqual(["f-iron"]);
    // Already linked factions are not offered again.
    const rivals = screen.queryByLabelText("Add rival of Old Guild");
    expect(rivals).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove ally Old Guild from Iron Company" }));
    expect(faction("f-guild").allyIds).toEqual([]);
    fireEvent.change(screen.getByLabelText("Add rival of Old Guild"), { target: { value: "f-iron" } });
    expect(faction("f-iron").rivalIds).toEqual(["f-guild"]);
  });

  it("hides description / goals from AI per field", () => {
    render(<BibleModal />);
    const card = screen.getByTestId("faction-card-f-iron");
    fireEvent.click(within(card).getByRole("button", { name: "Hide description from AI" }));
    expect(faction("f-iron").aiHiddenFields).toEqual(["description"]);
    fireEvent.click(within(card).getByRole("button", { name: "Hide goals from AI" }));
    expect(faction("f-iron").aiHiddenFields).toEqual(["description", "goals"]);
  });

  it("Search Bible filters factions by name, alias, type or description", () => {
    render(<BibleModal />);
    fireEvent.change(screen.getByLabelText("Search Story Bible"), { target: { value: "the guild" } });
    expect(screen.queryByTestId("faction-card-f-iron")).toBeNull();
    expect(screen.getByTestId("faction-card-f-guild")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search Story Bible"), { target: { value: "sellswords" } });
    expect(screen.getByTestId("faction-card-f-iron")).toBeTruthy();
    expect(screen.queryByTestId("faction-card-f-guild")).toBeNull();
  });

  it("moves a faction to the Recycling Bin after confirm", async () => {
    render(<BibleModal />);
    fireEvent.click(screen.getByRole("button", { name: "Move Old Guild to Recycling Bin" }));
    await act(async () => useConfirmStore.getState().respond(true));
    expect(data().factions.map((f) => f.id)).toEqual(["f-iron"]);
    expect(data().trash[0]).toMatchObject({ kind: "faction", title: "Old Guild" });
  });

  it("shows an empty-state hint when there are no factions", () => {
    useBibleStore.setState({ data: { ...bible(), factions: [] } });
    render(<BibleModal />);
    expect(screen.getByText(/No factions yet/)).toBeTruthy();
  });
});
