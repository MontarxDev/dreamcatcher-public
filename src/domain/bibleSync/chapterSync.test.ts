import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import type { StoryBibleData } from "@/domain/bible/types";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";

type MockBibleState = {
  projectId: string | null;
  enabled?: boolean;
  data: StoryBibleData;
  setData: (d: StoryBibleData) => void;
};

/** Mimics zustand: getState() returns a snapshot; set() replaces it. */
const bibleStore: { state: MockBibleState } = {
  state: makeBibleState(emptyStoryBibleData(), "p1"),
};

function makeBibleState(
  data: StoryBibleData,
  projectId: string | null,
): MockBibleState {
  return {
    projectId,
    data,
    setData: (d: StoryBibleData) => {
      bibleStore.state = { ...bibleStore.state, data: d };
    },
  };
}

const projectState = {
  documents: [] as Array<{
    id: string;
    excludeFromAi?: boolean;
    deletedAt?: string | null;
  }>,
};

/** All doc ids the tests use exist (N-M4 refuses missing docs). */
function liveDocs() {
  return Array.from({ length: 30 }, (_, i) => ({ id: `doc-${i + 1}` }));
}

const seriesState: {
  series: null | {
    injectCodex: boolean;
    codex: {
      characters: Array<{ id: string; name: string; aliases?: string[] }>;
      world: { locations: Array<{ id: string; name: string }> };
    };
  };
} = { series: null };

const syncState = {
  reviewQueue: [] as BibleSyncReviewItem[],
  dismissed: new Set<string>(),
  isDismissed: (_projectId: string | null | undefined, key: string | undefined) =>
    Boolean(key) && syncState.dismissed.has(key!),
  enqueue: (items: BibleSyncReviewItem[]) => {
    let added = 0;
    for (const it of items) {
      const k = it.key ?? it.id;
      if (syncState.reviewQueue.some((q) => (q.key ?? q.id) === k)) continue;
      syncState.reviewQueue.push(it);
      added += 1;
    }
    return added;
  },
  dismiss: (id: string) => {
    const item = syncState.reviewQueue.find((i) => i.id === id);
    if (item?.key) syncState.dismissed.add(item.key);
    syncState.reviewQueue = syncState.reviewQueue.filter((i) => i.id !== id);
  },
  clear: () => {
    syncState.reviewQueue = [];
  },
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: {
    getState: () => bibleStore.state,
  },
}));

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => projectState,
  },
}));

vi.mock("@/stores/seriesStore", () => ({
  useSeriesStore: {
    getState: () => ({
      getSeriesForProject: (pid: string | null) =>
        pid ? seriesState.series : null,
    }),
  },
}));

vi.mock("@/stores/bibleSyncStore", () => ({
  useBibleSyncStore: {
    getState: () => syncState,
  },
}));

vi.mock("@/stores/toastStore", () => ({
  toast: vi.fn(),
}));

vi.mock("@/ai/canUseAi", () => ({
  canUseAi: vi.fn(() => false),
}));

vi.mock("@/ai/router", () => ({
  callAI: vi.fn(),
  routeInfoOf: () => undefined,
}));

import { canUseAi } from "@/ai/canUseAi";
import { callAI } from "@/ai/router";
import { toast } from "@/stores/toastStore";
import {
  mergeSyncActions,
  parseChapterSyncResult,
  runChapterBibleSync,
} from "@/domain/bibleSync/chapterSync";

describe("parseChapterSyncResult actions", () => {
  it("parses create and update actions defensively", () => {
    const { actions } = parseChapterSyncResult(
      JSON.stringify({
        actions: [
          {
            type: "create",
            entity: "character",
            role: "Supporting",
            name: "Pip",
            note: "scout",
          },
          {
            type: "create",
            entity: "location",
            name: "Rivermark",
          },
          {
            type: "update",
            entity: "character",
            id: "c1",
            patch: { personality: "brave" },
          },
          { type: "other", reason: "ambiguous merge: Mara" },
          { type: "create", entity: "character", name: "" },
        ],
      }),
    );
    expect(actions).toHaveLength(4);
    expect(actions[0]).toMatchObject({
      type: "create",
      entity: "character",
      name: "Pip",
    });
    expect(actions[2]).toMatchObject({ type: "update", id: "c1" });
    expect(actions[3]).toMatchObject({ type: "other" });
  });

  it("returns [] on garbage", () => {
    expect(parseChapterSyncResult("not json").actions).toEqual([]);
  });
});

function seedBible(): StoryBibleData {
  const data = emptyStoryBibleData();
  data.characters = [
    newEmptyCharacter({
      id: "char-mara",
      name: "Mara",
      role: "Protagonist",
      personality: "keep me",
      aliases: ["The Hawk"],
    }),
  ];
  data.world.locations = [{ id: "loc-harbor", name: "Old Harbor", notes: "" }];
  return data;
}

function aiReturns(actions: unknown[]) {
  vi.mocked(canUseAi).mockReturnValue(true);
  vi.mocked(callAI).mockResolvedValue({
    kind: "text",
    text: JSON.stringify({ actions }),
  });
}

describe("mergeSyncActions round 3 (N2-I2 AI precedence)", () => {
  const h = (name: string, extra: Record<string, unknown> = {}) =>
    ({ type: "create", entity: "character", role: "Supporting", name, source: "heuristic", ...extra }) as const;
  const a = (name: string, extra: Record<string, unknown> = {}) =>
    ({ type: "create", entity: "character", role: "Supporting", name, source: "ai", ...extra }) as const;

  it("AI creates come first; heuristic token-subset folds into the AI create", () => {
    const out = mergeSyncActions([h("Mara"), h("Tobias")], [a("Mara Voss")]);
    expect(out.map((x) => (x.type === "create" ? x.name : x.type))).toEqual([
      "Mara Voss",
      "Tobias",
    ]);
  });

  it("folds heuristic fragments of AI names held for review too", () => {
    const out = mergeSyncActions(
      [h("Crane", { reviewReason: "weak" })],
      [a("Tobias Crane", { role: "Protagonist" })],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "Tobias Crane", role: "Protagonist" });
  });

  it("exact match merges: prose casing, AI note, hold dropped", () => {
    const out = mergeSyncActions(
      [h("Pip", { reviewReason: "not confirmed" })],
      [a("pip", { note: "dockhand" })],
    );
    expect(out).toEqual([
      { type: "create", entity: "character", role: "Supporting", name: "Pip", note: "dockhand", source: "ai" },
    ]);
  });

  it("role disagreement becomes one ambiguous item (heuristic role listed first)", () => {
    const out = mergeSyncActions([h("Pip")], [a("Pip", { role: "Protagonist" })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "ambiguous" });
    expect(out[0]?.type === "ambiguous" && out[0].reason).toMatch(/Supporting vs Protagonist/);
  });
});

