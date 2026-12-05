import { describe, expect, it } from "vitest";
import {
  emptyEntityMemory,
  formatEntityBrief,
  mergeChunkIntoMemory,
  seedMemoryFromBible,
} from "@/domain/analyze/entityMemory";
import { emptyChunkExtract } from "@/domain/analyze/types";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

describe("entityMemory", () => {
  it("seeds from bible", () => {
    const bible = emptyStoryBibleData();
    bible.characters.push({
      ...newEmptyCharacter(),
      name: "Ada",
      role: "Protagonist",
    });
    bible.world.locations = [{ id: "loc1", name: "London", notes: "foggy" }];
    const mem = seedMemoryFromBible(bible);
    expect(mem.characters[0].name).toBe("Ada");
    expect(mem.locations[0].name).toBe("London");
  });

  it("merges characters by name and aliases", () => {
    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    ex.characters.push({
      name: "Ada",
      aliases: ["A.L."],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "",
      relationships: [],
    });
    mem = mergeChunkIntoMemory(mem, ex);
    const ex2 = emptyChunkExtract();
    ex2.characters.push({
      name: "A.L.",
      aliases: [],
      role: "",
      species: "",
      humanoidForm: null,
      personality: "curious",
      appearance: "dark hair",
      relationships: [{ targetName: "Charles", note: "colleagues" }],
    });
    mem = mergeChunkIntoMemory(mem, ex2);
    expect(mem.characters).toHaveLength(1);
    expect(mem.characters[0].personality).toContain("brilliant");
    expect(mem.characters[0].personality).toContain("curious");
    expect(mem.characters[0].appearance).toBe("dark hair");
  });

  it("formats brief under budget", () => {
    const mem = emptyEntityMemory();
    mem.characters.push({
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "",
      humanoidForm: null,
      personality: "smart",
      appearance: "",
      relationships: [],
    });
    const brief = formatEntityBrief(mem, 50);
    expect(brief).toContain("Ada");
  });

  it("includes aliases and relationships in entity brief", () => {
    const mem = emptyEntityMemory();
    mem.characters.push({
      name: "Ada",
      aliases: ["A.L.", "Countess"],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "",
      relationships: [{ targetName: "Charles", note: "colleagues" }],
    });
    mem.travels.push({
      fromName: "London",
      toName: "Paris",
      kind: "road",
      label: "",
    });
    const brief = formatEntityBrief(mem, 200);
    expect(brief).toContain("aka A.L.");
    expect(brief).toContain("Charles");
    expect(brief).toContain("colleagues");
    expect(brief).toContain("London");
    expect(brief).toContain("Paris");
  });
});
