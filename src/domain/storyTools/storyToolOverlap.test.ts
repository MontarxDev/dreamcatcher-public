import { describe, expect, it } from "vitest";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";
import {
  FIRST_CLASS_TOOL_OVERLAPS,
  formatOverlapDescription,
  groupStoryToolsByOverlap,
  isOverlapDescription,
  overlapBadgeLabel,
  overlapGroupHeading,
  type FirstClassToolOverlap,
} from "@/domain/storyTools/storyToolOverlap";

/** Story tools that intentionally approximate a first-class tool. */
const EXPECTED_OVERLAPS: Record<string, FirstClassToolOverlap> = {
  "beta-reader": "Feedback",
  "reader-reaction": "Feedback",
  "plot-holes": "Continuity",
  "chapter-summary": "Shrink Ray",
  "dialogue-polish": "Rewrite",
  "inner-monologue": "Rewrite",
  "world-detail": "Rewrite",
};

describe("story-tool-overlap-labels: formatOverlapDescription", () => {
  it("builds Like {tool} — {angle} copy", () => {
    expect(formatOverlapDescription("Feedback", "alternate voice")).toBe(
      "Like Feedback — alternate voice",
    );
    expect(formatOverlapDescription("Shrink Ray", "clean synopsis prose")).toBe(
      "Like Shrink Ray — clean synopsis prose",
    );
  });

  it("trims angle and handles empty angle", () => {
    expect(formatOverlapDescription("Rewrite", "  dialogue only  ")).toBe(
      "Like Rewrite — dialogue only",
    );
    expect(formatOverlapDescription("Continuity", "   ")).toBe("Like Continuity");
  });

  it("does not double-prefix an already-formatted angle", () => {
    expect(
      formatOverlapDescription("Feedback", "Like Feedback — alternate voice"),
    ).toBe("Like Feedback — alternate voice");
  });
});

describe("story-tool-overlap-labels: isOverlapDescription", () => {
  it("accepts em dash, en dash, and hyphen separators", () => {
    expect(isOverlapDescription("Like Feedback — alternate voice", "Feedback")).toBe(
      true,
    );
    expect(isOverlapDescription("Like Shrink Ray – beats synopsis", "Shrink Ray")).toBe(
      true,
    );
    expect(isOverlapDescription("Like Rewrite - dialogue only", "Rewrite")).toBe(true);
  });

  it("rejects plain descriptions without Like prefix", () => {
    expect(isOverlapDescription("Honest reader reactions.")).toBe(false);
    expect(isOverlapDescription("Like Feedback")).toBe(false);
  });
});

describe("story-tool-overlap-labels: builtins never deleted + clear labels", () => {
  it("keeps the full curated builtin set (no deletions)", () => {
    expect(BUILTIN_STORY_TOOLS.length).toBeGreaterThanOrEqual(12);
    const ids = BUILTIN_STORY_TOOLS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.keys(EXPECTED_OVERLAPS)) {
      expect(ids).toContain(id);
    }
    // Non-overlapping curated tools still present
    for (const id of [
      "talk-character",
      "to-screenplay",
      "character-poem",
      "raise-stakes",
      "title-ideas",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("marks expected overlap tools with overlapsTool", () => {
    for (const [id, tool] of Object.entries(EXPECTED_OVERLAPS)) {
      const t = BUILTIN_STORY_TOOLS.find((x) => x.id === id);
      expect(t, id).toBeDefined();
      expect(t!.overlapsTool).toBe(tool);
    }
  });

  it("overlap tool descriptions use Like {tool} — alternate angle", () => {
    for (const [id, tool] of Object.entries(EXPECTED_OVERLAPS)) {
      const t = BUILTIN_STORY_TOOLS.find((x) => x.id === id)!;
      expect(
        isOverlapDescription(t.description, tool),
        `${id}: ${t.description}`,
      ).toBe(true);
      // Distinct angle after the dash (not empty)
      const after = t.description.split(/[—–-]/).slice(1).join("-").trim();
      expect(after.length).toBeGreaterThan(3);
    }
  });

  it("beta-reader explicitly signals alternate Feedback voice", () => {
    const t = BUILTIN_STORY_TOOLS.find((x) => x.id === "beta-reader")!;
    expect(t.description.toLowerCase()).toMatch(/like feedback/);
    expect(t.description.toLowerCase()).toMatch(/alternate|beta|voice|reader/);
  });

  it("does not mark unique brainstorm/utility tools as overlaps", () => {
    for (const id of [
      "talk-character",
      "to-screenplay",
      "character-poem",
      "raise-stakes",
      "title-ideas",
    ]) {
      const t = BUILTIN_STORY_TOOLS.find((x) => x.id === id)!;
      expect(t.overlapsTool, id).toBeUndefined();
    }
  });

  it("every overlapsTool value is a known first-class tool", () => {
    for (const t of BUILTIN_STORY_TOOLS) {
      if (t.overlapsTool) {
        expect(FIRST_CLASS_TOOL_OVERLAPS).toContain(t.overlapsTool);
      }
    }
  });
});

describe("story-tool-overlap-labels: soft grouping", () => {
  it("groups by tool order then rest; never drops tools", () => {
    const groups = groupStoryToolsByOverlap(BUILTIN_STORY_TOOLS);
    const flat = groups.flatMap((g) => g.tools);
    expect(flat.map((t) => t.id).sort()).toEqual(
      BUILTIN_STORY_TOOLS.map((t) => t.id).sort(),
    );

    const feedback = groups.find((g) => g.tool === "Feedback");
    expect(feedback?.tools.map((t) => t.id)).toEqual([
      "beta-reader",
      "reader-reaction",
    ]);
    expect(feedback?.heading).toBe(overlapGroupHeading("Feedback"));

    const continuity = groups.find((g) => g.tool === "Continuity");
    expect(continuity?.tools.map((t) => t.id)).toEqual(["plot-holes"]);

    const shrink = groups.find((g) => g.tool === "Shrink Ray");
    expect(shrink?.tools.map((t) => t.id)).toEqual(["chapter-summary"]);

    const rewrite = groups.find((g) => g.tool === "Rewrite");
    expect(rewrite?.tools.map((t) => t.id).sort()).toEqual(
      ["dialogue-polish", "inner-monologue", "world-detail"].sort(),
    );

    const rest = groups.find((g) => g.tool === null);
    expect(rest?.heading).toBe("More tools");
    expect(rest?.tools.length).toBeGreaterThan(0);
    expect(rest?.tools.every((t) => !t.overlapsTool)).toBe(true);
  });

  it("omits empty tool buckets", () => {
    const onlyRest = groupStoryToolsByOverlap(
      BUILTIN_STORY_TOOLS.filter((t) => !t.overlapsTool),
    );
    expect(onlyRest).toHaveLength(1);
    expect(onlyRest[0].tool).toBeNull();
  });

  it("overlapBadgeLabel is null when no overlap", () => {
    expect(overlapBadgeLabel(undefined)).toBeNull();
    expect(overlapBadgeLabel("Feedback")).toBe("Like Feedback");
  });
});
