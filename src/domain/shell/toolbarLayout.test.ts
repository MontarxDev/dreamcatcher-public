import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOOLBAR_PINS,
  ALL_TOOLBAR_TOOL_IDS,
  normalizeToolbarPins,
  pinTool,
  unpinTool,
  movePin,
  isDefaultToolbarPins,
  SENTENCE_PRIMARY_ACTIONS,
  SENTENCE_SECONDARY_ACTIONS,
  WORD_PRIMARY_ACTIONS,
} from "@/domain/shell/toolbarLayout";

describe("toolbarLayout", () => {
  it("defaults to the four primary drafting tools in order", () => {
    expect(DEFAULT_TOOLBAR_PINS).toEqual([
      "write",
      "rewrite",
      "describe",
      "brainstorm",
    ]);
  });

  it("normalizes pins: unique, known ids only, preserves order", () => {
    expect(
      normalizeToolbarPins([
        "write",
        "bogus" as never,
        "write",
        "worldMap",
        "analyze",
      ]),
    ).toEqual(["write", "worldMap", "analyze"]);
  });

  it("pinTool appends if missing; unpinTool removes; cannot empty below zero is ok", () => {
    expect(pinTool(["write"], "canvas")).toEqual(["write", "canvas"]);
    expect(pinTool(["write", "canvas"], "write")).toEqual(["write", "canvas"]);
    expect(unpinTool(["write", "canvas"], "canvas")).toEqual(["write"]);
    expect(unpinTool(["write"], "write")).toEqual([]); // allowed; UI still shows More
  });

  it("movePin reorders within list", () => {
    expect(movePin(["write", "rewrite", "describe"], 2, 0)).toEqual([
      "describe",
      "write",
      "rewrite",
    ]);
  });

  it("isDefaultToolbarPins true only for default set/order", () => {
    expect(isDefaultToolbarPins(DEFAULT_TOOLBAR_PINS)).toBe(true);
    expect(isDefaultToolbarPins(["write", "brainstorm", "rewrite", "describe"])).toBe(
      false,
    );
  });

  it("exposes all tool ids and selection splits", () => {
    expect(ALL_TOOLBAR_TOOL_IDS).toContain("worldMap");
    expect(ALL_TOOLBAR_TOOL_IDS).toContain("expand");
    expect(ALL_TOOLBAR_TOOL_IDS).toContain("plugins");
    expect(ALL_TOOLBAR_TOOL_IDS).toContain("continuity");
    expect(SENTENCE_PRIMARY_ACTIONS).toContain("rewrite");
    expect(SENTENCE_SECONDARY_ACTIONS).toEqual(
      expect.arrayContaining(["visualize", "feedback", "analyze", "continuity"]),
    );
    expect(WORD_PRIMARY_ACTIONS.length).toBeGreaterThanOrEqual(4);
  });
});
