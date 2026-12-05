/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { hoverCardForMatchedName } from "@/domain/bible/bibleHoverBlurb";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { isBibleCardShortcut } from "@/components/editor/BibleHoverCard";

const bible = () => {
  const d = emptyStoryBibleData();
  d.characters = [
    { id: "t", name: "Tina Marlow", aliases: ["Tee"], role: "protagonist", species: "human", personality: "Stubborn welder. Hates gulls.", appearance: "Burn-scarred forearms", relationshipLinks: [{ targetId: "d", note: "owes him money" }] },
    { id: "d", name: "Dell Pruitt", role: "", species: "", personality: "", appearance: "" },
  ] as never;
  return d;
};

describe("rich Story Bible card (QA r4)", () => {
  it("builds a card with subtitle, facts, related names and aliases", () => {
    const c = hoverCardForMatchedName(bible(), "tee")!;
    expect(c.name).toBe("Tina Marlow");
    expect(c.subtitle).toBe("protagonist · human");
    expect(c.facts).toEqual(["Stubborn welder.", "Looks: Burn-scarred forearms", "Dell Pruitt: owes him money"]);
    expect(c.aliases).toEqual(["Tee"]);
    expect(c.tab).toBe("characters");
  });
  it("sparse card still resolves; unknown name is null", () => {
    expect(hoverCardForMatchedName(bible(), "Dell Pruitt")?.facts).toEqual([]);
    expect(hoverCardForMatchedName(bible(), "Nobody")).toBeNull();
  });
  it("Alt+B is the keyboard shortcut (not Ctrl/Shift variants)", () => {
    expect(isBibleCardShortcut(new KeyboardEvent("keydown", { key: "b", altKey: true }))).toBe(true);
    expect(isBibleCardShortcut(new KeyboardEvent("keydown", { key: "b", altKey: true, ctrlKey: true }))).toBe(false);
  });
});
