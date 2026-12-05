/** @vitest-environment happy-dom */
/**
 * A pending quiet (idle) Bible update is written through to storage while it
 * is pending and forgotten when it ends, so a restart can resume it
 * (idleQuietResume.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
vi.mock("@/domain/bibleSync/chapterSync", () => ({
  runChapterBibleSync: (...args: unknown[]) => runMock(...args),
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));
vi.mock("@/stores/toastStore", () => ({ toast: vi.fn() }));

import { chapterSyncHash } from "@/domain/bibleSync/chapterSyncText";
import {
  IDLE_BIBLE_SYNC_MS,
  IDLE_MIN_AI_INTERVAL_MS,
  __resetIdleBibleSyncForTests,
  carriedIdleSyncDocIds,
  createIdleBibleSyncScheduler,
  runChapterBibleSyncSingleFlight,
} from "@/domain/bibleSync/idleChapterSync";
import { loadPendingQuiet } from "@/domain/bibleSync/idlePendingPersist";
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
const D1 = "<p>Mara met Tobias at the Old Guild. Iven waved at Iven.</p>";
const D2 = "<p>Chapter two opens at dawn. Serel met Serel at the quay.</p>";
const T0 = 1_000_000;

function doc(id: string, body: string, extra: Record<string, unknown> = {}) {
  return { id, projectId: "p1", title: `Chapter ${id}`, kind: "document", body, sortOrder: 0, createdAt: "", updatedAt: "", ...extra };
}
const storeBody = (docId: string) =>
  useProjectStore.getState().documents.find((d) => d.id === docId)?.body ?? "";

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: T0 });
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(ANSWERED);
  useSettingsStore.setState({ quietBibleUpdates: true });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [doc("d1", D1), doc("d2", D2)] as never,
  });
  useBibleStore.setState({ projectId: "p1", enabled: true, hydrated: true });
});
afterEach(() => {
  __resetIdleBibleSyncForTests();
  vi.useRealTimers();
});

async function manualUpdateD1() {
  await runChapterBibleSyncSingleFlight({ documentId: "d1", title: "Chapter d1", bodyHtmlOrPlain: "<p>Mara.</p>", manual: true });
}

describe("pending quiet update write-through", () => {
  it("an edit stores the pending update for its chapter and project", () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1", dueAt: T0 + IDLE_BIBLE_SYNC_MS });
    // Typing on doesn't rewrite storage on every keystroke (throttled) …
    vi.advanceTimersByTime(500);
    s.noteEdit("d1");
    expect(loadPendingQuiet().d1?.dueAt).toBe(T0 + IDLE_BIBLE_SYNC_MS);
    // … but a pause long enough to matter moves the stored due time.
    vi.advanceTimersByTime(5_000);
    s.noteEdit("d1");
    expect(loadPendingQuiet().d1?.dueAt).toBe(T0 + 5_500 + IDLE_BIBLE_SYNC_MS);
    s.dispose();
  });

  it("is forgotten once the quiet update ran", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(loadPendingQuiet()).toEqual({});
    s.dispose();
  });

  it("is forgotten when the quiet update is skipped (e.g. text unchanged since the last sync)", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    s.noteEdit("d1"); // type + undo
    expect(loadPendingQuiet().d1).toBeDefined();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(loadPendingQuiet()).toEqual({});
    s.dispose();
  });

  it("a deferred update (10-min AI gap) stays stored with its new due time", async () => {
    await manualUpdateD1();
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1); // deferred
    expect(loadPendingQuiet().d1?.dueAt).toBe(T0 + IDLE_MIN_AI_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(loadPendingQuiet()).toEqual({});
    s.dispose();
  });

  it("a carried update (chapter switch) is stored with a hash of that chapter's saved text", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(10_000);
    s.dispose();
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
    expect(loadPendingQuiet().d1).toMatchObject({
      projectId: "p1",
      dueAt: T0 + IDLE_BIBLE_SYNC_MS,
      hash: chapterSyncHash(D1),
    });
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(loadPendingQuiet()).toEqual({});
  });

  it("deleting or hiding the chapter forgets it", () => {
    for (const extra of [{ deletedAt: "2026-09-25T00:00:00Z" }, { excludeFromAi: true }]) {
      useProjectStore.setState({ documents: [doc("d1", D1), doc("d2", D2)] as never });
      const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
      s.noteEdit("d1");
      s.dispose();
      expect(loadPendingQuiet().d1).toBeDefined();
      useProjectStore.setState({ documents: [doc("d1", D1, extra), doc("d2", D2)] as never });
      expect(carriedIdleSyncDocIds()).toEqual([]);
      expect(loadPendingQuiet()).toEqual({});
    }
  });

  it("a chapter removed from the list of the same project is forgotten", () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    s.dispose();
    useProjectStore.setState({ documents: [doc("d2", D2)] as never });
    expect(loadPendingQuiet()).toEqual({});
  });

  it("closing or switching the project stops it for now but keeps it stored for that project", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    s.dispose();
    useProjectStore.setState({ activeProjectId: "p2", documents: [] as never });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).not.toHaveBeenCalled();
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1" });
  });

  it("an editor unmounting after its project closed keeps the stored update", () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    useProjectStore.setState({ activeProjectId: null, documents: [] as never });
    s.dispose();
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1" });
  });

  it("is forgotten when quiet updates are turned off by the time it fires (skip, as today)", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    useSettingsStore.setState({ quietBibleUpdates: false });
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).not.toHaveBeenCalled();
    expect(loadPendingQuiet()).toEqual({});
    s.dispose();
  });
});
