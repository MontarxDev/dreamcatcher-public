---
name: Analyze Story Bible
overview: Multi-surface Analyze Story pipeline that chunk-processes manuscript text, extracts structured proposals for Story Bible (including writing style), Canvas, Draft, and World Map, then applies user-selected non-destructive merges via a per-entity review modal.
todos:
  - id: as-0
    content: "AS-0: Write docs/plans/analyze-story.md + architecture stub; TRACKER/GOAL hooks"
    status: pending
  - id: as-1
    content: "AS-1: Pure helpers — chunk, parse, entity memory, name match (Vitest)"
    status: pending
  - id: as-2
    content: "AS-2: Pure multi-surface merges — Bible/style, Canvas, Draft, World Map (Vitest)"
    status: pending
  - id: as-3
    content: "AS-3: AI pipeline — runAnalyzeStory, synthesis passes, analyzeStore, History/abort"
    status: pending
  - id: as-4
    content: "AS-4: UI — AnalyzePanel, multi-surface ReviewModal, entry points, import toast CTA"
    status: pending
  - id: as-5
    content: "AS-5: Polish, Settings knobs, docs, test/build/tauri:build → AppImage/"
    status: pending
isProject: false
---

# Analyze Story / Auto-fill Project Surfaces

> **Product decisions locked:**
> - Review UI = **per-entity (and per-surface-row) toggles** then Apply selected
> - Post-import = success toast with **“Analyze Story”** action (opens panel, scope=`project`; never auto-runs AI)
>
> **Doc home after approval:** [`docs/plans/analyze-story.md`](docs/plans/analyze-story.md) + [`docs/architecture/analyze_story.md`](docs/architecture/analyze_story.md); wire `/goal` into [`docs/GOAL.md`](docs/GOAL.md) / [`docs/TRACKER.md`](docs/TRACKER.md).

## 1. Product goal

Turn imported or written story text into a **reviewable proposal** that can fill every structured creative surface DreamCatcher already has:

| Surface | Store / persistence | What Analyze fills |
|--------|---------------------|--------------------|
| **Story Bible** | SQLite `story_bibles` via [`bibleStore`](src/stores/bibleStore.ts) | overview (braindump, genre, subgenre, **styleSample**), characters (+ relationships), locations, magic/timeline, synopsis, beats, scenes, keyDetails, custom roles |
| **Canvas** | localStorage `dreamcatcher.canvas` via [`canvasStore`](src/stores/canvasStore.ts) | cards: character / beat / theme / note / image-prompt |
| **Draft** | localStorage `dreamcatcher.draft` via [`draftStore`](src/stores/draftStore.ts) | scene list + `extraInstructions` (tone/pacing notes) |
| **World Map** | localStorage `dreamcatcher.worldmap` via [`worldMapStore`](src/stores/worldMapStore.ts) | sync Bible locations → nodes; travel **edges**; story **journeys** |
| **History** | session + project zip | one progress/audit card for the run (not a fill target) |

**Not filled (v1 non-goals):** chat threads, plugin prompt templates, portrait/image **pixels**, write/rewrite global UI prefs as hard overwrites, Recycling Bin restores, document body rewriting.

---

## 2. Approaches considered (chosen)

1. **One-shot full manuscript** — Rejected (context blow-up on novels / local models).
2. **Map-reduce summaries only** — Rejected as sole path (weak relationships / style).
3. **Sequential chunk extract + running entity memory + dedicated synthesis passes** — **Chosen.**
   - Pass A: per-chunk entity / plot / geography extract
   - Pass B: style + overview synthesis (samples + memory)
   - Pass C (optional, deep + large books): canvas/theme + journey synthesis from compact memory
   - Hierarchical mode when huge: chapter-level extracts first, then Pass B/C

---

## 3. End-to-end data flow

```mermaid
flowchart TD
  entry[Entry points] --> panel[AnalyzePanel]
  panel --> collect[collectSourceText]
  collect --> chunk[chunkText]
  chunk --> passA[Pass A: chunk extract loop]
  passA --> mem[EntityMemory]
  mem --> passA
  passA --> passB[Pass B: style and overview synthesis]
  passA --> passC[Pass C: canvas themes and journeys]
  passB --> proposal[ProjectAnalyzeProposal]
  passC --> proposal
  proposal --> review[AnalyzeReviewModal]
  review --> apply[applySelectedProposal]
  apply --> bible[bibleStore]
  apply --> canvas[canvasStore]
  apply --> draft[draftStore]
  apply --> wmap[worldMapStore]
  passA --> hist[History card]
```

