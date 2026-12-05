import { describe, expect, it } from "vitest";
import {
  buildBibleChiclets,
  formatBibleForPrompt,
  formatBibleForPromptWithChiclets,
  shouldIncludeCharacter,
} from "@/domain/prompt/formatBibleForPrompt";
import type { StoryBibleData } from "@/domain/bible/types";

const sample: StoryBibleData = {
  overview: {
    braindump: "Heist on a dying Mars colony",
    genre: "Sci-Fi",
    subgenre: "Noir",
    styleSample: "wry, clipped detective prose",
  },
  characters: [
    {
      id: "c1",
      name: "Barbara Helm",
      role: "Protagonist",
      species: "",
      humanoidForm: false,
      personality: "sharp",
      appearance: "",
      relationshipLinks: [
        { targetId: "c2", note: "distrusts Cavendish" },
      ],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    },
    {
      id: "c2",
      name: "Cavendish",
      role: "Supporting",
      species: "",
      humanoidForm: false,
      personality: "slick",
      appearance: "",
      relationshipLinks: [],
      alwaysInclude: false,
      protected: false,
      portraitImageIds: [],
    },
  ],
  customCharacterRoles: [],
  world: {
    locations: [{ id: "l1", name: "Mars colony", notes: "under dome" }],
    magicRules: "No FTL; radio lag is real",
    timeline: "2287",
  },
  factions: [],
  plot: {
    synopsis: "Barbara hunts a stolen reactor core",
    beats: [],
    scenes: [],
    outlineChapters: [],
  },
  keyDetails: "Tone: sarcastic\nKeep dialogue sparse",
  items: [],
  lore: [],
  styleProfile: null,
  trash: [],
};

describe("shouldIncludeCharacter", () => {
  it("includes alwaysInclude and main cast without mention", () => {
    expect(
      shouldIncludeCharacter(sample.characters[0]!, { contextText: "" }),
    ).toBe(true);
  });

  it("drops unmentioned supporting cast", () => {
    expect(
      shouldIncludeCharacter(sample.characters[1]!, {
        contextText: "The dome lights flickered.",
      }),
    ).toBe(false);
  });

  it("includes supporting when name or alias matches", () => {
    expect(
      shouldIncludeCharacter(sample.characters[1]!, {
        contextText: "Cavendish smiled.",
      }),
    ).toBe(true);
    const withAlias = {
      ...sample.characters[1]!,
      aliases: ["Cav"],
    };
    expect(
      shouldIncludeCharacter(withAlias, { contextText: "Cav waited." }),
    ).toBe(true);
  });

  it("honors chiclet exclude even for alwaysInclude", () => {
    expect(
      shouldIncludeCharacter(sample.characters[0]!, {
        contextText: "Barbara",
        excludeIds: ["character:c1"],
      }),
    ).toBe(false);
  });

  it("includes main-cast role without alwaysInclude flag", () => {
    const antag = {
      ...sample.characters[1]!,
      role: "Antagonist",
      alwaysInclude: false,
    };
    expect(shouldIncludeCharacter(antag, { contextText: "" })).toBe(true);
  });
});

