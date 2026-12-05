/** @vitest-environment happy-dom */
/**
 * Design #7: a History card shows ONE primary action inline; everything else
 * (Insert before/after, Copy, Preview, Edit, Keep & continue, thumbs, Delete)
 * sits in a "More actions" menu that is keyboard-operable, says why an item is
 * disabled, and keeps Delete last behind its confirmation.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { resetLiveCardRanges } from "@/domain/history/rangeTracker";

const insertIntoEditor = vi.fn((..._a: unknown[]) => true);
const copyText = vi.fn(async (..._a: unknown[]) => undefined);
const requestConfirm = vi.fn(async () => true);

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => "none",
  copyText: (t: string) => copyText(t),
  getActiveEditorDocumentId: () => "d1",
  getEditorRangeText: () => "the old blade",
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: (f: number, t: number) => ({ ok: true, from: f, to: t, moved: false }),
  insertAfterRange: () => true,
  insertBeforeRange: () => ({ from: 0, to: 1 }),
  insertImageIntoEditor: () => true,
  insertIntoEditor: (t: string) => insertIntoEditor(t),
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));
vi.mock("@/stores/confirmStore", () => ({
  requestConfirm: () => requestConfirm(),
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

function card(patch: Partial<HistoryCard>): HistoryCard {
  return {
    id: "card-1",
    projectId: "proj-1",
    tool: "rewrite",
    label: "Rewrite • Punch up",
    promptSummary: "test",
    content: "New words",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    sourceFrom: 10,
    sourceTo: 30,
    beforeSnippet: "the old blade",
    sourceDocumentId: "d1",
    ...patch,
  };
}

function Live({ id }: { id: string }) {
  const c = useHistoryStore((s) => s.cards.find((x) => x.id === id));
  return c ? <HistoryCardView card={c} /> : null;
}

function mount(c: HistoryCard) {
  useHistoryStore.setState({ cards: [c], activeAbort: null });
  render(<Live id={c.id} />);
}

/** Inline footer buttons, excluding the overflow trigger. */
function inlineActions(): string[] {
  const footer = document.querySelector("footer") as HTMLElement;
  return Array.from(footer.querySelectorAll("button"))
    .filter((b) => b.dataset.testid !== "history-card-more")
    .map((b) => b.textContent?.trim() ?? "");
}

function openMenu() {
  act(() => {
    fireEvent.click(screen.getByTestId("history-card-more"));
  });
  return screen.getByRole("menu");
}

beforeEach(() => {
  resetLiveCardRanges();
  useProjectStore.setState({ activeProjectId: "proj-1" } as never);
  insertIntoEditor.mockClear();
  copyText.mockClear();
  requestConfirm.mockClear();
  requestConfirm.mockResolvedValue(true);
});
afterEach(() => cleanup());

