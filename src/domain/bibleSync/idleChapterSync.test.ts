import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
vi.mock("@/domain/bibleSync/chapterSync", () => ({
  runChapterBibleSync: (...args: unknown[]) => runMock(...args),
}));
const canAiMock = vi.fn(() => true);
vi.mock("@/ai/canUseAi", () => ({
  canUseAi: () => canAiMock(),
}));
const toastMock = vi.fn();
vi.mock("@/stores/toastStore", () => ({
  toast: (...args: unknown[]) => toastMock(...args),
}));

import {
  IDLE_BIBLE_SYNC_MS,
  __resetIdleBibleSyncForTests,
  createIdleBibleSyncScheduler,
  getLastSyncHash,
  isBibleSyncInFlight,
  runChapterBibleSyncSingleFlight,
  runIdleChapterSync,
  shouldSkipIdleSync,
} from "@/domain/bibleSync/idleChapterSync";
import { hashChapterContent } from "@/domain/bibleSync/contentHash";
import { chapterSyncHash } from "@/domain/bibleSync/chapterSyncText";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

const EMPTY = {
  addedCharacters: 0,
  addedLocations: 0,
  reviewQueued: 0,
  reviewItems: [],
  // The AI answered (so the hash is recorded); aiCalled left off so these
  // tests aren't subject to the 10-minute idle interval.
  aiAnswered: true,
};

function doc(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    projectId: "p1",
    title: `Chapter ${id}`,
    kind: "document",
    body: "",
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    ...extra,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(EMPTY);
  canAiMock.mockReset();
  canAiMock.mockReturnValue(true);
  toastMock.mockReset();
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

describe("shouldSkipIdleSync", () => {
  it("skips when quiet disabled, project closed, cannot AI, or hash unchanged", () => {
    expect(
      shouldSkipIdleSync({
        hash: "h1",
        lastHash: "h1",
        quietEnabled: true,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(true);
    expect(
      shouldSkipIdleSync({
        hash: "h2",
        lastHash: "h1",
        quietEnabled: false,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(true);
    expect(
      shouldSkipIdleSync({
        hash: "h2",
        lastHash: "h1",
        quietEnabled: true,
        projectOpen: true,
        canAi: true,
      }),
    ).toBe(false);
  });

  it("full matrix", () => {
    const base = {
      hash: "h2",
      lastHash: "h1" as string | null | undefined,
      quietEnabled: true,
      projectOpen: true,
      canAi: true,
    };
    expect(shouldSkipIdleSync(base)).toBe(false);
    expect(shouldSkipIdleSync({ ...base, lastHash: null })).toBe(false);
    expect(shouldSkipIdleSync({ ...base, lastHash: undefined })).toBe(false);
    expect(shouldSkipIdleSync({ ...base, projectOpen: false })).toBe(true);
    expect(shouldSkipIdleSync({ ...base, canAi: false })).toBe(true);
    expect(shouldSkipIdleSync({ ...base, quietEnabled: false })).toBe(true);
    expect(shouldSkipIdleSync({ ...base, lastHash: "h2" })).toBe(true);
  });

  it("uses a 45s idle window", () => {
    expect(IDLE_BIBLE_SYNC_MS).toBe(45_000);
  });
});

describe("runIdleChapterSync", () => {
  const body = "<p>Mara met Tobias at Ashfall.</p>";

  it("runs a silent chapter-scoped sync and records the hash", async () => {
    const ctrl = new AbortController();
    const status = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: ctrl.signal,
    });
    expect(status).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(1);
    const arg = runMock.mock.calls[0][0];
    expect(arg.documentId).toBe("d1");
    expect(arg.title).toBe("Chapter d1");
    expect(arg.manual).toBe(false);
    expect(arg.bodyHtmlOrPlain).toBe(body);
    expect(arg.signal).toBeInstanceOf(AbortSignal);
    expect(getLastSyncHash("d1")).toBe(
      hashChapterContent("Mara met Tobias at Ashfall."),
    );
    expect(toastMock).not.toHaveBeenCalled();
  });

  it("skips a repeat run when content is unchanged (hash skip)", async () => {
    const signal = new AbortController().signal;
    await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal });
    const second = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal,
    });
    expect(second).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
    // A real edit runs again.
    const third = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `${body}<p>Then Iven arrived.</p>`,
      signal,
    });
    expect(third).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("hash is per document", async () => {
    const signal = new AbortController().signal;
    await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal });
    const other = await runIdleChapterSync({
      documentId: "d2",
      getBodyHtml: () => body,
      signal,
    });
    expect(other).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("skips when quiet toggle is off, no project, or AI unavailable", async () => {
    const signal = new AbortController().signal;
    useSettingsStore.setState({ quietBibleUpdates: false });
    expect(
      await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal }),
    ).toBe("skipped");
    useSettingsStore.setState({ quietBibleUpdates: true });
    useProjectStore.setState({ activeProjectId: null });
    expect(
      await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal }),
    ).toBe("skipped");
    useProjectStore.setState({ activeProjectId: "p1" });
    canAiMock.mockReturnValue(false);
    expect(
      await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal }),
    ).toBe("skipped");
    expect(runMock).not.toHaveBeenCalled();
    expect(getLastSyncHash("d1")).toBeNull();
  });

  it("skips excluded, deleted, missing docs, empty body, and a disabled Bible without recording a hash", async () => {
    const signal = new AbortController().signal;
    useProjectStore.setState({
      documents: [
        doc("d1", { excludeFromAi: true }),
        doc("d2", { deletedAt: "2026-01-01" }),
      ] as never,
    });
    for (const id of ["d1", "d2", "d3"]) {
      expect(
        await runIdleChapterSync({ documentId: id, getBodyHtml: () => body, signal }),
      ).toBe("skipped");
    }
    useProjectStore.setState({ documents: [doc("d1")] as never });
    expect(
      await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => "<p></p>", signal }),
    ).toBe("skipped");
    useBibleStore.setState({ enabled: false });
    expect(
      await runIdleChapterSync({ documentId: "d1", getBodyHtml: () => body, signal }),
    ).toBe("skipped");
    expect(runMock).not.toHaveBeenCalled();
    expect(getLastSyncHash("d1")).toBeNull();
  });

  it("does not record the hash when aborted mid-run", async () => {
    const ctrl = new AbortController();
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValue(d.promise);
    const p = runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: ctrl.signal,
    });
    await Promise.resolve();
    ctrl.abort();
    expect(runMock.mock.calls[0][0].signal.aborted).toBe(true);
    d.resolve(EMPTY);
    expect(await p).toBe("aborted");
    expect(getLastSyncHash("d1")).toBeNull();
  });

  it("does not record the hash when the project switches mid-run", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValue(d.promise);
    const p = runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    await Promise.resolve();
    useBibleStore.setState({ projectId: "p2" });
    d.resolve(EMPTY);
    expect(await p).toBe("aborted");
    expect(getLastSyncHash("d1")).toBeNull();
  });

  it("swallows errors silently and does not record the hash", async () => {
    runMock.mockRejectedValue(new Error("boom"));
    const status = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    expect(status).toBe("error");
    expect(getLastSyncHash("d1")).toBeNull();
    expect(toastMock).not.toHaveBeenCalled();
  });
});