describe("formatBibleForPrompt", () => {
  it("returns empty when disabled", () => {
    expect(formatBibleForPrompt(sample, { enabled: false })).toBe("");
  });

  it("includes style, always-on cast, world, key details when enabled", () => {
    const prompt = formatBibleForPrompt(sample, { enabled: true });
    expect(prompt).toContain("Context from Story Bible:");
    expect(prompt).toContain("wry, clipped detective prose");
    expect(prompt).toContain("Barbara Helm");
    // Supporting without mention / alwaysInclude is gated out of cast list
    // (relationship notes on Barbara may still name them).
    expect(prompt).not.toMatch(/Cavendish \(Supporting\)/);
    expect(prompt).toContain("Mars colony");
    expect(prompt).toContain("No FTL");
    expect(prompt).toContain("Tone: sarcastic");
    expect(prompt).toContain("distrusts Cavendish");
    expect(prompt).not.toContain("[voice:");
  });

  it("mention-gates supporting cast from contextText", () => {
    const without = formatBibleForPrompt(sample, {
      enabled: true,
      contextText: "The dome lights flickered over the plaza.",
    });
    expect(without).toContain("Barbara Helm");
    expect(without).not.toMatch(/Cavendish \(Supporting\)/);

    const withMention = formatBibleForPrompt(sample, {
      enabled: true,
      contextText: "Cavendish waited by the airlock.",
    });
    expect(withMention).toContain("Barbara Helm");
    expect(withMention).toMatch(/Cavendish \(Supporting\)/);
  });

  it("includes character aliases in output when character is included", () => {
    const withAlias: StoryBibleData = {
      ...sample,
      characters: [
        {
          ...sample.characters[0],
          aliases: ["Barb", "Helm"],
        },
        sample.characters[1],
      ],
    };
    const prompt = formatBibleForPrompt(withAlias, { enabled: true });
    expect(prompt).toContain("aka Barb/Helm");
  });

  it("slim mode keeps short style but omits premise, synopsis, beats, and outline", () => {
    const withPlot: StoryBibleData = {
      ...sample,
      plot: {
        ...sample.plot,
        beats: [
          { id: "b1", title: "Inciting theft", summary: "Core goes missing" },
        ],
        outlineChapters: [
          {
            id: "o1",
            title: "Chapter 1",
            summary: "Arrival on Mars",
            pov: "Barbara",
            tense: "Past",
          },
        ],
      },
    };
    const full = formatBibleForPrompt(withPlot, { enabled: true, mode: "full" });
    expect(full).toContain("Inciting theft");
    expect(full).toContain("Chapter 1");

    const prompt = formatBibleForPrompt(withPlot, {
      enabled: true,
      mode: "slim",
    });
    expect(prompt).toContain("Barbara Helm");
    // Slim still carries a short style clip so voice survives long lookback
    expect(prompt).toContain("wry, clipped detective prose");
    expect(prompt).not.toContain("Heist on a dying Mars colony");
    expect(prompt).not.toContain("Barbara hunts a stolen reactor core");
    expect(prompt).not.toContain("Inciting theft");
    expect(prompt).not.toContain("Plot beats");
    expect(prompt).not.toContain("Chapter 1");
    expect(prompt).not.toContain("Outline chapters");
  });

  it("caps enormous style samples", () => {
    const huge = {
      ...sample,
      overview: {
        ...sample.overview,
        styleSample: Array.from({ length: 600 }, () => "word").join(" "),
      },
    };
    const prompt = formatBibleForPrompt(huge, { enabled: true });
    const styleLine = prompt
      .split("\n")
      .find((l) => l.startsWith("You are writing in the style of:"));
    expect(styleLine).toBeTruthy();
    const words = styleLine!.split(/\s+/).length;
    // 400-word budget + prefix words, well under 600
    expect(words).toBeLessThan(450);
  });

  it("excludes chiclet ids for one generation only", () => {
    const prompt = formatBibleForPrompt(sample, {
      enabled: true,
      contextText: "Cavendish and Barbara met.",
      excludeIds: ["character:c1", "key-details:0"],
    });
    expect(prompt).not.toContain("Barbara Helm");
    // Supporting mentioned → included; protagonist chiclet-excluded
    expect(prompt).toContain("Cavendish");
    expect(prompt).not.toContain("Tone: sarcastic");
    expect(prompt).toContain("Keep dialogue sparse");
  });

  it("excludes style without dropping premise; world-rules without dropping timeline", () => {
    const noStyle = formatBibleForPrompt(sample, {
      enabled: true,
      excludeIds: ["style"],
    });
    expect(noStyle).not.toContain("wry, clipped detective prose");
    expect(noStyle).toContain("Heist on a dying Mars colony");
    expect(noStyle).toContain("2287");

    const noWorld = formatBibleForPrompt(sample, {
      enabled: true,
      excludeIds: ["world-rules"],
    });
    expect(noWorld).not.toContain("No FTL");
    expect(noWorld).toContain("Timeline: 2287");

    const noPremise = formatBibleForPrompt(sample, {
      enabled: true,
      excludeIds: ["premise"],
    });
    expect(noPremise).toContain("wry, clipped detective prose");
    expect(noPremise).not.toContain("Heist on a dying Mars colony");

    const noTimeline = formatBibleForPrompt(sample, {
      enabled: true,
      excludeIds: ["timeline"],
    });
    expect(noTimeline).toContain("No FTL");
    expect(noTimeline).not.toContain("Timeline: 2287");
  });

  it("mention-gates large location lists", () => {
    const manyLocs: StoryBibleData = {
      ...sample,
      world: {
        ...sample.world,
        locations: Array.from({ length: 10 }, (_, i) => ({
          id: `l${i}`,
          name: `Place ${i}`,
          notes: "",
        })),
      },
    };
    const gated = formatBibleForPrompt(manyLocs, {
      enabled: true,
      contextText: "They reached Place 3 by dusk.",
    });
    expect(gated).toContain("Place 3");
    expect(gated).not.toContain("Place 7");

    const small = formatBibleForPrompt(sample, {
      enabled: true,
      contextText: "No place names here.",
    });
    // Small list: still include chiclet locations
    expect(small).toContain("Mars colony");
  });
});

