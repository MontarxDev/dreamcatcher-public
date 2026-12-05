import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
} from "@/domain/bible/types";
import {
  csvImportSummary,
  detectCsvKind,
  importBibleCsv,
  parseCsv,
} from "@/domain/import/importBibleCsv";

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: { getState: () => bibleState },
}));

describe("parseCsv", () => {
  it("handles BOM, CRLF, quoted commas, escaped quotes and quoted newlines", () => {
    const rows = parseCsv('\uFEFFname,notes\r\n"Iron, Inc.","says ""hi""\nand leaves"\r\n\r\nB,x\r\n');
    expect(rows).toEqual([
      ["name", "notes"],
      ["Iron, Inc.", 'says "hi"\nand leaves'],
      ["B", "x"],
    ]);
  });
});

describe("detectCsvKind", () => {
  it("keeps the old character / location detection and adds factions", () => {
    expect(detectCsvKind(["name", "role", "personality"])).toBe("characters");
    expect(detectCsvKind(["name", "notes"])).toBe("locations");
    expect(detectCsvKind(["location", "description"])).toBe("locations");
    expect(detectCsvKind(["name", "type", "description", "goals"])).toBe("factions");
    expect(detectCsvKind(["faction", "members"])).toBe("factions");
    expect(detectCsvKind(["name", "role", "notes"])).toBe("characters");
  });
});

describe("importBibleCsv: factions", () => {
  beforeEach(() => {
    bibleState.data = emptyStoryBibleData();
  });

  it("imports a factions CSV with members, aliases, allies and rivals", () => {
    const mara = newEmptyCharacter({ name: "Mara Voss", aliases: ["Mara"] });
    bibleState.data.characters.push(mara);
    bibleState.data.factions.push(newEmptyFaction({ name: "Harbor Watch" }));
    const csv = [
      "name,type,description,goals,members,aliases,allies,rivals",
      'Iron Company,company,"Sellswords, paid in iron",Win the war,Mara; Nobody,the Company,,Harbor Watch',
      "Order of the Heron,order,Monks,,,Herons,Iron Company,",
    ].join("\n");
    const r = importBibleCsv(csv);
    expect(r).toMatchObject({ added: 2, skipped: 0, byKind: { factions: 2, characters: 0, locations: 0 } });
    expect(r.unknownMembers).toEqual(["Nobody"]);
    const iron = bibleState.data.factions.find((f) => f.name === "Iron Company")!;
    const heron = bibleState.data.factions.find((f) => f.name === "Order of the Heron")!;
    const watch = bibleState.data.factions.find((f) => f.name === "Harbor Watch")!;
    expect(iron).toMatchObject({
      type: "company",
      description: "Sellswords, paid in iron",
      goals: "Win the war",
      aliases: ["the Company"],
      memberIds: [mara.id],
    });
    expect(iron.rivalIds).toEqual([watch.id]);
    expect(watch.rivalIds).toEqual([iron.id]);
    expect(heron.allyIds).toEqual([iron.id]);
    expect(iron.allyIds).toEqual([heron.id]);
    expect(heron.aliases).toEqual(["Herons"]);
  });

  it("skips factions that already exist (name or alias, ignoring 'the')", () => {
    bibleState.data.factions.push(newEmptyFaction({ name: "Iron Company", aliases: ["Ironmen"] }));
    const r = importBibleCsv("name,type,goals\nThe Iron Company,company,x\nIronmen,,\nGuild of Glass,guild,\n", "factions");
    expect(r).toMatchObject({ added: 1, skipped: 2 });
    expect(bibleState.data.factions.map((f) => f.name)).toEqual(["Iron Company", "Guild of Glass"]);
  });

  it("imports a mixed CSV with a section column", () => {
    const csv = [
      "section,name,role,notes",
      "character,Ada,Protagonist,brilliant",
      "location,London,,foggy",
      "faction,Iron Company,,sellswords",
      "world,Bath,,spa town",
      ",Charles,Mentor,patient",
    ].join("\n");
    const r = importBibleCsv(csv);
    expect(r.byKind).toEqual({ characters: 2, locations: 2, factions: 1 });
    expect(bibleState.data.characters.map((c) => c.name)).toEqual(["Ada", "Charles"]);
    expect(bibleState.data.world.locations.map((l) => l.name)).toEqual(["London", "Bath"]);
    expect(bibleState.data.factions[0]).toMatchObject({ name: "Iron Company", description: "sellswords" });
  });

  it("imports section blocks, each with its own header row", () => {
    const csv = [
      "[Characters]",
      "name,role,personality",
      "Ada,Protagonist,brilliant",
      "",
      "# Factions",
      "name,type,members",
      "Iron Company,company,Ada",
      "Locations:",
      "name,notes",
      "London,foggy",
    ].join("\n");
    const r = importBibleCsv(csv);
    expect(r.byKind).toEqual({ characters: 1, locations: 1, factions: 1 });
    const ada = bibleState.data.characters[0]!;
    expect(bibleState.data.factions[0]!.memberIds).toEqual([ada.id]);
  });

  it("routes group-named character rows and legacy 'Faction / organization' World rows to Factions", () => {
    const r1 = importBibleCsv("name,role,personality\nOld Guild,Other,keeps ledgers\nAda,Protagonist,\n", "characters");
    expect(r1.byKind).toEqual({ characters: 1, locations: 0, factions: 1 });
    expect(bibleState.data.characters.map((c) => c.name)).toEqual(["Ada"]);
    expect(bibleState.data.factions[0]).toMatchObject({ name: "Old Guild", type: "guild", description: "keeps ledgers" });

    const r2 = importBibleCsv('name,notes\nIron Company,"Faction / organization — sellswords"\nLondon,foggy\n', "locations");
    expect(r2.byKind).toEqual({ characters: 0, locations: 1, factions: 1 });
    expect(bibleState.data.world.locations.map((l) => l.name)).toEqual(["London"]);
    expect(bibleState.data.factions[1]).toMatchObject({ name: "Iron Company", description: "sellswords" });
  });

  it("old character / location CSVs import exactly as before", () => {
    const r = importBibleCsv("name,role,personality,appearance\nAda,,brilliant,tall\n", "characters");
    expect(r).toMatchObject({ added: 1, skipped: 0 });
    expect(bibleState.data.characters[0]).toMatchObject({ name: "Ada", role: "Supporting", personality: "brilliant", appearance: "tall" });
    importBibleCsv("location,description\nLondon,foggy\n", "locations");
    expect(bibleState.data.world.locations[0]).toMatchObject({ name: "London", notes: "foggy" });
    expect(bibleState.data.factions).toEqual([]);
  });

  it("rejects a CSV with no data rows and summarizes results per kind", () => {
    expect(() => importBibleCsv("name,role\n")).toThrow(/header row and at least one data row/);
    expect(
      csvImportSummary({ added: 3, skipped: 1, byKind: { characters: 2, locations: 0, factions: 1 }, unknownMembers: ["Nobody"] }),
    ).toBe("CSV: added 2 characters, 1 faction; skipped 1. Unknown members (add them as Characters first): Nobody.");
    expect(
      csvImportSummary({ added: 0, skipped: 2, byKind: { characters: 0, locations: 0, factions: 0 }, unknownMembers: [] }),
    ).toBe("CSV: nothing new added; skipped 2.");
  });
});
