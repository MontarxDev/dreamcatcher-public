# Hide-from-AI fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship field-level Hide-from-AI v1 so spoiler personality/appearance/relationship notes/location notes can be omitted from AI prompts while cards stay injectable and fields stay visible in Bible UI.

**Architecture:** Optional `aiHiddenFields: string[]` on character/location; pure helpers for hide check/toggle; formatter skips hidden text; eye toggles in CharactersTab + WorldTab Locations.

**Tech Stack:** TypeScript, React, Vitest, lucide-react Eye/EyeOff.

**Spec:** `docs/superpowers/specs/2026-09-24-hide-from-ai-fields-design.md`

## Global Constraints

- Worktree: `/workspace/DreamCatcher` on branch `feat/hide-from-ai-fields` from current `main` (`5117b5b` or newer tip).
- Do **not** force-push main. Open a PR to `main`, squash-merge when green (MontarxDev ship-to-main).
- Never log API keys. No Cursor cloud agents.
- Standing loop: failing test → implement → pass → commit per task cluster.

## File map

| Area | Files |
|------|--------|
| Types + migrate + helpers | `src/domain/bible/types.ts`, `src/domain/bible/characterRoles.test.ts` (or new `aiHiddenFields.test.ts`) |
| Formatter | `src/domain/prompt/formatBibleForPrompt.ts`, `formatBibleForPrompt.test.ts` |
| Character UI | `src/components/bible/CharactersTab.tsx` |
| Location UI | `src/components/bible/BibleModal.tsx` (`WorldTab`) |
| Docs | `docs/superpowers/specs/2026-09-24-hide-from-ai-fields-design.md`, `docs/superpowers/plans/2026-09-24-hide-from-ai-fields.md` |

---

### Task 1: Docs

- [x] Write locked design spec and this plan under `docs/superpowers/`.

### Task 2: Failing tests (TDD)

- [x] Add formatter tests: with `aiHiddenFields: ["personality"]` prompt lacks personality text but keeps name/role; same for appearance, `rel:<targetId>`, location `"notes"`.
- [x] Add migrate/parse tests: persist `aiHiddenFields`; legacy JSON without field still migrates; non-string entries filtered.
- [x] Add unit tests for `isAiFieldHidden` / `toggleAiHiddenField` / `relationshipAiHiddenKey`.
- [x] Run focused vitest — expect RED.

### Task 3: Types + helpers

- [x] Add `aiHiddenFields?: string[]` to `BibleCharacter` / `BibleLocation` (+ legacy).
- [x] Normalize in `migrateCharacter` / `migrateLocation`.
- [x] Export helpers; ensure `newEmptyCharacter` leaves field undefined/empty.
- [x] Vitest GREEN for migrate/helper suites.

### Task 4: Formatter

- [x] Omit hidden personality, appearance, relationship notes, location notes in `formatBibleForPromptWithChiclets`.
- [x] Vitest GREEN for formatter hide cases.

### Task 5: UI toggles

- [x] CharactersTab: eye beside Personality, Appearance, each relationship note.
- [x] BibleModal WorldTab: eye beside location Notes.
- [x] Tooltip “Hidden from AI” when hidden; accessible labels; patch `aiHiddenFields` via existing update paths.

### Task 6: Verify + ship

- [x] `npx vitest run` on touched suites; `npx tsc --noEmit` clean.
- [x] Commit docs + code; push branch; open PR; squash-merge when mergeable.
- [x] Report PR #, merge SHA, files, tests, UI verify steps.

## Smoke (manual)

1. Open Story Bible → character → click eye on Personality → generate with Bible on → prompt/history context lacks personality, still has name.
2. Hide a relationship note → that note absent from cast line.
3. Location → hide Notes → location name still injects without parenthetical notes.
4. Fields remain readable in Bible UI while hidden.
