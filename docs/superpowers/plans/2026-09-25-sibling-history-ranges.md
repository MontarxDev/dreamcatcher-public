# Live History card ranges (sibling cards) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep every History card's stored selection range valid while the chapter is edited (Insert before / after / Replace from another card, ordinary typing, Undo), so sibling cards' Replace / Preview keep working — exactly, never by searching.

**Architecture:** One ProseMirror transaction listener per editor instance (`attachHistoryRangeTracking`, installed by `DocumentEditor`, which is keyed per document) maps the live range of every card anchored in that document through `tr.mapping`. Ranges live in a session-only module map (`src/domain/history/rangeTracker.ts`), not in the zustand store, so typing never re-renders the History list. When an edit deletes content at the anchored text's start or end (Replace of that text, deleting it, a larger replace around it) mapping would be lossy, so the entry is **frozen** at its last exact position; it unfreezes when that exact position holds the card's text again (Undo). `HistoryCardView` resolves anchors from `liveCardRange(card)`; the resolver's snippet check still decides, so an edited anchor refuses honestly.

**Tech Stack:** TipTap 3 / ProseMirror (`Transaction.mapping`, `MapResult.deletedAfter/deletedBefore`), zustand (read-only access to cards), vitest + happy-dom, Playwright smoke.

## Global Constraints

- Exact only: no fuzzy search added; Replace / Preview never relocate to another occurrence (AGENTS.md Trust / Replace).
- Honest invalidation: edited / deleted anchored text → "Source changed" refusal (resolver snippet check), Insert before / after keep their existing unique re-anchor.
- Session-only: live ranges are in memory; nothing new is persisted (History already persists only brainstorm keepers).
- One listener per editor, no per-card listeners; selection-only transactions are ignored.
- Whole-document reloads (`replaceContentExternally`: chapter switch, Find & Replace, Cleanup, DB reload) are not mapped (ranges keep their last values; the snippet check decides, as today).
- Undo-then-Replace after an Insert before (PR #52) keeps working — now via mapping, so `sourceRangeBeforeInsert` is removed.
- No Story Bible code touched. Vite ports 5182-5189.

---

### Task 1: `rangeTracker` (mapping core + listener)

**Files:**
- Create: `src/domain/history/rangeTracker.ts`
- Modify: `src/lib/replaceContentExternally.ts` (export `EXTERNAL_REPLACE_META`, set it on the transaction)
- Test: `src/domain/history/rangeTracker.test.ts` (real TipTap `Editor` + StarterKit + real `editorRegistry` actions)

**Interfaces (produced):**
- `liveCardRange(card: Pick<HistoryCard, "id" | "sourceFrom" | "sourceTo">): { from: number; to: number } | null`
- `setLiveCardRange(card: Pick<HistoryCard, "id" | "sourceFrom" | "sourceTo">, range: { from: number; to: number }): void` (an entry remembers the stored range it was derived from and is ignored once that changes — found during Task 2: a reused card id must not inherit a stale live range)
- `attachHistoryRangeTracking(editor: { on; off }, documentId: string): () => void`
- `resetLiveCardRanges(): void` (tests)

Mapping rule per card entry `{ from, to, frozen }`:

```ts
if (frozen) { if (holdsSnippet(tr.doc, from, to, snippet)) frozen = false; return; }
const a = tr.mapping.mapResult(from, 1);   // text inserted at the start goes before it
const b = tr.mapping.mapResult(to, -1);    // text inserted at the end goes after it
if (a.deletedAfter || b.deletedBefore || b.pos <= a.pos) frozen = true; // keep last exact position
else { from = a.pos; to = b.pos; }
```

- [ ] Step 1: failing tests — sibling follows Insert before; Insert after leaves it valid; Replace of an earlier sentence shifts a later card exactly; typing above shifts / typing below doesn't; typing inside → refuses, deleting the typed text → works again; Replace of the same range by a sibling → refuses, Undo → works; deleting the anchored text → refuses, Undo → works; nested Related Words card inside a replaced sentence → refuses, Undo → works; own Insert before + Undo → Replace target is the original text; never relocates to another occurrence after the anchored one is deleted; external replace not mapped; other documents' cards untouched; selection-only transactions no-op; removed cards pruned; pending cards tracked.
- [ ] Step 2: run → FAIL (module missing).
- [ ] Step 3: implement as above (+ `EXTERNAL_REPLACE_META` skip, prune ids not in the store).
- [ ] Step 4: run → PASS. Step 5: commit.

### Task 2: wire it in

**Files:**
- Modify: `src/components/editor/DocumentEditor.tsx` (one `useEffect` → `attachHistoryRangeTracking(editor, documentId)`)
- Modify: `src/components/sidebar-right/HistoryCardView.tsx` (`resolveAnchor` reads `liveCardRange(card)`; Insert before sets `setLiveCardRange` instead of `updateCard`; drop the `sourceRangeBeforeInsert` candidate)
- Modify: `src/domain/history/types.ts`, `src/stores/historyStore.ts` (remove `sourceRangeBeforeInsert`)
- Test: `historyCardInsertBefore.test.tsx` (live range assertions; card uses the tracker's range for Replace), `DocumentEditor` wiring covered by the smoke.

- [ ] Failing card tests → implement → PASS → commit.

### Task 3: docs, verification, smoke, PR

- [ ] `HOW-IT-WORKS.md` §12 (live ranges paragraph), AGENTS.md Trust / Replace bullet.
- [ ] Full `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- [ ] Extend `/workspace/DreamCatcher-QA/insert-before-smoke.mjs`: M1 Insert before from card A → Replace from sibling B works; M2 typing above → B's Replace still works; M3 edit inside B's text → B refuses honestly, Undo → works; screenshots in `/workspace/screenshots/insert-before/`.
- [ ] `dialog-clip-audit.mjs` → 0 failures. Self-review, PR, merge with `--match-head-commit`.
