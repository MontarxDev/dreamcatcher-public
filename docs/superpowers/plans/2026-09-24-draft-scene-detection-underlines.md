# Draft Scene Detection underlines — Implementation Plan

> **For agentic workers:** Execute task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Approach A — underline known Story Bible character/location names inside Draft scene title / POV / location / beat fields (zero AI).

**Architecture:** Shared pure name collection + range finder; mirror-overlay input; wire DraftPanel; optional TipTap collectNames DRY.

**Tech Stack:** TypeScript, React, Vitest, existing `dc-bible-hit` CSS / `mentionMatch` boundary rules.

**Spec:** `docs/superpowers/specs/2026-09-24-draft-scene-detection-underlines-design.md`

## Global Constraints

- Worktree: `/workspace/DreamCatcher` on `feat/draft-scene-detection-underlines` from `main` tip ≥ `dee4b10` (may include docs `addba4c`).
- Do **not** force-push main. PR → squash-merge (MontarxDev ship-to-main).
- Never log API keys. No Cursor cloud agents.
- Standing loop: failing test → implement → pass → commit per task cluster.

## File map

| Area | Files |
|------|--------|
| Spec / plan | `docs/superpowers/specs/2026-09-24-draft-scene-detection-underlines-design.md`, `docs/superpowers/plans/2026-09-24-draft-scene-detection-underlines.md` |
| Domain | `src/domain/bible/bibleEntityMentions.ts`, `bibleEntityMentions.test.ts` |
| TipTap DRY (optional) | `src/components/editor/BibleHighlightExtension.ts` |
| Input UI | `src/components/tools/draft/BibleEntityUnderlineInput.tsx`, `*.test.tsx` |
| Wire | `src/components/tools/draft/DraftPanel.tsx`, `DraftPanel.test.tsx` |

---

### Task 1: Docs

- [x] Write locked design spec and this plan.

### Task 2: Failing tests (TDD)

- [x] Domain: whole-token, multi-word, mid-word reject, longer-wins overlap, short names skipped, empty text.
- [x] Input: renders underline class on matched span when names provided.
- [x] Run focused vitest — expect RED.

### Task 3: Domain + optional TipTap DRY

- [x] Implement `collectBibleEntityNames` + `findBibleEntityRanges`.
- [x] Point `BibleHighlightExtension` collectNames at shared helper.
- [x] Vitest GREEN for domain suite.

### Task 4: UI + DraftPanel

- [x] `BibleEntityUnderlineInput` mirror overlay.
- [x] Replace title/POV/location/beat inputs; gate on bible enabled.
- [x] Vitest GREEN for input + DraftPanel smoke.

### Task 5: Verify + ship

- [x] `npx vitest run` on touched suites; `npx tsc --noEmit` clean.
- [ ] Commit; push; PR; squash-merge.
- [ ] Report PR #, merge SHA, files, tests, verify steps.

## Smoke (manual)

1. Bible on with character “Ava” + location “Harbor” → Draft scene POV `Ava` and location `Harbor` show purple underlines.
2. Beat `Annabelle arrives` with only character `Anna` → no underline on `Anna` substring.
3. Toggle Story Bible off → underlines disappear; fields still editable.
