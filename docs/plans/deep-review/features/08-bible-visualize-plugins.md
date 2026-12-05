# Feature audit: Story Bible · Visualize/portraits · Plugins

**Group:** Story Bible (format, suggest, chiclets, series codex), Visualize/portraits, Plugins  
**Scope (read-only):** Wave 1 implementation audit  
**Date:** 2026-08-02  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` · how-it-works: `docs/how-it-works/03-bible-analyze-draft-maps.md`

---

## 1. Inventory (absolute paths)

### Story Bible — format, store, UI, suggest

| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/formatBibleForPrompt.ts` | Budgeted prompt formatter, chiclets, mention-gate helpers |
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/mentionMatch.ts` | Token-boundary name/alias mention detection |
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/formatBibleForPrompt.test.ts` | Unit tests (gate, slim, budgets, chiclets) |
| `/home/davis/Documents/DreamCatcher/src/domain/prompt/mentionMatch.test.ts` | Mention matcher tests |
| `/home/davis/Documents/DreamCatcher/src/stores/bibleStore.ts` | Persist, enable, `formatForPrompt` (series merge), chiclets |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/types.ts` | Schema, roles, `isAlwaysOnCharacter`, migrate |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/api.ts` | Tauri/memory get/save |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/suggestBibleField.ts` | AI suggest + accept (fill/append) |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/suggestBibleField.test.ts` | Accept semantics |
| `/home/davis/Documents/DreamCatcher/src/components/bible/BibleModal.tsx` | Modal shell, tabs, import/export, outline/draft CTAs |
| `/home/davis/Documents/DreamCatcher/src/components/bible/SuggestFieldButton.tsx` | AC-2 Suggest UI |
| `/home/davis/Documents/DreamCatcher/src/components/bible/LookedAtChiclets.tsx` | History “Looked at” chips |
| `/home/davis/Documents/DreamCatcher/src/components/bible/CharactersTab.tsx` | Cast UI, alwaysInclude, portraits |
| `/home/davis/Documents/DreamCatcher/src/components/bible/ImagesTab.tsx` | Image repo tab |
| `/home/davis/Documents/DreamCatcher/src/components/bible/SeriesCodexPanel.tsx` | Series Codex editor |
| `/home/davis/Documents/DreamCatcher/src/domain/history/runGeneration.ts` | Shared History + Bible prepend pipeline |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/addBrainstormToBible.ts` | Brainstorm → Bible (user apply) |

### Visualize / portraits

| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/domain/tools/runVisualize.ts` | Scene/portrait/cover + refine |
| `/home/davis/Documents/DreamCatcher/src/components/tools/extra/VisualizePanel.tsx` | UI provider/key gates |
| `/home/davis/Documents/DreamCatcher/src/ai/router.ts` | `callAI` → image path (Grok/OpenAI only) |
| `/home/davis/Documents/DreamCatcher/src/ai/imagine.ts` | Grok Imagine adapter + `buildImagePrompt` |
| `/home/davis/Documents/DreamCatcher/src/ai/openaiImages.ts` | OpenAI Images adapter |
| `/home/davis/Documents/DreamCatcher/src/ai/resolveProvider.ts` | Hybrid tool map incl. `visualize` |
| `/home/davis/Documents/DreamCatcher/src/ai/types.ts` | `VisualizeKind`, `VisualizeNeedsGrokError`, hybrid defaults |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/portraitPrompt.ts` | Species / humanoid hidden constraints |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/characterRoles.ts` | Visible default portrait prompt + re-exports |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/generateCharacterPortrait.ts` | Portrait → `tool: visualize` |
| `/home/davis/Documents/DreamCatcher/src/domain/bible/portraitGallery.ts` | Multi-portrait primary/gallery |
| `/home/davis/Documents/DreamCatcher/src/components/images/ImageRefEditor.tsx` | Generate/refine/upload + same Visualize gates |
| `/home/davis/Documents/DreamCatcher/src/domain/images/types.ts` | Repo types + `buildRefineImagePrompt` |

### Plugins

| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/plugins/builtin.ts` | 12 curated templates (`{{selection}}` / `{{bible}}`) |
| `/home/davis/Documents/DreamCatcher/src/plugins/pluginOverlap.ts` | Soft “Like {tool}” labels + grouping |
| `/home/davis/Documents/DreamCatcher/src/stores/pluginStore.ts` | Custom/favorite/pin (localStorage) |
| `/home/davis/Documents/DreamCatcher/src/domain/tools/runStoryTools.ts` | `runPlugin`, `pluginBibleBlock`, Feedback/Shrink/etc. |
| `/home/davis/Documents/DreamCatcher/src/components/plugins/PluginsPanel.tsx` | Create/use/pin UI |
| `/home/davis/Documents/DreamCatcher/src/components/shell/ToolBar.tsx` | Pinned plugin buttons |

