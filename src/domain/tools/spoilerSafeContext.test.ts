import { describe, expect, it } from "vitest";
import { followingTextBlock, manuscriptContextBlock } from "@/domain/tools/manuscriptContext";
import { CANON_LINE } from "@/domain/prompt/formatBibleForPrompt";

describe("spoiler-safe look-ahead + canon framing (tester round, items 12 + 19)", () => {
  it("next-chapter text is framed as not-yet-happened: never narrate or reveal it", () => {
    const b = followingTextBlock({ following: "", nextChapter: "The granary burns.", nextChapterTitle: "Fire" });
    expect(b).toMatch(/NOT happened yet/);
    expect(b).toMatch(/Do not narrate, reveal/);
    expect(b).not.toMatch(/What happens next/);
  });

  it("the rest of the chapter is continuity only", () => {
    expect(followingTextBlock({ following: "Ruth left.", nextChapter: "" })).toMatch(/do not contradict, repeat, narrate or reveal/);
  });

  it("passages from later chapters are facts only, never events to mention", () => {
    expect(manuscriptContextBlock("a red speedo and a cape")).toMatch(/never mention or hint at those later events/);
  });

  it("Story Bible facts are framed as canon", () => {
    expect(CANON_LINE).toMatch(/Never contradict/);
  });
});
