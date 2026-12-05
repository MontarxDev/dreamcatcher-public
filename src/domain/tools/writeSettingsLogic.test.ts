import { describe, expect, it } from "vitest";
import {
  WRITE_CARD_COUNT_DEFAULT,
  WRITE_CARD_COUNT_MAX,
  WRITE_CARD_COUNT_MIN,
  WRITE_CUSTOM_LENGTH_DEFAULT,
  WRITE_CUSTOM_LENGTH_MAX,
  WRITE_CUSTOM_LENGTH_MIN,
  WRITE_LOOKBACK_MAX,
  WRITE_LOOKBACK_MIN,
  WRITE_LOOKBACK_WORDS,
  WRITE_MAX_TOKENS_FLOOR,
  WRITE_SLIM_BIBLE_LOOKBACK_THRESHOLD,
  clampCardCount,
  clampCreativity,
  clampCustomLength,
  countLookbackWords,
  isValidWriteLookback,
  resolveTargetWordCount,
  shouldSlimBibleForWrite,
  windowWriteLookback,
  windowWriteLookbackBeforeCursor,
  writeMaxTokens,
  writeTemperature,
} from "./writeSettingsLogic";
import {
  buildWriteUserPrompt,
  multiCardContinuityBudget,
  WRITE_SYSTEM_PROMPT,
} from "./runWrite";
import {
  CHAPTER_CONTINUITY_MAX_DOCS,
  CHAPTER_CONTINUITY_MAX_WORDS,
} from "./assembleChapterContinuity";
import { PRIOR_BOOK_CONTINUITY_MAX_WORDS } from "@/domain/series/assemblePriorBookContinuity";

describe("Write settings clamps (HOW §3.1)", () => {
  it("clamps card count to 1–5", () => {
    expect(clampCardCount(0)).toBe(WRITE_CARD_COUNT_MIN);
    expect(clampCardCount(1)).toBe(1);
    expect(clampCardCount(3)).toBe(3);
    expect(clampCardCount(5)).toBe(WRITE_CARD_COUNT_MAX);
    expect(clampCardCount(9)).toBe(WRITE_CARD_COUNT_MAX);
    expect(clampCardCount(2.7)).toBe(3);
    expect(clampCardCount(Number.NaN)).toBe(WRITE_CARD_COUNT_DEFAULT);
  });

  it("clamps creativity to 0–1", () => {
    expect(clampCreativity(-1)).toBe(0);
    expect(clampCreativity(0)).toBe(0);
    expect(clampCreativity(0.7)).toBe(0.7);
    expect(clampCreativity(1)).toBe(1);
    expect(clampCreativity(2)).toBe(1);
  });

  it("clamps custom length to 40–600 (HOW slider)", () => {
    expect(clampCustomLength(10)).toBe(WRITE_CUSTOM_LENGTH_MIN);
    expect(clampCustomLength(40)).toBe(40);
    expect(clampCustomLength(200)).toBe(200);
    expect(clampCustomLength(600)).toBe(WRITE_CUSTOM_LENGTH_MAX);
    expect(clampCustomLength(1500)).toBe(WRITE_CUSTOM_LENGTH_MAX);
    expect(clampCustomLength(Number.NaN)).toBe(WRITE_CUSTOM_LENGTH_DEFAULT);
  });
});

describe("resolveTargetWordCount", () => {
  it("returns preset word targets", () => {
    expect(resolveTargetWordCount(50, 999)).toBe(50);
    expect(resolveTargetWordCount(150, 999)).toBe(150);
    expect(resolveTargetWordCount(300, 999)).toBe(300);
  });

  it("uses clamped custom when preset is custom", () => {
    expect(resolveTargetWordCount("custom", 200)).toBe(200);
    expect(resolveTargetWordCount("custom", 10)).toBe(40);
    expect(resolveTargetWordCount("custom", 900)).toBe(600);
  });
});

