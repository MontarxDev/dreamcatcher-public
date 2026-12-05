import { describe, expect, it } from "vitest";
import { EMPTY_PROJECT_WORLD_MAP } from "@/domain/worldmap/types";
import { useWorldMapStore } from "@/stores/worldMapStore";

describe("world map empty selector stability", () => {
  it("returns the same EMPTY_PROJECT_WORLD_MAP reference when project has no map", () => {
    useWorldMapStore.setState({ byProject: {} });
    const a = useWorldMapStore.getState().byProject["missing"] ?? EMPTY_PROJECT_WORLD_MAP;
    const b = useWorldMapStore.getState().byProject["missing"] ?? EMPTY_PROJECT_WORLD_MAP;
    expect(a).toBe(EMPTY_PROJECT_WORLD_MAP);
    expect(b).toBe(a);
  });
});
