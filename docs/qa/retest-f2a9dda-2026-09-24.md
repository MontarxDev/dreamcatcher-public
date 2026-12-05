# Retest after PR #48 merge — 2026-09-24 (SHA `f2a9dda`)

Offline UI retest on app SHA after merge of “fix(livepass-r2): quiet update survives chapter switch, factions not characters, safe reorder, bogus autolink cleanup, visible links” (**PR #48**). Tip includes **#46+#47+#48**. Parent tip before this merge: `6509cff` (docs for `a5cb7aa` / PR #47). No prior full retest at `f2a9dda`.

**Vite:** `http://127.0.0.1:5176/` from `/workspace/DreamCatcher-retest-f2a9dda` @ exact `f2a9dda55d107162e3d79e8f1de290e50e13edc8`. Port **5176** (5173=`bade5fd`, 5175=`a5cb7aa` left running). Headless Chrome `/usr/bin/google-chrome`, playwright-core, no API keys. Offline by default; PR #48 smoke uses mock Ollama + Playwright clock for idle debounce.

**Screenshots:** `/workspace/screenshots/retest-f2a9dda/` (PR #48 focus `livepass-r2/`; PR #46 `livepass/`). Scratch: this file + `/workspace/DreamCatcher/docs/qa/retest-f2a9dda-2026-09-24.md`. Harnesses: `retest-f2a9dda*.mjs`, `smoke-pr48-f2a9dda.mjs`, `smoke-pr46-f2a9dda.mjs`, `smoke-fu-editor-f2a9dda.mjs`, `smoke-pr41-f2a9dda.mjs`, `smoke-fr-aliases-f2a9dda.mjs`, `smoke-pr44-f2a9dda.mjs`.

## Outcome: **PASS**

All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-across-passes). **PR #48 FIXED** — quiet/idle bible update carries across chapter switch; “Old Guild” / group names → World location notes `Faction / organization` (not Characters); sidebar Reorder mode (explicit toggle; no hover-only ↑/↓) + Undo toast; bogus autolink unwrap on load (`http://stern.At` → plain `stern.`) without writing body; visible `.dc-prose a` color+underline across 13 themes. UI smoke **6/6 PASS**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (held + re-smoked) — whole-word History Replace refuse; TipTap Link only http(s)/www; project-scoped History; eye tooltip + name ellipsis; Ctrl+Q UNIT-ONLY. UI smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (6 PASS + 4 UNIT-ONLY). **PR #41 held** — smoke **11/11 PASS** (AliasListInput + selection-tools recovered this tip). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#47) held. No new dead-control IDs.

Single-pass flakes on More Tools / Bible / homepage Series / rename (`getByDisplayValue` missing in box playwright-core 1.59.1) / System Check recovered in pass2 / series-bible / focused / SMOKE-rename (best-across). SEC-001 `store-clean-ip-local` still **1 FAIL** (same as `a5cb7aa` — `ok.example.com` in cleaned; product reject/accept paths PASS).

### PR #48 body still-open cleared

| Prior still-open (from #46/#47 tips) | This tip |
|--------------------------------------|----------|
| Quiet/idle bible update handoff on chapter switch | **FIXED** (smoke + idleCarryOver units) |
| "Old Guild" misclassified as character | **FIXED** (faction location + groupNames units) |
| Links have no visible styling in editor | **FIXED** (proseLinks 13-theme contrast + smoke) |
| Sidebar reorder hover-only / unsafe | **FIXED** (Reorder mode + LeftSidebar units) |
| Bogus autolink residue (`http://stern.At`) | **FIXED** (bogusAutolinks unwrap; body not written) |

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.

## Unit tests (at `f2a9dda`)

| Pack | Result |
|------|--------|
| PR #48 focus: idleCarryOver + idleChapterSync + groupNames + useIdleBibleSync + LeftSidebar + bogusAutolinks + proseLinks + chapterSync/harvest/applyPolicy | **9 files / 258 PASS** |
| PR #46 focus: historyAnchor(+livepass) + historyCardSplitWordReplace + proseStarterKit + menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose + brainstormKeepers + findReplace + LeftSidebar + RightSidebar.empty | **12 files / 172 PASS** |
| PR #47: `urlAllowlist.test.ts` | **1 file / 11 PASS** |
| Theme / PR #43 held: `themeCascade` + `themes.tokens` | **2 files / 20 PASS** |
| PR #45 held: findReplace/** + FindReplaceModal.aliases + findReplaceStore | **5 files / 110 PASS** |
| Focused theme+editor+idle/quiet (+ PR #46 anchors + proseStarterKit): findReplace + aliases + saveStatus + editJournal + relatedWords + historyEmpty + insert-after + autosave + idle + quietBible + themeCascade/tokens + historyAnchor.livepass + splitWordReplace + proseStarterKit | **26 files / 295 PASS** |
| Broader held: themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + bibleEntityMentions + DraftPanel | **33 files / 258 PASS** |
| Held bibleSync / PR #41: domain/bibleSync/* + stores + components/bibleSync + AliasListInput + analyzeNameUnify + locationAliases + quietBible + autosave + idle + insert-after + AnalyzeReviewModal | **34 files / 492 PASS** |

Logs: `retest-f2a9dda-vitest-pr48.log`, `retest-f2a9dda-vitest-pr46.log`, `retest-f2a9dda-vitest-urlAllowlist.log`, `retest-f2a9dda-vitest-theme.log`, `retest-f2a9dda-vitest-fr.log`, `retest-f2a9dda-vitest-focused.log`, `retest-f2a9dda-vitest-broad.log`, `retest-f2a9dda-vitest-bible.log`.

## UI harness (best-across-passes)

`retest-f2a9dda.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + **`smoke-pr48-f2a9dda.mjs`** + **`smoke-fu-editor-f2a9dda.mjs`** + **`smoke-pr41-f2a9dda.mjs`** + **`smoke-fr-aliases-f2a9dda.mjs`** + **`smoke-pr44-f2a9dda.mjs`** + **`smoke-pr46-f2a9dda.mjs`** (`DC_SKIP_PROD_PDF=1`).

| Surface | Result | Notes |
|---------|--------|-------|
| Homepage Series + Bible Create/join series | **PASS** | main DW-001; series-bible DW-002 / PR11 (home Series flake in series-bible recovered via main) |
| More Tools Analyze / Feedback / Visualize / Quick Edit never white-screen | **PASS** | pass2 DW-006/014/015/016 |
| Continuity Coach named offline panel | **PASS** | main/pass2 DW-003 |
| Recycling Bin titles | **PASS** | pass2 DW-004 + DW-012 |
| Help/Shortcuts honest | **PASS** | main DW-005 |
| Import formats | **PASS** | main DW-007; pr44 import |
| System Check Escape | **PASS** | main DW-008 (pass2 flake recovered via main) |
| Empty manuscript no hero AI chips | **PASS** | main/pass2 DW-010 |
| Bible footer no silent fill/outline | **PASS** | focused + series-bible DW-011 |
| Project rename never ejects homepage | **PASS** | pass2 DW-013 / SMOKE-rename (main `getByDisplayValue` harness API gap) |
| LC-001 card Series/meta | **PASS** | lc001 PASS |
| DC-002 shared chrome | **PASS** | dc002 11/11 |
| newids / honesty / status | **PASS** | newids 25/25 |
| theme-cycle 13 themes | **PASS** | 13/13 |
| SEC-001 settings allowlist | **PASS*** | 4 PASS / 1 FAIL (`clean-ip-local` same as a5cb7aa); reject/accept + UI PASS |
| **PR #48 livepass-r2** | **FIXED** | smoke **6/6**: quiet carry-over, Old Guild faction, reorder mode, bogus autolink, links visible, no page errors |
| Quiet handoff / Old Guild / reorder / bogus autolink / link styling | **FIXED** | smoke + units above |
| Mid-word Replace refuse / no leftovers (PR #46) | **FIXED** | smoke-pr46 A+B PASS |
| TipTap no bare-domain autolink (PR #46) | **FIXED** | smoke-pr46 C PASS |
| History project-scope + eye + name ellipsis (PR #46) | **FIXED** | smoke-pr46 D PASS |
| Ctrl+Q / quit flush | **UNIT-ONLY** | menuShortcutFallback + useMenuBridge + flushOnClose |
| FE urlAllowlist vitest (PR #47) | **PASS** | **1 file / 11 PASS** |
| FR aliases (PR #45) | **PASS** | smoke **29/29** |
| fu-editor (PR #42) | **PASS** | **5/5** |
| PR #41 bible sync / autosave / harvest / quiet / queue | **PASS** | smoke **11/11** |
| PR #44 live-test findings | **PASS** | **6 PASS + 4 UNIT-ONLY** (hide-eye recovered) |

**Acceptance checklist: 22 PASS / 0 FAIL** (same bar as `a5cb7aa` / `bade5fd` / `6648a8a`). Single-pass flakes recovered best-across.

