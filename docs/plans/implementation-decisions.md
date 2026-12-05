# DreamCatcher Implementation Decisions

**Date:** 2026-07-25  
**Status:** Locked product decisions + wave backlog for implementation  
**Sources:** `docs/plans/deep-feature-review.md` (§6 confirmed fixes, §7 fix plan log), `docs/TRACKER.md`, VISION hard rules  
**Type:** Decisions + backlog only (no application source changes in this bootstrap step)

---

## North-star (unchanged)

> **Intent → Propose → History → user Apply**

- Manuscript is sacred unless the user explicitly opts into Full Chapter document creation.
- AI readiness must be honest (no green UI then silent failure).
- Secrets only in `secrets.json` / secure store — never SQLite or `.zip`.
- Prefer TDD for pure logic; run verify commands after meaningful changes.
- Do not regress Analyze review-apply, Continuity no-Replace, journey confirm, Visualize image CTAs, Ollama one-stop, STT, Recycling Bin.

---

## Locked decisions (Q1–Q12)

Implement exactly as specified. Do **not** re-litigate.

| ID | Decision | Choice | Spec |
|----|----------|--------|------|
| Q1 | Hybrid when Ollama down + key present | **A** | Auto cloud fallback when Ollama down + key present; show status **`Hybrid · cloud fallback`**. |
| Q2 | Generate Full Chapter | **A** | History default; checkbox **“Also create chapter document”** OFF by default. |
| Q3 | Generate Scenes (scenes already exist) | **A** | If empty, fill OK; if scenes exist → Confirm **Replace all** / **Append** / **Cancel**. |
| Q4 | Tone Shift | **C** | **Both:** (1) Continue in tone from cursor; (2) Restyle selection → History Replace. |
| Q5 | Story Bible alwaysInclude / mention-gate | **B** | Mention-gate Supporting cast; `alwaysInclude` / pin / main roles always when Bible on. |
| Q6 | Chapter Continuity first ship | **C** | ~**20k** words / up to ~**25** linked outline docs; chiclets for sources. |
| Q7 | Prose Modes | **A** | Craft profiles only; honest labels; show backend that will run. |
| Q8 | Brainstorm Keepers / thumbs UX | **B** | Keepers from selection + toolbar. |
| Q9 | Visualize | **A** | Remains **cloud image only** (Grok/OpenAI); no local image pipeline. |
| Q10 | Series | **C** | Full multi-book series: shared Characters/World, timelines, outline, cross-book continuity (**phased**). |
| Q11 | Project-wide Find & Replace | **B** | With preview before apply (docs + Bible fields where safe). |
| Q12 | Gemini | **B** | Real BYOK Gemini client + Settings + Test Connection + routing. |

---

## Wave backlog

Concrete files and fix IDs drawn from `deep-feature-review.md` §6–§7. Keep diffs focused per wave. Prefer TDD for pure logic.

### Wave 1 — P0 readiness & silent side-effects

**Goal:** Honest hybrid/cloud readiness; stop silent draft/canvas mutations.

| Rank | ID | Decision | Files | How |
|------|-----|----------|-------|-----|
| 1 | `hybrid-runtime-local-map` | Q1=A | `src/ai/resolveProvider.ts`; `src/ai/router.ts`; `src/ai/types.ts` (DEFAULT_HYBRID_TOOL_SOURCE); `src/ai/canUseAi.ts`; connection status labels; tests | Hybrid + local-mapped + Ollama down + key present → route to `cloudProvider`; surface **`Hybrid · cloud fallback`**. Prefer local when Ollama up. |
| 2 | `clear-keys-stale-present` | — | `src/components/settings/SettingsModal.tsx` (~clearKeys); `src/stores/cloudKeyStatusStore.ts`; `src/ai/canUseAi.ts` | After `clearAllSecrets`, `void useCloudKeyStatusStore.getState().refresh()` (or set `present: false`). Centralize clear/save refresh. |
| 3 | `draft-generate-scenes-auto-apply` | Q3=A | `src/domain/tools/runStoryTools.ts` (`generateScenesFromOutline`); `src/stores/draftStore.ts`; `src/components/tools/draft/DraftPanel.tsx` | Empty scenes: fill OK. Existing scenes: History-only + Confirm Replace all / Append / Cancel (no silent `quickStartFromBible`). |
| 4 | `canvas-twist-auto-card` | — | `src/domain/tools/runStoryTools.ts` (Twist path); `src/stores/canvasStore.ts`; `src/components/canvas/CanvasBoard.tsx`; `HistoryCardView` apply path as needed | Remove auto `addCard`; History action or board control “Add twist to board”. |

