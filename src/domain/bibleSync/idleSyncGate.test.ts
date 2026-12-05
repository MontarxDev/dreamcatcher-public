/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
vi.mock("@/domain/bibleSync/chapterSync", () => ({
  runChapterBibleSync: (...args: unknown[]) => runMock(...args),
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { foldName } from "@/domain/bibleSync/names";
import {
  IDLE_BIBLE_SYNC_MS,
  __resetIdleBibleSyncForTests,
  createIdleBibleSyncScheduler,
  getLastSyncHash,
  runChapterBibleSyncSingleFlight,
  runIdleChapterSync,
} from "@/domain/bibleSync/idleChapterSync";
import {
  IDLE_MIN_CHANGED_WORDS,
  changedWordCount,
  wordMultiset,
} from "@/domain/bibleSync/idleSyncGate";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { useSettingsStore } from "@/stores/settingsStore";

const EMPTY = { addedCharacters: 0, addedLocations: 0, reviewQueued: 0, reviewItems: [], aiAnswered: true };

function doc(id: string) {
  return { id, projectId: "p1", title: `Chapter ${id}`, kind: "document", body: "", sortOrder: 0, createdAt: "", updatedAt: "" };
}

function filler(n: number, prefix = "word") {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

const BASE = `<p>Mara met Tobias at Ashfall. ${filler(200)}</p>`;

function bibleWith(names: string[], locations: string[] = []) {
  const data = emptyStoryBibleData();
  data.characters = names.map((name, i) => ({ id: `c${i}`, name, role: "Supporting" }) as never);
  data.world.locations = locations.map((name, i) => ({ id: `l${i}`, name, notes: "" }) as never);
  return data;
}

const sig = () => new AbortController().signal;

beforeEach(() => {
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(EMPTY);
  localStorage.clear();
  useBibleSyncStore.setState({ dismissedKeys: {}, reviewQueue: [] });
  useSettingsStore.setState({ quietBibleUpdates: true });
  useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: "d1", documents: [doc("d1")] as never });
  useBibleStore.setState({ projectId: "p1", enabled: true, data: bibleWith(["Mara", "Tobias"], ["Ashfall"]) });
});
afterEach(() => vi.useRealTimers());

describe("word multiset diff", () => {
  it("counts added and removed words (max of the two)", () => {
    const a = wordMultiset("the cat sat on the mat");
    expect(changedWordCount(a, wordMultiset("the cat sat on the mat"))).toBe(0);
    expect(changedWordCount(a, wordMultiset("the cat sat on the mat today again"))).toBe(2);
    expect(changedWordCount(a, wordMultiset("the dog sat on the rug"))).toBe(2);
    expect(changedWordCount(a, wordMultiset("the"))).toBe(5);
  });
});

describe("idle sync cost gate (I6)", () => {
  async function firstSync() {
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => BASE, signal: sig() })).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(1);
  }

  it("small edit with only known names: skip AI and record nothing new", async () => {
    await firstSync();
    const hash = getLastSyncHash("d1");
    const edited = BASE.replace("</p>", ` Mara sighed and Tobias laughed again softly.</p>`);
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => edited, signal: sig() })).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(getLastSyncHash("d1")).toBe(hash);
  });

  it(`>= ${IDLE_MIN_CHANGED_WORDS} words changed since the last synced tail: sync`, async () => {
    await firstSync();
    const edited = BASE.replace("</p>", ` ${filler(IDLE_MIN_CHANGED_WORDS, "new")}</p>`);
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => edited, signal: sig() })).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("a small edit introducing an unknown proper name: sync", async () => {
    await firstSync();
    const edited = BASE.replace("</p>", ` Later that night, Mara spoke with Kestrel Vane.</p>`);
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => edited, signal: sig() })).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("dismissed names don't count as new", async () => {
    await firstSync();
    localStorage.setItem(
      "dreamcatcher.bibleSync.dismissed.p1",
      JSON.stringify([`ambiguous|${foldName("Kestrel Vane")}|character:`]),
    );
    useBibleSyncStore.setState({ dismissedKeys: {} });
    const edited = BASE.replace("</p>", ` Later that night, Mara spoke with Kestrel Vane.</p>`);
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => edited, signal: sig() })).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("series Codex names count as known", async () => {
    await firstSync();
    vi.spyOn(useSeriesStore.getState(), "getSeriesForProject").mockReturnValue({
      id: "s1",
      injectCodex: false,
      codex: { characters: [{ id: "k1", name: "Kestrel Vane" }], world: { locations: [] } },
    } as never);
    const edited = BASE.replace("</p>", ` Later that night, Mara spoke with Kestrel Vane.</p>`);
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => edited, signal: sig() })).toBe("skipped");
    vi.restoreAllMocks();
  });

  it("the manual button bypasses the gate", async () => {
    await firstSync();
    const edited = BASE.replace("</p>", ` Mara sighed.</p>`);
    const out = await runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: edited,
      manual: true,
    });
    expect(out.status).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("a manual sync becomes the new baseline for the idle gate", async () => {
    const big = BASE.replace("</p>", ` ${filler(IDLE_MIN_CHANGED_WORDS, "new")}</p>`);
    await runChapterBibleSyncSingleFlight({ documentId: "d1", title: "Chapter d1", bodyHtmlOrPlain: big, manual: true });
    const small = big.replace("</p>", " Mara sighed.</p>");
    expect(await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => small, signal: sig() })).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("scheduler: first edit of a never-synced chapter sets the baseline, so a tiny known-name edit costs nothing", async () => {
    vi.useFakeTimers();
    let body = BASE;
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    body = BASE.replace("</p>", " Mara sighed.</p>");
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).not.toHaveBeenCalled();
    // …while a real burst of writing still syncs.
    body = BASE.replace("</p>", ` ${filler(IDLE_MIN_CHANGED_WORDS + 5, "new")}</p>`);
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    s.dispose();
  });
});