describe("parseChapterSyncResult (N2-I3)", () => {
  it("distinguishes an answered-empty reply from garbage", () => {
    expect(parseChapterSyncResult('{"actions":[]}')).toEqual({ ok: true, actions: [] });
    expect(parseChapterSyncResult("[]")).toEqual({ ok: true, actions: [] });
    expect(parseChapterSyncResult("nope").ok).toBe(false);
    expect(parseChapterSyncResult('{"foo":1}').ok).toBe(false);
  });
});

describe("runChapterBibleSync", () => {
  beforeEach(() => {
    bibleStore.state = makeBibleState(seedBible(), "p1");
    projectState.documents = liveDocs();
    seriesState.series = null;
    syncState.reviewQueue = [];
    syncState.dismissed = new Set();
    vi.mocked(canUseAi).mockReturnValue(false);
    vi.mocked(callAI).mockReset();
    vi.mocked(toast).mockReset();
  });

  it("heuristic-only auto-creates well-evidenced Supporting names when AI offline", async () => {
    const result = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Ch 1",
      bodyPlain:
        "Mara met Pip near Rivermark before dawn. She thanked Pip at the dock.",
      manual: true,
    });
    expect(result.addedCharacters).toBe(1);
    // N-I1: preposition-guessed locations never auto-create (review instead).
    expect(result.addedLocations).toBe(0);
    const data = bibleStore.state.data;
    expect(data.characters.find((c) => c.name === "Pip")?.role).toBe(
      "Supporting",
    );
    expect(data.world.locations.some((l) => l.name === "Rivermark")).toBe(false);
    expect(result.reviewItems).toHaveLength(1);
    expect(result.reviewItems[0]?.kind).toBe("ambiguous");
    expect(result.reviewItems[0]?.title).toMatch(/Location guessed/);
    expect(data.characters.find((c) => c.name === "Mara")?.personality).toBe(
      "keep me",
    );
    expect(vi.mocked(callAI)).not.toHaveBeenCalled();
    expect(vi.mocked(toast)).toHaveBeenCalledWith("Added 1 · 1 need review.");
  });

  it("reports aiCalled / aiAnswered and forwards the background flag (item 5)", async () => {
    const r0 = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Ch",
      bodyPlain: "Mara walked home.",
      manual: false,
    });
    expect(r0).toMatchObject({ aiCalled: false, aiAnswered: false });

    aiReturns([]);
    const r1 = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Ch",
      bodyPlain: "Mara walked home.",
      manual: false,
      background: true,
    });
    expect(r1).toMatchObject({ aiCalled: true, aiAnswered: true });
    expect(vi.mocked(callAI).mock.calls[0]?.[0].options?.background).toBe(true);

    vi.mocked(callAI).mockResolvedValue({ kind: "text", text: "garbage" });
    const r2 = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Ch",
      bodyPlain: "Mara walked home.",
      manual: true,
    });
    expect(r2).toMatchObject({ aiCalled: true, aiAnswered: false });
    expect(vi.mocked(callAI).mock.calls[1]?.[0].options?.background).toBeUndefined();
  });

  it("skips excluded chapters and toasts on manual", async () => {
    const result = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Secret",
      bodyPlain: "Pip entered Rivermark.",
      excludeFromAi: true,
      manual: true,
    });
    expect(result).toMatchObject({
      addedCharacters: 0,
      addedLocations: 0,
      reviewQueued: 0,
    });
    expect(toast).toHaveBeenCalledWith("This chapter is hidden from AI");
  });

  it("honors the document's own excludeFromAi flag (M1)", async () => {
    projectState.documents = [...liveDocs(), { id: "doc-x", excludeFromAi: true }];
    vi.mocked(canUseAi).mockReturnValue(true);
    const before = bibleStore.state.data;
    const result = await runChapterBibleSync({
      documentId: "doc-x",
      title: "Secret",
      bodyPlain: "Pip entered Rivermark.",
      manual: false,
    });
    expect(result.addedCharacters + result.addedLocations).toBe(0);
    expect(bibleStore.state.data).toBe(before);
    expect(callAI).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("PR40 M5: an AI create for an exact existing Bible name is skipped, not queued", async () => {
    aiReturns([
      { type: "create", entity: "character", role: "Supporting", name: "mara" },
      { type: "create", entity: "location", name: "Old Harbor" },
    ]);
    const before = bibleStore.state.data.characters.length;
    const result = await runChapterBibleSync({
      documentId: "doc-2",
      title: "Ch 2",
      bodyPlain: "short chapter with no new capnames.",
      manual: true,
    });
    expect(result.reviewQueued).toBe(0);
    expect(syncState.reviewQueue).toHaveLength(0);
    expect(bibleStore.state.data.characters).toHaveLength(before);
    expect(bibleStore.state.data.world.locations).toHaveLength(1);
  });

  it("merges AI extract updates into the review queue", async () => {
    aiReturns([
      {
        type: "update",
        entity: "character",
        id: "C1",
        patch: { personality: "overwrite" },
      },
      {
        type: "create",
        entity: "character",
        role: "Protagonist",
        name: "Kael",
      },
    ]);

    const result = await runChapterBibleSync({
      documentId: "doc-2",
      title: "Ch 2",
      bodyPlain: "short chapter with no new capnames.",
      manual: true,
    });

    expect(result.reviewQueued).toBe(2);
    expect(syncState.reviewQueue.length).toBe(2);
    expect(
      bibleStore.state.data.characters.find((c) => c.name === "Mara")
        ?.personality,
    ).toBe("keep me");
    expect(bibleStore.state.data.characters.some((c) => c.name === "Kael")).toBe(
      false,
    );
  });

  it("preserves a bible edit made during the AI await (C1)", async () => {
    vi.mocked(canUseAi).mockReturnValue(true);
    vi.mocked(callAI).mockImplementation(async () => {
      const cur = bibleStore.state.data;
      bibleStore.state = {
        ...bibleStore.state,
        data: {
          ...cur,
          characters: [
            { ...cur.characters[0]!, personality: "edited during await" },
            newEmptyCharacter({ id: "char-new", name: "Brin", role: "Mentor" }),
          ],
        },
      };
      return {
        kind: "text",
        text: JSON.stringify({
          actions: [
            {
              type: "create",
              entity: "character",
              role: "Supporting",
              name: "Pip",
              note: "scout",
            },
          ],
        }),
      };
    });

    const result = await runChapterBibleSync({
      documentId: "doc-3",
      title: "Ch 3",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    const data = bibleStore.state.data;
    expect(result.addedCharacters).toBe(1);
    expect(data.characters.find((c) => c.name === "Mara")?.personality).toBe(
      "edited during await",
    );
    expect(data.characters.some((c) => c.name === "Brin")).toBe(true);
    expect(data.characters.some((c) => c.name === "Pip")).toBe(true);
  });

  it("writes nothing when the project switches during the AI await (C1)", async () => {
    const otherData = emptyStoryBibleData();
    vi.mocked(canUseAi).mockReturnValue(true);
    vi.mocked(callAI).mockImplementation(async () => {
      bibleStore.state = makeBibleState(otherData, "p2");
      return {
        kind: "text",
        text: JSON.stringify({
          actions: [
            { type: "create", entity: "character", role: "Supporting", name: "Pip" },
            { type: "update", entity: "character", id: "C1", patch: { a: 1 } },
          ],
        }),
      };
    });

    const result = await runChapterBibleSync({
      documentId: "doc-3",
      title: "Ch 3",
      bodyPlain: "Pip ran toward Rivermark.",
      manual: true,
    });
    expect(result).toMatchObject({
      addedCharacters: 0,
      addedLocations: 0,
      reviewQueued: 0,
    });
    expect(bibleStore.state.projectId).toBe("p2");
    expect(bibleStore.state.data).toBe(otherData);
    expect(syncState.reviewQueue).toHaveLength(0);
    expect(toast).not.toHaveBeenCalled();
  });

  it("abort during the AI call stops all side effects (M2)", async () => {
    const ctrl = new AbortController();
    vi.mocked(canUseAi).mockReturnValue(true);
    vi.mocked(callAI).mockImplementation(async () => {
      ctrl.abort();
      return {
        kind: "text",
        text: JSON.stringify({
          actions: [
            { type: "update", entity: "character", id: "C1", patch: { a: 1 } },
          ],
        }),
      };
    });
    const before = bibleStore.state.data;
    const result = await runChapterBibleSync({
      documentId: "doc-4",
      title: "Ch 4",
      bodyPlain: "Pip ran toward Rivermark.",
      manual: true,
      signal: ctrl.signal,
    });
    expect(result.addedCharacters + result.addedLocations).toBe(0);
    expect(result.reviewQueued).toBe(0);
    expect(bibleStore.state.data).toBe(before);
    expect(syncState.reviewQueue).toHaveLength(0);
    expect(toast).not.toHaveBeenCalled();
  });

  it("never duplicates existing names/aliases (C2); exact same-kind repeats are skipped (PR40 M5)", async () => {
    aiReturns([
      { type: "create", entity: "character", role: "Supporting", name: "Mara" },
      { type: "create", entity: "character", role: "Supporting", name: "the hawk" },
      { type: "create", entity: "location", name: "old harbor" },
      // Fragment / cross-kind collisions still need a decision.
      { type: "create", entity: "character", role: "Supporting", name: "Hawk" },
      { type: "create", entity: "location", name: "Mara" },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-5",
      title: "Ch 5",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    expect(result.addedCharacters + result.addedLocations).toBe(0);
    expect(bibleStore.state.data.characters).toHaveLength(1);
    expect(bibleStore.state.data.world.locations).toHaveLength(1);
    expect(result.reviewItems.map((r) => r.kind)).toEqual(["ambiguous", "ambiguous"]);
  });

  it("routes heuristic/AI role disagreement to review instead of auto-creating (I3a)", async () => {
    aiReturns([
      { type: "create", entity: "character", role: "Protagonist", name: "Pip" },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-6",
      title: "Ch 6",
      bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
      manual: true,
    });
    expect(bibleStore.state.data.characters.some((c) => c.name === "Pip")).toBe(
      false,
    );
    expect(result.addedCharacters).toBe(0);
    expect(result.reviewItems).toHaveLength(1);
    expect(result.reviewItems[0]?.kind).toBe("ambiguous");
    expect(result.reviewItems[0]?.title).toMatch(/role unclear/);
    expect(result.reviewItems[0]?.detail).toContain("Pip");
  });

  it("character-vs-location conflict: the AI's kind wins over the heuristic guess (I3b → N3-I1)", async () => {
    aiReturns([
      { type: "create", entity: "character", role: "Supporting", name: "Ashfall" },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-7",
      title: "Ch 7",
      bodyPlain: "rode toward Ashfall at dusk.",
      manual: true,
    });
    const data = bibleStore.state.data;
    expect(data.characters.some((c) => c.name === "Ashfall")).toBe(true);
    expect(data.world.locations.some((l) => l.name === "Ashfall")).toBe(false);
    expect(result.reviewItems).toHaveLength(0);
  });

  it("two AI proposals for one name with different kinds still go to review", async () => {
    aiReturns([
      { type: "create", entity: "character", role: "Supporting", name: "Ashfall" },
      { type: "create", entity: "location", name: "Ashfall" },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-7",
      title: "Ch 7",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    expect(result.addedCharacters + result.addedLocations).toBe(0);
    expect(result.reviewItems).toHaveLength(1);
    expect(result.reviewItems[0]?.title).toMatch(/both character and location/);
  });

  it("merges agreeing heuristic + AI creates into one card with the AI note", async () => {
    aiReturns([
      {
        type: "create",
        entity: "character",
        role: "Supporting",
        name: "pip",
        note: "dockhand",
      },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-8",
      title: "Ch 8",
      bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
      manual: true,
    });
    const pips = bibleStore.state.data.characters.filter(
      (c) => c.name.toLowerCase() === "pip",
    );
    expect(result.addedCharacters).toBe(1);
    expect(pips).toHaveLength(1);
    expect(pips[0]?.name).toBe("Pip");
    expect(pips[0]?.personality).toBe("dockhand");
  });

  it("sends compact refs + capped world rules, resolves update targets (I2, M3)", async () => {
    bibleStore.state.data.world.magicRules =
      "Magic costs blood. " + "filler ".repeat(500);
    bibleStore.state.data.characters[0]!.aiHiddenFields = ["personality"];
    aiReturns([
      { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
      { type: "update", entity: "character", id: "Mara", patch: { species: "elf" } },
      { type: "update", entity: "character", id: "char-mara", patch: { voice: "low" } },
      { type: "update", entity: "location", id: "L1", patch: { notes: "fog" } },
      { type: "update", entity: "character", id: "zz-unknown", patch: { a: 1 } },
    ]);
    const result = await runChapterBibleSync({
      documentId: "doc-9",
      title: "Ch 9",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    const call = vi.mocked(callAI).mock.calls[0]![0] as { prompt: string };
    expect(call.prompt).toContain("C1=Mara(Protagonist)");
    expect(call.prompt).toContain("L1=Old Harbor");
    expect(call.prompt).toContain("Magic costs blood");
    expect((call.prompt.match(/filler/g) ?? []).length).toBeLessThan(80);
    expect(call.prompt).not.toContain("keep me");

    const payloads = result.reviewItems.map((r) => r.payload as {
      type: string;
      id?: string;
    });
    expect(payloads.slice(0, 3).map((p) => p.id)).toEqual([
      "char-mara",
      "char-mara",
      "char-mara",
    ]);
    expect(payloads[3]).toMatchObject({ type: "update", id: "loc-harbor" });
    expect(result.reviewItems[4]?.kind).toBe("ambiguous");
  });

  it("does not toast on non-manual runs (M6)", async () => {
    const result = await runChapterBibleSync({
      documentId: "doc-10",
      title: "Ch 10",
      bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
      manual: false,
    });
    expect(result.addedCharacters).toBe(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it("re-running on the same chapter does not duplicate review items (M5)", async () => {
    aiReturns([
      { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
    ]);
    await runChapterBibleSync({
      documentId: "doc-11",
      title: "Ch 11",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    await runChapterBibleSync({
      documentId: "doc-11",
      title: "Ch 11",
      bodyPlain: "quiet chapter.",
      manual: true,
    });
    expect(syncState.reviewQueue).toHaveLength(1);
  });

  describe("round 2 (N-C1, N-I1, N-I2, N-M1..N-M6)", () => {
    function probeBible(): StoryBibleData {
      const data = emptyStoryBibleData();
      data.characters = [
        newEmptyCharacter({ id: "c-mv", name: "Mara Voss", role: "Protagonist" }),
        newEmptyCharacter({ id: "c-mj", name: "Mary-Jane", role: "Supporting" }),
        newEmptyCharacter({ id: "c-ob", name: "O'Brien", role: "Supporting" }),
      ];
      return data;
    }
    const PROBE =
      "Mara drew her blade. Suddenly, Voss laughed. Mary-Jane took the key from O'Brien…";

    it("rereview name probe, AI offline: zero auto-creates", async () => {
      bibleStore.state = makeBibleState(probeBible(), "p1");
      const result = await runChapterBibleSync({
        documentId: "doc-12",
        title: "Probe",
        bodyPlain: PROBE,
        manual: true,
      });
      expect(result.addedCharacters + result.addedLocations).toBe(0);
      expect(bibleStore.state.data.characters.map((c) => c.name)).toEqual([
        "Mara Voss",
        "Mary-Jane",
        "O'Brien",
      ]);
      // N2-I1: Voss is a fragment of a known name → recognized as known,
      // not queued as review noise from the heuristic path.
      expect(result.reviewItems).toHaveLength(0);
    });

    it("rereview name probe, AI proposing fragments: zero auto-creates", async () => {
      bibleStore.state = makeBibleState(probeBible(), "p1");
      aiReturns(
        ["Mara", "Voss", "Mary", "Jane", "Brien", "O’Brien"].map((name) => ({
          type: "create",
          entity: "character",
          role: "Supporting",
          name,
        })),
      );
      const result = await runChapterBibleSync({
        documentId: "doc-12",
        title: "Probe",
        bodyPlain: PROBE,
        manual: true,
      });
      expect(result.addedCharacters + result.addedLocations).toBe(0);
      expect(bibleStore.state.data.characters).toHaveLength(3);
      // PR40 M5: "O’Brien" folds to the exact existing "O'Brien" → skipped;
      // the five fragments still go to review.
      expect(result.reviewItems.length).toBeGreaterThanOrEqual(5);
      expect(result.reviewItems.every((r) => r.kind === "ambiguous")).toBe(true);
    });

    it("never creates sentence-starter / pronoun / month / day words (N-I1)", async () => {
      const result = await runChapterBibleSync({
        documentId: "doc-13",
        title: "Ch",
        bodyPlain:
          "Suddenly the door opened. Later, nothing moved. Nothing. Someone laughed. " +
          "Everyone froze. Maybe. Perhaps not. Meanwhile it rained. Tomorrow, Yesterday. " +
          "They met in March, left on Monday and came back from December.",
        manual: true,
      });
      expect(result.addedCharacters + result.addedLocations).toBe(0);
      expect(result.reviewItems).toHaveLength(0);
    });

    it("gates heuristic-only characters on evidence (N-I1)", async () => {
      const result = await runChapterBibleSync({
        documentId: "doc-14",
        title: "Ch",
        bodyPlain:
          "Brin ran. Brin laughed. She waved at Tamsin. Olek slept.",
        manual: true,
      });
      expect(result.addedCharacters).toBe(0);
      const titles = result.reviewItems.map((r) => r.title);
      // Brin: 2× sentence-initial → review; Tamsin: 1× non-initial → review;
      // Olek: 1× sentence-initial → dropped.
      expect(titles).toHaveLength(2);
      expect(titles.join(" | ")).toMatch(/Brin/);
      expect(titles.join(" | ")).toMatch(/Tamsin/);
      expect(titles.join(" | ")).not.toMatch(/Olek/);
    });

    it("preposition-only locations go to review unless the AI agrees (N-I1)", async () => {
      const offline = await runChapterBibleSync({
        documentId: "doc-15",
        title: "Ch",
        bodyPlain: "They rode toward Ashfall. It was a gift from Tamsin.",
        manual: true,
      });
      expect(offline.addedLocations).toBe(0);
      expect(offline.reviewItems).toHaveLength(2);

      syncState.reviewQueue = [];
      aiReturns([{ type: "create", entity: "location", name: "Ashfall" }]);
      const online = await runChapterBibleSync({
        documentId: "doc-15",
        title: "Ch",
        bodyPlain: "They rode toward Ashfall. It was a gift from Tamsin.",
        manual: true,
      });
      expect(online.addedLocations).toBe(1);
      expect(
        bibleStore.state.data.world.locations.some((l) => l.name === "Ashfall"),
      ).toBe(true);
      // Tamsin ("from Tamsin") stays in review, never a location card.
      expect(
        bibleStore.state.data.world.locations.some((l) => l.name === "Tamsin"),
      ).toBe(false);
    });

    it("AI particle names auto-create; AI names the filter rejects go to review (N-I2)", async () => {
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "de la Cruz" },
        { type: "create", entity: "character", role: "Supporting", name: "van Helsing" },
        { type: "create", entity: "location", name: "Kingston upon Hull" },
        { type: "create", entity: "character", role: "Supporting", name: "Pip (the scout)" },
        { type: "create", entity: "character", role: "Supporting", name: "the old ferryman" },
      ]);
      const result = await runChapterBibleSync({
        documentId: "doc-16",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: true,
      });
      expect(result.addedCharacters).toBe(3);
      expect(result.addedLocations).toBe(1);
      const pip = bibleStore.state.data.characters.find((c) => c.name === "Pip");
      expect(pip?.personality).toBe("the scout");
      expect(result.reviewItems).toHaveLength(1);
      expect(result.reviewItems[0]?.title).toMatch(/unrecognized name/);
    });

    it("cleans AI names before merging, so **Pip** merges with harvested Pip (N-M1)", async () => {
      aiReturns([
        { type: "create", entity: "character", role: "Protagonist", name: "**Pip**" },
      ]);
      const conflict = await runChapterBibleSync({
        documentId: "doc-17",
        title: "Ch",
        bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
        manual: true,
      });
      expect(conflict.addedCharacters).toBe(0);
      expect(conflict.reviewItems).toHaveLength(1);
      expect(conflict.reviewItems[0]?.title).toMatch(/role unclear/);

      syncState.reviewQueue = [];
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: '"Pip"' },
      ]);
      const agree = await runChapterBibleSync({
        documentId: "doc-17",
        title: "Ch",
        bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
        manual: true,
      });
      expect(agree.addedCharacters).toBe(1);
      expect(agree.reviewItems).toHaveLength(0);
    });

    it("routes a ref / name-hint disagreement to ambiguous review (N-M2)", async () => {
      aiReturns([
        { type: "update", entity: "character", id: "C1", name: "Kael", patch: { a: 1 } },
        { type: "update", entity: "character", id: "C1", name: "the hawk", patch: { b: 1 } },
      ]);
      const result = await runChapterBibleSync({
        documentId: "doc-18",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: true,
      });
      expect(result.reviewItems[0]?.payload).toMatchObject({
        type: "ambiguous",
        matchIds: ["char-mara"],
      });
      expect(result.reviewItems[1]?.payload).toMatchObject({
        type: "update",
        id: "char-mara",
      });
    });

    it("sanitizes and caps merge-produced review items (N-M3)", async () => {
      aiReturns([
        {
          type: "create",
          entity: "character",
          role: "Protagonist of the entire saga and beyond",
          name: "**Pip**",
          note: `line one\n\n- line two ${"x".repeat(400)}`,
        },
        { type: "other", reason: `world rule ${"y".repeat(300)}` },
      ]);
      const result = await runChapterBibleSync({
        documentId: "doc-19",
        title: "Ch",
        bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
        manual: true,
      });
      expect(result.reviewItems).toHaveLength(2);
      for (const r of result.reviewItems) {
        expect(r.title.length).toBeLessThanOrEqual(80);
      }
      const p = result.reviewItems[0]?.payload as {
        candidate: { name: string; note?: string };
      };
      expect(p.candidate.name).toBe("Pip");
      expect(p.candidate.note).not.toMatch(/\n/);
      expect((p.candidate.note ?? "").length).toBeLessThanOrEqual(160);
    });

    it("refuses missing or deleted docs (N-M4)", async () => {
      vi.mocked(canUseAi).mockReturnValue(true);
      projectState.documents = [
        { id: "doc-del", deletedAt: "2026-09-01T00:00:00Z" },
      ];
      const before = bibleStore.state.data;
      for (const id of ["doc-missing", "doc-del"]) {
        const r = await runChapterBibleSync({
          documentId: id,
          title: "Ch",
          bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
          manual: true,
        });
        expect(r.addedCharacters + r.addedLocations + r.reviewQueued).toBe(0);
      }
      expect(bibleStore.state.data).toBe(before);
      expect(callAI).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith("Chapter not found");
    });

    it("is a no-op when the Story Bible is disabled (N-M5)", async () => {
      vi.mocked(canUseAi).mockReturnValue(true);
      bibleStore.state = { ...bibleStore.state, enabled: false };
      const before = bibleStore.state.data;
      const r = await runChapterBibleSync({
        documentId: "doc-20",
        title: "Ch",
        bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
        manual: false,
      });
      expect(r.addedCharacters + r.addedLocations + r.reviewQueued).toBe(0);
      expect(bibleStore.state.data).toBe(before);
      expect(callAI).not.toHaveBeenCalled();
    });

    it("knows series Codex names: no duplicate creates, compact prompt list (N-M5)", async () => {
      seriesState.series = {
        injectCodex: true,
        codex: {
          characters: [{ id: "s1", name: "Kael Dorn", aliases: ["The Wolf"] }],
          world: { locations: [{ id: "sl1", name: "Greywater" }] },
        },
      };
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Kael" },
        { type: "create", entity: "location", name: "Greywater" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-21",
        title: "Ch",
        bodyPlain: "Mara met Kael Dorn at dawn and later thanked Kael Dorn.",
        manual: true,
      });
      const call = vi.mocked(callAI).mock.calls[0]![0] as { prompt: string };
      expect(call.prompt).toContain("Series Codex (already known; never create):");
      expect(call.prompt).toContain("Kael Dorn");
      expect(call.prompt).toContain("Greywater");
      expect(r.addedCharacters + r.addedLocations).toBe(0);
      expect(
        r.reviewItems.map((i) => (i.payload as { matchIds?: string[] }).matchIds),
      ).toEqual([["series:s1"], ["series:sl1"]]);

      // injectCodex off: names stay out of the prompt, still known locally.
      seriesState.series = { ...seriesState.series, injectCodex: false };
      syncState.reviewQueue = [];
      vi.mocked(callAI).mockClear();
      const r2 = await runChapterBibleSync({
        documentId: "doc-21",
        title: "Ch",
        bodyPlain: "Mara met Kael Dorn at dawn and later thanked Kael Dorn.",
        manual: true,
      });
      const call2 = vi.mocked(callAI).mock.calls[0]![0] as { prompt: string };
      expect(call2.prompt).not.toContain("Series Codex");
      expect(call2.prompt).not.toContain("Greywater");
      expect(r2.addedCharacters + r2.addedLocations).toBe(0);
    });
  });
  describe("round 3 (N2-I1, N2-I2, N2-I3, minors)", () => {
    const OPENING =
      "Rain fell. Smoke rose. Inside, it was warm. Behind the wall, dogs barked. " +
      "Across the yard a gate creaked. Through the window light spilled. Three crows watched. " +
      "Without warning the wind turned. Blood dripped from the eaves. Cold crept in. " +
      "Somewhere a bell rang. Nobody moved. Silence held. ";
    const TOBIAS =
      "She walked with Tobias to the gate. Later she argued with Tobias about it. " +
      "Nobody trusted Tobias anyway.";

    function castBible(): StoryBibleData {
      const data = emptyStoryBibleData();
      data.characters = [
        "Mara Voss",
        "Kael Dorn",
        "Ilse Brandt",
        "Oren Vale",
        "Sabine Roux",
        "Tomas Reyes",
        "Wren Hollis",
      ].map((name, i) =>
        newEmptyCharacter({ id: `c${i + 1}`, name, role: "Supporting" }),
      );
      return data;
    }
    const CAST_PROSE =
      "She rode with Mara and Kael. Then she spoke to Ilse and Oren. " +
      "Fog hid Sabine and Tomas from Wren. Later she thanked Mara and Kael. " +
      "The fire warmed Ilse and Oren. She waved to Sabine, Tomas and Wren. ";

    const names = () => bibleStore.state.data.characters.map((c) => c.name);

    it("probe: 13 ordinary sentences then Tobias ×3 → Tobias auto-created offline", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-22",
        title: "Ch",
        bodyPlain: OPENING + TOBIAS,
        manual: true,
      });
      expect(r.addedCharacters).toBe(1);
      expect(names()).toEqual(["Tobias"]);
      expect(r.reviewItems).toHaveLength(0);
    });

    it("probe: 7 full-name cast + first names → zero review noise, Tobias considered", async () => {
      bibleStore.state = makeBibleState(castBible(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-23",
        title: "Ch",
        bodyPlain: CAST_PROSE + TOBIAS,
        manual: true,
      });
      expect(r.reviewItems).toHaveLength(0);
      expect(r.addedCharacters).toBe(1);
      expect(names()).toContain("Tobias");
      expect(names()).toHaveLength(8);
    });

    it("probe: AI 'Mara Voss' + heuristic 'Mara' → single outcome from the AI path", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Mara Voss", note: "smuggler" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-24",
        title: "Ch",
        bodyPlain: "The boat left with Mara at dawn. The guards followed Mara home.",
        manual: true,
      });
      expect(r.addedCharacters).toBe(1);
      expect(names()).toEqual(["Mara Voss"]);
      expect(bibleStore.state.data.characters[0]?.personality).toBe("smuggler");
      expect(r.reviewItems).toHaveLength(0);
    });

    it("probe: 'Will Turner' / 'May Parker' stay whole (offline and with AI)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const prose =
        "She sailed with Will Turner at dawn. The crew feared Will Turner. " +
        "Everyone loved Will Turner. She met May Parker twice; she hugged May Parker.";
      const off = await runChapterBibleSync({
        documentId: "doc-25",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(off.addedCharacters).toBe(2);
      expect(names().sort()).toEqual(["May Parker", "Will Turner"]);
      expect(names()).not.toContain("Turner");
      expect(names()).not.toContain("Parker");

      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      syncState.reviewQueue = [];
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Will Turner" },
      ]);
      const on = await runChapterBibleSync({
        documentId: "doc-25",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(on.addedCharacters).toBe(1);
      expect(names()).toEqual(["Will Turner"]);
      // May Parker: heuristic-only while the AI answered → review, not a card.
      expect(on.reviewItems).toHaveLength(1);
      expect(on.reviewItems[0]?.title).toMatch(/May Parker.*not confirmed by AI/);
    });

    it("probe: Mrs / Prof / Sgt never become cards alone; the card keeps the title as written", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-26",
        title: "Ch",
        bodyPlain:
          "She waved at Mrs. Hale by the gate. Later she thanked Mrs. Hale. She asked Mrs Hale again. " +
          "Prof. Lind nodded at Sgt. Rook. Mr. Pym smiled. Dr. Oyelaran frowned.",
        manual: true,
      });
      const all = names();
      for (const bad of ["Mrs", "Mr", "Prof", "Sgt", "Dr", "Ms"]) {
        expect(all).not.toContain(bad);
      }
      expect(all).toEqual(["Mrs. Hale"]);
      // The name already carries the title: no "Addressed as" note.
      expect(bibleStore.state.data.characters[0]?.personality).toBe("");
      const titles = r.reviewItems.map((i) => i.title).join(" | ");
      expect(titles).not.toMatch(/"(Mrs|Prof|Sgt|Mr|Dr)"/);
      // Single-mention surnames after an honorific are weak → review.
      expect(titles).toMatch(/Lind/);
      expect(titles).toMatch(/Rook/);
    });

    it("probe: Christmas / French / Easter Sunday are never auto-created", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const prose =
        "They spent Christmas at home. After Christmas she spoke French. " +
        "He taught me French and some German. We met on Christmas Eve and Easter Sunday.";
      const off = await runChapterBibleSync({
        documentId: "doc-27",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(off.addedCharacters + off.addedLocations).toBe(0);
      expect(off.reviewItems).toHaveLength(0);

      aiReturns([]);
      const on = await runChapterBibleSync({
        documentId: "doc-27",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(on.addedCharacters + on.addedLocations).toBe(0);
      expect(on.reviewItems).toHaveLength(0);
      expect(names()).toEqual([]);
    });

    it("probe: AI online with zero actions → heuristic names go to review, never auto-create", async () => {
      bibleStore.state = makeBibleState(castBible(), "p1");
      aiReturns([]);
      const r = await runChapterBibleSync({
        documentId: "doc-28",
        title: "Ch",
        bodyPlain: OPENING + CAST_PROSE + TOBIAS,
        manual: true,
      });
      expect(r.addedCharacters + r.addedLocations).toBe(0);
      expect(names()).not.toContain("Tobias");
      expect(r.reviewItems).toHaveLength(1);
      expect(r.reviewItems[0]?.title).toMatch(/Tobias.*not confirmed by AI/);
    });

    it("AI failure / garbage reply counts as offline (heuristic auto-create allowed)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      vi.mocked(canUseAi).mockReturnValue(true);
      vi.mocked(callAI).mockResolvedValue({ kind: "text", text: "sorry, no JSON" });
      const r = await runChapterBibleSync({
        documentId: "doc-29",
        title: "Ch",
        bodyPlain: TOBIAS,
        manual: true,
      });
      expect(r.addedCharacters).toBe(1);
      expect(names()).toEqual(["Tobias"]);

      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      vi.mocked(callAI).mockRejectedValue(new Error("offline"));
      const r2 = await runChapterBibleSync({
        documentId: "doc-29",
        title: "Ch",
        bodyPlain: TOBIAS,
        manual: true,
      });
      expect(r2.addedCharacters).toBe(1);
    });

    it("AI agreeing with a heuristic name corroborates it (auto-create)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Tobias", note: "ferryman" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-29",
        title: "Ch",
        bodyPlain: TOBIAS,
        manual: true,
      });
      expect(r.addedCharacters).toBe(1);
      expect(r.reviewItems).toHaveLength(0);
      expect(bibleStore.state.data.characters[0]?.personality).toBe("ferryman");
    });

    it("caps auto-creates (6) and review items (8) separately, after the gate", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const strong = ["Abel", "Brom", "Cato", "Dara", "Egan", "Fenn", "Gorm", "Hux", "Ivor", "Jory"];
      const weak = ["Kip", "Lorn", "Mott", "Nils", "Orla", "Prue", "Quill", "Rusk", "Sten", "Tull"];
      const prose =
        strong.map((n) => `She met ${n} there and later thanked ${n} twice.`).join(" ") +
        " " +
        weak.map((n) => `She waved at ${n}.`).join(" ");
      const r = await runChapterBibleSync({
        documentId: "doc-30",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(r.addedCharacters).toBe(6);
      expect(names()).toEqual(strong.slice(0, 6));
      expect(r.reviewItems).toHaveLength(8);
      // Over-cap strong names are demoted to review first (more evidence).
      const titles = r.reviewItems.map((i) => i.title).join(" | ");
      for (const n of strong.slice(6)) expect(titles).toContain(n);
    });

    it("ambiguous names reserve their tokens: AI 'Tobias Crane' vs ambiguous 'Tobias' → review (N2-M1)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Protagonist", name: "Tobias" },
        { type: "create", entity: "character", role: "Supporting", name: "Tobias Crane" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-30",
        title: "Ch",
        bodyPlain: TOBIAS,
        manual: true,
      });
      expect(r.addedCharacters).toBe(0);
      expect(names()).toEqual([]);
      const titles = r.reviewItems.map((i) => i.title);
      expect(titles.some((t) => /role unclear/.test(t))).toBe(true);
      expect(titles.some((t) => /Tobias Crane/.test(t))).toBe(true);
    });

    it("strips an AI appositive into the note: 'Mara Voss, the scout' (N2-M3)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Mara Voss, the scout" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-30",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: true,
      });
      expect(r.addedCharacters).toBe(1);
      expect(bibleStore.state.data.characters[0]).toMatchObject({
        name: "Mara Voss",
        personality: "the scout",
      });
    });

    it("dismissed review items are not re-queued on re-sync (N2-M4)", async () => {
      const body = "Brin ran. Brin laughed. She waved at Tamsin.";
      const first = await runChapterBibleSync({
        documentId: "doc-14",
        title: "Ch",
        bodyPlain: body,
        manual: true,
      });
      expect(first.reviewItems).toHaveLength(2);
      const brin = syncState.reviewQueue.find((i) => /Brin/.test(i.title))!;
      syncState.dismiss(brin.id);
      syncState.reviewQueue = [];
      const second = await runChapterBibleSync({
        documentId: "doc-14",
        title: "Ch",
        bodyPlain: body,
        manual: true,
      });
      expect(second.reviewItems.map((i) => i.title).join(" | ")).not.toMatch(/Brin/);
      expect(second.reviewItems).toHaveLength(1);
      expect(second.reviewItems[0]?.projectId).toBe("p1");
    });
  });
  describe("round 4 (N3-M5 toast counts)", () => {
    it("toast 'need review' counts only items the queue actually added", async () => {
      aiReturns([
        { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
        { type: "update", entity: "character", id: "C1", patch: { voice: "low" } },
      ]);
      const first = await runChapterBibleSync({
        documentId: "doc-11",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: true,
      });
      expect(first.reviewQueued).toBe(2);
      expect(toast).toHaveBeenLastCalledWith("Added 0 · 2 need review.");
      aiReturns([
        { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
        { type: "update", entity: "character", id: "C1", patch: { appearance: "limp" } },
      ]);
      const second = await runChapterBibleSync({
        documentId: "doc-11",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: true,
      });
      // "scar" is already queued; "limp" is a new value (N3-M1) → 1 added.
      expect(second.reviewQueued).toBe(1);
      expect(toast).toHaveBeenLastCalledWith("Added 0 · 1 need review.");
      expect(syncState.reviewQueue).toHaveLength(3);
    });
  });

  describe("round 4 (N3-I1 no person-into-place folding)", () => {
    const names = () => bibleStore.state.data.characters.map((c) => c.name);
    const locs = () => bibleStore.state.data.world.locations.map((l) => l.name);
    const VICTORIA =
      "Victoria was late. He waited for Victoria and then for Victoria again, then walked to Victoria Station.";

    it("offline: Tobias ×2 + 'at Tobias Mill' → Tobias character, Tobias Mill location review", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-1",
        title: "Ch",
        bodyPlain: "She met Tobias near the mill. She hugged Tobias at Tobias Mill.",
        manual: true,
      });
      expect(names()).toEqual(["Tobias"]);
      expect(locs()).toEqual([]);
      expect(r.reviewItems).toHaveLength(1);
      expect(r.reviewItems[0]?.payload).toMatchObject({
        type: "ambiguous",
        candidate: { type: "create", entity: "location", name: "Tobias Mill" },
      });
    });

    it.each([
      ["Fort Aldric", "Aldric drew his sword. The men followed Aldric home and cheered Aldric. They rode toward Fort Aldric.", "Aldric"],
      ["Lake Anna", "She swam with Anna and laughed with Anna near Lake Anna.", "Anna"],
      ["Victoria Station", VICTORIA, "Victoria"],
    ])("offline sanity: %s is a location review, the person is a character", async (place, prose, person) => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-2",
        title: "Ch",
        bodyPlain: prose,
        manual: true,
      });
      expect(names()).toEqual([person]);
      expect(names()).not.toContain(place);
      expect(r.reviewItems.map((i) => i.payload)).toEqual([
        expect.objectContaining({
          candidate: expect.objectContaining({ entity: "location", name: place }),
        }),
      ]);
    });

    it("AI online: 'Victoria' Supporting + 'Victoria Station' location → both created", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Victoria" },
        { type: "create", entity: "location", name: "Victoria Station" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-3",
        title: "Ch",
        bodyPlain: VICTORIA,
        manual: true,
      });
      expect(names()).toEqual(["Victoria"]);
      expect(locs()).toEqual(["Victoria Station"]);
      expect(r.reviewItems).toHaveLength(0);
    });

    it("AI online proposing only 'Victoria' → Victoria created; heuristic place held as location review", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Victoria" },
      ]);
      const r = await runChapterBibleSync({
        documentId: "doc-3",
        title: "Ch",
        bodyPlain: VICTORIA,
        manual: true,
      });
      expect(names()).toEqual(["Victoria"]);
      expect(locs()).toEqual([]);
      expect(r.reviewItems).toHaveLength(1);
      expect(r.reviewItems[0]?.title).toMatch(/Location guessed/);
    });

    it("AI location 'Tobias Mill' + heuristic Tobias: no fold across kinds, Tobias held (not confirmed)", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([{ type: "create", entity: "location", name: "Tobias Mill" }]);
      const r = await runChapterBibleSync({
        documentId: "doc-4",
        title: "Ch",
        bodyPlain: "She met Tobias near the mill. She hugged Tobias at Tobias Mill.",
        manual: true,
      });
      expect(locs()).toEqual(["Tobias Mill"]);
      expect(names()).toEqual([]);
      expect(r.reviewItems.map((i) => i.title).join(" | ")).toMatch(/Tobias.*not confirmed by AI/);
    });
  });

  describe("follow-ups (N4-M3, titles, common-word names)", () => {
    it("N4-M3: reviewItems lists only the items the queue accepted (after dedupe)", async () => {
      aiReturns([
        { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
      ]);
      const first = await runChapterBibleSync({
        documentId: "doc-12",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: false,
      });
      expect(first.reviewItems).toHaveLength(1);
      aiReturns([
        { type: "update", entity: "character", id: "C1", patch: { appearance: "scar" } },
        { type: "update", entity: "character", id: "C1", patch: { appearance: "limp" } },
      ]);
      const second = await runChapterBibleSync({
        documentId: "doc-12",
        title: "Ch",
        bodyPlain: "quiet chapter.",
        manual: false,
      });
      expect(second.reviewQueued).toBe(1);
      expect(second.reviewItems).toHaveLength(second.reviewQueued);
      expect(JSON.stringify(second.reviewItems)).toContain("limp");
    });

    it("AI 'Mrs. Hale' / 'Captain Reyes' keep the title in the card name", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([
        { type: "create", entity: "character", role: "Supporting", name: "Mrs. Hale" },
        { type: "create", entity: "character", role: "Supporting", name: "Captain Reyes", note: "pilot" },
      ]);
      await runChapterBibleSync({
        documentId: "doc-13",
        title: "Ch",
        bodyPlain: "Mrs. Hale waved. Captain Reyes flew.",
        manual: false,
      });
      const cards = bibleStore.state.data.characters.map((c) => [c.name, c.personality]);
      expect(cards).toEqual([
        ["Mrs. Hale", ""],
        ["Captain Reyes", "pilot"],
      ]);
    });

    it("AI common-word name 'Will' is created when the prose says 'said Will', else reviewed", async () => {
      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      aiReturns([{ type: "create", entity: "character", role: "Supporting", name: "Will" }]);
      await runChapterBibleSync({
        documentId: "doc-14",
        title: "Ch",
        bodyPlain: "The storm broke. \"Go,\" said Will, and Will's horse bolted.",
        manual: false,
      });
      expect(bibleStore.state.data.characters.map((c) => c.name)).toEqual(["Will"]);

      bibleStore.state = makeBibleState(emptyStoryBibleData(), "p1");
      syncState.reviewQueue = [];
      aiReturns([{ type: "create", entity: "character", role: "Supporting", name: "Will" }]);
      const r = await runChapterBibleSync({
        documentId: "doc-15",
        title: "Ch",
        bodyPlain: "Will you come? It will rain.",
        manual: false,
      });
      expect(bibleStore.state.data.characters).toEqual([]);
      expect(r.reviewItems.map((i) => i.title).join(" ")).toMatch(/Will/);
    });
  });
  describe("bible off vs quiet sync (live test: Lanterns of Port Ashen)", () => {
    function withGuild() {
      const d = seedBible();
      d.characters.push(newEmptyCharacter({ id: "c-guild", name: "Old Guild", role: "Supporting" }));
      return d;
    }

    it("never writes into another project's Bible while the new one is still loading", async () => {
      vi.mocked(canUseAi).mockReturnValue(true);
      // The Bible store still holds project p1 (on); project p2 is active.
      (projectState as { activeProjectId?: string }).activeProjectId = "p2";
      try {
        const before = bibleStore.state.data;
        const r = await runChapterBibleSync({
          documentId: "doc-21",
          title: "Ch",
          bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
          manual: false,
        });
        expect(r.addedCharacters + r.addedLocations + r.reviewQueued).toBe(0);
        expect(bibleStore.state.data).toBe(before);
        expect(callAI).not.toHaveBeenCalled();
      } finally {
        delete (projectState as { activeProjectId?: string }).activeProjectId;
      }
    });

    it("off: manual run explains that chapter updates won't change the Bible", async () => {
      bibleStore.state = { ...bibleStore.state, enabled: false };
      await runChapterBibleSync({
        documentId: "doc-22",
        title: "Ch",
        bodyPlain: "Mara met Pip at dawn and later thanked Pip.",
        manual: true,
      });
      expect(toast).toHaveBeenCalledWith(
        expect.stringMatching(/Story Bible is off for this project.*won.t change it/),
      );
    });

    it("queues (never applies) a move-to-Factions review for a group-named Character card", async () => {
      bibleStore.state = makeBibleState(withGuild(), "p1");
      const r = await runChapterBibleSync({
        documentId: "doc-23",
        title: "Ch",
        bodyPlain: "The tide turned late.",
        manual: false,
      });
      expect(bibleStore.state.data.characters.some((c) => c.name === "Old Guild")).toBe(true);
      const titles = syncState.reviewQueue.map((i) => i.title);
      expect(titles).toContain("Old Guild looks like a group — move to Factions?");
      expect(r.reviewQueued).toBeGreaterThanOrEqual(1);
    });

    it("a move-to-World review dismissed before the Factions tab stays dismissed", async () => {
      bibleStore.state = makeBibleState(withGuild(), "p1");
      syncState.dismissed.add("world|old guild|move-to-faction");
      await runChapterBibleSync({
        documentId: "doc-24",
        title: "Ch",
        bodyPlain: "The tide turned late.",
        manual: false,
      });
      expect(syncState.reviewQueue.some((i) => /looks like a group/.test(i.title))).toBe(false);
    });

    it("off: no move-to-Factions review either", async () => {
      bibleStore.state = { ...makeBibleState(withGuild(), "p1"), enabled: false };
      await runChapterBibleSync({
        documentId: "doc-25",
        title: "Ch",
        bodyPlain: "The tide turned late.",
        manual: false,
      });
      expect(syncState.reviewQueue).toEqual([]);
    });
  });
});
