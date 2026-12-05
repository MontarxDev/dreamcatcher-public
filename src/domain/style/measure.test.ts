import { describe, expect, it } from "vitest";
import { countSyllables, measureProse } from "@/domain/style/measure";

describe("countSyllables", () => {
  it("counts vowel groups and keeps a minimum of one", () => {
    expect(countSyllables("I")).toBe(1);
    expect(countSyllables("the")).toBe(1);
    expect(countSyllables("home")).toBe(1);
    expect(countSyllables("walked")).toBe(2);
    expect(countSyllables("harbor")).toBe(2);
  });
});

describe("measureProse", () => {
  const twin = "I walked home. I walked home.";

  it("counts words, sentences, person, and tense from the text", () => {
    const m = measureProse(twin);
    expect(m.wordCount).toBe(6);
    expect(m.sentenceCount).toBe(2);
    expect(m.avgSentenceWords).toBe(3);
    expect(m.sentenceLengthSd).toBe(0);
    expect(m.pov).toBe("first");
    expect(m.povCounts).toEqual({ first: 2, second: 0, third: 0 });
    expect(m.tense).toBe("past");
    expect(m.tenseCounts.past).toBe(2);
    expect(m.dialogueWords).toBe(0);
    expect(m.dialogueRatio).toBe(0);
    expect(m.paragraphCount).toBe(1);
    expect(m.avgParagraphWords).toBe(6);
    expect(m.signatureWords).toEqual(["home", "walked"]);
    expect(m.signaturePhrases).toEqual(["walked home"]);
    expect(m.counts.walked).toBe(2);
    expect(m.counts.i).toBe(2);
  });

  it("uses the Flesch-Kincaid formula on the counted words and syllables", () => {
    const m = measureProse(twin);
    expect(m.syllableCount).toBe(8);
    expect(m.readingGrade).toBeCloseTo(
      0.39 * (m.wordCount / m.sentenceCount) + 11.8 * (m.syllableCount / m.wordCount) - 15.59,
      8,
    );
  });

  it("counts words inside quotes as dialogue", () => {
    const m = measureProse('She said, "Go home now."');
    expect(m.wordCount).toBe(5);
    expect(m.dialogueWords).toBe(3);
    expect(m.dialogueRatio).toBeCloseTo(3 / 5);
    expect(m.pov).toBe("third");
    expect(m.tense).toBe("past");
  });

  it("calls person and tense mixed when neither side reaches 60%", () => {
    const m = measureProse("I saw her. She waved at me.");
    expect(m.povCounts.first).toBe(2);
    expect(m.povCounts.third).toBe(2);
    expect(m.pov).toBe("mixed");
  });

  it("leaves the reading grade unset when there are no sentences", () => {
    const m = measureProse("   ");
    expect(m.wordCount).toBe(0);
    expect(m.sentenceCount).toBe(0);
    expect(m.readingGrade).toBeNull();
    expect(m.signatureWords).toEqual([]);
  });

  it("only lists fillers that appear at least twice", () => {
    const m = measureProse("I just walked. I just walked. I really walked.");
    expect(m.fillerWords).toContain("just");
    expect(m.fillerWords).not.toContain("really");
    expect(m.counts.just).toBe(2);
  });

  it("measures paragraph length from blank-line breaks", () => {
    const m = measureProse("I walked home slowly.\n\nI walked home slowly.");
    expect(m.paragraphCount).toBe(2);
    expect(m.avgParagraphWords).toBe(4);
  });
});