describe("Write lookback (premium coherence: 1500–2000, target 1800)", () => {
  it("targets 1800 words within 1500–2000 band", () => {
    expect(WRITE_LOOKBACK_WORDS).toBe(1800);
    expect(isValidWriteLookback(WRITE_LOOKBACK_WORDS)).toBe(true);
    expect(WRITE_LOOKBACK_MIN).toBe(1500);
    expect(WRITE_LOOKBACK_MAX).toBe(2000);
    expect(isValidWriteLookback(1500)).toBe(true);
    expect(isValidWriteLookback(2000)).toBe(true);
    // Old HOW 400–600 band is intentionally below premium window
    expect(isValidWriteLookback(500)).toBe(false);
    expect(isValidWriteLookback(300)).toBe(false);
    expect(isValidWriteLookback(2500)).toBe(false);
  });

  it("counts lookback words like the editor", () => {
    expect(countLookbackWords("")).toBe(0);
    expect(countLookbackWords("  one two  three ")).toBe(3);
  });

  it("slims Bible when lookback already carries voice", () => {
    expect(shouldSlimBibleForWrite(399)).toBe(false);
    expect(shouldSlimBibleForWrite(WRITE_SLIM_BIBLE_LOOKBACK_THRESHOLD)).toBe(
      true,
    );
    expect(shouldSlimBibleForWrite(500)).toBe(true);
    // Full coherence lookback always crosses slim threshold
    expect(shouldSlimBibleForWrite(WRITE_LOOKBACK_WORDS)).toBe(true);
  });

  it("windowWriteLookback keeps short text unchanged", () => {
    expect(windowWriteLookback("one two three", 10)).toBe("one two three");
    expect(windowWriteLookback("  spaced   words  ", 5)).toBe("spaced words");
    expect(windowWriteLookback("", 1800)).toBe("");
    expect(windowWriteLookback("only", 0)).toBe("");
  });

  it("windowWriteLookback takes trailing maxWords (not leading)", () => {
    const words = Array.from({ length: 2500 }, (_, i) => `w${i}`);
    const text = words.join(" ");
    const windowed = windowWriteLookback(text, WRITE_LOOKBACK_WORDS);
    const out = windowed.split(/\s+/);
    expect(out).toHaveLength(WRITE_LOOKBACK_WORDS);
    expect(out[0]).toBe("w700"); // 2500 - 1800 = 700
    expect(out[out.length - 1]).toBe("w2499");
    expect(countLookbackWords(windowed)).toBe(WRITE_LOOKBACK_WORDS);
  });

  it("windowWriteLookback default budget is WRITE_LOOKBACK_WORDS", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `x${i}`).join(" ");
    const windowed = windowWriteLookback(words);
    expect(countLookbackWords(windowed)).toBe(WRITE_LOOKBACK_WORDS);
    expect(windowed.startsWith("x200")).toBe(true); // 2000 - 1800 = 200
  });

  it("windowWriteLookback edge: exact budget and oversize whitespace", () => {
    const exact = Array.from({ length: 1800 }, (_, i) => `e${i}`).join(" ");
    expect(windowWriteLookback(exact)).toBe(exact);
    const withNl = "a\n\nb\t\tc   d";
    expect(windowWriteLookback(withNl, 2)).toBe("c d");
  });

  it("windowWriteLookback on before-cursor prefix excludes post-cursor future (P0-03)", () => {
    const before = Array.from({ length: 100 }, (_, i) => `b${i}`).join(" ");
    const after = Array.from({ length: 100 }, (_, i) => `a${i}`).join(" ");
    // Runtime: getEditorTextBeforeCursor → window last maxWords of before only
    const lookback = windowWriteLookback(before, 50);
    expect(lookback.split(/\s+/)).toHaveLength(50);
    expect(lookback.endsWith("b99")).toBe(true);
    expect(lookback).not.toMatch(/\ba\d+\b/);
    // Full doc trailing window would wrongly include future prose after caret
    const endOfDoc = windowWriteLookback(`${before} ${after}`, 50);
    expect(endOfDoc).toMatch(/\ba\d+\b/);
  });

  it("windowWriteLookbackBeforeCursor slices at caret word index then windows", () => {
    const full = Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ");
    // Caret after word 10 (indices 0..9 before cursor)
    const mid = windowWriteLookbackBeforeCursor(full, 10, 5);
    expect(mid).toBe("w5 w6 w7 w8 w9");
    // Caret at start → empty lookback
    expect(windowWriteLookbackBeforeCursor(full, 0, 1800)).toBe("");
    // Caret at end → same as full trailing window
    expect(windowWriteLookbackBeforeCursor(full, 20, 5)).toBe(
      windowWriteLookback(full, 5),
    );
    // Caret past end clamps
    expect(windowWriteLookbackBeforeCursor(full, 100, 3)).toBe("w17 w18 w19");
  });
});

describe("writeMaxTokens / writeTemperature", () => {
  it("floors maxTokens and scales with target words", () => {
    expect(writeMaxTokens(10)).toBe(WRITE_MAX_TOKENS_FLOOR);
    expect(writeMaxTokens(150)).toBe(Math.round(150 * 2.2));
    expect(writeMaxTokens(300)).toBe(Math.round(300 * 2.2));
  });

  it("maps creativity into temperature band 0.3–1.0", () => {
    expect(writeTemperature(0)).toBeCloseTo(0.3);
    expect(writeTemperature(1)).toBeCloseTo(1.0);
    expect(writeTemperature(0.7)).toBeCloseTo(0.3 + 0.7 * 0.7);
  });
});