**Verify:** Hybrid Ollama stopped + key → Write succeeds on cloud; Clear keys → `canUseAi` false immediately; existing scenes unchanged until Confirm; canvas board unchanged until Apply.

**Dependencies:** None (ship first).

---

### Wave 2 — History apply trust + Full Chapter opt-in

**Goal:** Advisory tools cannot overwrite manuscript; selection tools require real source; Full Chapter is History-first (Q2).

| Rank | ID | Decision | Files | How |
|------|-----|----------|-------|-----|
| 5 | `advisory-replace-feedback-shrink` | — | `src/components/.../HistoryCardView.tsx` (Replace denylist/allowlist ~445–448); `src/domain/tools/runStoryTools.ts` (`runFeedback` / `runShrinkRay`) | Allowlist Replace for rewrite/expand/describe/sensory/quickEdit; hide for feedback/shrink (and other advisory). |
| 6 | `extra-invent-on-empty` | — | `src/domain/tools/runStoryTools.ts` (`selectionOrRecent`); ExtraTools; PluginsPanel | Hard-block when no selection + no recent prose (match `runVisualize`); clear error; optional disable buttons. |
| 7 | `related-words-range-loss` | — | `src/components/.../DocumentEditor.tsx` (~308–324); `src/domain/tools/runSpark.ts` (`runRelatedWords`); `src/domain/tools/resolveToolSource.ts` | Thread full `ToolSource` (text + from + to) like DescribeButton. |
| 8 | `draft-full-chapter-side-effect` | Q2=A | `src/domain/tools/runStoryTools.ts` (Full Chapter); `src/components/tools/draft/DraftPanel.tsx` | Default History-only; checkbox **“Also create chapter document”** OFF by default; no auto `createDocument` body write without opt-in. |

**Verify:** Feedback/Shrink → Copy/Insert notes only; empty doc → no invent AI call; Related Words Replace anchors word; default Full Chapter creates no new tree doc.

**Dependencies:** Rank 8 depends on Wave 1 rank 3 (draft trust wave).

---

### Wave 3 — Token efficiency

**Goal:** Bound prompts and pass cloud budgets without changing trust model.

| Rank | ID | Decision | Files | How |
|------|-----|----------|-------|-----|
| 9 | `rewrite-unbounded-selection` | — | `src/domain/tools/runRewrite.ts`; rewriteSettings; `RewriteButton.tsx` | Cap source ~800–1500 (soft 6k warn); clamp maxTokens; useStoryBible; slim on long selections. |
| 10 | `cloud-strips-max-tokens` | — | `src/ai/router.ts`; `src/ai/anthropic.ts`; `src/ai/openaiCompat.ts` (grok path) | Stop stripping tool `temperature`/`maxTokens` for cloud adapters. |
| 11 | `spark-full-bible-waste` | — | `src/domain/tools/runSpark.ts`; `formatBibleForPrompt` modes | Tool-scoped slim / maxWords per preset; one bibleContext per batch. |
| 12 | `analyze-pass-a-schema-waste` | — | `src/domain/analyze/buildAnalyzePrompt.ts` (or equivalent); `runAnalyzeStory.ts` | Full `CHUNK_SCHEMA_HINT` on chunk 0 / repair only; abbreviated field roster later. |
| 13 | `chat-full-bible-every-turn` | — | `src/domain/chat/sendChatMessage.ts` (or equivalent path) | Slim/maxWords; content-hash cache; optional full-Bible toggle. |
| 14 | `worldmap-bible-double` | — | `src/domain/tools/runWorldMapAi.ts`; layout helpers | Layout: `useBible: false`; Journey: slim without re-listing locations. |

**Verify:** Long Rewrite bounded; cloud Brainstorm ~280-ish; Related Words omits full cast dump; Analyze later chunks smaller; Chat reuses bible block across turns; World Map places once.

