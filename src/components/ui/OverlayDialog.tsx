import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { MOTION, motionDuration } from "@/lib/motion";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const TEXT_ENTRY = /^(text|search|email|url|tel|password|number|)$/;

/**
 * Where focus goes when a dialog opens. A text box first in the dialog gets
 * it (ready to type). Otherwise the dialog itself does, with no ring: focusing
 * the first button (Settings → "Appearance", Story Bible → Close) drew a
 * focus ring that looked like a second selection (tester, Nov 15). Tab moves
 * into the dialog from there and shows the ring as usual.
 */
export function initialFocus(panel: HTMLElement | null, items: HTMLElement[]): void {
  if (!panel) return;
  if (panel.contains(document.activeElement) && document.activeElement !== panel) return;
  const first = items[0];
  const typeable =
    first instanceof HTMLTextAreaElement ||
    (first instanceof HTMLInputElement && TEXT_ENTRY.test(first.type));
  if (first && typeable) first.focus();
  else panel.focus({ preventScroll: true });
}

/** Topmost open overlay handles Escape / focus trap (nested dialogs). */
const overlayStack: Array<{ close: () => void }> = [];

/**
 * Keep a dialog mounted for its exit animation after `open` flips false.
 * Unit tests resolve the exit immediately (`motionDuration` is 0).
 */
export function useOverlayPresence(open: boolean) {
  const [held, setHeld] = useState(open);
  useEffect(() => {
    if (open) setHeld(true);
  }, [open]);
  const onExited = useCallback(() => setHeld(false), []);
  return { mounted: open || held, onExited };
}

export function OverlayDialog({
  open,
  onClose,
  onExited,
  titleId,
  labelledBy,
  describedBy,
  children,
  panelClassName,
  frameClassName = "items-center justify-center p-4",
  zClass = "z-[var(--dc-z-overlay)]",
  fullScreen = false,
  role = "dialog",
}: {
  open: boolean;
  onClose: () => void;
  /** Fired once the exit animation finishes and the dialog has unmounted. */
  onExited?: () => void;
  titleId?: string;
  labelledBy?: string;
  describedBy?: string;
  children: ReactNode;
  panelClassName?: string;
  /** Alignment of the scrim. Defaults to a centered dialog. */
  frameClassName?: string;
  zClass?: string;
  fullScreen?: boolean;
  role?: "dialog" | "alertdialog";
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const fallbackId = useId();
  const labelId = labelledBy ?? titleId ?? fallbackId;
  const [present, setPresent] = useState(open);
  const [phase, setPhase] = useState<"in" | "out">(open ? "in" : "out");
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  useEffect(() => {
    if (!open) {
      setPhase("out");
      const ms = motionDuration(MOTION.exit);
      if (ms === 0) {
        setPresent(false);
        onExitedRef.current?.();
        return;
      }
      const t = window.setTimeout(() => {
        setPresent(false);
        onExitedRef.current?.();
      }, ms);
      return () => window.clearTimeout(t);
    }

    setPresent(true);
    setPhase("in");
    lastFocus.current = document.activeElement as HTMLElement | null;
    const entry = { close: onClose };
    overlayStack.push(entry);
    const panel = panelRef.current;
    const focusables = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    queueMicrotask(() => {
      if (overlayStack[overlayStack.length - 1] === entry) {
        initialFocus(panel, focusables());
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== entry) return;
      // A lightbox opened from this dialog owns the keyboard until it closes.
      if (document.querySelector("[data-overlay-above]")) return;
      if (e.key === "Escape") {
        // A portaled menu inside this dialog (character actions) closes itself.
        const target = e.target;
        if (target instanceof Element && target.closest("[data-anchored-menu]")) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      if (
        document.activeElement instanceof Element &&
        document.activeElement.closest("[data-anchored-menu]")
      ) {
        return;
      }
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey) {
        if (i <= 0) {
          e.preventDefault();
          items[items.length - 1]?.focus();
        }
      } else if (i === items.length - 1 || i < 0) {
        e.preventDefault();
        items[0]?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      const idx = overlayStack.lastIndexOf(entry);
      if (idx >= 0) overlayStack.splice(idx, 1);
      lastFocus.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open && !present) return null;

  // Portal out of overflow/transform ancestors so nested modals (e.g. Series
  // inside Story Bible) are visible and clickable.
  return createPortal(
    <div
      className={cn(
        "dc-overlay-scrim fixed inset-0 flex bg-[var(--dc-scrim,rgb(0_0_0/0.68))]",
        fullScreen ? "flex-col" : frameClassName,
        zClass,
      )}
      data-phase={phase}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        data-phase={phase}
        data-testid="dc-overlay-panel"
        tabIndex={-1}
        className={cn(
          "dc-overlay-panel",
          fullScreen && "flex min-h-0 flex-1 flex-col",
          panelClassName,
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