### Series Codex inject

| Path | Role |
|------|------|
| `/home/davis/Documents/DreamCatcher/src/domain/series/mergeSeriesCodex.ts` | Prompt-time merge (name collision = project wins) |
| `/home/davis/Documents/DreamCatcher/src/domain/series/types.ts` | Codex + `injectCodex` / `injectPriorBooks` |
| `/home/davis/Documents/DreamCatcher/src/domain/series/assemblePriorBookContinuity.ts` | Write prior-book block + series chiclets |
| `/home/davis/Documents/DreamCatcher/src/stores/seriesStore.ts` | Persist series entities |
| `/home/davis/Documents/DreamCatcher/src/domain/series/mergeSeriesCodex.test.ts` | Merge unit tests |

---

## 2. Intended contracts (from product docs + code comments)

| Contract | Source |
|----------|--------|
| Bible is **opt-in context**; master toggle + tool-level “Use Story Bible” | HOW-IT-SHOULD-WORK §1.2 #6 |
| Main cast always injects; Supporting/Other need `alwaysInclude` **or** name/alias mention | types Q5 + how-it-works |
| Chiclet exclude always wins | formatBible + HOW-IT |
| Field/global word budgets (full 1500 / slim 900) | formatBible BUDGET |
| Suggest: History propose → Accept; fill empty / append only; no manuscript rewrite | suggestBibleField |
| Portraits: visible prompt clean; anti-anthro in **API-only** suffix | portraitPrompt |
| Visualize needs cloud image provider (Grok/OpenAI), honest offline CTAs | VisualizePanel + router |
| Plugins: `{{bible}}` embeds bible; **do not** also prepend via `useBible` | runPlugin comment |
| Series: project wins on same name; merge is prompt-time only | mergeSeriesCodex |
| Manuscript sacred: plugins/feedback/shrink cannot Replace | storyToolsTrust.test |

---

## 3. Data / control flow (condensed)

### 3.1 Bible → prompt

```
bibleStore.enabled + data
    │
    ├─ formatForPrompt(excludeIds, { mode, maxWords, contextText })
    │     ├─ if project in series && injectCodex → mergeSeriesCodexIntoBible
    │     └─ formatBibleForPrompt(merged, opts)
    │           ├─ shouldIncludeCharacter (always-on OR mention)
    │           ├─ shouldIncludeLocation (≥8 locs + context → mention-gate)
    │           ├─ chiclet exclude (style/genre/char/loc/world-rules/key-details)
    │           └─ word budget → "Context from Story Bible:\n…"
    │
    └─ chiclets() → buildBibleChiclets(merged)  // NOT mention-filtered
```

### 3.2 Tools that do it right (mention + slim)

| Tool | contextText | mode | series merge |
|------|-------------|------|--------------|
| Write | lookback | slim if lookback ≥400w | via formatForPrompt |
| Rewrite | windowed selection | slim if long | yes |
| Spark describe/expand/etc. | selection | tool-scoped | yes |
| Sensory | windowed | slim | yes |
| Continuity Coach | passage | slim 700 | yes |
| Plugins | windowed | slim 700 | yes |
| Chat | recent editor | slim/full | yes |

