import { describe, expect, it } from "vitest";
import { measureProse } from "@/domain/style/measure";
import { measureSentenceRhythm, RHYTHM_KNOBS, rhythmFromText, rhythmGuidance } from "@/domain/style/rhythm";

describe("sentence rhythm measurement", () => {
  it("scores a jumping sample as wider than an even one", () => {
    const even = measureSentenceRhythm([12, 12, 12, 12]);
    const jumping = measureSentenceRhythm([3, 28, 4, 30]);

    expect(even.lengths).toEqual([12, 12, 12, 12]);
    expect(even.variation).toBe(0);
    expect(even.burstiness).toBeCloseTo(-1);
    expect(even.bursty).toBe(false);
    expect(even.shortShare).toBe(0);
    expect(even.longShare).toBe(0);

    expect(jumping.lengths).toEqual([3, 28, 4, 30]);
    expect(jumping.variation).toBeGreaterThan(even.variation);
    expect(jumping.variation).toBeGreaterThanOrEqual(RHYTHM_KNOBS.burstySpread);
    expect(jumping.burstiness).toBeGreaterThan(even.burstiness);
    expect(jumping.burstiness).toBeCloseTo((jumping.spread - jumping.average) / (jumping.spread + jumping.average));
    expect(jumping.bursty).toBe(true);
    expect(jumping.shortShare).toBe(0.5);
    expect(jumping.longShare).toBeGreaterThan(0);
    expect(jumping.longShare).toBeLessThan(1);
  });

  it("uses the same lengths the prose measurement counted", () => {
    const text = "Go. The harbor lights stayed on through the long wet evening while boats knocked. Stop.";
    const lengths = measureProse(text).sentenceLengths;
    const rhythm = rhythmFromText(text);
    expect(rhythm.lengths).toEqual(lengths);
    expect(lengths).toEqual([1, 13, 1]);
    expect(rhythm.bursty).toBe(true);
    expect(rhythmGuidance(rhythm)).toContain("1, 13, 1");
    expect(rhythmGuidance(rhythm)).toContain("Do not level every sentence");
    expect(rhythmGuidance(rhythm)).toContain("fragments, dialogue beats, questions, and sensory snaps");
    expect(rhythmGuidance(rhythm)).toContain("pronoun and a verb");
    expect(rhythmGuidance(rhythm)).not.toContain("25 words or more");
  });

  it("keeps long sentences long when the sample has them", () => {
    const rhythm = measureSentenceRhythm([4, 28, 6, 31]);
    const line = rhythmGuidance(rhythm);
    expect(line).toContain("25 words or more");
    expect(line).toContain("Keep those long sentences long");
    expect(line).toContain("fragments, dialogue beats, questions, and sensory snaps");
    expect(line).toContain("normal prose paragraphs");
  });

  it("keeps a flat sample on a steadier pace", () => {
    const rhythm = measureSentenceRhythm([11, 12, 11, 13]);
    expect(rhythm.bursty).toBe(false);
    const line = rhythmGuidance(rhythm);
    expect(line).toContain("11, 12, 11, 13");
    expect(line).toContain("steadier length");
    expect(line).not.toContain("Do not level every sentence");
    expect(line).toContain("normal prose paragraphs");
    expect(line).toContain("Do not put each sentence on its own line");
  });
});
