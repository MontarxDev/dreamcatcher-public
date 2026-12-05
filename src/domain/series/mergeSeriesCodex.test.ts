import { describe, expect, it } from "vitest";
import {
  emptyStoryBibleData,
  type StoryBibleData,
} from "@/domain/bible/types";
import {
  formatSeriesTimelineForPrompt,
  mergeSeriesCodexIntoBible,
} from "@/domain/series/mergeSeriesCodex";
import type { SeriesCodex } from "@/domain/series/types";

function char(
  id: string,
  name: string,
  role = "Supporting",
): StoryBibleData["characters"][0] {
  return {
    id,
    name,
    role,
    species: "",
    humanoidForm: false,
    personality: "",
    appearance: "",
    relationshipLinks: [],
    alwaysInclude: role === "Protagonist",
    protected: false,
    portraitImageIds: [],
  };
}

function sampleSeries(): SeriesCodex {
  return {
    characters: [
      char("sc1", "Aria", "Protagonist"),
      char("sc2", "Local Only Dup", "Supporting"),
    ],
    customCharacterRoles: ["Herald"],
    world: {
      locations: [
        { id: "sl1", name: "Capital", notes: "series capital" },
        { id: "sl2", name: "Village", notes: "dup" },
      ],
      magicRules: "Magic costs blood",
      timeline: "Year 900 — empire falls",
    },
  };
}

describe("mergeSeriesCodexIntoBible", () => {
  it("returns project unchanged when series is null", () => {
    const project = emptyStoryBibleData();
    project.characters = [char("p1", "Bob")];
    expect(mergeSeriesCodexIntoBible(project, null)).toBe(project);
  });

  it("appends series characters not present by name; skips name collisions", () => {
    const project = emptyStoryBibleData();
    project.characters = [char("p1", "Local Only Dup", "Protagonist")];
    const merged = mergeSeriesCodexIntoBible(project, sampleSeries());
    const names = merged.characters.map((c) => c.name);
    expect(names).toContain("Aria");
    expect(names.filter((n) => n === "Local Only Dup")).toHaveLength(1);
    // Project wins identity
    expect(
      merged.characters.find((c) => c.name === "Local Only Dup")?.id,
    ).toBe("p1");
    // Series id is prefixed
    expect(merged.characters.find((c) => c.name === "Aria")?.id).toBe(
      "series:sc1",
    );
  });

  it("appends series locations without overwriting project same-name", () => {
    const project = emptyStoryBibleData();
    project.world.locations = [
      { id: "pl1", name: "Village", notes: "book village" },
    ];
    const merged = mergeSeriesCodexIntoBible(project, sampleSeries());
    const villages = merged.world.locations.filter((l) => l.name === "Village");
    expect(villages).toHaveLength(1);
    expect(villages[0]!.notes).toBe("book village");
    expect(merged.world.locations.some((l) => l.name === "Capital")).toBe(
      true,
    );
  });

  it("combines magic rules and timeline without dropping project text", () => {
    const project = emptyStoryBibleData();
    project.world.magicRules = "No teleport";
    project.world.timeline = "Book 2 starts";
    const merged = mergeSeriesCodexIntoBible(project, sampleSeries());
    expect(merged.world.magicRules).toContain("No teleport");
    expect(merged.world.magicRules).toContain("Magic costs blood");
    expect(merged.world.timeline).toContain("Book 2 starts");
    expect(merged.world.timeline).toContain("Year 900");
  });

  it("fills empty project magic/timeline from series", () => {
    const project = emptyStoryBibleData();
    const merged = mergeSeriesCodexIntoBible(project, sampleSeries());
    expect(merged.world.magicRules).toBe("Magic costs blood");
    expect(merged.world.timeline).toBe("Year 900 — empire falls");
  });
});

describe("formatSeriesTimelineForPrompt", () => {
  it("formats entries and filters by prior project ids", () => {
    const text = formatSeriesTimelineForPrompt(
      [
        { title: "Empire falls", summary: "war ends", projectId: "b1" },
        { title: "Hero leaves", summary: "to sea", projectId: "b2" },
        { title: "Untagged", summary: "myth" },
      ],
      {
        priorProjectIds: ["b1"],
        projectNames: { b1: "Book One" },
      },
    );
    expect(text).toContain("Empire falls");
    expect(text).toContain("Book One");
    expect(text).toContain("Untagged");
    expect(text).not.toContain("Hero leaves");
  });
});