### 3.3 Tools that skip mention-gate / wrong formatter

| Tool | Issue |
|------|--------|
| **Feedback** | `useBible: true`, no `bibleFormat` / no `contextText` → full dump, Supporting dropped unless alwaysInclude, **no gate on the passage being critiqued** |
| **Shrink Ray** | same |
| **Quick Edit** | same |
| **Draft full chapter / outline / scenes / canvas** | full bible, no contextText |
| **Visualize** | manual 600-char slice of `formatForPrompt()` **without** contextText; `useBible: false` |
| **Bible Suggest** | calls `formatBibleForPrompt(store.data)` **directly** — **skips series Codex merge** |

### 3.4 Visualize

```
UI gate (VisualizePanel / ImageRefEditor)
  → local | hybrid→local | non-Grok/OpenAI | missing key → CTA
runVisualize / generateCharacterPortrait
  → runGeneration(expectImage) | callAI(tool:visualize)
  → resolveProvider (hybrid visualize default cloud)
  → router.runVisualize: ollama→error; grok/openai→imagine; else error
  → buildImagePrompt(kind) + 4000 cap
```

### 3.5 Plugins

```
runPlugin:
  selectionOrRecent()  // invent-on-empty hard block; honor excludeFromAi for recent
  windowSelection
  pluginBibleBlock(windowed)  // slim + contextText
  template replace {{selection}} / {{bible}}
  runGeneration(useBible: false)  // critical: no double prepend
```

---

## 4. Findings (ruthless)

Severity: **critical** | **high** | **medium** | **low** | **question** (per deep-review README).

---

### 4.1 Mention-gating correctness

#### F1 — Chiclets claim entities that were not injected  
**Severity: high** (trust / “Looked at” lie)

`buildBibleChiclets` lists **every** named character/location (and style/genre/world/key lines).  
`formatBibleForPrompt` injects cast via `shouldIncludeCharacter` (mention-gated).

`runGeneration` attaches `bible.chiclets()` **without** filtering to what actually landed in the prompt.

**Effect:** History shows “Looked at: Cavendish” when Supporting Cavendish was **not** in the bible block (no mention / no alwaysInclude). Removing the chiclet on Keep & continue still only excludes if Write re-formats with `excludeIds` — it does not fix the false positive of the original card.

**Fix direction:** Build chiclets from the same include set as the formatter (or return `{ block, chiclets }` from `formatBibleForPrompt`).

---

#### F2 — Feedback / Shrink / Quick Edit omit `contextText`  
**Severity: high** (wrong AI context)

```ts
// runFeedback / runShrinkRay / runQuickEdit
useBible: true
// no bibleFormat.contextText
```

With empty `contextText`, Supporting/Other **never** mention-match. Critique of a Cavendish scene gets main cast + world but **not** the named supporting player unless `alwaysInclude`.

Also defaults to **full** mode (style + synopsis + beats + outline) — token waste for critique/summary tools that already carry the passage.

**Fix direction:** Match Continuity/Plugins:  
`bibleFormat: { mode: "slim", maxWords: 700, contextText: prep.text }`.

---

#### F3 — Core gate logic is sound when callers pass context  
**Severity: (positive)**

| Rule | Implementation | Tests |
|------|----------------|-------|
| Main cast OR `alwaysInclude` always-on | `isAlwaysOnCharacter` | yes |
| Supporting needs mention | `shouldIncludeCharacter` | yes |
| Alias match | `isEntityMentioned` | yes |
| Chiclet exclude beats always-on | `exclude.has(character:id)` | yes |
| Mid-word no match | token boundaries | yes |
| Needles &lt; 2 chars ignored | `isNameMentioned` | yes |
| Locations ≥8 + context → name-gate | `locationMentionGateMin: 8` | yes |

Possessives like `Barbara's` match (apostrophe not token char). Good.

---

#### F4 — Empty context + large location list still injects all  
**Severity: medium**

Gate requires `ctx.length > 0`. Feedback/draft/etc. with no contextText inject **all** locations even when count ≥ 8. Token bloat for world-heavy bibles.

