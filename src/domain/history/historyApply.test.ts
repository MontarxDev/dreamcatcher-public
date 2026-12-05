import { describe, expect, it } from "vitest";
import {
  canReplaceFromHistory,
  HISTORY_REPLACE_ALLOWLIST,
  isBibleSuggestCard,
  isCanvasOutlineCard,
  isCanvasTwistCard,
  isRelatedWordsHistoryCard,
  isSelectionRewriteHistoryTool,
  usesHistorySourceRange,
  usesInsertAfterFromHistory,
  usesInsertBeforeFromHistory,
} from "./historyApply";

describe("HISTORY_REPLACE_ALLOWLIST (closed)", () => {
  it("contains only rewrite-class tools — not advisory/invent/canvas/describe", () => {
    expect([...HISTORY_REPLACE_ALLOWLIST].sort()).toEqual(
      [
        "expand",
        "quickEdit",
        "rewrite",
        "sensory",
        "toneRestyle",
      ].sort(),
    );
  });

  it("does not include Feedback, Continuity, canvas, write, describe, or story tools", () => {
    const set = new Set<string>(HISTORY_REPLACE_ALLOWLIST);
    for (const tool of [
      "feedback",
      "shrink",
      "continuity",
      "canvas",
      "write",
      "plugin",
      "brainstorm",
      "worldmap",
      "analyze",
      "draft",
      "visualize",
      "bible-suggest",
      "describe",
    ]) {
      expect(set.has(tool)).toBe(false);
    }
  });
});

describe("canReplaceFromHistory", () => {
  it("allowlists selection rewrite tools (exact ids)", () => {
    for (const tool of HISTORY_REPLACE_ALLOWLIST) {
      expect(canReplaceFromHistory(tool)).toBe(true);
    }
  });

  it("hides Replace for advisory, invent-style, and describe tools", () => {
    for (const tool of [
      "feedback",
      "shrink",
      "brainstorm",
      "continuity",
      "worldmap",
      "bible-suggest",
      "write",
      "canvas",
      "plugin",
      "analyze",
      "draft",
      "visualize",
      "describe",
    ]) {
      expect(canReplaceFromHistory(tool)).toBe(false);
    }
  });

  it("rejects empty, whitespace, and case variants (exact match only)", () => {
    expect(canReplaceFromHistory("")).toBe(false);
    expect(canReplaceFromHistory("  rewrite  ")).toBe(false);
    expect(canReplaceFromHistory("Rewrite")).toBe(false);
    expect(canReplaceFromHistory("REWRITE")).toBe(false);
    expect(canReplaceFromHistory("quickedit")).toBe(false);
    expect(canReplaceFromHistory("tone-restyle")).toBe(false);
    expect(canReplaceFromHistory("tone_restyle")).toBe(false);
  });

  it("rejects unknown / plugin-style tool ids", () => {
    expect(canReplaceFromHistory("plugin:my-tool")).toBe(false);
    expect(canReplaceFromHistory("rewrite-extra")).toBe(false);
    expect(canReplaceFromHistory("sensoryRewrite")).toBe(false);
  });
});

describe("usesHistorySourceRange", () => {
  it("is true exactly for Replace-allowlisted tools (range Replace path)", () => {
    for (const tool of HISTORY_REPLACE_ALLOWLIST) {
      expect(usesHistorySourceRange(tool)).toBe(true);
    }
    expect(usesHistorySourceRange("feedback")).toBe(false);
    expect(usesHistorySourceRange("write")).toBe(false);
    expect(usesHistorySourceRange("canvas")).toBe(false);
    expect(usesHistorySourceRange("continuity")).toBe(false);
  });

  it("includes sensory and quickEdit so Replace anchors stored selection", () => {
    expect(usesHistorySourceRange("sensory")).toBe(true);
    expect(usesHistorySourceRange("quickEdit")).toBe(true);
  });
});

describe("isSelectionRewriteHistoryTool", () => {
  it("marks rewrite-class in-place tools (Before/diff, Insert after, Preview)", () => {
    for (const tool of ["rewrite", "toneRestyle", "sensory", "quickEdit"]) {
      expect(isSelectionRewriteHistoryTool(tool)).toBe(true);
    }
  });

  it("excludes expand/describe (different insert UX) and all advisory tools", () => {
    expect(isSelectionRewriteHistoryTool("expand")).toBe(false);
    expect(isSelectionRewriteHistoryTool("describe")).toBe(false);
    expect(isSelectionRewriteHistoryTool("feedback")).toBe(false);
    expect(isSelectionRewriteHistoryTool("write")).toBe(false);
  });

  it("is a subset of the Replace allowlist", () => {
    const allow = new Set<string>(HISTORY_REPLACE_ALLOWLIST);
    for (const tool of ["rewrite", "toneRestyle", "sensory", "quickEdit"]) {
      expect(allow.has(tool)).toBe(true);
      expect(canReplaceFromHistory(tool)).toBe(true);
    }
  });
});

