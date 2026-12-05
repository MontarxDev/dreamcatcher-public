import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { MOTION, motionDuration } from "@/lib/motion";
import { LEFT_WIDTH, RIGHT_WIDTH, useShellStore } from "@/stores/shellStore";

/**
 * Below these window widths a side panel stops competing with the manuscript
 * for room and becomes an overlay drawer (opened from its edge tab, closed with
 * Esc, a click on the page, or its own hide button). Docked, the three columns
 * left the manuscript ~200px at 900px wide.
 */
export const RIGHT_DOCK_MIN_WIDTH = 1100;
export const LEFT_DOCK_MIN_WIDTH = 760;

function useViewportWidth(override?: number): number {
  const [w, setW] = useState(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );
  useEffect(() => {
    if (override != null) return;
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [override]);
  return override ?? w;
}

/**
 * The grid track snaps (no width animation, so the manuscript reflows once).
 * The panel itself stays mounted through a transform/opacity exit.
 */
function useSidebarPresence(shown: boolean) {
  const [held, setHeld] = useState(shown);
  useEffect(() => {
    if (shown) {
      setHeld(true);
      return;
    }
    const ms = motionDuration(MOTION.base);
    if (ms === 0) {
      setHeld(false);
      return;
    }
    const t = window.setTimeout(() => setHeld(false), ms);
    return () => window.clearTimeout(t);
  }, [shown]);
  return { present: shown || held, phase: (shown ? "in" : "out") as "in" | "out" };
}

type ThreeColumnProps = {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
  leftWidth: number;
  rightWidth: number;
  focusMode: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onLeftWidthChange: (width: number) => void;
  onRightWidthChange: (width: number) => void;
  onExpandLeft: () => void;
  onExpandRight: () => void;
  /** Accessible names for the two side regions. */
  leftLabel?: string;
  rightLabel?: string;
  /** Test hook: pretend the window is this wide (default: the real window). */
  viewportWidth?: number;
};

export function ThreeColumn({
  left,
  center,
  right,
  leftWidth,
  rightWidth,
  focusMode,
  leftCollapsed,
  rightCollapsed,
  onLeftWidthChange,
  onRightWidthChange,
  onExpandLeft,
  onExpandRight,
  leftLabel = "Chapters",
  rightLabel = "History and chat",
  viewportWidth,
}: ThreeColumnProps) {
  const vw = useViewportWidth(viewportWidth);
  const compactLeft = vw < LEFT_DOCK_MIN_WIDTH;
  const compactRight = vw < RIGHT_DOCK_MIN_WIDTH;
  const [leftDrawer, setLeftDrawer] = useState(false);
  const [rightDrawer, setRightDrawer] = useState(false);
  // Something landed in History (see setRightSidebarCollapsed(false)) while the
  // drawer was shut: dot the edge tab instead of covering the manuscript.
  const revealTick = useShellStore((s) => s.rightRevealTick);
  const seenTick = useRef(revealTick);
  const [rightUnread, setRightUnread] = useState(false);
  useEffect(() => {
    if (revealTick === seenTick.current) return;
    seenTick.current = revealTick;
    if (compactRight && !rightDrawer) setRightUnread(true);
  }, [revealTick, compactRight, rightDrawer]);

  const openTick = useShellStore((s) => s.rightOpenTick);
  const seenOpenTick = useRef(openTick);
  useEffect(() => {
    if (openTick === seenOpenTick.current) return;
    seenOpenTick.current = openTick;
    if (compactRight) {
      setRightDrawer(true);
      setRightUnread(false);
    }
  }, [openTick, compactRight]);

  // Hiding a panel from inside its drawer (or collapsing it) closes the drawer.
  useEffect(() => {
    if (leftCollapsed || focusMode || !compactLeft) setLeftDrawer(false);
  }, [leftCollapsed, focusMode, compactLeft]);
  useEffect(() => {
    if (rightCollapsed || focusMode || !compactRight) setRightDrawer(false);
  }, [rightCollapsed, focusMode, compactRight]);

  const leftDocked = !focusMode && !leftCollapsed && !compactLeft;
  const rightDocked = !focusMode && !rightCollapsed && !compactRight;
  const leftOverlay = !focusMode && !leftCollapsed && compactLeft && leftDrawer;
  const rightOverlay =
    !focusMode && !rightCollapsed && compactRight && rightDrawer;
  const showLeft = leftDocked || leftOverlay;
  const showRight = rightDocked || rightOverlay;
  const showLeftTab = !focusMode && !leftDocked && !leftOverlay;
  const showRightTab = !focusMode && !rightDocked && !rightOverlay;

  const closeDrawers = () => {
    setLeftDrawer(false);
    setRightDrawer(false);
  };
  const onDrawerKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !e.defaultPrevented) {
      e.stopPropagation();
      closeDrawers();
    }
  };
  // While a divider is being dragged the width must follow the pointer 1:1.
  // Collapse never animates width — the track snaps and the panel translates.
  const [resizing, setResizing] = useState(false);
  const leftPane = useSidebarPresence(showLeft);
  const rightPane = useSidebarPresence(showRight);

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc on a bubbling keydown closes the overlay drawer; not a widget */}
      <aside
        aria-label={leftLabel}
        className={cn(
          "relative shrink-0 border-r border-[var(--dc-border)] bg-[var(--dc-panel)]",
          leftOverlay &&
            "absolute inset-y-0 left-0 z-30 shadow-[var(--dc-shadow-md)]",
          !showLeft && "pointer-events-none overflow-visible border-0",
          !showLeft && leftPane.present && "z-30",
        )}
        // max-width keeps a writing column on small windows; the stored width
        // (the writer's preference) is untouched. Width snaps; it is not transitioned.
        style={
          showLeft
            ? { width: leftWidth, maxWidth: leftOverlay ? "86%" : "34%" }
            : { width: 0 }
        }
        data-resizing={resizing || undefined}
        // Hidden sidebar must not keep tabbable controls (QA r3: Tab reached offscreen buttons).
        inert={!showLeft || undefined}
        onKeyDown={leftOverlay ? onDrawerKey : undefined}
        data-testid="left-sidebar-aside"
      >
        {leftPane.present && (
          <div
            data-testid="left-sidebar-panel"
            data-phase={leftPane.phase}
            className={cn(
              "h-full min-w-0",
              showLeft
                ? "dc-sidebar-in-left"
                : "dc-sidebar-out-left absolute inset-y-0 left-0",
            )}
            style={showLeft ? undefined : { width: leftWidth }}
          >
            <div className="h-full min-w-0 overflow-hidden">{left}</div>
          </div>
        )}
        {leftDocked && (
          <ColumnResizer
            side="left"
            label="Resize chapter sidebar"
            value={leftWidth}
            min={LEFT_WIDTH.min}
            max={LEFT_WIDTH.max}
            resetTo={LEFT_WIDTH.default}
            onDrag={(delta) => onLeftWidthChange(leftWidth + delta)}
            onSet={onLeftWidthChange}
            onResizing={setResizing}
          />
        )}
      </aside>

      <main
        id="dc-main"
        aria-label="Manuscript"
        tabIndex={-1}
        className="relative min-w-0 flex-1 overflow-hidden bg-[var(--dc-panel-solid)] outline-none"
        data-testid="manuscript-main"
        onPointerDownCapture={
          leftOverlay || rightOverlay ? closeDrawers : undefined
        }
      >
        {showLeftTab && (
          <ExpandTab
            side="left"
            label="Docs"
            ariaLabel="Show documents sidebar"
            onClick={() => {
              if (compactLeft) setLeftDrawer(true);
              if (leftCollapsed || !compactLeft) onExpandLeft();
            }}
          />
        )}
        {center}
        {showRightTab && (
          <ExpandTab
            side="right"
            label="History"
            ariaLabel="Show history sidebar"
            unread={rightUnread}
            onClick={() => {
              if (compactRight) {
                setRightDrawer(true);
                setRightUnread(false);
              }
              if (rightCollapsed || !compactRight) onExpandRight();
            }}
          />
        )}
      </main>

      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc on a bubbling keydown closes the overlay drawer; not a widget */}
      <aside
        aria-label={rightLabel}
        className={cn(
          "relative shrink-0 border-l border-[var(--dc-border)] bg-[var(--dc-panel)]",
          rightOverlay &&
            "absolute inset-y-0 right-0 z-30 shadow-[var(--dc-shadow-md)]",
          !showRight && "pointer-events-none overflow-visible border-0",
          !showRight && rightPane.present && "z-30",
        )}
        style={
          showRight
            ? { width: rightWidth, maxWidth: rightOverlay ? "86%" : "34%" }
            : { width: 0 }
        }
        data-resizing={resizing || undefined}
        // Hidden sidebar must not keep tabbable controls (QA r3: Tab reached offscreen buttons).
        inert={!showRight || undefined}
        onKeyDown={rightOverlay ? onDrawerKey : undefined}
        data-testid="right-sidebar-aside"
      >
        {rightDocked && (
          <ColumnResizer
            side="right"
            label="Resize history sidebar"
            value={rightWidth}
            min={RIGHT_WIDTH.min}
            max={RIGHT_WIDTH.max}
            resetTo={RIGHT_WIDTH.default}
            onDrag={(delta) => onRightWidthChange(rightWidth - delta)}
            onSet={onRightWidthChange}
            onResizing={setResizing}
          />
        )}
        {rightPane.present && (
          <div
            data-testid="right-sidebar-panel"
            data-phase={rightPane.phase}
            className={cn(
              "h-full min-w-0",
              showRight
                ? "dc-sidebar-in-right"
                : "dc-sidebar-out-right absolute inset-y-0 right-0",
            )}
            style={showRight ? undefined : { width: rightWidth }}
          >
            <div className="h-full min-w-0 overflow-hidden">{right}</div>
          </div>
        )}
      </aside>
    </div>
  );
}

