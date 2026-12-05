/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
vi.mock("@/domain/bibleSync/chapterSync", () => ({
  runChapterBibleSync: (...args: unknown[]) => runMock(...args),
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));
vi.mock("@/stores/toastStore", () => ({ toast: vi.fn() }));

import {
  IDLE_BIBLE_SYNC_MS,
  IDLE_MIN_AI_INTERVAL_MS,
  __forgetIdleSyncMemoryForTests,
  __resetIdleBibleSyncForTests,
  createIdleBibleSyncScheduler,
  getLastSyncHash,
  idleSyncDeferMs,
  runChapterBibleSyncSingleFlight,
  runIdleChapterSync,
} from "@/domain/bibleSync/idleChapterSync";
import { chapterSyncHash } from "@/domain/bibleSync/chapterSyncText";
import {
  IDLE_SYNC_MAX_BYTES,
  IDLE_SYNC_MAX_DOCS,
  IDLE_SYNC_STORAGE_KEY,
  forgetIdleProjectDocs,
  loadIdleDocState,
  saveIdleDocState,
} from "@/domain/bibleSync/idleSyncPersist";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

const ANSWERED = {
  addedCharacters: 0,
  addedLocations: 0,
  reviewQueued: 0,
  reviewItems: [],
  aiCalled: true,
  aiAnswered: true,
};

function doc(id: string) {
  return {
    id,
    projectId: "p1",
    title: `Chapter ${id}`,
    kind: "document",
    body: "",
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
  };
}

const words = (n: number, w = "river") => Array.from({ length: n }, () => w).join(" ");

beforeEach(() => {
  localStorage.clear();
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(ANSWERED);
  useSettingsStore.setState({ quietBibleUpdates: true });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [doc("d1"), doc("d2")] as never,
  });
  useBibleStore.setState({ projectId: "p1", enabled: true });
});

afterEach(() => {
  vi.useRealTimers();
});

const idle = (body: string, docId = "d1") =>
  runIdleChapterSync({
    documentId: docId,
    getBodyHtml: () => body,
    signal: new AbortController().signal,
  });

