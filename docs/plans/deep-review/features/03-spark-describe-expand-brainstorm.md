# Feature audit: Describe · Expand · Brainstorm · Related Words (Spark tools)

**Wave:** 1 — implementation vs intent  
**Date:** 2026-08-02  
**Scope:** Spark family only (not Rewrite, Sensory Rewrite, Quick Edit, Write)  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md`  
**How-it-works:** `HOW-IT-WORKS.md` §8 · `docs/how-it-works/01-writing-tools-prompts.md`  
**Verdict overall:** **Solid trust model; selection freeze and Bible scoping largely fixed vs older audits; residual waste and Related Words UX/product gaps remain.**

---

## 1. Executive summary

| Area | Status | Notes |
|------|--------|-------|
| Trust (History-only apply) | **pass** | No silent manuscript write from spark runners |
| Source freeze | **pass** | Selection menu freezes `sparkSettings.pendingSource` before dismiss |
| `allowCursorExpand` discipline | **pass** (with nuance) | Describe/Expand hard-require selection at run; Brainstorm allows expand |
| Selection window + soft-warn | **pass** | 1200-word window; ≥6000 soft-warn toast |
| Tool-scoped Bible | **pass** | `sparkBibleFormat` per tool; prebuilt once per batch |
| Card counts real | **pass** | Store-driven; UI 1–5 / 1–6 bound |
| Related Words range | **pass** (was fail) | Full `ToolSource` threaded; older `related-words-range-loss` is **stale** |
| Multi-card token waste | **partial** | Bible reused once per batch, but N full round-trips; Related Words defaults to 3 |
| Related Words craft isolation | **partial** | Separate system + bible budget, but still inherits Describe senses/tags/intensity/count |
| Brainstorm → Bible | **pass** (UX gaps) | Explicit Add to Bible; category routing works; no confirm |
| Floating selection Brainstorm | **pass** (was dead) | Wired from sentence+ **and** word primary menus |
| Spec/doc drift | **medium** | HOW gap map / deep-feature-review still claim old bugs |

**No critical findings** (no silent manuscript corruption, no invented full-doc Replace ranges).

---

## 2. Code map

| Layer | Path |
|-------|------|
| Runner | `/home/davis/Documents/DreamCatcher/src/domain/tools/runSpark.ts` |
| Budgets / craft systems | `/home/davis/Documents/DreamCatcher/src/domain/tools/selectionBudget.ts` |
| Source resolve | `/home/davis/Documents/DreamCatcher/src/domain/tools/resolveToolSource.ts` |
| Settings | `/home/davis/Documents/DreamCatcher/src/stores/sparkSettings.ts` (`dreamcatcher.spark-settings`) |
| Generation pipeline | `/home/davis/Documents/DreamCatcher/src/domain/history/runGeneration.ts` |
| Apply policy | `/home/davis/Documents/DreamCatcher/src/domain/history/historyApply.ts` |
| Brainstorm keepers | `/home/davis/Documents/DreamCatcher/src/domain/history/brainstormKeepers.ts` |
| Add to Bible | `/home/davis/Documents/DreamCatcher/src/domain/bible/addBrainstormToBible.ts` |
| Describe UI | `/home/davis/Documents/DreamCatcher/src/components/tools/describe/DescribeButton.tsx` |
| Expand UI | `/home/davis/Documents/DreamCatcher/src/components/tools/expand/ExpandPanel.tsx` |
| Brainstorm UI | `/home/davis/Documents/DreamCatcher/src/components/tools/brainstorm/BrainstormButton.tsx` |
| Shared preset shell | `/home/davis/Documents/DreamCatcher/src/components/tools/shared/QuickToolPanel.tsx` |
| Card count control | `/home/davis/Documents/DreamCatcher/src/components/tools/shared/CardCountSelect.tsx` |
| Selection menu | `/home/davis/Documents/DreamCatcher/src/components/selection/SelectionMenu.tsx` |
| Menu action lists | `/home/davis/Documents/DreamCatcher/src/domain/shell/toolbarLayout.ts` |
| Editor wiring | `/home/davis/Documents/DreamCatcher/src/components/editor/DocumentEditor.tsx` |
| History apply UI | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/HistoryCardView.tsx` |
| Hybrid routing ids | `describe` / `expand` / `brainstorm` in `src/ai/types.ts` |

**Tests (present):** `selectionBudget.test.ts`, `resolveToolSource.test.ts`, `addBrainstormToBible.test.ts`, `brainstormKeepers.test.ts`, `historyApply.test.ts`, selection action layout tests.  
**Tests (missing):** no dedicated `runSpark` integration tests (batch abort, range thread, related-words path, multi-card count).

