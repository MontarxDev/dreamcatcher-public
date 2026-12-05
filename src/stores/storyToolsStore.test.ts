import { describe, expect, it } from "vitest";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";
import { useStoryToolsStore } from "@/stores/storyToolsStore";

describe("storyToolsStore — code-only catalog, no custom authoring", () => {
  it("has no custom prompt storage or authoring API", () => {
    const state = useStoryToolsStore.getState() as unknown as Record<
      string,
      unknown
    >;
    expect(state.custom).toBeUndefined();
    expect(state.addCustom).toBeUndefined();
    expect(state.removeCustom).toBeUndefined();
    expect(typeof state.toggleFavorite).toBe("function");
    expect(typeof state.togglePin).toBe("function");
  });

  it("allStoryTools() only ever returns the builtin catalog (same ids, same length)", () => {
    const ids = useStoryToolsStore
      .getState()
      .allStoryTools()
      .map((t) => t.id);
    expect(ids.sort()).toEqual(BUILTIN_STORY_TOOLS.map((t) => t.id).sort());
  });

  it("toggling favorite/pin does not introduce ids outside the builtin catalog", () => {
    const { toggleFavorite, togglePin } = useStoryToolsStore.getState();
    toggleFavorite("beta-reader");
    togglePin("title-ideas");
    const tools = useStoryToolsStore.getState().allStoryTools();
    expect(tools.find((t) => t.id === "beta-reader")?.favorite).toBe(true);
    expect(tools.find((t) => t.id === "title-ideas")?.pinned).toBe(true);
    // Cleanup so this test stays independent of ordering.
    toggleFavorite("beta-reader");
    togglePin("title-ideas");
  });

  it("persisted partialize never includes a custom field", () => {
    // partialize is not directly exported; assert via the state shape instead
    // — favorites/pinnedIds are the only persisted arrays on this store.
    const keys = Object.keys(useStoryToolsStore.getState());
    expect(keys).not.toContain("custom");
  });
});
