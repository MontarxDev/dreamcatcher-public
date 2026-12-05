# Update outline summary from chapter (Approach A)

Date: 2026-09-24  
Status: Locked (Approach A — no Acts, no full-outline rewrite)  
Audience: Implementer on `feat/outline-summary-from-chapter`

## Problem

Writers link Plot outline rows to manuscript documents (`OutlineChapter.documentId`) but must hand-maintain `summary`. typical workflow wants one control: summarize the linked chapter body into that row’s summary, with History-first trust (never silent overwrite of a non-empty summary).

## Goals

1. One control on a Bible → Plot outline row that has a linked document.
2. Cheap/mini summarize of that document’s body (configured cheap models; small prompt; no heuristic N/A path).
3. Result lands in **History**; Accept writes **only** that outline row’s `summary`.
4. Non-empty existing summary requires an explicit confirm before overwrite (History Accept alone is not enough when the field already has text).
5. Continuity / `formatBibleForPrompt` keep consuming outline summaries unchanged.

## Non-goals (this PR)

- Acts dividers
- Full-outline rewrite / canvas outline replace
- Hide-from-AI (already shipped #36)
- Draft Detection underlines
- Start Chapter from outline (create doc + set `documentId` + open) — optional; **skip** unless trivial

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Scope | Single-row summary update only |
| Trigger | Button on Plot outline row when `documentId` set |
| Label | **Update summary from chapter** |
| Model path | `callAI` via existing `bible-suggest` tool routing (cheap/local defaults) |
| Body source | Linked document HTML → `htmlToPlain`; slice ~4k chars |
| Empty body | Error — do not invent |
| `excludeFromAi` | Block — clear error (research notes must not feed summarize) |
| Trust | History pending → complete → Accept; extra `requestConfirm` when existing `summary` non-empty |
| Write | Only `plot.outlineChapters[i].summary` for that `outlineChapterId` |
| Title / POV / tense / documentId | Untouched |
| Accept label | **Accept into outline summary** |

## Technical sketch

### Domain (`src/domain/bible/updateOutlineSummaryFromChapter.ts`)

- Pure helpers:
  - `outlineSummaryOverwriteNeedsConfirm(existingSummary: string): boolean`
  - `applyOutlineChapterSummary(outlineChapterId, text): boolean` — store write of summary only
  - `resolveLinkedChapterPlain(outlineChapterId): { plain, chapterTitle, documentTitle } | throws`
- Runner `updateOutlineSummaryFromChapter(outlineChapterId, signal?)`:
  - Resolve outline row + linked doc; reject missing link / empty plain / excludeFromAi
  - History `addPending` with `tool: "bible-suggest"` and `bibleSuggestTarget: { kind: "outlineChapterSummary", outlineChapterId }`
  - `callAI` cheap synopsis prompt (plain text, 3–6 sentences, no markdown)
  - `finishCard` / `failCard`

### Extend bible-suggest target

- `BibleSuggestTarget` += `{ kind: "outlineChapterSummary"; outlineChapterId: string }`
- `bibleSuggestAcceptLabel` → `"Accept into outline summary"`
- `acceptBibleFieldSuggestion` → overwrite that row’s `summary` (caller confirms when needed)

### UI

- `BibleModal` `PlotTab`: when `ch.documentId`, show button **Update summary from chapter** (disabled offline / busy / no doc).
- Toast on ready with Accept action (same pattern as `SuggestFieldButton`).
- `HistoryCardView.onAcceptBibleSuggest`: if target is `outlineChapterSummary` and existing summary non-empty, `requestConfirm` then accept.

### Tests (TDD)

- Resolve: linked body → plain; empty / missing / excludeFromAi throw.
- Overwrite gate: empty → no extra confirm; non-empty → needs confirm.
- Apply: only that row’s summary changes; other fields/rows intact.
- Accept label + suggest target round-trip on History card shape.
- Focused vitest + `tsc --noEmit`.

## Verify (manual)

1. Story Bible → Plot → link an outline row to a chapter with prose → **Update summary from chapter**.
2. History card appears; Accept with empty summary fills the row.
3. Run again with non-empty summary → confirm dialog → Accept overwrites only that summary.
4. Unlinked row: no button. Empty / excludeFromAi doc: clear error toast.
