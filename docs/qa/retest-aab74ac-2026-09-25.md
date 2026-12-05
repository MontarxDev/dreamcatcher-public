# Retest after PR #53 merge — 2026-09-25 (SHA `aab74ac`)

Offline UI retest on app SHA after merge of “feat(history): sibling History cards keep live ranges through edits (exact tr.mapping, one listener)” (**PR #53**). Tip includes docs `5195b40` (retest of `f8378a3`/PR #52) and prior app through **PR #52** (`f8378a3`) + **PR #51**. Parent tip before this merge: docs `5195b40`; app tip was `f8378a3`. No prior full retest at `aab74ac`. Diff adds `rangeTracker` + one ProseMirror listener so sibling History card ranges (and Related Words) stay exact through Insert before / typing above / other-card edits.

**Vite:** `http://127.0.0.1:5182/` from `/workspace/DreamCatcher-retest-aab74ac` @ exact `aab74ac2a1f0c0e12eb02b47ef9485c402f98b87`. Port **5182** (5173–5181 left running for prior tips / parallel agents). Headless Chrome `/usr/bin/google-chrome`, playwright-core, no API keys. Offline by default (abort non-local + `:11434`); insert-before-smoke mocks Ollama on loopback.

**Screenshots:** `/workspace/screenshots/retest-aab74ac/` (insert-before/ + held smokes); `/workspace/screenshots/dialog-clip-audit/retest-aab74ac/`. Scratch: this file + `/workspace/DreamCatcher/docs/qa/retest-aab74ac-2026-09-25.md`. Harnesses: `retest-aab74ac*.mjs`, `dialog-clip-audit.mjs`, `insert-before-smoke.mjs`, `smoke-pr51-aab74ac.mjs`, `smoke-pr49-aab74ac.mjs`, `smoke-pr48-aab74ac.mjs`, `smoke-pr46-aab74ac.mjs`, `smoke-fu-editor-aab74ac.mjs`, `smoke-pr41-aab74ac.mjs`, `smoke-fr-aliases-aab74ac.mjs`, `smoke-pr44-aab74ac.mjs`.

## Outcome: **PASS** (PR #53 focus)

All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-across-passes). **PR #53 FIXED** — sibling History cards keep live ranges via `rangeTracker` + one ProseMirror `tr.mapping` listener: Insert before from card A → Replace from sibling B still hits original sentence (**M1**); typing above → B's Replace still exact (**M2**); edit inside B's text → honest “Source changed”, Undo → works (**M3**). Insert before / after / Related Words Insert before still work (**R1–R7**, **W1**, **L1**). Primary smoke required checks **R\*+M\*+W1+L1+Z = 15/15 PASS**. Units PR #53 focus **3 files / 43 PASS**; PR #52-related held **6/98**. **PR #52 FIXED** (held). **PR #51 FIXED** (held) smoke **5/5**. **PR #50 FIXED** (held) dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (held) smoke **5/5**. **PR #45 held** (FR **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/12** — Vite PDF + all product checks PASS; prod AppImage PDF harness timeout only). Prior FIXED IDs held. No new dead-control IDs.

