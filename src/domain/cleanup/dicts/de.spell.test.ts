import { describe, expect, it } from "vitest";
import { createSpeller } from "@/domain/cleanup/dicts/de";

describe("German spell-check dictionary", () => {
  it("loads the affix file so inflected forms are recognized", () => {
    const spell = createSpeller();
    expect(spell.correct("Haus")).toBe(true);
    expect(spell.correct("Häuser")).toBe(true);
    expect(spell.correct("Männer")).toBe(true);
  });
});