describe("single-flight per document", () => {
  const body = "<p>Mara met Tobias.</p>";

  it("idle skips while a manual sync of the same doc is in flight", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: body,
      manual: true,
    });
    expect(isBibleSyncInFlight("d1")).toBe(true);
    const idle = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `${body}<p>more</p>`,
      signal: new AbortController().signal,
    });
    expect(idle).toBe("busy");
    expect(runMock).toHaveBeenCalledTimes(1);
    d.resolve(EMPTY);
    const out = await manual;
    expect(out.status).toBe("synced");
    expect(isBibleSyncInFlight("d1")).toBe(false);
    // Manual success records the hash too, so an idle run on the same text skips.
    expect(
      await runIdleChapterSync({
        documentId: "d1",
        getBodyHtml: () => body,
        signal: new AbortController().signal,
      }),
    ).toBe("skipped");
  });

  it("a second idle run of the same doc does not start concurrently", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const first = runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    await Promise.resolve();
    const second = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `${body}<p>x</p>`,
      signal: new AbortController().signal,
    });
    expect(second).toBe("busy");
    d.resolve(EMPTY);
    expect(await first).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("manual aborts an in-flight idle run of the same doc, then runs", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const idle = runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    await Promise.resolve();
    const idleSignal: AbortSignal = runMock.mock.calls[0][0].signal;
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: body,
      manual: true,
    });
    expect(idleSignal.aborted).toBe(true);
    d.resolve(EMPTY);
    expect(await idle).toBe("aborted");
    expect((await manual).status).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(runMock.mock.calls[1][0].manual).toBe(true);
  });

  it("a duplicate manual call shares the in-flight manual run", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const opts = {
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: body,
      manual: true,
    };
    const a = runChapterBibleSyncSingleFlight(opts);
    const b = runChapterBibleSyncSingleFlight(opts);
    d.resolve(EMPTY);
    await Promise.all([a, b]);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("different docs may sync concurrently", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const a = runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    await Promise.resolve();
    const b = await runIdleChapterSync({
      documentId: "d2",
      getBodyHtml: () => body,
      signal: new AbortController().signal,
    });
    expect(b).toBe("synced");
    d.resolve(EMPTY);
    await a;
    expect(runMock).toHaveBeenCalledTimes(2);
  });
});

