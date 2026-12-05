import { describe, expect, it } from "vitest";
import {
  cleanTranscript,
  collapseRepeatedWords,
  fixSpaceBeforePunct,
  normalizeTranscript,
  spliceTranscript,
  stripFillers,
  withDictationTrailingSpace,
} from "@/domain/stt/insertTranscript";

describe("spliceTranscript", () => {
  it("appends with spacing", () => {
    const { next } = spliceTranscript("Hello", "world");
    expect(next).toBe("Hello World");
  });

  it("replaces selection", () => {
    const { next, caret } = spliceTranscript("Hello world", "there", 6, 11);
    expect(next).toBe("Hello There");
    expect(caret).toBe(11);
  });
});

describe("normalizeTranscript", () => {
  it("capitalizes and fixes punct spacing", () => {
    expect(normalizeTranscript("  hello there  ")).toBe("Hello there");
    expect(normalizeTranscript("hello .")).toBe("Hello.");
  });
});

describe("stripFillers", () => {
  it("removes um/uh/erm/hmm", () => {
    expect(stripFillers("Um, hello uh world erm hmm")).toBe("hello world");
  });
});

describe("collapseRepeatedWords", () => {
  it("collapses stutters", () => {
    expect(collapseRepeatedWords("the the cat")).toBe("the cat");
  });
});

describe("fixSpaceBeforePunct", () => {
  it("removes space before punctuation", () => {
    expect(fixSpaceBeforePunct("Hello , world !")).toBe("Hello, world!");
  });
});

describe("cleanTranscript", () => {
  it("re-capitalizes after leading filler strip", () => {
    expect(
      cleanTranscript("Um, hello there", { stripFillers: true }),
    ).toBe("Hello there");
  });

  it("applies repeats and sentence capitals", () => {
    expect(
      cleanTranscript("yes yes. okay", { collapseRepeats: true }),
    ).toBe("Yes. Okay");
  });
});

describe("withDictationTrailingSpace", () => {
  it("adds trailing space at end of document", () => {
    expect(withDictationTrailingSpace("Hello", null)).toBe("Hello ");
    expect(withDictationTrailingSpace("Hello", "")).toBe("Hello ");
  });

  it("skips trailing space before punctuation", () => {
    expect(withDictationTrailingSpace("Hello", ".")).toBe("Hello");
    expect(withDictationTrailingSpace("Hello", ",")).toBe("Hello");
    expect(withDictationTrailingSpace("Hello", "!")).toBe("Hello");
  });

  it("skips when next is already whitespace", () => {
    expect(withDictationTrailingSpace("Hello", " ")).toBe("Hello");
  });

  it("does not double space", () => {
    expect(withDictationTrailingSpace("Hello ", null)).toBe("Hello ");
  });
});