describe("History card overflow (design #7)", () => {
  it("rewrite card: Replace is the single inline action", () => {
    mount(card({}));
    expect(inlineActions()).toEqual(["Replace"]);
  });

  it("plain text card: Insert is the single inline action", () => {
    mount(card({ tool: "write", sourceFrom: undefined, sourceTo: undefined, beforeSnippet: undefined }));
    expect(inlineActions()).toEqual(["Insert"]);
  });

  it("image card: Insert inline, the rest in the menu", () => {
    mount(card({ kind: "image", tool: "visualize", imageUrl: "data:image/png;base64,AA" }));
    expect(inlineActions()).toEqual(["Insert"]);
    const menu = openMenu();
    const items = within(menu).getAllByRole("menuitem").map((i) => i.textContent?.trim());
    expect(items).toEqual(
      expect.arrayContaining(["Regenerate", "Update / Refine", "Save to Images", "Download", "Delete"]),
    );
  });

  it("the menu keeps every secondary action reachable, Delete last", () => {
    mount(card({}));
    const menu = openMenu();
    const items = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent?.trim());
    const all = [
      ...items,
      ...within(menu).getAllByRole("menuitemcheckbox").map((i) => i.textContent?.trim()),
    ];
    for (const want of [
      "Insert before",
      "Insert after",
      "Copy",
      "Preview",
      "Edit this version",
      "Thumbs up",
      "Thumbs down",
      "Delete",
    ]) {
      expect(all, want).toContain(want);
    }
    expect(items[items.length - 1]).toBe("Delete");
    expect(items.indexOf("Insert before") + 1).toBe(items.indexOf("Insert after"));
  });

  it("trigger is labelled for this card and reports expanded state", () => {
    mount(card({}));
    const trigger = screen.getByTestId("history-card-more");
    expect(trigger.getAttribute("aria-label")).toBe("More actions for Rewrite • Punch up");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    openMenu();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("choosing an item runs it and closes the menu", () => {
    mount(card({}));
    const menu = openMenu();
    act(() => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Copy" }));
    });
    expect(copyText).toHaveBeenCalledWith("New words");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Escape closes the menu and returns focus to the trigger", () => {
    mount(card({}));
    const menu = openMenu();
    act(() => {
      fireEvent.keyDown(menu, { key: "Escape" });
    });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("history-card-more"));
  });

  it("outside press closes the menu", () => {
    mount(card({}));
    openMenu();
    act(() => {
      fireEvent.pointerDown(document.body);
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a disabled item explains itself in its tooltip", () => {
    mount(card({ content: "" , status: "complete" }));
    // With no content the card has nothing to copy; the menu still lists Copy.
    const menu = openMenu();
    const copy = within(menu).getByRole("menuitem", { name: "Copy" }) as HTMLButtonElement;
    expect(copy.disabled).toBe(true);
    expect(copy.title).toBe("Nothing to copy yet");
  });

  it("thumbs are toggles (menuitemcheckbox) and keep their state", () => {
    mount(card({}));
    let menu = openMenu();
    act(() => {
      fireEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Thumbs up" }));
    });
    expect(useHistoryStore.getState().cards[0].thumbs).toBe("up");
    menu = openMenu();
    expect(
      within(menu).getByRole("menuitemcheckbox", { name: "Thumbs up" }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("Delete still asks first, and removes the card when confirmed", async () => {
    mount(card({}));
    const menu = openMenu();
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    });
    expect(requestConfirm).toHaveBeenCalledTimes(1);
    expect(useHistoryStore.getState().cards).toHaveLength(0);
  });

  it("Delete declined keeps the card", async () => {
    requestConfirm.mockResolvedValue(false);
    mount(card({}));
    const menu = openMenu();
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    });
    expect(useHistoryStore.getState().cards).toHaveLength(1);
  });

  it("the inline primary still works without opening the menu", () => {
    mount(card({ tool: "write", sourceFrom: undefined, sourceTo: undefined, beforeSnippet: undefined }));
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    });
    expect(insertIntoEditor).toHaveBeenCalled();
  });

  it("scene-apply cards lead with Apply scenes; Insert moves to the menu", () => {
    mount(
      card({
        tool: "draft",
        label: "Draft • Generate scenes",
        content: JSON.stringify({ scenes: [{ title: "A", summary: "b" }] }),
        sourceFrom: undefined,
        sourceTo: undefined,
        beforeSnippet: undefined,
      }),
    );
    expect(inlineActions()).toEqual(["Apply scenes"]);
    const menu = openMenu();
    const items = within(menu).getAllByRole("menuitem").map((i) => i.textContent?.trim());
    expect(items).toEqual(expect.arrayContaining(["Insert", "Append scenes", "Copy", "Delete"]));
    expect(items).not.toContain("Apply scenes");
  });

  it("never more than one inline action on any card kind", () => {
    const kinds: Partial<HistoryCard>[] = [
      {},
      { tool: "write", sourceFrom: undefined, sourceTo: undefined, beforeSnippet: undefined },
      { tool: "continuity", sourceFrom: undefined, sourceTo: undefined, beforeSnippet: undefined },
      { tool: "analyze", sourceFrom: undefined, sourceTo: undefined, beforeSnippet: undefined },
    ];
    for (const k of kinds) {
      cleanup();
      mount(card(k));
      expect(inlineActions().length, JSON.stringify(k.tool ?? "rewrite")).toBe(1);
    }
  });
});
