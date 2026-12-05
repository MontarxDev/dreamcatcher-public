import { useEffect } from "react";

/**
 * Esc closes a non-modal floating window (Promise tracker, Continuity Coach).
 *
 * It yields to menus that stop propagation, and to an open modal
 * dialog, so one Esc closes the top-most thing and the next Esc closes this
 * window (it used to survive any number of Esc presses).
 */
export function useEscapeToClose(open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // No defaultPrevented check: the editor swallows Esc (preventDefault) even when it has nothing to dismiss.
      // Menus/dialogs that really use Esc stop propagation or are detected below.
      if (e.key !== "Escape") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("[data-anchored-menu]")) return;
      e.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);
}
