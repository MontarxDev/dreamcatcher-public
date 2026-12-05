import { getActiveEditor } from "@/lib/editorRegistry";

/** Put the caret back in the open chapter after a menu closes. */
export function focusManuscript(): void {
  const editor = getActiveEditor();
  if (!editor || editor.isDestroyed) return;
  editor.commands.focus();
}
