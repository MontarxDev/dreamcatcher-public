/** @vitest-environment happy-dom */
/**
 * Find & Replace "Also match aliases (N)": when the find term is exactly a
 * Story Bible character/location name or alias, the option expands the
 * search to that entry's other names; Replace swaps each hit for the
 * replacement text.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FindReplaceModal } from "@/components/findReplace/FindReplaceModal";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { projectsApi } from "@/domain/projects/api";
import { useBibleStore } from "@/stores/bibleStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useProjectStore } from "@/stores/projectStore";

async function flushMicro(times = 12) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

let docId = "";

async function setup() {
  const project = await projectsApi.createProject("FR aliases");
  const d = await projectsApi.createDocument(project.id, "One", "document", null);
  await projectsApi.updateDocumentBody(
    d.id,
    "<p>They met at the Gilded Heron. Later the Heron was dark; the Heronry slept.</p>",
  );
  docId = d.id;
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents: await projectsApi.listDocuments(project.id),
    activeDocumentId: null,
  });
  await useBibleStore.getState().loadForProject(project.id);
  const data = emptyStoryBibleData();
  data.world.locations = [
    { id: "l1", name: "Gilded Heron", aliases: ["the Heron"], notes: "" },
  ];
  data.characters = [];
  useBibleStore.getState().setData(data);
  useFindReplaceStore.setState({
    query: "",
    replacement: "",
    caseSensitive: false,
    wholeWord: false,
    useRegex: false,
    includeBible: false,
    includeTitles: true,
    includeAliases: false,
  });
  useFindReplaceStore.getState().openModal();
  render(<FindReplaceModal />);
  await flushMicro();
}

function typeFind(value: string) {
  fireEvent.change(screen.getByPlaceholderText("Text to find…"), {
    target: { value },
  });
}

const aliasBox = () =>
  screen.queryByRole("checkbox", { name: /Also match aliases/ });

beforeEach(async () => {
  await setup();
});
afterEach(async () => {
  cleanup();
  useFindReplaceStore.getState().closeModal();
  await flushMicro();
});

describe("Find & Replace — Bible aliases", () => {
  it("offers the option only when the term is exactly a Bible name/alias", () => {
    typeFind("Heron");
    expect(aliasBox()).toBeNull();
    typeFind("gilded heron");
    expect(aliasBox()).not.toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Also match aliases (1)" }),
    ).toBeTruthy();
    expect(screen.getByText(/the Heron/, { selector: "span" })).toBeTruthy();
    typeFind("the Heron");
    expect(aliasBox()).not.toBeNull();
  });

  it("is hidden in regex mode", () => {
    typeFind("Gilded Heron");
    fireEvent.click(screen.getByRole("checkbox", { name: "Regex" }));
    expect(aliasBox()).toBeNull();
  });

  it("expands matches to the aliases and replaces each with the replacement", async () => {
    typeFind("Gilded Heron");
    fireEvent.click(screen.getByRole("button", { name: "Find all" }));
    expect(screen.getByText("1 match")).toBeTruthy();

    fireEvent.click(aliasBox()!);
    expect(useFindReplaceStore.getState().searched).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Find all" }));
    expect(screen.getByText("2 matches")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Replacement (may be empty)"), {
      target: { value: "Silver Stag" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Replace selected/ }));
    });
    await flushMicro(30);
    const body = (await projectsApi.getDocument(docId)).body;
    expect(body).toBe(
      "<p>They met at the Silver Stag. Later Silver Stag was dark; the Heronry slept.</p>",
    );
  });

  it("derived title-free alias: Find 'Hook' offers 'Captain Hook' and vice versa", () => {
    act(() => {
      const data = structuredClone(useBibleStore.getState().data);
      data.characters = [newEmptyCharacter({ id: "c1", name: "Captain Hook" })];
      useBibleStore.getState().setData(data);
    });
    typeFind("Hook");
    expect(
      screen.getByRole("checkbox", { name: "Also match aliases (1)" }),
    ).toBeTruthy();
    expect(screen.getByText("Character · Captain Hook")).toBeTruthy();
    typeFind("Captain Hook");
    expect(screen.getByText("Character · Hook")).toBeTruthy();
  });

  it("hides the option when two cards share the derived form (Mr./Mrs. Hale)", () => {
    act(() => {
      const data = structuredClone(useBibleStore.getState().data);
      data.characters = [
        newEmptyCharacter({ id: "c1", name: "Mr. Hale" }),
        newEmptyCharacter({ id: "c2", name: "Mrs. Hale" }),
      ];
      useBibleStore.getState().setData(data);
    });
    typeFind("Hale");
    expect(aliasBox()).toBeNull();
  });
});
