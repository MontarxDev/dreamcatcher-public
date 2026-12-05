import { describe, expect, it } from "vitest";
import {
  BIBLE_KINDS,
  STYLE_AUTO_APPLY_KINDS,
  isBibleProposalKind,
  isStyleAutoApplyKind,
  selectBibleRowsForApply,
  selectImportAutoApplyRows,
} from "@/domain/analyze/mergeBibleProposal";
import type { ProposalRow } from "@/domain/analyze/types";

function row(
  partial: Partial<ProposalRow> & Pick<ProposalRow, "kind" | "payload">,
): ProposalRow {
  return {
    proposalId: partial.proposalId ?? "x",
    title: partial.title ?? "t",
    summary: partial.summary ?? "",
    action: partial.action ?? "create",
    selected: partial.selected ?? false,
    kind: partial.kind,
    payload: partial.payload,
  };
}

describe("selectBibleRowsForApply", () => {
  it("keeps only BIBLE_KINDS and marks them selected", () => {
    const rows = [
      row({ kind: "character", payload: { name: "Ada" }, selected: false }),
      row({ kind: "canvasCard", payload: { title: "x" }, selected: true }),
      row({ kind: "location", payload: { name: "Town" }, selected: false }),
      row({ kind: "draftScene", payload: {}, selected: true }),
      row({ kind: "beat", payload: { title: "Act 1" }, selected: false }),
      row({ kind: "mapEdge", payload: {}, selected: true }),
      row({
        kind: "overviewField",
        payload: { field: "genre", value: "fantasy" },
        selected: false,
      }),
      row({ kind: "worldField", payload: { field: "timeline", value: "y" } }),
      row({ kind: "keyDetail", payload: { line: "ring" } }),
      row({ kind: "scene", payload: { title: "S1" } }),
      row({ kind: "toneSuggestion", payload: { tone: "wry" } }),
    ];
    const bible = selectBibleRowsForApply(rows);
    expect(bible.every((r) => r.selected)).toBe(true);
    expect(bible.map((r) => r.kind).sort()).toEqual(
      [
        "beat",
        "character",
        "keyDetail",
        "location",
        "overviewField",
        "scene",
        "worldField",
      ].sort(),
    );
    expect(bible.some((r) => r.kind === "canvasCard")).toBe(false);
    expect(bible.some((r) => r.kind === "draftScene")).toBe(false);
    expect(bible.some((r) => r.kind === "mapEdge")).toBe(false);
    expect(bible.some((r) => r.kind === "toneSuggestion")).toBe(false);
  });

  it("exposes the same kinds mergeBibleProposal applies", () => {
    for (const k of [
      "character",
      "location",
      "beat",
      "scene",
      "overviewField",
      "worldField",
      "keyDetail",
    ]) {
      expect(isBibleProposalKind(k)).toBe(true);
      expect(BIBLE_KINDS.has(k)).toBe(true);
    }
    expect(isBibleProposalKind("canvasCard")).toBe(false);
  });
});

describe("selectImportAutoApplyRows", () => {
  it("keeps bible + toneSuggestion and excludes canvas/draft/map", () => {
    const rows = [
      row({ kind: "character", payload: { name: "Ada" }, selected: false }),
      row({ kind: "canvasCard", payload: { title: "x" }, selected: true }),
      row({ kind: "draftScene", payload: {}, selected: true }),
      row({ kind: "draftExtra", payload: {}, selected: true }),
      row({ kind: "mapEdge", payload: {}, selected: true }),
      row({ kind: "mapJourney", payload: {}, selected: true }),
      row({
        kind: "overviewField",
        payload: { field: "styleSample", value: "wry clipped" },
        selected: false,
      }),
      row({ kind: "toneSuggestion", payload: { tone: "wry" }, selected: false }),
      row({ kind: "toneSuggestion", payload: { tone: "lyrical" }, selected: false }),
    ];
    const selected = selectImportAutoApplyRows(rows);
    expect(selected.every((r) => r.selected)).toBe(true);
    expect(selected.map((r) => r.kind).sort()).toEqual(
      ["character", "overviewField", "toneSuggestion", "toneSuggestion"].sort(),
    );
    expect(selected.some((r) => r.kind === "canvasCard")).toBe(false);
    expect(selected.some((r) => r.kind === "draftScene")).toBe(false);
    expect(selected.some((r) => r.kind === "draftExtra")).toBe(false);
    expect(selected.some((r) => r.kind === "mapEdge")).toBe(false);
    expect(selected.some((r) => r.kind === "mapJourney")).toBe(false);
  });

  it("exposes toneSuggestion as the style auto-apply kind", () => {
    expect(isStyleAutoApplyKind("toneSuggestion")).toBe(true);
    expect(STYLE_AUTO_APPLY_KINDS.has("toneSuggestion")).toBe(true);
    expect(isStyleAutoApplyKind("canvasCard")).toBe(false);
    expect(isStyleAutoApplyKind("overviewField")).toBe(false);
  });
});