describe("idle sync persistence across restarts (item 5)", () => {
  it("an unchanged chapter is not re-synced after a restart", async () => {
    const body = `<p>Mara met Tobias. ${words(20)}</p>`;
    expect(await idle(body)).toBe("synced");
    __forgetIdleSyncMemoryForTests();
    expect(getLastSyncHash("d1")).toBe(chapterSyncHash(body));
    expect(await idle(body)).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("the gate snapshot survives a restart (small edit → skipped)", async () => {
    // No names at all, so only the word-change rule decides.
    const body = `<p>${words(200)}</p>`;
    expect(await idle(body)).toBe("synced");
    __forgetIdleSyncMemoryForTests();
    vi.useFakeTimers({ now: Date.now() + IDLE_MIN_AI_INTERVAL_MS + 1 });
    expect(await idle(`<p>${words(210)}</p>`)).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(await idle(`<p>${words(200)} ${words(160, "stone")}</p>`)).toBe("synced");
  });

  it("records the hash only when the AI actually answered (task-7 M2)", async () => {
    runMock.mockResolvedValueOnce({ ...ANSWERED, aiAnswered: false });
    await idle("<p>Mara met Tobias.</p>");
    expect(getLastSyncHash("d1")).toBeNull();
    expect(loadIdleDocState("d1")?.hash).toBeUndefined();
  });

  it("keeps at most IDLE_SYNC_MAX_DOCS documents (LRU)", () => {
    vi.useFakeTimers({ now: 1_000 });
    for (let i = 0; i <= IDLE_SYNC_MAX_DOCS; i++) {
      vi.setSystemTime(1_000 + i);
      saveIdleDocState(`doc${i}`, { hash: `h${i}` });
    }
    expect(loadIdleDocState("doc0")).toBeNull();
    expect(loadIdleDocState(`doc${IDLE_SYNC_MAX_DOCS}`)?.hash).toBe(`h${IDLE_SYNC_MAX_DOCS}`);
    const raw = JSON.parse(localStorage.getItem(IDLE_SYNC_STORAGE_KEY) ?? "{}");
    expect(Object.keys(raw.docs)).toHaveLength(IDLE_SYNC_MAX_DOCS);
  });

  it("survives corrupt storage", () => {
    localStorage.setItem(IDLE_SYNC_STORAGE_KEY, "{not json");
    expect(loadIdleDocState("d1")).toBeNull();
    saveIdleDocState("d1", { hash: "h" });
    expect(loadIdleDocState("d1")?.hash).toBe("h");
  });
});

describe("idle sync storage bounds (review I4)", () => {
  it("stores no manuscript words, only a hashed sketch", async () => {
    const body = `<p>Mara met Tobias by the whispering cataract. ${words(200)}</p>`;
    expect(await idle(body)).toBe("synced");
    const raw = localStorage.getItem(IDLE_SYNC_STORAGE_KEY) ?? "";
    expect(raw).not.toMatch(/river|tobias|cataract|whispering/i);
    expect(loadIdleDocState("d1")?.sketch).toBeTruthy();
  });

  it("drops the old v1 word map on the first write", () => {
    localStorage.setItem(
      "dreamcatcher.bibleSync.idle.v1",
      JSON.stringify({ v: 1, docs: { d1: { words: { river: 5 }, touchedAt: 1 } } }),
    );
    saveIdleDocState("d2", { hash: "h" });
    expect(localStorage.getItem("dreamcatcher.bibleSync.idle.v1")).toBeNull();
  });

  it("records the project and forgets a deleted project's docs", async () => {
    await idle(`<p>${words(20)}</p>`);
    saveIdleDocState("other", { hash: "h", projectId: "p2" });
    expect(loadIdleDocState("d1")?.projectId).toBe("p1");
    forgetIdleProjectDocs("p1");
    expect(loadIdleDocState("d1")).toBeNull();
    expect(loadIdleDocState("other")?.hash).toBe("h");
  });

  it("keeps the whole store under IDLE_SYNC_MAX_BYTES", () => {
    const big = "9,".repeat(4000);
    for (let i = 0; i < IDLE_SYNC_MAX_DOCS; i++) {
      saveIdleDocState(`doc${i}`, { hash: `h${i}`, sketch: big });
    }
    const raw = localStorage.getItem(IDLE_SYNC_STORAGE_KEY) ?? "";
    expect(raw.length).toBeLessThanOrEqual(IDLE_SYNC_MAX_BYTES);
    // Newest kept.
    expect(loadIdleDocState(`doc${IDLE_SYNC_MAX_DOCS - 1}`)?.hash).toBe(
      `h${IDLE_SYNC_MAX_DOCS - 1}`,
    );
  });

  it("the stored sketch still gates a restart: a big rewrite of equal length runs", async () => {
    const body = `<p>${words(200)}</p>`;
    expect(await idle(body)).toBe("synced");
    __forgetIdleSyncMemoryForTests();
    vi.useFakeTimers({ now: Date.now() + IDLE_MIN_AI_INTERVAL_MS + 1 });
    // Same word count, different words: bucket space still sees the change.
    expect(await idle(`<p>${words(200, "stone")}</p>`)).toBe("synced");
  });
});

describe("per-document minimum AI interval (item 5)", () => {
  it("defers a second idle AI call within 10 minutes; runs after", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    await idle("<p>Mara met Tobias.</p>");
    vi.setSystemTime(1_000_000 + 60_000);
    const changed = "<p>Mara met Tobias. Then Iven arrived. Iven waved at Iven.</p>";
    expect(await idle(changed)).toBe("deferred");
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(idleSyncDeferMs("d1")).toBe(IDLE_MIN_AI_INTERVAL_MS - 60_000);
    vi.setSystemTime(1_000_000 + IDLE_MIN_AI_INTERVAL_MS);
    expect(await idle(changed)).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("the interval is per document and survives a restart", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    await idle("<p>Mara met Tobias.</p>");
    __forgetIdleSyncMemoryForTests();
    expect(await idle("<p>Iven met Iven and Iven.</p>", "d2")).toBe("synced");
    expect(await idle("<p>Mara met Tobias and Iven. Iven left.</p>")).toBe("deferred");
  });

  it("a run where no AI call happened does not start the interval", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    runMock.mockResolvedValueOnce({ ...ANSWERED, aiCalled: false, aiAnswered: false });
    await idle("<p>Mara met Tobias.</p>");
    expect(idleSyncDeferMs("d1")).toBe(0);
  });

  it("a manual run ignores the interval but starts it for idle", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    await idle("<p>Mara met Tobias.</p>");
    const out = await runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: "<p>Mara met Tobias. Iven too.</p>",
      manual: true,
    });
    expect(out.status).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("idle runs ask for the background model", async () => {
    await idle("<p>Mara met Tobias.</p>");
    expect(runMock.mock.calls[0][0].background).toBe(true);
  });

  it("the scheduler re-arms a deferred run for the remaining time", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    let body = "<p>Mara met Tobias.</p>";
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    body = "<p>Mara met Tobias. Iven arrived. Iven waved at Iven.</p>";
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    const remaining = IDLE_MIN_AI_INTERVAL_MS - IDLE_BIBLE_SYNC_MS;
    await vi.advanceTimersByTimeAsync(remaining - 1);
    expect(runMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(2);
    s.dispose();
  });
});
