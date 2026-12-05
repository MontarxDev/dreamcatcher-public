import { describe, expect, it } from "vitest";
import { correctNamesFromBible } from "@/domain/stt/nameHints";

const names = ["Tamsin", "Mirelle", "Elias Varga", "Greywater Point", "Orsk Thorne"];

describe("correctNamesFromBible", () => {
  it("fixes a near-miss spelling of a known name", () => {
    expect(correctNamesFromBible("Tamzin said that the letter was gone.", names)).toBe(
      "Tamsin said that the letter was gone.",
    );
    expect(correctNamesFromBible("Mirele laughed.", names)).toBe("Mirelle laughed.");
  });
  it("fixes multi-word names", () => {
    expect(correctNamesFromBible("We reached Gray Water Point at dusk.", names)).toBe(
      "We reached Greywater Point at dusk.",
    );
  });
  it("matches by sound for a first-name-only mention", () => {
    expect(correctNamesFromBible("Elius walked home.", names)).toBe("Elias walked home.");
  });
  it("leaves exact names alone", () => {
    const t = "Tamsin and Mirelle met Elias Varga.";
    expect(correctNamesFromBible(t, names)).toBe(t);
  });
  it("never rewrites ordinary lowercase words", () => {
    const t = "The mirror was in the tame and thin light.";
    expect(correctNamesFromBible(t, names)).toBe(t);
  });
  it("never rewrites common capitalised words that are not near a name", () => {
    const t = "Then The Captain left on Monday.";
    expect(correctNamesFromBible(t, names)).toBe(t);
  });
  it("needs a capitalised heard word (proper-noun shape) to correct", () => {
    expect(correctNamesFromBible("she told tamzin everything", names)).toBe(
      "she told tamzin everything",
    );
  });
  it("does not turn a real word that is a prefix of a name into the name", () => {
    const t = "Thorn bushes covered the path, and Mira walked on.";
    expect(correctNamesFromBible(t, ["Orsk Thorne", "Mirelle"])).toBe(t);
  });
  it("is a no-op with no names or empty text", () => {
    expect(correctNamesFromBible("Tamzin left.", [])).toBe("Tamzin left.");
    expect(correctNamesFromBible("", names)).toBe("");
  });
  it("does not change a word that is itself a different known name", () => {
    const t = "Tamsin met Tamara.";
    expect(correctNamesFromBible(t, ["Tamsin", "Tamara"])).toBe(t);
  });
  it("keeps trailing punctuation", () => {
    expect(correctNamesFromBible("Ask Tamzin, please.", names)).toBe("Ask Tamsin, please.");
  });
});
