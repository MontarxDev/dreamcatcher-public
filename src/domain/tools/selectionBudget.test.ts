import { describe, expect, it } from "vitest";
import {
  buildSensoryUserPrompt,
  expandMaxTokens,
  resolveWindowedSourceRange,
  REWRITE_CLASS_MAX_TOKENS_CAP,
  rewriteClassMaxTokens,
  rewriteMaxTokens,
  SELECTION_SOFT_WARN_WORDS,
  SELECTION_WINDOW_DEFAULT,
  selectionSoftWarnMessage,
  selectionTruncatedMessage,
  shouldSlimBible,
  sparkBibleFormat,
  sparkSystemPrompt,
  windowedRangeFromEditorWalk,
  windowPrefixEndInText,
  windowSelection,
  type SparkToolKind,
} from "@/domain/tools/selectionBudget";

describe("windowSelection", () => {
  it("returns full text when under cap", () => {
    const w = windowSelection("one two three", 10);
    expect(w.text).toBe("one two three");
    expect(w.truncated).toBe(false);
    expect(w.originalWords).toBe(3);
    expect(w.softWarn).toBe(false);
  });

  it("keeps the start of a long selection", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");
    const w = windowSelection(words, 100);
    expect(w.truncated).toBe(true);
    expect(w.windowWords).toBe(100);
    expect(w.originalWords).toBe(2000);
    expect(w.text.startsWith("w0 ")).toBe(true);
    expect(w.text.endsWith("w99")).toBe(true);
    expect(w.softWarn).toBe(false);
  });

  it("flags soft warn at 6k+ words", () => {
    const words = Array.from(
      { length: SELECTION_SOFT_WARN_WORDS },
      (_, i) => `w${i}`,
    ).join(" ");
    const w = windowSelection(words, SELECTION_WINDOW_DEFAULT);
    expect(w.softWarn).toBe(true);
    expect(w.truncated).toBe(true);
    expect(w.windowWords).toBe(SELECTION_WINDOW_DEFAULT);
  });
});

describe("windowPrefixEndInText", () => {
  it("returns text.length when the selection has fewer than maxWords words", () => {
    const text = "one two three";
    expect(windowPrefixEndInText(text, 10)).toBe(text.length);
  });

  it("returns the char index at the end of the maxWords-th word", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");
    const prefixEnd = windowPrefixEndInText(words, 100);
    const expectedEnd = words.split(" ").slice(0, 100).join(" ").length;
    expect(prefixEnd).toBe(expectedEnd);
    expect(words.slice(0, prefixEnd).endsWith("w99")).toBe(true);
    expect(words.slice(0, prefixEnd)).not.toContain("w100");
  });

  it("preserves original whitespace unlike windowSelection's normalized join", () => {
    const text = "alpha   beta\ncharlie   delta";
    const prefixEnd = windowPrefixEndInText(text, 2);
    const snippet = text.slice(0, prefixEnd);
    // Exact substring keeps the original irregular spacing/newline.
    expect(snippet).toBe("alpha   beta");
    // windowSelection would have collapsed it to single spaces — different string.
    expect(windowSelection(text, 2).text).toBe("alpha beta");
    expect(snippet).not.toBe(windowSelection(text, 2).text);
  });

  it("handles leading/trailing whitespace without shifting word boundaries", () => {
    const text = "  \n one two three four  ";
    expect(windowPrefixEndInText(text, 2)).toBe(text.indexOf("two") + 3);
  });
});

describe("rewriteMaxTokens", () => {
  it("scales with words and clamps", () => {
    expect(rewriteMaxTokens(50, "same")).toBe(200); // floor
    expect(rewriteMaxTokens(100, "same")).toBe(400);
    expect(rewriteMaxTokens(100, "longer")).toBe(500);
    expect(rewriteMaxTokens(100, "shorter")).toBe(250);
    // chapter-length runaway blocked even if windowing skipped
    expect(rewriteMaxTokens(50_000, "same")).toBe(1800);
    expect(rewriteMaxTokens(50_000, "longer")).toBe(2400);
    expect(rewriteMaxTokens(50_000, "shorter")).toBe(1200);
  });
});

