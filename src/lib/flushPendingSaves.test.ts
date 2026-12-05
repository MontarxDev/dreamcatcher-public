import { describe, expect, it, vi, beforeEach } from "vitest";

const persistDoc = vi.fn(async (_id?: string, _body?: string) => {});
const persistBible = vi.fn(async () => {});

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => ({
      activeDocumentId: "doc-1",
      documents: [{ id: "doc-1", body: "<p>edited</p>" }],
      persistDocumentBody: persistDoc,
    }),
  },
}));

describe("flushPendingSaves", () => {
  beforeEach(() => {
    persistDoc.mockClear();
    persistBible.mockClear();
  });

  it("flushAllPendingSaves calls registered manuscript flush then bible flush", async () => {
    const { registerManuscriptFlush, registerBibleFlush, flushAllPendingSaves } =
      await import("@/lib/flushPendingSaves");
    registerManuscriptFlush(async () => {
      await persistDoc("doc-1", "<p>edited</p>");
    });
    registerBibleFlush(async () => {
      await persistBible();
    });
    await flushAllPendingSaves();
    expect(persistDoc).toHaveBeenCalledWith("doc-1", "<p>edited</p>");
    expect(persistBible).toHaveBeenCalled();
  });

  it("flushAllPendingSaves is a no-op when nothing registered and status saved", async () => {
    const { registerManuscriptFlush, registerBibleFlush, flushAllPendingSaves } =
      await import("@/lib/flushPendingSaves");
    registerManuscriptFlush(null);
    registerBibleFlush(null);
    await flushAllPendingSaves();
    expect(persistDoc).not.toHaveBeenCalled();
  });

  it("unregisterManuscriptFlush no-ops when a newer flush is registered (keyed remount race)", async () => {
    const {
      registerManuscriptFlush,
      unregisterManuscriptFlush,
      flushPendingManuscriptSave,
    } = await import("@/lib/flushPendingSaves");

    const older = vi.fn(async () => {
      await persistDoc("old", "<p>old</p>");
    });
    const newer = vi.fn(async () => {
      await persistDoc("new", "<p>new</p>");
    });

    registerManuscriptFlush(older);
    registerManuscriptFlush(newer);
    // Old DocumentEditor cleanup must not wipe the new registrant
    unregisterManuscriptFlush(older);

    await flushPendingManuscriptSave();
    expect(newer).toHaveBeenCalled();
    expect(older).not.toHaveBeenCalled();
    expect(persistDoc).toHaveBeenCalledWith("new", "<p>new</p>");
  });

  it("never rejects: a failing step reports ok=false and later steps still run", async () => {
    const {
      registerManuscriptFlush,
      registerBibleFlush,
      registerRetryFlush,
      flushAllPendingSaves,
    } = await import("@/lib/flushPendingSaves");
    const order: string[] = [];
    registerRetryFlush(async () => {
      order.push("retry");
      return true;
    });
    registerManuscriptFlush(async () => {
      order.push("manuscript");
      throw new Error("disk");
    });
    const bible = vi.fn(async () => {
      order.push("bible");
    });
    registerBibleFlush(bible);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await flushAllPendingSaves();
    errSpy.mockRestore();
    expect(res.ok).toBe(false);
    expect(bible).toHaveBeenCalled();
    // Earlier failures retried before the fresh manuscript flush.
    expect(order).toEqual(["retry", "manuscript", "bible"]);
    registerRetryFlush(null);
    registerManuscriptFlush(null);
    registerBibleFlush(null);
  });

  it("a flusher resolving false marks the result not ok", async () => {
    const { registerRetryFlush, registerManuscriptFlush, registerBibleFlush, flushAllPendingSaves } =
      await import("@/lib/flushPendingSaves");
    registerManuscriptFlush(null);
    registerBibleFlush(async () => false);
    registerRetryFlush(null);
    expect((await flushAllPendingSaves()).ok).toBe(false);
    registerBibleFlush(null);
  });
});
