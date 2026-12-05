import { describe, expect, it } from "vitest";
import { insertionSlot, moveId, slotToIndex } from "@/lib/chapterOrder";

describe("moveId", () => {
  const ids = ["a", "b", "c", "d"];
  it("moves down and up", () => {
    expect(moveId(ids, "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveId(ids, "d", 0)).toEqual(["d", "a", "b", "c"]);
  });
  it("returns null for no-ops and unknown ids", () => {
    expect(moveId(ids, "b", 1)).toBeNull();
    expect(moveId(ids, "zzz", 1)).toBeNull();
  });
  it("clamps out-of-range targets and never mutates the input", () => {
    expect(moveId(ids, "a", 99)).toEqual(["b", "c", "d", "a"]);
    expect(moveId(ids, "d", -5)).toEqual(["d", "a", "b", "c"]);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
});

describe("insertionSlot", () => {
  const rows = [
    { top: 0, bottom: 40 },
    { top: 40, bottom: 80 },
    { top: 80, bottom: 120 },
  ];
  it("uses row midpoints", () => {
    expect(insertionSlot(rows, -10)).toBe(0);
    expect(insertionSlot(rows, 19)).toBe(0);
    expect(insertionSlot(rows, 21)).toBe(1);
    expect(insertionSlot(rows, 61)).toBe(2);
    expect(insertionSlot(rows, 101)).toBe(3);
    expect(insertionSlot(rows, 999)).toBe(3);
  });
  it("handles an empty list", () => {
    expect(insertionSlot([], 10)).toBe(0);
  });
});

describe("slotToIndex", () => {
  it("accounts for the removed row when dropping below it", () => {
    expect(slotToIndex(0, 3)).toBe(2); // after last of 3
    expect(slotToIndex(0, 1)).toBe(0); // just below itself = no move
    expect(slotToIndex(2, 0)).toBe(0);
    expect(slotToIndex(1, 1)).toBe(1);
    expect(slotToIndex(1, 2)).toBe(1);
  });
});
