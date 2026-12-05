import { describe, expect, it, vi } from "vitest";
import { refreshBibleForChapters } from "@/domain/cleanup/refreshBibleForChapters";

const synced = (added: number, queued: number) => ({
  status: "synced" as const,
  result: {
    addedCharacters: added,
    addedLocations: 0,
    addedFactions: 0,
    reviewQueued: queued,
    reviewItems: [],
    aiCalled: true,
    aiAnswered: true,
  },
});

describe("refreshBibleForChapters (cleanup → Bible, changed chapters only)", () => {
  it("syncs only the given chapters, one at a time, with progress — never a whole-book analyze", async () => {
    const sync = vi.fn(async (o: { documentId: string }) =>
      o.documentId === "b" ? { status: "error" as const, error: new Error("x") } : synced(1, 2),
    );
    const progress: string[] = [];
    const r = await refreshBibleForChapters(
      [
        { docId: "a", title: "One", html: "<p>a</p>" },
        { docId: "b", title: "Two", html: "<p>b</p>" },
      ],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { sync: sync as any, onProgress: (d, t, title) => progress.push(`${d}/${t} ${title}`) },
    );
    expect(sync).toHaveBeenCalledTimes(2);
    expect(sync.mock.calls.map((c) => c[0].documentId)).toEqual(["a", "b"]);
    expect(progress).toEqual(["1/2 One", "2/2 Two"]);
    expect(r).toEqual({ updated: 1, failed: 1, added: 1, queued: 2 });
  });
});
