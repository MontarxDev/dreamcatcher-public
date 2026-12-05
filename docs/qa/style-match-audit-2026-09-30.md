# Style-match audit — 2026-09-30

Main audited: 9a91203 (v0.2.0) plus #70–#77. Fix merged as **PR #78, squash 1083cae** (main after merge: vitest 295 files / 2674 tests, `tsc` clean).

## 1. What "match my writing style" is in DreamCatcher
- There is **no dedicated toggle and no analysed style profile**. Style is one free-text field: Story Bible → Overview → **Style / Voice** = `StoryBibleData.overview.styleSample`.
- It is filled by the user, by the **Match My Style** button (`suggestBibleField({kind:"styleSample"})`, samples the selection or up to 1400 words across chapters, fills the field only if empty), or proposed by Analyze Pass B (3 excerpts of about 120 words).
- **Switches that turn it on/off:** per-project *Story Bible on* (`bibleStore.enabled`, master switch); Write and Tone Restyle also have *Use Story Bible* (`writeSettings.useStoryBible`).
- **Scope: per project.** SQLite `story_bibles` row in the desktop app (Rust test `story_bible_round_trip` already stores a styleSample). The Series Codex merge never touches `overview.styleSample`. The browser/Vite build keeps the Bible in memory only, so it resets on page reload there (limitation of the dev build, not the app).
- **Single injection point:** `formatBibleForPromptWithChiclets` emits `You are writing in the style of: <clip>` first in the block (full = 400 words, slim = 100 words). PR #78 factors this into `formatStyleLine()` / `STYLE_LINE_PREFIX` so non-Bible paths reuse the same line.
- **Output-side check: none exists** (no drift check or verification of generated text against the style). Nothing to test there. This is a product gap, not fixed here.

## 2. Feature table (prompt captured through the real router and adapter)
Method: `src/domain/prompt/styleMatch.promptCapture.test.ts` runs the real feature code and replaces only `fetch`. Style words = most style words seen in any request for that feature (limit 400 full / 100 slim). "Before" = origin/main at 9a91203, same tests.

| Feature | File | Style ON: carries marker (before -> after) | Style words sent | Bible OFF sends nothing (before -> after) | How |
|---|---|---|---|---|---|
| Write auto / guided / continue-in-tone | tools/runWrite.ts | PASS -> PASS | 100 (slim, lookback>=400w) | PASS -> PASS | Bible block via runGeneration |
| Tone Restyle | runWrite.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block |
| Rewrite | tools/runRewrite.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block; the "use style sample" wording was sent even with no style (FAIL -> fixed) |
| Describe | tools/runSpark.ts | PASS -> PASS | 100 | PASS -> PASS | Bible block (slim 700) |
| Expand | runSpark.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block |
| Brainstorm | runSpark.ts | PASS -> PASS | 100 | PASS -> PASS | Bible block |
| **Related Words** | runSpark.ts | **FAIL -> PASS** | 30 | PASS -> PASS | previously excluded on purpose; now 30-word clip |
| Sensory Rewrite / Quick Edit | tools/runStoryTools.ts | PASS -> PASS | 100 | PASS -> PASS | Bible block |
| Feedback / Shrink Ray / Continuity Coach | runStoryTools.ts, runContinuityCoach.ts | PASS -> PASS | 100 | PASS -> PASS | Bible block |
| Story Tools (13 builtins, each tested) | runStoryTools.ts | PASS -> PASS | 100 | PASS -> PASS | `{{bible}}` slim 700 |
| **Chat** (incl. edit-actions mode) | chat/sendChatMessage.ts | PASS -> PASS | 100 | PASS -> PASS | Bible in system prompt; **no explicit "apply the style" instruction (FAIL -> fixed)**: one line added, only when a style was injected |
| Draft: Generate Scenes | runStoryTools.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block |
| Draft: Full Chapter | runStoryTools.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block plus "Match Story Bible style" |
| Canvas Outline / Twist | runStoryTools.ts | PASS -> PASS | 400 | PASS -> PASS | Bible block |
| Bible suggest: timeline, location notes, relationships | bible/suggestBibleField.ts | PASS -> PASS | 100 | PASS -> PASS | Bible block |
| **Chapter titles** | tools/suggestChapterTitles.ts | **FAIL -> PASS** | 60 | PASS -> PASS | had no Bible/style at all; now a 60-word clip when Bible is on |
| **First-time cleanup** | stores/firstTimeCleanupStore.ts | PASS -> PASS | 240 chars | **FAIL -> PASS** | sent the style hint even with Story Bible OFF; now gated |

