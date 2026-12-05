import { beforeEach, describe, expect, it, vi } from "vitest";

const canUseAiMock = vi.fn(() => true);
const callAiMock = vi.fn();

vi.mock("@/ai/canUseAi", () => ({
  canUseAi: () => canUseAiMock(),
  AI_OFFLINE_HINT: "AI offline hint",
  aiOfflineHint: () => "AI offline hint",
}));

vi.mock("@/ai/router", () => ({
  callAI: (...args: unknown[]) => callAiMock(...args),
}));

import { createEmptySeries } from "@/domain/series/types";
import { assembleNextBookContext } from "@/domain/series/assembleNextBookContext";
import {
  buildSeriesNextBookUserPrompt,
  formatSeriesNextBookIdeaContent,
  parseSeriesNextBookIdeas,
  runSeriesNextBookBrainstorm,
  SERIES_NEXT_BOOK_SYSTEM_PROMPT,
} from "@/domain/series/runSeriesNextBookBrainstorm";

function sampleCtx() {
  const series = createEmptySeries("Ability Week", {
    memberProjectIds: ["p1", "p2", "p3"],
  });
  series.bookSynopses = {
    p1: "Walks through time",
    p2: "Jumps locations",
    p3: "Sees all possibilities",
  };
  return assembleNextBookContext({
    series,
    projectNameById: {
      p1: "Time Walker",
      p2: "Place Jumper",
      p3: "Possibility Seer",
    },
  });
}

const fiveIdeasJson = JSON.stringify([
  {
    title: "The Lie Hearer",
    premise: "Someone who hears every lie.",
    howItFits: "Continues ability-of-the-week.",
    hook: "Truth tastes bitter.",
  },
  {
    title: "The Dream Borrower",
    premise: "Steals dreams overnight.",
    howItFits: "New sensory power.",
  },
  {
    title: "The Shadow Twin",
    premise: "Lives as their shadow.",
    howItFits: "Physical manifestation twist.",
  },
  {
    title: "The Echo Keeper",
    premise: "Speaks only in echoes of others.",
    howItFits: "Communication power.",
  },
  {
    title: "The Gravity Singer",
    premise: "Song bends weight.",
    howItFits: "Force-of-nature ability.",
  },
]);

describe("parseSeriesNextBookIdeas", () => {
  it("parses a JSON array (with fences)", () => {
    const ideas = parseSeriesNextBookIdeas("```json\n" + fiveIdeasJson + "\n```");
    expect(ideas).toHaveLength(5);
    expect(ideas[0]!.title).toBe("The Lie Hearer");
    expect(ideas[0]!.hook).toBe("Truth tastes bitter.");
  });

  it("parses { ideas: [...] } wrapper", () => {
    const ideas = parseSeriesNextBookIdeas(
      JSON.stringify({ ideas: [{ title: "A", premise: "B", howItFits: "C" }] }),
    );
    expect(ideas).toHaveLength(1);
  });

  it("drops incomplete objects", () => {
    const ideas = parseSeriesNextBookIdeas(
      JSON.stringify([
        { title: "Ok", premise: "P", howItFits: "F" },
        { title: "No premise", howItFits: "F" },
        { premise: "P", howItFits: "F" },
      ]),
    );
    expect(ideas).toHaveLength(1);
    expect(ideas[0]!.title).toBe("Ok");
  });

  it("returns empty on invalid JSON", () => {
    expect(parseSeriesNextBookIdeas("not json")).toEqual([]);
  });
});

describe("formatSeriesNextBookIdeaContent", () => {
  it("includes title, premise, fit, optional hook", () => {
    const text = formatSeriesNextBookIdeaContent({
      title: "T",
      premise: "P",
      howItFits: "F",
      hook: "H",
    });
    expect(text).toContain("T");
    expect(text).toContain("P");
    expect(text).toContain("How it fits: F");
    expect(text).toContain("Hook: H");
  });
});