---

## 3. Intent (HOW-IT-SHOULD-WORK)

### 3.1 Shared rules

1. **Propose → review → apply.** Spark tools only create History cards via `runGeneration`.
2. **Source freeze** into `pendingSource` before selection menu dismisses.
3. **Resolve order:** live selection → frozen pending → optional cursor-expand only when allowed → else clear error.
4. **Document switch** clears spark pending.
5. **Offline honesty** via `canUseAi` / `AI_OFFLINE_HINT`.
6. **Bible opt-in** via master Story Bible toggle (spark has no per-tool Use Bible toggle).

### 3.2 Tool intents

| Tool | Entry | Require selection | Output | Primary apply |
|------|-------|-------------------|--------|---------------|
| **Describe** | Toolbar · word & sentence menu | Yes | Description variants | Insert / Replace |
| **Related Words** | Word menu (immediate) · Describe preset | Yes | Synonyms / flavor | Copy preferred; Replace available |
| **Expand** | Sentence menu · More Tools | Yes | Lengthened passage | Replace · Insert after |
| **Brainstorm** | Toolbar primary · selection (word + sentence) | No (optional context) | Idea cards + category | Keep · Use in scene · Add to Bible; **no Replace** |

### 3.3 Card count contract (spec internal inconsistency)

| Source | Describe | Expand | Brainstorm |
|--------|----------|--------|------------|
| HOW §3.0 table | 1–5 def 3 | 1–5 def 3 | **1–5 def 3** |
| HOW §3.5 | — | — | **1–6** |
| HOW gap map (stale) | max 4 | — | min 4 |
| **Implementation** | **1–5 def 3** | **1–5 def 3** | **1–6 def 5** |
| HOW-IT-WORKS §8 | 3 | 3 | 5 (1–6) |

**Finding:** Spec §3.0 vs §3.5 disagree on Brainstorm. Implementation matches §3.5 / HOW-IT-WORKS (1–6, default 5), not §3.0. Gap map claims about max 4 / min 4 are **obsolete**.

---

## 4. Pipeline (shared `runVariantBatch`)

```
UI / selection freeze
  → resolveToolSource (tool-specific allowCursorExpand)
  → windowSelection (default 1200; brainstorm context 800)
  → maybeSoftWarn (≥6000 words)
  → formatSparkBible(tool, originalWords, windowedText)  // once
  → for i in 0..cardCount-1:
       runGeneration({ bibleContext, system: sparkSystemPrompt, … })
  → shared AbortController; manageAbort:false per card
```

### 4.1 Strengths

- **One Bible format per batch** (`bibleContext`) — avoids N× `formatForPrompt` CPU and keeps chiclets consistent.
- **Custom craft system** passed → `runGeneration` does **not** append the generic continuity hint (avoids double Bible language).
- **Valid ranges only** stored (`hasValidSourceRange`); never synthesizes `0…len`.
- **`beforeSnippet`** = full source text (not windowed) for Describe/Expand so Replace/diff still see the real selection.
- **Prompt** uses windowed text only; truncation note when cut.
- History `addPending` **opens History rail** so pending cards are visible.

### 4.2 Weaknesses

| Issue | Severity | Detail |
|-------|----------|--------|
| Sequential N API calls | **high** (cost) | Each card resends system + bible + selection; only formatting is cached, not model tokens |
| Non-abort errors swallowed in loop | **medium** | Failed card is marked via `runGeneration`, but loop continues silently — no batch-level toast |
| No parallel option | **question** | Intentional for one abort channel; multiplies wall-clock latency |
| `useBible: true` always when master on | **low** | No per-tool “Use Story Bible” (Write has one) |

```43:97:src/domain/tools/runSpark.ts
async function runVariantBatch(opts: {
  count: number;
  // ...
  bibleContext: string;
  craftTool: SparkToolKind;
}): Promise<string[]> {
  // ...
  for (let i = 0; i < opts.count; i++) {
    // each iteration: full callAI with same bibleContext + near-identical prompt
    // non-Abort errors: catch and continue
  }
}
```

---

## 5. `allowCursorExpand` matrix (exhaustive)