describe("isCanvasTwistCard", () => {
  it("matches Canvas • Twist History cards", () => {
    expect(
      isCanvasTwistCard({ tool: "canvas", label: "Canvas • Twist" }),
    ).toBe(true);
    expect(
      isCanvasTwistCard({ tool: "canvas", label: "Canvas • Outline" }),
    ).toBe(false);
    expect(isCanvasTwistCard({ tool: "write", label: "Twist me" })).toBe(
      false,
    );
  });

  it("never enables History Replace (canvas stays off allowlist)", () => {
    expect(canReplaceFromHistory("canvas")).toBe(false);
    expect(
      canReplaceFromHistory(
        isCanvasTwistCard({ tool: "canvas", label: "Canvas • Twist" })
          ? "canvas"
          : "other",
      ),
    ).toBe(false);
  });
});

describe("isCanvasOutlineCard", () => {
  it("matches Canvas • Outline History cards (not Twist)", () => {
    expect(
      isCanvasOutlineCard({ tool: "canvas", label: "Canvas • Outline" }),
    ).toBe(true);
    expect(
      isCanvasOutlineCard({
        tool: "canvas",
        label: "Canvas • Outline · chapters",
      }),
    ).toBe(true);
    expect(
      isCanvasOutlineCard({ tool: "canvas", label: "Canvas • Twist" }),
    ).toBe(false);
    expect(
      isCanvasOutlineCard({ tool: "write", label: "Outline" }),
    ).toBe(false);
  });

  it("never enables History Replace (outline writeback uses Confirm apply)", () => {
    expect(canReplaceFromHistory("canvas")).toBe(false);
    expect(
      canReplaceFromHistory(
        isCanvasOutlineCard({ tool: "canvas", label: "Canvas • Outline" })
          ? "canvas"
          : "other",
      ),
    ).toBe(false);
  });
});

describe("isBibleSuggestCard", () => {
  it("matches bible-suggest tool only", () => {
    expect(isBibleSuggestCard({ tool: "bible-suggest" })).toBe(true);
    expect(isBibleSuggestCard({ tool: "write" })).toBe(false);
    expect(isBibleSuggestCard({ tool: "brainstorm" })).toBe(false);
  });
});


describe("Related Words insert-after", () => {
  it("detects related words describe cards", () => {
    expect(
      isRelatedWordsHistoryCard({ tool: "describe", label: "Related Words" }),
    ).toBe(true);
    expect(
      isRelatedWordsHistoryCard({ tool: "describe", label: "Describe senses" }),
    ).toBe(false);
  });

  it("usesInsertAfterFromHistory includes related words and expand", () => {
    expect(usesInsertAfterFromHistory("expand")).toBe(true);
    expect(usesInsertAfterFromHistory("rewrite")).toBe(true);
    expect(
      usesInsertAfterFromHistory("describe", "Related Words"),
    ).toBe(true);
    expect(usesInsertAfterFromHistory("describe", "Describe")).toBe(false);
  });

  it("Task 4: real Related Words label and presetId-only cards use Insert after", () => {
    expect(
      usesInsertAfterFromHistory("describe", "Describe • Related Words / Synonyms"),
    ).toBe(true);
    // Renamed/localized label: the stored presetId still decides.
    expect(
      usesInsertAfterFromHistory("describe", "Describe • Thesaurus", "related-words"),
    ).toBe(true);
    expect(
      usesInsertAfterFromHistory("describe", "Describe • Visual Only", "visual-only"),
    ).toBe(false);
  });
});

describe("usesInsertBeforeFromHistory (same tools as Insert after, incl. Related Words)", () => {
  it("offers Insert before exactly where Insert after is offered", () => {
    const cases: [string, string?, string?][] = [
      ["rewrite"],
      ["toneRestyle"],
      ["sensory"],
      ["quickEdit"],
      ["expand"],
      ["describe", "Describe • Related Words"],
      ["describe", "Describe • Thesaurus", "related-words"],
      ["describe", "Describe"],
      ["describe", "Describe • Visual Only", "visual-only"],
      ["feedback"],
      ["continuity"],
      ["brainstorm"],
      ["write"],
      ["plugin"],
      ["canvas", "Canvas • Twist"],
      ["bible-suggest"],
      ["visualize"],
      ["shrink"],
    ];
    for (const [tool, label, presetId] of cases) {
      expect(usesInsertBeforeFromHistory(tool, label, presetId)).toBe(
        usesInsertAfterFromHistory(tool, label, presetId),
      );
    }
  });

  it("is on for the selection tools and Related Words, off for advisory/invent tools", () => {
    expect(usesInsertBeforeFromHistory("rewrite")).toBe(true);
    expect(usesInsertBeforeFromHistory("expand")).toBe(true);
    expect(usesInsertBeforeFromHistory("describe", "x", "related-words")).toBe(true);
    for (const tool of ["describe", "feedback", "continuity", "brainstorm", "write"]) {
      expect(usesInsertBeforeFromHistory(tool, "Describe")).toBe(false);
    }
  });
});
