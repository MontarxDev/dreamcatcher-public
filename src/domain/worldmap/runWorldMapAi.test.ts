import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";
import {
  contentFromHistoryCard,
  finishWorldMapAiApply,
  isWorldMapAiAutoApply,
  locationExcludeIds,
  worldMapAiHistoryLabel,
} from "@/domain/worldmap/runWorldMapAi";
import { useHistoryStore } from "@/stores/historyStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

vi.mock("@/stores/toastStore", () => ({
  toast: vi.fn(),
}));

describe("runWorldMapAi helpers", () => {
  beforeEach(() => {
    useHistoryStore.setState({ cards: [], activeAbort: null });
  });

  it("builds location chiclet exclude ids so Journey does not re-list board places", () => {
    expect(
      locationExcludeIds([
        { id: "loc-a", name: "Forest", notes: "" },
        { id: "loc-b", name: "Castle", notes: "keep" },
        { id: "", name: "bad", notes: "" },
      ]),
    ).toEqual(["location:loc-a", "location:loc-b"]);
  });

  it("reads model text from History card id (runGeneration returns id, not content)", () => {
    const id = useHistoryStore.getState().addPending({
      projectId: "p1",
      tool: "worldmap",
      label: "World Map • Arrange & connect",
      promptSummary: "arrange",
    });
    useHistoryStore.getState().completeCard(
      id,
      JSON.stringify({
        summary: "ok",
        nodes: [{ name: "Forest", x: 1, y: 2 }],
        edges: [],
      }),
    );
    const content = contentFromHistoryCard(id);
    expect(content).toContain("Forest");
    // Card id itself is never valid layout JSON
    expect(contentFromHistoryCard("missing-id")).toBe("");
  });
});

