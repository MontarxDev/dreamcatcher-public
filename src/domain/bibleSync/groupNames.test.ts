/**
 * Live-pass r2 item 2: "Old Guild" was filed as a Character. Group names
 * (guilds, companies, orders, houses…) become Faction cards (Story Bible
 * Factions tab) — never a Character, and no longer a World card.
 */
import { describe, expect, it } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { applySafeCreates, type SyncAction } from "@/domain/bibleSync/applyPolicy";
import {
  groupNameHead,
  isGroupTypeHint,
  rerouteGroupCreate,
} from "@/domain/bibleSync/groupNames";
import { harvestNameEvidence, harvestProperNames } from "@/domain/bibleSync/harvestProperNames";
import { heuristicActionsFromPlain, parseChapterSyncResult } from "@/domain/bibleSync/chapterSync";

describe("groupNameHead", () => {
  it.each([
    ["Old Guild", "guild"],
    ["The Old Guild", "guild"],
    ["Guild", "guild"],
    ["Iron Company", "company"],
    ["Order of the Heron", "order"],
    ["Harbor Council", "council"],
    ["Brotherhood of the Tide", "brotherhood"],
    ["Salt Crew", "crew"],
    ["Royal Navy", "navy"],
    ["Pilots' League", "league"],
    ["Veyle Syndicate", "syndicate"],
    ["House Veyle", "house"],
    ["Night Watch", "watch"],
    ["Tidewarden Council", "council"],
  ])("%s → %s", (name, head) => {
    expect(groupNameHead(name)).toBe(head);
  });

  it.each([
    "Mara Voss",
    "Captain Reyes",
    "Brother Tamsin",
    "Guildmaster Orrin",
    "Council Elder Rhee",
    "Captain Guild",
    "Corwin Dale",
    "Gull Rock",
    "House",
    "Houses of Veyle",
    "Bleak House",
  ])("%s is not a group", (name) => {
    expect(groupNameHead(name)).toBeNull();
  });
});

describe("isGroupTypeHint", () => {
  it("accepts faction/organization style hints", () => {
    for (const h of ["faction", "Faction", "organization", "organisation", "group", "org", "guild"]) {
      expect(isGroupTypeHint(h)).toBe(true);
    }
    for (const h of ["character", "location", "Supporting", "", "Protagonist"]) {
      expect(isGroupTypeHint(h)).toBe(false);
    }
  });
});

describe("rerouteGroupCreate", () => {
  it("turns a character create for a group name into a faction create", () => {
    const out = rerouteGroupCreate({
      type: "create",
      entity: "character",
      role: "Supporting",
      name: "Old Guild",
      source: "ai",
    });
    expect(out).toEqual({ type: "create", entity: "faction", name: "Old Guild", source: "ai" });
  });

  it("keeps the note as is (no label prefix) and keeps review holds", () => {
    const out = rerouteGroupCreate({
      type: "create",
      entity: "character",
      role: "Supporting",
      name: "Iron Company",
      note: "mercenaries",
      source: "heuristic",
      reviewReason: "weak",
    });
    expect(out).toMatchObject({ entity: "faction", note: "mercenaries", reviewReason: "weak" });
  });

  it("leaves people, locations and factions alone", () => {
    const person: SyncAction = {
      type: "create",
      entity: "character",
      role: "Supporting",
      name: "Corwin Dale",
    };
    expect(rerouteGroupCreate(person)).toBe(person);
    const place: SyncAction = { type: "create", entity: "location", name: "Gull Rock" };
    expect(rerouteGroupCreate(place)).toBe(place);
    const faction: SyncAction = { type: "create", entity: "faction", name: "Old Guild" };
    expect(rerouteGroupCreate(faction)).toBe(faction);
  });
});

describe("AI parse routes group names / type hints to Factions", () => {
  it("character create named like a group → faction create", () => {
    const { actions } = parseChapterSyncResult(
      JSON.stringify({
        actions: [
          { type: "create", entity: "character", role: "Supporting", name: "Old Guild" },
          { type: "create", entity: "character", role: "Supporting", name: "Corwin Dale" },
        ],
      }),
    );
    expect(actions[0]).toMatchObject({ entity: "faction", name: "Old Guild" });
    expect(actions[0]).not.toHaveProperty("note");
    expect(actions[1]).toMatchObject({ entity: "character", name: "Corwin Dale" });
  });

  it("an AI faction/organization entity or role hint → faction create", () => {
    const { actions } = parseChapterSyncResult(
      JSON.stringify({
        actions: [
          { type: "create", entity: "faction", name: "Tidewardens", note: "envoys of Veyle" },
          { type: "create", entity: "organization", name: "Heron Pilots" },
          { type: "create", entity: "character", role: "Faction", name: "Grey Lanterns" },
        ],
      }),
    );
    expect(actions).toHaveLength(3);
    for (const a of actions) expect(a).toMatchObject({ type: "create", entity: "faction" });
    expect(actions[0]).toMatchObject({ note: "envoys of Veyle" });
  });

  it("accepts faction updates by F-ref", () => {
    const { actions } = parseChapterSyncResult(
      JSON.stringify({
        actions: [{ type: "update", entity: "faction", id: "F1", patch: { goals: "Rule the harbor" } }],
      }),
    );
    expect(actions).toEqual([
      { type: "update", entity: "faction", id: "F1", patch: { goals: "Rule the harbor" } },
    ]);
  });
});

