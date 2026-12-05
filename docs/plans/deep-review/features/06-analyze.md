# Feature audit: Analyze Story (Pass A/B/C, proposals, apply)

**Date:** 2026-08-02  
**Scope:** Read-only implementation audit vs product intent (`docs/plans/HOW-IT-SHOULD-WORK.md` §1.2.7, §6; `docs/architecture/analyze_story.md`; `docs/plans/analyze-story.md`; `docs/how-it-works/03-bible-analyze-draft-maps.md`).  
**North star:** propose → review → apply; manuscript sacred; never auto-run after import; non-destructive multi-surface merges.

---

## 1. Executive summary

Analyze Story is **implemented end-to-end** and largely matches the trust loop:

1. Collect plain text → chunk (chapter-aware)  
2. **Pass A** sequential extract into `EntityMemory`  
3. **Pass B** style/overview synthesis  
4. **Pass C** (deep + canvas + sparse) themes/journeys  
5. `buildProposalFromMemory` → stashed proposal  
6. `AnalyzeReviewModal` per-row toggles → `applySelectedProposal` merges  

**Manuscript bodies are never written.** History card + toast CTA + Review again are wired. Hybrid tool `analyze` defaults **local**. Style is **fill-empty only** (proposal + merge double gate). Hierarchical thresholds remain as **telemetry only**; **every chunk always runs** (token-expensive for novels).

### Verdict matrix

| Area | Status | Severity if gap |
|------|--------|-----------------|
| Propose → review → apply loop | **Solid** | — |
| No auto-run after import | **Solid** | — |
| Manuscript never mutated | **Solid** | — |
| Style fill-empty | **Solid** (dual gate) | — |
| Merge non-destructive (no delete/overwrite scalars) | **Mostly solid** | medium append noise |
| All-chunk Pass A token cost | **High cost by design** | **high** (UX/runtime) |
| Repair path token waste | **Present** | **high** |
| Hierarchical “mode” | **Dead as optimizer** | medium (docs drift) |
| World Map from Analyze | **Works** (+ auto-placeholder locs) | medium side effects |
| Pass B/C repair | **Missing** | medium |
| Re-analyze proposal noise | **Noisy** | medium |
| Undo after Apply | **Absent** | medium |
| Per-row “overwrite” control | **Not implemented** (spec mentions) | low–medium |

---

## 2. File map (absolute)

### Domain pipeline
| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/runAnalyzeStory.ts` | Orchestrator Pass A/B/C + History + log |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/buildAnalyzePrompt.ts` | Pass A/B/C system + user builders; full vs abbrev schema |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/entityMemory.ts` | Seed, merge chunk, briefs, synthesis/packaging apply |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/buildProposalFromMemory.ts` | Memory → reviewable rows |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/applySelectedProposal.ts` | Store wiring for all surfaces |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/mergeBibleProposal.ts` | Bible non-destructive merge |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/mergeCanvasProposal.ts` | Canvas merge (never delete) |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/mergeDraftProposal.ts` | Draft scenes + extras |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/mergeWorldMapProposal.ts` | Edges/journeys + auto loc placeholders |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/chunkText.ts` | Chunking + `shouldUseHierarchical` |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/collectSourceText.ts` | Scope → corpus (`excludeFromAi`) |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/collectStyleExcerpts.ts` | Pass B excerpts (≤3 × ~120w) |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/parseExtractJson.ts` | Loose JSON → typed extracts |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/normalizeName.ts` | Match / fillOrAppend / fuzzy ≥0.92 |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/pendingProposal.ts` | Off-Zustand stash + sessionStorage |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/types.ts` | Depths, surfaces, thresholds, payloads |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/analyzeLog.ts` | Tauri append log |
| `/home/davis/Documents/DreamCatcher/src/domain/analyze/analyzeLogMetrics.ts` | Log formatting helpers |

### Store / UI
| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/stores/analyzeStore.ts` | Phase machine, start/cancel/review/apply |
| `/home/davis/Documents/DreamCatcher/src/components/analyze/AnalyzePanel.tsx` | Scope/depth/surfaces + Start |
| `/home/davis/Documents/DreamCatcher/src/components/analyze/AnalyzeReviewModal.tsx` | Two-pane review + Apply |

