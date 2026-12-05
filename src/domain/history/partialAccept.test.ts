import { describe, expect, it } from "vitest";
import { locateHighlight, mergePartialRewrite } from "@/domain/history/partialAccept";

const original = "Tom stood at the edge. He was sad. Ruth watched from the porch.";
const suggestion = "Tom planted his feet at the edge. Grief sat on him. Ruth watched from the porch.";

describe("partial accept (keep only the highlighted changes)", () => {
  it("applies the edits inside the highlight and keeps the rest of the original", () => {
    const hl = locateHighlight(suggestion, "Grief sat on him.")!;
    expect(mergePartialRewrite(original, suggestion, hl.start, hl.end)).toBe(
      "Tom stood at the edge. Grief sat on him. Ruth watched from the porch.",
    );
  });

  it("highlighting everything equals the full suggestion; highlighting nothing changed keeps the original", () => {
    expect(mergePartialRewrite(original, suggestion, 0, suggestion.length)).toBe(suggestion);
    const same = locateHighlight(suggestion, "Ruth watched from the porch.")!;
    expect(mergePartialRewrite(original, suggestion, same.start, same.end)).toBe(original);
  });

  it("keeps paragraph breaks", () => {
    const o = "One two.\n\nThree four.";
    const s = "One too.\n\nThree for.";
    const hl = locateHighlight(s, "too.")!;
    expect(mergePartialRewrite(o, s, hl.start, hl.end)).toBe("One too.\n\nThree four.");
  });

  it("finds a highlight across markdown emphasis / line wrapping", () => {
    expect(locateHighlight("He *ran* home fast", "ran home")).not.toBeNull();
    expect(locateHighlight("abc", "zzz")).toBeNull();
  });
});
