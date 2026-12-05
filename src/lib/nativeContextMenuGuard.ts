/**
 * The packaged app runs in WebKitGTK, whose default right-click menu on
 * non-editable UI is the *browser's* (Back / Forward / Stop / Reload), which
 * makes a desktop app look like a web page (and "Reload" would drop unsaved UI
 * state). Suppress it everywhere except where a native menu is genuinely useful:
 * text inputs / textareas / contenteditable (Cut, Copy, Paste, spellcheck, emoji)
 * and over a non-empty text selection (Copy). Our own menus are opened by their
 * own handlers, which are unaffected.
 */
export function shouldAllowNativeContextMenu(
  target: EventTarget | null,
  hasSelection: boolean,
): boolean {
  const el = target instanceof Element ? target : null;
  // Real text fields keep the native menu (Cut/Copy/Paste/spellcheck)...
  if (el?.closest("input, textarea, select")) return true;
  // ...but the manuscript has its own in-app menu (EditorContextMenu), and a
  // native one on top of it is the double-menu bug (F8). Same for our own
  // floating menus.
  if (el?.closest(".ProseMirror, [data-floating-layer]")) return false;
  if (el?.closest('[contenteditable=""], [contenteditable="true"]')) return true;
  return hasSelection;
}

export function installNativeContextMenuGuard(doc: Document = document): () => void {
  const onContextMenu = (e: MouseEvent) => {
    const sel = doc.defaultView?.getSelection?.();
    const hasSelection = !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
    if (!shouldAllowNativeContextMenu(e.target, hasSelection)) e.preventDefault();
  };
  doc.addEventListener("contextmenu", onContextMenu);
  return () => doc.removeEventListener("contextmenu", onContextMenu);
}
