# Insert before (History cards) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "Insert before" action to History cards that mirrors "Insert after" but lands the result immediately before the original selection.

**Architecture:** A pure `insertBeforePlan` (sibling of `insertAfterPlan` in `src/lib/historyAnchor.ts`) decides the position and separators; `insertBeforeRange` in `src/lib/editorRegistry.ts` applies it as one TipTap transaction and returns where the original text now sits. `HistoryCardView` reuses the shared `resolveAnchor` (same doc check, stored range → unique re-anchor → honest refusal) and, after a successful non-moved insert, shifts the card's stored range so Replace / Preview still pass their integrity check.

**Tech Stack:** React 19, TipTap 3 / ProseMirror, zustand, vitest + happy-dom + Testing Library, Playwright (QA smoke).

**Spec:** `/workspace/DreamCatcher-QA/proposals/2026-09-25-background-analyze-and-insert-before.md` §1.6, §8, §10 Q10 = (a).

## Global Constraints

- Same tools as Insert after, incl. Related Words (`usesInsertAfterFromHistory`: rewrite, toneRestyle, sensory, quickEdit, expand, Related Words describe cards).
- No apply-mode picker in the selection menu; no background sync engine; no AI prompt changes.
- Never a silent caret insert: wrong doc / no snippet / missing / ambiguous → the same message + Insert at cursor / Copy / Cancel notice Insert after shows.
- Spacing mirrors Insert after: never inside a word, exactly one space where words meet, none at a block edge / after opening punctuation. Multi-line payloads use the same hardBreak conversion as Insert after.
- One undo step (single `insertContentAt` chain).
- Replace / Preview never relocate (AGENTS.md): only a non-moved insert shifts the stored range.
- Vite dev ports 5182-5189 only.

---

### Task 1: `insertBeforePlan` + `insertBeforeRange` (editor layer)

**Files:**
- Modify: `src/lib/historyAnchor.ts` (add `insertBeforePlan` next to `insertAfterPlan`)
- Modify: `src/lib/editorRegistry.ts` (add `insertBeforeRange` next to `insertAfterRange`)
- Test: `src/lib/historyAnchor.test.ts` (new `describe("insertBeforeRange")`)

**Interfaces:**
- Produces: `insertBeforePlan(doc, from, to, text): { at: number; text: string; source: AnchorRange } | null`
- Produces: `insertBeforeRange(from, to, text): { from: number; to: number } | null` — the original text's range after the insert (null = refused / no editor).

- [ ] Step 1: failing tests — whole word mid-sentence (`"Mara said nothing."`, "said" + "quietly" → `"Mara quietly said nothing."`); paragraph start (no leading space, one trailing space); partial-word selection (`"rey"` of "grey") lands before the whole word; opening quote before the selection gets no extra space; leading/trailing spaces in payload not doubled; out-of-bounds / empty payload → null and doc unchanged; returned range holds the original text; one `undo()` restores the doc exactly; multi-line payload uses a hard break like Insert after.
- [ ] Step 2: `npx vitest run src/lib/historyAnchor.test.ts` → FAIL (`insertBeforeRange` is not exported).
- [ ] Step 3: implement.

```ts
// historyAnchor.ts
export function insertBeforePlan(doc, from, to, text) {
  const size = doc.content.size;
  if (from < 0 || from > size || to < 0 || to > size) return null;
  const trimmed = shrinkRangeToContent(doc, Math.min(from, to), Math.max(from, to));
  if (!trimmed) return null;
  const at = wordStartBefore(doc, trimmed.from);
  const body = text.replace(/^[ \t]+|[ \t]+$/g, "");
  if (!body) return null;
  const before = charAt(doc, at - 1);
  const after = charAt(doc, at);
  const lead = isWordChar(before) || closesBeforeSelection(doc, at - 1) ? " " : "";
  const trail = isBlankOrBoundary(after) ? "" : " ";
  return { at, text: `${lead}${body}${trail}`, source: trimmed };
}
// editorRegistry.ts
export function insertBeforeRange(from, to, text) {
  const editor = getActiveEditor();
  if (!editor) return null;
  const plan = insertBeforePlan(editor.state.doc, from, to, text);
  if (!plan) return null;
  const sizeBefore = editor.state.doc.content.size;
  editor.chain().focus().insertContentAt(plan.at, plainTextToInsertContent(plan.text)).run();
  const delta = editor.state.doc.content.size - sizeBefore;
  return { from: plan.source.from + delta, to: plan.source.to + delta };
}
```

