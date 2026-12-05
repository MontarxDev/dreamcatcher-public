# Preview as a decoration: never persisted, always purple

**Goal:** (1) a Preview's text can never reach disk, the crash journal, the
store body, exports or AI context — on any path (autosave timer, Cmd/Ctrl+S,
chapter switch, Home, quit/window close, journal, crash recovery); (2) the
Preview renders purple in every theme with readable contrast.

**Root cause:** Preview was real document content (a split paragraph + an undo
step). Every save path reads the document (`onUpdate → getHTML → scheduleSave →
store body → DB / journal`), so any save while previewing persisted it; the
`dc-rewrite-preview` span class isn't in the schema, so ProseMirror dropped it.

**Approach (safest):** the Preview is a ProseMirror **decoration**, not content.
The original stays in the document (hidden with an inline decoration) and the
rewrite is drawn by a non-editable widget in its place. Showing / clearing a
Preview is a `docChanged = false` transaction (not an undo step), so no save,
journal write or `onUpdate` ever happens because of it, and nothing that reads
the document (save, journal, export, Bible sync, AI context) can see it.

**Tasks**
1. `src/lib/rewritePreview.ts`: TipTap extension + plugin (state: tracked
   range via `trackedRange`, original text, rewrite, owner). Maps through every
   transaction; closes itself (reason) when the hidden original is edited, the
   chapter is reloaded (`EXTERNAL_REPLACE_META`) or the editor is destroyed
   (chapter switch, Home, quit). Decorations: hide original + purple widget.
   While previewing, plain typing (`beforeinput` insertText) is inserted at the
   editor's caret: Chrome could otherwise put it next to the widget / hidden
   original after a programmatic focus (found by the smoke).
2. `src/stores/rewritePreviewStore.ts`: which card owns the Preview + a notice
   when it closes on its own ("Preview closed — …, original kept"); cards only
   show fresh notices (no replay when History remounts).
3. editorRegistry: `previewRewriteInEditor(…, ownerId)`,
   `clearRewritePreview(): "cleared" | "none"`, `isRewritePreviewActive()`
   delegate to the plugin; #56's in-document preview tracking removed.
4. DocumentEditor registers the extension; HistoryCardView reads `previewing`
   from the store and shows the notices.
5. Themes: solid `--dc-rewrite-fg/bg` + `--dc-rewrite-edge` underline (light +
   dark groups), test ≥ 4.5:1 text in all 13 themes, fill distinct from the
   page, underline ≥ 3:1.
6. Tests: plugin unit tests (real editor), DocumentEditor integration for every
   save path + crash recovery, card tests, theme contrast; smoke V/S cases.