describe("createIdleBibleSyncScheduler (fake timers)", () => {
  let body = "<p>Mara met Tobias.</p>";
  beforeEach(() => {
    vi.useFakeTimers();
    body = "<p>Mara met Tobias.</p>";
  });

  it("fires once after 45s of idle", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS - 1);
    expect(runMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].manual).toBe(false);
    s.dispose();
  });

  it("resets the debounce on every edit", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(30_000);
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(runMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(runMock).toHaveBeenCalledTimes(1);
    s.dispose();
  });

  it("a new edit aborts the in-flight idle run", async () => {
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const signal: AbortSignal = runMock.mock.calls[0][0].signal;
    expect(signal.aborted).toBe(false);
    body = "<p>Mara met Tobias and Iven.</p>";
    s.noteEdit("d1");
    expect(signal.aborted).toBe(true);
    d.resolve(EMPTY);
    await vi.advanceTimersByTimeAsync(0);
    expect(getLastSyncHash("d1")).toBeNull();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
    s.dispose();
  });

  it("dispose (unmount / doc switch / Home) hands pending work to the carry-over queue", async () => {
    // Live-pass r2: a pending update is no longer dropped on dispose; it is
    // carried for its chapter and runs on that chapter's saved text.
    useProjectStore.setState({
      documents: [doc("d1", { body: "<p>Saved Mara met Tobias.</p>" }), doc("d2")] as never,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    s.dispose();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].documentId).toBe("d1");
    expect(runMock.mock.calls[0][0].bodyHtmlOrPlain).toBe("<p>Saved Mara met Tobias.</p>");

    // An in-flight run keeps going (not aborted) and records its hash.
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const s2 = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s2.noteEdit("d2");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const signal: AbortSignal = runMock.mock.calls[1][0].signal;
    s2.dispose();
    expect(signal.aborted).toBe(false);
    d.resolve(EMPTY);
    await vi.advanceTimersByTimeAsync(0);
    expect(getLastSyncHash("d2")).toBe(chapterSyncHash(body));
    // Edits after dispose are ignored.
    s2.noteEdit("d2");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("cancel() is still a hard cancel: no carry-over", async () => {
    useProjectStore.setState({
      documents: [doc("d1", { body: "<p>Saved Mara met Tobias.</p>" })] as never,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    s.cancel();
    s.dispose();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).not.toHaveBeenCalled();
  });

  it("switching to another doc cancels the pending run for the previous doc", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(10_000);
    s.noteEdit("d2");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0].documentId).toBe("d2");
    s.dispose();
  });

  it("hash skip prevents a repeat call after idle with no real change", async () => {
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    // e.g. type + undo: edit events but identical text.
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    body = "<p>Mara met Tobias. Iven left.</p>";
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
    s.dispose();
  });
});

describe("manual gated no-op", () => {
  it("does not record a hash when the doc is excluded from AI", async () => {
    useProjectStore.setState({
      documents: [doc("d1", { excludeFromAi: true })] as never,
    });
    const out = await runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: "<p>Mara.</p>",
      manual: true,
    });
    expect(out.status).toBe("synced");
    expect(getLastSyncHash("d1")).toBeNull();
  });
});

describe("Task 8 M1: hash covers only the capped AI window", () => {
  const tail = Array.from({ length: 3500 }, (_, i) => `t${i}`).join(" ");

  it("idle: an edit outside the 3,500-word tail does not re-sync", async () => {
    const first = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `<p>old opening</p><p>${tail}</p>`,
      signal: new AbortController().signal,
    });
    expect(first).toBe("synced");
    const second = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `<p>brand new opening words</p><p>${tail}</p>`,
      signal: new AbortController().signal,
    });
    expect(second).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
    // An edit inside the window still syncs.
    const third = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `<p>${tail} Iven arrived.</p>`,
      signal: new AbortController().signal,
    });
    expect(third).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
  });

  it("manual single-flight records the same capped hash idle checks", async () => {
    await runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: `<p>old opening</p><p>${tail}</p>`,
      manual: true,
    });
    expect(getLastSyncHash("d1")).toBe(chapterSyncHash(`<p>${tail}</p>`));
    const idle = await runIdleChapterSync({
      documentId: "d1",
      getBodyHtml: () => `<p>rewritten opening</p><p>${tail}</p>`,
      signal: new AbortController().signal,
    });
    expect(idle).toBe("skipped");
    expect(runMock).toHaveBeenCalledTimes(1);
  });
});

