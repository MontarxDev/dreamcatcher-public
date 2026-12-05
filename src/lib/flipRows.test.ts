import { describe, expect, it } from "vitest";
import { planFlip } from "@/lib/flipRows";

describe("planFlip", () => {
  it("inverts rows that moved and marks brand-new rows", () => {
    const before = new Map([
      ["a", 0],
      ["b", 40],
    ]);
    const after = new Map([
      ["b", 0],
      ["a", 40],
      ["c", 80],
    ]);
    expect(planFlip(before, after, true)).toEqual([
      { id: "b", dy: 40, entered: false },
      { id: "a", dy: -40, entered: false },
      { id: "c", dy: 0, entered: true },
    ]);
  });

  it("does not treat the first snapshot as a batch of enters", () => {
    const after = new Map([
      ["a", 0],
      ["b", 40],
    ]);
    expect(planFlip(new Map(), after, false)).toEqual([]);
  });
});
