import { describe, expect, it } from "vitest";
import { measureSentenceRhythm, RHYTHM_KNOBS, rhythmFromText } from "@/domain/style/rhythm";
import { rhythmNeedsRetry, strongerRhythmGuidance } from "@/domain/style/rhythmRetry";

const SAMPLE = "Go. The harbor lights stayed on through the long wet evening while boats knocked. Stop.";
const EVEN = "The harbor stayed dark tonight. The harbor stayed dark tonight. The harbor stayed dark tonight.";

describe("rhythm retry score", () => {
  it("retries when the draft's spread is farther than cvRetryGap", () => {
    const sample = rhythmFromText(SAMPLE);
    const output = rhythmFromText(EVEN);
    expect(sample.lengths.length).toBeGreaterThanOrEqual(2);
    expect(output.lengths.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(output.variation - sample.variation)).toBeGreaterThan(RHYTHM_KNOBS.cvRetryGap);
    expect(rhythmNeedsRetry(sample, output)).toBe(true);
  });

  it("keeps a draft whose spread is already close", () => {
    const sample = measureSentenceRhythm([4, 20, 5, 18]);
    const output = measureSentenceRhythm([5, 19, 4, 17]);
    expect(Math.abs(output.variation - sample.variation)).toBeLessThanOrEqual(RHYTHM_KNOBS.cvRetryGap);
    expect(rhythmNeedsRetry(sample, output)).toBe(false);
  });

  it("does not score an empty draft or a single sentence", () => {
    const sample = rhythmFromText(SAMPLE);
    expect(rhythmNeedsRetry(sample, rhythmFromText(""))).toBe(false);
    expect(rhythmNeedsRetry(sample, rhythmFromText("Only one sentence here."))).toBe(false);
    expect(rhythmNeedsRetry(measureSentenceRhythm([12]), rhythmFromText(EVEN))).toBe(false);
  });

  it("puts the stronger line after the measured guidance", () => {
    const line = strongerRhythmGuidance(rhythmFromText(SAMPLE));
    expect(line.startsWith("Sentence lengths in the sample")).toBe(true);
    expect(line).toContain("missed the sample");
    expect(line.endsWith("Keep the same story.")).toBe(true);
    expect(line.toLowerCase()).not.toContain("error");
    expect(line.toLowerCase()).not.toContain("failed");
  });
});