---

#### F5 — Short character names (1 char) can never mention-gate  
**Severity: low**

By design (≥2). Edge case for single-letter codenames; user must `alwaysInclude`.

---

#### F6 — Relationship notes leak unmentioned names  
**Severity: low / question**

Always-on Barbara can inject `[rels: Cavendish: distrusts…]` while Supporting Cavendish is gated out of the cast list. Tests document this. May be intentional continuity breadcrumb; can still confuse the model into treating Cavendish as present.

---

### 4.2 formatBibleForPrompt budgets & chiclet wiring

#### F7 — Premise exclusion incorrectly tied to **style** chiclet  
**Severity: medium**

```ts
if (!slim && data.overview.braindump.trim() && !exclude.has("style")) {
  parts.push(`Premise: …`);
}
```

Removing “Style sample” also drops **Premise/braindump**. No independent chiclet for premise. Keep & continue cannot exclude style without losing premise (or vice versa).

#### F8 — Timeline exclusion tied to **world-rules** chiclet  
**Severity: medium**

```ts
if (data.world.timeline.trim() && !exclude.has("world-rules")) {
  worldBits.push(`Timeline: …`);
}
```

Timeline has **no chiclet**. Excluding “World rules” also drops timeline. Including world rules always ships timeline if filled.

#### F9 — No chiclet for synopsis / beats / outline  
**Severity: medium**

Full mode always injects synopsis + up to 20 beats + 30 outline chapters when non-empty. Cannot surgically exclude on History. Slim mode correctly drops them (Write long lookback, Continuity, plugins).

#### F10 — Budgets themselves are solid  
**Severity: (positive)**

Per-field clip + global `enforceWordBudget`; slim max 900; full 1500. Style sample 400w. Cast/appearance/rel caps. Tested.

#### F11 — “Current characters in scene” label is overclaim  
**Severity: low**

Always-on cast injects even when not on-page. Label implies scene presence; actually “project main cast + mentioned supporting.”

---

### 4.3 bibleStore, Suggest, modal

#### F12 — Bible Suggest bypasses series Codex  
**Severity: high**

```ts
// suggestBibleField.ts
formatBibleForPrompt(bible, { enabled: true })  // raw store.data
// NOT bibleStore.formatForPrompt()
```

Series-shared cast/world never enters Suggest prompts even when `injectCodex` is on. Project-local only.

**Fix:** `useBibleStore.getState().formatForPrompt(undefined, { mode: "slim", maxWords: 700, contextText: passage })`.

#### F13 — Suggest trust model is correct  
**Severity: (positive)**

- History card `bible-suggest`  
- Accept: style empty-only; timeline/location append; relationships general-note append  
- System: no manuscript rewrite  
- UI: `SuggestFieldButton` gated by `useCanUseAi`  
- Toast “Accept into field”

#### F14 — Suggest uses `tool: "write"` for routing  
**Severity: low**

`callAI({ tool: "write", … })` so Hybrid routes Suggest as Write (usually local). Works but mislabeled for hybrid intent/logging.

#### F15 — Modal “Use in ALL generations”  
**Severity: (positive)**

`enabled` persisted per project; `formatForPrompt` returns `""` when off; chiclets empty. Write also has `useStoryBible` AND store enabled (double opt-in) — intentional.

#### F16 — Import/export is whole-bible JSON  
**Severity: low / question**

Export does **not** include series Codex (localStorage series store). Cross-machine project import can drop series shared cast unless series exported separately. Documented as series in seriesStore, but easy to miss.

#### F17 — Soft-delete / protect / recycle  
**Severity: (positive)**

Characters protected until unlocked; soft-delete to bible trash; Recycling Bin paths exist. Matches trust model.

#### F18 — Debounced persist 500ms  
**Severity: low**

`setData` → 500ms save. Crash window small; no flush-on-blur/unmount audited here.

---

### 4.4 Series Codex inject

#### F19 — Prompt-time merge is correct and tested  
**Severity: (positive)**

