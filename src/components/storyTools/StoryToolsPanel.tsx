import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { runStoryTool } from "@/domain/tools/runStoryTools";
import { cn } from "@/lib/utils";
import { useHistoryStore } from "@/stores/historyStore";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import type { StoryToolCategory, StoryToolDef } from "@/domain/storyTools/builtin";
import { storyToolFaceDescription } from "@/domain/storyTools/storyToolOverlap";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { StoryToolIcon } from "@/components/storyTools/StoryToolIcon";
import { Heart, Pin, X } from "lucide-react";

const CATEGORIES: Array<StoryToolCategory | "All"> = [
  "All",
  "Writing",
  "Editing",
  "Brainstorm",
  "Utility",
];

export function StoryToolsPanel() {
  const open = useStoryToolsStore((s) => s.panelOpen);
  const setOpen = useStoryToolsStore((s) => s.setPanelOpen);
  const allStoryTools = useStoryToolsStore((s) => s.allStoryTools);
  const toggleFavorite = useStoryToolsStore((s) => s.toggleFavorite);
  const togglePin = useStoryToolsStore((s) => s.togglePin);
  const pinnedIds = useStoryToolsStore((s) => s.pinnedIds);
  const favorites = useStoryToolsStore((s) => s.favorites);
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [error, setError] = useState<string | null>(null);

  const tools = useMemo(() => {
    const list = allStoryTools();
    return list.filter((t) => {
      if (category !== "All" && t.category !== category) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.overlapsTool?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allStoryTools, category, query, pinnedIds, favorites]);

  /** Group by the tool's own category, not by an internal overlap name. */
  const softGroups = useMemo((): Array<{
    tool: string | null;
    heading: string | null;
    tools: typeof tools;
  }> => {
    if (category !== "All" || query.trim()) {
      return [{ tool: null, heading: null, tools }];
    }
    return CATEGORIES.filter((c) => c !== "All")
      .map((c) => ({
        tool: c,
        heading: c,
        tools: tools.filter((t) => t.category === c),
      }))
      .filter((g) => g.tools.length > 0);
  }, [tools, category, query]);

  if (!open) return null;

  // A disabled button never shows its title tooltip, so say WHY in the modal itself.
  const disabledReason = !canAi
    ? `The Use buttons are off because AI isn’t ready. ${aiOfflineHint()}`
    : busy
      ? "The Use buttons are off because another AI task is running. Wait for it to finish, or cancel it, then try again."
      : null;

  const onUse = (t: StoryToolDef) => {
    setError(null);
    if (!canAi) {
      setError(aiOfflineHint());
      return;
    }
    // The result is a History card in the right sidebar. Close the modal and show
    // History so the result is never hidden behind it, and say where it will land.
    setOpen(false);
    const shell = useShellStore.getState();
    shell.setRightSidebarCollapsed(false);
    shell.setRightSidebarTab("history");
    toast(`Running “${t.name}” — the result will appear in History (right sidebar).`, "info", {
      ttlMs: 6000,
    });
    runStoryTool(t.id).catch((err) => {
      toast(err instanceof Error ? err.message : "Story tool failed", "error");
    });
  };

  const renderCard = (t: StoryToolDef) => {
    return (
      <article
        key={t.id}
        className="flex flex-col rounded-xl border border-[var(--dc-border)] p-3"
      >
        <div className="mb-1 flex items-start gap-2">
          <StoryToolIcon name={t.icon} className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">{t.name}</h3>
            <p className="text-xs leading-relaxed text-[var(--dc-ink-muted)]">
              {storyToolFaceDescription(t.description)}
            </p>
          </div>
          <button
            type="button"
            className="dc-icon-btn-sm hover:bg-[var(--dc-tool-bar)]"
            onClick={() => toggleFavorite(t.id)}
            aria-label={favorites.includes(t.id) ? "Unfavorite" : "Favorite"}
            aria-pressed={favorites.includes(t.id)}
          >
            <Heart
              className={cn(
                "size-3.5",
                favorites.includes(t.id) && "fill-rose-500 text-rose-500",
              )}
            />
          </button>
          <button
            type="button"
            className="dc-icon-btn-sm hover:bg-[var(--dc-tool-bar)]"
            onClick={() => togglePin(t.id)}
            aria-label={pinnedIds.includes(t.id) ? "Unpin from toolbar" : "Pin to toolbar"}
            aria-pressed={pinnedIds.includes(t.id)}
          >
            <Pin
              className={cn(
                "size-3.5",
                pinnedIds.includes(t.id) && "text-[var(--dc-accent-text)]",
              )}
            />
          </button>
        </div>
        <div className="mt-auto flex gap-2 pt-2">
          <Button
            type="button"
            size="sm"
            disabled={busy || !canAi}
            title={disabledReason ?? undefined}
            onClick={() => onUse(t)}
          >
            Use
          </Button>
        </div>
      </article>
    );
  };

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      titleId="dc-story-tools-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(90vh,44rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
        <div data-dialog-header="" className="flex shrink-0 items-center justify-between border-b border-[var(--dc-border)] px-5 py-3">
          <h2 id="dc-story-tools-title" className="dc-serif text-xl">Story Tools</h2>
          <button
            type="button"
            className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
            onClick={() => setOpen(false)}
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--dc-border)] px-4 py-2">
          <input
            aria-label="Search story tools"
            className="min-w-[12rem] flex-1 rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-1.5 text-sm"
            placeholder="Search story tools…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--dc-border)] px-3 py-2" role="group" aria-label="Story tool categories">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs",
                category === c
                  ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                  : "bg-[var(--dc-tool-bar)]",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
          {softGroups.map((group, gi) => (
            <section key={group.heading ?? `flat-${gi}`} className="space-y-2">
              {group.heading && (
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                  {group.heading}
                </h3>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {group.tools.map(renderCard)}
              </div>
            </section>
          ))}
          {tools.length === 0 && (
            <p className="text-center text-sm text-[var(--dc-ink-muted)]">
              No story tools match.
            </p>
          )}
        </div>
        {disabledReason && (
          <p
            role="status"
            data-testid="story-tools-disabled-note"
            className="border-t border-[var(--dc-border)] bg-[var(--dc-well)] px-4 py-2 text-xs text-[var(--dc-ink)]"
          >
            {disabledReason}
          </p>
        )}
        {error && (
          <p className="border-t border-[var(--dc-border)] px-4 py-2 text-xs text-[var(--dc-danger-fg)]" role="alert">
            {error}
          </p>
        )}
    </OverlayDialog>
  );
}
