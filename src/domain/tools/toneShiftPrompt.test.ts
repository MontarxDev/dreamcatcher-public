import { describe, expect, it } from "vitest";
import {
  buildToneContinuePrompt,
  buildToneRestylePrompt,
  TONE_SHIFT_LABELS,
  toneListLabel,
} from "./toneShiftPrompt";

describe("toneListLabel", () => {
  it("joins tones or falls back", () => {
    expect(toneListLabel(["Ominous", "Gothic"])).toBe("Ominous, Gothic");
    expect(toneListLabel([])).toBe("subtle tonal shift");
  });
});

describe("buildToneContinuePrompt", () => {
  it("asks for continuation only — never restyles existing text", () => {
    const prompt = buildToneContinuePrompt({
      recentText: "She opened the door.",
      tones: ["Ominous"],
      targetWords: 150,
      creativity: 0.7,
      proseModeInstruction: "Craft: literary.",
      variantIndex: 0,
      variantCount: 1,
    });
    expect(prompt).toContain("Continue in tone");
    expect(prompt).toContain("Ominous");
    expect(prompt).toContain("Do not rewrite earlier text");
    expect(prompt).toContain("continue from the end");
    expect(prompt).toContain("She opened the door.");
    expect(prompt).not.toMatch(/restyle the selected/i);
    expect(prompt).not.toContain("Original:\n");
  });

  it("handles empty document", () => {
    const prompt = buildToneContinuePrompt({
      recentText: "   ",
      tones: ["Upbeat"],
      targetWords: 50,
      creativity: 0.5,
      proseModeInstruction: "Craft.",
      variantIndex: 0,
      variantCount: 2,
    });
    expect(prompt).toContain("document is empty");
    expect(prompt).toContain("variant 1 of 2");
  });
});

describe("buildToneRestylePrompt", () => {
  it("asks to rewrite the selection with tone + Original block", () => {
    const prompt = buildToneRestylePrompt({
      original: "He walked home slowly.",
      truncated: false,
      tones: ["Sarcastic", "Fast-Paced"],
      variantIndex: 1,
      variantCount: 3,
    });
    expect(prompt).toContain("Restyle selection");
    expect(prompt).toContain("Sarcastic, Fast-Paced");
    expect(prompt).toContain('Original:\n"""\nHe walked home slowly.\n"""');
    expect(prompt).toContain("variant 2 of 3");
    expect(prompt).not.toContain("continue from the end");
    expect(prompt).not.toContain("Do not rewrite earlier text");
  });

  it("notes truncation when selection was windowed", () => {
    const prompt = buildToneRestylePrompt({
      original: "excerpt…",
      truncated: true,
      tones: [],
      variantIndex: 0,
      variantCount: 1,
    });
    expect(prompt).toContain("truncated for length");
    expect(prompt).toContain("subtle tonal shift");
  });
});

describe("TONE_SHIFT_LABELS", () => {
  it("uses honest dual-mode History labels", () => {
    expect(TONE_SHIFT_LABELS.continue).toMatch(/Continue/i);
    expect(TONE_SHIFT_LABELS.restyle).toMatch(/Restyle/i);
    expect(TONE_SHIFT_LABELS.continue).not.toEqual(TONE_SHIFT_LABELS.restyle);
  });
});
