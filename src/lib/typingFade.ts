/**
 * In focus mode, chrome (top bar, status badge) fades while the writer types
 * in the manuscript and comes back on mouse move or Esc. Pure attribute
 * toggle on <html>; CSS does the fade (instant under reduced motion).
 */
export function installTypingFade(isFocus: () => boolean): () => void {
  const root = document.documentElement;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      delete root.dataset.dcTyping;
      return;
    }
    if (!isFocus() || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.(".ProseMirror")) root.dataset.dcTyping = "1";
  };
  const onMove = () => {
    if (root.dataset.dcTyping) delete root.dataset.dcTyping;
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mousemove", onMove, { passive: true });
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousemove", onMove);
    delete root.dataset.dcTyping;
  };
}
