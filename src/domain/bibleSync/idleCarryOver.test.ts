/** @vitest-environment happy-dom */
/**
 * Live-pass r2 item 1: a pending quiet (idle) chapter update must survive a
 * chapter switch. It stays queued for the chapter it was for (that chapter's
 * saved text), keeps the min-gap / hidden-from-AI rules, is deduped per
 * chapter, and is cancelled if the chapter is deleted or hidden from AI.
 */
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
  __resetIdleBibleSyncForTests,
  carriedIdleSyncDocIds,
  createIdleBibleSyncScheduler,
  runChapterBibleSyncSingleFlight,
} from "@/domain/bibleSync/idleChapterSync";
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

const D1_SAVED = "<p>Mara met Tobias at the Old Guild. Iven waved at Iven.</p>";
const D2_SAVED = "<p>Chapter two opens at dawn. Serel met Serel at the quay.</p>";

function doc(id: string, body: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    projectId: "p1",
    title: `Chapter ${id}`,
    kind: "document",
    body,
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    ...extra,
  };
}

/** Editor-style getter: reads the store body for the doc it is asked about. */
const storeBody = (docId: string) =>
  useProjectStore.getState().documents.find((d) => d.id === docId)?.body ?? "";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: 1_000_000 });
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(ANSWERED);
  useSettingsStore.setState({ quietBibleUpdates: true });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [doc("d1", D1_SAVED), doc("d2", D2_SAVED)] as never,
  });
  useBibleStore.setState({ projectId: "p1", enabled: true });
});

afterEach(() => {
  __resetIdleBibleSyncForTests();
  vi.useRealTimers();
});

/** Manual "Update bible from this chapter" on d1 → starts the 10-min gap. */
async function manualUpdate(body = "<p>Mara met Tobias.</p>") {
  const out = await runChapterBibleSyncSingleFlight({
    documentId: "d1",
    title: "Chapter d1",
    bodyHtmlOrPlain: body,
    manual: true,
  });
  expect(out.status).toBe("synced");
  expect(runMock).toHaveBeenCalledTimes(1);
}

/** Editor for d1: edit, wait out the debounce → deferred by the min gap. */
async function editD1UntilDeferred() {
  const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
  s.noteEdit("d1");
  await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
  expect(runMock).toHaveBeenCalledTimes(1); // deferred, no call yet
  return s;
}

const REMAINING_GAP = IDLE_MIN_AI_INTERVAL_MS - IDLE_BIBLE_SYNC_MS;

describe("idle Bible update carries across a chapter switch", () => {
  it("live repro: manual update → deferred idle → switch → quiet update still runs for d1", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    // Switch to Chapter 2: the d1 editor unmounts, d2 mounts.
    s1.dispose();
    const s2 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
    await vi.advanceTimersByTimeAsync(REMAINING_GAP - 1);
    expect(runMock).toHaveBeenCalledTimes(1); // min gap still respected
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(2);
    const call = runMock.mock.calls[1][0];
    expect(call.documentId).toBe("d1");
    expect(call.manual).toBe(false);
    expect(call.background).toBe(true);
    // Uses d1's saved text, not the chapter now open.
    expect(call.bodyHtmlOrPlain).toBe(D1_SAVED);
    expect(carriedIdleSyncDocIds()).toEqual([]);
    s2.dispose();
  });

  it("a pending debounce (not yet fired) carries with its remaining time", async () => {
    const s1 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(10_000);
    s1.dispose();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS - 10_000 - 1);
    expect(runMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].documentId).toBe("d1");
    expect(runMock.mock.calls[0][0].bodyHtmlOrPlain).toBe(D1_SAVED);
  });

  it("an in-flight idle run is not aborted by a switch and completes for its chapter", async () => {
    const d = deferred<typeof ANSWERED>();
    runMock.mockReturnValueOnce(d.promise);
    const s1 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const signal: AbortSignal = runMock.mock.calls[0][0].signal;
    s1.dispose();
    expect(signal.aborted).toBe(false);
    d.resolve(ANSWERED);
    await vi.advanceTimersByTimeAsync(0);
    expect(carriedIdleSyncDocIds()).toEqual([]);
    // No duplicate follow-up call once it completed.
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("dedupes per chapter: switching away twice queues d1 once", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    s1.dispose();
    // Back to d1, more edits, deferred again, switch away again.
    const s1b = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1b.noteEdit("d1");
    expect(carriedIdleSyncDocIds()).toEqual([]); // the live editor owns it again
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    s1b.dispose();
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 3);
    expect(runMock).toHaveBeenCalledTimes(2); // manual + exactly one quiet run
  });

  it("is cancelled when the chapter is deleted", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    s1.dispose();
    useProjectStore.setState({
      documents: [
        doc("d1", D1_SAVED, { deletedAt: "2026-09-24T00:00:00Z" }),
        doc("d2", D2_SAVED),
      ] as never,
    });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("is cancelled when the chapter is removed from the list", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    s1.dispose();
    useProjectStore.setState({ documents: [doc("d2", D2_SAVED)] as never });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("is cancelled when the chapter is hidden from AI (and stays cancelled if unhidden)", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    s1.dispose();
    useProjectStore.setState({
      documents: [doc("d1", D1_SAVED, { excludeFromAi: true }), doc("d2", D2_SAVED)] as never,
    });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    useProjectStore.setState({
      documents: [doc("d1", D1_SAVED), doc("d2", D2_SAVED)] as never,
    });
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("hiding the chapter aborts a carried in-flight run", async () => {
    const d = deferred<typeof ANSWERED>();
    runMock.mockReturnValueOnce(d.promise);
    const s1 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const signal: AbortSignal = runMock.mock.calls[0][0].signal;
    s1.dispose();
    useProjectStore.setState({
      documents: [doc("d1", D1_SAVED, { excludeFromAi: true }), doc("d2", D2_SAVED)] as never,
    });
    expect(signal.aborted).toBe(true);
    d.resolve(ANSWERED);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("is cancelled when the project closes or switches", async () => {
    await manualUpdate();
    const s1 = await editD1UntilDeferred();
    s1.dispose();
    useProjectStore.setState({ activeProjectId: "p2", documents: [] as never });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("still skips (no AI) when the carried chapter's saved text is unchanged since the last sync", async () => {
    // First idle sync of d1's saved text.
    const s0 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s0.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    // A type+undo edit, then switch: the carried run hash-skips.
    s0.noteEdit("d1");
    s0.dispose();
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(carriedIdleSyncDocIds()).toEqual([]);
  });

  it("respects the quiet-updates toggle at fire time", async () => {
    const s1 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1.noteEdit("d1");
    s1.dispose();
    useSettingsStore.setState({ quietBibleUpdates: false });
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).not.toHaveBeenCalled();
  });

  it("a carried d1 update and the live d2 editor run independently", async () => {
    const s1 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s1.noteEdit("d1");
    s1.dispose();
    const s2 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s2.noteEdit("d2");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const ids = runMock.mock.calls.map((c) => c[0].documentId).sort();
    expect(ids).toEqual(["d1", "d2"]);
    const d2call = runMock.mock.calls.find((c) => c[0].documentId === "d2")![0];
    expect(d2call.bodyHtmlOrPlain).toBe(D2_SAVED);
    s2.dispose();
  });
});
