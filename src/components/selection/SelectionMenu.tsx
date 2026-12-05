import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  Expand,
  Eye,
  ListChecks,
  MessageSquare,
  PencilLine,
  RefreshCw,
  ScanSearch,
  Sparkles,
  Wand2,
  WholeWord,
  Brain,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FloatingLayer } from "@/components/ui/FloatingLayer";
import type { FloatRect } from "@/lib/floatingPosition";
import { isSingleWordSelection } from "@/lib/wordCount";
import type { SelectionActionId } from "@/domain/shell/selectionActions";
import {
  SENTENCE_PRIMARY_ACTIONS,
  SENTENCE_SECONDARY_ACTIONS,
  WORD_PRIMARY_ACTIONS,
  WORD_SECONDARY_ACTIONS,
} from "@/domain/shell/toolbarLayout";
import { ACTION_HELP } from "@/content/helpText";

export type { SelectionActionId } from "@/domain/shell/selectionActions";

export type SelectionMenuState = {
  text: string;
  /**
   * Live selection rect in viewport coordinates, re-read on scroll / resize.
   * Returns null once the selection is scrolled out of view (menu closes).
   */
  getAnchor?: () => FloatRect | null;
  /** Fallback point anchor (tests, callers without a live range). */
  top?: number;
  left?: number;
  /** Opened from the keyboard (Shift+F10 / Menu key): focus the first tool. */
  focusFirst?: boolean;
  /**
   * "toolbar" (default): the selection pill. "context": the editor's in-app
   * context menu (right-click / Shift+F10 / Menu key) rendered by
   * EditorContextMenu, so the SelectionMenu stays hidden for it.
   */
  kind?: "toolbar" | "context";
} | null;

type SelectionMenuProps = {
  state: SelectionMenuState;
  onAction: (action: SelectionActionId, selectedText: string) => void;
  onDismiss: () => void;
  /** Escape from inside the toolbar: put the caret back in the editor. */
  onReturnFocus?: () => void;
};

export const ACTION_META: Record<
  SelectionActionId,
  { label: string; icon: ReactNode }
> = {
  comment: { label: "Comment", icon: <MessageSquare className="size-3.5" /> },
  describe: { label: "Describe", icon: <Sparkles className="size-3.5" /> },
  quickEdit: { label: "Quick Edit", icon: <PencilLine className="size-3.5" /> },
  relatedWords: {
    label: "Related Words",
    icon: <WholeWord className="size-3.5" />,
  },
  rewrite: { label: "Rewrite", icon: <RefreshCw className="size-3.5" /> },
  expand: { label: "Expand", icon: <Expand className="size-3.5" /> },
  visualize: { label: "Visualize", icon: <Eye className="size-3.5" /> },
  feedback: { label: "Feedback", icon: <Wand2 className="size-3.5" /> },
  analyze: { label: "Analyze", icon: <ScanSearch className="size-3.5" /> },
  continuity: {
    label: "Continuity",
    icon: <ListChecks className="size-3.5" />,
  },
  brainstorm: { label: "Brainstorm", icon: <Brain className="size-3.5" /> },
};

function ActionButton({
  id,
  onClick,
}: {
  id: SelectionActionId;
  onClick: () => void;
}) {
  const meta = ACTION_META[id];
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
      data-tooltip={ACTION_HELP[id]}
      onClick={onClick}
    >
      {meta.icon}
      {meta.label}
    </button>
  );
}

