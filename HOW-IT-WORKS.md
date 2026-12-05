# How DreamCatcher Works

**Complete product + engineering guide.** Every major surface, click path, AI prompt, and apply rule.

| | |
|--|--|
| **Stack** | Tauri 2 (Rust) + React / Vite / Zustand |
| **AI** | Frontend `callAI` → Ollama HTTP or cloud BYOK (Grok, OpenAI, Anthropic, Gemini, custom) |
| **Trust model** | AI lands in **History** (or Chat / Analyze Review). Manuscript is **not** silently rewritten except noted exceptions |
| **Code root** | `/home/davis/Documents/DreamCatcher` |

### Table of contents

1. [Big picture & trust model](#1-big-picture--trust-model)
2. [App shell, toolbar, selection, palette](#2-app-shell-toolbar-selection-palette)
3. [Shared generation pipeline](#3-shared-generation-pipeline)
4. [AI readiness & provider routing](#4-ai-readiness--provider-routing)
5. [Story Bible in prompts](#5-story-bible-in-prompts)
6. [Write tool](#6-write-tool)
7. [Rewrite tool](#7-rewrite-tool)
8. [Describe, Expand, Brainstorm, Related Words](#8-describe-expand-brainstorm-related-words)
9. [More selection tools](#9-more-selection-tools-sensory-shrink-quick-edit-feedback)
10. [Continuity Coach & Promise Tracker](#10-continuity-coach--promise-tracker)
11. [Story Tools](#11-story-tools)
12. [History apply rules](#12-history-apply-rules)
13. [Chat](#13-chat)
14. [Analyze Story](#14-analyze-story)
15. [First Draft / Scenes](#15-first-draft--scenes)
16. [Canvas](#16-canvas)
17. [World Map](#17-world-map)
18. [Visualize (images)](#18-visualize-images)
19. [Voice / STT](#19-voice--stt)
20. [Projects, series, import/export](#20-projects-series-importexport)
21. [Rust / Tauri backend](#21-rust--tauri-backend)
22. [Settings](#22-settings)
23. [Defaults cheat sheet](#23-defaults-cheat-sheet)
24. [Known quirks](#24-known-quirks)
25. [Source map](#25-source-map)

---

## 1. Big picture & trust model

```
You click a tool
  → UI freezes selection / opens panel
  → canUseAi gate (Ollama and/or cloud key)
  → domain runner builds system + user prompts
  → runGeneration  (most tools)
      or callAI    (Chat, Analyze passes, some helpers)
  → History card streams  (or Chat message / Analyze proposal)
  → You Insert / Replace / Copy / Confirm apply
```

| Layer | Responsibility |
|--------|----------------|
| **UI** `src/components/**` | Buttons, menus, panels, History cards |
| **Domain runners** `src/domain/tools/**`, chat, analyze | Prompts, card counts, ranges |
| **`runGeneration`** | Bible prepend, History pending → stream → complete |
| **`callAI` / router** | Local vs cloud vs hybrid + fallbacks |
| **Rust (Tauri)** | SQLite, Story Bible, secrets, images, STT, Ollama install — **not** LLM inference |

### Trust rules (summary)

| Feature | Silent mutate manuscript? |
|---------|---------------------------|
| Write, Rewrite, Describe, Expand, Brainstorm, Story Tools, Feedback, Continuity | **No** — History only |
| Analyze | **No** — Review modal, multi-select apply |
| Draft Generate Scenes | Auto only if scene list empty; else confirm |
| Draft full chapter | History only; opt-in creates new doc |
| Canvas outline → Bible | Confirm required |
| Canvas twist → board | Explicit History action |
| **World Map AI** | **Default auto-mutate board** (+ History + Undo); optional history-only |
| Chat Allow edits | Confirm dialog |
| Style sample (Suggest / Analyze) | **Fill empty only** — never overwrite |

---

## 2. App shell, toolbar, selection, palette

### 2.1 Root (`App.tsx`)

- `view === "home"` → Homepage; else EditorWorkspace  
- Always mounted: DependencyGate, ConfirmDialog, ToastHost, CommandPalette, ImageLightbox, BibleModal, Settings, Draft, Canvas, World Map, Story Tools, Recycling Bin, Promise Tracker, Analyze Review, Write settings, About, Find/Replace  

**Shell store:** `view`, focus mode, sidebar widths, `openTool`, `moreToolsSection`, `rightSidebarTab` (`history` | `chat`).

### 2.2 Editor layout

```
EditorTopBar  (home, project, Bible chip, save, export, settings)
ToolBar       (pins + More Tools + AI badge + pinned story tools)
ThreeColumn
  LeftSidebar   documents, Bible toggle, exclude-from-AI
  CenterEditor  TipTap manuscript
  RightSidebar  History | Chat
StatusBadge   AI readiness + Focus mode
```

### 2.3 Toolbar tools (all pin-able ids)

**Registry:** `src/domain/shell/toolbarToolRegistry.ts`  
**Default pins:** Write, Rewrite, Describe, Brainstorm  

| Id | Label | More group | Click intent |
|----|--------|------------|--------------|
| `write` | Write | writing | Open Write panel |
| `rewrite` | Rewrite | writing | Open Rewrite panel |
| `describe` | Describe | writing | Open Describe panel |
| `brainstorm` | Brainstorm | writing | Open Brainstorm panel |
| `firstDraft` | First Draft | storyMap | Draft panel |
| `canvas` | Canvas | storyMap | Canvas board |
| `worldMap` | World Map | storyMap | World Map panel |
| `analyze` | Analyze | aiReview | Analyze panel |
| `feedback` | Feedback | aiReview | Feedback section |
| `continuity` | Continuity Coach | aiReview | One-shot AI |
| `promiseTracker` | Promise tracker | aiReview | Promise panel |
| `expand` | Expand | selection | Expand panel |
| `quickEdit` | Quick Edit | selection | Quick Edit section |
| `shrinkRay` | Shrink Ray | selection | One-shot AI |
| `sensoryRewrite` | Sensory Rewrite | selection | One-shot AI |
| `visualize` | Visualize | visualize | Visualize panel |
| `plugins` | Story Tools | plugins | Story Tools panel (toolbar id kept for layout persistence) |

More Tools group order: writing → storyMap → aiReview → selection → visualize → plugins (Story Tools).

### 2.4 Selection menu

| Mode | Primary actions | Secondary (More) |
|------|-----------------|------------------|
| **Single word** | Comment, Describe, Quick Edit, Related Words, Brainstorm | — |
| **Sentence+** | Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm | Visualize, Feedback, Analyze, Continuity |

**Behavior highlights:**

- **Comment** → seeds Chat draft with quote; opens Chat tab  
- **Related Words** → immediate `runRelatedWords` → History  
- **Continuity** → immediate Continuity Coach  
- **Analyze** → Analyze panel scoped to selection  
- Selection **frozen** into `pendingSource` / spark pending so range survives menu dismiss  

### 2.5 Command palette (Ctrl/Cmd+K)

Home, Focus mode, Story Bible, Settings (+ AI / Data), Find & Replace, Export project `.zip`, Import, Draft, Canvas, World Map, Story Tools, Recycling Bin, Write, Rewrite, Analyze, Continuity (AI-gated), New project, About.

Footer: **API keys never included in exports.**

### 2.6 Status badge

| Mode | Ready when |
|------|------------|
| Local | Ollama connected |
| Cloud | Key for selected provider |
| Hybrid | Ollama **or** key |

Offline copy: *“Start Ollama or add a cloud API key (Cloud/Hybrid) in Settings → AI”*.

---

## 3. Shared generation pipeline

**File:** `src/domain/history/runGeneration.ts`

1. Resolve Story Bible: `bibleContext` if prebuilt, else `formatForPrompt`  
2. Build full prompt:  
   - with Bible: `{bibleBlock}\n\nUser request: {userPrompt}`  
   - without: `{userPrompt}`  
3. System:  
   - tool-supplied **or** default *“You are a fiction writing assistant. Write vivid, coherent prose.”*  
   - if Bible on **and** no custom system → append short continuity honor hint  
4. `history.addPending` with chiclets, optional `sourceFrom`/`sourceTo` (only if `to > from`)  
5. `callAI({ tool, prompt, system, stream, temperature, maxTokens, onToken })`  
6. Complete image or text card / fail / cancel  

**Multi-card tools** format Bible **once** per batch and pass `bibleContext` (avoids N× identical context).

---

## 4. AI readiness & provider routing

### 4.1 Readiness

**Files:** `src/ai/canUseAi.ts`, `connectionStatus.ts`

```
local  → ollamaConnected
cloud  → cloudKeyPresent
hybrid → ollamaConnected OR cloudKeyPresent
```

### 4.2 `callAI` flow (`src/ai/router.ts`)

```
resolveProvider(settings, input, readiness)
  forceProvider?
  mode local  → ollama
  mode cloud  → cloudProviderId
  mode hybrid → hybridToolSource[tool] ?? default
    local-mapped + Ollama down + key → cloud (pre-call)
    cloud-mapped + no key → FAILS LOUD (no silent Ollama)
visualize? → image path only (Grok or OpenAI)
ollamaChat | runCloudChat
  hybrid errors → fallback other side (except VisualizeNeedsGrok / Abort / missing-key)
```

**Missing-key honesty:** if the hybrid tool map routes a tool to Cloud and no key is configured for that provider, the call **fails loud** with an actionable error (add a key for that provider, or change the hybrid map / switch mode) — it does **not** silently complete on Ollama. This is distinct from the Ollama-down-with-key fallback above, which stays visible via the per-card provider chip.

### 4.3 Hybrid defaults (`DEFAULT_HYBRID_TOOL_SOURCE`)

| Tool | Default |
|------|---------|
| write, rewrite, chat, brainstorm, describe, expand, analyze, continuity | **local** |
| draft, feedback, visualize | **cloud** |

Unlisted tools (plugin, worldmap, canvas, sensory, quickEdit…) → **local**.

### 4.4 Adapters

| Provider | Adapter | Notes |
|----------|---------|--------|
| Ollama | `ollamaChat` | `/api/chat`, NDJSON stream |
| Grok | OpenAI-compat @ `api.x.ai/v1` | |
| OpenAI / Custom | `openaiCompatChat` | |
| Anthropic | `anthropicChat` | system top-level field |
| Gemini | `geminiChat` | `systemInstruction` |
| Images | `imagineWithGrok` / `imagineWithOpenAI` | Visualize only |

**Secrets:** OS keyring (`com.dreamcatcher.desktop`) with one-time migrate from legacy `secrets.json` → `.migrated`; file fallback (mode 0600) if Secret Service unavailable. Cloud HTTP goes through the Rust AI proxy — the WebView never reads keys. Never in settings store or a project `.zip`.

### 4.5 Prose Mode honesty

Prose Mode = **craft text in the user prompt**, not a cloud model switch.  
Optional: when auto-model is on, prefer installed Ollama tags per mode (`proseModeModels.ts`).  
UI says “Will run: Local · {model}” or “Cloud · {provider}” via real routing.

### 4.6 Ollama setup

Settings → AI: detect, guided install, hardware model catalog (`llama3.2:1b` … `llama3.1:70b`), pull progress, ensure running. Tauri `ollama_*` commands; chat still hits Ollama HTTP from the frontend.

---

## 5. Story Bible in prompts

**Files:** `formatBibleForPrompt.ts`, `bibleStore.ts`, `domain/bible/types.ts`

### 5.1 Data model (high level)

- **overview:** braindump, genre, subgenre, styleSample  
- **characters:** name, aliases, role, species, humanoidForm, personality, appearance, relationships, alwaysInclude, protected, portraits  
- **world:** locations, magicRules, timeline  
- **plot:** synopsis, beats, scenes, outlineChapters (optional `documentId`, pov, tense)  
- **keyDetails**, soft-delete **trash**  
- **enabled** toggle: “Use in ALL generations”

### 5.2 Full vs slim

| Mode | Default max words | Drops |
|------|-------------------|--------|
| **full** | 1500 | — |
| **slim** | 900 | style, premise, synopsis, beats, outline |

**Field caps (examples):** style 400w, personality 80 chars, synopsis 200w, max 40 characters / 30 locations, aliases `aka …`.

**Character include:** main-cast roles or `alwaysInclude` or name/alias **mention** in `contextText`.  
**Locations:** mention-gated when list is large.

### 5.3 Chiclets

Style, genre, each character/location, world-rules, key-detail lines — shown on History; can exclude for regenerate/continue.

### 5.4 Bible Suggest

System: *help fill Story Bible fields… plain text only*.  
User: field name + existing + Bible ≤2500 chars + selection ≤1600.  
History card → Accept appends/fills (style fill-empty only).

### 5.5 CSV import

Characters: name, role, personality, appearance.  
Locations: name, notes. Non-destructive (skip duplicates).

---

## 6. Write tool

**Files:** `runWrite.ts`, `writeSettingsLogic.ts`, `toneShiftPrompt.ts`, `proseModeHints.ts`, `assembleChapterContinuity.ts`, `assemblePriorBookContinuity.ts`

### Entry points

Toolbar Write (primary = Auto; menu for Guided / Tone), More Tools, Command palette, History **Keep & continue**, empty-doc chips.

### System (`WRITE_SYSTEM_PROMPT`)

```
You are a fiction writing assistant. Write vivid prose only. Do not explain your choices.
Continue seamlessly from the recent prose; keep names, relationships, and world rules consistent.
Honor prior Chapter Continuity and series (prior-book) facts when provided.
Match the requested prose craft profile and established style.
```

### User prompt stack (Auto / Guided)

1. Prose Mode craft line (Literary / Commercial / Clear & Direct / Experimental)  
2. `Creativity: 0.xx`  
3. `Target length: about N words`  
4. Optional Key details  
5. Optional `variant i of N`  
6. Mode line (Auto continue / Guided instruction)  
7. Prior-book series block (if enabled)  
8. Chapter Continuity block (if any)  
9. `Recent prose (continue from the end): """…"""` or empty-doc opening  

### Tone Shift

| Submode | Label | Behavior |
|---------|-------|----------|
| **Continue in tone** | `Write • Tone Shift · Continue` | New prose from lookback + tone tags |
| **Restyle selection** | `Tone Shift • Restyle` (`tool: toneRestyle`) | Rewrite selection in tone; **Replace** allowlist; windowed + Partial badge on long selections, same policy as Rewrite |

Tone tags include: Ominous, Fantastical, Fast-Paced, Upbeat, Romantic, Gothic, Hemingway-style, custom freeform, etc.

### Defaults

| Setting | Default |
|---------|---------|
| cardCount | 3 (1–5) |
| length | 150 words (presets 50/150/300/custom 40–600) |
| creativity | 0.7 → temp `0.3 + c×0.7` |
| lookback | **1800** words |
| useStoryBible | true |
| proseMode | Literary (`muse-1.5`) |
| maxTokens | `max(120, round(words × 2.2))` |

**Slim Bible** when lookback ≥ **400** words.

### Chapter continuity header

```
## Chapter Continuity (prior linked chapters)
Use these earlier chapters for plot, character, and world continuity only.
Do not rewrite or summarize them back; continue consistently from recent prose.
```

Budget ~**20 000 words / 25 docs** (newest-first fill). When **cardCount > 1**, continuity is auto-tightened (~half words/docs + half prior-book budget) so multi-card batches do not resend full ~20k × N.

Empty-doc chips (e.g. “Generate 3 Openings”) pass a **one-shot** `cardCount` override — they do **not** permanently change Write settings.

### Apply

- **Insert** at cursor (not Replace)  
- **Keep & continue** → insert + Auto Write with chiclet excludes  
- Docs with `excludeFromAi` skip lookback  

---

## 7. Rewrite tool

### System

```
You are a fiction rewriting assistant. Return only the rewritten prose.
Preserve character voice, continuity, and Story Bible facts while applying the rewrite task.
```

### Builtin presets (label → instruction)

| Label | Instruction |
|-------|-------------|
| Rephrase | Rephrase while preserving meaning and voice |
| Shorter | Shorter and tighter without losing key meaning |
| Longer | Expand with richer detail, stay on point |
| More Descriptive | Vivid description and concrete imagery |
| Show, not Tell | Dramatize via action, sensory detail, dialogue |
| More Inner Conflict | Heighten doubt and contradictory desires |
| More Intense / Emotional | Intensify stakes without melodrama |
| Add Dialogue | Natural dialogue that advances the moment |
| Change Tone / POV | Shift tone and/or POV |
| Sensory Focus | Strong sensory focus (five senses) |
| Author Style | Distinctive literary style (Hemingway / Gothic / Romantic as fits) |

Custom presets supported. Length mode: same / shorter / longer. Optional tone tags: Darker, Lighter, Formal, Casual, Urgent, Intimate.

### Runtime

1. Resolve source (selection / pending / **cursor sentence expand**)  
2. Store the full selection range; when the prompt is windowed, **also** store the window range (`windowFrom`/`windowTo`) actually sent to the model  
3. **Window prompt** to first ~**1200** words; soft-warn if ≥**6000**; card is marked **Partial** whenever the source was truncated  
4. Slim Bible if original ≥400 words  
5. `cardCount` cards (default 3), temp **0.75**  
6. `beforeSnippet` = **window text sent to the model** when truncated, else the full original; purple wordDiff on complete

### Apply

**Replace**, Insert before / Insert after range, Preview, Edit version — all range-aware. When a card is **Partial**, Replace/Preview target the **window only** — they never wipe the unsent tail of the original selection (see [§12 History apply rules](#12-history-apply-rules)).

---

## 8. Describe, Expand, Brainstorm, Related Words

**Files:** `runSpark.ts`, `selectionBudget.ts` (`sparkSystemPrompt`), `sparkSettings.ts`

### System prompts (exact intent)

| Tool | System focus |
|------|----------------|
| **Describe** | Vivid description only; ground in selection + Bible |
| **Related words** | Synonyms / short alternatives only |
| **Expand** | Expanded passage only; preserve plot/voice |
| **Brainstorm** | **One** concrete idea only |

### Describe presets

| Id | Label |
|----|-------|
| five-senses | 5 Senses + Metaphor |
| visual-only | Visual Only |
| emotional | Emotional / Inner State |
| sensory-action | Sensory + Action |
| related-words | Related Words / Synonyms |

Senses: sight, smell, taste, sound, touch, metaphor. Tags: “Make it poetic”, “Make it gritty”.  
Default cards **3**, intensity **0.7**. Temp `0.4 + intensity×0.55`. Selection **required** (no cursor expand).

### Expand presets

Flesh out pacing · Add dialogue · Slow the scene · Sensory detail · Heighten tension · Extend into next beat.  
Default cards **3**, length slider, keepTone. maxTokens scales with selection (cap 2400). Replace allowlist; windowed + Partial badge on long selections, same policy as Rewrite.

### Brainstorm categories

Dialogue, Characters, World Building, Plot Points, Names, Places, Objects, Descriptions, Article Ideas, Tweets, Something Else.  
Default cards **3** (1–6). Temp 0.9 (surprise 1.05). maxTokens 280.  
**Apply:** Keep / Use in scene / Add to Bible — **not** Replace.

### Related Words

Word selection menu → Describe with `related-words` preset + related-words system.  
**Always 1 card** (single micro-task). Copy/Insert only — Replace hidden for all Describe tools.

---

## 9. More selection tools (Sensory, Shrink, Quick Edit, Feedback)

**File:** `runStoryTools.ts`

### Sensory Rewrite

System: sensory enrichment rewrite only.  
User: *Rewrite with stronger sensory detail… Original: """…"""*  
Replace allowlist + Preview + wordDiff. Windowed + Partial badge on long selections, same policy as Rewrite.

### Shrink Ray

No custom system (default + Bible hint if on).  
User: *Summarize this chapter/passage into numbered story beats…*  
maxTokens **500**, temp **0.4**. Insert only.

### Quick Edit

```
Apply this edit instruction exactly:
{instruction}

Original:
"""
{text}
"""

Output only the edited text.
```

Temp **0.55**. Replace allowlist. Windowed + Partial badge on long selections, same policy as Rewrite.

### Feedback

*Give a 5-point critique (clarity, character, pacing, prose, emotional impact)…*  
maxTokens **700**, temp **0.5**. Insert notes only.

---

## 10. Continuity Coach & Promise Tracker

### Continuity system (full)

```
You are a continuity editor for fiction. Do not rewrite the passage.
Do not invent fixes as new prose. Do not invent plot to "repair" gaps.
Output markdown with these sections exactly:

## Contradictions
## Continuity flags
## Open questions
## Author asks
…
```

Passage = last ~**1100** words. Slim Bible max **700**. Temp **0.35**.

### Promise Tracker

- History Continuity card → **Track promises**  
- Extracts bullets under Open questions + question-like lines  
- Panel: open/resolved checklist — **never** mutates manuscript  

---

## 11. Story Tools

**Code-only catalog** (`src/domain/storyTools/builtin.ts`): Beta Reader, Talk to Character, Novel to Screenplay, Find Plot Holes, Poem in Character Voice, Reader Reaction, Raise the Stakes, Chapter Summary, Inner Monologue, World Detail Pass, Dialogue Polish, Title Ideas.

End users **cannot** create or import prompt templates — new tools are added by developers in source. Favorites/pins persist; project zip never carries custom prompt defs.

**Runtime:** `runStoryTool(id)` resolves **only** from the builtin catalog → substitute `{{selection}}` and `{{bible}}` (slim 700w) →  
`useBible: false` on `runGeneration` (Bible already embedded) →  
System: *“You are a fiction writing assistant. Be concrete and useful.”*  
History tool id remains `plugin` (Insert only — not on Replace allowlist).

---

## 12. History apply rules

**Files:** `historyApply.ts`, `HistoryCardView.tsx`, `textDiff.ts`

### Replace allowlist

`rewrite` · `expand` · `sensory` · `quickEdit` · `toneRestyle`

Describe is **demoted** — Describe/Related Words cards offer Copy/Insert only, never Replace (a description is not a safe drop-in prose replacement).

### Window-range Replace + Partial badge

When a selection is windowed for the prompt (see [§7 Rewrite tool](#7-rewrite-tool) `Runtime`), Replace/Preview only ever target the **window that was actually sent to the model** — the first ~N words, tracked as `windowFrom`/`windowTo` on the card. They never touch or wipe the unsent tail of a long selection. Truncated cards show a **Partial** badge; `beforeSnippet` is the window text (not the full original) whenever the source was windowed. This applies uniformly to every tool on the Replace allowlist: Rewrite, Expand, Tone Restyle (Restyle selection), Sensory, and Quick Edit.

### Fail-closed Replace (no live-selection fallback)

Before Replace/Preview, the live document text at the card's range is rechecked against the card's `beforeSnippet` (and the card's `sourceDocumentId` against the active document). If the range is missing, out of bounds, stale (source edited since generation), or belongs to a different document, Replace **blocks** with a message (e.g. “Source changed — re-select text and regenerate”) instead of silently falling back to whatever is currently selected live in the editor.

### Live card ranges (session-only)

The open chapter's editor has **one** transaction listener (`src/domain/history/rangeTracker.ts`, attached in `DocumentEditor`) that maps the range of every History card anchored in that chapter through each edit (`tr.mapping`) — another card's Insert before / after / Replace, ordinary typing, Undo / Redo. So sibling cards (same run, or anything else anchored in the chapter) keep a valid range and their Replace / Preview keep working after the text around them changes. The mapping is exact (no search); Replace / Preview still never relocate:

- Text inserted exactly at the anchored text's start lands before it, at its end after it.
- An edit that removes the anchored text's first or last character (its own Replace, deleting it, a larger replace around it) **freezes** the range: the card refuses until its text is back. A frozen range remembers where that edit started and its offset from there, and that point still follows edits elsewhere (typing above), so it revives exactly where the text returns (Undo, Redo) — still never a search (`src/lib/trackedRange.ts`). Replace / Insert clear an active Preview first.
- An edit strictly inside the anchored text is mapped, and the integrity check refuses (“Source changed”) until it is undone.
- Whole-document reloads (chapter switch, DB reload, Draft, Cleanup, Find & Replace) are not mapped; cards keep their last range and the integrity check decides.

Live ranges live in memory only (not the store, not disk); after a restart a card starts again from its stored generation-time range. A live range only applies while the card's stored range is the one it was derived from. Older cards without a `sourceDocumentId` are tracked in the chapter where their stored range holds exactly their text at the first edit (the same exact check Replace already relies on for them), and only while that chapter is open; otherwise they keep their stored range.

**The inline Preview is never saved.** Preview does not change the document: the original text stays in the chapter (hidden) and the rewrite is drawn in its place as a purple, read-only highlight — a ProseMirror decoration (`src/lib/rewritePreview.ts`), themed in all 13 themes (`--dc-rewrite-fg/bg/edge`). Showing or clearing it is not an edit and not an Undo step, so autosave, Cmd/Ctrl+S, the crash-recovery journal, chapter switch / Home / quit flushes, exports and AI context only ever see the original (plus whatever you typed around it); Clear preview never deletes anything. The Preview follows typing around it (exact mapping, kept in the plugin's own state so the highlight is never stale; Undo while previewing undoes your edits, not the Preview). It closes by itself — and its card says so — when you leave the chapter (switch, Home, quit: “Preview closed when you left the chapter — original kept”), when the chapter is reloaded, or if the hidden original itself is edited. A Preview spanning paragraphs reads as one line — the rest of the last paragraph continues right after the purple rewrite, exactly as Replace will join it (paragraphs wholly inside it are hidden). One Preview at a time; Preview on another card switches to it. To edit the rewrite, Replace it and then edit.

### Actions

| Action | When |
|--------|------|
| **Replace** | Allowlisted + prefer stored range if `to > from`; else live selection |
| **Insert before** | Same cards as Insert after (rewrite-class, expand, Related Words pick) with a valid range. Lands immediately before the original text (never mid-word, one space where words meet), one Undo step. Same anchor checks as Insert after (same chapter → stored range → unique re-anchor → refuse with Insert at cursor / Copy). After the insert the card's live range (and every sibling card's) follows the original text, and back again on Undo, so Replace / Preview still work (never a search); a re-anchored insert records nothing extra. Straight quotes get the same spacing as curly ones (no space inside an opening `"`) |
| **Insert after** | Rewrite-class / expand / Related Words pick with valid range (a card without a stored range shows plain **Insert**, which inserts at the cursor) |
| **Insert** | Write, Feedback, Continuity notes, Story Tools, Shrink… |
| **Preview** | Purple read-only highlight of the rewrite in place of the original; needs valid range. Never changes the document (never saved / journaled / exported); closes itself on chapter switch, Home, quit or reload and the card says so (see Live card ranges) |
| **wordDiff** | Only when `status === complete`; LCS skipped if n×m > 50 000 |
| **Streaming** | Plain text (no LCS per token) |

---

## 13. Chat

**Files:** `sendChatMessage.ts`, `chatEditActions.ts`, `chatBibleContext.ts`, `ChatPanel.tsx`

### System assembly

1. DreamCatcher Chat role  
2. Don’t invent contradicting Bible facts  
3. Allow-edits protocol **or** chat-only  
4. Project name  
5. Story Bible (slim 900w default / full 1500w toggle; **always injected in full every turn** — a content hash is tracked per-thread for format-cache/metrics only, it never elides or omits Bible facts from the live request)  
6. Recent editor ~300 words (skipped if `excludeFromAi`)  

### History in prompt

Last **12** messages × **700** chars; strip assistant JSON fences.

### Allow edits actions (confirm required)

`insert_editor` · `set_style` · `append_timeline` · `append_synopsis` · `add_character` · `add_location`  

**Insert into editor** uses `proseForEditorInsert` (never dumps raw ```json fences).

---

## 14. Analyze Story

### UI

Scope: selection / document / documents / project.  
Depth: quick / deep. Surfaces: bible, style, canvas, draft, worldMap.

### Chunking

| Depth | Target words | Overlap |
|-------|--------------|---------|
| quick | 1800 | 120 |
| deep | 1000 | 80 |

Chapter-aligned. All chunks processed (hierarchical flag is metrics-only).

### Pass systems

| Pass | Role |
|------|------|
| **A** | Extract JSON facts from this chunk only (characters, locations, beats, geography…) |
| **B** | Synthesize overview + styleSample from entities + excerpts |
| **C** | Pack themes / journeys (deep + canvas when sparse) |

Repair: one retry on invalid non-empty JSON. Late chunks: tighter entity brief (600w after index ≥5).

### Apply

Review modal tabs → multi-select → merge Bible / Canvas / Draft / World Map / tones.  
Non-destructive: fill empty, append, create. Style never overwrites.

---

## 15. First Draft / Scenes

### Scenes

Generate Scenes:

```
Propose 3–6 ordered scenes… from outline context
Output JSON only: {"scenes":[{title,pov,tense,location,beat}]}
```

System: *You plan fiction scenes…* Temp 0.55, maxTokens 900.  
Apply: replace if empty; confirm if non-empty.

### Full chapter

```
Write a full chapter following these scenes in order.
{proseMode} {extraInstructions} {Chapter Continuity}
Scenes: …
Match Story Bible… Output only chapter prose…
```

System: *You are a novel drafting engine…* Temp 0.75, maxTokens 2800.  
Default History only; optional new chapter document.

**Word estimate:** `min(6000, scenes×700 + min(800, extra/4))`.

---

## 16. Canvas

- Card kinds: character, beat, theme, note, image  
- Drag, edit, soft-delete, double-click → insert into editor  
- **Generate Twist** → History → Apply as beat card  
- **Generate Outline** → JSON chapters → History **Confirm** → Bible outline (never silent)  
- Nearby cards (<280px) treated as related for outline AI  

---

## 17. World Map

### Data

Nodes (locationId + x,y), edges (kind: road|sea|portal|other + **how** required), journeys, viewport, optional background.

### AI system

```
You are a fiction world-map layout assistant. Reply with valid JSON only…
Every travel edge MUST include kind and how…
```

Commands: Layout, Journey, Arrange & connect.  
**Apply:** default **auto** (mutate + History + Undo) or **history-only**.

---

## 18. Visualize (images)

- Not text-`canUseAi`; needs Grok or OpenAI image provider  
- Kinds: scene / portrait / cover (prompt prefixes)  
- Bible often capped; image History cards → insert / refine / repo  
- Character portraits: extra anti-anthro constraints unless humanoid  

---

## 19. Voice / STT

**Independent of AI keys.**

```
Mic → capture → Whisper (frontend Transformers) or Vosk (Tauri)
  → clean transcript → insert at frozen anchor (editor / textarea / chat)
```

Modes: toggle / hold / autostop. Optional auto-send dictated chat.  
Models: `tiny.en` / `base.en` / `small.en`; Vosk optional low-RAM.

---

## 20. Projects, series, import/export

### Documents

SQLite via Tauri. Soft-delete → Recycling Bin.  
**`excludeFromAi`:** never in Analyze corpus, multi-doc lookback, or Chat recent text.

### Series

Homepage grouping, shared Codex, book synopses, prior-book continuity for Write/Draft when inject flags on.

### Import

project `.zip` / json · manuscripts txt/md/docx/pdf/rtf · Bible CSV · series JSON.  
Legacy `.doc` rejected.

### Export project `.zip`

Includes: project, docs, Bible, History (no data-URL images), Canvas, story-tool favorites/pins (ids only), image files.  
**Never:** API keys (`assertNoSecrets`).

---

## 21. Rust / Tauri backend

| Domain | Commands (summary) |
|--------|---------------------|
| Projects/docs/Bible | CRUD, soft-delete restore/purge, excludeFromAi, get/save story bible |
| Secrets | set/get/has/clear keys |
| Images | list/save/read/delete/restore |
| STT | capture, devices, Vosk, models |
| Ollama | detect, install, ensure running, logs |
| Deps / hardware | system check, install preview, probe |
| Export | write file under `exports/` |

**Not on backend:** chat completions, Analyze passes, Whisper inference, History/Canvas/Series stores.

**Paths:** `~/.local/share/DreamCatcher` (db, secrets, exports, models) · `~/.cache/DreamCatcher` (STT sessions).

**CSP:** `connect-src` is ipc/loopback plus a Hugging Face allowlist for `@xenova/transformers` (Whisper) model downloads — no bare `https:`; see `AGENTS.md` Security residuals for the exact list and rationale.

**Custom provider hosts (SEC-001):** the Custom OpenAI-compatible Base URL must be https to a built-in vendor host or an exact entry in Settings → AI → **Trusted custom hosts**, or http(s) to loopback (`localhost` / `127.0.0.1`, no entry needed). The Base URL field keeps a draft while you type and validates + saves on Enter, blur or when Settings closes; a refused value is named with the reason (`cloudBaseUrlRejection`) and the field keeps showing the Base URL still in effect, with a warning when none is saved or the saved one would not connect. Trusted-host entries are canonical exact hostnames only: IP literals (LAN, `169.254.x.x`, IPv6, numeric shorthands), `.local`, cloud-metadata hosts, URLs / ports / paths / wildcards and loopback are dropped on save and when older saved settings load, with an inline "Not saved" note naming each entry and why (`sanitizeTrustedHosts` in `src/domain/security/urlAllowlist.ts`). The Rust proxy applies the same rule (`sanitize_trusted_hosts` in `src-tauri/src/ai/url_allowlist.rs`) before matching, and never sends `Authorization` over `http://`.

---

## 22. Settings

| Tab | Contents |
|-----|----------|
| Account | Local display name |
| Appearance | Theme, font, spacing, word count, indent |
| AI & Models | Mode, Ollama setup, cloud providers/keys, hybrid per-tool map, temp/maxTokens, Analyze chunk size |
| Voice | Engine, Whisper size, mic, hold/toggle/autostop, cleanup, debug WAV |
| Shortcuts | Static cheatsheet |
| Data | Export/import, series, Bible CSV, clear history |
| About | Version / credits |

Defaults: `defaultTemperature` **0.7**, `defaultMaxTokens` **800** (clamped 0–1.5 / 64–4096).

---

## 23. Defaults cheat sheet

| Tool | Cards | Temp | maxTokens (typical) |
|------|-------|------|---------------------|
| Write | 3 | ~0.79 | words×2.2 |
| Rewrite | 3 | 0.75 | ×2.5–5 of window (capped) |
| Describe | 3 | intensity-based | ~220–420 |
| Expand | 3 | 0.75 | up to 2400 |
| Brainstorm | 5 | 0.9 | 280 |
| Feedback | 1 | 0.5 | 700 |
| Shrink Ray | 1 | 0.4 | 500 |
| Continuity | 1 | 0.35 | ≤1200 |
| Draft scenes | 1 | 0.55 | 900 |
| Draft chapter | 1 | 0.75 | 2800 |
| Chat | — | 0.7 | 800 |
| Selection window | — | — | first **1200** words |
| Soft-warn selection | — | — | ≥**6000** words |
| Slim Bible gate | — | — | ≥**400** words lookback/selection |

---

## 24. Known quirks

1. **Long Rewrite / Expand / Tone Restyle / Sensory / Quick Edit:** model only sees the **windowed head** (~1200w); truncated cards show a **Partial** badge and Replace/Preview update the **window range only** — they never wipe the unsent tail. A full-range rewrite of a long selection requires re-running on a shorter piece (or waiting on the chunked multi-pass rewrite in P3-16).  
2. **Replace without a valid range:** fail-closed — blocks with a message (stale/missing/wrong-document range) instead of falling back to the live selection.  
3. **Hybrid fallback:** an Ollama-down + cloud-key case can switch Ollama → cloud with a visible provider chip. A **missing cloud key** on a cloud-mapped hybrid tool **fails loud** instead (add a key or change the map/mode) — it does not silently drop to Ollama.  
4. **World Map** default **auto-applies** board changes (per-project mode; History-only available).  
5. **Prose Mode** does not switch cloud model SKUs.  
6. Some tools (Bible suggest, chapter titles) use tool id `"write"` for hybrid routing.  
7. Story Tools (`plugin` history id) / sensory / quickEdit → hybrid-routable where mapped; unlisted tools default local.  

### Fixed (Wave A/B/C) — no longer open gaps

- **2026-08-08 trust patch:** window-range Replace + Partial badge (Rewrite/Expand/Tone Restyle/Sensory/Quick Edit); fail-closed History Replace (no live-selection fallback); hybrid missing-key fails loud (no silent Ollama).  
- Chat Bible **always injected** every turn (no “unchanged” hash elision); Chat **Cancel**/`AbortController`.  
- Unlinked chapter continuity injects **nothing** (no spoilers from future outline chapters).  
- History provider/fallback **chip** on every completed card; canonical status pills (`Hybrid · Local ready` / `Hybrid · Cloud ready`).  
- Draft Generate Scenes **History Apply/Replace/Append** with Confirm (generic Insert-JSON path demoted).  
- Related Words / Describe **range freeze** and **single-card** Related Words.  
- Brainstorm **floating panel** entry + card count **1–6 default 3**.  
- Write lookback **~1800 before cursor** (not 400–600).  
- Dual **Tone Shift**: Continue in tone vs Restyle selection.  
- Describe **Replace demoted** (Copy/Insert).  
- Multi-card Write **continuity budget tighten**.  
- Empty-doc chips **one-shot cardCount**.  
- Toolbar Sensory / Continuity / Shrink / Feedback **one-shot source freeze**.  
- STT honest offline status + smart TipTap spacing.  
- Project **purge detaches series**; import **purges** bootstrap Untitled (not soft-delete).  
- Chat **thread list** + near-cap warn.  
- Project zip optional **draft / world map / series membership**.  

---

## 25. Source map

| Concern | Path |
|---------|------|
| App root | `src/App.tsx` |
| Toolbar registry | `src/domain/shell/toolbarToolRegistry.ts` |
| Selection menu | `src/components/selection/SelectionMenu.tsx`, `DocumentEditor.tsx` |
| Generation | `src/domain/history/runGeneration.ts` |
| Router / providers | `src/ai/router.ts`, `resolveProvider.ts`, `types.ts` |
| Bible format | `src/domain/prompt/formatBibleForPrompt.ts` |
| Write | `src/domain/tools/runWrite.ts` |
| Rewrite | `src/domain/tools/runRewrite.ts` |
| Spark tools | `src/domain/tools/runSpark.ts`, `selectionBudget.ts` |
| Story tools | `src/domain/tools/runStoryTools.ts` |
| Continuity | `src/domain/tools/buildContinuityPrompt.ts` |
| Chat | `src/domain/chat/sendChatMessage.ts` |
| Analyze | `src/domain/analyze/runAnalyzeStory.ts`, `buildAnalyzePrompt.ts` |
| World Map AI | `src/domain/worldmap/runWorldMapAi.ts` |
| History UI | `src/components/sidebar-right/HistoryCardView.tsx` |
| Story Tools | `src/domain/storyTools/builtin.ts` |
| STT | `src/domain/stt/*`, `src-tauri/src/stt/*` |
| Export/import | `src/domain/export/*`, `src/domain/import/*` |
| Tauri entry | `src-tauri/src/lib.rs` |
| Paths / secrets | `src-tauri/src/paths.rs`, `secrets.rs` |

### Deep-dive companions (even more detail)

| Doc | Contents |
|-----|----------|
| [`docs/how-it-works/01-writing-tools-prompts.md`](docs/how-it-works/01-writing-tools-prompts.md) | Every writing tool system string, full preset tables, defaults, apply rules |
| [`docs/how-it-works/02-ai-routing.md`](docs/how-it-works/02-ai-routing.md) | canUseAi, callAI, hybrid map, adapters, Ollama catalog, secrets |
| [`docs/how-it-works/03-bible-analyze-draft-maps.md`](docs/how-it-works/03-bible-analyze-draft-maps.md) | Bible budgets, Analyze passes, Draft, Canvas, World Map, Promises |
| [`docs/how-it-works/04-shell-chat-stt-backend.md`](docs/how-it-works/04-shell-chat-stt-backend.md) | Shell, selection menu, Chat, STT, import/export, Tauri IPC |

### Related product docs

- `docs/plans/HOW-IT-SHOULD-WORK.md` — product intent  
- `docs/architecture/` — architecture notes  
- `docs/TRACKER.md` — implementation status  

---

*Expanded from four parallel codebase research agents + live source. Prompt strings are templates; filled payloads depend on your project, selection, and Bible.*