**AI calling pattern:** Orchestrator uses [`callAI`](src/ai/router.ts) with `tool: "analyze"` — **not** [`runGeneration`](src/domain/history/runGeneration.ts) Bible prepend. Compact **Known entities** brief only. Shared `AbortController` on [`historyStore`](src/stores/historyStore.ts).

---

## 4. Source scope and depth

### 4.1 Scopes (`AnalyzeScope`)

- `selection` — editor selection (SelectionMenu)
- `document` — active chapter (`DocumentNode.body`; prefer live TipTap plain text if same doc)
- `documents` — user-picked chapter ids
- `project` — all non-deleted `kind === "document"` nodes via [`projectsApi.listDocuments`](src/domain/projects/api.ts) / [`projectStore.documents`](src/stores/projectStore.ts)

### 4.2 Depth (`AnalyzeDepth`)

**Quick** (import-friendly, fewer tokens):

- Bible: names/roles/species, short personality, location names, genre/subgenre, short synopsis, light styleSample
- Canvas: character + beat cards only (derived)
- Draft: scenes from chapter titles / major beats if draft empty
- World Map: `syncLocationsOntoMap` only (no AI edges/journeys)
- Larger chunks (~1800 words), lower `maxTokens`

**Deep** (full glean):

- Full Bible fields + relationships + scenes + magic/timeline + keyDetails + rich styleSample
- Canvas: character, beat, theme, note, image-prompt cards
- Draft: scenes + `extraInstructions`
- World Map: edges + journeys by location **name**
- Smaller chunks (~1000 words), Pass C enabled

### 4.3 Surface toggles (panel)

Before Start, checkboxes (all on by default in deep; quick can default Canvas/Draft/Map on but Map edges off):

- Story Bible
- Writing style (subset of Bible overview — still one apply path)
- Canvas
- Draft
- World Map

Unchecked surfaces are omitted from prompts where possible and hidden in review.

---

## 5. Chunking and token budget

Pure helpers under [`src/domain/analyze/`](src/domain/analyze/).

| Concept | Rule |
|--------|------|
| Plain text | Strip HTML like [`countWords`](src/lib/wordCount.ts); keep paragraph breaks |
| Style samples | Separately collect up to **3 excerpts** × ~120 words (opening of first/mid/last chapter in scope) for Pass B — not full chapters |
| Chunk size | quick ~1800 words; deep ~1000; override `settings.analyzeChunkWords` |
| Boundaries | `\n\n` → sentence end → hard cut |
| Overlap | ~120 (quick) / ~80 (deep) words |
| Chapter-aware | Never splice two documents into one chunk |
| Hierarchical | If `totalWords > 40_000` OR `chapterCount > 25`: per-chapter Pass A into memory, then Pass B/C on memory only |

**Per-call budget (approx):**

- Schema/system: fixed small
- Known entities: cap ~800–1200 words
- Prior digest: ~400 words
- Chunk or sample body: remainder
- Never send full Bible JSON / full `formatBibleForPrompt`

---

## 6. Extraction schemas

### 6.1 Pass A — per-chunk extract (`ChunkExtract`)

```json
{
  "characters": [{
    "name": "string",
    "aliases": ["string"],
    "role": "Protagonist|Antagonist|Love Interest|Mentor|Sidekick|Supporting|Other|custom",
    "species": "string",
    "humanoidForm": null,
    "personality": "string",
    "appearance": "string",
    "relationships": [{ "targetName": "string", "note": "string" }]
  }],
  "locations": [{ "name": "string", "notes": "string" }],
  "beats": [{ "title": "string", "summary": "string" }],
  "scenes": [{
    "title": "string",
    "pov": "string",
    "tense": "string",
    "location": "string",
    "beat": "string"
  }],
  "overviewHints": {
    "genre": "string",
    "subgenre": "string",
    "synopsisBeat": "string",
    "braindumpBeat": "string",
    "keyDetails": ["string"]
  },
  "worldHints": {
    "magicRulesHint": "string",
    "timelineHint": "string"
  },
  "geography": {
    "travels": [{
      "fromName": "string",
      "toName": "string",
      "kind": "road|sea|portal|other",
      "label": "string"
    }],
    "journeyStops": [{ "locationName": "string", "note": "string" }]
  },
  "themes": ["string"],
  "imagePrompts": [{ "title": "string", "prompt": "string" }],
  "styleNotes": ["string"],
  "chunkSummary": "string"
}
```