describe("buildBibleChiclets", () => {
  it("builds removable looked-at tags (full inventory, no mention-gate)", () => {
    const chips = buildBibleChiclets(sample);
    expect(chips.some((c) => c.label === "Barbara Helm")).toBe(true);
    expect(chips.some((c) => c.label === "Cavendish")).toBe(true);
    expect(chips.some((c) => c.label === "Mars colony")).toBe(true);
    expect(chips.some((c) => c.label.startsWith("Tone:"))).toBe(true);
    expect(chips.some((c) => c.id === "premise")).toBe(true);
    expect(chips.some((c) => c.id === "timeline")).toBe(true);
    expect(chips.some((c) => c.id === "style")).toBe(true);
    expect(chips.some((c) => c.id === "world-rules")).toBe(true);
  });
});

describe("formatBibleForPromptWithChiclets", () => {
  it("returns empty block and chiclets when disabled", () => {
    const result = formatBibleForPromptWithChiclets(sample, {
      enabled: false,
    });
    expect(result.block).toBe("");
    expect(result.chiclets).toEqual([]);
  });

  it("chiclets match only entities actually injected (mention-gate)", () => {
    const gated = formatBibleForPromptWithChiclets(sample, {
      enabled: true,
      contextText: "The dome lights flickered over the plaza.",
    });
    // Protagonist always-on; supporting not mentioned → not injected
    expect(gated.block).toContain("Barbara Helm");
    expect(gated.block).not.toMatch(/Cavendish \(Supporting\)/);
    expect(gated.chiclets.some((c) => c.id === "character:c1")).toBe(true);
    expect(gated.chiclets.some((c) => c.id === "character:c2")).toBe(false);
    expect(gated.chiclets.some((c) => c.id === "style")).toBe(true);
    expect(gated.chiclets.some((c) => c.id === "location:l1")).toBe(true);

    const withMention = formatBibleForPromptWithChiclets(sample, {
      enabled: true,
      contextText: "Cavendish waited by the airlock.",
    });
    expect(withMention.block).toMatch(/Cavendish \(Supporting\)/);
    expect(withMention.chiclets.some((c) => c.id === "character:c2")).toBe(
      true,
    );
  });

  it("omits excluded chiclet ids from both block and chiclets", () => {
    const result = formatBibleForPromptWithChiclets(sample, {
      enabled: true,
      contextText: "Cavendish and Barbara met.",
      excludeIds: ["character:c1", "key-details:0"],
    });
    expect(result.block).not.toContain("Barbara Helm");
    expect(result.chiclets.some((c) => c.id === "character:c1")).toBe(false);
    expect(result.chiclets.some((c) => c.id === "key-details:0")).toBe(false);
    expect(result.chiclets.some((c) => c.id === "character:c2")).toBe(true);
  });

  it("mention-gated locations appear in chiclets only when injected", () => {
    const manyLocs: StoryBibleData = {
      ...sample,
      world: {
        ...sample.world,
        locations: Array.from({ length: 10 }, (_, i) => ({
          id: `l${i}`,
          name: `Place ${i}`,
          notes: "",
        })),
      },
    };
    const gated = formatBibleForPromptWithChiclets(manyLocs, {
      enabled: true,
      contextText: "They reached Place 3 by dusk.",
    });
    expect(gated.block).toContain("Place 3");
    expect(gated.block).not.toContain("Place 7");
    expect(gated.chiclets.some((c) => c.id === "location:l3")).toBe(true);
    expect(gated.chiclets.some((c) => c.id === "location:l7")).toBe(false);
  });

  it("block string matches formatBibleForPrompt wrapper", () => {
    const opts = {
      enabled: true as const,
      contextText: "Cavendish smiled.",
      mode: "slim" as const,
    };
    expect(formatBibleForPromptWithChiclets(sample, opts).block).toBe(
      formatBibleForPrompt(sample, opts),
    );
  });

  it("emits independent premise and timeline chiclets when injected", () => {
    const full = formatBibleForPromptWithChiclets(sample, { enabled: true });
    expect(full.chiclets.some((c) => c.id === "premise" && c.kind === "premise")).toBe(
      true,
    );
    expect(full.chiclets.some((c) => c.id === "timeline" && c.kind === "timeline")).toBe(
      true,
    );
    expect(full.block).toContain("Premise:");
    expect(full.block).toContain("Timeline:");

    const noStyle = formatBibleForPromptWithChiclets(sample, {
      enabled: true,
      excludeIds: ["style"],
    });
    expect(noStyle.chiclets.some((c) => c.id === "style")).toBe(false);
    expect(noStyle.chiclets.some((c) => c.id === "premise")).toBe(true);

    const noWorld = formatBibleForPromptWithChiclets(sample, {
      enabled: true,
      excludeIds: ["world-rules"],
    });
    expect(noWorld.chiclets.some((c) => c.id === "world-rules")).toBe(false);
    expect(noWorld.chiclets.some((c) => c.id === "timeline")).toBe(true);
  });
});