| Call site | `allowCursorExpand` | Effect |
|-----------|---------------------|--------|
| `runDescribe` → `resolveSource` | **false** | Never invents cursor sentence at run time |
| `runExpand` → `resolveSource` | **false** | Same |
| `runBrainstorm` → `resolveSource` | **default true** (`opts` omitted) | Cursor sentence can become “story context” |
| `DescribePanel.resolveSource` | **false** | Preset click requires selection/pending |
| `DescribeButton.openPanel` | **true** | Freeze sentence under cursor when opening toolbar panel |
| `DescribeButton.quickDefault` | **false** | Quick five-senses needs real selection; else opens panel |
| `ExpandPanel.run` | **false** | Hard “Select text to expand.” |
| `BrainstormPanel.fire` | **true** | Optional context from selection/pending/cursor |
| `BrainstormButton.openPanel` | **true** | Freeze whatever is available |
| `DocumentEditor.captureSparkSource` | n/a (exact only) | Exact selection or text-only fallback; **no** expand |
| `DocumentEditor.captureRewriteSource` | expand on empty | Rewrite-only path (not spark) |
| `runRelatedWords` | via `runDescribe` **false** | Still needs text |

**Verdict:** Matches intent: Describe/Expand never silently expand at generate time; toolbar open may freeze cursor sentence so the “On: …” snippet is ready. Brainstorm is Write-like and may invent context when empty (prompt line: *“No selection — invent ideas that fit a novel-in-progress.”*).

**Contrast:** Rewrite toolbar still uses expand; spark Describe/Expand deliberately do not — correct per HOW §1.3 and older audit `rewrite-allow-cursor-expand`.

---

## 6. Selection menu wiring (`DocumentEditor` + `SelectionMenu`)

### 6.1 Action lists

| Mode | Primary | Secondary |
|------|---------|-----------|
| **Word** | Comment, Describe, Quick Edit, Related Words, Brainstorm | — |
| **Sentence+** | Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm | Visualize, Feedback, Analyze, Continuity |

Source: `toolbarLayout.ts` `WORD_*` / `SENTENCE_*`.

### 6.2 Spark handlers

| Action | Freeze | UI | AI gate |
|--------|--------|-----|---------|
| `describe` | `captureSparkSource` | `sparkFloat: describe` | Panel banner when offline |
| `expand` | freeze | `sparkFloat: expand` | Panel banner |
| `brainstorm` | freeze | `sparkFloat: brainstorm` | Panel banner |
| `relatedWords` | freeze | **immediate** `runRelatedWords(full ToolSource)` | Toast + Settings CTA if offline |

```285:328:src/components/editor/DocumentEditor.tsx
if (action === "describe") {
  captureSparkSource(text);
  setSparkFloat({ tool: "describe", ...floatPos() });
  // ...
}
if (action === "relatedWords") {
  const source = captureSparkSource(text);
  // ...
  void runRelatedWords(source ?? { text }).catch(/* toast */);
}
```

### 6.3 Related Words range path (verified fixed)

Older audit claimed `runRelatedWords(source?.text)` dropped `from`/`to`.

**Current code:**

1. `captureSparkSource` stores exact `{ text, from, to }` when PM range exists.
2. `runRelatedWords(source)` overload accepts object and passes `sourceFrom` / `sourceTo` into `runDescribe`.
3. `runVariantBatch` writes `sourceFrom`/`sourceTo` when `hasValidSourceRange`.
4. History Replace allowlist includes `describe` → Replace can anchor the word.

**Verdict:** `related-words-range-loss` = **pass** (fix verified). Stale in `deep-feature-review.md` §6.7 and implementation-decisions rank 7.

**Residual risk (product):** Replace on a Related Words card can overwrite a single word with a multi-line synonym dump. Diff chrome still runs (beforeSnippet vs list). Prefer Copy for this path — not enforced in UI.

### 6.4 Floating Brainstorm

HOW gap map: “Selection Brainstorm — Floating path may be dead.”

**Current:** Word + sentence primary include `brainstorm`; `FloatingBrainstormPanel` mounted when `sparkFloat.tool === "brainstorm"`. **Wired.** Gap map entry is **stale**.

### 6.5 Freeze safety

- `captureSparkSource`: exact range preferred; if only text, stores `{ text }` **without** fake `0…len` range (comment in code matches `resolveToolSource` contract).
- Document switch clears `setSparkSource(null)`.
- `pendingSource` is **not** in persist `partialize` — session-only (correct).

---

## 7. Describe — presets, settings, run path

### 7.1 Presets (exhaustive)

| id | label | instruction intent |
|----|-------|-------------------|
| `five-senses` | 5 Senses + Metaphor | Multi-sense + metaphor |
| `visual-only` | Visual Only | Sight only |
| `emotional` | Emotional / Inner State | Feelings / tension without blunt emotion names |
| `sensory-action` | Sensory + Action | Sensory + physical action |
| `related-words` | Related Words / Synonyms | Synonyms + flavor notes |