Notes:

- Relationships / travels / journeys use **names**, never ids
- `humanoidForm`: `true` / `false` / `null` (null = leave existing / default false on create)
- `styleNotes`: short observations (“short clauses”, “wry dialogue”) — Pass B synthesizes `styleSample`
- `geography` ignored in quick depth (still may parse for future)

### 6.2 Pass B — style + overview synthesis (`SynthesisExtract`)

Input: EntityMemory snapshot + style excerpts + aggregated `styleNotes` / synopsis beats.

```json
{
  "styleSample": "string",
  "genre": "string",
  "subgenre": "string",
  "synopsis": "string",
  "braindump": "string",
  "keyDetails": ["string"],
  "magicRules": "string",
  "timeline": "string",
  "draftExtraInstructions": "string",
  "suggestedTones": ["string"]
}
```

- `styleSample`: 1–3 short paragraphs **describing** voice (and optionally 1–2 brief illustrative quotes if evidenced). Maps to `overview.styleSample` → prompt line `You are writing in the style of: …` in [`formatBibleForPrompt`](src/domain/prompt/formatBibleForPrompt.ts)
- `suggestedTones`: must be subset of [`TONE_TAGS`](src/stores/writeSettings.ts) when possible; **review-only suggestion** — applying tones is opt-in in review (global write settings; default off)
- `draftExtraInstructions`: pacing/POV/tense guidance for Draft settings

### 6.3 Pass C — canvas + journey packing (`PackagingExtract`) — deep only

Can also be **deterministic** (preferred when possible) from EntityMemory without AI:

- Character cards ← characters
- Beat cards ← beats
- Theme cards ← themes
- Note cards ← synopsis / open questions
- Image cards ← imagePrompts (title + body=prompt; no pixels)

AI Pass C only when themes/journeys sparse after Pass A:

```json
{
  "themes": ["string"],
  "canvasNotes": [{ "title": "string", "body": "string" }],
  "journeys": [{
    "title": "string",
    "stops": [{ "locationName": "string", "note": "string" }]
  }]
}
```

### 6.4 Unified proposal (`ProjectAnalyzeProposal`)

Built by folding Pass A memory + Pass B + Pass C into reviewable rows:

```ts
type ProposalRowKind =
  | "character" | "location" | "beat" | "scene"
  | "overviewField" | "worldField" | "keyDetail"
  | "canvasCard" | "draftScene" | "draftExtra"
  | "mapEdge" | "mapJourney" | "toneSuggestion";

type ProposalRow = {
  proposalId: string;
  kind: ProposalRowKind;
  title: string;          // display
  summary: string;        // one-line diff
  action: "create" | "update" | "append";
  selected: boolean;      // default true (tones default false)
  payload: unknown;       // typed per kind
};
```

---

## 7. Merge rules (pure, tested, non-destructive)

All merges clone; never mutate inputs. Shared [`normalizeName`](src/domain/analyze/normalizeName.ts) + fuzzy ≥ 0.92.

### 7.1 Story Bible — `mergeBibleProposal`

Same as prior plan, plus:

| Field | Rule |
|------|------|
| `styleSample` | Fill if empty; else **do not overwrite** (user can uncheck or clear Bible manually). Deep may offer “append style notes” only if proposal marked append and existing empty-ish |
| `braindump` | Fill if empty; else append `\n\n` if new not contained |
| `genre` / `subgenre` | Fill if empty only |
| Characters / locations / beats / scenes / relationships | Empty-fill + append; name/alias/fuzzy match; protected never deleted; trash ignored |
| `magicRules` / `timeline` / `synopsis` / `keyDetails` | Empty-fill or append-if-new |
| Custom roles | Via [`characterRoles`](src/domain/bible/characterRoles.ts) helpers |

