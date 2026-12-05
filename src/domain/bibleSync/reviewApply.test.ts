/** @vitest-environment happy-dom */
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
  type StoryBibleData,
} from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import {
  describeReviewItem,
  planReviewResolve,
  resolveReviewItem,
  undoReviewResolve,
} from "@/domain/bibleSync/reviewResolve";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(
    newEmptyCharacter({
      id: "c-mara",
      name: "Mara Voss",
      role: "Protagonist",
      personality: "Stubborn scout.",
      appearance: "Tall.",
      species: "human",
    }),
    newEmptyCharacter({ id: "c-tob", name: "Tobias Crane", role: "Supporting" }),
  );
  d.world.locations.push({ id: "l-ash", name: "Ashfall Keep", notes: "Ash town." });
  return d;
}

function item(action: SyncAction, projectId = "p1"): BibleSyncReviewItem {
  return syncActionsToReviewItems([action], { documentId: "d1", projectId })[0]!;
}
const update = (patch: Record<string, unknown>, id = "c-mara"): SyncAction => ({
  type: "update",
  entity: "character",
  id,
  name: "Mara",
  patch,
});

describe("review Apply shows what changes (M5)", () => {
  it("lists old → new for replaced fields and appended lines", () => {
    const v = describeReviewItem(item(update({ role: "Mentor", species: "elf", appearance: "Scar" })), bible());
    expect(v.changes).toEqual([
      { field: "role", label: "Role", mode: "replace", old: "Protagonist", next: "Mentor" },
      { field: "species", label: "Species", mode: "replace", old: "human", next: "elf" },
      { field: "appearance", label: "Appearance", mode: "append", old: "Tall.", next: "Scar" },
    ]);
  });

  it("maps common AI field names onto Bible fields; unknown ones are read-only", () => {
    const v = describeReviewItem(
      item(update({ goals: "Find her brother", backstory: "Raised in Ashfall", age: "34", occupation: "scout", mood: "grim" })),
      bible(),
    );
    expect(v.changes.map((c) => [c.field, c.next])).toEqual([
      ["personality", "Goals: Find her brother"],
      ["personality", "Backstory: Raised in Ashfall"],
      ["appearance", "Age: 34"],
      ["personality", "Occupation: scout"],
    ]);
    expect(v.ignored).toEqual([{ key: "mood", value: "grim" }]);
    expect(v.apply).not.toBeNull();

    const onlyUnknown = describeReviewItem(item(update({ mood: "grim" })), bible());
    expect(onlyUnknown.apply).toBeNull();
    expect(onlyUnknown.ignored).toEqual([{ key: "mood", value: "grim" }]);
  });

  it("relationships resolve to a linked card, else go to the general note", () => {
    const plan = planReviewResolve(
      item(update({ relationships: [{ name: "Tobias", note: "old friend" }, { name: "Nobody Known", note: "owes money" }] })),
      bible(),
      "apply",
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const mara = plan.data.characters.find((c) => c.id === "c-mara")!;
    expect(mara.relationshipLinks).toEqual([
      { targetId: "c-tob", note: "old friend" },
      { targetId: "", note: "Nobody Known: owes money" },
    ]);
  });

  it("the apply message records the replaced value", () => {
    const plan = planReviewResolve(item(update({ role: "Mentor" })), bible(), "apply");
    expect(plan.ok && plan.message).toMatch(/Role: Protagonist → Mentor/);
  });

  it("M7: note dedupe compares whole lines, not substrings", () => {
    const d = bible();
    d.characters[0]!.personality = "Brave and loyal.";
    const plan = planReviewResolve(item(update({ personality: "Brave" })), d, "apply");
    expect(plan.ok && plan.data.characters[0]!.personality).toBe("Brave and loyal.\nBrave");
    const same = planReviewResolve(item(update({ personality: "brave  and loyal" })), d, "apply");
    expect(same.ok && same.changed).toBe(false);
  });

  it("location aliases and history map onto the location", () => {
    const plan = planReviewResolve(
      item({ type: "update", entity: "location", id: "l-ash", patch: { aliases: ["the Keep"], history: "Burned twice" } }),
      bible(),
      "apply",
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const loc = plan.data.world.locations[0]!;
    expect(loc.aliases).toEqual(["the Keep"]);
    expect(loc.notes).toBe("Ash town.\nHistory: Burned twice");
  });

  it("'Merge into' works for location fragments (adds a location alias)", () => {
    const amb: SyncAction = {
      type: "ambiguous",
      reason: "may match",
      candidate: { type: "create", entity: "location", name: "Ashfall" },
      matchIds: ["l-ash"],
    };
    const v = describeReviewItem(item(amb), bible());
    expect(v.mergeInto).toEqual({ id: "l-ash", name: "Ashfall Keep" });
    const plan = planReviewResolve(item(amb), bible(), "merge");
    expect(plan.ok && plan.data.world.locations[0]!.aliases).toEqual(["Ashfall"]);
  });
});

describe("undo of a review apply", () => {
  beforeEach(() => {
    localStorage.clear();
    useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data: bible() });
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  });

  it("restores the old values and re-queues the item", () => {
    const it1 = item(update({ role: "Mentor", appearance: "Scar" }));
    useBibleSyncStore.getState().enqueue([it1]);
    const out = resolveReviewItem(it1.id, "apply");
    expect(out.ok).toBe(true);
    expect(out.undo).toBeTruthy();
    expect(useBibleStore.getState().data.characters[0]!.role).toBe("Mentor");
    const u = undoReviewResolve(out.undo!);
    expect(u.ok).toBe(true);
    const mara = useBibleStore.getState().data.characters[0]!;
    expect(mara.role).toBe("Protagonist");
    expect(mara.appearance).toBe("Tall.");
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([it1.id]);
    expect(useBibleSyncStore.getState().isDismissed("p1", it1.key)).toBe(false);
  });

  it("keeps fields the user edited after the apply", () => {
    const it1 = item(update({ role: "Mentor", appearance: "Scar" }));
    useBibleSyncStore.getState().enqueue([it1]);
    const out = resolveReviewItem(it1.id, "apply");
    const live = useBibleStore.getState();
    live.setData({
      ...live.data,
      characters: live.data.characters.map((c) =>
        c.id === "c-mara" ? { ...c, appearance: "User rewrote this." } : c,
      ),
    });
    undoReviewResolve(out.undo!);
    const mara = useBibleStore.getState().data.characters[0]!;
    expect(mara.role).toBe("Protagonist");
    expect(mara.appearance).toBe("User rewrote this.");
  });

  it("undo of 'Create anyway' removes the untouched new card", () => {
    const it1 = item({
      type: "ambiguous",
      reason: "weak",
      candidate: { type: "create", entity: "character", role: "Supporting", name: "Iven" },
    });
    useBibleSyncStore.getState().enqueue([it1]);
    const out = resolveReviewItem(it1.id, "createAnyway");
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).toContain("Iven");
    undoReviewResolve(out.undo!);
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).not.toContain("Iven");
  });

  it("review M1: an undo works once; a second click can't revert a later resolve", () => {
    const it1 = item(update({ role: "Mentor" }));
    useBibleSyncStore.getState().enqueue([it1]);
    const first = resolveReviewItem(it1.id, "apply");
    expect(undoReviewResolve(first.undo!).ok).toBe(true);
    // Applied again after the undo…
    const again = resolveReviewItem(it1.id, "apply");
    expect(again.ok).toBe(true);
    expect(useBibleStore.getState().data.characters[0]!.role).toBe("Mentor");
    // …a stale second click on the first toast must not revert it.
    const stale = undoReviewResolve(first.undo!);
    expect(stale.ok).toBe(false);
    expect(stale.message).toMatch(/already undone/i);
    expect(useBibleStore.getState().data.characters[0]!.role).toBe("Mentor");
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
  });
});
