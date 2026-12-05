/** @vitest-environment happy-dom */
/**
 * Journey rec #7: the New project dialog has optional Title + Genre; Genre lands in
 * the Bible Overview; the first Bible character defaults to Protagonist; the
 * hide-from-AI eye toggles are not tab stops between the Bible's main fields.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/navigationHistory", () => ({ openEditorWithHistory: () => undefined }));

import { Homepage } from "@/components/homepage/Homepage";
import { CharactersTab } from "@/components/bible/CharactersTab";
import { bibleApi } from "@/domain/bible/api";
import { emptyStoryBibleData, newEmptyCharacter, type StoryBibleData } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

beforeEach(() => {
  localStorage.clear();
  useShellStore.setState({ newProjectOpen: false } as never);
  useProjectStore.setState({ projects: [], documents: [], activeProjectId: null, activeDocumentId: null, hydrated: true } as never);
  useOllamaStatusStore.setState({ connected: false, models: [], refresh: vi.fn(async () => undefined) } as never);
});
afterEach(() => cleanup());

async function openDialog() {
  render(<Homepage />);
  fireEvent.click(screen.getByRole("button", { name: "New" }));
  return screen.findByRole("dialog");
}

describe("New project dialog", () => {
  it("has optional Title and Genre fields after the project name", async () => {
    const dlg = await openDialog();
    const name = screen.getByLabelText("Project name");
    const title = screen.getByLabelText(/First chapter title/i);
    const genre = screen.getByLabelText(/Genre/i);
    expect(dlg.contains(title) && dlg.contains(genre)).toBe(true);
    expect(name.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(genre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create" }) as HTMLButtonElement).disabled).toBe(true);
    expect(dlg.textContent).toMatch(/optional/i);
  });

  it("Name only still works exactly as before (chapter stays Untitled, Genre blank)", async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Plain Book" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create" }));
    });
    await waitFor(() => expect(useProjectStore.getState().activeProjectId).not.toBeNull());
    const st = useProjectStore.getState();
    expect(st.projects[0]!.name).toBe("Plain Book");
    const doc = st.documents.find((d) => d.kind === "document")!;
    expect(doc.title).toBe("Untitled");
    const rec0 = await bibleApi.getStoryBible(st.activeProjectId!);
    expect(bibleApi.parse(rec0).overview.genre).toBe("");
  });

  it("Title names the first chapter and Genre fills Bible Overview (kept in sync)", async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Lamp Book" } });
    fireEvent.change(screen.getByLabelText(/First chapter title/i), { target: { value: "The Last Lamp" } });
    fireEvent.change(screen.getByLabelText(/Genre/i), { target: { value: "  Mystery  " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create" }));
    });
    await waitFor(() => expect(useProjectStore.getState().activeProjectId).not.toBeNull());
    const st = useProjectStore.getState();
    await waitFor(() => expect(st.documents.find((d) => d.kind === "document")!.title).toBe("The Last Lamp"));
    // In the open Bible (Overview > Genre) and stored.
    await waitFor(() => expect(useBibleStore.getState().data.overview.genre).toBe("Mystery"));
    expect(useBibleStore.getState().projectId).toBe(st.activeProjectId);
    const rec = await bibleApi.getStoryBible(st.activeProjectId!);
    expect(bibleApi.parse(rec).overview.genre).toBe("Mystery");
  });
});

function bibleWith(chars: StoryBibleData["characters"]): StoryBibleData {
  return { ...emptyStoryBibleData(), characters: chars };
}

describe("Bible Characters", () => {
  it("the first character added defaults to Protagonist; later ones to Supporting", () => {
    const onChange = vi.fn();
    const { rerender } = render(<CharactersTab characters={[]} all={bibleWith([])} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Add Character/i }));
    const first = (onChange.mock.calls[0]![0] as StoryBibleData).characters;
    expect(first).toHaveLength(1);
    expect(first[0]!.role).toBe("Protagonist");
    expect(first[0]!.alwaysInclude).toBe(true);

    const existing = [newEmptyCharacter({ name: "Mara", role: "Protagonist" })];
    rerender(<CharactersTab characters={existing} all={bibleWith(existing)} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Add Character/i }));
    const second = (onChange.mock.calls[1]![0] as StoryBibleData).characters;
    expect(second[1]!.role).toBe("Supporting");
  });

  it("hide-from-AI eye toggles come AFTER their field in tab order (not before the main fields)", () => {
    const c = newEmptyCharacter({ name: "Mara", role: "Protagonist" });
    render(<CharactersTab characters={[c]} all={bibleWith([c])} onChange={vi.fn()} />);
    const focusables = Array.from(
      document.querySelectorAll<HTMLElement>("input,textarea,select,button"),
    ).filter((el) => el.getAttribute("tabindex") !== "-1");
    const idx = (el: Element) => focusables.indexOf(el as HTMLElement);
    const personality = screen.getByText("Personality").closest("div")!.parentElement!;
    const personalityInput = personality.querySelector("input,textarea")!;
    const toggle = screen.getByRole("button", { name: "Hide personality from AI" });
    const species = screen.getByPlaceholderText("human, elf, dragon…");
    expect(idx(personalityInput)).toBeGreaterThanOrEqual(0);
    expect(idx(toggle)).toBeGreaterThan(idx(personalityInput));
    expect(idx(toggle)).toBeLessThan(idx(species));
    const appearanceToggle = screen.getByRole("button", { name: "Hide appearance from AI" });
    expect(idx(appearanceToggle)).toBeGreaterThan(idx(species));
    // And it is still keyboard reachable (not removed from tab order).
    expect(toggle.getAttribute("tabindex")).not.toBe("-1");
  });
});