### 7.2 Canvas — `mergeCanvasProposal`

- Match existing cards by `(kind, normalizeName(title))`
- Create missing cards; update empty `body` or append if not contained
- Layout: place new cards in a grid (e.g. characters column x=40, beats x=280, themes x=520, notes/images x=760; y stacked +100) — mirror spirit of Bible→Canvas seed in [`BibleModal.onGenerateOutline`](src/components/bible/BibleModal.tsx)
- Never delete existing cards
- Image kind: store prompt text in `body` only

### 7.3 Draft — `mergeDraftProposal`

- If draft has **zero** scenes → `quickStartFromBible`-style replace from proposal scenes (new UUIDs)
- If draft has scenes → fuzzy title match; fill empty pov/tense/location/beat; append new unmatched scenes at end
- `extraInstructions`: fill if empty; else append if not contained
- Never change `proseMode`

### 7.4 World Map — `mergeWorldMapProposal`

Order on apply:

1. Bible locations already applied
2. [`syncLocationsOntoMap`](src/domain/worldmap/layout.ts)(map, locations)
3. Edges: resolve `fromName`/`toName` → location ids; skip if either missing; dedupe undirected/directed pairs with same kind; set label if empty
4. Journeys: resolve stop names → ids; skip unknown stops; match existing journey by title or create; do not wipe unrelated journeys
5. Never touch `backgroundImageId` / viewport unless empty defaults

### 7.5 Tones (optional)

If user selects tone rows: merge into `writeSettings.selectedTones` (union, not replace). Default **unchecked** because tones are global, not per-project.

---

## 8. Entity memory

`EntityMemory` accumulates across Pass A:

- Characters (name, aliases, role, one-line personality/appearance, relationship stubs)
- Locations (name, notes digest)
- Beats / scenes titles
- Themes, travels, journey stop sequences
- Rolling `digest` from `chunkSummary` (truncated)
- Style note bag

`formatEntityBrief(memory, budgetWords)` for prompts. Seed initial memory from **existing** Bible names/roles/locations (compact) so Analyze updates rather than duplicating.

---

## 9. UX detail

### 9.1 Entry points

- Toolbar **Analyze** → `setOpenTool("analyze")` ([`ToolBar.tsx`](src/components/shell/ToolBar.tsx))
- Ctrl+K “Analyze Story…” ([`CommandPalette.tsx`](src/components/shell/CommandPalette.tsx))
- SelectionMenu sentence+ “Analyze selection” ([`SelectionMenu.tsx`](src/components/selection/SelectionMenu.tsx))
- Extra Tools “Analyze this chapter” ([`ExtraTools.tsx`](src/components/tools/extra/ExtraTools.tsx))
- Post-import toast action → open panel `scope: project` (extend [`toastStore`](src/stores/toastStore.ts) with optional `{ label, onClick }`, longer TTL)

### 9.2 AnalyzePanel

- Scope + chapter multi-select
- Depth quick/deep
- Surface checkboxes (Bible, Style, Canvas, Draft, World Map)
- Estimated chunks / word count preview (from `collectSourceText` + `chunkText`, no AI)
- Start / Cancel + progress (`Pass A 3/40 · Ch. 12`, then `Pass B`, `Pass C`)

### 9.3 AnalyzeReviewModal (multi-surface)

Tabbed or accordion sections:

1. Overview & style (genre, subgenre, synopsis, braindump, styleSample, keyDetails)
2. Characters (+ relationship lines under each)
3. Locations & world (magic, timeline)
4. Plot (beats, scenes)
5. Canvas cards
6. Draft (scenes + extraInstructions)
7. World Map (edges, journeys) + note “locations sync from Bible”
8. Optional: Suggested Write tones (off by default)

Each row: checkbox, title, summary diff (`new` / `update: appearance += …`).  
Footer: Select all in tab / Apply selected / Cancel.

After apply: toast “Applied N Bible, M canvas, …” with optional Open Bible / Open Canvas / Open Draft / Open World Map actions.

### 9.4 History

One card `tool: "analyze"`; label streams progress; complete content = human summary of proposal counts; “Review again” if proposal retained in `analyzeStore`.

