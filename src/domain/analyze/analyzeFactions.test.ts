import { describe, expect, it } from "vitest";
import { parseChunkExtract } from "@/domain/analyze/parseExtractJson";
import {
  emptyEntityMemory,
  formatEntityBrief,
  mergeChunkIntoMemory,
  seedMemoryFromBible,
} from "@/domain/analyze/entityMemory";
import { dropTitleOnlyNames } from "@/domain/analyze/titleGrounding";
import { buildPassAPrompt } from "@/domain/analyze/buildAnalyzePrompt";
import { DEFAULT_ANALYZE_SURFACES_QUICK, emptyChunkExtract } from "@/domain/analyze/types";
import { memoryCounts, formatMemoryCounts } from "@/domain/analyze/analyzeLogMetrics";
import { emptyStoryBibleData, newEmptyCharacter, newEmptyFaction } from "@/domain/bible/types";

const char = (name: string, role = "Supporting", personality = "") => ({
  name,
  aliases: [],
  role,
  species: "",
  humanoidForm: null,
  personality,
  appearance: "",
  relationships: [],
});

describe("Analyze extract: factions", () => {
  it("parses an optional factions list", () => {
    const ex = parseChunkExtract(
      JSON.stringify({
        characters: [char("Mara")],
        factions: [
          { name: "Iron Company", type: "company", notes: "mercenaries", members: ["Mara", ""] },
          { name: "", type: "x" },
        ],
      }),
    );
    expect(ex.characters.map((c) => c.name)).toEqual(["Mara"]);
    expect(ex.factions).toEqual([
      { name: "Iron Company", aliases: [], type: "company", notes: "mercenaries", members: ["Mara"] },
    ]);
  });

  it("older extracts without factions still parse", () => {
    const ex = parseChunkExtract(JSON.stringify({ characters: [char("Mara")] }));
    expect(ex.factions).toEqual([]);
    expect(ex.characters).toHaveLength(1);
  });

  it("moves group-named characters and group role hints into factions", () => {
    const ex = parseChunkExtract(
      JSON.stringify({
        characters: [
          char("Old Guild", "Other", "keeps the ledgers"),
          char("The Grey Wardens", "faction", "watchers"),
          char("Captain Hale", "Supporting"),
        ],
        factions: [{ name: "old guild", notes: "ancient" }],
      }),
    );
    expect(ex.characters.map((c) => c.name)).toEqual(["Captain Hale"]);
    expect(ex.factions.map((f) => f.name)).toEqual(["old guild", "The Grey Wardens"]);
    const guild = ex.factions[0]!;
    expect(guild.notes).toContain("ancient");
    expect(guild.notes).toContain("keeps the ledgers");
    expect(guild.type).toBe("guild");
  });
});

describe("Analyze extract: membership from relationships", () => {
  it("a member-like relationship to a group becomes membership; other notes stay", () => {
    const ex = parseChunkExtract(
      JSON.stringify({
        characters: [
          { ...char("Mara"), relationships: [{ targetName: "Iron Company", note: "sworn member" }, { targetName: "Tobin", note: "friend" }] },
          { ...char("Tobin"), relationships: [{ targetName: "the Iron Company", note: "hunted by them" }] },
        ],
        factions: [{ name: "Iron Company", type: "company" }],
      }),
    );
    expect(ex.factions[0]!.members).toEqual(["Mara"]);
    expect(ex.characters[0]!.relationships).toEqual([{ targetName: "Tobin", note: "friend" }]);
    expect(ex.characters[1]!.relationships).toEqual([{ targetName: "the Iron Company", note: "hunted by them" }]);
  });
});

describe("entity memory: factions", () => {
  it("seeds factions from the Bible with member names", () => {
    const bible = emptyStoryBibleData();
    const mara = { ...newEmptyCharacter(), name: "Mara" };
    bible.characters.push(mara);
    bible.factions.push(
      newEmptyFaction({ name: "Iron Company", aliases: ["the Company"], type: "company", description: "sellswords", memberIds: [mara.id, "gone"] }),
    );
    const mem = seedMemoryFromBible(bible);
    expect(mem.factions).toEqual([
      { name: "Iron Company", aliases: ["the Company"], type: "company", notes: "sellswords", members: ["Mara"] },
    ]);
  });

  it("merges factions by name or alias without overwriting", () => {
    let mem = emptyEntityMemory();
    const a = emptyChunkExtract();
    a.factions.push({ name: "Iron Company", aliases: ["the Company"], type: "", notes: "sellswords", members: ["Mara"] });
    mem = mergeChunkIntoMemory(mem, a);
    const b = emptyChunkExtract();
    b.factions.push({ name: "The Company", aliases: [], type: "company", notes: "paid in iron", members: ["Mara", "Tobin"] });
    mem = mergeChunkIntoMemory(mem, b);
    expect(mem.factions).toHaveLength(1);
    const f = mem.factions[0]!;
    expect(f.type).toBe("company");
    expect(f.notes).toContain("sellswords");
    expect(f.notes).toContain("paid in iron");
    expect(f.members).toEqual(["Mara", "Tobin"]);
  });

  it("membership in a seeded faction is recorded, not kept as a character link", () => {
    const bible = emptyStoryBibleData();
    bible.factions.push(newEmptyFaction({ name: "Iron Company" }));
    const ex = emptyChunkExtract();
    ex.characters.push({ ...char("Mara"), relationships: [{ targetName: "The Iron Company", note: "joined last winter" }] });
    const mem = mergeChunkIntoMemory(seedMemoryFromBible(bible), ex);
    expect(mem.factions[0]!.members).toEqual(["Mara"]);
    expect(mem.characters.find((c) => c.name === "Mara")!.relationships).toEqual([]);
  });

  it("lists factions in the known-entities brief and memory counts", () => {
    const mem = emptyEntityMemory();
    mem.factions.push({ name: "Iron Company", aliases: [], type: "company", notes: "", members: [] });
    expect(formatEntityBrief(mem)).toContain("- Faction: Iron Company (company)");
    expect(formatMemoryCounts(memoryCounts(mem))).toContain("factions=1");
  });

  it("drops title-only faction names", () => {
    const ex = emptyChunkExtract();
    ex.factions.push({ name: "Iron Company", aliases: [], type: "", notes: "", members: [] });
    const out = dropTitleOnlyNames(ex, "Chapter 3: The Iron Company", "Mara rode north alone.");
    expect(out.extract.factions).toEqual([]);
    expect(out.dropped).toContain("Iron Company");
  });
});

describe("Pass A prompt", () => {
  it("asks for groups as factions (full and abbreviated schema)", () => {
    const base = {
      depth: "quick" as const,
      surfaces: DEFAULT_ANALYZE_SURFACES_QUICK,
      entityBrief: "",
      digestBrief: "",
      chunkTitle: "Ch 1",
      chunkText: "text",
    };
    const full = buildPassAPrompt(base).user;
    expect(full).toContain('"factions"');
    const abbrev = buildPassAPrompt({ ...base, schemaDetail: "abbrev" }).user;
    expect(abbrev).toContain("factions[{name,type,notes,members[]}]");
    expect(buildPassAPrompt(base).system).toMatch(/groups.*factions/i);
  });
});
