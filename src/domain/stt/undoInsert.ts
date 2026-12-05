import { getActiveEditor, replaceVerifiedRange } from "@/lib/editorRegistry";
import type { InsertTarget } from "@/domain/stt/types";

export function replaceOnce(hay: string, needle: string, repl: string): string | null {
  if (!needle) return null;
  const i = hay.indexOf(needle);
  if (i < 0) return null;
  return hay.slice(0, i) + repl + hay.slice(i + needle.length);
}

/**
 * Put the original (uncollapsed) wording back where `inserted` now sits.
 * Returns false — touching nothing — when the inserted text can't be found
 * (the author edited it meanwhile).
 */
export function undoDictationInsert(
  target: InsertTarget,
  inserted: string,
  original: string,
): boolean {
  const needle = inserted.trim();
  if (!needle) return false;
  if (target.kind === "textarea") {
    const next = replaceOnce(target.getValue(), needle, original.trim());
    if (next === null) return false;
    target.setValue(next);
    return true;
  }
  if (target.kind === "chat") {
    const next = replaceOnce(target.getDraft(), needle, original.trim());
    if (next === null) return false;
    target.setDraft(next);
    return true;
  }
  const editor = getActiveEditor();
  if (!editor || editor.isDestroyed) return false;
  const found: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (found.length || !node.isText || !node.text) return;
    const i = node.text.indexOf(needle);
    if (i >= 0) found.push({ from: pos + i, to: pos + i + needle.length });
  });
  const hit = found[0];
  if (!hit) return false;
  return replaceVerifiedRange(hit.from, hit.to, original.trim());
}