### 9.5 Hybrid routing

Add `"analyze"` to [`HYBRID_ROUTABLE_TOOLS`](src/ai/types.ts); default **local**.

---

## 10. Example prompts (abbreviated)

**Pass A system:** Extract structured story facts from THIS chunk only. Output JSON matching the schema. Use Known entities to resolve aliases. Do not invent ids. Geography only when travel is explicit. Leave unknowns as `""` or `[]`.

**Pass B system:** You are synthesizing a Story Bible overview and writing-style guide from notes + short excerpts. `styleSample` must describe voice useful for continuing the story (diction, rhythm, POV, tense habits). Do not paste entire chapters. JSON only.

**Pass C system (if used):** Pack themes and travel journeys from the entity list. Prefer fewer high-confidence themes. JSON only.

---

## 11. File paths

### Create

- [`src/domain/analyze/types.ts`](src/domain/analyze/types.ts) — scopes, depths, extract + proposal types
- [`src/domain/analyze/htmlToPlain.ts`](src/domain/analyze/htmlToPlain.ts) + `.test.ts`
- [`src/domain/analyze/chunkText.ts`](src/domain/analyze/chunkText.ts) + `.test.ts`
- [`src/domain/analyze/normalizeName.ts`](src/domain/analyze/normalizeName.ts) + `.test.ts`
- [`src/domain/analyze/entityMemory.ts`](src/domain/analyze/entityMemory.ts) + `.test.ts`
- [`src/domain/analyze/parseExtractJson.ts`](src/domain/analyze/parseExtractJson.ts) + `.test.ts`
- [`src/domain/analyze/buildAnalyzePrompt.ts`](src/domain/analyze/buildAnalyzePrompt.ts) + `.test.ts`
- [`src/domain/analyze/collectSourceText.ts`](src/domain/analyze/collectSourceText.ts) + `.test.ts`
- [`src/domain/analyze/collectStyleExcerpts.ts`](src/domain/analyze/collectStyleExcerpts.ts) + `.test.ts`
- [`src/domain/analyze/mergeBibleProposal.ts`](src/domain/analyze/mergeBibleProposal.ts) + `.test.ts`
- [`src/domain/analyze/mergeCanvasProposal.ts`](src/domain/analyze/mergeCanvasProposal.ts) + `.test.ts`
- [`src/domain/analyze/mergeDraftProposal.ts`](src/domain/analyze/mergeDraftProposal.ts) + `.test.ts`
- [`src/domain/analyze/mergeWorldMapProposal.ts`](src/domain/analyze/mergeWorldMapProposal.ts) + `.test.ts`
- [`src/domain/analyze/buildProposalFromMemory.ts`](src/domain/analyze/buildProposalFromMemory.ts) + `.test.ts`
- [`src/domain/analyze/applySelectedProposal.ts`](src/domain/analyze/applySelectedProposal.ts) — store wiring wrapper
- [`src/domain/analyze/runAnalyzeStory.ts`](src/domain/analyze/runAnalyzeStory.ts)
- [`src/stores/analyzeStore.ts`](src/stores/analyzeStore.ts)
- [`src/components/analyze/AnalyzePanel.tsx`](src/components/analyze/AnalyzePanel.tsx)
- [`src/components/analyze/AnalyzeReviewModal.tsx`](src/components/analyze/AnalyzeReviewModal.tsx)
- [`docs/plans/analyze-story.md`](docs/plans/analyze-story.md)
- [`docs/architecture/analyze_story.md`](docs/architecture/analyze_story.md)

### Modify

- [`src/ai/types.ts`](src/ai/types.ts) — hybrid `analyze`
- [`src/stores/toastStore.ts`](src/stores/toastStore.ts) + toast UI — action CTA
- [`src/components/shell/ToolBar.tsx`](src/components/shell/ToolBar.tsx)
- [`src/components/shell/CommandPalette.tsx`](src/components/shell/CommandPalette.tsx)
- [`src/components/selection/SelectionMenu.tsx`](src/components/selection/SelectionMenu.tsx)
- [`src/components/tools/extra/ExtraTools.tsx`](src/components/tools/extra/ExtraTools.tsx)
- [`src/components/homepage/Homepage.tsx`](src/components/homepage/Homepage.tsx) (+ Settings import path if shared)
- [`src/components/sidebar-right/HistoryCardView.tsx`](src/components/sidebar-right/HistoryCardView.tsx)
- [`src/stores/settingsStore.ts`](src/stores/settingsStore.ts) — chunk size / default depth / default surfaces
- [`src/domain/export/exportImport.ts`](src/domain/export/exportImport.ts) — only if import success centralized here
- [`docs/GOAL.md`](docs/GOAL.md), [`docs/TRACKER.md`](docs/TRACKER.md), README brief mention

