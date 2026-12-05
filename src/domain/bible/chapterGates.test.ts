import { describe, expect, it } from "vitest";
import { hiddenFromAiAt, itemStateAt, itemStateNote, normalizeItemStates } from "@/domain/bible/chapterGates";
import { emptyStoryBibleData, newEmptyCharacter, newEmptyFaction, parseBibleData } from "@/domain/bible/types";
import { formatBibleForPrompt, formatBibleForPromptWithChiclets } from "@/domain/prompt/formatBibleForPrompt";
import { canonCheck } from "@/domain/canon/canonCheck";

const order = ["d1", "d2", "d3", "d4"];
const at = (current: number) => ({ current, indexOf: (id: string) => order.indexOf(id) });

describe("Hide from AI until chapter N (extras 1)", () => {
  it("hides before the reveal chapter, shows from it on; unknown position stays hidden", () => {
    const card = { hiddenUntilDocumentId: "d3" };
    expect(hiddenFromAiAt(card, at(0))).toBe(true);
    expect(hiddenFromAiAt(card, at(1))).toBe(true);
    expect(hiddenFromAiAt(card, at(2))).toBe(false);
    expect(hiddenFromAiAt(card, at(3))).toBe(false);
    expect(hiddenFromAiAt(card, null)).toBe(true);
    expect(hiddenFromAiAt({}, null)).toBe(false);
    // Reveal chapter deleted: no longer gated.
    expect(hiddenFromAiAt({ hiddenUntilDocumentId: "gone" }, at(0))).toBe(false);
  });

  it("a hidden character is left out of the prompt, including relationship and member lists", () => {
    const data = emptyStoryBibleData();
    const killer = newEmptyCharacter({ name: "Silas", role: "Main", alwaysInclude: true, personality: "the secret killer", hiddenUntilDocumentId: "d4" });
    const hero = newEmptyCharacter({
      name: "Ruth",
      role: "Main",
      alwaysInclude: true,
      personality: "detective",
      relationshipLinks: [{ targetId: killer.id, note: "trusts him" }],
    });
    data.characters = [hero, killer];
    data.factions = [newEmptyFaction({ name: "The Lodge", memberIds: [hero.id, killer.id] })];
    const early = formatBibleForPrompt(data, { chapterPosition: at(1), contextText: "Ruth went to the Lodge." });
    expect(early).toContain("Ruth");
    expect(early).not.toContain("Silas");
    expect(early).not.toContain("secret killer");
    const late = formatBibleForPrompt(data, { chapterPosition: at(3), contextText: "Ruth went to the Lodge." });
    expect(late).toContain("Silas");
    expect(late).toContain("secret killer");
  });

  it("survives save/load", () => {
    const data = emptyStoryBibleData();
    data.characters = [newEmptyCharacter({ name: "Silas", hiddenUntilDocumentId: "d4" })];
    data.lore = [{ id: "l1", name: "Curse", summary: "", notes: "", hiddenUntilDocumentId: "d2" }];
    const back = parseBibleData(JSON.stringify(data));
    expect(back.characters[0]!.hiddenUntilDocumentId).toBe("d4");
    expect(back.lore[0]!.hiddenUntilDocumentId).toBe("d2");
  });
});

describe("Item tracker (extras 3)", () => {
  const sword = {
    id: "i1",
    name: "Dawnblade",
    kind: "sword",
    description: "a silver longsword",
    notes: "",
    states: [{ id: "s1", fromDocumentId: "d2", state: "destroyed" as const, note: "snapped by the troll" }],
  };

  it("state applies from its chapter on; latest wins", () => {
    expect(itemStateAt(sword.states, at(0))).toBeNull();
    expect(itemStateAt(sword.states, at(1))?.state).toBe("destroyed");
    const back = [...sword.states, { id: "s2", fromDocumentId: "d4", state: "active" as const }];
    expect(itemStateAt(back, at(3))?.state).toBe("active");
    expect(itemStateNote(itemStateAt(back, at(3)))).toBe("");
    expect(itemStateNote(itemStateAt(sword.states, at(2)))).toMatch(/DESTROYED \(snapped by the troll\)/);
  });

  it("the prompt names a mentioned item with its state at this chapter", () => {
    const data = emptyStoryBibleData();
    data.items = [sword];
    const r = formatBibleForPromptWithChiclets(data, { chapterPosition: at(2), contextText: "He reached for Dawnblade." });
    expect(r.block).toMatch(/Items: Dawnblade \[sword\].*DESTROYED/);
    expect(r.chiclets.some((c) => c.id === "item:i1" && c.kind === "item")).toBe(true);
    // Not mentioned -> not sent.
    expect(formatBibleForPrompt(data, { chapterPosition: at(2), contextText: "Ruth slept." })).not.toContain("Dawnblade");
    // Before the change: no state note.
    expect(formatBibleForPrompt(data, { chapterPosition: at(0), contextText: "Dawnblade" })).not.toContain("DESTROYED");
  });

  it("the canon check warns when a destroyed item turns up again", () => {
    const w = canonCheck({
      output: "Tom drew Dawnblade and charged.",
      established: "",
      bible: { characters: [], keyDetails: "", items: [sword] },
      chapterPosition: at(2),
    });
    expect(w.map((x) => x.kind)).toContain("item");
    expect(w.find((x) => x.kind === "item")!.message).toMatch(/destroyed/);
    // Before it broke: fine.
    expect(canonCheck({ output: "Tom drew Dawnblade.", established: "", bible: { characters: [], keyDetails: "", items: [sword] }, chapterPosition: at(0) })).toEqual([]);
  });

  it("states survive save/load and junk is dropped", () => {
    expect(normalizeItemStates({ states: [{ fromDocumentId: "d1", state: "weird" }, { state: "lost" }] }).states).toEqual([
      expect.objectContaining({ fromDocumentId: "d1", state: "active" }),
    ]);
    const data = emptyStoryBibleData();
    data.items = [sword];
    expect(parseBibleData(JSON.stringify(data)).items[0]!.states![0]!.state).toBe("destroyed");
  });
});
