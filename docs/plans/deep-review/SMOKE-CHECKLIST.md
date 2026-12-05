# DreamCatcher — Full smoke checklist (Waves A / B / C)

**Purpose:** Verify trust, honesty, craft, and portability after Waves A–C.  
**How to use:** Run automated section first (`npm` / scripts). Then walk **Manual desktop** with AppImage or `npm run tauri:dev`.  
**Date:** 2026-08-02  

| Status | Meaning |
|--------|---------|
| PASS | Verified this run |
| FAIL | Broken — file issue |
| SKIP | Not run (env / needs human) |
| N/A | Not applicable |

---

## 0. Automated gate (always run first)

| # | Check | How | Status | Notes |
|---|--------|-----|--------|-------|
| 0.1 | Typecheck | `npx tsc --noEmit` | **PASS** | 2026-08-02 agent run |
| 0.2 | Unit/integration suite | `npm test -- --run` | **PASS** | 102 files · **789** tests |
| 0.3 | Production frontend build | `npm run build` | **PASS** | Vite production build OK (chunk size warnings only) |
| 0.4 | Wave-critical unit suites | See §0.4 script below | **PASS** | 27 files · **334** wave-critical tests |

### 0.4 Wave-critical suites (grouped)

```bash
# Trust / apply (A)
npm test -- --run \
  src/domain/tools/resolveToolSource.test.ts \
  src/domain/tools/selectionBudget.test.ts \
  src/domain/tools/textDiff.test.ts \
  src/domain/history/historyApply.test.ts \
  src/domain/tools/assembleChapterContinuity.test.ts \
  src/domain/tools/writeSettingsLogic.test.ts \
  src/ai/canUseAi.test.ts \
  src/ai/connectionStatus.test.ts

# Honesty / thrift (B)
npm test -- --run \
  src/domain/prompt/formatBibleForPrompt.test.ts \
  src/domain/bible/suggestBibleField.test.ts \
  src/domain/chat/chatBibleContext.test.ts \
  src/domain/chat/chatEditActions.test.ts \
  src/stores/chatStore.test.ts \
  src/domain/export/projectZip.test.ts \
  src/domain/tools/runContinuityCoach.test.ts \
  src/domain/analyze/runAnalyzeStory.test.ts \
  src/domain/worldmap/runWorldMapAi.test.ts

# Craft / binding / portability (C)
npm test -- --run \
  src/domain/tools/feedbackShrinkWindowing.test.ts \
  src/domain/continuity/promiseTracker.test.ts \
  src/domain/analyze/buildProposalFromMemory.test.ts \
  src/domain/analyze/mergeWorldMapProposal.test.ts \
  src/domain/tools/draftPreflight.test.ts \
  src/domain/tools/draftScenesTrust.test.ts \
  src/components/tools/draft/DraftPanel.test.tsx \
  src/domain/stt/insertTranscript.test.ts \
  src/domain/bible/portraitPrompt.test.ts \
  src/domain/tools/storyToolsTrust.test.ts
```

---

## 1. Wave A — Safe to apply (trust)

### Automated coverage

| # | Behavior | Covered by | Status |
|---|----------|------------|--------|
| A.a1 | No synthetic `0…len` source ranges | `resolveToolSource.test.ts` | **PASS** |
| A.a2 | Selection window + truncate messaging helpers | `selectionBudget.test.ts` | **PASS** |
| A.a3 | Replace allowlist (Continuity/write denied; describe demoted) | `historyApply.test.ts` | **PASS** |
| A.a4 | Unlinked outline doc → empty continuity | `assembleChapterContinuity.test.ts` | **PASS** |
| A.a5 | Write lookback pure helpers (before-cursor) | `writeSettingsLogic.test.ts` | **PASS** |
| A.a6 | Chat Bible always injects (no elision) | `chatBibleContext.test.ts` | **PASS** |
| A.a7 | AI readiness / status labels | `canUseAi` + `connectionStatus` tests | **PASS** |

### Manual desktop

| # | Steps | Expected | Status | Notes |
|---|--------|----------|--------|-------|
| A.m1 | Select **long** passage (>1200 words) → Rewrite preset → run | History card shows **Partial** badge; Replace/Preview enabled but apply **only the window range** (first ~N words) — unsent tail untouched; toast about window | **SKIP** | Needs AppImage / tauri:dev + Ollama. **2026-08-08:** Replace/Preview are no longer disabled on Partial cards — they now target the window range instead of full-range or blocking. |
| A.m2 | Select short sentence → Rewrite → Replace | Replaces only that span; no wipe of rest of doc | **SKIP** | Manual |
| A.m3 | After Rewrite, edit the source sentence in editor → Replace | Blocks: “Source changed…” (or similar) | **SKIP** | Manual |
| A.m4 | Mid-chapter: cursor in middle → Write Auto | Continuation matches pre-cursor scene, not end of doc only | **SKIP** | Manual |
| A.m5 | Open unlinked doc (not in outline) → Write with Bible | No future outline chapters as continuity spoilers | **SKIP** | Covered in unit A.a4 |
| A.m6 | Chat multi-turn with Bible on + cast question turn 2 | Still knows character names (Bible re-injected) | **SKIP** | Covered in unit A.a6 |
| A.m7 | Chat stream → Cancel | Stops; busy clears; partial/cancelled message OK | **SKIP** | Manual |
| A.m8 | Hybrid mode: force fallback (stop Ollama if hybrid cloud) | History card shows provider chip (`ollama` / cloud / `via …`) | **SKIP** | Manual |
| A.m9 | Draft → Generate Scenes → Cancel panel → History **Apply scenes** | Scenes apply without inserting raw JSON into manuscript | **SKIP** | Partial unit coverage |
| A.m10 | Status badge Hybrid, Ollama down + key | Pill: **Hybrid · Cloud ready** (not “fallback”) | **SKIP** | Covered in unit A.a7 |