### Reuse

- Bible types/helpers, `relationshipLinks`, `syncLocationsOntoMap`, `canvasStore.addCard` / `setCards`, `draftStore.quickStartFromBible`, `callAI`, project documents API

---

## 12. Phased implementation (`/goal` style)

### AS-0 — Spec + hooks

Write in-repo plan + architecture doc; TRACKER section **Analyze Story (AS-0…AS-5)**; GOAL copy-paste prompts. No runtime code.

### AS-1 — Chunking, parse, memory

TDD: `htmlToPlain`, `chunkText`, `normalizeName`, `entityMemory`, `parseExtractJson`, `collectSourceText`, `collectStyleExcerpts`, `buildAnalyzePrompt` (string builders only).

### AS-2 — Multi-surface pure merges

TDD: `mergeBibleProposal` (incl. styleSample), `mergeCanvasProposal`, `mergeDraftProposal`, `mergeWorldMapProposal`, `buildProposalFromMemory`. Fixture novels (short) for fuzzy/alias/protected/empty-fill.

### AS-3 — AI pipeline + store

`runAnalyzeStory` Pass A/B/C + hierarchical thresholds; `analyzeStore` states `idle | running | review | applying`; History + abort; hybrid tool registration; unit-test orchestration with mocked `callAI`.

### AS-4 — UI + entry points

AnalyzePanel, AnalyzeReviewModal (all sections), toolbar / Ctrl+K / SelectionMenu / ExtraTools, toast CTA post-import, apply → four stores, post-apply navigation toasts.

### AS-5 — Polish

Settings knobs; empty corpus / parse-fail / cancel UX; README; mark TRACKER; `npm test`, `npm run build`, `npm run tauri:build` → [`AppImage/`](AppImage/).

---

## 13. Verification

- **AS-1/AS-2:** `npm test` focused on `src/domain/analyze/**`
- **AS-3+:** `npm test`, `npm run build`
- **AS-5:** also `npm run tauri:build` → copy deb + AppImage into `AppImage/`
- **Manual matrix:**
  - Quick analyze one chapter → Bible + style + canvas cards
  - Deep full project → relationships, draft scenes, map edges/journey
  - Cancel mid Pass A
  - Uncheck Canvas in review → Bible applies, canvas unchanged
  - Protected character updated (empty fields) not deleted
  - Import toast opens Analyze with project scope
  - Existing non-empty `styleSample` not overwritten when unchecked/update-empty rules apply

---

## 14. Example `/goal` prompts

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-0 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Docs + TRACKER/GOAL hooks only. Mark AS-0; set Current focus to AS-1. Do not start AS-1.
```

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-2 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Pure multi-surface merge helpers + Vitest. Mark AS-2; set Current focus to AS-3. Do not start AS-3.
```

---

## 15. Non-goals (v1)

- Auto-run AI after import
- Overwrite non-empty Bible/style fields without explicit future toggle
- Generate portrait or visualize **images** (prompts-on-canvas only)
- Rewrite chapter prose in documents
- Fill chat, plugins, or recycle bin
- Cloud provider JSON-mode lock-in
- Persist Analyze proposals across app restarts (session store is enough)
- Put Draft/World Map into project zip (separate export gap; out of scope unless already planned elsewhere)

---

## 16. Success criteria

- Novel-length import analyzable on local Ollama without stuffing full text into one prompt
- Review modal makes every surface change inspectable and skippable
- After Apply, Write/Chat/Draft/Canvas/World Map all benefit: style in Bible prompts, entities in chiclets, scenes in Draft, cards on Canvas, locations/routes on Map
- Token use dominated by chunk text + compact memory, not full Bible dumps
