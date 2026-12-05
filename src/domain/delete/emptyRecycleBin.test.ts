import { describe, expect, it } from "vitest";
import {
  emptyRecycleBinRows,
  isIgnorablePurgeError,
} from "@/domain/delete/emptyRecycleBin";
import type { RecycleBinRow } from "@/domain/delete/trashTypes";
import { emptyStoryBibleData } from "@/domain/bible/types";

describe("isIgnorablePurgeError", () => {
  it("treats not-found as ignorable", () => {
    expect(isIgnorablePurgeError(new Error("not found: document x"))).toBe(
      true,
    );
    expect(isIgnorablePurgeError(new Error("permission denied"))).toBe(false);
  });
});

describe("emptyRecycleBinRows", () => {
  it("clears all bible trash for a project in one mutate (not per-row)", async () => {
    const rows: RecycleBinRow[] = [
      {
        id: "bible:p1:t1",
        kind: "character",
        title: "A",
        deletedAt: "2026-01-01",
        projectId: "p1",
        refId: "t1",
      },
      {
        id: "bible:p1:t2",
        kind: "location",
        title: "B",
        deletedAt: "2026-01-01",
        projectId: "p1",
        refId: "t2",
      },
    ];
    let mutates = 0;
    const result = await emptyRecycleBinRows(rows, {
      mutateBible: async (_id, mut) => {
        mutates += 1;
        const data = emptyStoryBibleData();
        data.trash = [
          {
            id: "t1",
            kind: "character",
            title: "A",
            deletedAt: "2026-01-01",
            payload: { id: "c1", name: "A" } as never,
          },
          {
            id: "t2",
            kind: "location",
            title: "B",
            deletedAt: "2026-01-01",
            payload: { id: "l1", name: "B" } as never,
          },
        ];
        const next = mut(data);
        expect(next.trash).toEqual([]);
      },
    });
    expect(mutates).toBe(1);
    expect(result.attempted).toBe(2);
    expect(result.failures).toEqual([]);
  });

  it("returns empty success for empty snapshot", async () => {
    const result = await emptyRecycleBinRows([]);
    expect(result).toEqual({ attempted: 0, failures: [] });
  });
});

describe("emptyRecycleBinRows factions", () => {
  it("a Faction card in the bin is purged with the project's Story Bible trash", async () => {
    const rows: RecycleBinRow[] = [
      { id: "bible:p1:t9", kind: "faction", title: "Old Guild", deletedAt: "2026-01-01", projectId: "p1", refId: "t9" },
    ];
    let mutates = 0;
    const result = await emptyRecycleBinRows(rows, {
      mutateBible: async (_id, mut) => {
        mutates += 1;
        const data = emptyStoryBibleData();
        data.trash = [{ id: "t9", kind: "faction", title: "Old Guild", deletedAt: "2026-01-01", payload: { id: "f1", name: "Old Guild" } as never }];
        expect(mut(data).trash).toEqual([]);
      },
    });
    expect(mutates).toBe(1);
    expect(result.failures).toEqual([]);
  });
});