All five appear in `DescribePanel` via `DESCRIBE_PRESETS` → `QuickToolPanel`. Selecting a preset **runs immediately** (no separate Generate button). Matches familiar one-click presets.

### 7.2 Settings

| Control | Store | Default | Clamp / notes |
|---------|-------|---------|---------------|
| Preset | `describePreset` | `five-senses` | persisted |
| Intensity | `describeIntensity` | 0.7 | 0–1; maps temp `0.4 + i×0.55`; maxTokens `max(180, round(220+i×200))` |
| Senses | `describeSenses` | all six **on** | sight, smell, taste, sound, touch, metaphor |
| Tags | `describeTags` | `[]` | “Make it poetic”, “Make it gritty” |
| Cards | `describeCardCount` | 3 | **1–5** (UI + store) |

### 7.3 Prompt shape

```
Task: Describe
{preset.instruction}
Intensity: subtle|balanced|vivid
[Emphasize senses/modes: …]
[Style tags: …]
[Variant i of N — make it distinct.]
[(Selection truncated…)]
Output only the description (or word list for Related Words).
Selected text:
"""…"""
```

System: `sparkSystemPrompt("describe")` or `"related-words"` when preset is related-words.

### 7.4 Bible scoping (Describe)

| Tool kind | mode | maxWords |
|-----------|------|----------|
| describe | slim | 700 |
| related-words | slim | 300 |

Always slim (never full), regardless of selection length. `contextText` = windowed selection → mention-gates supporting cast.

### 7.5 Entry points

| Entry | Behavior |
|-------|----------|
| Toolbar main click | Quick `five-senses` if selection+AI+not busy; else open panel |
| Toolbar chevron | Open panel; may freeze cursor expand into pending |
| Selection float | Open `FloatingDescribePanel` with frozen source |
| Describe preset `related-words` | Same runner as Related Words menu, but **with** full Describe footer settings |

### 7.6 Apply UX (History)

| Action | Describe |
|--------|----------|
| Replace | Yes (`canReplaceFromHistory("describe")`) |
| Insert | Label **“Insert”** (cursor) — **not** insert-after |
| Insert after | Expand only (and rewrite-class tools) |
| Preview | **No** (only `isSelectionRewriteHistoryTool`) |
| Before + wordDiff | Yes when `beforeSnippet` present |

**Finding (medium/product):** Describe gets Replace + diff but not Preview / Insert-after. Expand is the lengthen-in-place path with Insert-after. Reasonable split; document if intentional.

### 7.7 Describe findings

| ID | Severity | Finding |
|----|----------|---------|
| D1 | **medium** | Related Words preset still applies **senses / tags / intensity / cardCount** from Describe settings — pollutes synonym prompts and multiplies cards |
| D2 | **low** | Quick toolbar always forces `five-senses`, ignoring last preset (discoverable via chevron only) |
| D3 | **low** | Card count control not disabled while `busy` (count only read at batch start — harmless but violates HOW “busy disables count”) |
| D4 | **low** | No “Generate N cards” CTA label; presets fire immediately (acceptable for spark; differs from Write wording) |
| D5 | **question** | All senses default **on** even for Visual Only / Emotional — user must open “Sense settings”; instruction may fight sense list |

---

## 8. Expand — presets, settings, run path

### 8.1 Presets (exhaustive)

| id | label |
|----|-------|
| `flesh-pacing` | Flesh out pacing |
| `add-dialogue` | Add dialogue |
| `slow-scene` | Slow the scene |
| `sensory-detail` | Add sensory detail |
| `heighten-tension` | Heighten tension |
| `next-beat` | Extend into next beat |

Matches HOW §3.4 and HOW-IT-WORKS §8.

### 8.2 Settings

| Control | Default | Notes |
|---------|---------|-------|
| `expandPresetId` | `flesh-pacing` | |
| `expandLength` | 0.6 | 0–1 → modest / moderate / substantial + `expandMaxTokens` |
| `expandKeepTone` | true | Prompt line keep vs allow shift |
| `expandCardCount` | 3 | 1–5 |

**maxTokens:** `expandMaxTokens(windowWords, expandLength)` = `(2 + length×4) * words`, floor 250, **cap 2400**.

### 8.3 Bible scoping (Expand)

| Selection words | mode | maxWords |
|-----------------|------|----------|
| &lt; 400 | **full** | 1200 |
| ≥ 400 | slim | 800 |

Only spark tool that may use **full** Bible (voice/style on short selections). Correct product choice.

### 8.4 Entry points