- Project name wins (case-insensitive); series entity dropped  
- Series ids prefixed `series:` for chiclet exclude stability  
- Magic/timeline combine with `[Series]` annotation when both set  
- `injectCodex` false → no merge  
- Applied in both `formatForPrompt` and `chiclets()`

#### F20 — Structured series timeline ≠ bible format  
**Severity: medium / question**

| Data | Where it goes |
|------|----------------|
| `codex.world.timeline` (freeform) | Merged into bible world timeline → all tools using formatForPrompt |
| `series.timeline[]` (beats) | **Only** Write via `assemblePriorBookContinuity` when `injectPriorBooks` |
| `bookSynopses` | Write prior-books only |

SeriesCodexPanel edits both freeform + structured timeline. User may expect structured beats in Chat/Rewrite; they do not get them.

#### F21 — Series Supporting with `alwaysInclude: true` (UI default on Add)  
**Severity: medium**

SeriesCodexPanel “Add” character uses `alwaysInclude: true` even for role Supporting. Every member book injects that character when injectCodex on — **bypasses mention-gate by construction**. Main-cast roles already always-on via role. May be intentional for series staples; can bloat side books.

#### F22 — Same-name series character never merges fields  
**Severity: question**

If Book 1 defines Aria and series also defines Aria with more backstory, series Aria is **dropped entirely**. No field-level merge. Product choice (“no silent overwrite”) — OK if documented; surprising if user expects union.

#### F23 — Prior-book chiclets work for Write  
**Severity: (positive)**

`kind: "series"` / chapter continuity chiclets via `extraChiclets`; excludeIds honored on Keep & continue.

---

### 4.5 Visualize provider gating

#### F24 — UI + router double-gate is honest  
**Severity: (positive)**

| Condition | UI | Router |
|-----------|-----|--------|
| Local mode | CTA Settings | ollama → “needs Cloud” |
| Hybrid visualize→local | CTA switch to Cloud | ollama path → error |
| Cloud Anthropic/Gemini | CTA pick Grok/OpenAI | throw non-image provider |
| Missing key | Connect CTA | VisualizeNeedsGrokError / OpenAI error |
| Hybrid visualize→cloud + Grok/OpenAI + key | Allowed | imagine adapters |

Default hybrid map: `visualize: "cloud"`. Tests cover hybrid route.

#### F25 — Portrait / location gen share Visualize gates  
**Severity: (positive)**

`ImageRefEditor` mirrors VisualizePanel key/provider checks. `generateCharacterPortrait` uses `tool: "visualize"`.

#### F26 — Hybrid auto-fallback can open image path while UI says blocked  
**Severity: medium**

When hybrid **visualize → local** and Ollama is **down** but a cloud key is present, `resolveProvider` auto-routes to cloud (Q1 fallback). VisualizePanel still blocks on `visualizeSource === "local"`. **Portrait generation** (not going through VisualizePanel) can succeed via that auto-route — or fail inconsistently depending on ollama health. Gating story diverges between toolbar Visualize and Bible portraits.

#### F27 — `runVisualize` ignores `excludeFromAi`  
**Severity: medium**

Plugins/story tools suppress recent lookback when active doc is research-flagged. Visualize falls through to `getRecentEditorText(200)` always → can image research notes.

#### F28 — Visualize bible: no mention-gate + 600-char chop + no chiclets  
**Severity: medium**

```ts
bible.formatForPrompt().slice(0, 600)  // no contextText
useBible: false  // History chiclets empty
// Nested headers: "Story context:\nContext from Story Bible:\n…"
```

Supporting cast in the **source text** may be absent from the 600-char always-on dump. Image cards never show Looked-at chips.

#### F29 — Visualize refine drops bible entirely  
**Severity: low**

`runVisualizeRefine` uses only previous prompt + feedback. Fine for iterate; no re-inject of cast/world.

---

### 4.6 Portrait constraints

#### F30 — Visible vs hidden split is well designed  
**Severity: (positive)**

