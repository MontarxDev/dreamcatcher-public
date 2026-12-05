import { describe, expect, it } from "vitest";
import {
  ALL_SELECTION_ACTION_IDS,
  type SelectionActionId,
} from "@/domain/shell/selectionActions";
import {
  SENTENCE_PRIMARY_ACTIONS,
  SENTENCE_SECONDARY_ACTIONS,
  WORD_PRIMARY_ACTIONS,
  WORD_SECONDARY_ACTIONS,
} from "@/domain/shell/toolbarLayout";

describe("selectionActions", () => {
  it("exports a stable exhaustive set of selection action ids", () => {
    expect(ALL_SELECTION_ACTION_IDS).toEqual(
      expect.arrayContaining([
        "comment",
        "describe",
        "quickEdit",
        "relatedWords",
        "rewrite",
        "expand",
        "visualize",
        "feedback",
        "analyze",
        "continuity",
        "brainstorm",
      ]),
    );
    expect(new Set(ALL_SELECTION_ACTION_IDS).size).toBe(
      ALL_SELECTION_ACTION_IDS.length,
    );
    expect(ALL_SELECTION_ACTION_IDS).toHaveLength(11);
  });

  it("toolbarLayout selection lists only use known SelectionActionIds", () => {
    const known = new Set<string>(ALL_SELECTION_ACTION_IDS);
    const lists: SelectionActionId[][] = [
      SENTENCE_PRIMARY_ACTIONS,
      SENTENCE_SECONDARY_ACTIONS,
      WORD_PRIMARY_ACTIONS,
      WORD_SECONDARY_ACTIONS,
    ];
    for (const list of lists) {
      for (const id of list) {
        expect(known.has(id)).toBe(true);
      }
    }
  });
});
