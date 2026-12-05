/** @vitest-environment happy-dom */
/**
 * Live-test follow-up: Related Words cards offer one-word picks (chips) —
 * Replace swaps the selected word, Insert after adds just that word — instead
 * of dumping the whole comma list into the manuscript. Anchor failures show a
 * message with Copy / Insert at cursor, never a silent caret insert.
 */
import { cardAction } from "./historyCardTestUtils";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorResolution } from "@/lib/historyAnchor";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

const resolveHistoryAnchor = vi.fn(
  (_f?: number | null, _t?: number | null, _s?: string): AnchorResolution => ({
    ok: true,
    from: 10,
    to: 13,
    moved: false,
  }),
);
const insertAfterRange = vi.fn((_f: number, _t: number, _x: string): boolean => true);
const replaceRangeInEditor = vi.fn(
  (_f: number, _t: number, _x: string, _o?: { wholeWords?: boolean }): boolean => true,
);
const insertIntoEditor = vi.fn((_x: string): boolean => true);
const copyText = vi.fn(async (_x: string): Promise<void> => undefined);

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: (x: string) => copyText(x),
  getEditorRangeText: () => null,
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: (f?: number | null, t?: number | null, s?: string) =>
    resolveHistoryAnchor(f, t, s),
  insertAfterRange: (f: number, t: number, x: string) => insertAfterRange(f, t, x),
  insertImageIntoEditor: () => true,
  insertIntoEditor: (x: string) => insertIntoEditor(x),
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: (f: number, t: number, x: string, o?: { wholeWords?: boolean }) =>
    replaceRangeInEditor(f, t, x, o),
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

const LIST =
  "wary captain, salt-veined mariner, chart-wary skipper, fog-scarred commander, veteran watch-keeper";

function card(patch: Partial<HistoryCard> = {}): HistoryCard {
  return {
    id: "rw-1",
    projectId: "proj-1",
    tool: "describe",
    label: "Describe • Related Words / Synonyms",
    promptSummary: "test",
    content: LIST,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    sourceFrom: 10,
    sourceTo: 13,
    beforeSnippet: "rey",
    sourceDocumentId: "d1",
    ...patch,
  };
}

function mount(c: HistoryCard) {
  useHistoryStore.setState({ cards: [c], activeAbort: null });
  render(<HistoryCardView card={c} />);
}

const click = (el: HTMLElement) =>
  act(() => {
    fireEvent.click(el);
  });

beforeEach(() => {
  useProjectStore.setState({ activeDocumentId: "d1" });
});
afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  vi.clearAllMocks();
});

describe("HistoryCardView — Related Words picks", () => {
  it("renders one chip per word; Insert after / Replace wait for a pick", () => {
    mount(card());
    const group = screen.getByRole("group", { name: /pick a word/i });
    const chips = within(group).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual([
      "wary captain",
      "salt-veined mariner",
      "chart-wary skipper",
      "fog-scarred commander",
      "veteran watch-keeper",
    ]);
    expect(chips.every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    const insert = cardAction(/Insert after/i) as HTMLButtonElement;
    const replace = cardAction(/^Replace/i) as HTMLButtonElement;
    expect(insert.disabled).toBe(true);
    expect(replace.disabled).toBe(true);
  });

  it("Insert after inserts only the picked word after the original selection", () => {
    mount(card());
    click(screen.getByRole("button", { name: "salt-veined mariner" }));
    click(cardAction(/Insert after/i));
    expect(resolveHistoryAnchor).toHaveBeenCalledWith(10, 13, "rey");
    expect(insertAfterRange).toHaveBeenCalledWith(10, 13, "salt-veined mariner");
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });

  it("Replace swaps the selected word (whole word) with the picked word", () => {
    mount(card());
    click(screen.getByRole("button", { name: "wary captain" }));
    click(cardAction(/^Replace/i));
    expect(replaceRangeInEditor).toHaveBeenCalledWith(10, 13, "wary captain", {
      wholeWords: true,
    });
  });

  it("Copy copies the picked word, or the whole list with no pick", () => {
    mount(card());
    click(cardAction(/^Copy/i));
    expect(copyText).toHaveBeenLastCalledWith(LIST);
    click(screen.getByRole("button", { name: "chart-wary skipper" }));
    click(cardAction(/^Copy/i));
    expect(copyText).toHaveBeenLastCalledWith("chart-wary skipper");
  });

  it("original text gone → message + Insert at cursor (explicit), no silent insert", () => {
    resolveHistoryAnchor.mockReturnValueOnce({ ok: false, reason: "missing" });
    mount(card());
    click(screen.getByRole("button", { name: "wary captain" }));
    click(cardAction(/Insert after/i));
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText(/Source changed/)).toBeTruthy();
    click(screen.getByRole("button", { name: /Insert at cursor/i }));
    expect(insertIntoEditor).toHaveBeenCalledWith("wary captain");
  });

  it("a single-word result is pre-picked (one click Insert after)", () => {
    mount(card({ content: "gleaming" }));
    click(cardAction(/Insert after/i));
    expect(insertAfterRange).toHaveBeenCalledWith(10, 13, "gleaming");
  });
});

describe("HistoryCardView — Rewrite Replace uses the shared anchor", () => {
  it("stays fail-closed when the original text moved (no relocation for Replace)", () => {
    resolveHistoryAnchor.mockReturnValueOnce({ ok: true, from: 42, to: 62, moved: true });
    mount(
      card({
        tool: "rewrite",
        label: "Rewrite • Punch up",
        content: "New words",
        beforeSnippet: "the old blade",
        sourceTo: 30,
      }),
    );
    click(cardAction(/^Replace/i));
    expect(replaceRangeInEditor).not.toHaveBeenCalled();
    expect(screen.getByText(/Source changed/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy card text" })).toBeTruthy();
  });

  it("refuses with a message + Copy / Insert at cursor when the text is gone", () => {
    resolveHistoryAnchor.mockReturnValueOnce({ ok: false, reason: "ambiguous" });
    mount(
      card({
        tool: "rewrite",
        label: "Rewrite • Punch up",
        content: "New words",
        beforeSnippet: "blade",
      }),
    );
    click(cardAction(/^Replace/i));
    expect(replaceRangeInEditor).not.toHaveBeenCalled();
    expect(screen.getByText(/appears more than once/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Insert at cursor/i })).toBeTruthy();
  });
});
