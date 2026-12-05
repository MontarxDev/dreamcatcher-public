# Series Next-Book Brainstorm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Series Codex **Next book ideas** control that proposes ~5 next volumes from existing series books (pattern-aware), posts History cards, and optionally **Create book** (empty project + series membership + synopsis).

**Architecture:** Pure domain helpers assemble capped series context and run a cheap JSON brainstorm via existing `callAI` / spark batch patterns; results land in History like other brainstorm cards with a Create-book action; Series Codex hosts the button. Reuse `createProject`, `addProjectToSeries`, `setBookSynopsis` — no manuscript bodies in the prompt.

**Tech Stack:** TypeScript, React, Zustand (`seriesStore`, `projectStore`, `historyStore`), existing AI router / `runSpark` patterns, Vitest, Tauri.

**Spec:** `docs/superpowers/specs/2026-09-23-series-next-book-brainstorm-design.md`

## Global Constraints

- Branch: `feature/series-next-book-brainstorm` under `/workspace/DreamCatcher` (or matching worktree). Do **not** merge to `main`.
- Standing loop: unit tests → UI smoke → fix → re-smoke; AppImage spot-smoke when queue clear.
- Cheap AI only; soft-fail when `!canUseAi()`; no white screens.
- No homepage twin button; no auto-import/Analyze on Create book.
- Prefer small focused new files under `src/domain/series/` over bloating `runSpark.ts` unless a thin wrapper is cleaner.

## File map

| File | Responsibility |
|------|----------------|
| `src/domain/series/assembleNextBookContext.ts` | Build ordered book + light Codex context (capped) |
| `src/domain/series/assembleNextBookContext.test.ts` | Order, synopsis fallback, empty members, caps |
| `src/domain/series/runSeriesNextBookBrainstorm.ts` | Prompt + parse → idea objects; gate with canUseAi |
| `src/domain/series/runSeriesNextBookBrainstorm.test.ts` | Mock AI; parse; offline |
| `src/domain/series/createBookFromNextIdea.ts` | createProject + add to series + set synopsis |
| `src/domain/series/createBookFromNextIdea.test.ts` | Store/API mocks |
| `src/components/bible/SeriesCodexPanel.tsx` | Next book ideas button + disabled/hint + wiring |
| History card action (find existing brainstorm card UI) | **Create book** button on next-book cards |
| Optional: `src/domain/history/*` or history card component | Card meta `kind: series-next-book` |

Discover exact History card component names on disk before editing (search `brainstorm`, `HistoryCard`, `keeper`).

---

### Task 1: Assemble next-book context

**Files:**
- Create: `src/domain/series/assembleNextBookContext.ts`
- Create: `src/domain/series/assembleNextBookContext.test.ts`

**Produces:**
- `export type SeriesNextBookMember = { projectId: string; title: string; synopsis: string }`
- `export type SeriesNextBookContext = { seriesId: string; seriesName: string; members: SeriesNextBookMember[]; codexSnippet: string }`
- `export function assembleNextBookContext(args: { series: SeriesRecord; projectNameById: Record<string, string>; projectBlurbById?: Record<string, string>; maxCodexChars?: number }): SeriesNextBookContext`

- [ ] **Step 1:** Failing tests: empty members → empty list; order follows `memberProjectIds`; synopsis from `bookSynopses` else blurb else `""`; Codex snippet truncated under cap.

- [ ] **Step 2:** Implement assembler using series record fields as on disk (`memberProjectIds`, `bookSynopses`, `codex`). Do not load chapter HTML.

- [ ] **Step 3:** Tests pass. Commit: `feat(series): assemble capped context for next-book brainstorm`

---

### Task 2: Run next-book brainstorm (AI)

**Files:**
- Create: `src/domain/series/runSeriesNextBookBrainstorm.ts`
- Create: `src/domain/series/runSeriesNextBookBrainstorm.test.ts`

**Produces:**
- `export type SeriesNextBookIdea = { title: string; premise: string; howItFits: string; hook?: string }`
- `export async function runSeriesNextBookBrainstorm(ctx: SeriesNextBookContext, opts?: { callAi?; signal? }): Promise<{ ideas: SeriesNextBookIdea[]; error?: string }>`

- [ ] **Step 1:** Tests with mock AI returning JSON array of 5 ideas; invalid JSON → error + empty ideas; when canUseAi false → soft error without calling AI.

- [ ] **Step 2:** Implement prompt per spec (infer pattern; no franchise switch; distinct from existing books). Prefer one `callAI` returning JSON for cost, or batch of 5 short calls matching Brainstorm — **prefer single JSON response** for this tool. Use cheap model path consistent with Brainstorm/Story Tools.

- [ ] **Step 3:** Robust parse (strip fences; filter incomplete objects). Commit: `feat(series): AI next-book brainstorm runner`

---

### Task 3: Create book from idea

**Files:**
- Create: `src/domain/series/createBookFromNextIdea.ts`
- Create: `src/domain/series/createBookFromNextIdea.test.ts`

**Produces:**
- `export async function createBookFromNextIdea(args: { seriesId: string; idea: SeriesNextBookIdea }): Promise<{ projectId: string }>`

- [ ] **Step 1:** Test: calls `createProject(title)`, `addProjectToSeries(seriesId, id)`, `setBookSynopsis(seriesId, id, premise)` (match real store/API signatures).

- [ ] **Step 2:** Implement; sanitize empty title → `"Untitled book"`; do not run import/Analyze.

- [ ] **Step 3:** Commit: `feat(series): create empty series book from next-book idea`

---

### Task 4: Series Codex UI — Next book ideas

**Files:**
- Modify: `src/components/bible/SeriesCodexPanel.tsx` (and Series dialog if Codex is only nested — prefer where ordered books already render)

- [ ] **Step 1:** Add **Next book ideas** button near member list. Disabled when `memberProjectIds.length === 0` with hint. Optional note when length === 1.

- [ ] **Step 2:** On click: if `!canUseAi()` soft toast/fail; else assemble context from series + projectStore names; run brainstorm; push ~5 History entries (reuse how Brainstorm posts cards — find `historyStore.add` / equivalent). Show progress label “Brainstorming next books…”.

- [ ] **Step 3:** Manual/dev smoke note in commit body. Commit: `feat(series): Next book ideas button on Series Codex`

---

### Task 5: History card — Create book action

**Files:**
- Modify: History card component(s) that render brainstorm results (locate via ripgrep)

- [ ] **Step 1:** Tag next-book history items with meta (`tool: "series-next-book"` or similar) including structured idea fields.

- [ ] **Step 2:** When meta matches, show **Create book** button → `createBookFromNextIdea` → toast → series list updates.

- [ ] **Step 3:** Unit or light component test if cheap; else smoke. Commit: `feat(series): Create book action on next-book History cards`

---

### Task 6: Smoke + AppImage

- [ ] **Step 1:** Dev smoke checklist:
  - 3-book series with synopses → Next book ideas → cards with title/premise/fit
  - Create book → new member + synopsis
  - 0 books → disabled
  - Offline → soft-fail
- [ ] **Step 2:** Screenshots under `/workspace/smoke-series-next-book/`
- [ ] **Step 3:** Rebuild AppImage; packaged spot-smoke same critical paths
- [ ] **Step 4:** Push branch; open PR draft optional (do not merge)

---

## Done when

- Spec behaviors implemented on feature branch
- Unit tests green for assembler, runner, create-book
- Dev + AppImage smoke PASS for happy path + disabled + offline
- No main merge