---

## 2. Wave B — Honest context & thrift

### Automated coverage

| # | Behavior | Covered by | Status |
|---|----------|------------|--------|
| B.a1 | Inject-set chiclets / slim style / premise·timeline ids | `formatBibleForPrompt.test.ts` | **PASS** |
| B.a2 | Suggest uses store format path | `suggestBibleField.test.ts` | **PASS** |
| B.a3 | Chat fences strip / allow-edits parse | `chatEditActions.test.ts` | **PASS** |
| B.a4 | Chat message cap | `chatStore.test.ts` | **PASS** |
| B.a5 | Export soft-warn + deleted images | `projectZip.test.ts` | **PASS** |
| B.a6 | Continuity excludeFromAi | `runContinuityCoach.test.ts` | **PASS** |
| B.a7 | Analyze repair + large job helper | `runAnalyzeStory.test.ts` | **PASS** |
| B.a8 | World Map multi undo | `runWorldMapAi.test.ts` | **PASS** |

### Manual desktop

| # | Steps | Expected | Status | Notes |
|---|--------|----------|--------|-------|
| B.m1 | Write with long lookback; open History Looked-at | Chiclets match slim inject (not full cast if gated) | **SKIP** | Manual |
| B.m2 | Word-select → Related Words | **One** card; no Replace button | **SKIP** | Manual |
| B.m3 | Brainstorm → Add to Bible | Confirm dialog first | **SKIP** | Manual |
| B.m4 | Write settings: uncheck Use Story Bible | Other tools still use master Bible when enabled | **SKIP** | Manual |
| B.m5 | Settings → AI Hybrid map | Rows for sensory, quickEdit, toneRestyle, plugin, shrink, bible-suggest | **SKIP** | Manual |
| B.m6 | Force one card fail in multi-card batch (optional) | Toast “N of M failed” | **SKIP** | Manual |
| B.m7 | Chat Allow edits → Review | Checklist multi-select; no raw ```json in bubble | **SKIP** | Manual |
| B.m8 | Large Analyze project (>15 chunks or 25k words) | Amber preflight + start toast | **SKIP** | Manual |
| B.m9 | Export project whose prose says “Authorization denied” | Export succeeds (warn OK); not hard-blocked | **SKIP** | Unit B.a5 |
| B.m10 | Soft-delete image → export .zip | Deleted image not in archive | **SKIP** | Unit B.a5 |
| B.m11 | Rewrite long vs short → open purple diff | Deletions visible as strike, not missing | **SKIP** | Manual |
| B.m12 | Rewrite panel with selection | **On: … · N words** chip | **SKIP** | Manual |

---

## 3. Wave C — Craft, binding, portability

### Automated coverage

| # | Behavior | Covered by | Status |
|---|----------|------------|--------|
| C.a1 | Feedback/Shrink window + craft systems | `feedbackShrinkWindowing.test.ts` | **PASS** |
| C.a2 | Promise section scope | `promiseTracker.test.ts` | **PASS** |
| C.a3 | Proposal no-ops + map endpoints | `buildProposalFromMemory` + `mergeWorldMapProposal` tests | **PASS** |
| C.a4 | Draft sticky chapter + preflight + continuity | `draftPreflight`, `draftScenesTrust`, `DraftPanel`, continuity tests | **PASS** |
| C.a5 | Portrait refine / visual-only senses | `portraitPrompt`, `storyToolsTrust` | **PASS** |
| C.a6 | Dictation spacing | `insertTranscript.test.ts` | **PASS** |
| C.a7 | project zip v2 optional fields | `projectZip.test.ts` | **PASS** |
| C.a8 | Describe not Replace-allowlisted | `historyApply.test.ts` | **PASS** |

### Manual desktop

| # | Steps | Expected | Status | Notes |
|---|--------|----------|--------|-------|
| C.m1 | Feedback on long chapter | Critique sees ending + opening (balanced); structured 5 points | **SKIP** | Manual + unit C.a1 |
| C.m2 | Shrink on long chapter | Beats reflect **end** of passage, not only start | **SKIP** | Manual + unit C.a1 |
| C.m3 | Continuity → Track promises | Only open questions / author asks; low noise | **SKIP** | Unit C.a2 |
| C.m4 | Re-run Analyze on same project | Fewer duplicate no-op rows | **SKIP** | Unit C.a3 |
| C.m5 | Analyze map edges with unknown place names | Location **proposals**, not silent Bible inject | **SKIP** | Unit C.a3 |
| C.m6 | Draft: pick chapter 2 → Generate Scenes → Full Chapter | Continuity is prior to ch2; sticky picker restores | **SKIP** | Unit C.a4 |
| C.m7 | Full Chapter + create doc; outline ch had empty documentId | Outline links to new doc | **SKIP** | Unit C.a4 |
| C.m8 | Draft Generate tab chips | Bible / scenes / ~words / continuity | **SKIP** | Unit C.a4 (DraftPanel) |
| C.m9 | Visualize with excludeFromAi doc active | Source not taken from that doc lookback | **SKIP** | Manual |
| C.m10 | Plugin with {{bible}} | History Looked-at chiclets non-empty | **SKIP** | Manual |
| C.m11 | Multi-card Write (3) | Completes without huge hang; continuity tightened | **SKIP** | Manual |
| C.m12 | Toolbar Sensory / Continuity without re-selecting | Still uses frozen selection if frozen at open | **SKIP** | Manual |
| C.m13 | Settings Voice: Whisper not downloaded | “Needs download for offline” not “ready” | **SKIP** | Manual |
| C.m14 | Purge project in series | Series membership removed | **SKIP** | Manual |
| C.m15 | Import manuscript | No extra Untitled in Recycling Bin | **SKIP** | Manual |
| C.m16 | Chat thread dropdown | Switch threads; near-cap warn if many | **SKIP** | Manual |
| C.m17 | Empty doc “3 Openings” Write | 3 cards once; settings cardCount unchanged after | **SKIP** | Manual |
| C.m18 | World Map: set history-only for project | Mode sticks per project | **SKIP** | Manual |
| C.m19 | Export/import .zip with draft scenes + map | Round-trip restores draft/map/series stub | **SKIP** | Unit C.a7 partial |
| C.m20 | Describe preset → History | No Replace (Insert/Copy only) | **SKIP** | Unit C.a8 |

---

## 4. Regression smoke (core loops)

| # | Flow | Expected | Status |
|---|------|----------|--------|
| R.1 | New project → type prose → Write Auto → Insert | History → manuscript only on Insert | **SKIP** | Manual |
| R.2 | Select sentence → Rewrite → Preview → Replace | Preview shows purple over the untouched original (document unchanged, nothing saved); Clear removes it; Replace commits exactly | **PASS** (2026-09-25, `insert-before-smoke.mjs` P1–P3, V1, S1–S3) | Automated |
| R.3 | Offline Local, Ollama down | Tools grey/amber CTA; no silent success | **SKIP** | Manual (+ unit A.a7) |
| R.4 | Bible Suggest field empty → Accept | Fills/appends field | **SKIP** | Manual (+ unit B.a2) |
| R.5 | Analyze → Review → Apply subset | Bible/canvas/draft update only selected | **SKIP** | Manual |

---

## 5. Run log

| When | Runner | 0.1 tsc | 0.2 test | 0.3 build | Critical suites | Manual |
|------|--------|---------|----------|-----------|-----------------|--------|
| 2026-08-02 | Agent (automated gate) | **PASS** | **PASS** 789 | **PASS** | **PASS** 334 | **SKIP** (no GUI) |

### Failures / follow-ups

None on automated gate. Manual desktop rows remain open for human pass with AppImage / `npm run tauri:dev` + Ollama.

**2026-08-08 note:** Trust patch landed (window-range Replace + Partial badge across Rewrite/Expand/Tone Restyle/Sensory/Quick Edit; fail-closed History Replace; hybrid missing-key fail-loud) — see `MASTER-REPORT.md` status update. A.m1 expected result updated above. All Manual desktop rows (A.m1–C.m20, R.1–R.5) are still **SKIP**/human-pending — this patch has not yet had a human Mint E2E pass; re-run §0 automated gate + a human desktop pass before sign-off.

---

## 6. Sign-off

| Role | Name | Date | Result |
|------|------|------|--------|
| Automated | Grok agent | 2026-08-02 | **PASS** — §0 complete; all automated A/B/C unit rows PASS |
| Manual desktop | | | Pending human |

**Exit criteria for “ready for daily use”:** §0 all PASS ✓; no FAIL on A.m1–A.m4, A.m6–A.m7, B.m2, B.m9, C.m6–C.m7, R.1–R.3 — **manual still required** for full sign-off.

### Automated summary (this run)

```
npx tsc --noEmit          → exit 0
npm test -- --run         → 102 files, 789 tests passed
Wave-critical suites      → 27 files, 334 tests passed
npm run build             → Vite production build OK
```
