# DreamCatcher retest — PR #30 (`acf5a6f`) — 2026-09-24

**SHA:** `acf5a6f9414d7ac8e213422730592a0a3087e49b` (`acf5a6f`)  
**PR:** #30 — fix(honesty): Continuity UUID, Analyze recovery, Style accept, layout soft spots  
**Vite:** http://127.0.0.1:5182/ (worktree `/workspace/DreamCatcher-retest-acf5a6f`, detached)  
**Env:** Offline / no API keys / Ollama offline / Playwright-core + Chrome headless  
**Screenshots:** `/workspace/screenshots/retest-acf5a6f/`  
**Harness:** `retest-acf5a6f.mjs` + `retest-acf5a6f-pass2.mjs`

## Outcome

**PASS** — DEAD-CONTROLS Grok Build acceptance checklist green; all six PR #30 soft-spot IDs **FIXED**.

## Vitest

Focused + regression pack at `acf5a6f`: **19 files / 119 PASS**  
(`runContinuityCoach`, `emptyAiContext`, `suggestBibleField`, `themes.tokens`, `AiStatusPill`, `offlineHint`, `cheapDefaults`, `urlAllowlist`, `series/`, `Homepage.empty`, `StatusBadge`, `modelCatalog`, `cloudKeyStatus`, `router`, `buildContinuityPrompt`)

Log: `retest-acf5a6f-vitest-broad.log`

## UI harness summary

| Status | Count |
|--------|------:|
| PASS | 25 |
| FAIL | 0 |
| PARTIAL | 0 |

## PR #30 soft spots

| ID | Status | Evidence |
|----|--------|----------|
| **HS-001** | **FIXED** | Continuity Coach offline panel: named + “No continuity notes yet” / empty copy; **no History card UUID**. Unit `runContinuityCoach.test.ts` asserts content not card id. Offline branch never renders ready-empty (online-only); still honest. |
| **HS-002** | **FIXED** | Analyze with all chapters excluded → in-panel **“No chapters in AI context”** + help + Start disabled (`20-hs002-excluded-banner.png`). |
| **HS-003** | **FIXED** | Write options: **Match My Style** disabled when Style set + “Style already set…” hint (`23-hs003-match-style.png`). |
| **SSJ-001** | **FIXED** | Empty prose (included): in-panel **“Nothing to analyze”** banner + help + Start disabled (`pass2-21-ssj001.png`). |
| **SSJ-002** | **FIXED** | Included AI-context eye resting `opacity-80` (computed 0.8) (`22-ssj002-eye-opacity.png`). |
| **LC-SS-002** | **FIXED** | @1280×720 Analyze host `max-h≈448px` (85vh/36rem) + Start scrolled into view with status banner (`24-lcss002-analyze-1280.png`). |

## Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow
- [x] More Tools → Analyze / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named (Shortcuts) / Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

## Held FIXED (spot)

DW-001–016, DC-002, SEC-001/002, LC/JRN/H honesty IDs, PR #26–#29 soft spots (eye visible, Analyze exclude banner, Match My Style labeling, chiclet collapse unit, Series next-book soft-disable held by prior + code).

## New issues

None opened this retest.

## Still-open design residuals

None required for PR #30. Pre-existing ok-to-leave nits (plural “chapters” title on single exclude; HS-001 missing-card → empty-success) noted in honesty recheck — out of scope.

## Paths

- Scratch JSON: `/workspace/DreamCatcher-QA/retest-acf5a6f-2026-09-24.json`
- Pass2 JSON: `/workspace/DreamCatcher-QA/retest-acf5a6f-pass2.json`
- Screenshots: `/workspace/screenshots/retest-acf5a6f/`