describe("expandMaxTokens", () => {
  it("clamps large expansions", () => {
    expect(expandMaxTokens(10, 0)).toBe(250);
    expect(expandMaxTokens(100, 1)).toBe(600);
    expect(expandMaxTokens(10_000, 1)).toBe(2400);
  });
});

describe("rewriteClassMaxTokens (Sensory / Quick Edit)", () => {
  it("scales with words*3 and respects floors", () => {
    // Quick Edit floor 200
    expect(rewriteClassMaxTokens(10, 200)).toBe(200);
    expect(rewriteClassMaxTokens(100, 200)).toBe(300);
    // Sensory floor 250
    expect(rewriteClassMaxTokens(50, 250)).toBe(250);
    expect(rewriteClassMaxTokens(100, 250)).toBe(300);
  });

  it("hard-caps at rewrite-class bound (no unbounded words*3)", () => {
    expect(REWRITE_CLASS_MAX_TOKENS_CAP).toBe(1800);
    // Align with rewrite lengthMode "same"
    expect(REWRITE_CLASS_MAX_TOKENS_CAP).toBe(rewriteMaxTokens(50_000, "same"));
    // chapter-length runaway blocked even if windowing skipped
    expect(rewriteClassMaxTokens(50_000, 200)).toBe(1800);
    expect(rewriteClassMaxTokens(50_000, 250)).toBe(1800);
    // just under / at the cap boundary
    expect(rewriteClassMaxTokens(600, 200)).toBe(1800); // 600*3
    expect(rewriteClassMaxTokens(599, 200)).toBe(1797);
  });

  it("never exceeds rewrite longer cap either", () => {
    expect(rewriteClassMaxTokens(1_000_000)).toBeLessThanOrEqual(2400);
    expect(rewriteClassMaxTokens(1_000_000)).toBeLessThanOrEqual(
      rewriteMaxTokens(1_000_000, "longer"),
    );
  });
});

describe("shouldSlimBible / sparkBibleFormat", () => {
  it("slims after threshold", () => {
    expect(shouldSlimBible(399)).toBe(false);
    expect(shouldSlimBible(400)).toBe(true);
  });

  it("scopes bible budget per spark tool", () => {
    expect(sparkBibleFormat("related-words", 1)).toEqual({
      mode: "slim",
      maxWords: 300,
    });
    expect(sparkBibleFormat("describe", 20).mode).toBe("slim");
    expect(sparkBibleFormat("describe", 20).maxWords).toBe(700);
    expect(sparkBibleFormat("brainstorm", 0).maxWords).toBe(600);
    expect(sparkBibleFormat("expand", 50).mode).toBe("full");
    expect(sparkBibleFormat("expand", 50).maxWords).toBe(1200);
    expect(sparkBibleFormat("expand", 500).mode).toBe("slim");
    expect(sparkBibleFormat("expand", 500).maxWords).toBe(800);
    // Sensory: always slim cast/world (rewrite-class, not full synopsis dump)
    expect(sparkBibleFormat("sensory", 10)).toEqual({
      mode: "slim",
      maxWords: 700,
    });
    expect(sparkBibleFormat("sensory", 5000).mode).toBe("slim");
  });

  it("never uses full bible for related-words / describe / sensory / brainstorm", () => {
    const alwaysSlim: SparkToolKind[] = [
      "related-words",
      "describe",
      "sensory",
      "brainstorm",
    ];
    for (const tool of alwaysSlim) {
      expect(sparkBibleFormat(tool, 1).mode).toBe("slim");
      expect(sparkBibleFormat(tool, 10_000).mode).toBe("slim");
    }
  });
});

