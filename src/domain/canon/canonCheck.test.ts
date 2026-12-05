import { describe, expect, it } from "vitest";
import { canonCheck, sharedRun } from "@/domain/canon/canonCheck";
import type { BibleCharacter } from "@/domain/bible/types";

const char = (id: string, name: string, links: { targetId: string; note: string }[] = []) =>
  ({ id, name, appearance: "", relationshipLinks: links }) as unknown as BibleCharacter;

describe("canonCheck (cheap, local, flag-only)", () => {
  it("Harvest: flags golden robes when the story established the folded speedo", () => {
    const w = canonCheck({
      output: "Tom lifted the hem of his golden robes and stepped onto the dais.",
      established: "The villagers handed Tom a folded speedo, the only clothes they had left after the flood.",
    });
    expect(w).toHaveLength(1);
    expect(w[0]!.kind).toBe("clothing");
    expect(w[0]!.message).toMatch(/robes/);
    expect(w[0]!.message).toMatch(/speedo/);
  });

  it("no false alarm when the clothing matches, or nothing was established", () => {
    expect(canonCheck({ output: "He tugged at the speedo.", established: "a folded speedo" })).toEqual([]);
    expect(canonCheck({ output: "He wore robes.", established: "He stood in the field." })).toEqual([]);
  });

  it("flags romance between characters the Bible lists as family", () => {
    const bible = {
      keyDetails: "",
      characters: [char("t", "Tom Harvest", [{ targetId: "r", note: "Ruth is his mother" }]), char("r", "Ruth Harvest")],
    };
    const w = canonCheck({ output: "Ruth kissed Tom slowly in the moonlight.", established: "", bible });
    expect(w.map((x) => x.kind)).toEqual(["family"]);
    expect(canonCheck({ output: "Ruth hugged Tom goodbye.", established: "", bible })).toEqual([]);
  });

  it("flags a suggestion that narrates text from later in the book (spoiler-safe look-ahead)", () => {
    const later = "At dawn the river broke its banks and carried the granary away into the dark.";
    const w = canonCheck({
      output: "Then, at dawn the river broke its banks and carried the granary away.",
      established: "",
      later,
    });
    expect(w.map((x) => x.kind)).toEqual(["spoiler"]);
    expect(sharedRun("one two three", later)).toBeNull();
  });
});