- [ ] Step 4: re-run → PASS.
- [ ] Step 5: commit `feat(history): insertBeforeRange editor primitive`.

### Task 2: History card "Insert before" action

**Files:**
- Modify: `src/domain/history/historyApply.ts` (`usesInsertBeforeFromHistory` = same policy, exported separately)
- Modify: `src/components/sidebar-right/HistoryCardView.tsx` (Action + handler + range shift + Related Words hint copy; honest "Insert" label when a card has no stored range)
- Test: `src/components/sidebar-right/historyCardInsertBefore.test.tsx` (new), `src/domain/history/historyApply.test.ts`

**Interfaces:**
- Consumes: `insertBeforeRange(from, to, text): { from; to } | null` (Task 1), `resolveHistoryAnchor` (existing).
- Produces: button with accessible name "Insert before", flashes "Inserted before" / "Inserted before (text had moved)".

- [ ] Step 1: failing tests mirroring `historyCardInsertAfter.test.tsx`: match → `insertBeforeRange(10, 30, "New words")` + "Inserted before" + card range shifted to the returned range; wrong chapter → refuse (no caret insert); moved → re-anchor, "Inserted before (text had moved)", stored range NOT changed; no unique match → refuse + Insert at cursor offer; legacy card without snippet → legacy notice; Related Words: button disabled until a word is picked, inserts only the picked word; presetId-only Related Words card gets it; not shown for describe (non Related Words), feedback, continuity, brainstorm, write, and not shown when the card has no valid stored range; rangeless rewrite card's insert button is labelled "Insert" (it inserts at the cursor). Policy test: `usesInsertBeforeFromHistory` matches `usesInsertAfterFromHistory` for all tools.
- [ ] Step 2: run the new test file → FAIL (no "Insert before" button).
- [ ] Step 3: implement: `onInsertBefore` (clear preview first, "Pick a word first", `resolveAnchor(applyText, { allowMove: true })`, call `insertBeforeRange`, flash, and when `!target.moved` `updateCard(card.id, { sourceFrom: r.from, sourceTo: r.to })`); render `<Action label="Insert before">` (icon `ArrowUpToLine`) right before the Insert after action, gated by `insertBefore = usesInsertBeforeFromHistory(...) && rangeOk`; hint copy "Pick one word, then Replace … or insert it before or after."
- [ ] Step 4: run → PASS; run the other History card tests.
- [ ] Step 5: commit `feat(history): Insert before on History cards`.

### Review follow-ups (folded in after self-review)

- `source` is the trimmed original range (not the word start), so a legacy mid-word card's shifted range still holds exactly its snippet.
- Straight quotes: `opensAfterSelection` / `closesBeforeSelection` decide spacing by context (no space inside an opening `"`, none before a closing one) — also fixes the same nit in Insert after.
- `HistoryCard.sourceRangeBeforeInsert`: the pre-insert position, tried as a second exact candidate by the shared `resolveAnchor`, so Replace / Preview / Insert still verify after the Insert before is undone. Tests: `historyCardInsertBefore.test.tsx` ("Insert before, Undo, then Replace…", "…twice (after Undo)…", "neither known position…").

### Task 3: Docs, full verification, UI smoke, PR

- [ ] `HOW-IT-WORKS.md` §7 Apply + §12 Actions table: add Insert before row.
- [ ] `npx vitest run`, `npx tsc --noEmit`, `npm run build` — all clean.
- [ ] Playwright smoke `/workspace/DreamCatcher-QA/insert-before-smoke.mjs` on Vite :5182 with mock Ollama: real Rewrite run from a selection → Insert before lands before the selection → Ctrl+Z reverts → Insert after still works; Related Words run → pick → Insert before; Replace still works after Insert before. Screenshots → `/workspace/screenshots/insert-before/`.
- [ ] Re-run `/workspace/DreamCatcher-QA/dialog-clip-audit.mjs` (card footer gained a button) → 0 failures.
- [ ] Code review (requesting-code-review), fix findings, re-verify, PR, merge with `--match-head-commit`.