### Docs
| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/docs/architecture/analyze_story.md` | Architecture intent (matches current “all chunks” note) |
| `/home/davis/Documents/DreamCatcher/docs/plans/analyze-story.md` | Original plan (hierarchical still described as drop mid-chapter — **drift**) |
| `/home/davis/Documents/DreamCatcher/docs/how-it-works/03-bible-analyze-draft-maps.md` | Current how-it-works companion |
| `/home/davis/Documents/DreamCatcher/docs/plans/HOW-IT-SHOULD-WORK.md` §6 | Import → Analyze CTA; review/apply |

---

## 3. Intended behavior (contract)

### 3.1 Trust loop
From HOW-IT-SHOULD-WORK:

- Analyze is **propose → review → apply** for Bible / Canvas / Draft / World Map.  
- **Never auto-apply** after import.  
- Post-import toast: open panel `scope: project` (optional depth deep).  
- Apply only checked rows.  
- Manuscript never rewritten by Analyze.

### 3.2 Pipeline (architecture + how-it-works)

| Step | Spec |
|------|------|
| Collect | HTML stripped; selection / document / documents / project |
| Chunk | quick 1800w/120 overlap; deep 1000w/80; chapter-aligned |
| Pass A | Per chunk JSON → EntityMemory; known entities + digest only (not full Bible prompt) |
| Schema | Full JSON sample on chunk 0 + repair; abbrev later |
| Pass B | styleSample + overview synthesis from memory + style excerpts |
| Pass C | deep + sparse themes/journeys (AI if needed) |
| Hierarchical | Flag logs corpus size; **does not drop chunks** (current architecture) |
| Review | Multi-surface sections, expandable rows |
| Apply | Pure merges; style fill-empty; tones default off |

---

## 4. Implementation walkthrough

### 4.1 Entry points

| Entry | Behavior | Match? |
|-------|----------|--------|
| Toolbar Analyze | `openPanel({ scope: "document" })` | Yes |
| Extra Tools | Inline `AnalyzePanel` / analyzeInMore | Yes |
| Selection menu (sentence+) | `openPanel({ scope: "selection", selectionText })` | Yes |
| Command palette | Opens analyze | Yes (registry) |
| Post-import Homepage toast | `openPanel({ scope: "project", depth: "deep" })` — **does not start AI** | Yes |
| History “Review again” | Opens review if `proposalReady` / pending | Yes |

Offline: panel opens; **Start disabled** via `useCanUseAi()` + amber hint. Correct honesty.

### 4.2 Collect + chunk

`collectSourceText`:

- Strips HTML via `htmlToPlain`.  
- Honors `excludeFromAi` (active doc excluded → no silent fallback chapter — good).  
- Live editor text preferred for active doc when provided.  
- Selection scope uses frozen plain `selectionText` (not live range after menu dismiss).

`chunkCorpus`:

- Chapter-by-chapter; never splices documents.  
- Sentence-preferring split near target.  
- Overlap 120/80.  
- Settings override: `analyzeChunkWords` (200–4000 when set).

`estimateChunkCount` in the panel **ignores overlap**, so preview is a slight **underestimate** of real Pass A calls.

### 4.3 Pass A — extract loop

```271:300:/home/davis/Documents/DreamCatcher/src/domain/analyze/runAnalyzeStory.ts
    // Pass A — always process every chunk (hierarchical no longer drops mid-chapter).
    // Hierarchical flag still logs corpus size heuristics for metrics/debugging.
    ...
      for (const chunk of chunks) {
        ...
        const extracted = await extractChunk(..., i - 1);
```

Per chunk (`extractChunk`):

| Control | Value |
|---------|--------|
| Entity brief budget | 1000 words (600 after chunk index ≥5) |
| Schema | `full` if `chunkIndex === 0`, else `abbrev` |
| Temperature | 0.2 |
| maxTokens | quick 900 / deep 1400 |
| Tool | `callAI({ tool: "analyze" })` |
| On non-text | Memory unchanged; log `non_text` |
| On invalid JSON + non-empty | **One repair** call |
| On empty invalid | **No repair** (skip waste) |
| Merge | Always `parseChunkExtract` then `mergeChunkIntoMemory` (failed parse → empty extract → no delta) |

Seeding: `seedMemoryFromBible` so re-analyze updates rather than inventing parallel entities.

### 4.4 Repair path (token waste focus)

When Pass A returns non-JSON non-empty text:

1. Second `callAI` with **full** `CHUNK_SCHEMA_HINT` (even if first call used abbrev).  
2. Truncated previous reply (1200 chars).  
3. Truncated original user prompt (`user.slice(0, 4000)`).  
4. Same `maxTokens` as extract.

**Waste / risk:**

| Issue | Detail | Severity |
|-------|--------|----------|
| Double full schema on chunk 0 | First call already had full schema; repair re-sends it | medium |
| Full schema on every later-chunk repair | Correct for re-align, but expensive when local models fail often | **high** |
| Original request truncated at 4000 chars | Late chunks include large entity brief + digest + chunk body; **TEXT may be cut**, so repair may not see the full chapter segment | **high** |
| Failed repair still merges empty extract | Silent data loss for that chunk (logged) | medium |
| No repair on Pass B/C | Invalid synth/pack → empty fields silently | medium |
| Repair re-sends full original user (partial) | Can duplicate chunk text tokens already paid once | high cost |

Empty-output skip is a good mitigation. There is **no** backoff / schema-only minimal repair / “return only missing keys” strategy.

### 4.5 Hierarchical flag (docs vs code)

```96:105:/home/davis/Documents/DreamCatcher/src/domain/analyze/chunkText.ts
export function shouldUseHierarchical(
  corpus: SourceCorpus,
  wordThreshold = 40_000,
  chapterThreshold = 25,
): boolean {
  return (
    corpus.totalWords > wordThreshold ||
    corpus.chapters.length > chapterThreshold
  );
}
```

**Current behavior:** flag only affects log string (`hierarchical-full` vs `full`). **All chunks always process.** Tests explicitly assert multi-chunk chapters under hierarchical thresholds are **not** collapsed to first-chunk-only.

**Plan drift:** `docs/plans/analyze-story.md` §5 still says hierarchical = “per-chapter Pass A into memory, then Pass B/C” (implying fewer mid-chapter extracts). Architecture stub and how-it-works already say hierarchical logs only.

**Product implication:** thoroughness > cost. Correct for quality; dangerous for 80k–200k word books on local 7B–14B models (hours + context pressure).

### 4.6 Token cost of all-chunk mode (quantitative sketch)

Constants from types + runtime:

| Depth | Target words | Overlap | maxTokens out | Brief (early / late) |
|-------|--------------|---------|---------------|----------------------|
| quick | 1800 | 120 | 900 | 1000 / 600 |
| deep | 1000 | 80 | 1400 | 1000 / 600 |

**Rough novel (deep, 80 000 words, one continuous stream):**

- Chunks ≈ `80000 / (1000−80)` ≈ **~87** Pass A calls (more with many short chapters).  
- Per Pass A **input** (order of magnitude):  
  - system ~80–120 tokens  
  - entity brief ≤600–1000 words (~800–1300 tok)  
  - digest ≤400 words  
  - schema full (~250–400 tok) once, abbrev (~80–120 tok) thereafter  
  - chunk body ~1000–1800 words  
  - **≈ 2.5k–4.5k input tokens / chunk**  
- Output: up to 900–1400 tokens (often less).  
- **Pass A total ≈ 87 × (~3.5k in + ~0.8k out) ≈ ~370k tokens** before Pass B/C.  
- Plus **1× Pass B** (entity brief + style notes + ≤3×120w excerpts + synth schema, maxTokens 1200).  
- Plus **0–1× Pass C** (deep + canvas + sparse).

**If hierarchical first-chunk-only still existed** for 40 chapters with multi-chunk chapters, Pass A might have been ~40 calls instead of ~87+ — roughly **2× savings** on long chapters. That savings was deliberately removed.

**Quick depth** halves chunk count roughly (`1800` vs `1000`) and lowers maxTokens, but still processes **all** chunks and still requests short travels when worldMap is on.

**Local hybrid default:** every chunk is a sequential Ollama call → wall-clock dominates (minutes → hours). No concurrency. Abort works via History `AbortController`.

Panel preview shows `~N chunk(s)` so user has *some* warning, but **no time/token estimate** or “this may take 40+ model calls” hard stop.

### 4.7 Pass B — style & overview

Runs if `surfaces.bible || surfaces.style`.

- Excerpts: first / mid / last chapter openings × 120 words.  
- Does **not** paste full chapters (good).  
- `surfaces.style` controls whether prompt asks for styleSample.  
- **No JSON repair.**  
- Temp 0.3, maxTokens 1200.  
- Result stored as `memory.synthesis` wholesale (`applySynthesisToMemory`).

### 4.8 Pass C — packaging

Condition:

```
depth === "deep" && surfaces.canvas
  && (themes < 2 || (worldMap && no packaging journeys && journeyStops < 2))
```

| Gap | Detail | Severity |
|-----|--------|----------|
| Pass C gated on **canvas** | World Map journeys sparse with canvas **off** never get AI packing | medium |
| Deterministic fallback | Journey from `journeyStops` if ≥2 still works in `buildProposalFromMemory` without Pass C | partial mitigation |
| Themes for canvas | If Pass A already has ≥2 themes, Pass C skipped (good) | — |
| No repair | Same as Pass B | medium |

Original plan preferred deterministic packaging; AI only when sparse — **matches**.

### 4.9 Proposal build

`buildProposalFromMemory` is pure and thorough.

**Strengths:**

- Style / genre / subgenre: **fill-empty only** at proposal time (rows omitted if existing non-empty).  
- Characters/locations/beats/scenes: skip pure no-ops when deltas empty.  
- Tones: default `selected: false`.  
- Quick worldMap: **does** propose map edges from travels (product choice; diverges from early plan “map sync only”).  
- Deep: themes, notes, image prompts, journeys.  
- `uniquifyProposalIds` suffixes `#index` (React key safety).  

**Weaknesses / noise:**

| Issue | Severity |
|-------|----------|
| Character rows always add `"relationships"` bit if **any** relationships exist, even if already in Bible → perpetual “update” on re-analyze | medium |
| Canvas cards always proposed as `create` without checking existing cards (merge dedupes later; review lists noise) | medium |
| Draft scenes always listed; existing draft scene deltas not filtered using `input.draftScenes` beyond merge-time fill-empty | medium |
| Map edges always listed; no check against existing map edges | low–medium |
| `fillOrAppend` / `textContains` substring semantics: reworded synopsis may re-append similar content | medium |
| Payload in review is good; no before/after Bible field diff | low |

### 4.10 Review UI

`AnalyzeReviewModal`:

- Host pattern avoids React #185 (closed path does not subscribe to large proposal).  
- Sections with counts; expand payload; Select all / Clear / **Select creates only**.  
- Apply toast opens Bible; auto-opens Canvas/Draft/Map panels if rows applied.  
- Map tab copy documents quick edges vs deep journeys.

Gaps:

- No global “Select all” / “Deselect updates”.  
- No estimated risk badges (e.g. auto-add locations).  
- Apply has **no undo snapshot**.  
- Closing review re-stashes proposal (good); Apply clears pending.

### 4.11 Apply path

`applySelectedProposal`:

1. `mergeBibleProposal` → `bibleStore.setData`  
2. `mergeCanvasProposal` → `setCards`  
3. `mergeDraftProposal` → `replaceDraftScenes` + extras **only if** draft rows selected  
4. World map: `ensureProject` → `syncFromBible` → `mergeWorldMapProposalDetailed` → may **inject Bible locations** for missing edge endpoints → re-sync → `setMap`  
5. Tones: union into `writeSettings.selectedTones`  

**Manuscript:** never touched. **Chat/plugins/images pixels:** never touched.

`mapSkipped` post-check is mostly **vestigial** after auto-placeholder locations; nearly always 0 unless empty names / self-loop.

---

## 5. Merge non-destructive guarantees (deep audit)

### 5.1 Bible — `mergeBibleProposal`

| Field | Rule in code | Overwrite risk |
|-------|--------------|----------------|
| styleSample | Fill if empty only | **None** if non-empty |
| genre / subgenre | Fill if empty only | **None** |
| braindump / synopsis | `fillOrAppend` | Append only (growth) |
| magicRules / timeline | `fillOrAppend` | Append only |
| keyDetails | Skip if name-equal or contained | Append line |
| character personality/appearance | `fillOrAppend` | Append only |
| character species | Fill empty only | None |
| character role | Limited upgrades (empty/Other); no demotion of Main | Low |
| humanoidForm | Set only on **create** | None on update |
| aliases | Union | None |
| relationships | Add links + append notes | None delete |
| protected flag | Preserved (create uses `protected: false`; update keeps existing) | **Does not block field appends** |
| locations notes | `fillOrAppend` | Append |
| beats summary | `fillOrAppend` | Append |
| scenes pov/tense/location/beat | **Empty-fill only** | None |
| Deletes | **Never** | — |
| Clone | `structuredClone` input | Good |

**Protected characters:** test “respects protected” only asserts flag remains true and personality still **appends**. There is **no** “skip updates if protected” policy. Spec said “protected never deleted” — met. Stronger “protected freezes fields” is **not** implemented.

**HOW-IT-SHOULD-WORK** “skip non-empty unless overwrite enabled per row”:  
- Scalar style/genre: yes.  
- Long text: append without opt-in overwrite control.  
- No per-row overwrite UI. Partial match.

### 5.2 Canvas — `mergeCanvasProposal`

- Match by `(kind, title)` via `matchName`.  
- Body `fillOrAppend`; never delete.  
- New cards laid out in kind columns.  
- **Non-destructive: yes.**

### 5.3 Draft — `mergeDraftProposal`

- Empty scenes → replace from proposal (fill empty draft).  
- Existing scenes → empty-fill fields; append new titles.  
- Extras `fillOrAppend`.  
- Does not touch `proseMode`.  
- **Non-destructive for filled scene fields: yes.**  
- Empty draft **replace** is intentional and correct.

### 5.4 World Map — `mergeWorldMapProposalDetailed`

- Sync Bible locations → nodes first.  
- Missing edge endpoints → **auto-create** Bible locations `(auto-added from Analyze map edge)`.  
- Edge dedupe undirected same kind; fill empty label.  
- Journeys merge by title; append stop ids.  
- Does not wipe unrelated journeys / background / viewport.  
- **Non-destructive for existing map content: yes.**  
- **Side effect:** applying only map edges can mutate **Bible locations** without a corresponding selected location row — trust/clarity issue (**medium**).

### 5.5 Style fill-empty (end-to-end)

| Layer | Enforcement |
|-------|-------------|
| Pass B prompt | Can request styleSample when style surface on |
| Proposal | `overviewRow` returns null if existing styleSample non-empty |
| Merge | `applyOverviewField` no-ops if non-empty |
| Tests | merge + proposal tests cover |

**Verdict: solid dual gate.** Writer can still uncheck the row. Cannot force overwrite via Analyze (must clear Bible field first) — intentional.

---

## 6. World Map from Analyze (focused)

### Flow

1. Pass A extracts `geography.travels` / `journeyStops` (prompt focus depends on depth + worldMap surface).  
2. Pass C may pack journeys when deep + canvas + sparse.  
3. Proposal:  
   - quick/deep: `mapEdge` rows from `memory.travels`  
   - deep only: `mapJourney` from packaging journeys or ≥2 journeyStops  
4. Apply: sync locations → merge edges/journeys → auto placeholder locations.

### Strengths

- Quick path now proposes **connected** travel edges (product improvement over “sync only”).  
- Name-based resolution + fuzzy match.  
- Review UI explains quick vs deep.  
- Auto placeholders prevent silent edge drop.

### Gaps

| Gap | Severity |
|-----|----------|
| Auto Bible locations without explicit location proposal row | medium |
| Pass C not run if canvas off | medium for journey-heavy books |
| No dedupe of journeyStops during Pass A accumulation (list grows) | low |
| Travel dup check requires same `kind` — opposite direction with different kind can duplicate | low |
| `mapSkipped` toast almost never fires after auto-locs | low (metrics lie) |
| No layout “nice” placement beyond syncLocationsOntoMap | low |

---

## 7. Store / UX reliability

### analyzeStore phases

`idle → running → review → applying → idle`

**React #185 mitigations (WebKitGTK):**

1. Completion stashes proposal in `pendingProposal` (not Zustand).  
2. Closes Analyze popover before hydrate.  
3. Double `requestAnimationFrame` before `finishCard` + toast.  
4. Modal host: `if (!reviewOpen) return null` so closed modal does not subscribe to proposal.

This is **battle-hardened** and well-commented; treat as load-bearing.

### Cancel

- Panel Cancel → `history.cancelActive()` aborts controller set in `runAnalyzeStory`.  
- Fail card + log on abort.  
- Clears pending proposal.

### Persistence of proposal

- sessionStorage key `dreamcatcher.analyze.pending.{projectId}`.  
- Survives reload mid-review; cleared on Apply/Reset/new Start.  
- Quota failure → memory only (caught).

### History

- One card `tool: "analyze"`.  
- Label streams progress.  
- Content finished after settle with summary + log path.  
- **Review again** disabled if proposal discarded (e.g. Apply or new run). Correct.

---

## 8. Prompt / routing notes

| Item | Status |
|------|--------|
| `tool: "analyze"` hybrid default **local** | Yes (`DEFAULT_HYBRID_TOOL_SOURCE`) |
| Does **not** use `runGeneration` / full `formatBibleForPrompt` | Yes — entity brief only |
| Schema waste fix (full once / abbrev later) | **Implemented** (`schemaDetail`) |
| Surface-aware Pass A focus strings | Yes |
| Quick path discourages inventing geography | Yes; still allows short travels if worldMap on |

---

## 9. Testing coverage

Solid unit coverage:

- Pure helpers (chunk, html, names, parse, memory, prompts, merges, proposal, pending, runAnalyzeStory with mocked `callAI`)  
- Hierarchical all-chunk assertion  
- Repair retry assertion  
- Modal / storm tests for React completion path  

Gaps:

- No integration test for apply → four stores + auto locations  
- No golden-file token/prompt size budget tests  
- No test that Pass C skips when canvas false  
- No test that protected blocks field mutation (because it doesn’t)  
- Repair truncation of original user not tested  

---

## 10. Findings (prioritized)

### Critical
*None found.* No silent manuscript mutation; no auto-apply after import; no delete of existing Bible/Canvas/Map entities on apply.

### High

1. **All-chunk Pass A cost on novels**  
   - Every chunk always runs; hierarchical no longer saves tokens.  
   - Deep 80k-word project ≈ **tens of sequential local calls / ~hundreds of k tokens**.  
   - Panel estimates chunks but not wall-clock or cost.  
   - **Fix directions:** restore optional hierarchical sampling; progressive “stop early when memory stable”; parallel batches with care; hard warn >N chunks; adaptive chunk size.

2. **Repair waste + truncated repair context**  
   - Re-sends full schema + up to 4k of original user + prior reply.  
   - `user.slice(0, 4000)` can **drop the chunk TEXT** when briefs are large (late chunks).  
   - **Fix directions:** repair with schema + **chunk text only** + short error; or re-issue full `buildPassAPrompt` without truncating TEXT; count repair failures in summary toast.

3. **Pass B/C silent parse failure**  
   - No repair; style/overview may be empty after expensive Pass A.  
   - **Fix:** one repair like Pass A; surface in summary (“Pass B failed — style empty”).

### Medium

4. **World Map apply mutates Bible locations** without a selected location row (auto-placeholders).  
5. **Pass C gated on canvas** — journeys under-served when only worldMap on.  
6. **Re-analyze proposal noise** — relationships bit, canvas/draft/map rows always reappear.  
7. **Append growth** on synopsis/braindump/personality via reworded extracts (`textContains` miss).  
8. **No undo** after Apply selected.  
9. **Docs drift** in `docs/plans/analyze-story.md` hierarchical section vs code.  
10. **Protected** does not freeze fields — only preserves flag and never deletes.  
11. **estimateChunkCount** ignores overlap (optimistic UI).  
12. **Depth switch resets surfaces** to defaults (user toggles lost).

### Low

13. Overview tab always visible even at count 0.  
14. Image prompts never generate pixels (by design; cards only).  
15. Tones apply is global write settings (documented; default off — good).  
16. `mapSkipped` metric nearly dead after auto-locs.  
17. journeyStops not deduped in memory.  
18. Character role upgrade rules are ad hoc (Other→payload only when matched).  

### Questions (product)

| ID | Question |
|----|----------|
| Q1 | Should hierarchical large books sample first chunk per chapter again, or keep full fidelity always? |
| Q2 | Should applying map edges auto-add Bible locations, or require selected location rows / confirm? |
| Q3 | Should protected characters refuse personality/appearance/relationship appends? |
| Q4 | Should re-analyze default-uncheck “update” rows and only preselect creates? |
| Q5 | Is quick-depth world map travel edges desired permanently (vs plan’s sync-only)? Current code + tests say **yes**. |

---

## 11. Compliance checklist vs HOW-IT-SHOULD-WORK / architecture

| Requirement | Result |
|-------------|--------|
| Propose → review → apply | **Pass** |
| Never auto-run AI after import | **Pass** (toast opens panel only) |
| Never auto-apply | **Pass** |
| Manuscript sacred | **Pass** |
| Per-row toggles | **Pass** |
| Style fill-empty / no silent overwrite | **Pass** |
| Offline honest | **Pass** (Start gated) |
| Hybrid analyze local default | **Pass** |
| Chunked sequential + entity memory | **Pass** |
| Schema full on chunk 0 only | **Pass** |
| Hierarchical as optimizer | **Fail / intentionally retired** (log-only) |
| Skip non-empty unless overwrite row | **Partial** (style/genre yes; append fields grow) |
| World map edges/journeys | **Pass** (with auto-locs) |
| History progress + cancel | **Pass** |
| Diagnostics log without full prompts | **Pass** |

---

## 12. Suggested fix order (for later waves — not implemented here)

1. **Repair rewrite:** always include full `chunk.text` + abbrev/full schema; drop redundant 4k user dump.  
2. **Pass B/C one-shot repair + user-visible fail counts.**  
3. **Chunk budget UX:** warn when `chunks > 20`; optional “sample mode” (first chunk per chapter) for huge projects.  
4. **Proposal de-noise:** relationship deltas only if new targets/notes; canvas/draft/map skip existing matches.  
5. **Map apply clarity:** create explicit synthetic location proposal rows or confirm dialog for auto-adds.  
6. **Pass C trigger:** `deep && (canvas || worldMap)` with sparse checks.  
7. **Align plan doc** hierarchical wording with architecture.  
8. **Optional:** undo snapshot of bible/canvas/draft/map before apply.

---

## 13. Appendix A — Call graph

```
AnalyzePanel.start / ExtraTools
  → analyzeStore.start(liveEditorText)
      → runAnalyzeStory
          → collectSourceText
          → chunkCorpus
          → seedMemoryFromBible
          → for chunk: extractChunk
                → buildPassAPrompt (full|abbrev)
                → callAI(analyze)
                → [repair callAI]
                → parseChunkExtract → mergeChunkIntoMemory
          → [Pass B] buildPassBPrompt → callAI → applySynthesisToMemory
          → [Pass C] buildPassCPrompt → callAI → applyPackagingToMemory
          → buildProposalFromMemory
      → setPendingProposal + phase review + toast Review
AnalyzeReviewModal.apply
  → analyzeStore.apply
      → applySelectedProposal
          → mergeBibleProposal → bibleStore.setData
          → mergeCanvasProposal → canvasStore.setCards
          → mergeDraftProposal → draftStore…
          → mergeWorldMapProposalDetailed → (+ maybe bible locs) → worldMapStore.setMap
          → writeSettings.toggleTone
```

## 14. Appendix B — Surfaces × depth matrix (as implemented)

| Surface | Quick | Deep |
|---------|-------|------|
| Bible entities/overview | Yes (shorter focus) | Yes + richer fields |
| styleSample (Pass B) | Yes if style on | Yes |
| Canvas character/beat cards | Yes | Yes |
| Canvas theme/note/image | No | Yes |
| Draft scenes | Yes | Yes |
| Draft extra instructions | From Pass B if present | Same |
| Map edges from travels | **Yes** | Yes |
| Map journeys | No (proposal) | Yes |
| Pass C AI pack | No | Yes if canvas + sparse |
| Tones | From Pass B, default unchecked | Same |

## 15. Appendix C — Severity rubric (this workspace)

| Level | Meaning |
|-------|---------|
| critical | Data loss, silent manuscript corruption, broken trust model |
| high | Wrong apply, major token waste, broken primary path |
| medium | Incomplete feature, UX confusion, secondary bugs |
| low | Polish, docs drift, minor inefficiency |
| question | Product decision needed |

---

*Audit only. No code changes. Written for Wave 1 deep-review; feed into design/MASTER-REPORT later.*
