import { describe, expect, it } from "vitest";
import {
  emptyStoryBibleData,
  migrateLocation,
  parseBibleData,
  type StoryBibleData,
} from "@/domain/bible/types";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { buildHoverLookup } from "@/domain/bible/bibleHoverBlurb";
import { shouldIncludeLocation } from "@/domain/prompt/formatBibleForPrompt";
import { buildNameIndex } from "@/domain/bibleSync/applyPolicy";
import { knownNamesFromBible } from "@/domain/bibleSync/harvestProperNames";

function bibleWithHarbor(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.world.locations = [
    { id: "l1", name: "Old Harbor", notes: "Fishing docks.", aliases: ["the Docks"] },
  ];
  return d;
}

describe("location aliases (optional schema field)", () => {
  it("migrates aliases: trimmed, deduped, blank dropped; absent stays absent", () => {
    const loc = migrateLocation({
      id: "l1",
      name: "Old Harbor",
      notes: "",
      aliases: [" the Docks ", "", "the docks", "Harbor Row"],
    } as Parameters<typeof migrateLocation>[0]);
    expect(loc.aliases).toEqual(["the Docks", "Harbor Row"]);
    const plain = migrateLocation({ id: "l2", name: "Mill", notes: "" });
    expect("aliases" in plain).toBe(false);
  });

  it("parseBibleData keeps location aliases (old JSON without them still loads)", () => {
    const data = parseBibleData(
      JSON.stringify({
        world: { locations: [{ id: "l1", name: "Old Harbor", notes: "", aliases: ["the Docks"] }] },
      }),
    );
    expect(data.world.locations[0]!.aliases).toEqual(["the Docks"]);
    const old = parseBibleData(
      JSON.stringify({ world: { locations: [{ id: "l1", name: "Old Harbor", notes: "" }] } }),
    );
    expect(old.world.locations[0]!.aliases).toBeUndefined();
  });

  it("aliases count as known names (mentions, hover, name index, harvest)", () => {
    const d = bibleWithHarbor();
    expect(collectBibleEntityNames(d)).toContain("the Docks");
    expect(buildHoverLookup(d).get("the docks")).toBeTruthy();
    expect(buildNameIndex(d).exact("The Docks")).toEqual([{ entity: "location", id: "l1" }]);
    expect(knownNamesFromBible(d).has("the docks")).toBe(true);
  });

  it("mention gate includes a location referenced only by its alias", () => {
    const loc = bibleWithHarbor().world.locations[0]!;
    expect(
      shouldIncludeLocation(loc, {
        contextText: "They met down at the Docks at dawn.",
        locationCount: 999,
      }),
    ).toBe(true);
  });
});