Not carrying style, by design (they don't write in the user's voice). Checked by reading the code, **not by request capture**:
- Analyze passes A and C, and Pass B, which *creates* the style.
- Background Bible sync and chapter sync (JSON actions).
- `updateOutlineSummaryFromChapter` (synopsis).
- Series next-book brainstorm (ideas as JSON).
- Smart import split, World Map AI, portrait generation, Visualize (slim 220 words of style, non-prose).
- History insert before/after and Related Words insert only move existing card text (no AI call in historyApply).
- Dictation cleanup is local heuristics (`cleanTranscript`), no AI.

## 3. Other requirements
- **Bounded:** for every feature above with a 3000-word chapter open, no far-manuscript marker is sent (Chapter titles reads one chapter's first 2500 chars by design) and each prompt stays under 6500 words. Browser smoke: maximum 1964 words (Write, which includes the 1500–2000-word lookback).
- **Style OFF:** with Bible off, or Write/Tone "Use Story Bible" off, no user marker and no "You are writing in the style of" was sent (36 features plus Write x3 plus Tone).
- **Empty style ("   "):** no style line, no "undefined", no dangling "style of:" for all features.
- **Very long sample (2500 words):** clipped to at most 400 words plus an ellipsis (100 slim, 30 Related Words, 60 Titles, 240 chars Cleanup). The tail marker is never sent.
- **Persistence and scope** (`src/domain/bible/styleScope.test.ts`, 6 tests):
  - Storage round-trip and a simulated restart (store reset then `loadForProject`) both pass.
  - Story A -> B -> A switches the style with no leak.
  - A new story starts with no style.
  - The per-project Bible on/off flag persists.
  - The Series Codex merge keeps the style.
  - Chat's format cache follows an edited style.
  - **Not verified:** real cross-restart persistence in the desktop app (SQLite). Only the Rust `story_bible_round_trip` test and the in-memory round-trip cover it. The browser build resets the Bible on reload, recorded as INFO.

## 4. Tests and gates
| | Before | After |
|---|---|---|
| Prompt-capture vitest (new) | 6 fail / 158 pass (164) | 164 pass |
| Playwright `qa/harness/style-match-smoke.mjs`, local mock via Custom Base URL | 37/40 (FAIL: related-words, chapter-titles, long-style) | 40/40 |
| Full vitest | 287 files / 2491 tests (9a91203) | 295 files / 2674 tests (main after #78) |
| `tsc --noEmit`, `npm run build` | ok | ok |
| `dialog-clip-audit.mjs` | | 624 measured, 0 failing, pageErrors=0 |
| Rust | not touched | not touched |

Note on the dialog audit: the first run showed 52 failing (`recycle-bin`, `analyze-review-factions` reported "missing"). The same 52 also failed on plain origin/main with the same dev server. It was a stale Vite module cache (a new PR had just landed), not a regression. After clearing the cache and restarting the dev server it was 624/0.

## 5. Real-model check (done; a key was present)
`qa/harness/style-real-model-check.mjs` captures the exact bodies the app builds (style ON vs empty-style control), then replays them to xAI with `grok-4.20-0309-non-reasoning`. The key was never printed. Style profile: terse noir, present tense, clipped fragments, no adverbs. Single sample per cell (one run, no statistics), so read it as an illustration, not a benchmark.

| Feature | Style ON | Control |
|---|---|---|
| Rewrite | 3 sentences, avg 5.3 words, present tense, 0 -ly adverbs: "Mara draws the blade. Harbor lights tremble on black water…" | 1 sentence of 22 words, past tense, keeps "slowly" (the source text) |
| Continue (Write) | avg 7.4 words per sentence, present tense, fragments, 0 -ly | avg 12.4 words, past tense (9 -ed verbs), long lyrical sentences |
| Chat ("write a paragraph…") | avg 5.8 words, present tense, terse | avg 24 words, past tense, ornate |

Judgment: in all 3 cases the output followed the style and the control did not. That shows the instruction reaches the model and is honoured. It does not prove quality of match on real manuscripts. The "Match My Style" button quality and a blind human comparison were not tested. Results: `style-real-model.json`.

## 6. Left as is
- The output-side style check does not exist; it would need a product decision (extra AI calls vs cheap heuristics).
- No dedicated "match my style" toggle. If one is wanted, it would sit beside the Story Bible on-switch.