describe("harvest classifies group names as factions", () => {
  const text =
    'Orrin squinted at the clasp. "That is Old Guild work." Mara nodded. ' +
    "Everyone knew Old Guild smiths never signed a clasp. The Iron Company waited by the quay.";

  it("evidence kind is faction for Old Guild / Iron Company", () => {
    const ev = harvestNameEvidence(text, new Set(), { skipFragments: true });
    expect(ev.find((e) => e.name === "Old Guild")?.kind).toBe("faction");
    const chips = harvestProperNames(text, new Set());
    expect(chips.find((c) => c.name === "Old Guild")).toEqual({ name: "Old Guild", kind: "faction" });
  });

  it("heuristic actions hold it for review as a faction, never a character", () => {
    const actions = heuristicActionsFromPlain(text, new Set());
    const og = actions.find((a) => a.type === "create" && a.name === "Old Guild");
    expect(og).toMatchObject({ type: "create", entity: "faction" });
    expect((og as { reviewReason?: string }).reviewReason).toBe(
      '"Old Guild" looks like a faction / organization (heuristic only)',
    );
    expect(
      actions.some((a) => a.type === "create" && a.entity === "character" && /Guild|Company/.test(a.name)),
    ).toBe(false);
  });
});

describe("policy chokepoint never files a group as a Character", () => {
  it("applySafeCreates adds Old Guild as a Faction card (typed from its head noun)", () => {
    const res = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "character", role: "Supporting", name: "Old Guild", note: "chartmakers", source: "ai" },
    ]);
    expect(res.addedCharacters).toBe(0);
    expect(res.addedLocations).toBe(0);
    expect(res.addedFactions).toBe(1);
    expect(res.data.characters).toHaveLength(0);
    expect(res.data.world.locations).toHaveLength(0);
    expect(res.data.factions[0]).toMatchObject({
      name: "Old Guild",
      type: "guild",
      description: "chartmakers",
      memberIds: [],
    });
  });

  it("a new faction auto-creates; one colliding with an existing Faction name is skipped", () => {
    const data = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "faction", name: "Iron Company" },
    ]).data;
    const again = applySafeCreates(data, [{ type: "create", entity: "faction", name: "iron company" }]);
    expect(again.addedFactions).toBe(0);
    expect(again.skippedExisting).toEqual([
      { name: "iron company", entity: "faction", id: data.factions[0]!.id },
    ]);
    // A fragment ("Company") of an existing faction goes to review, not auto-create.
    const frag = applySafeCreates(data, [{ type: "create", entity: "faction", name: "The Iron Company Guild" }]);
    expect(frag.addedFactions).toBe(0);
    expect(frag.reviewActions[0]).toMatchObject({ type: "ambiguous", matchIds: [data.factions[0]!.id] });
  });

  it("never changes an existing Faction card", () => {
    const data = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "faction", name: "Iron Company", note: "Sellswords" },
    ]).data;
    const res = applySafeCreates(data, [
      { type: "update", entity: "faction", id: data.factions[0]!.id, patch: { description: "x" } },
    ]);
    expect(res.data.factions).toEqual(data.factions);
    expect(res.reviewActions).toHaveLength(1);
  });
});

describe("harvest chip add", () => {
  it("faction and legacy group-name location chips create factions; a character chip is rerouted", async () => {
    const { planHarvestAdd } = await import("@/domain/bibleSync/harvestAdd");
    const f = planHarvestAdd(emptyStoryBibleData(), { name: "Salt Crew", kind: "faction" });
    expect(f).toMatchObject({ status: "added", entity: "faction", message: "Added “Salt Crew” to Story Bible as a faction" });
    const a = planHarvestAdd(emptyStoryBibleData(), { name: "Old Guild", kind: "location" });
    expect(a.status).toBe("added");
    if (a.status === "added") {
      expect(a.data.world.locations).toHaveLength(0);
      expect(a.data.factions[0]).toMatchObject({ name: "Old Guild", type: "guild" });
    }
    const b = planHarvestAdd(emptyStoryBibleData(), { name: "Iron Company", kind: "character" });
    expect(b.status).toBe("added");
    if (b.status === "added") {
      expect(b.data.characters).toHaveLength(0);
      expect(b.entity).toBe("faction");
    }
  });

  it("an existing faction hides its chip", async () => {
    const { unlistedHarvestCandidates } = await import("@/domain/bibleSync/harvestAdd");
    const data = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "faction", name: "Iron Company" },
    ]).data;
    expect(
      unlistedHarvestCandidates(data, [
        { name: "Iron Company", kind: "faction" },
        { name: "Old Guild", kind: "faction" },
      ]).map((c) => c.name),
    ).toEqual(["Old Guild"]);
  });
});
