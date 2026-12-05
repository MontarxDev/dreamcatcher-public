import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_TOOLBAR_PINS } from "@/domain/shell/toolbarLayout";
import { useToolbarLayoutStore } from "@/stores/toolbarLayoutStore";

describe("toolbarLayoutStore", () => {
  beforeEach(() => {
    useToolbarLayoutStore.getState().resetToDefaults();
  });

  it("starts with default pins", () => {
    expect(useToolbarLayoutStore.getState().pinnedToolIds).toEqual(
      DEFAULT_TOOLBAR_PINS,
    );
  });

  it("pin appends and isPinned reflects state", () => {
    const { pin, isPinned } = useToolbarLayoutStore.getState();
    pin("canvas");
    expect(useToolbarLayoutStore.getState().pinnedToolIds).toContain("canvas");
    expect(isPinned("canvas")).toBe(true);
    expect(isPinned("worldMap")).toBe(false);
  });

  it("unpin removes a pin", () => {
    useToolbarLayoutStore.getState().unpin("write");
    expect(useToolbarLayoutStore.getState().pinnedToolIds).not.toContain(
      "write",
    );
  });

  it("move reorders pins", () => {
    useToolbarLayoutStore.getState().move(0, 2);
    const ids = useToolbarLayoutStore.getState().pinnedToolIds;
    expect(ids[0]).toBe("rewrite");
    expect(ids[2]).toBe("write");
  });

  it("setPinnedToolIds normalizes unknown and duplicate ids", () => {
    useToolbarLayoutStore
      .getState()
      .setPinnedToolIds(["write", "bogus" as never, "write", "analyze"]);
    expect(useToolbarLayoutStore.getState().pinnedToolIds).toEqual([
      "write",
      "analyze",
    ]);
  });

  it("resetToDefaults restores calm strip", () => {
    useToolbarLayoutStore.getState().pin("worldMap");
    useToolbarLayoutStore.getState().resetToDefaults();
    expect(useToolbarLayoutStore.getState().pinnedToolIds).toEqual(
      DEFAULT_TOOLBAR_PINS,
    );
  });
});