describe("sparkSystemPrompt (tool-specific craft)", () => {
  const tools: SparkToolKind[] = [
    "describe",
    "expand",
    "brainstorm",
    "related-words",
    "sensory",
  ];

  it("returns distinct non-empty craft instructions per tool", () => {
    const prompts = tools.map((t) => sparkSystemPrompt(t));
    for (const p of prompts) {
      expect(p.length).toBeGreaterThan(40);
      expect(p.toLowerCase()).toMatch(/fiction|writing|brainstorm/);
      // Never imply silent manuscript apply
      expect(p.toLowerCase()).not.toMatch(/overwrite|auto-apply|replace the document/);
    }
    // All distinct so multi-tool batches cannot share a generic blob by accident
    expect(new Set(prompts).size).toBe(tools.length);
  });

  it("describe/expand/sensory require output-only prose and bible continuity", () => {
    for (const tool of ["describe", "expand", "sensory"] as const) {
      const p = sparkSystemPrompt(tool).toLowerCase();
      expect(p).toMatch(/output only|no preamble/);
      expect(p).toMatch(/story bible|continuity|world rules/);
    }
  });

  it("related-words focuses on word craft, not full scene rewrite", () => {
    const p = sparkSystemPrompt("related-words").toLowerCase();
    expect(p).toMatch(/related words|synonym|word craft/);
    expect(p).not.toMatch(/expanded passage|scene expansion/);
  });

  it("brainstorm asks for one idea, honors bible, marks [NEW], spoken intent", () => {
    const p = sparkSystemPrompt("brainstorm").toLowerCase();
    expect(p).toMatch(/fiction brainstormer|one idea/);
    expect(p).toMatch(/story bible/);
    expect(p).toMatch(/\[new\]/);
    expect(p).toMatch(/spoken|dictated/);
    expect(p).toMatch(/intent/);
  });
});

describe("buildSensoryUserPrompt", () => {
  it("embeds original text and asks for sensory rewrite", () => {
    const p = buildSensoryUserPrompt("The rain hit the roof.", false);
    expect(p).toMatch(/sensory detail/i);
    expect(p).toContain("The rain hit the roof.");
    expect(p).toMatch(/output only/i);
    expect(p).not.toMatch(/truncated/i);
  });

  it("notes truncation when selection was windowed", () => {
    const p = buildSensoryUserPrompt("excerpt only", true);
    expect(p).toMatch(/truncated/i);
    expect(p).toContain("excerpt only");
  });
});

describe("selectionTruncatedMessage (Partial — Replace stays enabled)", () => {
  it("mentions the window/original word counts and that Replace targets the window", () => {
    const m = selectionTruncatedMessage(5000, 1200);
    expect(m).toContain("1200");
    expect(m).toContain("5000");
    expect(m.toLowerCase()).toMatch(/replace/);
    expect(m.toLowerCase()).toMatch(/window/);
    expect(m.toLowerCase()).toMatch(/partial/);
    // Old copy disabled Replace — must not still say that.
    expect(m.toLowerCase()).not.toMatch(/disabled/);
  });
});

describe("resolveWindowedSourceRange (pure fallback range wiring)", () => {
  const longText = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");

  it("windows the prompt text and derives sourceTo = from + prefixEnd when truncated", () => {
    const result = resolveWindowedSourceRange(
      { text: longText, from: 10, to: 10 + longText.length },
      100,
    );
    expect(result.windowed.truncated).toBe(true);
    expect(result.windowed.windowWords).toBe(100);
    expect(result.windowed.originalWords).toBe(2000);
    expect(result.sourceFrom).toBe(10);
    const prefixEnd = windowPrefixEndInText(longText, 100);
    expect(result.sourceTo).toBe(10 + prefixEnd);
    expect(result.beforeSnippet).toBe(longText.slice(0, prefixEnd));
    expect(result.beforeSnippet.length).toBe(prefixEnd);
  });

  it("beforeSnippet is the exact substring (not the normalized windowed.text)", () => {
    const text = "alpha   beta\ncharlie   delta   echo   foxtrot";
    const result = resolveWindowedSourceRange(
      { text, from: 0, to: text.length },
      3,
    );
    expect(result.windowed.truncated).toBe(true);
    expect(result.beforeSnippet).toBe("alpha   beta\ncharlie");
    expect(result.beforeSnippet).not.toBe(result.windowed.text);
  });

  it("omits sourceFrom/sourceTo when there is no valid input range", () => {
    const result = resolveWindowedSourceRange({ text: longText }, 100);
    expect(result.sourceFrom).toBeUndefined();
    expect(result.sourceTo).toBeUndefined();
    expect(result.windowed.truncated).toBe(true);
  });

  it("omits range when to <= from (invalid)", () => {
    const result = resolveWindowedSourceRange(
      { text: longText, from: 5, to: 5 },
      100,
    );
    expect(result.sourceFrom).toBeUndefined();
    expect(result.sourceTo).toBeUndefined();
  });

  it("short (untruncated) selection: sourceTo covers the full text", () => {
    const short = "one two three";
    const result = resolveWindowedSourceRange(
      { text: short, from: 4, to: 4 + short.length },
      10,
    );
    expect(result.windowed.truncated).toBe(false);
    expect(result.sourceFrom).toBe(4);
    expect(result.sourceTo).toBe(4 + short.length);
    expect(result.beforeSnippet).toBe(short);
  });
});

