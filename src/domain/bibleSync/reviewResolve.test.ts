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
  reviewItemsForProject,
} from "@/domain/bibleSync/reviewResolve";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { DISMISSED_STORAGE_PREFIX, useBibleSyncStore } from "@/stores/bibleSyncStore";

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
    newEmptyCharacter({ id: "c-tob", name: "Tobias", role: "Supporting" }),
  );
  d.world.locations.push({ id: "l-ash", name: "Ashfall", notes: "Ash town." });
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

describe("describeReviewItem", () => {
  it("resolvable update offers Apply and names the target", () => {
    const v = describeReviewItem(item(update({ appearance: "Scarred cheek" })), bible());
    expect(v.apply?.label).toBe("Apply");
    expect(v.matchNames).toEqual(["Mara Voss"]);
    expect(v.reason).toMatch(/appearance → “Scarred cheek”/);
    expect(v.createAnyway).toBeNull();
    expect(v.mergeInto).toBeNull();
  });

  it("update to a missing card or with no appliable fields is Dismiss-only", () => {
    expect(describeReviewItem(item(update({ appearance: "x" }, "gone")), bible()).apply).toBeNull();
    expect(describeReviewItem(item(update({ faction: "Reds" })), bible()).apply).toBeNull();
  });

  it("ambiguous create offers Create anyway + safe alias merge", () => {
    const v = describeReviewItem(
      item({
        type: "ambiguous",
        reason: '"Mara" may match an existing Bible name',
        candidate: { type: "create", entity: "character", role: "Supporting", name: "Mara" },
        matchIds: ["c-mara"],
      }),
      bible(),
    );
    expect(v.kindLabel).toBe("Needs a decision");
    expect(v.matchNames).toEqual(["Mara Voss"]);
    expect(v.createAnyway?.label).toMatch(/Create anyway/);
    expect(v.mergeInto).toEqual({ id: "c-mara", name: "Mara Voss" });
    expect(v.apply).toBeNull();
  });

  it("no merge when the name could also be another card", () => {
    const d = bible();
    d.characters.push(newEmptyCharacter({ id: "c-mara2", name: "Mara Holt" }));
    const v = describeReviewItem(
      item({
        type: "ambiguous",
        reason: "x",
        candidate: { type: "create", entity: "character", role: "Supporting", name: "Mara" },
        matchIds: ["c-mara", "c-mara2"],
      }),
      d,
    );
    expect(v.mergeInto).toBeNull();
    expect(v.matchNames).toEqual(["Mara Voss", "Mara Holt"]);
  });

  it("no merge for locations; location Create anyway label", () => {
    const v = describeReviewItem(
      item({
        type: "ambiguous",
        reason: "Location guessed",
        candidate: { type: "create", entity: "location", name: "Ashfall Mill" },
        matchIds: ["l-ash"],
      }),
      bible(),
    );
    expect(v.mergeInto).toBeNull();
    expect(v.createAnyway?.label).toBe("Create location anyway");
  });

  it("other items are Dismiss-only", () => {
    const v = describeReviewItem(item({ type: "other", reason: "relationship: Mara ♥ Tobias" }), bible());
    expect(v.kind).toBe("relationship");
    expect(v.apply).toBeNull();
    expect(v.createAnyway).toBeNull();
    expect(v.mergeInto).toBeNull();
  });

  it("role create (promote) offers Add as <role>", () => {
    const v = describeReviewItem(
      item({ type: "create", entity: "character", role: "Mentor", name: "Iven" }),
      bible(),
    );
    expect(v.kind).toBe("promote");
    expect(v.apply?.label).toBe("Add as Mentor");
  });
});

