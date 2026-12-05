/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from "vitest";
import { addCanonPin, canonPinLine, pinAsCanon, sentenceAt } from "@/domain/canon/canonPins";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { formatBibleForPrompt } from "@/domain/prompt/formatBibleForPrompt";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

describe("canon pins (extras 2)", () => {
  beforeEach(() => {
    useBibleStore.setState({ data: { ...emptyStoryBibleData(), keyDetails: "Tom is 12" }, projectId: null, undoStack: [] });
    useProjectStore.setState({
      documents: [
        { id: "d1", title: "One", sortOrder: 0, kind: "document" },
        { id: "d2", title: "Two", sortOrder: 1, kind: "document" },
      ] as never,
      activeDocumentId: "d2",
    });
    useToastStore.setState({ toasts: [] });
  });

  it("makes one chapter-tagged line; ; would split Key Details so it becomes ,", () => {
    expect(canonPinLine("They gave him a red  Speedo; nothing else.", 3)).toBe("Ch 3: They gave him a red Speedo, nothing else.");
    expect(canonPinLine("x".repeat(300), null)).toHaveLength(140);
  });

  it("dedupes the same fact even from another chapter", () => {
    const a = addCanonPin("Tom is 12", "Ch 2: The sword is broken.");
    expect(a).toEqual({ keyDetails: "Tom is 12\nCh 2: The sword is broken.", added: true });
    expect(addCanonPin(a.keyDetails, "Ch 5: the sword is broken").added).toBe(false);
  });

  it("finds the sentence around the caret", () => {
    const t = "Ruth ran. They gave him a Speedo! Then rain.";
    expect(sentenceAt(t, 15)).toBe("They gave him a Speedo!");
    expect(sentenceAt(t, 2)).toBe("Ruth ran.");
    expect(sentenceAt(t, t.length)).toBe("Then rain.");
  });

  it("pins into the Story Bible with Undo, and the pinned fact reaches every AI prompt", () => {
    const line = pinAsCanon("They gave him a red Speedo and nothing else.");
    expect(line).toBe("Ch 2: They gave him a red Speedo and nothing else.");
    const data = useBibleStore.getState().data;
    expect(data.keyDetails).toBe("Tom is 12\nCh 2: They gave him a red Speedo and nothing else.");
    expect(formatBibleForPrompt(data, { chapterPosition: null })).toContain("Ch 2: They gave him a red Speedo and nothing else.");
    const t = useToastStore.getState().toasts[0]!;
    expect(t.message).toMatch(/Pinned as canon/);
    t.action!.onClick();
    expect(useBibleStore.getState().data.keyDetails).toBe("Tom is 12");
  });

  it("empty text pins nothing", () => {
    expect(pinAsCanon("  ")).toBeNull();
    expect(useBibleStore.getState().data.keyDetails).toBe("Tom is 12");
  });
});