describe("Task 8 M3: idle timer firing while busy reschedules (fake timers)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("re-runs once after the in-flight manual run finishes instead of dropping edits", async () => {
    let body = "<p>Mara met Tobias.</p>";
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: body,
      manual: true,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    body = "<p>Mara met Tobias. Iven left for Ashfall.</p>";
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    // Busy: no second call yet.
    expect(runMock).toHaveBeenCalledTimes(1);
    d.resolve(EMPTY);
    await manual;
    await vi.advanceTimersByTimeAsync(0);
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(runMock.mock.calls[1][0].manual).toBe(false);
    expect(runMock.mock.calls[1][0].bodyHtmlOrPlain).toBe(body);
    expect(getLastSyncHash("d1")).toBe(chapterSyncHash(body));
    s.dispose();
  });

  it("the rescheduled run skips when the manual run already covered the text", async () => {
    const body = "<p>Mara met Tobias.</p>";
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: body,
      manual: true,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    d.resolve(EMPTY);
    await manual;
    await vi.advanceTimersByTimeAsync(0);
    expect(runMock).toHaveBeenCalledTimes(1);
    s.dispose();
  });

  it("a new edit or dispose while waiting cancels the rescheduled run", async () => {
    const body = "<p>Mara met Tobias.</p>";
    const d = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d.promise);
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: "<p>older</p>",
      manual: true,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    s.dispose();
    d.resolve(EMPTY);
    await manual;
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("if still busy after the wait, re-arms the timer rather than dropping", async () => {
    let body = "<p>Mara met Tobias.</p>";
    const d1 = deferred<typeof EMPTY>();
    const d2 = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
    const m1 = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: "<p>a</p>",
      manual: true,
    });
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => body });
    body = "<p>Mara met Tobias and Iven.</p>";
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    // m1 finishes, but another manual run starts before the retry gets in.
    let m2: Promise<unknown> | undefined;
    m1.then(() => {
      m2 = runChapterBibleSyncSingleFlight({
        documentId: "d1",
        title: "Chapter d1",
        bodyHtmlOrPlain: "<p>b</p>",
        manual: true,
      });
    });
    d1.resolve(EMPTY);
    await vi.advanceTimersByTimeAsync(0);
    expect(runMock).toHaveBeenCalledTimes(2);
    d2.resolve(EMPTY);
    await m2;
    await vi.advanceTimersByTimeAsync(0);
    expect(runMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(3);
    expect(runMock.mock.calls[2][0].manual).toBe(false);
    s.dispose();
  });
});

describe("polish M1: manual click preempting an idle run (fake timers)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  async function preempt(
    manualResult: () => Promise<typeof EMPTY>,
    manualBody: string,
    idleBody: string,
  ) {
    const idleCall = deferred<typeof EMPTY>();
    runMock.mockReturnValueOnce(idleCall.promise).mockImplementationOnce(manualResult);
    const s = createIdleBibleSyncScheduler({ getBodyHtml: () => idleBody });
    s.noteEdit("d1");
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(1);
    const idleSignal: AbortSignal = runMock.mock.calls[0][0].signal;
    const manual = runChapterBibleSyncSingleFlight({
      documentId: "d1",
      title: "Chapter d1",
      bodyHtmlOrPlain: manualBody,
      manual: true,
    });
    expect(idleSignal.aborted).toBe(true);
    idleCall.resolve(EMPTY);
    const out = await manual;
    await vi.advanceTimersByTimeAsync(0);
    return { s, out };
  }

  it("no extra call when the manual run covered the same text", async () => {
    const body = "<p>Mara met Tobias.</p>";
    const { s, out } = await preempt(async () => EMPTY, body, body);
    expect(out.status).toBe("synced");
    expect(runMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).toHaveBeenCalledTimes(2);
    s.dispose();
  });

  it("the preempted idle run retries once when the manual run did not cover its text", async () => {
    const idleBody = "<p>Mara met Tobias. Iven left.</p>";
    const { s, out } = await preempt(
      async () => {
        throw new Error("provider down");
      },
      "<p>Mara met Tobias.</p>",
      idleBody,
    );
    expect(out.status).toBe("error");
    expect(runMock).toHaveBeenCalledTimes(3);
    expect(runMock.mock.calls[2][0].manual).toBe(false);
    expect(runMock.mock.calls[2][0].bodyHtmlOrPlain).toBe(idleBody);
    expect(getLastSyncHash("d1")).toBe(chapterSyncHash(idleBody));
    s.dispose();
  });
});
