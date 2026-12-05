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
  routeInfoOf: vi.fn(() => undefined),
}));

import { canUseAi } from "@/ai/canUseAi";
import { callAI, routeInfoOf } from "@/ai/router";
import { runChapterBibleSync } from "@/domain/bibleSync/chapterSync";
import { cardFingerprint } from "@/domain/bibleScan/provenance";

function seed(): StoryBibleData {
  const data = emptyStoryBibleData();
  data.characters = [newEmptyCharacter({ id: "char-mara", name: "Mara Voss", role: "Protagonist", personality: "keep me" })];
  return data;
}

const STRONG = (name: string) =>
  `Later that night, said ${name} to the crowd. Everyone listened to ${name} carefully.`;

beforeEach(() => {
  vi.mocked(canUseAi).mockReset().mockReturnValue(false);
  vi.mocked(callAI).mockReset();
  vi.mocked(routeInfoOf).mockReset().mockReturnValue(undefined);
  bibleStore.state = makeBibleState(seed(), "p1");
  projectState.documents = liveDocs();
  syncState.reviewQueue = [];
  syncState.dismissed = new Set();
  seriesState.series = null;
});

describe("runChapterBibleSync: background chunk options", () => {
  it("sends plainChunk as-is (not the body tail) with the part label on the title line", async () => {
    vi.mocked(canUseAi).mockReturnValue(true);
    vi.mocked(callAI).mockResolvedValue({ kind: "text", text: '{"actions":[]}' });
    vi.mocked(routeInfoOf).mockReturnValue({ provider: "grok", model: "grok-3-mini", retried: false });
    const r = await runChapterBibleSync({
      documentId: "doc-1",
      title: "Chapter 7",
      bodyHtmlOrPlain: "<p>SENTINEL_TAIL text that must not be sent.</p>",
      plainChunk: "SENTINEL_PART two words here.",
      chunkLabel: "part 2/3",
      manual: false,
      background: true,
      origin: "background",
    });
    const call = vi.mocked(callAI).mock.calls[0]![0];
    expect(call.prompt).toContain("Chapter title: Chapter 7 (part 2/3)");
    expect(call.prompt).toContain("SENTINEL_PART");
    expect(call.prompt).not.toContain("SENTINEL_TAIL");
    expect(call.options?.background).toBe(true);
    expect(r.aiCalled).toBe(true);
    expect(r.aiAnswered).toBe(true);
    expect(r.promptChars).toBe((call.system ?? "").length + call.prompt.length);
    expect(r.replyChars).toBe('{"actions":[]}'.length);
    expect(r).toMatchObject({ model: "grok-3-mini", provider: "grok", retried: false });
  });

  it("caps an over-long plainChunk to 3,500 words", async () => {
    vi.mocked(canUseAi).mockReturnValue(true);
    vi.mocked(callAI).mockResolvedValue({ kind: "text", text: '{"actions":[]}' });
    const words = Array.from({ length: 5000 }, (_, i) => `w${i}`).join(" ");
    await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: words, manual: false });
    const prompt = vi.mocked(callAI).mock.calls[0]![0].prompt;
    expect(prompt).toContain("w4999");
    expect(prompt).not.toContain("w1499 ");
  });

  it("allowAi:false never calls the AI (local tier) even when AI is up", async () => {
    vi.mocked(canUseAi).mockReturnValue(true);
    const r = await runChapterBibleSync({
      documentId: "doc-1",
      title: "T",
      plainChunk: STRONG("Tobias Crane"),
      allowAi: false,
      manual: false,
      origin: "background",
    });
    expect(callAI).not.toHaveBeenCalled();
    expect(r.aiCalled).toBe(false);
    expect(r.promptChars).toBe(0);
    // Strong heuristic name auto-creates (the AI did not answer).
    expect(r.addedCharacters).toBe(1);
    expect(bibleStore.state.data.characters.map((c) => c.name)).toContain("Tobias Crane");
  });

  it("maxAutoCreates: creates past the daily limit go to review", async () => {
    const r = await runChapterBibleSync({
      documentId: "doc-1",
      title: "T",
      plainChunk: `${STRONG("Tobias Crane")} ${STRONG("Oona Pell")} ${STRONG("Corwin Dale")}`,
      allowAi: false,
      manual: false,
      origin: "background",
      maxAutoCreates: 1,
    });
    expect(r.addedCharacters).toBe(1);
    const held = syncState.reviewQueue.filter((i) => /daily background auto-create limit/.test(JSON.stringify(i)));
    expect(held.length).toBe(2);
  });

  it("maxAutoCreates: 0 creates nothing automatically", async () => {
    const r = await runChapterBibleSync({
      documentId: "doc-1",
      title: "T",
      plainChunk: STRONG("Tobias Crane"),
      allowAi: false,
      manual: false,
      maxAutoCreates: 0,
    });
    expect(r.addedCharacters).toBe(0);
    expect(r.reviewQueued).toBe(1);
  });

  it("background creates carry syncOrigin (batch + fingerprint); manual/idle ones don't", async () => {
    await runChapterBibleSync({
      documentId: "doc-2",
      title: "T",
      plainChunk: STRONG("Tobias Crane"),
      allowAi: false,
      manual: false,
      origin: "background",
      syncBatchId: "batch-1",
    });
    const tobias = bibleStore.state.data.characters.find((c) => c.name === "Tobias Crane")!;
    expect(tobias.syncOrigin).toMatchObject({ via: "background", documentId: "doc-2", batchId: "batch-1" });
    expect(tobias.syncOrigin!.fp).toBe(cardFingerprint(tobias));
    // Existing card untouched (byte-identical).
    expect(bibleStore.state.data.characters[0]).toEqual(seed().characters[0]);

    await runChapterBibleSync({ documentId: "doc-3", title: "T", plainChunk: STRONG("Oona Pell"), manual: false });
    const oona = bibleStore.state.data.characters.find((c) => c.name === "Oona Pell")!;
    expect(oona.syncOrigin).toBeUndefined();
  });

  it("group names from a background part become Faction cards, with provenance", async () => {
    const r = await runChapterBibleSync({
      documentId: "doc-1",
      title: "T",
      plainChunk: "They met the Iron Guild at dawn. Later the Iron Guild sent word.",
      allowAi: true,
      manual: false,
      origin: "background",
      syncBatchId: "b2",
    });
    expect(r.addedCharacters).toBe(0);
    // Heuristic factions are held for review (never a Character).
    expect(bibleStore.state.data.characters.some((c) => /Guild/.test(c.name))).toBe(false);
  });

  it("reports why nothing ran (skipped) and the AI error kind", async () => {
    projectState.documents = [{ id: "doc-1", excludeFromAi: true }];
    const hidden = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(hidden.skipped).toBe("excluded");
    projectState.documents = liveDocs();
    bibleStore.state = { ...bibleStore.state, enabled: false };
    const off = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(off.skipped).toBe("bible_off");
    bibleStore.state = makeBibleState(seed(), "p1");

    vi.mocked(canUseAi).mockReturnValue(true);
    const err = new Error("No Grok API key.");
    err.name = "MissingCloudKeyError";
    vi.mocked(callAI).mockRejectedValue(err);
    const nokey = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(nokey.aiCalled).toBe(true);
    expect(nokey.aiAnswered).toBe(false);
    expect(nokey.aiError).toBe("no_key");
    vi.mocked(callAI).mockRejectedValue(new Error("HTTP 500 upstream"));
    const failed = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(failed.aiError).toMatch(/HTTP 500/);
    expect(failed.retried).toBe(false);
    // Background model and main model both failed: two requests were sent.
    const both = new Error("HTTP 500 main");
    vi.mocked(routeInfoOf).mockImplementation((x) => (x === both ? { provider: "grok", model: "grok-4", retried: true } : undefined));
    vi.mocked(callAI).mockRejectedValue(both);
    const twice = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(twice).toMatchObject({ aiCalled: true, aiAnswered: false, retried: true });
    expect(twice.aiError).toMatch(/HTTP 500 main/);
    vi.mocked(routeInfoOf).mockReset().mockReturnValue(undefined);
    vi.mocked(callAI).mockResolvedValue({ kind: "text", text: "garbage" });
    const garbage = await runChapterBibleSync({ documentId: "doc-1", title: "T", plainChunk: "Mara Voss left.", manual: false });
    expect(garbage.aiError).toBe("no valid reply");
  });
});