- `defaultPortraitGenPrompt`: name, role, species, appearance, human framing — **no** anti-furry essay  
- `portraitHiddenConstraintSuffix` / `buildPortraitApiPrompt`: API-only Constraints  
- `humanoidForm` + species implies anthro + appearance keywords  
- migrate auto-sets `humanoidForm` when species text implies it  
- Tests cover clean visible prompt + creature/anthro suffixes  
- Grok portrait prefix also says follow Species constraints / don’t default humanoid bust  

#### F31 — Double constraint on lightbox refine path  
**Severity: medium**

`PortraitSection.refinePortrait`:

```ts
const refineBody = buildRefineImagePrompt(prev, feedback, refineExtras);
// ↑ already appends portraitHiddenConstraintSuffix
const apiPrompt = buildPortraitApiPrompt(refineBody, c);
// ↑ appends suffix AGAIN
```

`ImageRefEditor.onRefine` uses `{ rawApi: true }` after `buildRefineImagePrompt` — **single** suffix. Inconsistent.

#### F32 — Stored prompt includes hidden Constraints → stacking on re-refine  
**Severity: medium**

`addFromDataUrl({ prompt: apiPrompt })` stores the **API** prompt (with Constraints). Next refine uses `meta.prompt` as previous → Constraints re-embedded in “Previous prompt” and suffix added again. Long runs accumulate constraint spam inside 4000 cap.

**Fix:** Store visible prompt only; re-apply `buildPortraitApiPrompt` at call time.

#### F33 — Species blank treated as human  
**Severity: low / question**

`isHumanSpecies("") === true` → face/upper-body framing. Empty species on a dragon character (user forgot field) yields human bust framing + weak constraints. UI should push species fill.

#### F34 — Multi-portrait gallery helpers solid  
**Severity: (positive)**

assignPrimary / setPrimary / unlink / clear; migration from `portraitDataUrl` → image repo.

---

### 4.7 Plugins · `{{bible}}` double-context

#### F35 — Double-context is correctly prevented  
**Severity: (positive) — primary ask**

```ts
// pluginBibleBlock embeds formatForPrompt (already "Context from Story Bible:")
// runPlugin:
useBible: false  // "Bible already embedded via {{bible}}; avoid second prepend."
```

`runGeneration` would otherwise wrap again as:

```
Context from Story Bible: …
User request: … {{bible already expanded}} …
```

That path is closed. Comment + `useBible: false` is the right contract.

#### F36 — Custom plugins without `{{bible}}` get **zero** bible  
**Severity: medium / question**

Default create template includes `{{bible}}`. If user deletes the placeholder, `useBible: false` means no automatic inject. Power-user footgun; consider warning or optional “always inject” toggle.

#### F37 — Custom plugins with `{{bible}}` twice double the block  
**Severity: low**

Naïve string replace: two `{{bible}}` → two full slim blocks. Unlikely.

#### F38 — Plugin invent-on-empty + excludeFromAi  
**Severity: (positive)**

`requireStoryToolSource` + `recentProseForStoryTools(..., excludeFromAi)`. Tests. Matches Feedback/Shrink.

#### F39 — Plugin tool not hybrid-routable  
**Severity: medium**

`tool: "plugin"` ∉ `HYBRID_ROUTABLE_TOOLS`. Hybrid always resolves plugins to **local** (default fallback). Heavy plugins fail when Ollama down even if cloud key present (unless hybrid auto-fallback when ollamaConnected false — **yes**, auto-fallback still applies for local-mapped tools when Ollama down + key). When Ollama **up**, plugins stay local by design — no Settings control.

#### F40 — Plugin History: no Looked-at chiclets  
**Severity: medium**

Same as Visualize: `useBible: false` → empty chiclets even though bible was embedded. User cannot exclude entities for a re-run/keep path.

#### F41 — Overlap soft labels  
**Severity: (positive)**

Builtin plugins that approximate Feedback/Continuity/Shrink/Rewrite get `Like {tool} — …` descriptions; PluginsPanel soft-groups. No deletion of overlap. Tests in `pluginOverlap.test.ts`.

