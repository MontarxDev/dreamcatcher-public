import { describe, expect, it } from "vitest";
import {
  cleanDictatedText,
  normalizeDisfluencyLevel,
  parseWordList,
} from "@/domain/stt/dictationClean";

describe("parseWordList", () => {
  it("splits on commas/newlines, trims, lowercases, de-dupes, caps length", () => {
    expect(parseWordList(" Hmm, basically\nactually , hmm ")).toEqual([
      "hmm",
      "basically",
      "actually",
    ]);
    expect(parseWordList("")).toEqual([]);
    expect(parseWordList(undefined)).toEqual([]);
    expect(parseWordList(Array.from({ length: 500 }, (_, i) => `w${i}`).join(",")).length).toBe(100);
  });
});

describe("normalizeDisfluencyLevel", () => {
  it("accepts the three levels and defaults anything else to light", () => {
    expect(normalizeDisfluencyLevel("off")).toBe("off");
    expect(normalizeDisfluencyLevel("full")).toBe("full");
    expect(normalizeDisfluencyLevel("light")).toBe("light");
    expect(normalizeDisfluencyLevel("nope")).toBe("light");
    expect(normalizeDisfluencyLevel(undefined)).toBe("light");
  });
});

describe("cleanDictatedText", () => {
  it("light: removes fillers and stutters, fixes case and spacing", () => {
    expect(
      cleanDictatedText("um i I I want to , uh, go home", { level: "light" }),
    ).toBe("I want to go home");
  });
  it("off: keeps verbatim words but still tidies spacing/case and drops [Music]", () => {
    expect(
      cleanDictatedText("[Music] um i I I want to go", { level: "off" }),
    ).toBe("Um i I I want to go");
  });
  it("honours the user's keep/remove lists", () => {
    expect(
      cleanDictatedText("hmm well basically we go", {
        level: "light",
        keepWords: "hmm",
        removeWords: "basically",
      }),
    ).toBe("Hmm well we go");
  });
  it("full: drops a self-correction", () => {
    expect(
      cleanDictatedText("He opened the, no wait, he closed the door.", { level: "full" }),
    ).toBe("He closed the door.");
  });
  it("returns an empty string when nothing but filler was said", () => {
    expect(cleanDictatedText("Um, uh.", { level: "light" })).toBe("");
  });
});