describe("windowedRangeFromEditorWalk (editor-walked PM range → WindowedSourceRange)", () => {
  it("normalizes windowed.text for the prompt but keeps beforeSnippet exact", () => {
    const result = windowedRangeFromEditorWalk({
      from: 20,
      to: 40,
      text: "alpha\nbeta   gamma",
      truncated: true,
      originalWords: 5000,
      windowWords: 3,
    });
    expect(result.sourceFrom).toBe(20);
    expect(result.sourceTo).toBe(40);
    expect(result.beforeSnippet).toBe("alpha\nbeta   gamma");
    expect(result.windowed.text).toBe("alpha beta gamma");
    expect(result.windowed.truncated).toBe(true);
    expect(result.windowed.originalWords).toBe(5000);
    expect(result.windowed.windowWords).toBe(3);
  });

  it("flags softWarn using the same threshold as windowSelection", () => {
    const under = windowedRangeFromEditorWalk({
      from: 0,
      to: 10,
      text: "hi",
      truncated: false,
      originalWords: SELECTION_SOFT_WARN_WORDS - 1,
      windowWords: SELECTION_SOFT_WARN_WORDS - 1,
    });
    expect(under.windowed.softWarn).toBe(false);

    const over = windowedRangeFromEditorWalk({
      from: 0,
      to: 10,
      text: "hi",
      truncated: true,
      originalWords: SELECTION_SOFT_WARN_WORDS,
      windowWords: SELECTION_WINDOW_DEFAULT,
    });
    expect(over.windowed.softWarn).toBe(true);
  });
});

describe("selectionSoftWarnMessage", () => {
  it("mentions original and window sizes", () => {
    const m = selectionSoftWarnMessage(8000, 1200);
    expect(m).toContain("8,000");
    expect(m).toContain("1,200");
    expect(m).toMatch(/first/);
  });

  it("reflects tail / balanced modes", () => {
    expect(selectionSoftWarnMessage(8000, 1200, "tail")).toMatch(/last ~/);
    expect(selectionSoftWarnMessage(8000, 1200, "balanced")).toMatch(
      /start\+end ~1,200/,
    );
  });
});

describe("spark selection window (full selection or windowed)", () => {
  it("keeps short selections fully (no truncate)", () => {
    const short = "alpha beta gamma";
    const w = windowSelection(short);
    expect(w.truncated).toBe(false);
    expect(w.text).toBe("alpha beta gamma");
    expect(w.windowWords).toBe(w.originalWords);
  });

  it("windows long spark/sensory selections at default budget", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(" ");
    const w = windowSelection(long);
    expect(w.truncated).toBe(true);
    expect(w.windowWords).toBe(SELECTION_WINDOW_DEFAULT);
    expect(w.originalWords).toBe(2000);
    // Sensory maxTokens must use windowed words, not raw chapter length
    const tokens = rewriteClassMaxTokens(w.windowWords, 250);
    expect(tokens).toBeLessThanOrEqual(REWRITE_CLASS_MAX_TOKENS_CAP);
    expect(tokens).toBe(
      rewriteClassMaxTokens(SELECTION_WINDOW_DEFAULT, 250),
    );
  });
});