#### F42 — Plugins cannot Replace manuscript  
**Severity: (positive)**

`canReplaceFromHistory("plugin") === false`. Trust loop preserved.

#### F43 — Plugin selection windowing  
**Severity: (positive)**

Same window + soft-warn ≥6k as rewrite-class tools.

---

### 4.8 Cross-cutting chiclet UX

#### F44 — Chiclet remove only affects Keep & continue (Write)  
**Severity: medium**

`removeChiclet` mutates card display + `removedChicletIds`. Only `onKeepAndContinue` → `runWrite({ excludeIds })` consumes them. No re-generate with excludes for Rewrite/Plugin/Visualize. Title says “Exclude from this generation” — **generation already finished**. Misleading for non-Write tools.

#### F45 — Series-merged chiclets can surprise  
**Severity: low**

Series cast appears in Looked-at with `character:series:…` ids. Good for exclude; may confuse if user never opened Series tab.

---

## 5. Call-site matrix (Bible injection)

| Caller | useBible / embed | contextText | series merge | chiclets accurate |
|--------|------------------|-------------|--------------|-------------------|
| Write | bibleContext | lookback | yes | no (all cast listed) |
| Rewrite | bibleContext | windowed | yes | no |
| Spark tools | bibleContext | selection | yes | no |
| Sensory | bibleContext | windowed | yes | no |
| Continuity | bibleFormat | passage | yes | no |
| Feedback | useBible true | **missing** | yes | no + wrong cast |
| Shrink | useBible true | **missing** | yes | no + wrong cast |
| Quick Edit | useBible true | **missing** | yes | no + wrong cast |
| Plugin | `{{bible}}` embed | windowed | yes | **empty** |
| Visualize | manual 600 | **missing** | yes | **empty** |
| Bible Suggest | direct format | **missing** + **no series** | **no** | n/a |
| Chat | formatForPrompt | recent | yes | n/a (system) |
| Draft/Canvas AI | useBible true | missing | yes | no |

---

## 6. What is working well (do not break)

1. **Mention matcher** — solid whole-token, multi-word, alias, mid-word reject; unit tested.  
2. **Main cast vs Supporting policy** — clear code + UI copy on alwaysInclude.  
3. **Plugin double-context avoidance** — explicit `useBible: false` after `{{bible}}` expand.  
4. **Series merge non-destructive** — project wins; prompt-time only; id prefix.  
5. **Portrait visible/hidden prompt split** — correct product direction; tests lock anti-essay.  
6. **Visualize honest CTAs** — local / hybrid-local / wrong provider / missing key.  
7. **Suggest propose→accept** — History + fillOrAppend; style empty-only.  
8. **Budgets** — prevent bible from dominating tokens when callers use slim.  
9. **Trust on apply** — plugins/feedback/shrink no Replace; outline/scenes confirm paths.  
10. **Grok + OpenAI image adapters** — isolated; shared `buildImagePrompt`; 4000 cap.

---

## 7. Priority fix list (implementation order)

| # | Sev | Finding | Effort | Notes |
|---|-----|---------|--------|-------|
| 1 | high | F2 Feedback/Shrink/QuickEdit pass `contextText` + slim | S | Same pattern as Continuity/pluginBibleBlock |
| 2 | high | F1 Chiclets = actually-included entities | M | Return chiclets from formatter |
| 3 | high | F12 Suggest uses `formatForPrompt` (series + context) | S | One-liner + test |
| 4 | medium | F7–F8 Premise/timeline chiclet coupling | S–M | Own chiclet ids or stop hijacking style/world-rules |
| 5 | medium | F28 Visualize: contextText from source; optional chiclets; drop double header | S | slice after format is OK if mention-gated first |
| 6 | medium | F31–F32 Portrait refine double Constraints + store visible prompt | S | Align with ImageRefEditor rawApi path |
| 7 | medium | F27 Visualize honor excludeFromAi | S | Match story tools |
| 8 | medium | F40/F28 Plugin + Visualize empty chiclets | S | After F1, set useBible path or attach chiclets manually |
| 9 | medium | F39 Hybrid routing for `plugin` | S | Add to HYBRID_ROUTABLE_TOOLS default local or cloud |
| 10 | medium | F4 Large locs without context | S | Gate or cap when context empty |
| 11 | medium | F20 Document / inject structured series timeline | Product | question |
| 12 | medium | F26 Align portrait auto-fallback with Visualize UI | S | Don’t auto-route visualize when tool map is local |
| 13 | low | F14 Suggest tool id `bible-suggest` not `write` | S | |
| 14 | low | F11 Label “in scene” → “in Story Bible” | S | |
| 15 | low | F33 Empty species UX nudge | S | |

