/** @vitest-environment happy-dom */
/** Factions in the review queue, resolve planners and the sync seed. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));

import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import { applySafeCreates } from "@/domain/bibleSync/applyPolicy";
import { buildBibleSyncSeed, resolveUpdateTargets } from "@/domain/bibleSync/chapterSync";
import { reviewKeyForAction, syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import {
  describeReviewItem,
  planReviewResolve,
  pruneStaleReviewItems,
  resolveReviewItem,
  undoReviewResolve,
} from "@/domain/bibleSync/reviewResolve";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }));
  d.factions.push(
    newEmptyFaction({ id: "f-iron", name: "Iron Company", type: "company", description: "Sellswords" }),
  );
  return d;
}

const item = (payload: unknown, kind: BibleSyncReviewItem["kind"] = "ambiguous"): BibleSyncReviewItem => ({
  id: `i-${Math.random()}`,
  projectId: "p1",
  kind,
  title: "t",
  detail: "",
  payload,
  createdAt: 1,
});

describe("faction review items", () => {
  it("a held faction create is a Factions item with its own key and a Create faction button", () => {
    const [it0] = syncActionsToReviewItems(
      [{ type: "create", entity: "faction", name: "Salt Crew", note: "smugglers", reviewReason: "weak" }],
      { documentId: "d1", projectId: "p1" },
    );
    expect(it0).toMatchObject({ kind: "faction", title: "Create faction", key: "faction|salt crew|faction" });
    const v = describeReviewItem(it0!, bible());
    expect(v.kindLabel).toBe("Factions");
    expect(v.createAnyway?.label).toBe("Create faction");
    expect(v.reason).toBe("Salt Crew (faction) — smugglers");
    const plan = planReviewResolve(it0!, bible(), "createAnyway");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.factions.map((f) => [f.name, f.type, f.description])).toEqual([
      ["Iron Company", "company", "Sellswords"],
      ["Salt Crew", "crew", "smugglers"],
    ]);
    expect(plan.message).toBe("Added Salt Crew (faction)");
  });

  it("a legacy queued World create noted 'Faction / organization' becomes a faction create", () => {
    const legacy = item({
      type: "ambiguous",
      reason: "weak",
      candidate: { type: "create", entity: "location", name: "Old Guild", note: "Faction / organization — chartmakers" },
    });
    const v = describeReviewItem(legacy, bible());
    expect(v.createAnyway?.label).toBe("Create faction anyway");
    const plan = planReviewResolve(legacy, bible(), "createAnyway");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.world.locations).toEqual([]);
    expect(plan.data.factions[1]).toMatchObject({ name: "Old Guild", description: "chartmakers", type: "guild" });
  });

  it("merges a colliding faction name as an alias only when trivially safe", () => {
    const res = applySafeCreates(bible(), [{ type: "create", entity: "faction", name: "The Iron Company Guild" }]);
    const [held] = syncActionsToReviewItems(res.reviewActions, { documentId: "d1", projectId: "p1" });
    const v = describeReviewItem(held!, bible());
    expect(v.matchNames).toEqual(["Iron Company"]);
    expect(v.mergeInto).toEqual({ id: "f-iron", name: "Iron Company" });
    const plan = planReviewResolve(held!, bible(), "merge");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.factions[0]!.aliases).toEqual(["The Iron Company Guild"]);
  });

  it("applies a faction update field by field (description/goals append, type replaces)", () => {
    const upd = item(
      { type: "update", entity: "faction", id: "f-iron", patch: { goals: "Hold the pass", notes: "Paid in salt", kind: "mercenary company", rank: 3 } },
      "update",
    );
    const v = describeReviewItem(upd, bible());
    expect(v.apply?.label).toBe("Apply");
    expect(v.changes.map((c) => [c.label, c.mode, c.old, c.next])).toEqual([
      ["Goals", "append", "", "Hold the pass"],
      ["Description", "append", "Sellswords", "Paid in salt"],
      ["Type", "replace", "company", "mercenary company"],
    ]);
    expect(v.ignored).toEqual([{ key: "rank", value: "3" }]);
    const plan = planReviewResolve(upd, bible(), "apply");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.factions[0]).toMatchObject({
      goals: "Hold the pass",
      description: "Sellswords\nPaid in salt",
      type: "mercenary company",
    });
  });

  it("prunes faction items whose card is gone / already exists", () => {
    const upd = item({ type: "update", entity: "faction", id: "f-gone", patch: { goals: "x" } }, "update");
    const dup = item({ type: "create", entity: "faction", name: "iron company" }, "faction");
    const fresh = item({ type: "create", entity: "faction", name: "Salt Crew" }, "faction");
    expect(pruneStaleReviewItems([upd, dup, fresh], bible())).toEqual([fresh]);
  });

  it("keys a faction update by card and value", () => {
    expect(
      reviewKeyForAction({ type: "update", entity: "faction", id: "f-iron", patch: { goals: "x" } }),
    ).toMatch(/^update\|faction:f-iron\|goals#/);
  });
});

describe("faction refs in the sync seed", () => {
  it("lists factions as F-refs (only when there are any) and resolves F-ref updates", () => {
    const empty = buildBibleSyncSeed(emptyStoryBibleData());
    expect(empty.seed).not.toMatch(/Factions/);
    const { seed, refs } = buildBibleSyncSeed(bible());
    expect(seed).toContain("Factions: F1=Iron Company");
    expect(refs.get("F1")).toEqual({ entity: "faction", id: "f-iron" });
    const [resolved] = resolveUpdateTargets(
      [{ type: "update", entity: "faction", id: "F1", patch: { goals: "x" } }],
      refs,
      bible(),
    );
    expect(resolved).toMatchObject({ type: "update", entity: "faction", id: "f-iron" });
    const [byName] = resolveUpdateTargets(
      [{ type: "update", entity: "faction", id: "", name: "Iron Company", patch: { goals: "x" } }],
      new Map(),
      bible(),
    );
    expect(byName).toMatchObject({ id: "f-iron" });
  });

  it("caps faction refs at 20 names", () => {
    const d = emptyStoryBibleData();
    for (let i = 0; i < 25; i += 1) d.factions.push(newEmptyFaction({ id: `f${i}`, name: `Guild ${i}` }));
    const { seed } = buildBibleSyncSeed(d);
    expect(seed).toContain("F20=Guild 19");
    expect(seed).not.toContain("F21=");
  });
});

describe("resolve + undo on the live store", () => {
  beforeEach(() => {
    localStorage.clear();
    useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data: bible() });
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  });

  it("undoes an applied faction update", () => {
    const upd = item({ type: "update", entity: "faction", id: "f-iron", patch: { goals: "Hold the pass" } }, "update");
    useBibleSyncStore.getState().enqueue([upd]);
    const out = resolveReviewItem(upd.id, "apply");
    expect(out.ok).toBe(true);
    expect(useBibleStore.getState().data.factions[0]!.goals).toBe("Hold the pass");
    expect(undoReviewResolve(out.undo!).ok).toBe(true);
    expect(useBibleStore.getState().data.factions[0]!.goals).toBe("");
  });

  it("undoes a created faction", () => {
    const c = item({ type: "create", entity: "faction", name: "Salt Crew" }, "faction");
    useBibleSyncStore.getState().enqueue([c]);
    const out = resolveReviewItem(c.id, "createAnyway");
    expect(useBibleStore.getState().data.factions).toHaveLength(2);
    undoReviewResolve(out.undo!);
    expect(useBibleStore.getState().data.factions.map((f) => f.name)).toEqual(["Iron Company"]);
  });
});
