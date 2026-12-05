import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { PickImageDialog } from "@/components/images/PickImageDialog";
import { newId, type BibleLocation } from "@/domain/bible/types";
import {
  arrangeAndConnectWorldMap,
  suggestWorldMapJourney,
  suggestWorldMapLayout,
} from "@/domain/worldmap/runWorldMapAi";
import { formatEdgeLabel } from "@/domain/worldmap/parseWorldMapAi";
import { findEdgeBetween } from "@/domain/worldmap/layout";
import {
  EMPTY_PROJECT_WORLD_MAP,
  type WorldMapEdgeKind,
} from "@/domain/worldmap/types";
import { cn } from "@/lib/utils";
import { useBibleStore } from "@/stores/bibleStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { useCanUseAi } from "@/ai/canUseAi";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import {
  Map as MapIcon,
  Plus,
  Route,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const EDGE_KINDS: WorldMapEdgeKind[] = ["road", "sea", "portal", "other"];

type LocNodeData = {
  location: BibleLocation;
  selected: boolean;
};

function LocationNode({ data }: NodeProps) {
  const d = data as LocNodeData;
  return (
    <div
      className={cn(
        "min-w-[9rem] max-w-[12rem] rounded-xl border bg-[var(--dc-panel-solid,#fff)] px-3 py-2 shadow-md",
        d.selected
          ? "border-[var(--dc-accent)] ring-2 ring-[var(--dc-accent)]/40"
          : "border-[var(--dc-border)]",
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-[var(--dc-accent)]" />
      <div className="flex items-start gap-2">
        {d.location.referenceImageId ? (
          <RepoImageThumb
            imageId={d.location.referenceImageId}
            alt=""
            enableLightbox={false}
            imgClassName="size-8 rounded object-cover"
          />
        ) : (
          <span className="flex size-8 items-center justify-center rounded bg-[var(--dc-tool-bar)] text-[var(--dc-ink-muted)]">
            <MapIcon className="size-3.5" />
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {d.location.name || "Unnamed"}
          </p>
          {d.location.notes.trim() ? (
            <p className="line-clamp-2 text-xs text-[var(--dc-ink-muted)]">
              {d.location.notes}
            </p>
          ) : null}
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[var(--dc-accent)]" />
    </div>
  );
}

const nodeTypes = { location: LocationNode };

function MapCanvas() {
  const projectId = useProjectStore((s) => s.activeProjectId);
  const bibleData = useBibleStore((s) => s.data);
  const setBibleData = useBibleStore((s) => s.setData);
  const openBible = useBibleStore((s) => s.openModal);
  const locations = bibleData.world.locations;

  // Stable selector — never call getMap/ensureMap here (new object → React #185).
  const map = useWorldMapStore((s) =>
    projectId
      ? (s.byProject[projectId] ?? EMPTY_PROJECT_WORLD_MAP)
      : EMPTY_PROJECT_WORLD_MAP,
  );
  const syncFromBible = useWorldMapStore((s) => s.syncFromBible);
  const moveNode = useWorldMapStore((s) => s.moveNode);
  const unpin = useWorldMapStore((s) => s.unpin);
  const connect = useWorldMapStore((s) => s.connect);
  const patchEdge = useWorldMapStore((s) => s.patchEdge);
  const deleteEdge = useWorldMapStore((s) => s.deleteEdge);
  const setViewport = useWorldMapStore((s) => s.setViewport);
  const setBackground = useWorldMapStore((s) => s.setBackground);
  const setShowJourney = useWorldMapStore((s) => s.setShowJourney);
  const setActiveJourney = useWorldMapStore((s) => s.setActiveJourney);
  const saveJourney = useWorldMapStore((s) => s.saveJourney);
  const createJourney = useWorldMapStore((s) => s.createJourney);
  const deleteJourney = useWorldMapStore((s) => s.deleteJourney);
  const prune = useWorldMapStore((s) => s.prune);

  const resolveUrl = useImageRepoStore((s) => s.resolveUrl);
  const getCachedUrl = useImageRepoStore((s) => s.getCachedUrl);
  const canAi = useCanUseAi();
  const { fitView } = useReactFlow();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [edgeKind, setEdgeKind] = useState<WorldMapEdgeKind>("road");
  const [pickBg, setPickBg] = useState(false);
  const [bgUrl, setBgUrl] = useState<string | undefined>();
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    prune(projectId, locations);
  }, [projectId, locations, prune]);

  useEffect(() => {
    if (!map.backgroundImageId) {
      setBgUrl(undefined);
      return;
    }
    const cached = getCachedUrl(map.backgroundImageId);
    if (cached) {
      setBgUrl(cached);
      return;
    }
    void resolveUrl(map.backgroundImageId).then((u) => setBgUrl(u ?? undefined));
  }, [map.backgroundImageId, getCachedUrl, resolveUrl]);

  const locById = useMemo(() => {
    const m = new Map<string, BibleLocation>();
    for (const l of locations) m.set(l.id, l);
    return m;
  }, [locations]);

  const storeNodes: Node[] = useMemo(
    () =>
      map.nodes
        .filter((n) => locById.has(n.locationId))
        .map((n) => ({
          id: n.locationId,
          type: "location",
          position: { x: n.x, y: n.y },
          data: {
            location: locById.get(n.locationId)!,
            selected: selectedId === n.locationId,
          },
        })),
    [map.nodes, locById, selectedId],
  );

  const [nodes, setNodes] = useState<Node[]>(storeNodes);
  useEffect(() => {
    setNodes(storeNodes);
  }, [storeNodes]);

  const activeJourney = map.journeys.find((j) => j.id === map.activeJourneyId);

  const edges: Edge[] = useMemo(() => {
    const base: Edge[] = map.edges.map((e) => ({
      id: e.id,
      source: e.sourceLocationId,
      target: e.targetLocationId,
      label: formatEdgeLabel(e.kind, e.label),
      animated: e.kind === "portal",
      style: {
        stroke:
          e.kind === "sea"
            ? "#0ea5e9"
            : e.kind === "portal"
              ? "#a855f7"
              : e.kind === "road"
                ? "#78716c"
                : "#64748b",
        strokeWidth: selectedEdgeId === e.id ? 3 : 2,
      },
    }));
    if (map.showJourney && activeJourney && activeJourney.stopLocationIds.length > 1) {
      for (let i = 0; i < activeJourney.stopLocationIds.length - 1; i++) {
        const a = activeJourney.stopLocationIds[i];
        const b = activeJourney.stopLocationIds[i + 1];
        // Prefer real travel-how from stored edge; avoid bare "1→2" when we know how
        const hop = findEdgeBetween(map, a, b);
        const hopNote = activeJourney.stops?.find(
          (s) => s.locationId === a,
        )?.note;
        const journeyLabel = hop
          ? formatEdgeLabel(hop.kind, hop.label)
          : hopNote?.trim()
            ? hopNote.trim()
            : `Journey · leg ${i + 1}`;
        base.push({
          id: `journey-${activeJourney.id}-${i}`,
          source: a,
          target: b,
          animated: true,
          selectable: false,
          focusable: false,
          style: {
            stroke: "rgb(245 158 11)",
            strokeWidth: 3,
            strokeDasharray: "8 6",
          },
          label: journeyLabel,
        });
      }
    }
    return base;
  }, [map.edges, map.showJourney, activeJourney, selectedEdgeId, map]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      setNodes((nds) => applyNodeChanges(changes, nds));
      if (!projectId) return;
      for (const ch of changes) {
        if (
          ch.type === "position" &&
          ch.position &&
          ch.id &&
          ch.dragging === false
        ) {
          moveNode(projectId, ch.id, ch.position.x, ch.position.y);
        }
      }
    },
    [projectId, moveNode],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!projectId || !c.source || !c.target) return;
      connect(projectId, c.source, c.target, edgeKind);
      toast("Places connected", "success");
    },
    [projectId, connect, edgeKind],
  );

  const addLocation = () => {
    if (!projectId) return;
    const id = newId("loc");
    const loc: BibleLocation = {
      id,
      name: "New Location",
      notes: "",
    };
    setBibleData({
      ...bibleData,
      world: {
        ...bibleData.world,
        locations: [...bibleData.world.locations, loc],
      },
    });
    const offset = map.nodes.length * 40;
    moveNode(projectId, id, 280 + offset, 200 + offset);
    setSelectedId(id);
    toast("Location added", "success");
  };

  const onSync = () => {
    if (!projectId) return;
    syncFromBible(projectId, locations);
    toast("Synced locations from Story Bible", "success");
    requestAnimationFrame(() => fitView({ padding: 0.2 }));
  };

  const patchSelectedLocation = (patch: Partial<BibleLocation>) => {
    if (!selectedId) return;
    setBibleData({
      ...bibleData,
      world: {
        ...bibleData.world,
        locations: bibleData.world.locations.map((l) => {
          if (l.id !== selectedId) return l;
          const next = { ...l, ...patch };
          if ("referenceImageId" in patch && patch.referenceImageId == null) {
            delete next.referenceImageId;
          }
          return next;
        }),
      },
    });
  };

  const onUnpin = async () => {
    if (!projectId || !selectedId) return;
    const name =
      locById.get(selectedId)?.name.trim() || "this place";
    const ok = await requestConfirm({
      title: `Remove “${name}” from the map?`,
      description: "The location stays in Story Bible. You can Sync it back later.",
      confirmLabel: "Remove from map",
      mode: "generic",
    });
    if (!ok) return;
    unpin(projectId, selectedId);
    setSelectedId(null);
  };

  const selectedLoc = selectedId ? locById.get(selectedId) : undefined;
  const selectedEdge = map.edges.find((e) => e.id === selectedEdgeId);

  const hasAiSnapshot = useWorldMapStore((s) =>
    projectId
      ? (s.lastAiSnapshotByProject[projectId]?.length ?? 0) > 0
      : false,
  );
  const aiApplyMode = useWorldMapStore((s) =>
    projectId ? s.getAiApplyMode(projectId) : "auto",
  );
  const setAiApplyMode = useWorldMapStore((s) => s.setAiApplyMode);

  const runAi = async (kind: "arrange" | "layout" | "journey") => {
    setAiBusy(true);
    try {
      if (kind === "arrange") {
        await arrangeAndConnectWorldMap();
      } else if (kind === "layout") {
        await suggestWorldMapLayout();
      } else {
        await suggestWorldMapJourney();
      }
      // Fit after map mutates so moved pins stay in view
      requestAnimationFrame(() => {
        try {
          fitView({ padding: 0.2, duration: 300 });
        } catch {
          /* view not ready */
        }
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "AI failed", "error");
    } finally {
      setAiBusy(false);
    }
  };

  const onUndoAi = () => {
    if (!projectId) return;
    const ok = useWorldMapStore.getState().undoLastAiMap(projectId);
    toast(ok ? "World Map restored" : "Nothing to undo", ok ? "success" : "info");
    if (ok) {
      requestAnimationFrame(() => {
        try {
          fitView({ padding: 0.2, duration: 300 });
        } catch {
          /* ignore */
        }
      });
    }
  };

  if (!projectId) {
    return (
      <p className="p-8 text-center text-sm text-[var(--dc-ink-muted)]">
        Open a project to build your world map.
      </p>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative min-h-0 min-w-0 flex-1">
        {map.backgroundImageId && bgUrl ? (
          <div
            className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center"
            style={{
              backgroundImage: `url(${bgUrl})`,
              opacity: map.backgroundOpacity,
            }}
          />
        ) : null}
        <ReactFlow
          className="z-10 bg-transparent"
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onConnect={onConnect}
          onNodeClick={(_e: ReactMouseEvent, node: Node) => {
            setSelectedId(node.id);
            setSelectedEdgeId(null);
          }}
          onEdgeClick={(_e: ReactMouseEvent, edge: Edge) => {
            setSelectedEdgeId(edge.id);
            setSelectedId(null);
          }}
          onPaneClick={() => {
            setSelectedId(null);
            setSelectedEdgeId(null);
          }}
          onMoveEnd={(_e, vp) =>
            setViewport(projectId, {
              x: vp.x,
              y: vp.y,
              zoom: vp.zoom,
            })
          }
          defaultViewport={map.viewport}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1} color="#d4c8d8" />
          <Controls />
          {nodes.length >= 2 && (
            <MiniMap
              className="!bg-[var(--dc-panel)]"
              nodeColor={() => "#7dd3fc"}
              maskColor="rgb(0 0 0 / 0.08)"
            />
          )}
        </ReactFlow>

        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="pointer-events-auto max-w-sm rounded-2xl bg-[var(--dc-panel)] p-6 text-center shadow-lg">
              <p className="dc-serif text-xl">Map your world</p>
              <p className="mt-2 text-sm text-[var(--dc-ink-muted)]">
                Add places or sync locations from Story Bible to start the place
                graph.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Button type="button" size="sm" onClick={addLocation}>
                  Add place
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={onSync}>
                  Sync from Bible
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-[var(--dc-border)] bg-[var(--dc-panel)] p-3">
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" className="gap-1" onClick={addLocation}>
            <Plus className="size-3.5" />
            Place
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onSync}>
            Sync
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => fitView({ padding: 0.2 })}
          >
            Fit
          </Button>
        </div>

        <label className="text-xs font-medium text-[var(--dc-ink-muted)]">
          New connection kind
          <select
            className="mt-1 w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
            value={edgeKind}
            onChange={(e) => setEdgeKind(e.target.value as WorldMapEdgeKind)}
          >
            {EDGE_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-[var(--dc-ink-muted)]">
          Drag from one place handle to another to connect, then set the travel
          kind.
        </p>

        {selectedLoc && (
          <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
            <p className="text-xs font-semibold text-[var(--dc-ink-muted)]">
              Place
            </p>
            <input
              className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
              value={selectedLoc.name}
              onChange={(e) => patchSelectedLocation({ name: e.target.value })}
            />
            <VoiceTextarea
              aria-label="Location notes"
              fieldId={`worldmap-location-notes-${selectedLoc.id}`}
              className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
              value={selectedLoc.notes}
              placeholder="Notes"
              onValueChange={(v) => patchSelectedLocation({ notes: v })}
            />
            <div className="flex flex-wrap gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  openBible("world");
                }}
              >
                Open in Bible
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1 text-[var(--dc-danger-fg)]"
                onClick={() => void onUnpin()}
              >
                <Trash2 className="size-3.5" />
                Unpin
              </Button>
            </div>
            {activeJourney && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full gap-1"
                onClick={() => {
                  if (activeJourney.stopLocationIds.includes(selectedLoc.id)) {
                    return;
                  }
                  saveJourney(projectId, {
                    ...activeJourney,
                    stopLocationIds: [
                      ...activeJourney.stopLocationIds,
                      selectedLoc.id,
                    ],
                  });
                  toast("Added stop to journey", "success");
                }}
              >
                <Route className="size-3.5" />
                Add to journey
              </Button>
            )}
          </div>
        )}

        {selectedEdge && (
          <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
              Connection
            </p>
            <p className="text-xs text-[var(--dc-ink-muted)]">
              Map shows:{" "}
              <span className="font-medium text-[var(--dc-ink)]">
                {formatEdgeLabel(selectedEdge.kind, selectedEdge.label)}
              </span>
            </p>
            <select
              className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
              value={selectedEdge.kind}
              onChange={(e) =>
                patchEdge(projectId, selectedEdge.id, {
                  kind: e.target.value as WorldMapEdgeKind,
                })
              }
            >
              {EDGE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <input
              className={cn(
                "w-full rounded-lg border px-2 py-1.5 text-sm",
                selectedEdge.kind === "other" && !selectedEdge.label?.trim()
                  ? "border-amber-500"
                  : "border-[var(--dc-border)]",
              )}
              placeholder={
                selectedEdge.kind === "other"
                  ? "How / what (required) e.g. sky-whale, river barge"
                  : "How you travel e.g. King's Highway, coastal ferry"
              }
              value={selectedEdge.label ?? ""}
              onChange={(e) =>
                patchEdge(projectId, selectedEdge.id, {
                  label: e.target.value || undefined,
                })
              }
            />
            {selectedEdge.kind === "other" && !selectedEdge.label?.trim() && (
              <p className="text-xs text-[var(--dc-caution-text)]">
                Other needs a name for the method (what it is).
              </p>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-[var(--dc-danger-fg)]"
              onClick={() => {
                void (async () => {
                  const ok = await requestConfirm(
                    softDeleteCopy(
                      formatEdgeLabel(selectedEdge.kind, selectedEdge.label),
                    ),
                  );
                  if (!ok) return;
                  deleteEdge(projectId, selectedEdge.id);
                  setSelectedEdgeId(null);
                })();
              }}
            >
              Remove connection
            </Button>
          </div>
        )}

        <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--dc-ink-muted)]">
              Journey
            </p>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={map.showJourney}
                onChange={(e) => setShowJourney(projectId, e.target.checked)}
              />
              Show
            </label>
          </div>
          <select
            aria-label="Active journey"
            className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
            value={map.activeJourneyId ?? ""}
            onChange={(e) =>
              setActiveJourney(projectId, e.target.value || undefined)
            }
          >
            <option value="">No journey</option>
            {map.journeys.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => createJourney(projectId)}
            >
              New journey
            </Button>
            {activeJourney && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-[var(--dc-danger-fg)]"
                onClick={() => {
                  void (async () => {
                    const ok = await requestConfirm({
                      title: `Delete journey “${activeJourney.title}”?`,
                      description: "Stops are removed from the overlay only.",
                      confirmLabel: "Delete",
                      mode: "generic",
                    });
                    if (!ok) return;
                    deleteJourney(projectId, activeJourney.id);
                  })();
                }}
              >
                Delete
              </Button>
            )}
          </div>
          {activeJourney && (
            <ol className="list-decimal space-y-1 pl-4 text-xs">
              {activeJourney.stopLocationIds.map((id) => (
                <li key={id}>{locById.get(id)?.name || "Unknown"}</li>
              ))}
              {activeJourney.stopLocationIds.length === 0 && (
                <li className="list-none text-[var(--dc-ink-muted)]">
                  Select a place → Add to journey
                </li>
              )}
            </ol>
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
          <p className="text-xs font-semibold text-[var(--dc-ink-muted)]">
            Background map
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full"
            onClick={() => setPickBg(true)}
          >
            {map.backgroundImageId ? "Change image" : "Pick image"}
          </Button>
          {map.backgroundImageId && (
            <>
              <label className="block text-xs text-[var(--dc-ink-muted)]">
                Opacity
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  className="mt-1 w-full"
                  value={map.backgroundOpacity}
                  onChange={(e) =>
                    setBackground(projectId, {
                      backgroundOpacity: Number(e.target.value),
                    })
                  }
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full text-[var(--dc-danger-fg)]"
                onClick={() =>
                  setBackground(projectId, { backgroundImageId: null })
                }
              >
                Clear background
              </Button>
            </>
          )}
        </div>

        {(nodes.length > 0 || hasAiSnapshot) && (
        <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--dc-ink-muted)]">
              AI assist
            </p>
            <label
              className="flex items-center gap-1.5 text-xs text-[var(--dc-ink-muted)]"
              title="Auto applies to the map with session Undo. History only saves a card until you Re-apply."
            >
              <Settings2 className="size-3 shrink-0" aria-hidden />
              <span className="sr-only">AI apply mode</span>
              <select
                className="max-w-[9.5rem] rounded border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-1.5 py-0.5 text-xs text-[var(--dc-ink)]"
                value={aiApplyMode}
                onChange={(e) => {
                  if (!projectId) return;
                  setAiApplyMode(
                    projectId,
                    e.target.value === "history-only" ? "history-only" : "auto",
                  );
                }}
                aria-label="World Map AI apply mode"
              >
                <option value="auto">Auto-apply</option>
                <option value="history-only">History only</option>
              </select>
            </label>
          </div>
          <Button
            type="button"
            size="sm"
            className="w-full gap-1"
            disabled={!canAi || aiBusy}
            onClick={() => void runAi("arrange")}
          >
            <Sparkles className="size-3.5" />
            {aiBusy ? "Arranging…" : "Arrange & connect"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full gap-1"
            disabled={!canAi || aiBusy}
            onClick={() => void runAi("layout")}
          >
            <Sparkles className="size-3.5" />
            Suggest layout
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full gap-1"
            disabled={!canAi || aiBusy}
            onClick={() => void runAi("journey")}
          >
            <Sparkles className="size-3.5" />
            Suggest journey
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full"
            disabled={!hasAiSnapshot}
            onClick={onUndoAi}
          >
            Undo last AI map
          </Button>
          <p className="text-xs leading-relaxed text-[var(--dc-ink-muted)]">
            {aiApplyMode === "history-only"
              ? "History only writes a card — re-apply it when you want pins to move."
              : "Auto-apply moves pins and connections, and saves a History card. Undo restores the last layout."}
          </p>
        </div>
        )}
      </aside>

      <PickImageDialog
        open={pickBg}
        onClose={() => setPickBg(false)}
        onPick={(imageId) => {
          setBackground(projectId, { backgroundImageId: imageId });
          setPickBg(false);
        }}
      />
    </div>
  );
}

export function WorldMapPanel() {
  const open = useWorldMapStore((s) => s.panelOpen);
  const setOpen = useWorldMapStore((s) => s.setPanelOpen);

  if (!open) return null;

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      titleId="dc-world-map-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[min(94vh,70rem)] w-full max-w-[min(96vw,110rem)] flex-col overflow-hidden rounded-2xl bg-[var(--dc-surface)] text-[var(--dc-ink)] shadow-2xl"
    >
      <div data-dialog-header="" className="flex items-center justify-between gap-3 border-b border-[var(--dc-border)] px-4 py-3">
        <div>
          <h2 id="dc-world-map-title" className="dc-serif text-2xl">World Map</h2>
          <p className="text-sm text-[var(--dc-ink-muted)]">
            Place graph, journey path, and illustrated background for your story
            world.
          </p>
        </div>
        <button
          type="button"
          className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
          aria-label="Close"
          onClick={() => setOpen(false)}
        >
          <X className="size-5" />
        </button>
      </div>
      <ReactFlowProvider>
        <MapCanvas />
      </ReactFlowProvider>
    </OverlayDialog>
  );
}
