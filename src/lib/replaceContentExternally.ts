import type { Editor } from "@tiptap/react";

/**
 * Transaction meta marking a whole-document reload. Position-tracking
 * listeners (History card ranges) skip it: every old position would collapse.
 */
export const EXTERNAL_REPLACE_META = "dcExternalReplace";

/**
 * Load content that came from outside the editor (DB reload, Draft, Cleanup,
 * Find & Replace, chapter switch) without an undo step and without firing
 * onUpdate (R2). Earlier history steps are mapped through the whole-document
 * replace and become inert, so Cmd+Z can't resurrect the stale text.
 */
export function replaceContentExternally(editor: Editor, html: string): void {
  editor
    .chain()
    .setMeta("addToHistory", false)
    .setMeta(EXTERNAL_REPLACE_META, true)
    .setContent(html || "", { emitUpdate: false })
    .run();
}
