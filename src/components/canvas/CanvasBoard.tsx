import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import {
  generateCanvasTwist,
  generateOutlineFromCanvas,
} from "@/domain/tools/runStoryTools";
import { insertIntoEditor } from "@/lib/editorRegistry";
import { cn } from "@/lib/utils";
import {
  useCanvasStore,
  EMPTY_CANVAS_CARDS,
  type CanvasCard,
  type CanvasCardKind,
} from "@/stores/canvasStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useCanUseAi } from "@/ai/canUseAi";
import { useProjectStore } from "@/stores/projectStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { toast } from "@/stores/toastStore";
import { LayoutGrid, Plus, Sparkles, Trash2, X } from "lucide-react";

const KINDS: Array<{ id: CanvasCardKind; label: string }> = [
  { id: "character", label: "Character" },
  { id: "beat", label: "Beat" },
  { id: "theme", label: "Theme" },
  { id: "note", label: "Note" },
  { id: "image", label: "Image" },
];

/** Stable empty list — returning `[]` from a zustand selector causes infinite re-renders. */
export function CanvasBoard() {
  const open = useCanvasStore((s) => s.boardOpen);
  const setOpen = useCanvasStore((s) => s.setBoardOpen);
  const projectId = useProjectStore((s) => s.activeProjectId);
  const cards = useCanvasStore((s) => {
    if (!projectId) return EMPTY_CANVAS_CARDS;
    return s.byProject[projectId]?.cards ?? EMPTY_CANVAS_CARDS;
  });
  const addCard = useCanvasStore((s) => s.addCard);
  const updateCard = useCanvasStore((s) => s.updateCard);
  const softDeleteCanvasCard = useRecycleStore((s) => s.softDeleteCanvasCard);
  const moveCard = useCanvasStore((s) => s.moveCard);
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const dragRef = useRef<{
    id: string;
    ox: number;
    oy: number;
    sx: number;
    sy: number;
  } | null>(null);

  if (!open) return null;

  const onPointerDown = (e: ReactPointerEvent, card: CanvasCard) => {
    if ((e.target as HTMLElement).closest("[data-card-actions]")) return;
    dragRef.current = {
      id: card.id,
      ox: e.clientX,
      oy: e.clientY,
      sx: card.x,
      sy: card.y,
    };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d || !projectId) return;
    moveCard(
      projectId,
      d.id,
      Math.max(0, d.sx + (e.clientX - d.ox)),
      Math.max(0, d.sy + (e.clientY - d.oy)),
    );
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const runOutline = async () => {
    setError(null);
    try {
      const result = await generateOutlineFromCanvas();
      toast(
        result.needsConfirm
          ? `Outline in History (${result.chapters.length} chapters) — Confirm Apply to Plot outline`
          : "Outline in History — could not parse chapters",
        result.needsConfirm ? "success" : "info",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Outline failed");
    }
  };

  const runTwist = async () => {
    setError(null);
    try {
      await generateCanvasTwist();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Twist failed");
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      titleId="dc-canvas-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[min(94vh,70rem)] w-full max-w-[min(96vw,110rem)] flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] shadow-2xl"
    >
      <div data-dialog-header="" className="flex items-center justify-between border-b border-[var(--dc-border)] px-4 py-2">
        <h2 id="dc-canvas-title" className="dc-serif text-xl">Canvas</h2>
        <button
          type="button"
          className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
          onClick={() => setOpen(false)}
          aria-label="Close canvas"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside aria-label="Canvas tools" className="flex w-44 flex-col gap-2 border-r border-[var(--dc-border)] p-3">
          <p className="text-xs font-semibold uppercase text-[var(--dc-ink-muted)]">
            Add
          </p>
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              disabled={!projectId}
              onClick={() => projectId && addCard(projectId, k.id)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--dc-tool-bar)] disabled:opacity-40"
            >
              <Plus className="size-3.5" />
              {k.label}
            </button>
          ))}
          <div className="my-2 border-t border-[var(--dc-border)]" />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!projectId || busy || !canAi}
            onClick={() => void runTwist()}
          >
            <Sparkles className="size-3.5" />
            Generate Twist
          </Button>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Twist lands in History — apply to the board from the card.
          </p>
          <p className="text-xs text-[var(--dc-ink-muted)]">
            Nearby cards are treated as related when outlining.
          </p>
        </aside>

        <div
          className="relative min-w-0 flex-1 overflow-auto"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--dc-border) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          {!projectId && (
            <p className="p-6 text-sm text-[var(--dc-ink-muted)]">
              Open a project to use Canvas.
            </p>
          )}
          {projectId && cards.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <EmptyState
                className="pointer-events-auto w-full max-w-md shadow-[var(--dc-shadow-sm)]"
                icon={<LayoutGrid />}
                title="Your canvas is empty"
                body="Cards are loose ideas you can drag around: characters, story beats, themes, notes, images. Cards placed near each other count as related when you ask for an outline."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {KINDS.slice(0, 3).map((k, i) => (
                      <Button
                        key={k.id}
                        type="button"
                        size="sm"
                        variant={i === 0 ? "default" : "outline"}
                        onClick={() => addCard(projectId, k.id)}
                      >
                        <Plus className="size-3.5" />
                        Add a {k.label.toLowerCase()}
                      </Button>
                    ))}
                  </div>
                }
              />
            </div>
          )}
          {cards.map((card) => (
            <div
              key={card.id}
              className={cn(
                "absolute w-52 cursor-grab rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-2 shadow-md active:cursor-grabbing",
                card.kind === "character" && "border-fuchsia-300",
                card.kind === "beat" && "border-amber-300",
                card.kind === "theme" && "border-[var(--dc-accent)]",
              )}
              style={{ left: card.x, top: card.y }}
              onPointerDown={(e) => onPointerDown(e, card)}
              onDoubleClick={() => {
                if (card.body) insertIntoEditor(card.body);
              }}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <input
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold outline-none"
                  value={card.title}
                  onChange={(e) =>
                    projectId &&
                    updateCard(projectId, card.id, { title: e.target.value })
                  }
                />
                <div className="flex" data-card-actions>
                  <button
                    type="button"
                    aria-label="Edit card"
                    title="Edit card"
                    className="dc-icon-btn-sm hover:bg-[var(--dc-hover-fill)]"
                    onClick={() =>
                      setEditingId(editingId === card.id ? null : card.id)
                    }
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    aria-label="Move card to Recycling Bin"
                    title="Move card to Recycling Bin"
                    className="dc-icon-btn-sm text-[var(--dc-danger-fg)] hover:bg-[var(--dc-hover-fill)]"
                    onClick={() => {
                      if (!projectId) return;
                      void (async () => {
                        const name = card.title.trim() || "Canvas card";
                        const ok = await requestConfirm(softDeleteCopy(name));
                        if (!ok) return;
                        softDeleteCanvasCard(projectId, card);
                        toast(`Moved “${name}” to Recycling Bin`, "success");
                      })();
                    }}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              </div>
              <p className="text-xs uppercase text-[var(--dc-ink-muted)]">
                {card.kind}
              </p>
              {editingId === card.id ? (
                <VoiceTextarea
                  aria-label="Card text"
                  fieldId={`canvas-card-body-${card.id}`}
                  className="mt-1 min-h-[4rem] w-full rounded border border-[var(--dc-border)] bg-transparent p-1 text-xs"
                  value={card.body}
                  data-card-actions
                  onValueChange={(v) =>
                    projectId &&
                    updateCard(projectId, card.id, { body: v })
                  }
                />
              ) : (
                <p className="mt-1 line-clamp-4 text-xs leading-snug">
                  {card.body || "Double-click card to insert · ✎ to edit"}
                </p>
              )}
            </div>
          ))}
        </div>

        <aside className="flex w-56 flex-col gap-3 border-l border-[var(--dc-border)] p-3">
          <p className="text-sm font-medium">Outline</p>
          <p className="text-xs leading-relaxed text-[var(--dc-ink-muted)]">
            Nearby cards count as related. History holds a proposal until you
            confirm it into Story Bible → Plot.
          </p>
          <Button
            type="button"
            disabled={!projectId || busy || !canAi || cards.length === 0}
            onClick={() => void runOutline()}
          >
            Propose outline chapters
          </Button>
          {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
        </aside>
      </div>
    </OverlayDialog>
  );
}
