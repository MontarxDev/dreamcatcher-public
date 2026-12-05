import { describe, expect, it } from "vitest";
import {
  BALANCED_HEAD_WORDS,
  BALANCED_TAIL_WORDS,
  SELECTION_SOFT_WARN_WORDS,
  SELECTION_WINDOW_DEFAULT,
  storyAdvisorySystemPrompt,
  windowSelection,
  windowSelectionBalanced,
  windowSelectionTail,
} from "@/domain/tools/selectionBudget";
import {
  FEEDBACK_MAX_TOKENS,
  prepareStoryToolSelection,
  SHRINK_RAY_MAX_TOKENS,
  STORY_TOOL_BEFORE_SNIPPET_CHARS,
} from "@/domain/tools/runStoryTools";

function words(n: number, prefix = "w"): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

describe("windowSelectionTail", () => {
  it("keeps the end of a long selection", () => {
    const raw = words(2000);
    const w = windowSelectionTail(raw, 100);
    expect(w.truncated).toBe(true);
    expect(w.windowWords).toBe(100);
    expect(w.text.startsWith("w1900 ")).toBe(true);
    expect(w.text.endsWith("w1999")).toBe(true);
    expect(w.text.includes("w0")).toBe(false);
  });

  it("passes short text through", () => {
    const w = windowSelectionTail("one two three", 100);
    expect(w.truncated).toBe(false);
    expect(w.text).toBe("one two three");
  });
});

describe("windowSelectionBalanced", () => {
  it("takes head + tail when truncated", () => {
    const raw = words(2000);
    const w = windowSelectionBalanced(raw);
    expect(w.truncated).toBe(true);
    expect(w.windowWords).toBe(BALANCED_HEAD_WORDS + BALANCED_TAIL_WORDS);
    expect(w.text.startsWith("w0 ")).toBe(true);
    expect(w.text).toMatch(/middle omitted/i);
    expect(w.text.endsWith("w1999")).toBe(true);
    // mid dropped
    expect(w.text.includes("w1000")).toBe(false);
  });

  it("passes short text through unchanged", () => {
    const w = windowSelectionBalanced("alpha beta gamma");
    expect(w.truncated).toBe(false);
    expect(w.text).toBe("alpha beta gamma");
  });
});

describe("prepareStoryToolSelection (Feedback / Shrink Ray windowing)", () => {
  it("passes short selections through unchanged", () => {
    const raw = "one two three four five";
    const prep = prepareStoryToolSelection(raw);
    const direct = windowSelection(raw);
    expect(prep.text).toBe(direct.text);
    expect(prep.truncated).toBe(false);
    expect(prep.originalWords).toBe(5);
    expect(prep.windowWords).toBe(5);
    expect(prep.softWarn).toBe(false);
    expect(prep.beforeSnippet).toBe(prep.text.slice(0, STORY_TOOL_BEFORE_SNIPPET_CHARS));
  });

  it("Feedback (balanced) keeps start and end of long selection", () => {
    const raw = words(2500);
    const prep = prepareStoryToolSelection(raw, "balanced");
    expect(prep.truncated).toBe(true);
    expect(prep.windowMode).toBe("balanced");
    expect(prep.windowWords).toBe(BALANCED_HEAD_WORDS + BALANCED_TAIL_WORDS);
    expect(prep.text.startsWith("w0 ")).toBe(true);
    expect(prep.text.endsWith("w2499")).toBe(true);
    expect(prep.text).toMatch(/middle omitted/i);
  });

  it("Shrink (tail) keeps the end of long selection", () => {
    const raw = words(2500);
    const prep = prepareStoryToolSelection(raw, "tail");
    expect(prep.truncated).toBe(true);
    expect(prep.windowMode).toBe("tail");
    expect(prep.windowWords).toBe(SELECTION_WINDOW_DEFAULT);
    expect(prep.text.endsWith("w2499")).toBe(true);
    expect(prep.text.includes("w0 ")).toBe(false);
  });

  it("flags soft-warn on chapter-length selections (≥6k words)", () => {
    const raw = words(SELECTION_SOFT_WARN_WORDS);
    const prep = prepareStoryToolSelection(raw, "tail");
    expect(prep.softWarn).toBe(true);
    expect(prep.truncated).toBe(true);
    expect(prep.windowWords).toBe(SELECTION_WINDOW_DEFAULT);
  });

  it("keeps beforeSnippet short and derived from the windowed text", () => {
    const raw = words(2000, "long");
    const prep = prepareStoryToolSelection(raw, "balanced");
    expect(prep.beforeSnippet.length).toBeLessThanOrEqual(
      STORY_TOOL_BEFORE_SNIPPET_CHARS,
    );
    expect(prep.beforeSnippet).toBe(
      prep.text.slice(0, STORY_TOOL_BEFORE_SNIPPET_CHARS),
    );
  });
});

describe("storyAdvisorySystemPrompt (Feedback / Shrink craft)", () => {
  it("feedback requires 5 axes, quotes, no full rewrite", () => {
    const p = storyAdvisorySystemPrompt("feedback").toLowerCase();
    expect(p).toMatch(/clarity/);
    expect(p).toMatch(/character/);
    expect(p).toMatch(/pacing/);
    expect(p).toMatch(/prose/);
    expect(p).toMatch(/emotional impact/);
    expect(p).toMatch(/quote/);
    expect(p).toMatch(/not rewrite|do not rewrite|critique only/);
  });

  it("shrink requires numbered beats, order, no fluff", () => {
    const p = storyAdvisorySystemPrompt("shrink").toLowerCase();
    expect(p).toMatch(/beat/);
    expect(p).toMatch(/order/);
    expect(p).toMatch(/no fluff|beats only/);
  });
});

describe("Feedback / Shrink Ray maxTokens budgets", () => {
  it("keeps fixed maxTokens reasonable (critique/summary, not expansion)", () => {
    expect(FEEDBACK_MAX_TOKENS).toBe(700);
    expect(SHRINK_RAY_MAX_TOKENS).toBe(500);
    expect(FEEDBACK_MAX_TOKENS).toBeLessThanOrEqual(1200);
    expect(SHRINK_RAY_MAX_TOKENS).toBeLessThanOrEqual(1200);
    const short = prepareStoryToolSelection("hi", "balanced");
    const long = prepareStoryToolSelection(words(10_000), "tail");
    expect(short.windowWords).toBeLessThanOrEqual(SELECTION_WINDOW_DEFAULT);
    expect(long.windowWords).toBe(SELECTION_WINDOW_DEFAULT);
  });
});