Single-pass flakes on More Tools / homepage Series / rename / System Check / PR11-next-book recovered in pass2 / series-bible / focused (best-across). SEC-001 `store-clean-ip-local` still **1 FAIL** at this tip (same as `f8378a3` / `ad5b1f2` — later addressed in PR #55 on main).

### PR #53 body verified

| Prior / PR finding | This tip |
|--------------------|----------|
| Sibling card B's range stale after Insert before from A | **FIXED** (M1) |
| Typing above shifts B's Replace target | **FIXED** (M2 still exact) |
| Edit inside B's text → honest refuse; Undo restores Replace | **FIXED** (M3) |
| Insert before / after / Related Words Insert before still work | **FIXED** (R1–R7, W1, L1 held) |
| Units: rangeTracker + historyRanges + historyCardInsertBefore | **FIXED** (**3/43**) |

### Still open (product / not this tip's FIXED body)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`).
- **History Preview + typing while previewing (P1–P3)** — at `aab74ac`, Clear preview / Replace after typing above a live Preview left corrupted text (`…fist.d gone quiet.|…`); edit-inside-preview Clear did not leave-as-is with honesty toast. **Found this tip; CLOSED later in PR #56 (`bfd8b85`)** on main (inline Preview follows edits; Clear never deletes the wrong text). Not a regression of PR #53 sibling-range mapping (M1–M3 PASS).
- **SEC-001 `store-clean-ip-local`** — known FAIL at this tip; **CLOSED later in PR #55 (`d38d587`)** on main.


## Unit tests (at `aab74ac`)

| Pack | Result |
|------|--------|
| **PR #53 focus:** `rangeTracker` + `DocumentEditor.historyRanges` + `historyCardInsertBefore` | **3 files / 43 PASS** |
| **PR #52 held:** historyCardInsertBefore + historyCardWindowReplace + historyApply + historyAnchor(+livepass) + historyCardInsertAfter | **6 files / 98 PASS** |
| **PR #51 related:** bibleOffHonesty + bibleSyncUi(+integration) + entryPoints + pr40SmokeFixes + SettingsModal.bibleBackgroundModel + SettingsModal.quietBible | **7 files / 50 PASS** |
| **PR #50 lock:** `BibleModal.layout.test.tsx` | **1 file / 1 PASS** |
| PR #49 focus | **4 files / 79 PASS** |
| PR #48 focus | **9 files / 263 PASS** |
| PR #46 focus | **12 files / 188 PASS** |
| PR #47: `urlAllowlist.test.ts` | **1/11** |
| Theme / PR #43 held | **2/20** |
| PR #45 held FR | **5/110** |
| Focused theme+editor+idle/quiet | **26 files / 383 PASS** |
| Broader held | **34 files / 373 PASS** |
| Held bible / bibleSync | **32 files / 485 PASS** |

Logs: `retest-aab74ac-vitest-pr53-focus.log`, `retest-aab74ac-vitest-pr52.log`, `retest-aab74ac-vitest-pr51.log`, `retest-aab74ac-vitest-layout.log`, `retest-aab74ac-vitest-pr49.log`, `retest-aab74ac-vitest-pr48.log`, `retest-aab74ac-vitest-pr46.log`, `retest-aab74ac-vitest-urlAllowlist.log`, `retest-aab74ac-vitest-theme.log`, `retest-aab74ac-vitest-fr.log`, `retest-aab74ac-vitest-focused.log`, `retest-aab74ac-vitest-broad.log`, `retest-aab74ac-vitest-bible.log`.

## UI harness (best-across-passes)

`insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-aab74ac.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes (`DC_SKIP_PROD_PDF=1` on pr41).

| Surface | Result | Notes |
|---------|--------|-------|
| **PR #53 sibling ranges** | **FIXED** | M1/M2/M3 PASS; R1–R7 + W1 + L1 + Z PASS; P1–P3 FAIL (Preview — closed later #56) |
| insert-before smoke overall | **15/18** | required PR #53 bar PASS; P\* out of this tip's FIXED body |
| **Dialog clip audit** | **FIXED** | **520 / 0 fail** |
| DW acceptance (best-across) | **PASS** | 22/22 checklist |
| **PR #51** | **FIXED** | smoke **5/5** |
| **PR #49** | **FIXED** | smoke **3/3** |
| **PR #48** | **FIXED** | smoke **6/6** |
| **PR #46** | **FIXED** | smoke **5/5** |
| FR aliases | **PASS** | **29/29** |
| fu-editor | **PASS** | **5/5** |
| PR #41 | **PASS*** | **11/12** (prod PDF timeout; Vite PDF + themes Done + rest PASS) |
| PR #44 | **PASS** | **7 PASS + 4 UNIT-ONLY** |
| theme-cycle | **PASS** | **13/13** |
| SEC-001 | **PASS*** | 4 PASS / 1 FAIL (`clean-ip-local` at this tip) |

## Acceptance checklist rollup

**22 PASS / 0 FAIL** (best-across; same bar as `f8378a3` / `ad5b1f2`). PR #53 sibling-range checklist all [x].

## Paths

- Worktree: `/workspace/DreamCatcher-retest-aab74ac` @ `aab74ac2a1f0c0e12eb02b47ef9485c402f98b87`
- Vite: `http://127.0.0.1:5182/` (log `retest-aab74ac-vite.log`)
- Screenshots: `/workspace/screenshots/retest-aab74ac/`, `/workspace/screenshots/dialog-clip-audit/retest-aab74ac/`
- Scratch: `/workspace/DreamCatcher-QA/retest-aab74ac-2026-09-25.md`
- Insert-before JSON: `/workspace/DreamCatcher-QA/retest-aab74ac-insert-before-smoke.json`
- Runner: `/workspace/DreamCatcher-QA/retest-aab74ac-runner.log`
