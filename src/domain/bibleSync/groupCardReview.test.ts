/**
 * Live test (Lanterns of Port Ashen): an older "Old Guild" Character card,
 * filed before group-name routing, stayed under Characters. The harvest now
 * queues a review item to move such cards to Factions — never auto-applied,
 * and a dismissal is remembered.
 */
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
import { groupCardReviewActions } from "@/domain/bibleSync/groupNames";
import { newEmptyFaction } from "@/domain/bible/types";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import {
  describeReviewItem,
  planReviewResolve,
  pruneStaleReviewItems,
  resolveReviewItem,
} from "@/domain/bibleSync/reviewResolve";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(
    newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }),
    newEmptyCharacter({ id: "c-brother", name: "Brother Tamsin", role: "Other" }),
    newEmptyCharacter({
      id: "c-guild",
      name: "Old Guild",
      role: "Supporting",
      personality: "Controls the harbor charts",
    }),
  );
  d.characters[0]!.relationshipLinks = [
    { targetId: "c-guild", note: "rival" },
  ];
  d.world.locations.push({ id: "l-port", name: "Port Ashen", notes: "harbor" });
  return d;
}

function reviewItemFor(data: StoryBibleData) {
  const actions = groupCardReviewActions(data);
  return syncActionsToReviewItems(actions, { documentId: "d1", projectId: "p1" });
}

describe("groupCardReviewActions", () => {
  it("proposes a move only for group-named Character cards", () => {
    const actions = groupCardReviewActions(bible());
    expect(actions).toEqual([{ type: "moveToFaction", id: "c-guild", name: "Old Guild" }]);
  });

  it("skips protected cards", () => {
    const d = bible();
    d.characters[2]!.protected = true;
    expect(groupCardReviewActions(d)).toEqual([]);
  });

  it("queues a clear Factions review item with the pre-Factions key (old dismissals hold)", () => {
    const [item] = reviewItemFor(bible());
    expect(item!.kind).toBe("faction");
    expect(item!.title).toBe("Old Guild looks like a group — move to Factions?");
    expect(item!.key).toBe("world|old guild|move-to-faction");
    const v = describeReviewItem(item!, bible());
    expect(v.apply?.label).toBe("Move to Factions");
    expect(v.kindLabel).toBe("Factions");
    expect(v.subject).toBe("Old Guild");
    expect(v.reason).toBe(
      "Group names belong in Factions. The Character card goes to the Recycling Bin (restorable); a Faction card takes its place.",
    );
  });

  it("an item queued by an older build shows the new copy", () => {
    const legacy: BibleSyncReviewItem = {
      id: "old-1",
      key: "world|old guild|move-to-faction",
      projectId: "p1",
      kind: "world",
      title: "Old Guild looks like a group — move to World as Faction / organization?",
      detail: "",
      payload: { type: "moveToFaction", id: "c-guild", name: "Old Guild" },
      createdAt: 1,
    };
    const v = describeReviewItem(legacy, bible());
    expect(v.title).toBe("Old Guild looks like a group — move to Factions?");
    expect(v.kindLabel).toBe("Factions");
    expect(v.apply?.label).toBe("Move to Factions");
  });
});

