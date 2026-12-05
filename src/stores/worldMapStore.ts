import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BibleLocation } from "@/domain/bible/types";
import {
  connectLocations,
  ensureMap,
  pruneOrphanEdges,
  removeEdge,
  removeJourney,
  removeNodeFromMap,
  syncLocationsOntoMap,
  updateEdge,
  upsertJourney,
  upsertNode,
} from "@/domain/worldmap/layout";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";
import {
  emptyProjectWorldMap,
  newJourneyId,
  type ProjectWorldMap,
  type WorldMapAiApplyMode,
  type WorldMapEdgeKind,
  type WorldMapJourney,
  type WorldMapViewport,
} from "@/domain/worldmap/types";

/** Max session undo depth for AI map applies (newest at end). */
export const WORLD_MAP_AI_UNDO_DEPTH = 5;

type WorldMapStore = {
  byProject: Record<string, ProjectWorldMap>;
  /**
   * Session-only pre-AI map snapshot stacks (not persisted).
   * Each project keeps up to {@link WORLD_MAP_AI_UNDO_DEPTH} maps; undo pops.
   */
  lastAiSnapshotByProject: Record<string, ProjectWorldMap[] | undefined>;
  /**
   * Per-project AI apply preference (persisted). Default `auto` keeps
   * auto-apply + session Undo; `history-only` defers map mutate until Re-apply.
   */
  aiApplyModeByProject: Record<string, WorldMapAiApplyMode>;
  getAiApplyMode: (projectId: string | null | undefined) => WorldMapAiApplyMode;
  setAiApplyMode: (
    projectId: string,
    mode: WorldMapAiApplyMode,
  ) => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  ensureProject: (projectId: string) => void;
  getMap: (projectId: string | null) => ProjectWorldMap;
  setMap: (projectId: string, map: ProjectWorldMap) => void;
  /** Push current map onto the AI undo stack (session undo). */
  pushAiSnapshot: (projectId: string) => void;
  /** Pop and restore last AI snapshot; returns false if stack empty. */
  undoLastAiMap: (projectId: string) => boolean;
  hasAiSnapshot: (projectId: string | null) => boolean;
  syncFromBible: (projectId: string, locations: BibleLocation[]) => void;
  moveNode: (
    projectId: string,
    locationId: string,
    x: number,
    y: number,
  ) => void;
  unpin: (projectId: string, locationId: string) => void;
  connect: (
    projectId: string,
    sourceLocationId: string,
    targetLocationId: string,
    kind?: WorldMapEdgeKind,
    label?: string,
  ) => void;
  patchEdge: (
    projectId: string,
    edgeId: string,
    patch: { kind?: WorldMapEdgeKind; label?: string },
  ) => void;
  deleteEdge: (projectId: string, edgeId: string) => void;
  setViewport: (projectId: string, viewport: WorldMapViewport) => void;
  setBackground: (
    projectId: string,
    patch: {
      backgroundImageId?: string | null;
      backgroundOpacity?: number;
      backgroundLocked?: boolean;
    },
  ) => void;
  setShowJourney: (projectId: string, show: boolean) => void;
  setActiveJourney: (projectId: string, journeyId: string | undefined) => void;
  saveJourney: (projectId: string, journey: WorldMapJourney) => void;
  deleteJourney: (projectId: string, journeyId: string) => void;
  createJourney: (projectId: string, title?: string) => string;
  prune: (projectId: string, locations: BibleLocation[]) => void;
};

