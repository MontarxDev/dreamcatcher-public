# First-time Import Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After manuscript import (when AI is available), optionally run a cheap per-chapter spelling/dictation/light-grammar cleanup with before/after review, write only accepted chapters, then re-run Story Bible + writing style analyze/apply so name variants (Bryan/Brian) consolidate.

**Architecture:** Domain AI helper cleans one chapter at a time; a zustand store drives offer → progress → review → apply → bible refresh; Homepage (or shell root) mounts a modal using `OverlayDialog` / `ConfirmDialog`. Reuse `runAnalyzeStory` + `selectImportAutoApplyRows` + `applySelectedProposal` for the post-accept Bible/style pass. No Canvas/Draft/Map auto-apply.

**Tech Stack:** TypeScript, React, Zustand, existing `@/ai` router (`callAI` / cheap Grok mini), Vitest, Tauri AppImage.

**Spec:** `docs/superpowers/specs/2026-09-23-first-time-cleanup-design.md`

## Global Constraints

- Work only in `/workspace/DreamCatcher/.worktrees/smart-import` on `feature/smart-import-chapters-bible`.
- Do not merge to `main`. Commit with `git -c user.name='Code Monkey' -c user.email='code-monkey@montarx.local'` (do not `git config`).
- Cheap AI only; heuristic-safe offline (no cleanup offer when `!canUseAi()`).
- Preserve voice; obvious fixes only.
- User prefers interacting with main assistant only.

## File map

| File | Responsibility |
|------|----------------|
| `src/domain/cleanup/cleanupChapterWithAi.ts` | Cheap AI chapter cleanup (prompt + parse) |
| `src/domain/cleanup/cleanupChapterWithAi.test.ts` | Unit tests (mock callAI) |
| `src/domain/cleanup/refreshBibleAfterCleanup.ts` | Bible+style re-analyze/apply after accepts |
| `src/stores/firstTimeCleanupStore.ts` | Offer / running / review / apply / refresh state |
| `src/components/cleanup/FirstTimeCleanupModal.tsx` | Prompt + progress + per-chapter before/after review UI |
| `src/components/homepage/Homepage.tsx` | After successful manuscript import + AI, open offer |
| App shell root (where other modals mount) | Mount `FirstTimeCleanupModal` once |

---

### Task 1: Domain — cleanup one chapter with AI

**Files:**
- Create: `src/domain/cleanup/cleanupChapterWithAi.ts`
- Create: `src/domain/cleanup/cleanupChapterWithAi.test.ts`

- [ ] **Step 1:** Write failing test: given mock `callAI` returning cleaned plain/HTML, `cleanupChapterWithAi` returns cleaned body; on empty/invalid model output, returns original unchanged.

- [ ] **Step 2:** Run test — expect fail.

- [ ] **Step 3:** Implement `cleanupChapterWithAi({ html, title, styleHint?, signal?, callAi? })`:
  - Strip or send compact plain text from HTML (follow existing `plainToHtml` / strip helpers in import).
  - Prompt: fix clear spelling, dictation, light grammar only; keep voice; normalize obvious same-entity spelling variants inside the chapter; return cleaned chapter body only.
  - Prefer temporary cheap Grok mini settings (same pattern as `importManuscript.ts` / `smartSplitWithAi.ts`), restore after.
  - Return `{ html, changed: boolean, error?: string }`.

- [ ] **Step 4:** Tests pass. Commit: `feat(cleanup): cheap AI chapter spelling/dictation cleanup helper`

---

### Task 2: Domain — Bible+style refresh after accepts

**Files:**
- Create: `src/domain/cleanup/refreshBibleAfterCleanup.ts`
- Create: `src/domain/cleanup/refreshBibleAfterCleanup.test.ts` (mock analyze/apply)

- [ ] **Step 1:** Test: when analyze returns rows, selects import auto-apply rows and calls apply; surfaces bible+style only.

- [ ] **Step 2:** Implement wrapping `runAnalyzeStory({ scope: "project", depth: "quick", surfaces: { bible: true, style: true, canvas: false, draft: false, worldMap: false } })` then `selectImportAutoApplyRows` + `applySelectedProposal`. Match real on-disk API names in this worktree.

- [ ] **Step 3:** Commit: `feat(cleanup): refresh Story Bible and style after cleanup accepts`

---

### Task 3: Store + modal UI

**Files:**
- Create: `src/stores/firstTimeCleanupStore.ts`
- Create: `src/components/cleanup/FirstTimeCleanupModal.tsx`
- Modify: shell/App mount point (find where `SettingsModal` / `FindReplaceModal` mount)
- Modify: `src/components/homepage/Homepage.tsx`

- [ ] **Step 1:** Store phases: `idle | offer | running | review | refreshing | done`.
  - `offer(projectId)` after import
  - `start()` runs cleanup per document chapter via `projectsApi.listDocuments` + body read
  - Review entries: `{ docId, title, beforeHtml, afterHtml, status: pending|accepted|skipped|failed }`
  - `accept(docId)` / `skip(docId)` / `acceptAllRemaining` / `skipAll`
  - `finishReview()` writes accepted via `projectsApi.updateDocumentBody`, then if ≥1 accept → `refreshBibleAfterCleanup`, toast summary, `idle`

- [ ] **Step 2:** Modal using `OverlayDialog`:
  - Offer copy from spec
  - Progress “Cleaning chapter i of n…”
  - Review cards with before/after text (plain excerpt OK)
  - Buttons per spec; confirm before Accept all if >3 remaining

- [ ] **Step 3:** Homepage: after successful manuscript `importAnyFile` when `canUseAi()`, call `offer(projectId)` (get active project id from project store). Do not offer offline.

- [ ] **Step 4:** Mount modal in app shell next to other modals.

- [ ] **Step 5:** `npx tsc --noEmit` + targeted vitest. Commit: `feat(cleanup): first-time cleanup offer, review UI, and apply`

---

### Task 4: Verify + AppImage rebuild

- [ ] **Step 1:** Run broader import/analyze related tests; fix regressions.

- [ ] **Step 2:** `npm run tauri:build` (or existing AppImage script used previously). Copy to:
  - `/workspace/DreamCatcher/.worktrees/smart-import/AppImage/DreamCatcher-smart-import.AppImage`
  - `/workspace/DreamCatcher/AppImage/DreamCatcher-smart-import.AppImage`
  - dated twins `DreamCatcher-smart-import-YYYYMMDD.AppImage`

- [ ] **Step 3:** Report commit SHAs, test results, AppImage paths/sizes. Do **not** run desktop QA (parent will).

## Done when

- Optional cleanup offer appears after AI-capable import
- Per-chapter review works; only accepted bodies saved
- ≥1 accept triggers Bible+style refresh
- Skip all / No → no body writes, no refresh
- AppImage rebuilt with this build