| Entry | Notes |
|-------|-------|
| Sentence selection menu | Primary “Expand” → floating panel |
| More Tools / pin | `ExpandMoreItem` / toolbar pin `expand` |
| Word menu | **Absent** (by design) |

### 8.5 Apply UX

Replace yes · **Insert after** when range valid · Before + wordDiff · **no Preview**.

### 8.6 Expand findings

| ID | Severity | Finding |
|----|----------|---------|
| E1 | **high** (cost) | Default 3 cards × (up to 1200w selection + up to 1200w bible + up to 2400 maxTokens) — largest spark cost center |
| E2 | **medium** | Discoverability: not default-pinned; only sentence menu + More Tools (HOW says selection · More Tools — OK) |
| E3 | **low** | Same busy/card-count UX as Describe |
| E4 | **pass** | Selection required; soft-warn + truncate on huge chapters |

---

## 9. Brainstorm — categories, keepers, Add to Bible

### 9.1 Categories (exhaustive)

| id | label | wide | Add to Bible routing |
|----|-------|------|----------------------|
| `dialogue` | Dialogue | | → **Key Details** `[dialogue]` |
| `characters` | Characters | | → **Character** (name = first line, personality = full) |
| `world-building` | World Building | | → append **magicRules** |
| `plot-points` | Plot Points | | → **beat** + append synopsis |
| `names` | Names | | → **Character** (same as characters) |
| `places` | Places | | → **location** |
| `objects` | Objects | | → Key Details |
| `descriptions` | Descriptions | | → Key Details |
| `article-ideas` | Article Ideas | | → Key Details |
| `tweets` | Tweets | | → Key Details |
| `something-else` | Something Else | col-span-2 | → Key Details |

Routing: `applyBrainstormIdeaToBible` in `addBrainstormToBible.ts`. Covered by unit tests for characters / places / plot / dialogue.

### 9.2 Settings & run

| Item | Value |
|------|-------|
| Cards | **1–6**, default **5** |
| Category | Required at click (grid); last category highlighted |
| Surprise me | Random category + `surprise: true` → temp **1.05** vs **0.9** |
| maxTokens | **280** fixed |
| Context window | `windowSelection(text, 800)` if selection else invent line |
| Source range on cards | **Not stored** (no `source` passed to batch) — correct |
| `brainstormCategory` on card | Yes — for Add to Bible label |

### 9.3 Bible scoping

Always slim, maxWords **600**. `contextText` from windowed selection when present.

### 9.4 Keepers model

- Complete brainstorm cards: Keep / Dismiss (thumbs + pin).
- Keepers **persist** across sessions (`brainstormKeepers` + history partialize); other history session-only.
- Apply remains explicit: Use in scene / Add to Bible.
- Replace **hidden** (`canReplaceFromHistory("brainstorm") === false`).

### 9.5 Add to Bible path

```
HistoryCardView.onAddToBible
  → addBrainstormIdeaToBible(content, brainstormCategory)
  → applyBrainstormIdeaToBible
  → bible.setData + persist
  → flash note (e.g. Character “…” added)
```

| Check | Verdict |
|-------|---------|
| Never auto mid-generation | **pass** |
| Category-aware routing | **pass** |
| Confirm dialog before mutate | **fail** (none) |
| Undo / reverse | **fail** (no special undo; general editor undo does not cover Bible) |
| Empty content guard | button only if `card.content` |
| Manuscript untouched | **pass** |

### 9.6 Brainstorm findings

| ID | Severity | Finding |
|----|----------|---------|
| B1 | **high** (cost) | Default **5** cards × (slim bible 600 + context 800 + system) sequential — high default spend for exploration |
| B2 | **medium** | Add to Bible is one-click permanent Bible mutation with no confirm (unlike Canvas outline apply) |
| B3 | **medium** | No “On: …” context snippet in Brainstorm panel — user may not see cursor-expanded sentence used as context |
| B4 | **low** | Objects / descriptions / tweets / article-ideas all dump to Key Details — coarse but honest |
| B5 | **low** | Names → Character may create placeholder cast the user only wanted name lists |
| B6 | **low** | Spec §3.0 says Brainstorm 1–5 def 3; code uses 1–6 def 5 — align docs |
| B7 | **pass** | Floating + toolbar entries both real; empty selection invents ideas (documented in prompt) |
| B8 | **pass** | Hybrid tool id `brainstorm` mapped; default local |

---

## 10. Related Words (dedicated path)

### 10.1 Dual entry

1. **Word menu “Related Words”** → immediate run, no panel.
2. **Describe preset “Related Words / Synonyms”** → same `runDescribe({ presetId: "related-words" })`.