describe("worldmap apply mode (auto | history-only)", () => {
  beforeEach(() => {
    useWorldMapStore.setState({
      byProject: {},
      lastAiSnapshotByProject: {},
      aiApplyModeByProject: {},
    });
  });

  it("defaults auto-apply on (product lock)", () => {
    expect(isWorldMapAiAutoApply("auto")).toBe(true);
    expect(isWorldMapAiAutoApply("history-only")).toBe(false);
    expect(useWorldMapStore.getState().getAiApplyMode("p1")).toBe("auto");
  });

  it("labels History cards for auto vs history-only", () => {
    expect(worldMapAiHistoryLabel("layout", "auto")).toBe(
      "World Map • Layout applied",
    );
    expect(worldMapAiHistoryLabel("journey", "auto")).toBe(
      "World Map • Journey applied",
    );
    expect(worldMapAiHistoryLabel("arrange", "auto")).toBe(
      "World Map • Arrange & connect",
    );
    expect(worldMapAiHistoryLabel("layout", "history-only")).toBe(
      "World Map • Layout suggestion",
    );
    expect(worldMapAiHistoryLabel("journey", "history-only")).toBe(
      "World Map • Journey suggestion",
    );
    expect(worldMapAiHistoryLabel("arrange", "history-only")).toBe(
      "World Map • Arrange suggestion",
    );
  });

  it("setAiApplyMode is per-project", () => {
    useWorldMapStore.getState().setAiApplyMode("p1", "history-only");
    expect(useWorldMapStore.getState().getAiApplyMode("p1")).toBe(
      "history-only",
    );
    expect(useWorldMapStore.getState().getAiApplyMode("p2")).toBe("auto");
    useWorldMapStore.getState().setAiApplyMode("p1", "auto");
    expect(useWorldMapStore.getState().getAiApplyMode("p1")).toBe("auto");
  });

  it("auto mode mutates map and records session Undo snapshot", () => {
    const projectId = "p-auto";
    const before = emptyProjectWorldMap();
    useWorldMapStore.getState().setMap(projectId, before);

    const next = {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 40, y: 60 }],
    };
    const applied = finishWorldMapAiApply(
      projectId,
      {
        map: next,
        moved: 1,
        connected: 0,
        journeyApplied: false,
        skipped: [],
        edgesDroppedNoHow: 0,
        summary: "layout",
      },
      "auto",
    );

    expect(applied).not.toBeNull();
    expect(applied?.moved).toBe(1);
    expect(useWorldMapStore.getState().getMap(projectId).nodes).toEqual(
      next.nodes,
    );
    expect(useWorldMapStore.getState().hasAiSnapshot(projectId)).toBe(true);
  });

  it("keeps a stack of AI undo snapshots (pop restores prior maps)", () => {
    const projectId = "p-stack";
    useWorldMapStore.getState().setMap(projectId, {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 0, y: 0 }],
    });

    const mid = {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 10, y: 10 }],
    };
    const late = {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 99, y: 99 }],
    };

    finishWorldMapAiApply(
      projectId,
      {
        map: mid,
        moved: 1,
        connected: 0,
        journeyApplied: false,
        skipped: [],
        edgesDroppedNoHow: 0,
        summary: "a",
      },
      "auto",
    );
    finishWorldMapAiApply(
      projectId,
      {
        map: late,
        moved: 1,
        connected: 0,
        journeyApplied: false,
        skipped: [],
        edgesDroppedNoHow: 0,
        summary: "b",
      },
      "auto",
    );

    expect(useWorldMapStore.getState().getMap(projectId).nodes[0]?.x).toBe(99);
    expect(useWorldMapStore.getState().undoLastAiMap(projectId)).toBe(true);
    expect(useWorldMapStore.getState().getMap(projectId).nodes[0]?.x).toBe(10);
    expect(useWorldMapStore.getState().undoLastAiMap(projectId)).toBe(true);
    expect(useWorldMapStore.getState().getMap(projectId).nodes[0]?.x).toBe(0);
    expect(useWorldMapStore.getState().hasAiSnapshot(projectId)).toBe(false);
    expect(useWorldMapStore.getState().undoLastAiMap(projectId)).toBe(false);
  });

  it("history-only mode does not mutate map or create Undo snapshot", () => {
    const projectId = "p-hist";
    const before = {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 10, y: 20 }],
    };
    useWorldMapStore.getState().setMap(projectId, before);

    const next = {
      ...emptyProjectWorldMap(),
      nodes: [{ locationId: "loc-1", x: 999, y: 999 }],
      edges: [
        {
          id: "edge-1",
          sourceLocationId: "loc-1",
          targetLocationId: "loc-2",
          kind: "road" as const,
          label: "path",
        },
      ],
    };
    const applied = finishWorldMapAiApply(
      projectId,
      {
        map: next,
        moved: 1,
        connected: 1,
        journeyApplied: false,
        skipped: [],
        edgesDroppedNoHow: 0,
        summary: "journey",
      },
      "history-only",
    );

    expect(applied).toBeNull();
    const map = useWorldMapStore.getState().getMap(projectId);
    expect(map.nodes).toEqual(before.nodes);
    expect(map.edges).toEqual([]);
    expect(useWorldMapStore.getState().hasAiSnapshot(projectId)).toBe(false);
  });

  it("auto mode with nothing usable leaves map unchanged and returns null", () => {
    const projectId = "p-empty";
    const before = emptyProjectWorldMap();
    useWorldMapStore.getState().setMap(projectId, before);

    const applied = finishWorldMapAiApply(
      projectId,
      {
        map: before,
        moved: 0,
        connected: 0,
        journeyApplied: false,
        skipped: ["Atlantis"],
        edgesDroppedNoHow: 0,
        summary: "",
      },
      "auto",
    );

    expect(applied).toBeNull();
    expect(useWorldMapStore.getState().getMap(projectId).nodes).toEqual([]);
    expect(useWorldMapStore.getState().hasAiSnapshot(projectId)).toBe(false);
  });

  it("history-only with nothing usable still does not mutate", () => {
    const projectId = "p-empty-hist";
    useWorldMapStore.getState().setMap(projectId, emptyProjectWorldMap());

    const applied = finishWorldMapAiApply(
      projectId,
      {
        map: emptyProjectWorldMap(),
        moved: 0,
        connected: 0,
        journeyApplied: false,
        skipped: [],
        edgesDroppedNoHow: 0,
        summary: "",
      },
      "history-only",
    );

    expect(applied).toBeNull();
    expect(useWorldMapStore.getState().hasAiSnapshot(projectId)).toBe(false);
  });
});
