import { describe, expect, it } from "vitest";
import { shortValueHash, syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";

describe("syncActionsToReviewItems (M5)", () => {
  const actions: SyncAction[] = [
    { type: "update", entity: "character", id: "char-1", patch: { b: 1, a: 2 } },
    { type: "create", entity: "character", role: "Protagonist", name: " Kael " },
  ];

  it("produces collision-safe ids even with the same timestamp", () => {
    const a = syncActionsToReviewItems(actions, { documentId: "d", now: 5 });
    const b = syncActionsToReviewItems(actions, { documentId: "d", now: 5 });
    const ids = [...a, ...b].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("produces stable content keys (kind, normalized target, field + value hash)", () => {
    const a = syncActionsToReviewItems(actions, { documentId: "d", now: 5 });
    const b = syncActionsToReviewItems(
      [
        // Same values, different key order / whitespace / case → same key.
        { type: "update", entity: "character", id: "char-1", patch: { a: 2, b: 1 } },
        { type: "create", entity: "character", role: "protagonist", name: "kael" },
      ],
      { documentId: "d2", now: 6 },
    );
    expect(a.map((i) => i.key)).toEqual(b.map((i) => i.key));
    expect(a[0]?.key).toBe(`update|character:char-1|a,b#${shortValueHash({ a: 2, b: 1 })}`);
    const c = syncActionsToReviewItems(
      [
        { type: "update", entity: "character", id: "c1", patch: { description: "Tall  and GRIM" } },
        { type: "update", entity: "character", id: "c1", patch: { description: "tall and grim" } },
      ],
      { documentId: "d", now: 1 },
    );
    expect(c[0]?.key).toBe(c[1]?.key);
  });

  it("N3-M1: a different proposed value gets a different key", () => {
    const [x, y] = syncActionsToReviewItems(
      [
        { type: "update", entity: "character", id: "c1", patch: { description: "scarred" } },
        { type: "update", entity: "character", id: "c1", patch: { description: "blind" } },
      ],
      { documentId: "d", now: 1 },
    );
    expect(x?.key).not.toBe(y?.key);
  });

  it("N3-M1: unresolvable-target updates key on the normalized name, not a shared constant", () => {
    const upd = (name: string): SyncAction => ({
      type: "ambiguous",
      reason: `Unknown character target "${name}"`,
      candidate: { type: "update", entity: "character", id: "", name, patch: { description: "x" } },
    });
    const [brin, pip, pip2] = syncActionsToReviewItems([upd("Brin"), upd("Pip"), upd(" pip ")], {
      documentId: "d",
      now: 1,
    });
    expect(brin?.key).not.toBe(pip?.key);
    expect(pip?.key).toBe(pip2?.key);
    expect(pip?.key).toContain("name:pip");
  });
});
