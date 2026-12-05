import type { Editor } from "@tiptap/core";

/**
 * Clipboard actions for the in-app editor context menu.
 *
 * WebKitGTK (the packaged app) does not always let a page read the clipboard,
 * so every action tries the most native route first and reports honestly when
 * none works, instead of pretending it did something:
 *
 * - Copy / Cut: `document.execCommand("copy" | "cut")` on the focused editor
 *   (ProseMirror's own copy/cut handlers run, so rich text stays rich), then
 *   `navigator.clipboard.writeText` with the plain selection.
 * - Paste: `navigator.clipboard.readText()` inserted as plain text through
 *   ProseMirror's paste path, then `execCommand("paste")`.
 *
 * Nothing here touches the Bible or calls an AI.
 */

export type ClipboardResult =
  | { ok: true }
  | { ok: false; message: string };

const FALLBACK_HINT = {
  copy: "Copy isn’t available from the menu here. Press Ctrl+C instead.",
  cut: "Cut isn’t available from the menu here. Press Ctrl+X instead.",
  paste: "Paste isn’t available from the menu here. Press Ctrl+V instead.",
} as const;

function selectedText(editor: Editor): string {
  const { from, to, empty } = editor.state.selection;
  if (empty) return "";
  return editor.state.doc.textBetween(from, to, "\n\n");
}

function exec(command: "copy" | "cut" | "paste"): boolean {
  try {
    return typeof document.execCommand === "function" && document.execCommand(command);
  } catch {
    return false;
  }
}

async function writeText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function copySelection(editor: Editor): Promise<ClipboardResult> {
  const text = selectedText(editor);
  if (!text) return { ok: false, message: "Select some text to copy." };
  editor.view.focus();
  if (exec("copy")) return { ok: true };
  if (await writeText(text)) return { ok: true };
  return { ok: false, message: FALLBACK_HINT.copy };
}

export async function cutSelection(editor: Editor): Promise<ClipboardResult> {
  const text = selectedText(editor);
  if (!text) return { ok: false, message: "Select some text to cut." };
  editor.view.focus();
  if (exec("cut")) return { ok: true };
  // Only remove the text once it is safely on the clipboard.
  if (await writeText(text)) {
    editor.chain().focus().deleteSelection().run();
    return { ok: true };
  }
  return { ok: false, message: FALLBACK_HINT.cut };
}

export async function pasteFromClipboard(editor: Editor): Promise<ClipboardResult> {
  editor.view.focus();
  try {
    if (navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.view.focus();
        editor.view.pasteText(text);
        return { ok: true };
      }
      return { ok: false, message: "The clipboard has no text to paste." };
    }
  } catch {
    // Permission denied / not allowed in this webview: try the native route.
  }
  editor.view.focus();
  if (exec("paste")) return { ok: true };
  return { ok: false, message: FALLBACK_HINT.paste };
}

export function selectAllText(editor: Editor): ClipboardResult {
  editor.chain().focus().selectAll().run();
  return { ok: true };
}