**Dependencies:** Rank 9 benefits from rank 10 (cloud budgets). Do not regress Analyze review-apply while touching schema/chunk prompts.

---

### Wave 4 — UX honesty (Tone Shift, History focus, Canvas copy, Brainstorm Keepers)

**Goal:** Labels match behavior; History is discoverable; no false Visualize claims; Brainstorm Keepers work from selection and the toolbar.

| Rank / item | ID | Decision | Files | How |
|-------------|-----|----------|-------|-----|
| 19 | `write-tone-shift-accuracy` | Q4=C | `src/domain/tools/runWrite.ts`; `WriteButton.tsx` / Tone panel | **Both:** (1) Continue in tone from cursor; (2) Restyle selection → History Replace (Rewrite-like apply). Honest UI labels for each path. |
| 20 | `history-rail-no-focus` | — | `runGeneration.ts`; `shellStore` / right sidebar | On `addPending`, `setRightSidebarTab('history')` + expand sidebar if needed. |
| 21 | `ui-canvas-visualize-claim` | Q9=A | `src/components/canvas/CanvasBoard.tsx` (~152–154) | Remove dead “Visualize on cards uses Grok Imagine” claim (no local Visualize; no fake wire). |
| — | Brainstorm Keepers / thumbs | Q8=B | History brainstorm cards; Brainstorm panel / toolbar; selection floats | Selection + toolbar Keepers/thumbs UX (pin/keep without silent manuscript write). |
| — | Prose Mode honesty check | Q7=A | `proseModeHints.ts`; Write settings; Draft copy | Keep craft profiles only; honest labels; surface backend that will run (no fake cloud SKUs). |

**Verify:** Tone Shift paths match UI; Write from Chat tab switches to History; Canvas has no false Visualize promise; Brainstorm keep/thumbs work from selection + toolbar.

**Dependencies:** Rank 24 (diff chrome) deferred to polish if needed; depends on rank 5 conceptually.

---

### Wave 5 — Codex trust (mention-gate, exclude-from-AI, Chapter Continuity, outline)

**Goal:** Mention-gated injection discipline + multi-doc continuity without silent overwrites.

| Rank | ID | Decision | Files | How |
|------|-----|----------|-------|-----|
| 16 | `detection-gated-bible-missing` | Q5=B | `src/domain/bible/formatBibleForPrompt.ts`; bible types/defaults; `CharactersTab.tsx`; tests | Include when `alwaysInclude` / pin / main roles **or** name/alias match in selection+lookback; Supporting default not always-on; word budgets as safety net. |
| 17 | `exclude-doc-from-ai-missing` | — | document types/model; `collectSourceText` / Analyze; Chat; sidebar tree UI | `excludeFromAi` flag; enforce in lookback, Analyze, Chat, Chapter Continuity assemblers. |
| 15 | `chapter-continuity-missing` | Q6=C | `src/domain/tools/runWrite.ts`; new `assembleChapterContinuity` (or equivalent); `OutlineChapter` / BibleModal link UI | ~20k words / up to ~25 linked outline docs; inject continuity block; chiclets for sources. |
| 18 | `outline-ai-writeback-missing` | — | `runStoryTools.ts`; BibleModal Plot; DraftPanel | Structured outline proposal + Confirm fill; Draft chapter picker for Generate Scenes. |

**Verify:** Unmentioned supporting cast dropped; flagged research docs never in context; linked Ch1–3 appear in Ch3 Write with chiclets; Confirm fills `outlineChapters`; manuscript still sacred.

**Dependencies:** Rank 15 depends on 17 (exclude docs before multi-doc continuity). Rank 18 depends on Wave 1 rank 3. Continuity slim Bible (P2 rank 22) depends on 16.

---

### Wave 6 — Series, Find & Replace, Gemini, P2 polish

**Goal:** Locked strategic parity + cleanup; phased series work.

| Item | Decision | Files / scope | How |
|------|----------|---------------|-----|
| Multi-book series (phased) | Q10=C | `seriesStore`; bible share model; project/series UI; continuity assemblers | Phase: shared Characters/World → timelines → series outline → cross-book continuity. No silent overwrites; propose→apply where AI fills. |
| Project-wide Find & Replace | Q11=B | New domain/UI; docs tree; safe Bible fields | Preview before apply; docs + Bible fields where safe. |
| BYOK Gemini | Q12=B | `src/ai/` Gemini client; Settings AI; Test Connection; `resolveProvider` / router; types (un-stub) | Real client + Settings + Test Connection + routing; remove remaps/blocks that treat Gemini as no-op. |
| P2 polish (as capacity) | — | See table below | Lower priority; do not block Waves 1–5. |