describe("buildWriteUserPrompt (modes + context layers)", () => {
  const base = {
    recentText: "She opened the door slowly.",
    instruction: undefined as string | undefined,
    tones: [] as string[],
    targetWords: 150,
    creativity: 0.7,
    proseMode: "muse-1.5",
    variantIndex: 0,
    variantCount: 1,
  };

  it("Auto: natural continuation, no silent apply language", () => {
    const prompt = buildWriteUserPrompt({ ...base, mode: "auto" });
    expect(prompt).toContain("Mode: Auto");
    expect(prompt).toContain("continue the story naturally");
    expect(prompt).toContain("She opened the door slowly.");
    expect(prompt).toContain("Target length: about 150 words");
    expect(prompt).toContain("Creativity: 0.70");
    expect(prompt).not.toMatch(/overwrite|auto-apply|insert into manuscript/i);
  });

  it("Guided: follows instruction, prose only", () => {
    const prompt = buildWriteUserPrompt({
      ...base,
      mode: "guided",
      instruction: "A storm begins outside.",
    });
    expect(prompt).toContain("Mode: Guided");
    expect(prompt).toContain("A storm begins outside.");
    expect(prompt).toContain("Output only the new prose");
  });

  it("Tone Shift: continue-in-tone path (not restyle)", () => {
    const prompt = buildWriteUserPrompt({
      ...base,
      mode: "toneShift",
      tones: ["Ominous", "Gothic"],
    });
    expect(prompt).toContain("Continue in tone");
    expect(prompt).toContain("Ominous");
    expect(prompt).toContain("Do not rewrite earlier text");
    expect(prompt).not.toMatch(/Restyle selection/i);
  });

  it("injects key details and empty-doc opening when needed", () => {
    const withDetails = buildWriteUserPrompt({
      ...base,
      mode: "auto",
      keyDetails: "Never mention the vault.",
    });
    expect(withDetails).toContain("Key details: Never mention the vault.");

    const empty = buildWriteUserPrompt({
      ...base,
      mode: "auto",
      recentText: "   ",
    });
    expect(empty).toContain("document is empty");
    expect(empty).toContain("strong opening");
  });

  it("includes variant differentiation for multi-card batches", () => {
    const prompt = buildWriteUserPrompt({
      ...base,
      mode: "auto",
      variantIndex: 2,
      variantCount: 5,
    });
    expect(prompt).toContain("variant 3 of 5");
    expect(prompt).toContain("meaningfully different");
  });

  it("prose mode injects craft profile text, not a model-suite claim", () => {
    const prompt = buildWriteUserPrompt({ ...base, mode: "auto" });
    expect(prompt).toMatch(/Literary craft/i);
    expect(prompt).not.toMatch(
      /\b(using|via|powered by|running on)\s+(claude|gpt|muse)\b/i,
    );
    expect(prompt).not.toMatch(/\bmodel suite\b/i);
  });

  it("coherence stack system prompt requires craft + continuity, no apply language", () => {
    expect(WRITE_SYSTEM_PROMPT).toMatch(/prose craft/i);
    expect(WRITE_SYSTEM_PROMPT).toMatch(/Chapter Continuity/i);
    expect(WRITE_SYSTEM_PROMPT).toMatch(/world rules consistent/i);
    expect(WRITE_SYSTEM_PROMPT).not.toMatch(
      /overwrite|auto-apply|insert into manuscript|silent/i,
    );
  });

  it("includes chapter/prior continuity blocks when provided", () => {
    const prompt = buildWriteUserPrompt({
      ...base,
      mode: "auto",
      continuityBlock: "Chapter Continuity:\nPrior chapter ended at the gate.",
      priorBookBlock: "Prior books: Book 1 established the vault key.",
    });
    expect(prompt).toContain("Prior chapter ended at the gate.");
    expect(prompt).toContain("Book 1 established the vault key.");
  });
});

describe("multiCardContinuityBudget (P2-14)", () => {
  it("keeps full budget for single card", () => {
    const b = multiCardContinuityBudget(1);
    expect(b.maxWords).toBe(CHAPTER_CONTINUITY_MAX_WORDS);
    expect(b.maxDocs).toBe(CHAPTER_CONTINUITY_MAX_DOCS);
    expect(b.priorBookMaxWords).toBe(PRIOR_BOOK_CONTINUITY_MAX_WORDS);
  });

  it("halves chapter continuity and prior-book budget when cardCount > 1", () => {
    const b = multiCardContinuityBudget(3);
    expect(b.maxWords).toBe(Math.floor(CHAPTER_CONTINUITY_MAX_WORDS / 2));
    expect(b.maxDocs).toBe(
      Math.max(8, Math.floor(CHAPTER_CONTINUITY_MAX_DOCS / 2)),
    );
    expect(b.priorBookMaxWords).toBe(
      Math.floor(PRIOR_BOOK_CONTINUITY_MAX_WORDS / 2),
    );
  });
});
