# First-time import cleanup (spelling / dictation / light grammar)

**Date:** 2026-09-23  
**Status:** Draft for user review  
**Branch:** `feature/smart-import-chapters-bible`  
**Related:** [Smart import chapters + Bible](./2026-09-23-smart-import-chapters-bible-design.md)

## Goal

After a manuscript import (especially spoken / dictation drafts), optionally clean **obvious** spelling, dictation, and light grammar mistakes while **keeping the book’s voice**. Then refresh the Story Bible from the cleaned prose so character/location name variants (e.g. Bryan vs Brian) consolidate.

This supports DreamCatcher’s local, cheaper standard home workflow: drop a messy draft → chapters → Bible + style → optional cleanup → Bible again.

## Decisions (locked with user)

| Topic | Choice |
|--------|--------|
| When offered | **B** — optional prompt after import (not silent, not manual-only) |
| Scope | Clear spelling, dictation fixes, **light** grammar only; match detected style; obvious issues only (no heavy rewrite) |
| Review UX | **A** — before/after review; Accept / Skip per chapter; Accept all remaining / Skip all |
| Engine | **1** — cheap AI pass **per chapter** (not heuristic-first, not whole-book single call) |
| After cleanup | Re-run **Story Bible** (and writing style) apply on cleaned text so duplicate spellings merge |

## Flow

1. Manuscript import completes (heuristic and/or AI chapter split).
2. If AI available: auto Analyze → auto-apply **Story Bible + writing style** (Canvas / Draft / World Map still not auto-applied).
3. If AI available: prompt —  
   *“Clean up obvious spelling, dictation, and light grammar? Keeps this book’s voice.”*  
   - **No** / dismiss / offline / no AI → done; manuscript and Bible unchanged by cleanup.  
   - **Yes** → continue.
4. For each chapter (cheap model, one call each): propose cleaned HTML/text; show progress.
5. Review UI: one card per chapter with title + before/after (or short diff).  
   Actions: **Accept** · **Skip** · **Accept all remaining** · **Skip all**.
6. Write back **only** accepted chapters.
7. If at least one chapter was accepted **and** AI still available:  
   re-run Analyze with **bible + style** surfaces only → auto-apply those rows again (merge/upsert into existing Bible so Bryan/Brian-style dupes resolve).  
   Do **not** auto-apply Canvas / Draft / Map on this pass either.
8. Toast summary: chapters cleaned N/M; Bible refreshed (or skipped if nothing accepted / AI failed).

## AI behavior

- Prefer the same cheap Grok mini path used for smart split.
- System/user prompt constraints:
  - Fix clear spelling mistakes, dictation artifacts (homophones, missing punctuation from speech), and light grammar.
  - Preserve voice, diction, pacing, and intentional informality.
  - Do **not** rewrite plot, add content, “improve” prose style, or rename characters creatively — only normalize obvious errors.
  - Prefer a single consistent spelling when the same entity is clearly misspelled/variant within the chapter (e.g. Bryan/Brian → one form that dominates or is clearest).
- Chapter failure / timeout / cancel: keep that chapter’s original body; continue others when possible.
- Cancel mid-run: keep already-accepted writes if any; do not force Bible refresh unless at least one accept was committed (or refresh only over committed accepts — prefer: refresh only after review completes with ≥1 accept).

## UI

- Modal or dedicated panel after import toast stack clears enough to be readable.
- Progress: “Cleaning chapter 3 of 8…”
- Review list scrollable; Accept all remaining confirms with a single secondary confirm if >3 chapters (avoid accidents).
- No silent overwrite.

## Out of scope (v1)

- Silent auto-apply without review
- Deep line-edit / style transfer / “make it literary”
- Auto Canvas / Draft / World Map
- Re-offer cleanup on every project open (first-import offer only; optional later “Clean manuscript…” action if cheap to add)
- Offline AI cleanup (skip offer when `!canUseAi`)

## Error handling

| Case | Behavior |
|------|----------|
| Offline / no AI | No cleanup prompt (or disabled explanation) |
| Cleanup AI fails for one chapter | Keep original; mark failed on card |
| User skips all | No body writes; **no** Bible refresh |
| Bible refresh fails after accepts | Chapters stay cleaned; toast that Bible refresh failed; Analyze CTA available |
| Import without AI split but AI available | Still offer cleanup after chapters exist |

## Success criteria

- Spoken PDF import → chapters → Bible/style → optional cleanup review → accepted chapters tidier and in-voice.
- After accepts, Bible no longer lists obvious duplicate people from spelling variants when Analyze can merge them.
- Offline import unchanged and safe.

## Implementation notes (non-binding)

- Domain helper e.g. `cleanupChapterWithAi(html, { styleHint, signal })` + orchestrator `runFirstTimeCleanup(projectId, …)`.
- Reuse `runAnalyzeStory` + `selectImportAutoApplyRows` / `applySelectedProposal` for the post-cleanup Bible+style pass.
- Wire prompt from Homepage (or shell) after successful `importAnyFile` when `canUseAi()` and result is manuscript kind.