export function SelectionMenu({
  state,
  onAction,
  onDismiss,
  onReturnFocus,
}: SelectionMenuProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const open = !!state;
  const focusFirst = !!state?.focusFirst;

  // Each open starts collapsed.
  useEffect(() => {
    if (!open) setMoreOpen(false);
  }, [open]);

  useEffect(() => {
    if (open && focusFirst) {
      barRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, [open, focusFirst, state]);

  const pointAnchor = useCallback((): FloatRect | null => {
    if (!state) return null;
    const top = state.top ?? 0;
    const left = state.left ?? 0;
    return { top: top - 1, bottom: top - 1, left, right: left };
  }, [state]);

  const submenuAnchor = useCallback((): FloatRect | null => {
    const el = moreRef.current;
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    if ((r.width > 0 || r.height > 0) && vw > 0 && vh > 0) {
      if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return null;
    }
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }, []);

  const onSubKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
    );
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
      onReturnFocus?.();
      return;
    }
    if (!buttons.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      buttons[(i + 1) % buttons.length]?.focus();
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      buttons[(i - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "Enter" && i >= 0) {
      e.preventDefault();
      buttons[i].click();
    }
  };

  if (!state || state.kind === "context") return null;

  const wordMode = isSingleWordSelection(state.text);
  const primary = wordMode ? WORD_PRIMARY_ACTIONS : SENTENCE_PRIMARY_ACTIONS;
  const secondary = wordMode ? WORD_SECONDARY_ACTIONS : SENTENCE_SECONDARY_ACTIONS;
  const hasSecondary = secondary.length > 0;

  const runAction = (id: SelectionActionId) => {
    onAction(id, state.text);
    onDismiss();
  };

  // role="toolbar" keyboard model: arrows move (and wrap), Home/End jump,
  // Escape closes and returns to the text.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      barRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      next = (i + 1) % buttons.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      next = (i - 1 + buttons.length) % buttons.length;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = buttons.length - 1;
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
      onReturnFocus?.();
      return;
    } else if (e.key === "Enter" && i >= 0) {
      e.preventDefault();
      buttons[i].click();
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      buttons[next].focus();
    }
  };

  return (
    <>
    <FloatingLayer
      ref={barRef}
      anchor={state.getAnchor ?? pointAnchor}
      // Above the selection (flips below only when there is no room) so it does not cover the next lines being read.
      prefer="above"
      onAnchorLost={state.getAnchor ? onDismiss : undefined}
      role="toolbar"
      aria-label={wordMode ? "Word selection tools" : "Sentence selection tools"}
      aria-orientation="horizontal"
      data-selection-mode={wordMode ? "word" : "sentence"}
      className={cn(
        "z-50 flex max-w-[min(92vw,40rem)] flex-wrap items-center gap-1 rounded-full border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2 py-1.5 shadow-lg",
      )}
      onMouseDown={(e) => e.preventDefault()}
      // React bubbles portal clicks up the component tree: EditorWorkspace's
      // root onClick would close the tool (Quick Edit, Visualize, Feedback)
      // this click just opened.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={onKeyDown}
    >
      {primary.map((id) => (
        <ActionButton key={id} id={id} onClick={() => runAction(id)} />
      ))}
      {hasSecondary && (
        <>
          <button
            ref={moreRef}
            type="button"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]",
              moreOpen && "bg-[var(--dc-surface)]",
            )}
            onClick={() => setMoreOpen((open) => !open)}
          >
            More
            <ChevronDown
              className={cn(
                "size-3.5 opacity-60 transition-transform",
                moreOpen && "rotate-180",
              )}
            />
          </button>
        </>
      )}
    </FloatingLayer>
    {hasSecondary && moreOpen && (
      <FloatingLayer
        placement="beside"
        anchor={submenuAnchor}
        role="menu"
        aria-label="More selection tools"
        data-submenu="selection-more"
        className="flex min-w-[11rem] flex-col rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] py-1 shadow-lg"
        style={{ zIndex: 140 }}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onSubKey}
      >
        {secondary.map((id) => (
          <button
            key={id}
            type="button"
            data-tooltip={ACTION_HELP[id]}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              runAction(id);
            }}
          >
            {ACTION_META[id].icon}
            {ACTION_META[id].label}
          </button>
        ))}
      </FloatingLayer>
    )}
    </>
  );
}
