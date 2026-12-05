import { describe, expect, it } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { buildProfileFromSamples } from "@/domain/style/fromSamples";
import { newStyleSample } from "@/domain/style/profile";
import { activeStyleBrief, injectStyleBrief, STYLE_BRIEF_HEADER } from "@/domain/style/inject";
import { useBibleStore } from "@/stores/bibleStore";

function profile() {
  return buildProfileFromSamples([
    newStyleSample({
      title: "Harbor",
      source: "paste",
      text: "I walked home. I walked home. The harbor stayed dark. The harbor stayed dark.",
    }),
  ]);
}

describe("style brief injection", () => {
  it("prepends the brief and leaves a prompt alone when the brief is empty", () => {
    const brief = `sentences average ${profile().avgSentenceWords} words`;
    const out = injectStyleBrief("Write the next paragraph.", brief);
    expect(out.startsWith(STYLE_BRIEF_HEADER)).toBe(true);
    expect(out).toContain(brief);
    expect(out.endsWith("Write the next paragraph.")).toBe(true);
    expect(injectStyleBrief("Write the next paragraph.", "  ")).toBe("Write the next paragraph.");
  });

  it("stays empty until the profile is on and the tool toggle is on", () => {
    const off = profile();
    off.enabled = false;
    expect(activeStyleBrief("write", off)).toBe("");
    const on = profile();
    on.tools.write = false;
    expect(activeStyleBrief("write", on)).toBe("");
    expect(activeStyleBrief("rewrite", on)).toContain("Sentence lengths in the sample");
    const live = profile();
    expect(activeStyleBrief("describe", live)).toContain(`${live.avgSentenceWords}`);
  });

  it("reads the project profile from the Story Bible", () => {
    const data = emptyStoryBibleData();
    data.styleProfile = profile();
    data.styleProfile.tools.brainstorm = false;
    useBibleStore.setState({ data });
    expect(activeStyleBrief("write")).toContain("harbor");
    expect(activeStyleBrief("brainstorm")).toBe("");
    data.styleProfile.enabled = false;
    useBibleStore.setState({ data });
    expect(activeStyleBrief("write")).toBe("");
  });
});