---

## 8. Test gaps

| Area | Coverage now | Missing |
|------|--------------|---------|
| formatBible mention/slim/budget | strong unit | chiclet vs include set parity |
| mentionMatch | strong | possessives/hyphen names optional |
| mergeSeriesCodex | strong | formatForPrompt end-to-end with injectCodex false |
| suggest accept | unit | series merge in suggest; empty-only throw |
| portrait constraints | strong | double-suffix refine path; stored prompt stacking |
| plugin double-context | comment only | unit: `runPlugin` prompt has one “Context from Story Bible” |
| runVisualize gates | UI + resolveProvider | excludeFromAi; contextText mention in bibleHint |
| Feedback contextText | none | regression once fixed |
| ImageRefEditor vs CharactersTab refine | none | single constraint suffix |

---

## 9. File-level notes (quick reference)

### `formatBibleForPrompt.ts`
- Correct Q5 gate core.  
- Chiclet construction **over-lists**.  
- Premise↔style and timeline↔world-rules exclude coupling.  
- Slim mode drops plot bulk correctly.

### `bibleStore.ts`
- Series inject only in `formatForPrompt` / `chiclets` — good.  
- Suggest and any raw `data` formatters miss series.

### `suggestBibleField.ts`
- Trust OK; series + mention miss.

### `runVisualize.ts`
- Provider independence via router good.  
- Bible path is a stub (600 chars, no gate, no chiclets, no excludeFromAi).

### `imagine.ts` / `portraitPrompt.ts`
- Kind prefixes + species constraints good.  
- Keep visible prompt free of anti-anthro essays.

### `runStoryTools.ts` (`runPlugin`)
- **Correct** anti-double-context.  
- window + empty source + slim bible with contextText = best plugin-class pattern; Feedback/Shrink should copy it.

### `builtin.ts` / `pluginStore.ts`
- Templates consistently include `{{bible}}`.  
- Custom plugins localStorage-only (no project export) — separate concern.

### `mergeSeriesCodex.ts` / SeriesCodexPanel
- Merge policy solid.  
- Structured timeline vs freeform split is the main product ambiguity.

---

## 10. Audit verdict

| Subsystem | Soundness | Notes |
|-----------|-----------|-------|
| Mention-gate **core** | Strong | Breakage is **call-site omission**, not matcher bugs |
| Chiclets / Looked-at | Weak | Over-report; remove-after-gen UX; plugins/visualize empty |
| Series Codex inject | Strong for format path | Suggest bypass; structured timeline Write-only |
| Bible Suggest | Trust OK | Series hole; no mention context |
| Visualize gating | Strong UI/router | excludeFromAi + hybrid edge cases |
| Portrait constraints | Strong design | Refine double-suffix + stored API prompt |
| Plugin `{{bible}}` | **Fixed / correct** | Do not re-enable `useBible` without removing embed |

**Highest-impact engineering wins:** (1) pass `contextText`+slim on Feedback/Shrink/Quick Edit, (2) align chiclets with actual includes, (3) Suggest → `formatForPrompt` for series, (4) Visualize mention-aware bible slice + excludeFromAi, (5) de-dupe portrait constraint stacking.

---

*End of Wave 1 audit — Feature group 08. No code changes made.*