describe("planReviewResolve", () => {
  it("apply update touches only the patched fields of that card", () => {
    const data = bible();
    const plan = planReviewResolve(
      item(update({ appearance: "Scarred cheek", role: "Mentor" })),
      data,
      "apply",
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const mara = plan.data.characters.find((c) => c.id === "c-mara")!;
    expect(mara.appearance).toBe("Tall.\nScarred cheek");
    expect(mara.role).toBe("Mentor");
    expect(mara.personality).toBe("Stubborn scout.");
    expect(mara.species).toBe("human");
    expect(mara.name).toBe("Mara Voss");
    expect(plan.data.characters.find((c) => c.id === "c-tob")).toBe(data.characters[1]);
    expect(plan.data.world).toBe(data.world);
  });

  it("apply ignores name/unknown keys and never renames", () => {
    const plan = planReviewResolve(
      item(update({ name: "Mara the Red", personality: "Brave" })),
      bible(),
      "apply",
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const mara = plan.data.characters.find((c) => c.id === "c-mara")!;
    expect(mara.name).toBe("Mara Voss");
    expect(mara.personality).toBe("Stubborn scout.\nBrave");
  });

  it("apply location note appends", () => {
    const plan = planReviewResolve(
      item({ type: "update", entity: "location", id: "l-ash", patch: { notes: "Burned twice." } }),
      bible(),
      "apply",
    );
    expect(plan.ok && plan.data.world.locations[0]!.notes).toBe("Ash town.\nBurned twice.");
  });

  it("alias patch skips names owned by another card", () => {
    const plan = planReviewResolve(item(update({ aliases: ["Tobias", "Red"] })), bible(), "apply");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.data.characters[0]!.aliases).toEqual(["Red"]);
  });

  it("M6: alias patch also skips names owned by the series Codex", () => {
    const codex = {
      characters: [
        { id: "series:c-iven", name: "Iven Hale", aliases: ["The Hawk"] },
        // Same person mirrored in the Codex: its aliases are not "another card".
        { id: "series:c-mara", name: "Mara Voss", aliases: ["Red"] },
      ],
      locations: [{ id: "series:l-spire", name: "Glass Spire" }],
    };
    const plan = planReviewResolve(
      item(update({ aliases: ["Iven Hale", "the hawk", "Glass Spire", "Red", "Scout"] })),
      bible(),
      "apply",
      { knownExtra: [codex] },
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.data.characters[0]!.aliases).toEqual(["Red", "Scout"]);
    // Without the Codex, those names would have been added.
    const bare = planReviewResolve(
      item(update({ aliases: ["Iven Hale", "Glass Spire"] })),
      bible(),
      "apply",
    );
    expect(bare.ok && bare.data.characters[0]!.aliases).toEqual(["Iven Hale", "Glass Spire"]);
  });

  it("apply role create refuses a collision in live data", () => {
    const plan = planReviewResolve(
      item({ type: "create", entity: "character", role: "Mentor", name: "Mara" }),
      bible(),
      "apply",
    );
    expect(plan.ok).toBe(false);
  });

  it("create anyway adds Supporting (fragment allowed) but refuses exact dup", () => {
    const amb = (name: string): SyncAction => ({
      type: "ambiguous",
      reason: "x",
      candidate: { type: "create", entity: "character", role: "Supporting", name },
      matchIds: ["c-mara"],
    });
    const ok = planReviewResolve(item(amb("Mara")), bible(), "createAnyway");
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      const added = ok.data.characters.find((c) => c.name === "Mara");
      expect(added?.role).toBe("Supporting");
    }
    expect(planReviewResolve(item(amb("mara voss")), bible(), "createAnyway").ok).toBe(false);
  });

  it("merge adds an alias and nothing else", () => {
    const data = bible();
    const plan = planReviewResolve(
      item({
        type: "ambiguous",
        reason: "x",
        candidate: { type: "create", entity: "character", role: "Supporting", name: "Mara" },
        matchIds: ["c-mara"],
      }),
      data,
      "merge",
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.data.characters).toHaveLength(2);
    expect(plan.data.characters[0]!.aliases).toEqual(["Mara"]);
    expect(plan.data.characters[0]!.personality).toBe("Stubborn scout.");
  });

  it("other / ambiguous-update cannot be applied", () => {
    expect(planReviewResolve(item({ type: "other", reason: "world rule" }), bible(), "apply").ok).toBe(false);
    expect(
      planReviewResolve(
        item({
          type: "ambiguous",
          reason: "disagree",
          candidate: update({ appearance: "x" }),
          matchIds: ["c-mara", "c-tob"],
        }),
        bible(),
        "apply",
      ).ok,
    ).toBe(false);
  });
});

describe("resolveReviewItem (live stores)", () => {
  beforeEach(() => {
    localStorage.clear();
    useBibleStore.setState({ projectId: "p1", hydrated: true, enabled: true, data: bible() });
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  });

  it("applies to live state, removes the item, and remembers it", () => {
    const it1 = item(update({ appearance: "Scarred" }));
    useBibleSyncStore.getState().enqueue([it1]);
    // Unrelated edit made after the sync (live state at click time).
    const live = useBibleStore.getState();
    live.setData({ ...live.data, keyDetails: "Edited meanwhile" });
    const out = resolveReviewItem(it1.id, "apply");
    expect(out.ok).toBe(true);
    const data = useBibleStore.getState().data;
    expect(data.keyDetails).toBe("Edited meanwhile");
    expect(data.characters[0]!.appearance).toBe("Tall.\nScarred");
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(0);
    expect(useBibleSyncStore.getState().isDismissed("p1", it1.key)).toBe(true);
    expect(localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}p1`)).toContain(it1.key!);
  });

  it("failure leaves the item queued and the Bible untouched", () => {
    const it1 = item(update({ appearance: "Scarred" }, "gone"));
    useBibleSyncStore.getState().enqueue([it1]);
    const before = useBibleStore.getState().data;
    const out = resolveReviewItem(it1.id, "apply");
    expect(out.ok).toBe(false);
    expect(useBibleStore.getState().data).toBe(before);
    expect(useBibleSyncStore.getState().reviewQueue).toHaveLength(1);
  });

  it("refuses items from another project", () => {
    const it1 = item(update({ appearance: "Scarred" }), "p2");
    useBibleSyncStore.getState().enqueue([it1]);
    expect(resolveReviewItem(it1.id, "apply").ok).toBe(false);
    expect(useBibleStore.getState().data.characters[0]!.appearance).toBe("Tall.");
  });

  it("reviewItemsForProject filters by project", () => {
    const a = item({ type: "other", reason: "a" }, "p1");
    const b = item({ type: "other", reason: "b" }, "p2");
    expect(reviewItemsForProject([a, b], "p1")).toEqual([a]);
    expect(reviewItemsForProject([a, b], null)).toEqual([]);
  });
});
