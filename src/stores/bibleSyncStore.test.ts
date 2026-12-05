import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DISMISSED_STORAGE_PREFIX, useBibleSyncStore } from "@/stores/bibleSyncStore";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";

function item(
  id: string,
  key: string | undefined,
  kind: BibleSyncReviewItem["kind"] = "update",
): BibleSyncReviewItem {
  return { id, key, kind, title: "t", detail: "d", payload: {}, createdAt: 1 };
}

describe("bibleSyncStore", () => {
  beforeEach(() => useBibleSyncStore.getState().clear());

  it("enqueues items and dismisses by id", () => {
    const s = useBibleSyncStore.getState();
    s.enqueue([item("a", "k1"), item("b", "k2")]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([
      "a",
      "b",
    ]);
    useBibleSyncStore.getState().dismiss("a");
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([
      "b",
    ]);
  });

  it("dedupes by key across runs and within a batch", () => {
    const s = useBibleSyncStore.getState();
    s.enqueue([item("a", "update|c1|personality")]);
    useBibleSyncStore
      .getState()
      .enqueue([
        item("b", "update|c1|personality"),
        item("c", "promote|kael|character:protagonist", "promote"),
        item("d", "promote|kael|character:protagonist", "promote"),
      ]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([
      "a",
      "c",
    ]);
  });

  it("dedupes by id when key is missing", () => {
    const s = useBibleSyncStore.getState();
    s.enqueue([item("a", undefined)]);
    useBibleSyncStore.getState().enqueue([item("a", undefined), item("z", undefined)]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual([
      "a",
      "z",
    ]);
  });

  it("clear empties the queue", () => {
    useBibleSyncStore.getState().enqueue([item("a", "k")]);
    useBibleSyncStore.getState().clear();
    expect(useBibleSyncStore.getState().reviewQueue).toEqual([]);
  });
});

describe("bibleSyncStore dismissed memory (N2-M4)", () => {
  class MemoryStorage {
    map = new Map<string, string>();
    getItem(k: string) {
      return this.map.has(k) ? this.map.get(k)! : null;
    }
    setItem(k: string, v: string) {
      this.map.set(k, String(v));
    }
    removeItem(k: string) {
      this.map.delete(k);
    }
    clear() {
      this.map.clear();
    }
    key(i: number) {
      return [...this.map.keys()][i] ?? null;
    }
    get length() {
      return this.map.size;
    }
  }
  let storage: MemoryStorage;
  const g = globalThis as unknown as { localStorage?: MemoryStorage };
  let prev: MemoryStorage | undefined;

  const pitem = (id: string, key: string, projectId: string | null) => ({
    ...item(id, key, "ambiguous"),
    projectId,
  });

  beforeEach(() => {
    prev = g.localStorage;
    storage = new MemoryStorage();
    g.localStorage = storage;
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
  });
  afterEach(() => {
    g.localStorage = prev;
  });

  it("dismiss remembers the key per project; enqueue skips it", () => {
    const s = useBibleSyncStore.getState();
    s.enqueue([pitem("a", "ambiguous|brin|character:supporting", "p1")]);
    useBibleSyncStore.getState().dismiss("a");
    expect(useBibleSyncStore.getState().reviewQueue).toEqual([]);
    expect(useBibleSyncStore.getState().dismissedKeys.p1).toEqual([
      "ambiguous|brin|character:supporting",
    ]);
    useBibleSyncStore
      .getState()
      .enqueue([
        pitem("b", "ambiguous|brin|character:supporting", "p1"),
        pitem("c", "ambiguous|tamsin|character:supporting", "p1"),
      ]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual(["c"]);
    expect(
      useBibleSyncStore.getState().isDismissed("p1", "ambiguous|brin|character:supporting"),
    ).toBe(true);
  });

  it("is scoped per project", () => {
    useBibleSyncStore.getState().enqueue([pitem("a", "k-brin", "p1")]);
    useBibleSyncStore.getState().dismiss("a");
    useBibleSyncStore.getState().enqueue([pitem("b", "k-brin", "p2")]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual(["b"]);
    expect(useBibleSyncStore.getState().isDismissed("p2", "k-brin")).toBe(false);
  });

  it("persists to localStorage keyed by projectId and reloads after a restart", () => {
    useBibleSyncStore.getState().enqueue([pitem("a", "k-brin", "p1")]);
    useBibleSyncStore.getState().dismiss("a");
    expect(JSON.parse(storage.getItem(`${DISMISSED_STORAGE_PREFIX}p1`)!)).toEqual([
      "k-brin",
    ]);
    // Simulate an app restart: in-memory state is gone, storage remains.
    useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {} });
    useBibleSyncStore.getState().enqueue([pitem("b", "k-brin", "p1"), pitem("c", "k-x", "p1")]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual(["c"]);
  });

  it("enqueue returns the number of items actually added (N3-M5)", () => {
    expect(
      useBibleSyncStore.getState().enqueue([pitem("a", "k1", "p1"), pitem("b", "k1", "p1")]),
    ).toBe(1);
    expect(useBibleSyncStore.getState().enqueue([pitem("c", "k1", "p1")])).toBe(0);
    useBibleSyncStore.getState().enqueue([pitem("d", "k-dis", "p1")]);
    useBibleSyncStore.getState().dismiss("d");
    expect(
      useBibleSyncStore.getState().enqueue([pitem("e", "k-dis", "p1"), pitem("f", "k2", "p1")]),
    ).toBe(1);
  });

  it("clearDismissed forgets a project's dismissals", () => {
    useBibleSyncStore.getState().enqueue([pitem("a", "k-brin", "p1")]);
    useBibleSyncStore.getState().dismiss("a");
    useBibleSyncStore.getState().clearDismissed("p1");
    expect(storage.getItem(`${DISMISSED_STORAGE_PREFIX}p1`)).toBeNull();
    useBibleSyncStore.getState().enqueue([pitem("b", "k-brin", "p1")]);
    expect(useBibleSyncStore.getState().reviewQueue.map((i) => i.id)).toEqual(["b"]);
  });

  it("works without localStorage (memory only)", () => {
    g.localStorage = undefined;
    useBibleSyncStore.getState().enqueue([pitem("a", "k-brin", "p1")]);
    useBibleSyncStore.getState().dismiss("a");
    useBibleSyncStore.getState().enqueue([pitem("b", "k-brin", "p1")]);
    expect(useBibleSyncStore.getState().reviewQueue).toEqual([]);
  });
});
