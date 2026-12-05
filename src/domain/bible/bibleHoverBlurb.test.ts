import { describe, expect, it } from "vitest";
import {
  HOVER_BLURB_MAX,
  blurbForCharacter,
  blurbForLocation,
  blurbForMatchedName,
  buildHoverLookup,
  normalizeWhitespace,
  personalitySnippet,
  truncateWithEllipsis,
} from "@/domain/bible/bibleHoverBlurb";
import {
  emptyStoryBibleData,
  type BibleCharacter,
  type BibleLocation,
} from "@/domain/bible/types";

function char(patch: Partial<BibleCharacter>): BibleCharacter {
  return {
    id: "c1",
    name: "David",
    aliases: [],
    role: "Protagonist",
    species: "",
    humanoidForm: false,
    personality: "",
    appearance: "",
    relationshipLinks: [],
    alwaysInclude: true,
    protected: false,
    portraitImageIds: [],
    ...patch,
  };
}

function loc(patch: Partial<BibleLocation>): BibleLocation {
  return {
    id: "l1",
    name: "Harbor",
    notes: "",
    ...patch,
  };
}

describe("normalizeWhitespace / truncateWithEllipsis", () => {
  it("collapses whitespace", () => {
    expect(normalizeWhitespace("  a\n\tb  ")).toBe("a b");
  });

  it("caps at max and appends ellipsis", () => {
    const long = "x".repeat(200);
    const out = truncateWithEllipsis(long, HOVER_BLURB_MAX);
    expect(out.length).toBe(HOVER_BLURB_MAX);
    expect(out.endsWith("…")).toBe(true);
    expect(out.slice(0, -1)).toBe("x".repeat(HOVER_BLURB_MAX - 1));
  });
});

describe("personalitySnippet", () => {
  it("takes the first sentence when present", () => {
    expect(
      personalitySnippet("Brave and loyal. Also stubborn at times."),
    ).toBe("Brave and loyal.");
  });

  it("falls back to ~80 chars without a sentence end", () => {
    const long = "word ".repeat(30).trim();
    const snip = personalitySnippet(long);
    expect(snip.length).toBeLessThanOrEqual(80);
    expect(snip.endsWith("…")).toBe(true);
  });
});

describe("blurbForCharacter", () => {
  it("stitches rich character fields", () => {
    const blurb = blurbForCharacter(
      char({
        role: "Protagonist",
        species: "Elf",
        personality: "Quiet and watchful. Hides a temper.",
        relationshipLinks: [
          { targetId: "c2", note: "" },
          { targetId: "c3", note: "  Mentors  Mira  " },
        ],
      }),
    );
    expect(blurb).toBe(
      "Protagonist; Elf; Quiet and watchful.; Mentors Mira",
    );
  });

  it("skips human species", () => {
    const blurb = blurbForCharacter(
      char({
        role: "Antagonist",
        species: "Human",
        personality: "Cold.",
      }),
    );
    expect(blurb).toBe("Antagonist; Cold.");
    expect(blurb.toLowerCase()).not.toContain("human");
  });

  it("sparse with role → Role in Story Bible", () => {
    expect(blurbForCharacter(char({ role: "Mentor" }))).toBe(
      "Mentor in Story Bible",
    );
  });

  it("sparse without role → Story Bible character", () => {
    expect(blurbForCharacter(char({ role: "  " }))).toBe(
      "Story Bible character",
    );
  });

  it("caps total length at ~160", () => {
    const blurb = blurbForCharacter(
      char({
        role: "Protagonist",
        species: "Dragon",
        personality: "A".repeat(100),
        relationshipLinks: [
          { targetId: "x", note: "B".repeat(100) },
        ],
      }),
    );
    expect(blurb.length).toBeLessThanOrEqual(HOVER_BLURB_MAX);
    expect(blurb.endsWith("…")).toBe(true);
  });
});

describe("blurbForLocation", () => {
  it("uses notes when present", () => {
    expect(
      blurbForLocation(loc({ notes: "  Foggy  docks  " })),
    ).toBe("Foggy docks");
  });

  it("falls back when notes empty", () => {
    expect(blurbForLocation(loc({ notes: "  " }))).toBe(
      "Location in Story Bible",
    );
  });
});

describe("buildHoverLookup / blurbForMatchedName", () => {
  it("maps name and alias to the same character blurb", () => {
    const bible = emptyStoryBibleData();
    bible.characters = [
      char({
        name: "David",
        aliases: ["Dave", "The King"],
        role: "Protagonist",
        personality: "Brave.",
      }),
    ];
    bible.world.locations = [
      loc({ name: "Zion", notes: "Holy city." }),
    ];

    const map = buildHoverLookup(bible);
    const expected = "Protagonist; Brave.";
    expect(map.get("david")).toBe(expected);
    expect(map.get("dave")).toBe(expected);
    expect(map.get("the king")).toBe(expected);
    expect(map.get("zion")).toBe("Holy city.");

    expect(blurbForMatchedName(bible, "DAVE")).toBe(expected);
    expect(blurbForMatchedName(bible, "zion")).toBe("Holy city.");
  });
});
