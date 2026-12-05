import { describe, expect, it } from "vitest";
import { cleanDictatedText } from "@/domain/stt/dictationClean";

describe("cleanDictatedText with Story Bible names", () => {
  it("fixes a near-miss name and still cleans fillers", () => {
    expect(
      cleanDictatedText("um Tamzin said that that the letter was gone", {
        level: "light",
        names: ["Tamsin"],
      }),
    ).toBe("Tamsin said that the letter was gone");
  });
  it("does nothing to names when verbatim is chosen? still corrects spelling (not a disfluency)", () => {
    expect(
      cleanDictatedText("Tamzin left", { level: "off", names: ["Tamsin"] }),
    ).toBe("Tamsin left");
  });
  it("is unchanged without names", () => {
    expect(cleanDictatedText("Tamzin left", { level: "light" })).toBe("Tamzin left");
  });
});
