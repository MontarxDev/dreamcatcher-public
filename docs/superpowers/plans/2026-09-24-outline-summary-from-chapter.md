# Update outline summary from chapter — Implementation Plan

> **For agentic workers:** Execute task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Approach A — one Plot-row control that cheap-summarizes a linked chapter into that row’s `summary` via History (+ overwrite confirm when non-empty).

**Architecture:** Domain runner + pure apply/gate helpers; extend `bible-suggest` target for History Accept; PlotTab button; no Acts / full-outline rewrite.

**Tech Stack:** TypeScript, React, Vitest, existing `callAI` / History / `htmlToPlain`.

**Spec:** `docs/superpowers/specs/2026-09-24-outline-summary-from-chapter-design.md`

## Global Constraints

- Worktree: `/workspace/DreamCatcher-main-retest` on `feat/outline-summary-from-chapter` from `main` tip ≥ `4b21f64`.
- Do **not** force-push main. PR → squash-merge (MontarxDev ship-to-main).
- Never log API keys. No Cursor cloud agents.
- Standing loop: failing test → implement → pass → commit per task cluster.
- Skip Start Chapter from outline unless it stays tiny (default: skip).

## File map

| Area | Files |
|------|--------|
| Spec / plan | `docs/superpowers/specs/2026-09-24-outline-summary-from-chapter-design.md`, `docs/superpowers/plans/2026-09-24-outline-summary-from-chapter.md` |
| Domain runner + helpers | `src/domain/bible/updateOutlineSummaryFromChapter.ts`, `*.test.ts` |
| bible-suggest extend | `src/domain/bible/suggestBibleField.ts`, `suggestBibleField.test.ts` |
| History Accept confirm | `src/components/sidebar-right/HistoryCardView.tsx` |
| Plot UI | `src/components/bible/BibleModal.tsx` (`PlotTab`) |

---

### Task 1: Docs

- [x] Write locked design spec and this plan.

### Task 2: Failing tests (TDD)

- [x] Helpers: overwrite gate; apply only summary; resolve linked plain / errors.
- [x] acceptBibleFieldSuggestion for `outlineChapterSummary`.
- [x] bibleSuggestAcceptLabel.
- [x] Run focused vitest — expect RED.

### Task 3: Domain + bible-suggest

- [x] Implement `updateOutlineSummaryFromChapter` + helpers.
- [x] Extend `BibleSuggestTarget` / accept / label.
- [x] Vitest GREEN for domain suites.

### Task 4: UI wire

- [x] PlotTab button when `documentId` set.
- [x] HistoryCardView overwrite confirm for non-empty summary.
- [x] Toast Accept action optional (match SuggestFieldButton).

### Task 5: Verify + ship

- [x] `npx vitest run` on touched suites; `npx tsc --noEmit` clean.
- [ ] Commit; push; PR; squash-merge.
- [ ] Report PR #, merge SHA, files, tests, verify steps.

## Smoke (manual)

1. Link Plot chapter → Update summary from chapter → History → Accept (empty).
2. Repeat with filled summary → confirm → only that summary updates.
3. Offline / no link / empty body / excludeFromAi → no silent write.