### 10.2 Implementation details

```338:353:src/domain/tools/runSpark.ts
export async function runRelatedWords(
  source?: string | { text?: string; from?: number; to?: number },
): Promise<string[]> {
  if (typeof source === "string") {
    return runDescribe({ presetId: "related-words", sourceText: source });
  }
  return runDescribe({
    presetId: "related-words",
    sourceText: source?.text,
    sourceFrom: source?.from,
    sourceTo: source?.to,
  });
}
```

| Aspect | Behavior |
|--------|----------|
| History `tool` | Still **`"describe"`** (not a separate tool id) |
| Label | `Describe • Related Words / Synonyms` |
| System | `sparkSystemPrompt("related-words")` |
| Bible | slim **300** words |
| Card count | **`describeCardCount`** (default **3**) |
| maxTokens / temp | Describe intensity formulas |
| Senses / tags | Still injected if enabled |

### 10.3 Related Words findings

| ID | Severity | Finding |
|----|----------|---------|
| R1 | **high** (waste) | One word → **3 full AI calls** by default with nearly identical synonym tasks |
| R2 | **medium** | Sense emphasis + poetic/gritty tags applied to synonym jobs when left at Describe defaults |
| R3 | **medium** | Replace allowed on synonym cards (range preserved) — easy to clobber prose with a list |
| R4 | **low** | String overload of `runRelatedWords` still drops range (only object path is safe); call sites use object |
| R5 | **pass** | Offline toast with Settings CTA (does not open wrong panel) |
| R6 | **pass** | Range thread from word menu verified in current DocumentEditor |

**Fix direction (R1–R3):** force `cardCount: 1` (or max 2) for related-words; skip senses/tags in prompt when `presetId === "related-words"`; hide Replace or prefer Copy-primary chrome for synonym cards.

---

## 11. Multi-card token waste (deep dive)

### 11.1 What is already good

| Mitigation | Status |
|------------|--------|
| Selection window 1200 (brainstorm context 800) | done |
| Soft-warn ≥6000 | done |
| Tool-scoped slim Bible | done |
| Expand full Bible only when short | done |
| Related Words 300w bible | done |
| One `bibleContext` string per batch | done |
| Custom system skips continuityHint append | done |
| Expand maxTokens hard cap 2400 | done |
| Describe maxTokens intensity-bounded ~180–420 | done |
| Brainstorm maxTokens 280 | done |

Older finding `spark-full-bible-waste` / “unbounded selection” in deep-feature-review **§6.11 / §4.4** is largely **addressed**. Residual waste is **multiplicity**, not missing windows.

### 11.2 Remaining cost formula (order of magnitude)

Per card tokens ≈ `system + bibleBlock + userPrompt(windowed selection) + maxTokens_output`.

| Tool | Default N | Bible | Window | Out cap | Relative cost |
|------|-----------|-------|--------|---------|---------------|
| Related Words | 3 | 300 slim | word | ~360 | **Wasteful N for micro task** |
| Describe | 3 | 700 slim | ≤1200 | ~360 | Medium |
| Expand | 3 | 800–1200 | ≤1200 | ≤2400 | **Highest** |
| Brainstorm | 5 | 600 slim | ≤800 | 280 | High N × moderate prompt |

### 11.3 Amplifiers

1. **Sequential** full context resend (no server-side prefix cache assumed for local Ollama).
2. **Cloud path** may ignore `maxTokens` / temperature (global router issue from deep-feature-review §6.10) — Brainstorm 280 and Describe caps become soft on some providers.
3. **Variant line only** differs between cards — ideal for speculative decoding / shared prefix; not used.
4. **Default card counts** favor multi-variant UX over thrift (especially Brainstorm 5, Related Words 3).

### 11.4 Waste findings

| ID | Severity | Finding |
|----|----------|---------|
| W1 | **high** | Related Words should not inherit multi-card default |
| W2 | **high** | Expand ×3 × large maxTokens is the main local GPU/cloud bill |
| W3 | **medium** | Brainstorm default 5 without “I’m exploring” friction |
| W4 | **medium** | No progressive disclosure “1 card” default for first-run / low-power profiles |
| W5 | **low** | Soft-warn is toast only; no hard stop or “use first N words” confirm |

---

## 12. Bible scoping summary

| `SparkToolKind` | mode | maxWords | Notes |
|-----------------|------|----------|-------|
| `related-words` | slim | 300 | Tightest |
| `brainstorm` | slim | 600 | Idea fit without cast dump |
| `describe` | slim | 700 | |
| `sensory` | slim | 700 | (sibling tool, not this audit’s UI) |
| `expand` short | full | 1200 | Voice/style help |
| `expand` long (≥400w) | slim | 800 | |

