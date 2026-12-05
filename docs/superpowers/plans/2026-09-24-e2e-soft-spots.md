# E2E Soft Spots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Approach B fixes for five E2E soft spots (AI eye toggle, History chiclets, Continuity Coach empty states, series brainstorm grounding, Match My Style discoverability).

**Architecture:** Small surgical edits in LeftSidebar, LookedAtChiclets/HistoryCardView, Continuity prompts+panel, series brainstorm prompts+tests, WriteButton. Prefer existing patterns; Vitest for domain; no AppImage in this PR unless requested.

**Tech Stack:** TypeScript, React, Vitest, existing Zustand stores.

**Spec:** `docs/superpowers/specs/2026-09-24-e2e-soft-spots-design.md`

## Global Constraints

- Worktree: `/workspace/DreamCatcher-main-retest` on branch `fix/e2e-soft-spots` from current `main` (`3ea9e31` or newer tip).
- Do **not** force-push main. Open a PR to `main`.
- Never log API keys. Prefer cheap prompts.
- Standing loop: failing test → implement → pass → commit per task cluster.

## File map

| Area | Files |
|------|--------|
| Eye + 0-word banner | `src/components/sidebar-left/LeftSidebar.tsx`, `src/components/analyze/AnalyzePanel.tsx` (or AnalyzePanel path on disk), maybe tiny helper under `src/domain/projects/` |
| History chiclets | `src/components/bible/LookedAtChiclets.tsx`, optionally `HistoryCardView.tsx` |
| Continuity | `src/domain/tools/buildContinuityPrompt.ts` (+test if exists), `ContinuityCoachPanel.tsx` |
| Series brainstorm | `src/domain/series/runSeriesNextBookBrainstorm.ts` + `.test.ts` |
| Match My Style | `src/components/tools/write/WriteButton.tsx`, reuse `suggestBibleField` / open Bible Style |

Discover exact Analyze panel filename on disk (`AnalyzePanel` vs `AnalyzePanel`).

---

### Task 1: AI-context eye always visible + copy

- [ ] Update LeftSidebar eye button: always `inline` (not `hidden group-hover:inline` when included); amber only when excluded; titles as in spec.
- [ ] Manual/visual: included chapters show eye at rest; excluded show EyeOff + amber.

### Task 2: Zero eligible chapters banner on Analyze

- [ ] When preview words===0 and there are chapter docs but all excluded (or none eligible), show banner + disable Start (or warn) with “No chapters in AI context”.
- [ ] Unit or light component test if cheap; else document smoke step.

### Task 3: Collapse History Looked-at chiclets

- [ ] LookedAtChiclets: if `chiclets.length > 3`, default collapsed summary button “Looked at: N” expanding on click; ≤3 keep current.
- [ ] Optional: first/newest card “Latest” pill in HistoryCardView when it is the first visible card — only if trivial.
- [ ] Add small unit/RTL test for collapse behavior if feasible.

### Task 4: Continuity Coach explicit empty outcome

- [ ] Update CONTINUITY_SYSTEM: each section ends with “None found.” when empty; forbid UUIDs/raw ids; if entire check is clean, lead with “No continuity issues found.”
- [ ] Panel: blank `note` after ready → show explicit empty copy + passage checked hint.
- [ ] Extend `runContinuityCoach.test.ts` / prompt test if present.

### Task 5: Series brainstorm grounding

- [ ] Tighten SYSTEM_PROMPT + user prompt per spec.
- [ ] Test: fixture with Tina, Lake Eufaula, bolt box → `buildSeriesNextBookUserPrompt` contains those strings and grounding instructions (cite established names; mark new cast “(new)”).

### Task 6: Match My Style on Write menu

- [ ] Add ModeRow “Match My Style” above or below Tone Shift; onClick closes menu and runs same path as Bible SuggestFieldButton for `styleSample` (open History / toast on success). Prefer calling `suggestBibleField({ kind: "styleSample" })` + toast; optionally `openBible` to Style if a clean API exists.
- [ ] Keep Tone Shift unchanged.

### Task 7: Verify + PR

- [ ] `npm test` (or project’s vitest script) for touched suites; fix failures.
- [ ] Commit(s) on `fix/e2e-soft-spots`; push; `gh pr create` summarizing the five fixes.
- [ ] Report PR URL, SHA, test counts.

## Smoke after merge (parent, not this PR unless easy)
AppImage + spoken PDF: eye toggle, Analyze 0-chapter banner, History collapse, Continuity empty wording, series brainstorm names, Write → Match My Style.
