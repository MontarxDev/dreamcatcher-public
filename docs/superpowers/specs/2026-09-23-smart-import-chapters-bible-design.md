# Smart Import: AI chapter split, titles, Analyze + Story Bible

Date: 2026-09-23  
Status: Approved for implementation planning  
Audience: Grok Build / implementer on box

## Problem

Manuscript import today parses files and splits chapters only with heuristics (`splitChapters.ts`: form-feed, `Chapter N` / `Ch. N`, markdown `#`). Unmarked manuscripts land as one chapter titled from the filename. Users must hand-split and rename. Analyze does not run after import (toast CTA only). Long AI work has no clear progress UI.

## Goals

1. Import a story and get sensible chapter breaks without manual splitting.
2. When AI must guess breaks, propose content-based chapter titles.
3. When breaks are already clear from headings, keep those titles (no AI rename).
4. After chapters exist, auto-run Analyze and **auto-apply Story Bible** entries.
5. Show visible multi-stage progress whenever AI (or long import work) is running.
6. Never break offline / no-AI import, `.zip` restore, or Bible CSV import.

## Non-goals (v1)

- Re-splitting an already-opened project.
- Auto-applying Canvas, Draft, or World Map Analyze outputs.
- Changing AI provider settings UI.
- Silent rename when headings were already clear.
- Requiring AI for Import to succeed.

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Apply strategy | **Hybrid:** auto-apply when splits look clear; open review map only when AI guessed breakpoints |
| Titles on clear splits | **Keep heading titles**; AI-name only when AI also guessed splits |
| Post-import Analyze | **Auto-run** when AI available |
| Story Bible | **Auto-apply** entries; user edits Bible afterward if wrong |
| Other Analyze surfaces | **Not** auto-applied in v1 (Canvas / Draft / World Map) |
| Progress | Required for all AI stages (and long create/analyze) — labeled stages + bar, not spinner-only |

## Current extension points (do not rewrite)

| Area | Path | Role |
|------|------|------|
| Import router | `src/domain/import/importAnyFile.ts` | Route project zip vs manuscript |
| Manuscript import | `src/domain/import/importManuscript.ts` | Create project + docs |
| Parse | `src/domain/import/parseManuscript.ts` | Extract text/HTML |
| Heuristic split | `src/domain/import/splitChapters.ts` | Clear vs single-blob |
| Title suggest (post-hoc) | `src/domain/tools/suggestChapterTitles.ts` | Per-chapter; reuse prompt ideas only |
| AI gate | `canUseAi` / existing offline hints | Gate every AI stage |
| Analyze | `src/domain/analyze/*` | Reuse; add import mode `autoApplyBible: true` |
| Persistence | `projectsApi` / `DocumentNode` | No new schema fields in v1 |

## Pipeline

```
File pick
  → Parse (existing)
  → Heuristic split (existing) + confidence: clear | unclear
  → If unclear && canUseAi:
        AI propose breakpoints + titles
        → Review map → Cancel | Use single chapter | Confirm
    Else if unclear && !canUseAi:
        Heuristic fallback (usually 1 chapter); toast smart-split skipped
    Else (clear):
        Keep chapters + heading titles; no review; no AI rename
  → Create project + documents (existing orchestration)
  → If canUseAi:
        Progress: Analyzing… → Writing Story Bible…
        Run Analyze; auto-apply Story Bible only
    Else:
        Toast Bible not built; import still succeeds
  → Open editor; optional highlight Bible
```

### Confidence: “clear” vs “unclear”

**Clear** (auto-apply, keep titles):

- Form-feed produces ≥2 non-empty parts, or
- ≥2 heuristic chapter headings (`Chapter N` / `Ch. N` / markdown H1) yielding ≥2 chapters

**Unclear** (AI path when available):

- Zero headings → single blob
- Only one heading at start with everything in one chapter and no other markers
- Ambiguous / weak splits as defined by implementer tests (document in code); when in doubt, treat as unclear only if AI is on — prefer clear if heuristics already returned ≥2 solid chapters

## Review map (AI-guessed splits only)

Shown **before** project creation:

- Rows: editable title, word/char count, ~2-line preview
- v1 actions: rename, merge with next, Cancel, Use single chapter, Confirm chapters
- Defer: split-at-arbitrary-offset (nice-to-have)

## Progress UI

Modal or panel with:

- Ordered stage labels (Reading → Detecting chapters → Finding breaks (AI) → Review → Creating project → Analyzing story → Writing Story Bible → Done)
- Overall progress bar (determinate where counts exist; indeterminate only within a single AI call)
- Cancel:
  - Before create: abort, no project
  - During Analyze/Bible: keep project + chapters; stop further Bible writes; toast incomplete Bible

Never leave the user on a blank wait with no stage text.

## Errors

| Case | Behavior |
|------|----------|
| Parse fail | No project; existing error toast |
| AI split fail/timeout | Fall back to heuristic; toast; continue create; Analyze if still available |
| Cancel before create | No project |
| Cancel during Analyze | Keep chapters; Bible may be partial or empty; toast |
| Bible apply mid-fail | Best-effort apply + toast with applied count (N of M) |
| Offline | Heuristic import only; no review; no Analyze |

## Policy change (document in `docs/plans/HOW-IT-SHOULD-WORK.md` / tracker)

Previous rule: import never auto-runs Analyze (toast CTA only).  
**New rule for Smart Import:** when AI is available after a successful manuscript import, Analyze runs automatically and Story Bible entries are auto-applied. Canvas/Draft/World Map remain non-auto. Manual Analyze from the editor keeps its existing propose→review behavior for non-import runs (or for non-Bible outputs).

Update `docs/plans/HOW-IT-SHOULD-WORK.md` in the same PR so docs match code.

## Implementation sketch (for plan, not code yet)

1. Extend `splitChapters` (or wrapper) to return `{ chapters, confidence }`.
2. Add `smartSplitWithAi.ts` (prompt: breakpoints as character offsets or paragraph indices + titles; validate bounds; reject overlapping/empty).
3. Add `ImportProgress` UI + orchestrator wrapping `importManuscriptFile`.
4. Add import Analyze mode: run pipeline with `autoApplyBible: true`; skip review modal for Bible; do not auto-apply other artifacts.
5. Wire homepage / Settings / command palette manuscript import through orchestrator (project zip path unchanged).
6. Tests: unit for confidence + AI parse/validate; integration/e2e acceptance below.

## Acceptance tests (Grok Build / CI)

1. Offline + marked Chapter 1/2 → multi-chapter, titles kept, no review, no Bible, success.
2. Offline + unmarked blob → single chapter, no crash, no AI UI.
3. Online + unmarked → progress → review map with AI titles → Confirm → chapters with those titles.
4. Online + marked → no review, titles unchanged, Analyze progress → Bible entries present without Bible review modal.
5. Cancel during Analyze → chapters remain; Bible not required complete.
6. `.zip` and Bible CSV unchanged.
7. Manual Analyze from editor still works; import mode does not break non-import review for other surfaces.
8. No regressions to unrelated More Tools hosts from this PR’s touch set.

## Risks

- Auto-applied Bible may be wrong → mitigate with easy Bible edit and toast counts.
- Large manuscripts / token limits → chunk or summarize for split prompt; document max size in UI.
- Double-fire with existing Suggest Titles → import path does not auto-call per-chapter suggest when clear.

## Open for implementation plan only

Exact prompt JSON schema, chunking strategy for long books, and whether Bible apply is transactional vs best-effort per entry (spec prefers best-effort + count toast).