`formatSparkBible` also respects `bibleStore.enabled === false` → empty string.  
`contextText` passed for mention-gating.  
Master toggle only — no spark-local Use Bible control (**question** whether needed).

**Chiclets:** Still built from full chiclet list for Looked-at UI even when prompt is slim — correct for transparency; does not add prompt tokens.

---

## 13. Offline / AI gating

| Path | Offline behavior |
|------|------------------|
| Describe/Expand panels | Presets disabled + amber `disabledReason` |
| Brainstorm panel | Categories disabled + amber banner |
| Related Words menu | Toast + Settings → AI action |
| Toolbar Describe quick | Opens panel if !canAi (does not fake success) |
| Busy | Presets disabled (“AI is busy…”) |

**pass** for honesty. Related Words is the only spark path that uses toast rather than panel (appropriate for immediate-run).

Hybrid routing: `describe` / `expand` / `brainstorm` default **local** in `DEFAULT_HYBRID_TOOL_SOURCE`.

---

## 14. Trust & apply matrix

| Tool | History only | Replace | Insert | Preview | Bible apply |
|------|--------------|---------|--------|---------|-------------|
| Describe | yes | yes | cursor Insert | no | no |
| Related Words (tool=describe) | yes | yes | Insert | no | no |
| Expand | yes | yes | **Insert after** | no | no |
| Brainstorm | yes | **no** | Use in scene | no | **Add to Bible** explicit |

Manuscript sacred path for spark runners: **pass**.

---

## 15. Spec vs implementation checklist

| Check | Spec / HOW | Code | Verdict |
|-------|------------|------|---------|
| Freeze before dismiss | §1.3 | DocumentEditor capture* | **pass** |
| Describe selection required | §3.3 | allowCursorExpand false + error | **pass** |
| Expand selection required | §3.4 | same | **pass** |
| Describe presets (5) | §3.3 | DESCRIBE_PRESETS | **pass** |
| Expand presets (6) | §3.4 | EXPAND_PRESETS | **pass** |
| Brainstorm categories (11) | §3.5 | BRAINSTORM_CATEGORIES | **pass** |
| Describe cards 1–5 def 3 | §3.0 | store+UI | **pass** |
| Expand cards 1–5 def 3 | §3.0 | store+UI | **pass** |
| Brainstorm cards | §3.0 vs §3.5 | 1–6 def 5 | **partial** (docs disagree) |
| Real card count controls | §3.0 | CardCountSelect | **pass** |
| Variant i of N | §3.0 | prompt lines | **pass** |
| Related Words → History | §2.1 | runRelatedWords | **pass** |
| Related Words range | apply semantics | threaded | **pass** |
| Floating Brainstorm wired | §2.3 | sparkFloat | **pass** |
| Add to Bible never auto | §1.4 | button only | **pass** |
| Selection Brainstorm dead | gap map | wired | gap **stale** |
| Describe max 4 | gap map | max 5 | gap **stale** |
| spark full bible always | deep-feature-review | scoped | review **stale** |

---

## 16. Severity-ordered findings (this feature)

### High

| ID | Title | Fix direction |
|----|-------|---------------|
| W1 / R1 | Related Words multi-card default | Force count 1 (or separate `relatedWordsCardCount` default 1); optional “more variants” |
| W2 / E1 | Expand multi-card × large maxTokens | Consider default cards 1–2; or scale maxTokens down when count &gt; 1 |
| W3 / B1 | Brainstorm default 5 | Align default with thrift (3) or remember last; confirm docs |

### Medium

| ID | Title | Fix direction |
|----|-------|---------------|
| R2 / D1 | Related Words inherits senses/tags/intensity | Branch prompt when `presetId === "related-words"` |
| R3 | Replace on synonym lists | Soften: primary Copy; gate Replace; or tool id `related-words` with policy |
| B2 | Add to Bible no confirm | `requestConfirm` with category target summary |
| B3 | Brainstorm missing “On:” snippet | Show pending/cursor context like Describe |
| loop-errors | Batch swallows non-abort errors | Toast on partial failure; or rethrow last |
| cloud-caps | maxTokens may strip on cloud | Cross-cutting router fix (not spark-only) |

### Low

| ID | Title |
|----|-------|
| D2 | Toolbar quick ignores last describe preset |
| D3 / E3 | Card count not disabled while busy |
| D5 | Sense toggles vs preset intent conflict |
| B4–B5 | Coarse Bible routing for objects/names |
| R4 | String overload of runRelatedWords range-unsafe |
| docs | HOW §3.0 / gap map / deep-feature-review stale rows |

