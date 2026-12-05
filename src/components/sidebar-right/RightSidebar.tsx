import { useMemo, useState, type ReactNode } from "react";
import { SwapFade, useKeyedDirection } from "@/components/ui/SwapFade";
import { staggerDelayMs } from "@/lib/motion";
import { ChatPanel } from "@/components/sidebar-right/ChatPanel";
import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";
import { SuggestionReaderModal } from "@/components/sidebar-right/SuggestionReaderModal";
import { ChapterVersionsModal } from "@/components/sidebar-right/ChapterVersionsModal";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  cardsForProject,
  countBrainstormKeepers,
  filterHistoryForView,
  type HistoryListFilter,
} from "@/domain/history/brainstormKeepers";
import { historyEmptyContent } from "@/domain/history/historyEmptyOfflineNudge";
import { preferInstalledOllamaModel } from "@/domain/ollama/installedModel";
import { cn } from "@/lib/utils";
import { useSelectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import {
  Bookmark,
  History,
  PanelRightClose,
  Square,
} from "lucide-react";

export function RightSidebar() {
  const tab = useShellStore((s) => s.rightSidebarTab);
  const setTab = useShellStore((s) => s.setRightSidebarTab);
  const cards = useHistoryStore((s) => s.cards);
  const cancelActive = useHistoryStore((s) => s.cancelActive);
  const activeAbort = useHistoryStore((s) => s.activeAbort);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const ollamaConnected = useOllamaStatusStore((s) => s.connected);
  const models = useOllamaStatusStore((s) => s.models);
  const historyModel =
    aiMode !== "cloud" && ollamaConnected && models.length > 0
      ? preferInstalledOllamaModel(models, ollamaModel).trim()
      : "";
  const cloudKeyPresent = useSelectedCloudKeyPresent();
  const toggleRightSidebar = useShellStore((s) => s.toggleRightSidebar);
  const [historyFilter, setHistoryFilter] =
    useState<HistoryListFilter>("all");

  // History belongs to the open book: cards/keepers from another project
  // (e.g. a pinned keeper) never show here (live-pass 6648a8a).
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const projectCards = useMemo(
    () => cardsForProject(cards, activeProjectId ?? undefined),
    [cards, activeProjectId],
  );
  const keeperCount = useMemo(
    () => countBrainstormKeepers(projectCards),
    [projectCards],
  );
  const visibleCards = useMemo(
    () =>
      filterHistoryForView(projectCards, {
        filter: historyFilter,
        // Keep dismissed as compact Restore rows in All; hide only in Keepers.
        hideDismissed: historyFilter === "keepers",
      }) as typeof cards,
    [projectCards, historyFilter],
  );

  const emptyHistory = historyEmptyContent({
    mode: aiMode,
    ollamaConnected,
    cloudKeyPresent,
  });
  const tabDir = useKeyedDirection(tab, ["history", "chat"]);

  return (
    <div className="flex h-full flex-col bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)]">
      <SuggestionReaderModal />
      <ChapterVersionsModal />
      <div className="flex items-stretch border-b border-[var(--dc-border)]">
        <TabButton active={tab === "history"} onClick={() => setTab("history")}>
          History
        </TabButton>
        <TabButton active={tab === "chat"} onClick={() => setTab("chat")}>
          Chat
        </TabButton>
        <button
          type="button"
          title="Hide history panel"
          aria-label="Hide history panel"
          onClick={toggleRightSidebar}
          className="inline-flex shrink-0 items-center border-l border-[var(--dc-border)] px-2.5 text-[var(--dc-ink-muted)] transition-colors duration-150 hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
        >
          <PanelRightClose className="size-4" />
        </button>
      </div>

      <SwapFade
        viewKey={tab}
        direction={tabDir}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {tab === "history" ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--dc-border)] px-3 py-2">
              {activeAbort && (
                <button
                  type="button"
                  onClick={cancelActive}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--dc-danger-border)] px-2 py-1 text-xs text-[var(--dc-danger-fg)]"
                >
                  <Square className="size-3" />
                  Cancel
                </button>
              )}
              <div className="inline-flex items-center rounded-full bg-[var(--dc-tool-bar)] p-0.5 text-xs ring-1 ring-[var(--dc-border)]">
                <button
                  type="button"
                  onClick={() => setHistoryFilter("all")}
                  className={cn(
                    "rounded-full px-2.5 py-1 font-medium",
                    historyFilter === "all"
                      ? "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] shadow-sm"
                      : "text-[var(--dc-ink-muted)] hover:text-[var(--dc-ink)]",
                  )}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter("keepers")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium",
                    historyFilter === "keepers"
                      ? "bg-[var(--dc-success-fg)] text-[var(--dc-panel-solid)] shadow-sm"
                      : "text-[var(--dc-ink-muted)] hover:text-[var(--dc-ink)]",
                  )}
                  title="Brainstorm ideas you kept (thumbs up)"
                >
                  <Bookmark className="size-3" />
                  Keepers
                  {keeperCount > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1 text-xs",
                        historyFilter === "keepers"
                          ? "bg-[color-mix(in_oklab,var(--dc-panel-solid)_20%,transparent)]"
                          : "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)]",
                      )}
                    >
                      {keeperCount}
                    </span>
                  )}
                </button>
              </div>
              {historyModel && (
                <span className="text-xs text-[var(--dc-ink-muted)]">
                  Model: {historyModel}
                </span>
              )}
              {activeProjectId && projectCards.some((c) => c.status !== "pending" && !c.appliedAt) ? (
                <button
                  type="button"
                  data-testid="history-clear-all"
                  data-tooltip="Remove all finished cards. Cards you used and your Keepers stay. Undo in the notice."
                  className="rounded-full border border-[var(--dc-border)] px-2.5 py-1 text-xs font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
                  onClick={() => {
                    const dropped = useHistoryStore.getState().clearUnapplied(activeProjectId);
                    if (dropped.length)
                      toast(`Cleared ${dropped.length} card${dropped.length === 1 ? "" : "s"} — used cards and Keepers kept`, "info", {
                        action: { label: "Undo", onClick: () => useHistoryStore.getState().restoreCards(dropped) },
                      });
                  }}
                >
                  Clear all
                </button>
              ) : null}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- named scroll region must be keyboard reachable (axe scrollable-region-focusable) */}
            <div tabIndex={0} role="group" aria-label="History cards" className="flex-1 space-y-3 overflow-auto p-3">
              {projectCards.length === 0 ? (
                <EmptyState
                  size="sm"
                  icon={<History />}
                  title={emptyHistory.title}
                  body={emptyHistory.body}
                />
              ) : visibleCards.length === 0 ? (
                <EmptyState
                  size="sm"
                  icon={
                    historyFilter === "keepers" ? <Bookmark /> : <History />
                  }
                  title={
                    historyFilter === "keepers"
                      ? "No Keepers yet"
                      : "No cards to show"
                  }
                  body={
                    historyFilter === "keepers"
                      ? "Brainstorm ideas, then tap Keep on cards you like. Keepers stay in this filter for quick reuse."
                      : "Try the All filter to see every history card from this session."
                  }
                />
              ) : (
                visibleCards.map((card, index) => {
                  const delay = staggerDelayMs(index);
                  return (
                    <div
                      key={card.id}
                      className={delay == null ? undefined : "dc-card-enter"}
                      style={
                        delay == null ? undefined : { animationDelay: `${delay}ms` }
                      }
                    >
                      <HistoryCardView card={card} />
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <ChatPanel />
        )}
      </SwapFade>

    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex-1 px-3 py-2.5 text-sm",
        active
          ? "border-b-2 border-[var(--dc-accent)] font-medium"
          : "text-[var(--dc-ink-muted)]",
      )}
    >
      {children}
    </button>
  );
}
