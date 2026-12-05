import { describe, expect, it } from "vitest";
import { SPOKEN_DRAFT_HINT } from "@/domain/prompts/spokenDraftHint";
import { BRAINSTORM_CATEGORIES } from "@/stores/sparkSettings";
import { buildBrainstormUserPrompt } from "./runSpark";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";

describe("buildBrainstormUserPrompt", () => {
  const dialogue = BRAINSTORM_CATEGORIES.find((c) => c.id === "dialogue")!;

  it("embeds category contract, spoken hint, and one-idea instruction", () => {
    const prompt = buildBrainstormUserPrompt({
      categoryLabel: dialogue.label,
      categoryPrompt: dialogue.prompt,
      context: "um so like she says wait dont go",
      index: 0,
      count: 3,
    });
    expect(prompt).toContain("Task: Brainstorm — Dialogue");
    expect(prompt).toContain(dialogue.prompt);
    expect(prompt).toContain(SPOKEN_DRAFT_HINT);
    expect(prompt).toMatch(/Idea 1 of 3/);
    expect(prompt).toContain("um so like she says wait dont go");
    expect(prompt).not.toMatch(/article|tweet/i);
  });

  it("includes surprise line when requested", () => {
    const prompt = buildBrainstormUserPrompt({
      categoryLabel: "Names",
      categoryPrompt: "Return one card: names",
      context: "harbor town",
      index: 1,
      count: 2,
      surprise: true,
    });
    expect(prompt).toMatch(/Surprise me/i);
    expect(prompt).toMatch(/Idea 2 of 2/);
  });
});

describe("story tools polish (title / talk / raise-stakes)", () => {
  it("title-ideas mixes styles, bans commentary, caps tokens", () => {
    const t = BUILTIN_STORY_TOOLS.find((x) => x.id === "title-ideas")!;
    expect(t.maxTokens).toBe(300);
    expect(t.promptTemplate.toLowerCase()).toMatch(/short|lyrical|punchy/);
    expect(t.promptTemplate.toLowerCase()).toMatch(/genre|tone/);
    expect(t.promptTemplate.toLowerCase()).toMatch(/no numbering commentary|titles only/);
  });

  it("talk-character picks mentioned cast, names line 1, stays in voice", () => {
    const t = BUILTIN_STORY_TOOLS.find((x) => x.id === "talk-character")!;
    expect(t.maxTokens).toBe(280);
    const p = t.promptTemplate.toLowerCase();
    expect(p).toMatch(/most mentioned|most relevant/);
    expect(p).toMatch(/line 1/);
    expect(p).toMatch(/120|200/);
  });

  it("raise-stakes includes shared spoken draft hint", () => {
    const t = BUILTIN_STORY_TOOLS.find((x) => x.id === "raise-stakes")!;
    expect(t.promptTemplate).toContain(SPOKEN_DRAFT_HINT);
  });
});
