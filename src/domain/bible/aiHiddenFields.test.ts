import { describe, expect, it } from "vitest";
import {
  isAiFieldHidden,
  migrateCharacter,
  migrateLocation,
  parseBibleData,
  relationshipAiHiddenKey,
  toggleAiHiddenField,
} from "@/domain/bible/types";

describe("aiHiddenFields helpers", () => {
  it("isAiFieldHidden is false for missing/empty", () => {
    expect(isAiFieldHidden(undefined, "personality")).toBe(false);
    expect(isAiFieldHidden([], "personality")).toBe(false);
  });

  it("isAiFieldHidden is true when key present", () => {
    expect(isAiFieldHidden(["personality", "appearance"], "personality")).toBe(
      true,
    );
    expect(isAiFieldHidden(["personality"], "appearance")).toBe(false);
  });

  it("toggleAiHiddenField adds and removes keys", () => {
    expect(toggleAiHiddenField(undefined, "personality")).toEqual([
      "personality",
    ]);
    expect(toggleAiHiddenField(["personality"], "personality")).toEqual([]);
    expect(toggleAiHiddenField(["personality"], "appearance")).toEqual([
      "personality",
      "appearance",
    ]);
  });

  it("relationshipAiHiddenKey uses targetId", () => {
    expect(relationshipAiHiddenKey("c2")).toBe("rel:c2");
    expect(relationshipAiHiddenKey("")).toBe("rel:");
  });
});

describe("migrate + parse aiHiddenFields", () => {
  it("migrateCharacter keeps valid aiHiddenFields and drops junk", () => {
    const c = migrateCharacter({
      id: "c1",
      name: "Ada",
      aiHiddenFields: ["personality", "", 42 as unknown as string, "rel:c2"],
    });
    expect(c.aiHiddenFields).toEqual(["personality", "rel:c2"]);
  });

  it("migrateCharacter omits empty aiHiddenFields", () => {
    const c = migrateCharacter({ id: "c1", name: "Ada" });
    expect(c.aiHiddenFields).toBeUndefined();
  });

  it("migrateLocation keeps notes hide key", () => {
    const loc = migrateLocation({
      id: "l1",
      name: "Lake",
      notes: "deep",
      aiHiddenFields: ["notes"],
    });
    expect(loc.aiHiddenFields).toEqual(["notes"]);
  });

  it("parseBibleData round-trips aiHiddenFields on characters and locations", () => {
    const data = parseBibleData(
      JSON.stringify({
        characters: [
          {
            id: "c1",
            name: "Ada",
            role: "Protagonist",
            personality: "secret",
            appearance: "",
            alwaysInclude: true,
            aiHiddenFields: ["personality", "rel:c9"],
          },
        ],
        world: {
          locations: [
            {
              id: "l1",
              name: "Harbor",
              notes: "spoiler dock",
              aiHiddenFields: ["notes"],
            },
          ],
        },
      }),
    );
    expect(data.characters[0]!.aiHiddenFields).toEqual([
      "personality",
      "rel:c9",
    ]);
    expect(data.world.locations[0]!.aiHiddenFields).toEqual(["notes"]);
  });
});
