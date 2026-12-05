/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEEPERS_PERSIST_KEY } from "@/domain/history/brainstormKeepers";

type Mod = typeof import("@/stores/historyStore");
let mod: Mod | null = null;

/** A "restart": flush the closing app's debounced save, then load a brand-new module graph. */
async function freshStore() {
  mod?.flushHistoryPersist();
  vi.resetModules();
  mod = await import("@/stores/historyStore");
  return mod.useHistoryStore;
}

type Store = Awaited<ReturnType<typeof freshStore>>;
type AddInput = Parameters<ReturnType<Store["getState"]>["addPending"]>[0];

function addDone(store: Store, over: AddInput, content: string, patch: Record<string, unknown> = {}) {
  const id = store.getState().addPending(over);
  store.getState().completeCard(id, content);
  if (Object.keys(patch).length) store.getState().updateCard(id, patch);
  return id;
}

const base = { projectId: "p1", tool: "rewrite", label: "Rewrite", promptSummary: "tighten" };

beforeEach(() => {
  localStorage.clear();
  mod = null;
});
afterEach(() => localStorage.clear());

describe("History persistence across restart", () => {
  it("restores an un-kept completed card (with its Replace anchor data) after a restart", async () => {
    const s1 = await freshStore();
    addDone(s1, { ...base, beforeSnippet: "She walked.", sourceFrom: 5, sourceTo: 16, sourceDocumentId: "d1" }, "She strode.");
    mod!.flushHistoryPersist();
    expect(localStorage.getItem(KEEPERS_PERSIST_KEY)).toContain("She strode.");

    const s2 = await freshStore(); // "restart": brand-new module graph, same localStorage
    const cards = s2.getState().cards;
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      tool: "rewrite",
      content: "She strode.",
      status: "complete",
      beforeSnippet: "She walked.",
      sourceFrom: 5,
      sourceTo: 16,
      sourceDocumentId: "d1",
      thumbs: null,
      pinned: false,
    });
  });

  it("never saves a pending (in-flight) card, and a restart does not resurrect one", async () => {
    const s1 = await freshStore();
    s1.getState().addPending({ ...base });
    mod!.flushHistoryPersist();
    expect(localStorage.getItem(KEEPERS_PERSIST_KEY) ?? "").not.toContain("pending");
    const s2 = await freshStore();
    expect(s2.getState().cards).toHaveLength(0);
  });

  it("keepers still survive and still filter as keepers", async () => {
    const s1 = await freshStore();
    addDone(s1, { projectId: "p1", tool: "brainstorm", label: "Brainstorm", promptSummary: "i" }, "A river under the city", {
      thumbs: "up",
      pinned: true,
    });
    addDone(s1, base, "plain card");
    const s2 = await freshStore();
    const { isBrainstormKeeper } = await import("@/domain/history/brainstormKeepers");
    const cards = s2.getState().cards;
    expect(cards).toHaveLength(2);
    expect(cards.filter(isBrainstormKeeper).map((c) => c.content)).toEqual(["A river under the city"]);
  });

  it("migrates a legacy keepers-only localStorage payload (zustand version 0) without losing it", async () => {
    localStorage.setItem(
      KEEPERS_PERSIST_KEY,
      JSON.stringify({
        state: {
          cards: [
            {
              id: "legacy-1",
              projectId: "p1",
              tool: "brainstorm",
              label: "Brainstorm",
              promptSummary: "x",
              content: "Old keeper idea",
              status: "complete",
              createdAt: "2026-01-01T00:00:00.000Z",
              thumbs: "up",
              pinned: true,
              kind: "text",
            },
          ],
        },
        version: 0,
      }),
    );
    const s = await freshStore();
    expect(s.getState().cards.map((c) => c.id)).toEqual(["legacy-1"]);
    expect(s.getState().cards[0]).toMatchObject({ pinned: true, thumbs: "up" });
  });

  it("clearHistory removes saved un-kept cards too, keeps keepers, across a restart", async () => {
    const s1 = await freshStore();
    addDone(s1, { projectId: "p1", tool: "brainstorm", label: "B", promptSummary: "i" }, "keeper", { thumbs: "up", pinned: true });
    addDone(s1, base, "ephemeral");
    s1.getState().clearHistory();
    const s2 = await freshStore();
    expect(s2.getState().cards.map((c) => c.content)).toEqual(["keeper"]);
  });

  it("removeCard is persisted (a deleted card does not come back)", async () => {
    const s1 = await freshStore();
    const id = addDone(s1, base, "gone soon");
    s1.getState().removeCard(id);
    const s2 = await freshStore();
    expect(s2.getState().cards).toHaveLength(0);
  });

  it("survives corrupt storage (no throw, empty history)", async () => {
    localStorage.setItem(KEEPERS_PERSIST_KEY, "{not json");
    const s = await freshStore();
    expect(s.getState().cards).toEqual([]);
  });

  it("a storage quota failure never throws into the app; falls back to keepers only", async () => {
    const s1 = await freshStore();
    addDone(s1, { projectId: "p1", tool: "brainstorm", label: "B", promptSummary: "i" }, "keeper", { thumbs: "up", pinned: true });
    mod!.flushHistoryPersist();
    const real = Storage.prototype.setItem;
    let calls = 0;
    Storage.prototype.setItem = function (k: string, v: string) {
      calls++;
      if (calls === 1) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    };
    try {
      expect(() => {
        addDone(s1, base, "another");
        mod!.flushHistoryPersist();
      }).not.toThrow();
    } finally {
      Storage.prototype.setItem = real;
    }
    const s2 = await freshStore();
    expect(s2.getState().cards.some((c) => c.content === "keeper")).toBe(true);
  });
});
