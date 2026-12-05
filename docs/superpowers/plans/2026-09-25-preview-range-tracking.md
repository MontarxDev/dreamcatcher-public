# Preview range tracking (follow-up to #53)

> **Superseded by PR #60** (`2026-09-25-preview-decoration.md`): the Preview is no
> longer document content but a decoration, so the in-document tracking below
> was removed. Kept as a record of #56.

> Recorded after the TDD cycle, as a summary of the approach and findings.

**Goal:** the active inline Preview's region follows edits via the same single
History range listener; Clear preview / Replace stay exact after typing while
previewing; Clear never overwrites an edited Preview. Optionally track older
cards without `sourceDocumentId` when unambiguously anchored.

**Findings that shaped it**
- Preview is real document content (its own paragraph; the `dc-rewrite-preview`
  class isn't kept by the schema) and a real undo step. `previewState` held
  absolute positions: typing above made Clear delete the wrong span (smoke
  control against main: "…fist.d gone quiet."), and a second Preview used
  pre-clear positions.
- The card whose text a Preview replaces is frozen during it. #53 froze at a
  fixed position, so typing above + Clear left it stale → frozen ranges now
  keep an anchor (start of the removing step, mapped) + offset.

**Tasks**
1. `src/lib/trackedRange.ts`: pure exact mapping (edge removal → frozen with
   anchor/offset; thaw when the exact spot holds the expected text).
2. rangeTracker uses it; entries carry `docId`; older cards adopted only where
   their stored range holds exactly their text at the first edit; the listener
   also calls `mapRewritePreviewThroughTransaction`.
3. editorRegistry: Preview state = tracked range + exact preview text + doc id
   (+ stale on whole-doc reload). `clearRewritePreview()` →
   `cleared | changed | none`; restores only when the region holds the exact
   preview text in its own chapter. A new Preview maps its target through the
   old Preview's Clear.
4. HistoryCardView: honest Clear preview messages.
5. Tests: `rewritePreviewTracking.test.ts` (real editor), tracker tests
   (frozen follows edits, older cards), `historyCardPreviewClear.test.tsx`.
6. Smoke P1–P3 in insert-before-smoke.mjs; negative control against main.
