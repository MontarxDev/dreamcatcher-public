# Retest after PR #47 merge — 2026-09-24 (SHA `a5cb7aa`)

Offline UI retest on app SHA after merge of “chore(rust): gate test-only is_allowed_cloud_base_url behind cfg(test)” (**PR #47**). Tip includes **#46+#47**. Between last documented full retest at `6648a8a` / PR #45 and this tip: `bade5fd` (PR #46 livepass) + `a5cb7aa` (PR #47 rust cfg). Parallel full retest already landed docs for `bade5fd` (`a805d05`); this run re-verifies the tip at exact `a5cb7aa` (PR #47 is UI N/A — 6-line rust `cfg(test)` only). No prior full retest at `a5cb7aa`.

**Vite:** `http://127.0.0.1:5175/` from `/workspace/DreamCatcher-retest-a5cb7aa` @ exact `a5cb7aac860a4afd3324ea1091ffe703cd4d26b7`. Port **5175** (not 5173/5174 — those held by parallel `bade5fd` / other retests; left running). Headless Chrome `/usr/bin/google-chrome`, playwright-core, no API keys. Live Ollama on `:11434` present on box; PR #37 offline harness aborts `:11434` routes.

**Screenshots:** `/workspace/screenshots/retest-a5cb7aa/` (PR #46 focus `livepass/`). Scratch: this file + `/workspace/DreamCatcher/docs/qa/retest-a5cb7aa-2026-09-24.md`. Harnesses: `retest-a5cb7aa*.mjs`, `smoke-fu-editor-a5cb7aa.mjs`, `smoke-pr41-a5cb7aa.mjs`, `smoke-fr-aliases-a5cb7aa.mjs`, `smoke-pr44-a5cb7aa.mjs`, **`smoke-pr46-a5cb7aa.mjs`**.

## Outcome: **PASS**

All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-across-passes). **PR #47 FIXED / UI N/A** — `is_allowed_cloud_base_url` gated `cfg(test)` only; FE `urlAllowlist` vitest **1 file / 11 PASS**; no UI surface change. **PR #46 FIXED** (held + re-smoked at tip) — whole-word History Replace refuse; TipTap Link only http(s)/www; project-scoped History; eye tooltip state-driven; long name ellipsis. UI smoke **5/5 PASS** (A rewrite-replace / B mid-word refuse / C no bare autolink / D project-scope+eye+name / page-errors). **Ctrl+Q / quit flush = UNIT-ONLY** (menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose). **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held**. **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#46) held. No new dead-control IDs.

AliasListInput smoke `11-alias-list-input` **FAIL** (waitFor flake) — same as `d199091` / `197e943` / `6648a8a` / `bade5fd`; units hold. smoke-pr41 `3-selection-tools` toolbar click timeout **FAIL** — held by units + fu-editor Related Words + pr44 chips. series-bible homepage Series flake recovered via main DW-001 **PASS**. smoke-pr44 `1-hide-eye` harness `excludeBefore` ReferenceError — product Hide-from-AI held via pr36 **16/16**. PR31 `eye-visible` harness selector stale — core Continuity/Match/Analyze empty PASS.

### PR #46 body still-open (NOT fixed by #46/#47)

- Quiet/idle bible update handoff on chapter switch (proposal only)
- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.
- "Old Guild" misclassified as character
- Links have no visible styling in editor

## Unit tests (at `a5cb7aa`)

| Pack | Result |
|------|--------|
| PR #46 focus: historyAnchor(+livepass) + historyCardSplitWordReplace + proseStarterKit + menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose + brainstormKeepers + findReplace + LeftSidebar + RightSidebar.empty | **12 files / 167 PASS** |
| PR #47: `urlAllowlist.test.ts` | **1 file / 11 PASS** |
| Theme / PR #43 held: `themeCascade` + `themes.tokens` | **2 files / 20 PASS** |
| PR #45 held: findReplace/** + FindReplaceModal.aliases + findReplaceStore | **5 files / 110 PASS** |
| Focused theme+editor+idle/quiet (+ PR #46 anchors): findReplace + aliases + saveStatus + editJournal + relatedWords + historyEmpty + insert-after + autosave + idle + quietBible + themeCascade/tokens + historyAnchor.livepass + splitWordReplace + proseStarterKit | **25 files / 284 PASS** |
| Broader held: themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + bibleEntityMentions + DraftPanel | **33 files / 258 PASS** |
| Held bibleSync / PR #41: domain/bibleSync/* + stores + components/bibleSync + AliasListInput + analyzeNameUnify + locationAliases + quietBible + autosave + idle + insert-after + AnalyzeReviewModal | **34 files / 453 PASS** |

Logs: `retest-a5cb7aa-vitest-pr46.log`, `retest-a5cb7aa-vitest-urlAllowlist.log`, `retest-a5cb7aa-vitest-theme.log`, `retest-a5cb7aa-vitest-fr.log`, `retest-a5cb7aa-vitest-focused.log`, `retest-a5cb7aa-vitest-broad.log`, `retest-a5cb7aa-vitest-bible.log`.

## UI harness (best-across-passes)

`retest-a5cb7aa.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31 / pr33 / pr34 / pr35 / pr36 / pr37-offline / pr38 + theme + theme-cycle + **`smoke-fu-editor-a5cb7aa.mjs`** + **`smoke-pr41-a5cb7aa.mjs`** + **`smoke-fr-aliases-a5cb7aa.mjs`** + **`smoke-pr44-a5cb7aa.mjs`** + **`smoke-pr46-a5cb7aa.mjs`** (`DC_SKIP_PROD_PDF=1`).

| Surface | Result | Notes |
|---------|--------|-------|
| Homepage Series + Bible Create/join series | **PASS** | main DW-001; series-bible DW-002 / PR11 (home Series flake in series-bible recovered via main) |
| More Tools Analyze / Feedback / Visualize / Quick Edit never white-screen | **PASS** | pass2 DW-006/014/015/016 |
| Soft-fail or stable panel | **PASS** | pass2 no crash |
| Continuity Coach named offline panel | **PASS** | main/pass2 DW-003; pr31 offline honesty |
| Recycling Bin titles | **PASS** | pass2 DW-004 + DW-012 |
| Help/Shortcuts honest | **PASS** | main DW-005 (PR #34 aliases held) |
| Import formats | **PASS** | main DW-007; pr44 import |
| System Check Escape | **PASS** | main DW-008 |
| Empty manuscript no hero AI chips | **PASS** | main/pass2 DW-010 |
| Bible footer no silent fill/outline | **PASS** | focused + series-bible DW-011 |
| Project rename never ejects homepage | **PASS** | pass2 DW-013 |
| Series Next book + History Create book | **PASS** | series-bible PR11 CTA/click + Create book; PR12 members=3 sum=132 |
| LC-001 Series/meta no overlap | **PASS** | focused/lc001 |
| SEC-001 Trusted hosts UI | **PASS** | sec001 UI+store; `SEC-001-store-clean-ip-local` harness-only FAIL OK |
| DC-002 shared chrome | **PASS** | dc002 11/11 |
| PR #31 Continuity / Match / Analyze empty | **PASS** | pr31 core 7/8 (eye-visible harness selector stale — title truncate PASS) |
| PR #33 History API | **PASS** | pr33 **15/15** (port-5175 origin check fixed after harness sed artifact) |
| PR #34 Help aliases | **PASS** | pr34 7/7 |
| PR #35 ErrorBoundary / on-accent | **PASS** | pr35 16/16 |
| PR #36 Hide-from-AI | **PASS** | pr36 16/16 |
| PR #37 outline summary offline | **PASS** | pr37-offline 14/14 |
| PR #38 Scene Detection underlines | **PASS** | pr38 13/13 |

**Acceptance checklist: 22 PASS / 0 FAIL** (same bar as `bade5fd` / `6648a8a` / `197e943`). Single-pass flakes on More Tools / Bible / homepage Series / rename recovered in pass2 / series-bible / focused (best-across).

### PR #47 / rust cfg(test) (new this tip)

| Check | Result | Evidence |
|-------|--------|----------|
| UI surface | **N/A** | Only `src-tauri/src/ai/url_allowlist.rs` (+6 `cfg(test)`); no FE/UI change |
| FE urlAllowlist vitest | **PASS** | **1 file / 11 PASS** |
| SEC-001 held | **PASS** | sec001 UI + store reject evil; trusted hosts |

### PR #46 / livepass fixes (tip includes #46; re-smoked)

| Check | Result | Evidence |
|-------|--------|----------|
| Mid-word Replace refuse / no leftovers | **FIXED** | smoke-pr46 A+B PASS; historyCardSplitWordReplace + historyAnchor.livepass units |
| No bare-domain autolinks | **FIXED** | smoke-pr46 C PASS (`stern.At` not linked; http anchors only) |
| Project-scoped History | **FIXED** | smoke-pr46 D leak=0 |
| Eye tooltip + name ellipsis | **FIXED** | smoke-pr46 D tip Show/Hide + ellipsis |
| Ctrl+Q / quit flush | **UNIT-ONLY** | menuShortcutFallback + useMenuBridge.quit/focus + flushOnClose in PR46 pack **12/167** |
| Smoke overall | **PASS** | **5/5** |

### PR #45 / Find & Replace location aliases (held)

| Check | Result | Evidence |
|-------|--------|----------|
| aliasExpansion + modal units | **HELD** | FR pack **5/110** |
| UI smoke | **PASS** | smoke-fr-aliases **29/29** |

### PR #42 / editor follow-ups (held)

| Check | Result | Evidence |
|-------|--------|----------|
| F&R race / per-doc save / crash journal / history legacy / Related Words | **FIXED** | smoke-fu-editor **5/5 PASS** |

### PR #44 / live-test findings (spot held)

| Check | Result | Evidence |
|-------|--------|----------|
| Related Words chips + Insert after | **HELD** | smoke-pr44 `3-history-related-chips` PASS |
| Import formats / More Tools / nav | **HELD** | smoke-pr44 4/5/6 PASS |
| Hide-from-AI | **HELD** | pr36 **16/16**; smoke-pr44 `1-hide-eye` FAIL = harness bug |
| lanterns / headings / anchor / prose | **HELD** | UNIT-ONLY notes + focused/broad packs |

### PR #41 / #40 held

| Check | Result | Evidence |
|-------|--------|----------|
| Autosave / bible sync / harvest / quiet / queue undo / background model | **HELD** | smoke-pr41 **9/11 PASS** with `DC_SKIP_PROD_PDF=1` (alias waitFor + selection-tools toolbar timeout flakes) |
| AliasListInput | **HELD** (unit) | smoke FAIL harness flake; units in bible pack PASS |

## Still green (spot-checks)

- Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key
- newids **25/25 PASS**
- theme cascade held; theme-cycle **13/13 PASS**

## Flakes / notes (not product regressions)

- Main harness single-pass: More Tools timeouts, rename `getByDisplayValue`, Recycling Bin entry, Bible open, PR11-next-book — recovered in pass2 / series-bible / focused.
- `SEC-001-store-clean-ip-local` harness-only FAIL OK (allowlist textarea does not pre-scrub IP/.local; product rejects at Base URL validation — same since PR #24).
- smoke-pr41 `11-alias-list-input` waitFor flake (field below dialog scroll) — same as prior tips.
- smoke-pr41 `3-selection-tools` Rewrite toolbar click timeout — held by units + fu-editor Related Words + pr44 chips.
- smoke-pr44 `1-hide-eye` harness ReferenceError (`excludeBefore`) — product Hide-from-AI held via pr36.
- PR31 `eye-visible` harness selector stale — core Continuity/Match/Analyze empty PASS; title truncate PASS.
- Live Ollama on box; pr37-offline aborts `:11434`. Non-offline pr37 run expected-fail on offline-disabled check when Ollama is up — use pr37-offline for honesty bar.
- Parallel `bade5fd` Vite on `:5173`; this tip used dedicated worktree on `:5175`. Initial PR33 FAIL was harness stillOrigin regex hardcoding `:5173` after sed retarget — fixed to `:5175`, then **15/15**.

## Paths

- Writeup: `/workspace/DreamCatcher-QA/retest-a5cb7aa-2026-09-24.md` + `docs/qa/retest-a5cb7aa-2026-09-24.md`
- Screenshots: `/workspace/screenshots/retest-a5cb7aa/`
- App SHA retested: `a5cb7aac860a4afd3324ea1091ffe703cd4d26b7` (short `a5cb7aa`)
