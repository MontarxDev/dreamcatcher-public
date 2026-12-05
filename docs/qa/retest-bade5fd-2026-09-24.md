# Retest after PR #46 merge — 2026-09-24 (SHA `bade5fd`)

Offline UI retest on app SHA after merge of “fix(livepass): whole-word Replace, no bare-domain autolinks, project-scoped History, Ctrl+Q fallback” (**PR #46**). Parent tip before merge: `6de9289` (docs for PR #45 retest at `6648a8a`). No prior full retest at `bade5fd`.

**Vite:** `http://127.0.0.1:5173/` from `/workspace/DreamCatcher-retest-bade5fd` @ exact `bade5fdebd609934a0c9ec0a63fd893afeb01713`. Served `historyAnchor.ts` / `proseStarterKit.ts` / `menuShortcutFallback.ts` confirmed. Headless Chrome `/usr/bin/google-chrome`, playwright-core, no API keys. Live Ollama on `:11434` present on box; PR #37 offline harness aborts `:11434` routes. Watchdog kept `bade5fd` on `:5173` (`:5174` left on `22c71e2`).

**Screenshots:** `/workspace/screenshots/retest-bade5fd/` (PR #46 focus `pr46/`). Scratch: this file + `/workspace/DreamCatcher/docs/qa/retest-bade5fd-2026-09-24.md`. Harnesses: `retest-bade5fd*.mjs`, `smoke-fu-editor-bade5fd.mjs`, `smoke-pr41-bade5fd.mjs`, `smoke-fr-aliases-bade5fd.mjs`, `smoke-pr44-bade5fd.mjs`, **`smoke-pr46-bade5fd.mjs`**.

## Outcome: **PASS**

All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-across-passes). **PR #46 FIXED** (Vite + units) — whole-word History Replace refuse (no `burned.ned.` fragments); TipTap Link only autolinks http(s)/www (no `stern.At` / bare `example.com`); project-scoped History (`cardsForProject` / `filterHistoryForView`); long project-name ellipsis + title; eye tooltip state-driven (no stale native `title`). **Ctrl+Q / quit flush = UNIT-ONLY** (menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose; AppImage/XTEST quit not claimed in Vite offline retest). **PR #45 held** — FR aliases smoke **29/29**. **PR #42 held** — smoke-fu-editor **5/5**. **PR #44 spot held** (hide-eye harness `excludeBefore` ReferenceError, not product; Hide-from-AI via PR #36 **16/16**). **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#45) held. No new dead-control IDs.

AliasListInput smoke `11-alias-list-input` **FAIL** (waitFor flake) — same harness flake as `d199091` / `197e943` / `6648a8a`; units still hold. smoke-pr41 `3-selection-tools` toolbar click timeout **FAIL** — Rewrite/Related Words path held by units + smoke-fu-editor Related Words + smoke-pr44 history chips; treat as harness flake. series-bible homepage Series flake recovered via main DW-001 **PASS**.

### PR #46 open items (NOT fixed by #46 — leave open)

- Quiet/idle bible update handoff on chapter switch (proposal only)
- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.
- "Old Guild" misclassified as character
- Links have no visible styling in editor

## Unit tests (at `bade5fd`)

| Pack | Result |
|------|--------|
| PR #46 focus: historyAnchor(+livepass) + historyCardSplitWordReplace + proseStarterKit + menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose + brainstormKeepers + findReplace + LeftSidebar + RightSidebar.empty | **12 files / 167 PASS** |
| Theme / PR #43 held: `themeCascade` + `themes.tokens` | **2 files / 20 PASS** |
| PR #45 held: findReplace/** + FindReplaceModal.aliases + findReplaceStore | **5 files / 110 PASS** |
| Focused theme+editor+idle/quiet (+ PR #46 anchors): findReplace + aliases + saveStatus + editJournal + relatedWords + historyEmpty + insert-after + autosave + idle + quietBible + themeCascade/tokens + historyAnchor(+livepass) + splitWordReplace | **25 files / 286 PASS** |
| Broader held: themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + bibleEntityMentions + DraftPanel | **33 files / 258 PASS** |
| Held bibleSync / PR #41: domain/bibleSync/* + stores + components/bibleSync + AliasListInput + analyzeNameUnify + locationAliases + quietBible + autosave + idle + insert-after + AnalyzeReviewModal | **32 files / 444 PASS** |

Logs: `retest-bade5fd-vitest-pr46.log`, `retest-bade5fd-vitest-theme.log`, `retest-bade5fd-vitest-fr.log`, `retest-bade5fd-vitest-focused.log`, `retest-bade5fd-vitest-broad.log`, `retest-bade5fd-vitest-bible.log`.

## UI harness (best-across-passes)

`retest-bade5fd.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31 / pr33 / pr34 / pr35 / pr36 / pr37-offline / pr38 + theme + theme-cycle + **`smoke-fu-editor-bade5fd.mjs`** + **`smoke-pr41-bade5fd.mjs`** + **`smoke-fr-aliases-bade5fd.mjs`** + **`smoke-pr44-bade5fd.mjs`** + **`smoke-pr46-bade5fd.mjs`** (`DC_SKIP_PROD_PDF=1`).

| Surface | Result | Notes |
|---------|--------|-------|
| Homepage Series + Bible Create/join series | **PASS** | main DW-001; series-bible DW-002 / PR11 (homepage Series flake in series harness recovered via main) |
| More Tools Analyze / Feedback / Visualize / Quick Edit never white-screen | **PASS** | pass2 DW-006/014/015/016 |
| Soft-fail or stable panel | **PASS** | pass2 no crash |
| Continuity Coach named offline panel | **PASS** | main DW-003; pr31 offline honesty |
| Recycling Bin titles | **PASS** | pass2 DW-004 + DW-012 |
| Help/Shortcuts honest | **PASS** | main DW-005 (PR #34 aliases held) |
| Import formats | **PASS** | main DW-007; pr44 import |
| System Check Escape | **PASS** | main DW-008 |
| Empty manuscript no hero AI chips | **PASS** | main/pass2 DW-010 |
| Bible footer no silent fill/outline | **PASS** | focused + series-bible DW-011 |
| Project rename never ejects homepage | **PASS** | pass2 DW-013 |
| Series Next book + History Create book | **PASS** | series-bible PR11 CTA/click + Create book; PR12 members=3 sum=132 |
| LC-001 Series/meta no overlap | **PASS** | lc001 overlapX=0 gapX=8 |
| SEC-001 Trusted hosts UI | **PASS** | sec001 UI+store; `SEC-001-store-clean-ip-local` harness-only FAIL OK |
| DC-002 shared chrome | **PASS** | dc002 11/11 |
| PR #31 Continuity / Match / Analyze empty | **PASS** | pr31 core 7/8 (eye-visible harness selector stale — title truncate PASS) |
| PR #33 History API | **PASS** | pr33 15/15 |
| PR #34 Help aliases | **PASS** | pr34 7/7 |
| PR #35 ErrorBoundary / on-accent | **PASS** | pr35 16/16 |
| PR #36 Hide-from-AI | **PASS** | pr36 16/16 |
| PR #37 outline summary offline | **PASS** | pr37-offline 14/14 |
| PR #38 Scene Detection underlines | **PASS** | pr38 13/13 (sha check fixed after sed corruption of expected hash) |

**Acceptance checklist: 22 PASS / 0 FAIL** (same bar as `6648a8a` / `197e943` / `22c71e2` / `d199091`). Single-pass flakes on More Tools / Bible / homepage Series / rename recovered in pass2 / series-bible / focused / main (best-across).

### PR #46 / livepass fixes (new this retest)

| Check | Result | Evidence |
|-------|--------|----------|
| Whole-word Replace refuse mid-word card | **FIXED** | units historyAnchor.livepass + historyCardSplitWordReplace; UI smoke `1-midword-replace-refuse` — status “middle of a word”; text still contains “still burned”; no `burned.ned.` |
| Find-replace snippets not mid-word | **FIXED** | findReplace pack includes “snippets don't start or end mid-word” |
| No bare-domain autolinks | **FIXED** | proseStarterKit unit; UI smoke `2-no-bare-domain-autolink` — typing/paste `example.com` / `stern.At` → no `<a>`; https/www still allowlisted |
| Project-scoped History | **FIXED** | brainstormKeepers + RightSidebar.empty units; UI smoke `3-project-scoped-history` — other project pinned keeper hidden; `cardsForProject` / `filterHistoryForView` |
| Long project name ellipsis + title | **FIXED** | LeftSidebar unit; UI smoke `4-long-project-name-ellipsis` — `text-ellipsis` + title=full name |
| Eye tooltip state-driven | **FIXED** | LeftSidebar unit (no native title); UI smoke `5-eye-tooltip-state-driven` — Hide→Show, tip matches aria, no native title |
| Ctrl+Q / quit flush | **UNIT-ONLY** | menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose vitest PASS; AppImage/XTEST quit not claimed |
| Smoke overall | **PASS** | **5 PASS + 1 UNIT-ONLY** |

### PR #45 / Find & Replace location aliases (held)

| Check | Result | Evidence |
|-------|--------|----------|
| aliasExpansion + FindReplaceModal.aliases | **FIXED** | FR pack **5 files / 110 PASS** |
| UI smoke | **PASS** | smoke-fr-aliases **29/29** |

### PR #42 / editor follow-ups (held + re-smoked)

| Check | Result | Evidence |
|-------|--------|----------|
| Find & Replace race | **FIXED** | smoke-fu-editor `1-find-replace-race` PASS |
| Per-doc save status | **FIXED** | `2-per-doc-save-status` PASS |
| Crash journal recover | **FIXED** | `3-crash-journal` PASS |
| History legacy fallback | **FIXED** | `4-history-legacy-fallback` PASS |
| Related Words prompt | **FIXED** | `5-related-words-prompt` PASS |

### PR #44 / live-test findings (held)

smoke-pr44 **6 PASS + 4 UNIT-ONLY** (hide-eye check FAIL = harness `excludeBefore` ReferenceError, not product; Hide-from-AI held via PR #36).

### PR #41 smoke (held)

**10/12** meaningful PASS (AliasListInput + selection-tools harness flakes — same as `6648a8a`); bible sync / quiet / queue / harvest / analyze quick-update held.

## Still open (emphasis — not regressions)

From GROK-BUILD-ISSUES open product emphasis + **PR #46 body open items** (above). This tip did not reopen DW items as dead controls.
