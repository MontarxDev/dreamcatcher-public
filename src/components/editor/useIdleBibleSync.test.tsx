/** @vitest-environment happy-dom */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runMock = vi.fn();
vi.mock("@/domain/bibleSync/chapterSync", () => ({
  runChapterBibleSync: (...args: unknown[]) => runMock(...args),
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));

import { useIdleBibleSync } from "@/components/editor/useIdleBibleSync";
import {
  IDLE_BIBLE_SYNC_MS,
  __resetIdleBibleSyncForTests,
} from "@/domain/bibleSync/idleChapterSync";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

const EMPTY = {
  addedCharacters: 0,
  addedLocations: 0,
  reviewQueued: 0,
  reviewItems: [],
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

beforeEach(() => {
  vi.useFakeTimers();
  __resetIdleBibleSyncForTests();
  runMock.mockReset();
  runMock.mockResolvedValue(EMPTY);
  useSettingsStore.setState({ quietBibleUpdates: true });
  useProjectStore.setState({
    activeProjectId: "p1",
    documents: [doc("d1"), doc("d2")] as never,
  });
  useBibleStore.setState({ projectId: "p1", enabled: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useIdleBibleSync", () => {
  it("runs a silent chapter sync 45s after the last edit", async () => {
    const { result, unmount } = renderHook(() =>
      useIdleBibleSync("d1", () => "<p>Mara met Tobias.</p>"),
    );
    result.current();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS - 1);
    expect(runMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0]).toMatchObject({
      documentId: "d1",
      manual: false,
    });
    unmount();
  });

  it("returns a stable notify callback across renders", () => {
    const { result, rerender, unmount } = renderHook(() =>
      useIdleBibleSync("d1", () => "x"),
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    unmount();
  });

  it("does not fire without an edit", async () => {
    const { unmount } = renderHook(() =>
      useIdleBibleSync("d1", () => "<p>Mara met Tobias.</p>"),
    );
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).not.toHaveBeenCalled();
    unmount();
  });

  it("unmount cancels the pending run", async () => {
    const { result, unmount } = renderHook(() =>
      useIdleBibleSync("d1", () => "<p>Mara met Tobias.</p>"),
    );
    result.current();
    unmount();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS * 2);
    expect(runMock).not.toHaveBeenCalled();
  });

  it("unmount does not abort an in-flight run (it completes for its chapter)", async () => {
    runMock.mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() =>
      useIdleBibleSync("d1", () => "<p>Mara met Tobias.</p>"),
    );
    result.current();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    const signal: AbortSignal = runMock.mock.calls[0][0].signal;
    unmount();
    expect(signal.aborted).toBe(false);
  });

  it("switching documents carries the pending update for the previous doc (its saved text)", async () => {
    // Live-pass r2 (was: drop-on-switch). The pending d1 update survives the
    // switch and runs on d1's saved body, while d2 edits schedule for d2.
    useProjectStore.setState({
      documents: [
        { ...doc("d1"), body: "<p>Mara met Tobias at the Old Guild.</p>" },
        { ...doc("d2"), body: "<p>Serel met Serel at the quay.</p>" },
      ] as never,
    });
    const getBody = (id: string) =>
      useProjectStore.getState().documents.find((d) => d.id === id)?.body ?? "";
    const { result, rerender, unmount } = renderHook(
      ({ id }) => useIdleBibleSync(id, getBody),
      { initialProps: { id: "d1" } },
    );
    result.current(); // pending timer for d1
    await vi.advanceTimersByTimeAsync(10_000);
    rerender({ id: "d2" });
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS - 10_000);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0][0]).toMatchObject({
      documentId: "d1",
      manual: false,
      bodyHtmlOrPlain: "<p>Mara met Tobias at the Old Guild.</p>",
    });
    // Edits on the new doc schedule for the new doc.
    result.current();
    await vi.advanceTimersByTimeAsync(IDLE_BIBLE_SYNC_MS);
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(runMock.mock.calls[1][0].documentId).toBe("d2");
    expect(runMock.mock.calls[1][0].bodyHtmlOrPlain).toBe("<p>Serel met Serel at the quay.</p>");
    unmount();
  });
});
