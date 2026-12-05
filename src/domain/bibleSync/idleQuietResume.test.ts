/** @vitest-environment happy-dom */
/**
 * A pending quiet Bible update survives quitting the app (Ctrl+Q, window
 * close, reload): after a restart it resumes for the right project/chapter
 * once that project is open and settled — or is re-planned / dropped honestly.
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
  RESUME_MIN_DELAY_MS,
  RESUME_STAGGER_MS,
  __resetIdleBibleSyncForTests,
  __simulateRestartForTests,
  carriedIdleSyncDocIds,
  createIdleBibleSyncScheduler,
  lastQuietResumeReport,
  resumePendingQuietUpdates,
  runChapterBibleSyncSingleFlight,
  stampPendingQuietUpdates,
} from "@/domain/bibleSync/idleChapterSync";
import { loadPendingQuiet, savePendingQuiet } from "@/domain/bibleSync/idlePendingPersist";
import { installQuietUpdatePersistence } from "@/domain/bibleSync/quietUpdatePersistence";
import { installCloseFlush } from "@/lib/flushOnClose";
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

let uninstall: (() => void) | null = null;

function openP1(docs = [doc("d1", D1), doc("d2", D2)], bible: { enabled?: boolean } = {}) {
  useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: "d2", documents: docs as never });
  useBibleStore.setState({ projectId: "p1", enabled: bible.enabled ?? true, hydrated: true });
}

/** Quit (close hook stamps), then a fresh app with nothing open. */
function quitAndRestart() {
  stampPendingQuietUpdates();
  __simulateRestartForTests();
  useProjectStore.setState({ activeProjectId: null, activeDocumentId: null, documents: [] as never, navInFlight: 0 });
  useBibleStore.setState({ projectId: null, hydrated: false });
  uninstall = installQuietUpdatePersistence();
}

/** Editor on d1: an edit, `ms` later the app quits. */
async function editD1ThenQuit(ms = 10_000) {
  const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
  s.noteEdit("d1");
  await vi.advanceTimersByTimeAsync(ms);
  quitAndRestart();
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: T0 });
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(ANSWERED);
  useSettingsStore.setState({ quietBibleUpdates: true });
  openP1();
  useProjectStore.setState({ activeDocumentId: "d1", navInFlight: 0 });
});
afterEach(() => {
  uninstall?.();
  uninstall = null;
  __resetIdleBibleSyncForTests();
  vi.useRealTimers();
});

