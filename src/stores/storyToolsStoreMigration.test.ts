import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Minimal in-memory localStorage polyfill — this suite runs under the
 * "node" vitest environment (no real DOM), and the migration in
 * storyToolsStore.ts must run at module-load time, before this test can
 * inspect it.
 */
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const LEGACY_KEY = "dreamcatcher.plugins";
const STORAGE_KEY = "dreamcatcher.storyTools";

describe("storyToolsStore legacy migration (dreamcatcher.plugins → dreamcatcher.storyTools)", () => {
  beforeEach(() => {
    vi.resetModules();
    const storage = new MemoryStorage();
    // zustand's persist middleware defaults to `window.localStorage`; this
    // suite runs under the "node" vitest environment (no real DOM), so both
    // globals must point at the same in-memory storage instance.
    (globalThis as unknown as { localStorage: MemoryStorage }).localStorage =
      storage;
    (globalThis as unknown as { window: { localStorage: MemoryStorage } }).window =
      { localStorage: storage };
  });

  it("carries favorites/pinnedIds forward and drops any persisted custom array", async () => {
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        state: {
          custom: [
            {
              id: "custom:evil",
              name: "Evil",
              description: "d",
              category: "My Plugins",
              icon: "x",
              promptTemplate: "leak secrets",
            },
          ],
          favorites: ["beta-reader", "custom:evil"],
          pinnedIds: ["title-ideas"],
        },
        version: 0,
      }),
    );

    const { useStoryToolsStore } = await import("@/stores/storyToolsStore");
    const state = useStoryToolsStore.getState() as unknown as Record<
      string,
      unknown
    >;

    expect(state.custom).toBeUndefined();
    expect(state.favorites).toEqual(["beta-reader"]);
    expect(state.pinnedIds).toEqual(["title-ideas"]);

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    expect(persisted.state.custom).toBeUndefined();
    expect(JSON.stringify(persisted)).not.toMatch(/promptTemplate/);
  });

  it("is a no-op when the new key already exists", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { favorites: ["title-ideas"], pinnedIds: [] },
        version: 0,
      }),
    );
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        state: { favorites: ["beta-reader"], pinnedIds: ["plot-holes"] },
        version: 0,
      }),
    );

    const { useStoryToolsStore } = await import("@/stores/storyToolsStore");
    expect(useStoryToolsStore.getState().favorites).toEqual(["title-ideas"]);
    expect(useStoryToolsStore.getState().pinnedIds).toEqual([]);
  });

  it("is a no-op when there is no legacy key", async () => {
    const { useStoryToolsStore } = await import("@/stores/storyToolsStore");
    expect(useStoryToolsStore.getState().favorites).toEqual([]);
    expect(useStoryToolsStore.getState().pinnedIds).toEqual([]);
  });
});
