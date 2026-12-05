/**
 * An imported project keeps an explicit Story Bible off, but an archive that
 * doesn't say (older builds / hand-made JSON) imports with the Bible ON —
 * never a silently-off Bible.
 */
import { describe, expect, it } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { importedStoryBible } from "@/domain/export/exportImport";

describe("importedStoryBible", () => {
  it("keeps an explicit choice", () => {
    const data = emptyStoryBibleData();
    expect(importedStoryBible({ storyBible: { enabled: false, data } }).enabled).toBe(false);
    expect(importedStoryBible({ storyBible: { enabled: true, data } }).enabled).toBe(true);
  });

  it("defaults to ON when the archive doesn't say", () => {
    const data = emptyStoryBibleData();
    expect(
      importedStoryBible({ storyBible: { data } as never }).enabled,
    ).toBe(true);
    const none = importedStoryBible({} as never);
    expect(none.enabled).toBe(true);
    expect(none.data.characters).toEqual([]);
  });
});
