/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import raw from "@/domain/import/__fixtures__/lanterns-of-port-ashen.md?raw";
import { splitIntoChaptersWithConfidence } from "@/domain/import/splitChapters";
import {
  detectCleanupSignals,
  manuscriptNeedsCleanup,
} from "@/domain/cleanup/detectCleanupSignals";

describe("detectCleanupSignals (heuristics before the cleanup offer)", () => {
  it("finds nothing in the clean live-test markdown manuscript", () => {
    const { chapters } = splitIntoChaptersWithConfidence({
      plainText: raw,
      defaultTitle: "x",
      markdown: true,
    } as never);
    const r = manuscriptNeedsCleanup(chapters.map((c) => c.html));
    expect(r.signals).toEqual([]);
    expect(r.needed).toBe(false);
  });

  it("flags dictation / messy prose", () => {
    const kinds = (p: string) => detectCleanupSignals([p]).map((s) => s.kind);
    expect(kinds("She walked in new paragraph he waited")).toContain("dictation");
    expect(kinds("He said it ended comma")).toContain("dictation");
    expect(kinds("I dont know what teh plan is.")).toContain("misspelling");
    expect(kinds("Then i saw the ship.")).toContain("lowercase-i");
    expect(kinds("the fog rolled in.")).toContain("lowercase-start");
    expect(kinds("The fog rolled in. the bell rang.")).toContain("lowercase-start");
    expect(kinds("She saw the the ship.")).toContain("doubled-word");
    expect(kinds("She waited , then left .")).toContain("space-before-punct");
    expect(kinds("She waited.  Then left.")).toContain("double-space");
    expect(kinds(`${"word ".repeat(70)}end`)).toContain("run-on");
  });

  it("does not flag normal fiction", () => {
    const clean = [
      "\u201cWell... maybe,\u201d she said. \u201cThat that was the plan, Mr. Reyes.\u201d",
      "Captain Reyes found her there, coat buttoned to the throat. \u201cYou're early,\u201d he said.",
      "It was a period of calm. No, no, she thought \u2014 not again!",
      "I watched the Kestrel sail; I knew the tide.",
    ];
    expect(detectCleanupSignals(clean)).toEqual([]);
  });
});