describe("planReviewResolve moveToFaction", () => {
  it("moves the card to Factions; the character goes to the Recycling Bin", () => {
    const data = bible();
    data.characters[2]!.aliases = ["the Guild"];
    const [item] = reviewItemFor(data);
    const plan = planReviewResolve(item!, data, "apply");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const d = plan.data!;
    expect(d.characters.map((c) => c.name)).toEqual(["Mara Voss", "Brother Tamsin"]);
    // Dangling relationship links are dropped with the card.
    expect(d.characters[0]!.relationshipLinks).toEqual([]);
    // No World card any more.
    expect(d.world.locations.map((l) => l.name)).toEqual(["Port Ashen"]);
    expect(d.factions).toHaveLength(1);
    expect(d.factions[0]).toMatchObject({
      name: "Old Guild",
      aliases: ["the Guild"],
      type: "guild",
      description: "Controls the harbor charts",
    });
    expect(d.trash[0]?.kind).toBe("character");
    expect(d.trash[0]?.title).toBe("Old Guild");
    expect(plan.message).toBe(
      "Moved Old Guild to Factions. The old Character card is in the Recycling Bin.",
    );
  });

  it("merges into an existing same-name (or alias) Faction instead of duplicating", () => {
    const data = bible();
    data.factions.push(
      newEmptyFaction({ id: "f-guild", name: "The Chartmakers", aliases: ["Old Guild"], description: "hall by the quay" }),
    );
    const [item] = reviewItemFor(data);
    const plan = planReviewResolve(item!, data, "apply");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.data!.factions).toHaveLength(1);
    expect(plan.data!.factions[0]!.description).toBe("hall by the quay\nControls the harbor charts");
    expect(plan.data!.factions[0]!.aliases).toEqual(["Old Guild"]);
    expect(plan.data!.characters.some((c) => c.id === "c-guild")).toBe(false);
  });

  it("a plain World place with the same name is left alone (a Faction is created)", () => {
    const data = bible();
    data.world.locations.push({ id: "l-guild", name: "Old Guild", notes: "hall by the quay" });
    const [item] = reviewItemFor(data);
    const plan = planReviewResolve(item!, data, "apply");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.world.locations.find((l) => l.id === "l-guild")).toEqual(data.world.locations[1]);
    expect(plan.data.factions.map((f) => f.name)).toEqual(["Old Guild"]);
  });

  it("keeps hide-from-AI and the portrait when moving the card", () => {
    const data = bible();
    data.characters[2]!.aiHiddenFields = ["personality"];
    data.characters[2]!.portraitImageId = "img-guild";
    const [item] = reviewItemFor(data);
    const plan = planReviewResolve(item!, data, "apply");
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.data.factions[0]).toMatchObject({
      description: "Controls the harbor charts",
      aiHiddenFields: ["description"],
      referenceImageId: "img-guild",
    });
    // Merging hidden text into an existing faction hides its description too.
    const merged = bible();
    merged.characters[2]!.aiHiddenFields = ["personality"];
    merged.factions.push(newEmptyFaction({ id: "f-g", name: "Old Guild", description: "hall" }));
    const [item2] = reviewItemFor(merged);
    const plan2 = planReviewResolve(item2!, merged, "apply");
    if (!plan2.ok) throw new Error(plan2.message);
    expect(plan2.data.factions[0]!.aiHiddenFields).toEqual(["description"]);
  });

  it("refuses when the card is gone or protected", () => {
    const [item] = reviewItemFor(bible());
    const gone = bible();
    gone.characters = gone.characters.filter((c) => c.id !== "c-guild");
    expect(planReviewResolve(item!, gone, "apply").ok).toBe(false);
    const locked = bible();
    locked.characters[2]!.protected = true;
    expect(planReviewResolve(item!, locked, "apply").ok).toBe(false);
  });

  it("stale items (card gone) are pruned on restore", () => {
    const items = reviewItemFor(bible());
    const gone = bible();
    gone.characters = gone.characters.filter((c) => c.id !== "c-guild");
    expect(pruneStaleReviewItems(items, gone)).toEqual([]);
    expect(pruneStaleReviewItems(items, bible())).toHaveLength(1);
  });
});

describe("resolveReviewItem moveToFaction (live store)", () => {
  beforeEach(() => {
    localStorage.clear();
    useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data: bible() });
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  });

  it("applies only on accept and removes the item", () => {
    const items = reviewItemFor(useBibleStore.getState().data);
    useBibleSyncStore.getState().enqueue(items);
    // Queued, not applied.
    expect(useBibleStore.getState().data.characters.some((c) => c.name === "Old Guild")).toBe(true);
    const out = resolveReviewItem(items[0]!.id, "apply");
    expect(out.ok).toBe(true);
    expect(out.message).toMatch(/Moved Old Guild to Factions/);
    const data = useBibleStore.getState().data;
    expect(data.characters.some((c) => c.name === "Old Guild")).toBe(false);
    expect(data.world.locations.some((l) => l.name === "Old Guild")).toBe(false);
    expect(data.factions.some((f) => f.name === "Old Guild")).toBe(true);
    // Dismissed under the stable key: the next sync won't re-propose it.
    expect(useBibleSyncStore.getState().isDismissed("p1", "world|old guild|move-to-faction")).toBe(true);
    expect(useBibleSyncStore.getState().reviewQueue).toEqual([]);
  });
});
