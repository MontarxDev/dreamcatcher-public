import { describe, expect, it } from "vitest";
import { activeProgressions, progressionNote, type ChapterPosition } from "./progressions";
import { emptyStoryBibleData, parseBibleData } from "./types";
import { formatBibleForPrompt } from "@/domain/prompt/formatBibleForPrompt";

const order = ["c1", "c2", "c3", "c4"];
const at = (i: number): ChapterPosition => ({ current: i, indexOf: (id) => order.indexOf(id) });
const list = [
  { id: "a", fromDocumentId: "c2", mode: "add" as const, text: "scar on left cheek" },
  { id: "b", fromDocumentId: "c4", mode: "replace" as const, text: "scar healed; married to Sam" },
  { id: "c", fromDocumentId: "c3", mode: "add" as const, text: "limps" },
];

describe("Bible progressions", () => {
  it("only changes at or before the current chapter apply; a later replace supersedes", () => {
    expect(activeProgressions(list, at(0))).toEqual([]);
    expect(activeProgressions(list, at(1)).map((p) => p.id)).toEqual(["a"]);
    expect(activeProgressions(list, at(2)).map((p) => p.id)).toEqual(["a", "c"]);
    expect(activeProgressions(list, at(3)).map((p) => p.id)).toEqual(["b"]);
    expect(activeProgressions(list, null)).toEqual([]);
    expect(progressionNote(list, at(2))).toBe("[now: scar on left cheek; limps]");
  });

  it("prompt includes the change only from its chapter on (never too early)", () => {
    const data = emptyStoryBibleData();
    data.characters = [{ id: "t", name: "Tina", role: "Protagonist", species: "", aliases: [], personality: "", appearance: "", relationshipLinks: [], alwaysInclude: true, protected: false, humanoidForm: false, portraitImageIds: [], progressions: list } as never];
    expect(formatBibleForPrompt(data, { chapterPosition: at(0) })).not.toContain("scar");
    expect(formatBibleForPrompt(data, { chapterPosition: at(1) })).toContain("[now: scar on left cheek]");
  });

  it("survives save/load", () => {
    const data = emptyStoryBibleData();
    data.characters = [{ id: "t", name: "Tina", role: "Protagonist", progressions: list } as never];
    const back = parseBibleData(JSON.stringify(data));
    expect(back.characters[0]!.progressions?.length).toBe(3);
  });
});
