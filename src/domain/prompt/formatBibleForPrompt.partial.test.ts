import { describe, expect, it } from "vitest";
import { formatBibleForPromptWithChiclets } from "@/domain/prompt/formatBibleForPrompt";
import { emptyStoryBibleData } from "@/domain/bible/types";

describe("formatBibleForPrompt tolerates partial cards (QA r3)", () => {
  it("does not throw when a character lacks personality / link notes", () => {
    const data = emptyStoryBibleData();
    data.characters = [
      { id: "c1", name: "Tina Marlow", role: "protagonist", species: "human", relationshipLinks: [{ targetId: "" }] } as never,
    ];
    const out = () => formatBibleForPromptWithChiclets(data as never, { contextText: "Tina Marlow walked." });
    expect(out).not.toThrow();
    expect(JSON.stringify(out())).toContain("Tina Marlow");
  });
});
