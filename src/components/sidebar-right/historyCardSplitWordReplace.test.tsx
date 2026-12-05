/** @vitest-environment happy-dom */
/**
 * Live-pass 6648a8a: a Rewrite card whose stored range ended inside a word
 * ("… still bur") was Replaced verbatim, leaving "…burned.ned." in the saved
 * chapter. Replace / Preview must refuse such a range and show the shared
 * "couldn't find the original text" panel (Copy / Insert at cursor) instead.
 * Uses the real editor registry + a real TipTap editor (no anchor mocks).
 */
import { cardAction, clickCardAction } from "./historyCardTestUtils";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { HistoryCard } from "@/domain/history/types";
import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";
import { clearRewritePreview, registerActiveEditor } from "@/lib/editorRegistry";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

const SENTENCE =
  "Fog rolled in from the Salt Reach in thick grey sheets, swallowing the masts one by one until only the lantern at the end of the breakwater still burned.";
const BEFORE = `The harbor bell rang twice. ${SENTENCE}`;
const REWRITE =
  "From the Salt Reach the fog came rolling in thick grey sheets. It swallowed the masts one by one until only the lantern at the end of the breakwater still burned.";

let editor: Editor | null = null;

function mount(): { from: number; to: number } {
  editor = new Editor({ extensions: [StarterKit], content: `<p>${BEFORE}</p>` });
  registerActiveEditor(editor as never, "d1");
  const from = 1 + BEFORE.indexOf("Fog");
  return { from, to: from + SENTENCE.length };
}

function card(patch: Partial<HistoryCard>): HistoryCard {
  return {
    id: "card-1",
    projectId: "proj-1",
    tool: "rewrite",
    label: "Rewrite • Rephrase",
    promptSummary: "test",
    content: REWRITE,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    sourceDocumentId: "d1",
    ...patch,
  };
}

function click(c: HistoryCard, name: RegExp) {
  useHistoryStore.setState({ cards: [c], activeAbort: null });
  render(<HistoryCardView card={c} />);
  clickCardAction(name);
}

beforeEach(() => {
  useProjectStore.setState({ activeDocumentId: "d1" });
});
afterEach(() => {
  cleanup();
  clearRewritePreview();
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
  useHistoryStore.setState({ cards: [], activeAbort: null });
});

describe("HistoryCardView — Replace never leaves word fragments", () => {
  it("whole-sentence card: Replace swaps exactly the original text", () => {
    const r = mount();
    click(card({ sourceFrom: r.from, sourceTo: r.to, beforeSnippet: SENTENCE }), /^Replace$/);
    expect(editor!.getText()).toBe(`The harbor bell rang twice. ${REWRITE}`);
  });

  it("card stored mid-word ('… still bur'): Replace refuses and offers Copy / Insert at cursor", () => {
    const r = mount();
    const c = card({
      sourceFrom: r.from,
      sourceTo: r.to - 4,
      beforeSnippet: SENTENCE.slice(0, -4),
    });
    click(c, /^Replace$/);
    expect(editor!.getText()).toBe(BEFORE);
    expect(editor!.getText()).not.toContain("ned.ned.");
    const panel = screen.getByRole("status", { name: "Couldn't find the original text" });
    expect(panel.textContent).toMatch(/middle of a word/i);
    expect(screen.getByRole("button", { name: /Insert at cursor/i })).toBeTruthy();
  });

  it("card stored mid-word: Preview refuses too (no half-word preview)", () => {
    const r = mount();
    click(
      card({ sourceFrom: r.from, sourceTo: r.to - 4, beforeSnippet: SENTENCE.slice(0, -4) }),
      /^Preview$/,
    );
    expect(editor!.getText()).toBe(BEFORE);
    expect(screen.getByRole("status", { name: "Couldn't find the original text" })).toBeTruthy();
  });

  it("Insert after (additive) still works on a mid-word card, after the whole word", () => {
    const r = mount();
    const c = card({
      label: "Rewrite • Rephrase",
      sourceFrom: r.from,
      sourceTo: r.to - 4,
      beforeSnippet: SENTENCE.slice(0, -4),
    });
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    render(<HistoryCardView card={c} />);
    expect(cardAction(/Insert after/i)).toBeTruthy();
  });
});
