import { describe, expect, it } from "vitest";
import {
  collectCustomCharacterRoles,
  migrateCharacter,
  parseBibleData,
} from "@/domain/bible/types";
import {
  groupCharactersByRole,
  sortCharactersByRole,
} from "@/domain/bible/characterRoles";
import type { BibleCharacter } from "@/domain/bible/types";

describe("migrateCharacter", () => {
  it("moves legacy relationships string into a general link", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Ada",
      relationships: "hates Bob",
    });
    expect(c.relationshipLinks).toEqual([
      { targetId: "", note: "hates Bob" },
    ]);
    expect(c).not.toHaveProperty("voiceSample");
  });

  it("keeps portraitDataUrl", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Ada",
      portraitDataUrl: "data:image/png;base64,AA==",
    });
    expect(c.portraitDataUrl).toBe("data:image/png;base64,AA==");
  });

  it("defaults alwaysInclude by role (Q5)", () => {
    const supporting = migrateCharacter({
      id: "s1",
      name: "Extra",
      role: "Supporting",
    });
    expect(supporting.alwaysInclude).toBe(false);

    const protag = migrateCharacter({
      id: "p1",
      name: "Hero",
      role: "Protagonist",
    });
    expect(protag.alwaysInclude).toBe(true);

    const explicit = migrateCharacter({
      id: "s2",
      name: "Pinned",
      role: "Supporting",
      alwaysInclude: true,
    });
    expect(explicit.alwaysInclude).toBe(true);
  });
});

describe("parseBibleData", () => {
  it("migrates characters and collects custom roles", () => {
    const data = parseBibleData(
      JSON.stringify({
        characters: [
          {
            id: "c1",
            name: "Villain",
            role: "Warlord",
            personality: "",
            appearance: "",
            voiceSample: "growl",
            relationships: "fears the hero",
            alwaysInclude: true,
          },
        ],
      }),
    );
    expect(data.customCharacterRoles).toContain("Warlord");
    expect(data.characters[0].relationshipLinks[0].note).toBe(
      "fears the hero",
    );
    expect(data.characters[0]).not.toHaveProperty("voiceSample");
  });
});

describe("sortCharactersByRole", () => {
  const chars: BibleCharacter[] = [
    {
      id: "1",
      name: "Zed",
      role: "Supporting",
      species: "",
      humanoidForm: false,
      personality: "",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
    {
      id: "2",
      name: "Ann",
      role: "Protagonist",
      species: "",
      humanoidForm: false,
      personality: "",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
    {
      id: "3",
      name: "Bob",
      role: "Warlord",
      species: "",
      humanoidForm: false,
      personality: "",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
    {
      id: "4",
      name: "Eve",
      role: "Antagonist",
      species: "",
      humanoidForm: false,
      personality: "",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
    {
      id: "5",
      name: "Oak",
      role: "Other",
      species: "",
      humanoidForm: false,
      personality: "",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
  ];

  it("orders presets then customs then Other", () => {
    const sorted = sortCharactersByRole(chars);
    expect(sorted.map((c) => c.role)).toEqual([
      "Protagonist",
      "Antagonist",
      "Supporting",
      "Warlord",
      "Other",
    ]);
  });

  it("groups by role", () => {
    const groups = groupCharactersByRole(chars);
    expect(groups.map((g) => g.role)).toEqual([
      "Protagonist",
      "Antagonist",
      "Supporting",
      "Warlord",
      "Other",
    ]);
  });

  it("collectCustomCharacterRoles ignores presets", () => {
    expect(
      collectCustomCharacterRoles(chars, ["Warlord", "Protagonist"]),
    ).toEqual(["Warlord"]);
  });
});