### Questions (product)

| ID | Question |
|----|----------|
| Q1 | Should Related Words ever show Replace / purple diff? |
| Q2 | Should Describe Insert be insert-after when range known (parity Expand)? |
| Q3 | Per-tool Use Story Bible for spark? |
| Q4 | Brainstorm default 3 vs 5 — thrift vs exploration? |
| Q5 | Force single-card Related Words always? |

---

## 17. What is working well

1. **Sacred manuscript** — spark runners only `runGeneration`; apply is explicit.
2. **Source freeze + safe ranges** — no `0…len` Replace bombs; document switch clears pending.
3. **`allowCursorExpand` discipline** — Describe/Expand hard at run; Brainstorm intentional soft context.
4. **Tool-scoped craft systems** — distinct describe / expand / related-words / brainstorm systems; output-only; Bible-aware.
5. **Selection windowing + soft-warn + expand maxTokens cap** — chapter paste no longer unbounded.
6. **Bible budgets** — Related Words 300 → Describe 700 → Brainstorm 600 → Expand conditional full; mention-gated via `contextText`.
7. **Real card counts** — store clamps + `CardCountSelect` (gap-map “max 4 / min 4” obsolete).
8. **Brainstorm keepers + category routing** — Keep/Dismiss durable; Add to Bible maps categories; Replace closed.
9. **Selection Brainstorm + Related Words** — primary paths wired; offline honest.
10. **History focus** — pending cards surface the right rail automatically.
11. **Tests** — selectionBudget, resolveToolSource, bible routing, history allowlist cover pure helpers.

---

## 18. Recommended fix priority (spark-only)

| Rank | Item | Effort | Impact |
|------|------|--------|--------|
| 1 | Related Words: `count=1`, strip senses/tags from prompt | S | High token + UX |
| 2 | Soften Replace UX for related-words / synonym cards | S | Trust |
| 3 | Confirm before Add to Bible | S | Trust |
| 4 | Brainstorm “On:” context line + default card rethink | S | Honesty + cost |
| 5 | Expand: lower default cards or scale maxTokens by N | S–M | Cost |
| 6 | Batch partial-failure toast | S | Honesty |
| 7 | Align HOW §3.0 / gap map with code | S | Docs |
| 8 | `runSpark` integration tests (range, count, related-words, abort) | M | Regressions |

---

## 19. Stale external references (do not re-open as bugs)

| Prior claim | File | Current truth |
|-------------|------|---------------|
| related-words-range-loss **fail** | deep-feature-review §6.7 | **pass** — full ToolSource threaded |
| spark-full-bible-waste / unbounded selection | deep-feature-review §6.11, §4.4 | **largely fixed** — window + sparkBibleFormat |
| Describe card max 4 / Brainstorm min 4 | HOW gap map | **fixed** — 1–5 / 1–6 |
| Selection Brainstorm floating dead | HOW gap map | **wired** |

---

## 20. File-level notes for implementers

### `runSpark.ts`

- Centralize related-words special cases (count, senses, craftTool already branched).
- Consider passing `source: undefined` intentionally for brainstorm (already).
- Optional: `tool: "related-words"` separate History tool for apply policy (would need allowlist / hybrid map updates).

### `selectionBudget.ts`

- Budgets are pure and well-tested; keep as single source of truth.
- If Related Words drops Bible entirely, add `maxWords: 0` or skip format in runner.

### `sparkSettings.ts`

- Persist is correct (no pendingSource).
- Optional new fields: `relatedWordsCardCount`, or derive from preset.

### UI

- `FloatingDescribePanel` relies on DocumentEditor global pointer handler (`data-spark-panel`); Expand also has local outside-click — redundant but fine.
- Toolbar + selection float can both exist if openTool and sparkFloat set independently — edge case dual panel (**low**).

---

## 21. Audit metadata

| | |
|--|--|
| Auditor role | Ruthless implementation auditor (read-only) |
| Write target | `docs/plans/deep-review/features/03-spark-describe-expand-brainstorm.md` |
| Code read | runSpark, selectionBudget, sparkSettings, resolveToolSource, Describe/Expand/Brainstorm UI, SelectionMenu, DocumentEditor, HistoryCardView, addBrainstormToBible, historyApply, runGeneration, toolbarLayout, HOW-IT-* |
| Not in scope | Rewrite presets deep dive, Sensory Rewrite UI, Write, Analyze, cloud router maxTokens strip (noted as cross-cutting) |