describe("restart: pending quiet update resumes", () => {
  it("a pending debounce at quit resumes for d1 (its saved text) after reopening the project", async () => {
    await editD1ThenQuit();
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1", hash: chapterSyncHash(D1) });
    // Nothing runs while no project is open, however long it takes.
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).not.toHaveBeenCalled();
    openP1();
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "resumed" }]);
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS - 1);
    expect(runMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    const call = runMock.mock.calls[0][0];
    expect(call).toMatchObject({ documentId: "d1", manual: false, background: true, bodyHtmlOrPlain: D1 });
    expect(loadPendingQuiet()).toEqual({});
  });

  it("a carried update (after a chapter switch) resumes too", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    s.dispose();
    quitAndRestart();
    openP1();
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].documentId).toBe("d1");
  });

  it("an update deferred by the 10-min AI gap still waits out the gap after the restart", async () => {
    await runChapterBibleSyncSingleFlight({ documentId: "d1", title: "Chapter d1", bodyHtmlOrPlain: "<p>Mara.</p>", manual: true });
    await editD1ThenQuit(IDLE_BIBLE_SYNC_MS); // fires → deferred → re-armed to T0+gap
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(loadPendingQuiet().d1?.dueAt).toBe(T0 + IDLE_MIN_AI_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(60_000);
    openP1();
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS - IDLE_BIBLE_SYNC_MS - 60_000 - 1);
    expect(runMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(runMock.mock.calls[1][0].documentId).toBe("d1");
  });

  it("an idle run in flight at quit (aborted by the restart) runs again after reopening", async () => {
    runMock.mockReturnValueOnce(new Promise(() => {}));
    await editD1ThenQuit(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(loadPendingQuiet().d1).toBeDefined();
    openP1();
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("no daily limit: resumed updates keep working across several restarts", async () => {
    for (let i = 0; i < 4; i += 1) {
      openP1([doc("d1", `${D1}<p>More ${"x".repeat(i)}</p>`), doc("d2", D2)]);
      useProjectStore.setState({ activeDocumentId: "d1" });
      await editD1ThenQuit();
      openP1([doc("d1", `${D1}<p>More ${"x".repeat(i)}</p>`), doc("d2", D2)]);
      await vi.advanceTimersByTimeAsync(Math.max(RESUME_MIN_DELAY_MS, IDLE_MIN_AI_INTERVAL_MS));
      uninstall?.();
      uninstall = null;
    }
    expect(runMock).toHaveBeenCalledTimes(4);
  });
});

describe("restart: skipped / re-planned / dropped honestly", () => {
  it("Story Bible off → dropped, no AI call", async () => {
    await editD1ThenQuit();
    openP1(undefined, { enabled: false });
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "bible-off" }]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).not.toHaveBeenCalled();
    expect(loadPendingQuiet()).toEqual({});
  });

  it("quiet updates turned off meanwhile → dropped", async () => {
    await editD1ThenQuit();
    useSettingsStore.setState({ quietBibleUpdates: false });
    openP1();
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "quiet-off" }]);
    expect(loadPendingQuiet()).toEqual({});
  });

  it("chapter hidden from AI meanwhile → dropped", async () => {
    await editD1ThenQuit();
    openP1([doc("d1", D1, { excludeFromAi: true }), doc("d2", D2)]);
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "hidden" }]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).not.toHaveBeenCalled();
    expect(loadPendingQuiet()).toEqual({});
  });

  it("chapter deleted (or gone) meanwhile → dropped", async () => {
    await editD1ThenQuit();
    openP1([doc("d1", D1, { deletedAt: "2026-09-25T00:00:00Z" }), doc("d2", D2)]);
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "deleted" }]);
    savePendingQuiet("d9", { projectId: "p1", dueAt: T0, hash: "x" });
    useBibleStore.setState({ hydrated: false });
    useBibleStore.setState({ hydrated: true });
    expect(lastQuietResumeReport()).toEqual([{ docId: "d9", outcome: "deleted" }]);
    expect(loadPendingQuiet()).toEqual({});
    expect(runMock).not.toHaveBeenCalled();
  });

  it("chapter emptied meanwhile → dropped", async () => {
    await editD1ThenQuit();
    openP1([doc("d1", "<p></p>"), doc("d2", D2)]);
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "empty" }]);
    expect(loadPendingQuiet()).toEqual({});
  });

  it("chapter text changed meanwhile → re-planned on the new text (fresh quiet delay)", async () => {
    await editD1ThenQuit();
    const changed = "<p>Mara met Tobias at the Old Guild. Kestrel Vane arrived from Port Ashen.</p>";
    openP1([doc("d1", changed), doc("d2", D2)]);
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "replanned" }]);
    expect(loadPendingQuiet().d1?.hash).toBe(chapterSyncHash(changed));
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].bodyHtmlOrPlain).toBe(changed);
  });

  it("no hash stamped (the app was killed) → re-planned, not trusted", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    __simulateRestartForTests(); // no stamp
    useProjectStore.setState({ activeProjectId: null, documents: [] as never });
    useBibleStore.setState({ projectId: null, hydrated: false });
    uninstall = installQuietUpdatePersistence();
    openP1();
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "replanned" }]);
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("another project open → nothing runs and the entry is kept for p1", async () => {
    await editD1ThenQuit();
    useProjectStore.setState({ activeProjectId: "p2", documents: [{ ...doc("x1", D2), projectId: "p2" }] as never });
    useBibleStore.setState({ projectId: "p2", enabled: true, hydrated: true });
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).not.toHaveBeenCalled();
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1" });
    openP1();
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("project mid-switch → waits until the open settles (journal recovery done)", async () => {
    await editD1ThenQuit();
    useProjectStore.setState({ navInFlight: 1 });
    openP1();
    expect(resumePendingQuietUpdates()).toBeNull();
    expect(carriedIdleSyncDocIds()).toEqual([]);
    useProjectStore.setState({ navInFlight: 0 });
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
  });

  it("Bible of another project still loaded → waits for this project's Bible", async () => {
    await editD1ThenQuit();
    useBibleStore.setState({ projectId: "p0", hydrated: true });
    useProjectStore.setState({ activeProjectId: "p1", documents: [doc("d1", D1), doc("d2", D2)] as never });
    expect(carriedIdleSyncDocIds()).toEqual([]);
    useBibleStore.setState({ projectId: "p1", hydrated: true });
    expect(carriedIdleSyncDocIds()).toEqual(["d1"]);
  });

  it("resuming twice doesn't double-schedule; editing the chapter hands it to the live editor", async () => {
    await editD1ThenQuit();
    openP1();
    expect(resumePendingQuietUpdates()).toEqual([]);
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    expect(carriedIdleSyncDocIds()).toEqual([]);
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    s.dispose();
  });

  it("the installed close hook stamps the pending update on quit / reload", async () => {
    uninstall = installQuietUpdatePersistence();
    const disposeClose = await installCloseFlush();
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    expect(loadPendingQuiet().d1?.hash).toBeUndefined();
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1", dueAt: T0 + IDLE_BIBLE_SYNC_MS, hash: chapterSyncHash(D1) });
    disposeClose();
    s.dispose();
  });

  it("closing the project in-session stamps its pending update; reopening resumes it (same text)", async () => {
    uninstall = installQuietUpdatePersistence();
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(5_000);
    useProjectStore.setState({ activeProjectId: null, activeDocumentId: null, documents: [] as never });
    s.dispose(); // the editor unmounts after the project closed
    expect(loadPendingQuiet().d1).toMatchObject({ projectId: "p1", hash: chapterSyncHash(D1) });
    await vi.advanceTimersByTimeAsync(IDLE_MIN_AI_INTERVAL_MS);
    expect(runMock).not.toHaveBeenCalled();
    openP1();
    expect(lastQuietResumeReport()).toEqual([{ docId: "d1", outcome: "resumed" }]);
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("several chapters pending at quit resume one after another (no burst of AI calls)", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s.noteEdit("d1");
    s.dispose();
    const s2 = createIdleBibleSyncScheduler({ getBodyHtml: storeBody });
    s2.noteEdit("d2");
    await vi.advanceTimersByTimeAsync(1_000);
    quitAndRestart();
    openP1();
    expect(lastQuietResumeReport().map((r) => r.outcome)).toEqual(["resumed", "resumed"]);
    await vi.advanceTimersByTimeAsync(RESUME_MIN_DELAY_MS);
    expect(runMock.mock.calls.map((c) => c[0].documentId)).toEqual(["d1"]);
    await vi.advanceTimersByTimeAsync(RESUME_STAGGER_MS);
    expect(runMock.mock.calls.map((c) => c[0].documentId)).toEqual(["d1", "d2"]);
  });
});
