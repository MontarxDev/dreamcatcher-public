import { describe, expect, it } from "vitest";
import {
  buildSelectionToolContext,
  selectionLookbackChiclets,
} from "@/domain/tools/buildSelectionToolContext";

describe("buildSelectionToolContext", () => {
  it("joins lookback + selection for mention-gate contextText", () => {
    const ctx = buildSelectionToolContext({
      beforePlain: "Alpha Bravo Charlie Delta Echo Foxtrot.",
      selectionText: "SELECTION_HERE",
      chapterTitle: "Ch 2",
      genreGuard: "GUARD",
    });
    expect(ctx.lookback).toBe("Alpha Bravo Charlie Delta Echo Foxtrot.");
    expect(ctx.contextText).toContain("SELECTION_HERE");
    expect(ctx.contextText).toContain("Foxtrot");
    expect(ctx.continuityBlock).toContain("Chapter: Ch 2");
    expect(ctx.promptPrefix).toContain(ctx.continuityBlock);
    expect(ctx.promptPrefix.startsWith("GUARD")).toBe(true);
    expect(ctx.unlistedLine).toBe("");
  });

  it("appends unlisted names line and chiclet when harvest finds unknowns", () => {
    const ctx = buildSelectionToolContext({
      beforePlain: "Mara and Kael entered Rivermark before dawn.",
      selectionText: "SELECTION_HERE.",
      knownNames: new Set(["mara", "kael"]),
    });
    expect(ctx.unlistedLine).toMatch(/Names seen nearby \(not in Bible\):/);
    expect(ctx.unlistedLine).toContain("Rivermark");
    expect(ctx.promptPrefix).toContain(ctx.unlistedLine);
    const chips = selectionLookbackChiclets(ctx);
    expect(chips.some((c) => c.kind === "lookback")).toBe(true);
    const unlisted = chips.find((c) => c.kind === "unlisted");
    expect(unlisted).toMatchObject({
      id: "unlisted",
      label: "Unlisted names",
      kind: "unlisted",
    });
    expect(ctx.harvest.map((c) => c.name)).toContain("Rivermark");
    expect(unlisted?.names?.map((n) => n.name)).toEqual(
      ctx.harvest.map((c) => c.name),
    );
  });

  it("skips unlisted chiclet when knownNames omitted", () => {
    const ctx = buildSelectionToolContext({
      beforePlain: "Rivermark glowed.",
      selectionText: "SELECTION_HERE.",
    });
    expect(ctx.unlistedLine).toBe("");
    expect(
      selectionLookbackChiclets(ctx).some((c) => c.kind === "unlisted"),
    ).toBe(false);
  });

  it("caps the lookback at lookbackMaxWords", () => {
    const ctx = buildSelectionToolContext({
      beforePlain: Array.from({ length: 100 }, (_, i) => `w${i}`).join(" "),
      selectionText: "sel",
      lookbackMaxWords: 10,
    });
    expect(ctx.lookback.split(" ")).toHaveLength(10);
    expect(ctx.lookback.endsWith("w99")).toBe(true);
  });
});