describe("runSeriesNextBookBrainstorm", () => {
  beforeEach(() => {
    canUseAiMock.mockReset();
    callAiMock.mockReset();
    canUseAiMock.mockReturnValue(true);
  });

  it("returns 5 ideas from mock AI JSON", async () => {
    callAiMock.mockResolvedValue({ kind: "text", text: fiveIdeasJson });
    const result = await runSeriesNextBookBrainstorm(sampleCtx());
    expect(result.error).toBeUndefined();
    expect(result.ideas).toHaveLength(5);
    expect(callAiMock).toHaveBeenCalledTimes(1);
    const arg = callAiMock.mock.calls[0]![0] as {
      tool: string;
      prompt: string;
      system: string;
    };
    expect(arg.tool).toBe("brainstorm");
    expect(arg.prompt).toContain("Time Walker");
    expect(arg.prompt).toContain("Walks through time");
    expect(arg.system.toLowerCase()).toContain("pattern");
  });

  it("includes member Story Bible snippets in the user prompt", async () => {
    callAiMock.mockResolvedValue({ kind: "text", text: fiveIdeasJson });
    const series = createEmptySeries("Ability Week", {
      memberProjectIds: ["p1", "p2"],
    });
    series.bookSynopses = { p1: "Walks through time", p2: "Jumps" };
    const { emptyStoryBibleData, newEmptyCharacter } = await import(
      "@/domain/bible/types"
    );
    const b1 = emptyStoryBibleData();
    b1.characters = [
      newEmptyCharacter({ name: "Riven", role: "Protagonist" }),
    ];
    b1.world.magicRules = "Time folds cost memory.";
    const ctx = assembleNextBookContext({
      series,
      projectNameById: { p1: "Time Walker", p2: "Place Jumper" },
      bibleByProjectId: { p1: b1 },
    });
    await runSeriesNextBookBrainstorm(ctx);
    const arg = callAiMock.mock.calls[0]![0] as { prompt: string; system: string };
    expect(arg.prompt).toContain("Story Bible");
    expect(arg.prompt).toContain("Riven");
    expect(arg.prompt).toContain("Time folds cost memory");
    expect(arg.system.toLowerCase()).toContain("story bible");
  });

  it("soft-fails on invalid JSON", async () => {
    callAiMock.mockResolvedValue({ kind: "text", text: "nope" });
    const result = await runSeriesNextBookBrainstorm(sampleCtx());
    expect(result.ideas).toEqual([]);
    expect(result.error).toMatch(/parse|ideas/i);
  });

  it("soft-fails when canUseAi is false without calling AI", async () => {
    canUseAiMock.mockReturnValue(false);
    const result = await runSeriesNextBookBrainstorm(sampleCtx());
    expect(result.ideas).toEqual([]);
    expect(result.error).toMatch(/offline|AI/i);
    expect(callAiMock).not.toHaveBeenCalled();
  });

  it("accepts injected callAi override", async () => {
    const custom = vi.fn().mockResolvedValue({
      kind: "text",
      text: JSON.stringify([
        { title: "X", premise: "Y", howItFits: "Z" },
      ]),
    });
    const result = await runSeriesNextBookBrainstorm(sampleCtx(), {
      callAi: custom,
    });
    expect(result.ideas).toHaveLength(1);
    expect(custom).toHaveBeenCalled();
    expect(callAiMock).not.toHaveBeenCalled();
  });
});

describe("buildSeriesNextBookUserPrompt grounding", () => {
  it("includes Tina / Lake Eufaula names and stronger grounding instructions", async () => {
    const { emptyStoryBibleData, newEmptyCharacter } = await import(
      "@/domain/bible/types"
    );
    const series = createEmptySeries("Tina Lakeside Mysteries", {
      memberProjectIds: ["p1"],
    });
    series.bookSynopses = {
      p1: "Tina finds a sealed bolt box washed up at Lake Eufaula.",
    };
    series.codex.characters = [
      newEmptyCharacter({ name: "Tina", role: "Protagonist" }),
    ];
    series.codex.world.locations = [
      { id: "loc-eufaula", name: "Lake Eufaula", notes: "Oklahoma lake" },
    ];
    const bible = emptyStoryBibleData();
    bible.characters = [
      newEmptyCharacter({ name: "Tina", role: "Protagonist" }),
    ];
    bible.world.locations = [
      { id: "loc-eufaula", name: "Lake Eufaula", notes: "shoreline finds" },
    ];
    bible.keyDetails = "The bolt box must stay sealed until book three.";
    const ctx = assembleNextBookContext({
      series,
      projectNameById: { p1: "Bolt Box Shore" },
      bibleByProjectId: { p1: bible },
    });
    const prompt = buildSeriesNextBookUserPrompt(ctx);
    expect(prompt).toContain("Tina");
    expect(prompt).toContain("Lake Eufaula");
    expect(prompt).toMatch(/\(new\)/);
    expect(prompt.toLowerCase()).toContain("do not invent a different franchise");
    expect(prompt.toLowerCase()).toMatch(/howitfits must cite|cite at least one established/);
    expect(SERIES_NEXT_BOOK_SYSTEM_PROMPT).toMatch(/\(new\)/);
    expect(SERIES_NEXT_BOOK_SYSTEM_PROMPT.toLowerCase()).toContain(
      "do not invent a different franchise",
    );
    expect(SERIES_NEXT_BOOK_SYSTEM_PROMPT.toLowerCase()).toContain("howitfits");
  });
});