**P2 polish (from fix plan ranks 22–25 + §6.P2):**

| Rank / ID | Files | How |
|-----------|-------|-----|
| 22 `continuity-bible-slice` | `runContinuityCoach` / prompt builder | `bibleFormat: { mode: 'slim', maxWords: 700 }` cast/world/timeline |
| 23 `plugins-bible-double-header` | `runStoryTools` / plugins; `builtin.ts` | Raw formatForPrompt; window selection; one Story Bible header |
| 24 `history-diff-chrome-scope` | `HistoryCardView` | Sensory/Quick Edit in showBefore matrix (depends on rank 5) |
| 25 `ui-sidebar-model-label` | `RightSidebar` | Label `settings.ollamaModel` with fallback `models[0]` |
| Other §6.P2 | various | Author Style/POV pickers; “Generate N cards” label; Write keyDetails dedupe; slim drops beats/outline bulk; Visualize regen freezes card source; command palette Describe/Expand/Brainstorm; left-sidebar title offline toast |

**Verify:** Series shared bible does not silent-overwrite; Find & Replace preview→apply; Gemini Test Connection + routed generation; Continuity still no Replace.

---

## Non-goals

Do **not** implement or re-open in this program:

| Non-goal | Rationale |
|----------|-----------|
| **Local Visualize / Comfy / Ollama image pipeline** | **Q9=A** — Visualize stays cloud-only (Grok/OpenAI). |
| **Re-opening Q1–Q12** | Decisions are locked; implement exactly. |
| Cloud collab, Clean Copy multi-reader, community plugin marketplace | Intentional local-first gaps (`deep-feature-review` §9). |
| Deep worldbuilding modules as separate apps | Out of scope. |
| Proprietary third-party model weights or credit plan gating | Prose Modes = craft only (Q7=A). |
| Silent Import Novel → Bible fill | Analyze review-apply remains gold standard. |
| Drive-by refactors outside the active wave | Hard rule: focused diffs per wave. |
| Committing / pushing without explicit user request | Hard rule. |

**Must not regress:** Analyze review-apply; Continuity no-Replace; World Map AI default auto-apply + Undo (optional history-only); History Re-apply confirm; Visualize image CTAs; Ollama one-stop; offline STT; Recycling Bin empty-all; secrets never in SQLite/export.

> **Note (2026-07-26):** Living status is `implementation-progress.md` + `feature-polish-marathon-report.md`. Do not treat `deep-feature-review.md` P0 tables as open work.

---

## Verify commands

After meaningful changes in any wave:

```bash
npm test
npm run build
```

- Prefer TDD for pure logic (domain helpers, assemblers, gates, parsers).
- Fix failures you introduce.
- Update `docs/TRACKER.md` after each wave with what shipped / remaining.
- Host-only notes from TRACKER still apply for full `cargo test` / `tauri:build` (dbus/WebKit/etc.); frontend gates above are the default CI bar for these waves.

---

## Dependency graph (summary)

```
Wave 1 (P0) ──► Wave 2 (History + Full Chapter Q2)
                    │
                    └── rank 8 needs rank 3

Wave 3 (tokens) ── rank 9 after/with rank 10

Wave 4 (UX honesty Q4/Q7/Q8) ── can parallelize with Wave 3 after Wave 1–2 trust

Wave 5 (Codex) ── rank 17 → rank 15; rank 16 before slim Continuity (22);
                  rank 18 after rank 3

Wave 6 (Series Q10, F&R Q11, Gemini Q12, P2) ── after or phased alongside Wave 5
```

---

## Tracking

- Living audit source: `docs/plans/deep-feature-review.md`
- Progress log: `docs/TRACKER.md` (append wave notes after each ship)
- This file is the **locked decision + backlog contract** for implementation runs

---

*End of implementation decisions — 2026-07-25. Bootstrap step; application source unchanged.*