function ExpandTab({
  side,
  label,
  ariaLabel,
  onClick,
  unread = false,
}: {
  side: "left" | "right";
  label: string;
  ariaLabel: string;
  onClick: () => void;
  unread?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={cn(
        "dc-icon-btn absolute top-1/2 z-20 -translate-y-1/2 border border-[var(--dc-border)] bg-[var(--dc-panel-solid)] shadow-[var(--dc-shadow-sm)]",
        side === "left"
          ? "left-0 rounded-r-md border-l-0"
          : "right-0 rounded-l-md border-r-0",
      )}
    >
      {side === "left" ? (
        <ChevronRight className="size-4" />
      ) : (
        <ChevronLeft className="size-4" />
      )}
      <span className="sr-only">{label}</span>
      {unread && (
        <span
          aria-hidden
          data-testid="expand-tab-unread"
          className="absolute right-1 top-1 size-2 rounded-full bg-[var(--dc-accent)]"
        />
      )}
    </button>
  );
}

function ColumnResizer({
  side,
  label,
  value,
  min,
  max,
  resetTo,
  onDrag,
  onSet,
  onResizing,
}: {
  side: "left" | "right";
  label: string;
  value: number;
  min: number;
  max: number;
  resetTo: number;
  onDrag: (deltaX: number) => void;
  onSet: (width: number) => void;
  onResizing: (resizing: boolean) => void;
}) {
  const dragging = useRef(false);
  const lastX = useRef(0);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      dragging.current = true;
      lastX.current = event.clientX;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      onResizing(true);
    },
    [onResizing],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      const delta = event.clientX - lastX.current;
      lastX.current = event.clientX;
      if (delta !== 0) onDrag(delta);
    },
    [onDrag],
  );

  const onPointerUp = useCallback(() => {
    dragging.current = false;
    onResizing(false);
  }, [onResizing]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize · double-click to reset"
      tabIndex={0}
      className={cn(
        // Lives inside its sidebar's <aside> (a landmark), straddling the sidebar's inner edge.
        "group absolute inset-y-0 z-10 w-1.5 cursor-col-resize bg-transparent",
        side === "left" ? "-right-[3px]" : "-left-[3px]",
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => onSet(resetTo)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 16;
        // onDrag is in pointer-x terms for both dividers (the right-hand caller
        // already flips it), so ArrowLeft moves the divider left everywhere.
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          onDrag(-step);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          onDrag(step);
        } else if (e.key === "Home") {
          e.preventDefault();
          onSet(min);
        } else if (e.key === "End") {
          e.preventDefault();
          onSet(max);
        } else if (e.key === "Enter") {
          e.preventDefault();
          onSet(resetTo);
        }
      }}
    >
      <div className="absolute inset-y-0 -left-2 -right-2 group-hover:bg-[var(--dc-accent)]/30 group-focus-visible:bg-[var(--dc-accent)]/40" />
    </div>
  );
}
