# Smart Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Manuscript import hybrid-splits chapters (heuristic clear vs AI+review when unclear), keeps clear heading titles, shows multi-stage progress, then auto-runs Analyze and auto-applies Story Bible when AI is available — without breaking offline import or `.zip`.

**Architecture:** Keep `splitIntoChapters` / `importManuscriptFile` / `importAnyFile` as the backbone. Add confidence on split, optional `smartSplitWithAi`, an orchestrator + progress/review UI wrapping manuscript import, then call `runAnalyzeStory` + `applySelectedProposal` (Bible rows only). project zip path untouched.

**Tech Stack:** React 19, Vite, Vitest, Zustand, existing `@/ai/router` `callAI`, `canUseAi`.

**Spec:** `docs/superpowers/specs/2026-09-23-smart-import-chapters-bible-design.md`

## Global Constraints

- Work only in worktree `/workspace/DreamCatcher/.worktrees/smart-import` on branch `feature/smart-import-chapters-bible`. Never commit to `main`.
- Do not modify application behavior on project zip / Bible CSV paths.
- Offline / `!canUseAi`: heuristic import must still succeed (no review, no Analyze).
- Clear splits: keep heading titles; no AI rename.
- Auto-apply Story Bible only (not Canvas/Draft/World Map).
- Visible stage labels + progress for every AI / long stage.
- Author commits with: `git -c user.name="MontarxDev" -c user.email="Bryan@montarx.com"` (never `git config`).
- Run tests: `npm test` (vitest run). Prefer TDD for domain modules.

---

### Task 1: Split confidence API

**Files:**
- Modify: `src/domain/import/splitChapters.ts`
- Modify: `src/domain/import/splitChapters.test.ts`
- Modify: `src/domain/import/parseManuscript.ts` (if it must pass confidence through)
- Modify: `src/domain/import/types.ts` if needed

**Interfaces:**
- Produces: `export type SplitConfidence = "clear" | "unclear"`
- Produces: `export type SplitResult = { chapters: ManuscriptChapter[]; confidence: SplitConfidence }`
- Produces: `export function splitIntoChaptersWithConfidence(input: SplitInput): SplitResult`
- Keep existing `splitIntoChapters` as thin wrapper returning `.chapters` for backward compatibility

**Rules:** `clear` when ≥2 chapters from form-feed or ≥2 heading-based chapters; else `unclear`.

- [ ] **Step 1:** Add failing tests for clear (Chapter 1/2) vs unclear (blob) confidence
- [ ] **Step 2:** Implement `splitIntoChaptersWithConfidence`; keep `splitIntoChapters` working
- [ ] **Step 3:** `npm test -- src/domain/import/splitChapters.test.ts`
- [ ] **Step 4:** Commit `feat(import): add split confidence clear vs unclear`

---

### Task 2: AI smart split (domain only)

**Files:**
- Create: `src/domain/import/smartSplitWithAi.ts`
- Create: `src/domain/import/smartSplitWithAi.test.ts` (mock `callAI`)

**Interfaces:**
- Consumes: `callAI` from `@/ai/router`, plain text manuscript
- Produces: `export type ProposedChapter = { title: string; startOffset: number; endOffset: number }`
- Produces: `export async function smartSplitWithAi(plainText: string, opts?: { signal?: AbortSignal }): Promise<ManuscriptChapter[]>`
- Validate offsets, reject empty/overlapping; convert slices via existing `plainToHtml` / `wrapTitleHtml`
- On parse failure throw; orchestrator catches and falls back

- [ ] **Step 1:** Failing tests for JSON parse + offset validation + happy path with mocked AI
- [ ] **Step 2:** Implement prompt + parser + HTML chapter build
- [ ] **Step 3:** `npm test -- src/domain/import/smartSplitWithAi.test.ts`
- [ ] **Step 4:** Commit `feat(import): AI smart chapter split helper`

---

### Task 3: Import progress + review map UI

**Files:**
- Create: `src/components/import/ImportProgressModal.tsx`
- Create: `src/components/import/ChapterReviewMap.tsx`
- Create: `src/domain/import/importProgressTypes.ts`

**Interfaces:**
- Produces stages enum/labels matching spec: Reading, Detecting chapters, Finding breaks (AI), Review, Creating project, Analyzing story, Writing Story Bible, Done
- Progress modal: stage label, bar, Cancel callback
- Review map: list of `{ title, preview, wordCount }`, rename, merge-with-next, Cancel / Use single chapter / Confirm

- [ ] **Step 1:** Build presentational components (no store coupling beyond props)
- [ ] **Step 2:** Minimal smoke test or Story-free render test if project pattern exists; else rely on orchestrator tests
- [ ] **Step 3:** Commit `feat(import): progress modal and chapter review map`

---

### Task 4: Orchestrator `runSmartManuscriptImport`

**Files:**
- Create: `src/domain/import/runSmartManuscriptImport.ts`
- Create: `src/domain/import/runSmartManuscriptImport.test.ts`
- Modify: `src/domain/import/importManuscript.ts` — extract `createProjectFromChapters(chapters, projectName)` used by both legacy and smart paths
- Modify: `src/domain/import/importAnyFile.ts` — manuscript branch calls orchestrator when UI passes hooks; keep sync API or add `importAnyFileSmart`

**Interfaces:**
- Produces: `runSmartManuscriptImport(file, { canUseAi, onProgress, requestReview, signal })`
- Flow per spec; `requestReview` returns confirmed chapters or cancel
- After create: if canUseAi, `runAnalyzeStory` with bible surface prioritized, then `applySelectedProposal` filtering bible rows only
- Wire Homepage / Settings / CommandPalette to use smart path with modal host

- [ ] **Step 1:** Refactor create-from-chapters; unit test offline clear/unclear without AI
- [ ] **Step 2:** Wire UI entry points + modal host in Homepage (primary) and shared helper for Settings/CommandPalette
- [ ] **Step 3:** `npm test` for import domain tests
- [ ] **Step 4:** Commit `feat(import): smart manuscript import orchestrator`

---

### Task 5: Auto Analyze + Bible apply + docs

**Files:**
- Modify: orchestrator + possibly thin `src/domain/import/runImportAnalyze.ts`
- Modify: `docs/plans/HOW-IT-SHOULD-WORK.md` — import auto-runs Analyze + auto-applies Bible
- Modify: `docs/superpowers/specs/2026-09-23-smart-import-chapters-bible-design.md` status if needed

- [ ] **Step 1:** Implement Analyze+Bible apply with progress labels; cancel mid-analyze keeps chapters
- [ ] **Step 2:** Update HOW-IT-SHOULD-WORK policy text
- [ ] **Step 3:** Commit `feat(import): auto Analyze and apply Story Bible after import`

---

### Task 6: Branch verification

- [ ] `npm test` full suite (note pre-existing failures if any; new tests must pass)
- [ ] `npx tsc --noEmit` if usually used
- [ ] Push `feature/smart-import-chapters-bible` and open PR **into main** (do not merge)
- [ ] Report PR URL to parent

## Spec coverage checklist

- Hybrid clear/unclear — Task 1+4
- Titles keep on clear — Task 4
- AI titles only when AI split — Task 2+4
- Review map — Task 3+4
- Progress UI — Task 3+4
- Auto Analyze + Bible auto-apply — Task 5
- Offline safe — Task 4
- project zip untouched — Task 4 constraint
- Docs policy — Task 5
