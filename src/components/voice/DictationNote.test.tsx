/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DictationNote } from "@/components/voice/DictationNote";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";

beforeEach(() => {
  localStorage.clear();
  useDictationSetAsideStore.setState({ items: [] });
  useDictationReviewStore.setState({ note: null });
});
afterEach(() => cleanup());

const removed = [
  { kind: "duplicate" as const, text: "I need the key now.", keptText: "I need the key now." },
  { kind: "loop" as const, text: "and then and then", keptText: "and then" },
];

describe("DictationNote", () => {
  it("renders nothing without a note", () => {
    const { container } = render(<DictationNote />);
    expect(container.textContent).toBe("");
  });
  it("says how many repeats were removed, lists them on request, and sets them aside", () => {
    useDictationReviewStore.getState().setNote({ removed, undo: () => true });
    render(<DictationNote />);
    expect(screen.getByTestId("dictation-note").textContent).toMatch(/2 repeats removed/);
    expect(screen.queryByTestId("dictation-note-list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /show what was removed/i }));
    expect(screen.getByTestId("dictation-note-list").textContent).toContain("I need the key now.");
    expect(useDictationSetAsideStore.getState().items.map((i) => i.reason)).toEqual(["repeat", "repeat"]);
  });
  it("uses the singular for one repeat", () => {
    useDictationReviewStore.getState().setNote({ removed: [removed[0]!], undo: () => true });
    render(<DictationNote />);
    expect(screen.getByTestId("dictation-note").textContent).toMatch(/1 repeat removed/);
  });
  it("Undo runs the undo and closes the note", () => {
    const undo = vi.fn(() => true);
    useDictationReviewStore.getState().setNote({ removed, undo });
    render(<DictationNote />);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(useDictationReviewStore.getState().note).toBeNull();
  });
  it("when Undo can't restore (text was edited) the note stays and nothing is touched", () => {
    useDictationReviewStore.getState().setNote({ removed, undo: () => false });
    render(<DictationNote />);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(useDictationReviewStore.getState().note).not.toBeNull();
  });
  it("Dismiss closes the note", () => {
    useDictationReviewStore.getState().setNote({ removed, undo: () => true });
    render(<DictationNote />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(useDictationReviewStore.getState().note).toBeNull();
  });
});

describe("DictationNote without Undo (repeats went through the off-topic review)", () => {
  it("hides Undo and points at Set aside instead", () => {
    useDictationReviewStore.getState().setNote({ removed });
    render(<DictationNote />);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByTestId("dictation-note").textContent).toMatch(/Set aside/);
  });
});