export const useWorldMapStore = create<WorldMapStore>()(
  persist(
    (set, get) => ({
      byProject: {},
      lastAiSnapshotByProject: {},
      aiApplyModeByProject: {},
      getAiApplyMode: (projectId) => {
        if (!projectId) return "auto";
        const m = get().aiApplyModeByProject[projectId];
        return m === "history-only" ? "history-only" : "auto";
      },
      setAiApplyMode: (projectId, mode) => {
        if (!projectId) return;
        set((s) => ({
          aiApplyModeByProject: {
            ...s.aiApplyModeByProject,
            [projectId]: mode === "history-only" ? "history-only" : "auto",
          },
        }));
      },
      panelOpen: false,
      setPanelOpen: (open) => {
        if (open) closePeerOverlays("worldMap");
        set({ panelOpen: open });
      },
      ensureProject: (projectId) => {
        if (get().byProject[projectId]) return;
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: emptyProjectWorldMap(),
          },
        }));
      },
      getMap: (projectId) => {
        if (!projectId) return emptyProjectWorldMap();
        return ensureMap(get().byProject[projectId]);
      },
      setMap: (projectId, map) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: { ...s.byProject, [projectId]: ensureMap(map) },
        }));
      },
      pushAiSnapshot: (projectId) => {
        const map = structuredClone(get().getMap(projectId));
        set((s) => {
          const prev = s.lastAiSnapshotByProject[projectId] ?? [];
          const stack = [...prev, map].slice(-WORLD_MAP_AI_UNDO_DEPTH);
          return {
            lastAiSnapshotByProject: {
              ...s.lastAiSnapshotByProject,
              [projectId]: stack,
            },
          };
        });
      },
      undoLastAiMap: (projectId) => {
        const stack = get().lastAiSnapshotByProject[projectId];
        if (!stack?.length) return false;
        const snap = stack[stack.length - 1]!;
        const rest = stack.slice(0, -1);
        get().setMap(projectId, structuredClone(snap));
        set((s) => {
          const next = { ...s.lastAiSnapshotByProject };
          if (rest.length === 0) delete next[projectId];
          else next[projectId] = rest;
          return { lastAiSnapshotByProject: next };
        });
        return true;
      },
      hasAiSnapshot: (projectId) => {
        if (!projectId) return false;
        return (get().lastAiSnapshotByProject[projectId]?.length ?? 0) > 0;
      },
      syncFromBible: (projectId, locations) => {
        get().ensureProject(projectId);
        const next = syncLocationsOntoMap(get().getMap(projectId), locations);
        get().setMap(projectId, next);
      },
      moveNode: (projectId, locationId, x, y) => {
        get().setMap(projectId, upsertNode(get().getMap(projectId), locationId, x, y));
      },
      unpin: (projectId, locationId) => {
        get().setMap(
          projectId,
          removeNodeFromMap(get().getMap(projectId), locationId),
        );
      },
      connect: (projectId, source, target, kind = "road", label) => {
        get().setMap(
          projectId,
          connectLocations(get().getMap(projectId), source, target, kind, label),
        );
      },
      patchEdge: (projectId, edgeId, patch) => {
        get().setMap(
          projectId,
          updateEdge(get().getMap(projectId), edgeId, patch),
        );
      },
      deleteEdge: (projectId, edgeId) => {
        get().setMap(projectId, removeEdge(get().getMap(projectId), edgeId));
      },
      setViewport: (projectId, viewport) => {
        get().setMap(projectId, { ...get().getMap(projectId), viewport });
      },
      setBackground: (projectId, patch) => {
        const map = get().getMap(projectId);
        const next = { ...map };
        if ("backgroundImageId" in patch) {
          if (patch.backgroundImageId == null) {
            delete next.backgroundImageId;
          } else {
            next.backgroundImageId = patch.backgroundImageId;
          }
        }
        if (patch.backgroundOpacity != null) {
          next.backgroundOpacity = patch.backgroundOpacity;
        }
        if (patch.backgroundLocked != null) {
          next.backgroundLocked = patch.backgroundLocked;
        }
        get().setMap(projectId, next);
      },
      setShowJourney: (projectId, show) => {
        get().setMap(projectId, { ...get().getMap(projectId), showJourney: show });
      },
      setActiveJourney: (projectId, journeyId) => {
        get().setMap(projectId, {
          ...get().getMap(projectId),
          activeJourneyId: journeyId,
        });
      },
      saveJourney: (projectId, journey) => {
        get().setMap(projectId, upsertJourney(get().getMap(projectId), journey));
      },
      deleteJourney: (projectId, journeyId) => {
        get().setMap(
          projectId,
          removeJourney(get().getMap(projectId), journeyId),
        );
      },
      createJourney: (projectId, title = "Main journey") => {
        const id = newJourneyId();
        get().saveJourney(projectId, {
          id,
          title,
          stopLocationIds: [],
        });
        get().setActiveJourney(projectId, id);
        return id;
      },
      prune: (projectId, locations) => {
        get().setMap(
          projectId,
          pruneOrphanEdges(get().getMap(projectId), locations),
        );
      },
    }),
    {
      name: "dreamcatcher.worldmap",
      // Snapshots + panelOpen are session-only; maps + per-project apply mode persist.
      partialize: (s) => ({
        byProject: s.byProject,
        aiApplyModeByProject: s.aiApplyModeByProject,
      }),
      // Migrate pre-P2-23 global `aiApplyMode` → empty per-project map (default auto).
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WorldMapStore> & {
          aiApplyMode?: WorldMapAiApplyMode;
        };
        const { aiApplyMode: _legacy, ...rest } = p;
        return {
          ...current,
          ...rest,
          aiApplyModeByProject:
            p.aiApplyModeByProject && typeof p.aiApplyModeByProject === "object"
              ? p.aiApplyModeByProject
              : {},
        };
      },
    },
  ),
);

registerOverlayCloser("worldMap", () =>
  useWorldMapStore.getState().setPanelOpen(false),
);
