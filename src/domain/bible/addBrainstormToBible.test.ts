import { describe, expect, it } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { applyBrainstormIdeaToBible } from "@/domain/bible/addBrainstormToBible";

describe("applyBrainstormIdeaToBible", () => {
  it("adds characters for characters category", () => {
    const { data, note } = applyBrainstormIdeaToBible(
      emptyStoryBibleData(),
      "Mira the cartographer\nLoves maps",
      "characters",
    );
    expect(data.characters).toHaveLength(1);
    expect(data.characters[0].name).toBe("Mira the cartographer");
    expect(data.characters[0].relationshipLinks).toEqual([]);
    expect(data.characters[0]).not.toHaveProperty("voiceSample");
    expect(note).toContain("Character");
  });

  it("adds places for places category", () => {
    const { data } = applyBrainstormIdeaToBible(
      emptyStoryBibleData(),
      "Glass Harbor",
      "places",
    );
    expect(data.world.locations[0].name).toBe("Glass Harbor");
  });

  it("appends plot beats", () => {
    const { data } = applyBrainstormIdeaToBible(
      emptyStoryBibleData(),
      "The bridge collapses mid-escape",
      "plot-points",
    );
    expect(data.plot.beats).toHaveLength(1);
    expect(data.plot.synopsis).toContain("bridge collapses");
  });

  it("stores dialogue in key details", () => {
    const { data, note } = applyBrainstormIdeaToBible(
      emptyStoryBibleData(),
      '"I never trusted the river."',
      "dialogue",
    );
    expect(data.keyDetails).toContain("dialogue");
    expect(note).toContain("Key Details");
  });
});