describe("aiHiddenFields omits spoilers from prompt", () => {
  it("omits personality when hidden but keeps name and role", () => {
    const data: StoryBibleData = {
      ...sample,
      characters: [
        {
          ...sample.characters[0]!,
          personality: "SECRET_SPOILER_TRAIT",
          appearance: "tall",
          aiHiddenFields: ["personality"],
        },
      ],
    };
    const prompt = formatBibleForPrompt(data, { enabled: true });
    expect(prompt).toContain("Barbara Helm");
    expect(prompt).toContain("(Protagonist)");
    expect(prompt).not.toContain("SECRET_SPOILER_TRAIT");
    expect(prompt).toContain("tall");
  });

  it("omits appearance when hidden", () => {
    const data: StoryBibleData = {
      ...sample,
      characters: [
        {
          ...sample.characters[0]!,
          appearance: "SECRET_LOOK",
          aiHiddenFields: ["appearance"],
        },
      ],
    };
    const prompt = formatBibleForPrompt(data, { enabled: true });
    expect(prompt).toContain("Barbara Helm");
    expect(prompt).not.toContain("SECRET_LOOK");
    expect(prompt).not.toContain("[looks:");
  });

  it("omits a single relationship note when rel:<targetId> is hidden", () => {
    const data: StoryBibleData = {
      ...sample,
      characters: [
        {
          ...sample.characters[0]!,
          relationshipLinks: [
            { targetId: "c2", note: "SECRET_REL_NOTE" },
            { targetId: "", note: "public general note" },
          ],
          aiHiddenFields: ["rel:c2"],
        },
        sample.characters[1]!,
      ],
    };
    const prompt = formatBibleForPrompt(data, { enabled: true });
    expect(prompt).toContain("Barbara Helm");
    expect(prompt).not.toContain("SECRET_REL_NOTE");
    expect(prompt).toContain("public general note");
  });

  it("omits location notes when notes is hidden but keeps location name", () => {
    const data: StoryBibleData = {
      ...sample,
      world: {
        ...sample.world,
        locations: [
          {
            id: "l1",
            name: "Mars colony",
            notes: "SECRET_LOC_NOTES",
            aiHiddenFields: ["notes"],
          },
        ],
      },
    };
    const prompt = formatBibleForPrompt(data, { enabled: true });
    expect(prompt).toContain("Mars colony");
    expect(prompt).not.toContain("SECRET_LOC_NOTES");
  });

  it("missing aiHiddenFields leaves all fields visible (legacy bibles)", () => {
    const prompt = formatBibleForPrompt(sample, { enabled: true });
    expect(prompt).toContain("sharp");
    expect(prompt).toContain("distrusts Cavendish");
    expect(prompt).toContain("under dome");
  });
});
