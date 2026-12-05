# DreamCatcher — How It Should Work

**Status:** Product behavior specification (engineers + design)  
**Audience:** Implementers fixing parity gaps and anyone building new tools  
**Principles:** non-destructive · offline-first · delightful · minimal bookkeeping · AI reduces cognitive load  

This document defines **intended end-user behavior**, not merely current code. Where the app already matches, treat this as the acceptance contract. Where it does not, treat each § as a fix target.

Related: [Design Spec](../superpowers/specs/2026-07-12-dreamcatcher-design.md) · [Architecture](../architecture/ARCHITECTURE.md) · [Analyze Story](../architecture/analyze_story.md)

---

## 0. North star

DreamCatcher is an **offline-first writing partner**. The writer stays in control of the manuscript at all times. AI never silently rewrites prose. Every generative act is a **proposal** the writer can accept, edit, ignore, or discard.

The mental model is always:

```
Intent → Propose → Review → Apply (or not)
```

Not:

```
Click → Manuscript mutated
```

Exceptions that create or fill documents (e.g. **Generate Full Chapter**) are explicit, labeled, and reversible via history / soft-delete — never surprise overwrites of the open chapter.

---

## 1. Trust loop (propose / history / apply)

### 1.1 The loop

| Step | What happens | Who owns it |
|------|----------------|-------------|
| **1. Intent** | Cursor placement, selection, or panel settings | Writer |
| **2. Propose** | Tool runs; streaming fills one or more **History cards** | App + AI |
| **3. Review** | Cards show output, context used (chiclets), optional before-snippet / purple diff | Writer |
| **4. Apply** | Insert, Replace, Copy, Keep & continue, Add to Bible, Track promises, etc. | Writer (explicit) |
| **5. Persist** | Document autosave; History retained; Bible only if writer applied | App |

### 1.2 Non-negotiable rules

1. **Manuscript is sacred.** No tool mutates the open document body unless the writer clicks an apply action (or confirms a full-chapter generate that creates a **new** document).
2. **History is the inbox.** Every text/image generation lands as a card in the right rail (pending → streaming → complete | error | cancelled).
3. **One shared cancel.** Multi-card batches share one abort; Cancel stops the whole batch cleanly.
4. **Failures are visible.** Errors become failed cards with retryable messaging — never silent no-ops.
5. **Offline is honest.** If AI is unavailable, tools grey out or show amber banners with a Settings CTA (see §9). Never pretend a generation ran.
6. **Bible is opt-in context.** Master Story Bible toggle + per-tool “Use Story Bible” govern injection. Chiclets show what was “looked at”; removing a chiclet excludes it on Keep & continue.
7. **Analyze is propose → review → apply.** Same trust loop for Story Bible / Canvas / Draft / World Map population (never auto-apply after import).

### 1.3 Source freeze

When the writer opens a tool from a selection (or selection menu), the app **freezes** the selection into `pendingSource` (`text`, `from`, `to`) **before** the floating menu dismisses and selection collapses.

Resolve order for every selection-sensitive tool:

1. Exact live selection (if still present)
2. Frozen `pendingSource` (rewrite store or spark store as appropriate)
3. Optional cursor-expand only when the tool explicitly allows it (e.g. Write-like “continue from here”)
4. Else: clear error — “Select text first” — never a silent empty generation

Document switch clears pending sources.

### 1.4 Apply semantics (default)

| Action | Behavior |
|--------|----------|
| **Insert** | Paste at cursor; for Rewrite/Expand with source range → **insert after** the source range |
| **Replace** | Replace source range if known; else replace current selection |
| **Copy** | Clipboard only; manuscript unchanged |
| **Preview** | Shows the rewrite in place of the source range as a purple, read-only highlight (a decoration — the document is not changed, nothing is saved); clearable; commits only via Replace/Insert |
| **Keep & continue** | Insert card text, then immediately run Write Auto excluding removed chiclets |
| **Add to Bible** | Route brainstorm (or similar) idea into Bible via category — never auto |
| **Track promises** | Continuity cards only — parse advisory items into Promise tracker |

**Continuity Coach** is advisory: prefer Copy / Track promises; **suppress Replace** so critiques never overwrite prose by accident.

---

## 2. Selection menu (word vs sentence+)

Floating pill appears above a non-empty selection. Mode is derived from `isSingleWordSelection(text)`.

### 2.1 Word mode (single word / short token)

| Action | Result |
|--------|--------|
| **Comment** | Open comment / note affordance on selection (local annotation; no AI required) |
| **Describe** | Freeze source → open Describe presets (senses / related-words path) |
| **Quick Edit** | Freeze source → prompt for instruction → History card(s) with source range |
| **Related Words** | Freeze source → Describe preset `related-words` (synonyms + flavor) → History |

### 2.2 Sentence+ mode (phrase, sentence, paragraph, multi-paragraph)

| Action | Result |
|--------|--------|
| **Comment** | Same as word mode |
| **Rewrite** | Freeze → Rewrite preset panel (floating near selection) |
| **Expand** | Freeze → Expand preset panel |
| **Describe** | Freeze → Describe preset panel |
| **Visualize** | Freeze → image gen (image-provider gated; see §9) |
| **Feedback** | Freeze → 5-point critique History card |
| **Analyze** | Scope = selection → Analyze Story propose/review flow |
| **Continuity** | Freeze → Continuity Coach History card (no Replace) |
| **Quick Edit** | Freeze → instruction → History with source range |

### 2.3 Required wiring (no dead paths)

- Every menu action **must** freeze source when it depends on selection.
- **Brainstorm** may live primarily on the toolbar, but if a floating Brainstorm panel exists it must be openable from a real entry (selection or toolbar) — no orphan UI.
- Escape dismisses the menu without applying anything.
- AI actions respect `canUseAi()`; when false, toast or open panel with offline banner + Settings → AI CTA.

### 2.4 Selection limits (product defaults)

| Tool | Soft limit | Behavior over limit |
|------|------------|---------------------|
| Rewrite | ~6,000 words | Warn; allow proceed with truncation note or ask to shrink |
| Describe / Expand / Quick Edit | Reasonable selection | Prefer working on the selection as frozen |
| Write | N/A (cursor / recent prose) | Uses recent manuscript window (§4) |

---

## 3. Core tools & settings (card counts must be real)

### 3.0 Card count contract (all generative tools)

**Rule:** Every multi-card tool exposes a **real control** (native `<select>` or segmented 1…N buttons) that:

1. Shows the **actual** current count (not a decorative “3”).
2. Persists via the tool’s settings store.
3. Drives the generation loop (`for i in 0..cardCount`).
4. Labels the primary CTA: `Generate N card(s)`.

| Tool | Allowed range | Default | UI control |
|------|---------------|---------|------------|
| **Write** | **1–5** | 3 | Dropdown in Write settings |
| **Rewrite** | **1–5** | 3 | Segmented 1–5 in Rewrite panel header |
| **Describe** | **1–5** | 3 | Dropdown or segment in Describe footer |
| **Expand** | **1–5** | 3 | Dropdown or segment in Expand footer |
| **Brainstorm** | **1–6** | **3** | Dropdown or segment in Brainstorm panel (exploration headroom) |
| **Related Words** | **1** | 1 | Always single card (micro-task; not multi-variant) |

**Implementation requirements:**

- `setCardCount` clamps to the table above (Brainstorm 1–6; Describe/Expand/Write/Rewrite 1–5).
- Multi-variant prompts include: `This is variant i of N. Make it meaningfully different…`
- Busy state disables count changes mid-batch.
- Never hardcode `3` in run paths when settings exist (except one-shot empty-doc chips that pass a `cardCount` override for that run only).

---

### 3.1 Write (toolbar — heart of the app)

**Entry:** Toolbar Write dropdown → Auto | Guided | Tone Shift | ⚙ Settings.

**Modes:**

| Mode | Writer provides | Model does |
|------|-----------------|------------|
| **Auto** | Cursor + recent prose | Natural continuation in established voice |
| **Guided** | Instruction (what happens next) | Follow instruction; output prose only |
| **Tone Shift · Continue** | Tone tags + optional custom tone | New prose from cursor lookback in listed tones |
| **Tone Shift · Restyle** | Selection + tone tags | Restyle selection only; History Replace (not auto-apply) |

**Settings panel (must ship as real controls):**

| Control | Values | Notes |
|---------|--------|-------|
| Number of cards | 1–5 dropdown | See §3.0 |
| Length | ~50 / ~150 / ~300 / Custom (40–600 slider) | Target words in prompt |
| Creativity | 0–1 slider | Temperature-adjacent instruction |
| Prose Mode | Literary, Commercial Excellent, Clear & Direct, Experimental | v1: **prompt + routing hint** (see §3.6) |
| Key Details | Toggle + textarea | Session extras for every Write |
| Use Story Bible | Toggle | Syncs with master Bible enabled flag |

**Context injected (§4):** styleSample, Bible block if on, key details, last ~**1800** words of manuscript **before cursor** (lookback), mode instructions, prose mode label, creativity, target length, variant index. Multi-card batches tighten chapter/prior-book continuity budgets so ~20k is not resent N times.

**Output:** N History cards labeled `Write • Auto|Guided|Tone Shift`. Insert pastes at cursor. Keep & continue chains Auto.

**Empty document:** Prompt asks for a strong opening scene — no error.

---

### 3.2 Rewrite (toolbar + selection)

**Entry:** Toolbar Rewrite (uses pending or live selection) · Selection menu · floating panel.

**Presets (built-in):** Rephrase, Shorter, Longer, More Descriptive, Show not Tell, More Inner Conflict, More Intense / Emotional, Add Dialogue, Change Tone / POV, Sensory Focus, Author Style, Customize… (+ user-saved custom presets).

**Settings on panel:**

| Control | Values |
|---------|--------|
| Cards | 1–5 segment |
| Length mode | Same / Shorter / Longer (optional advanced) |
| Keep original style | Toggle |
| Tone tags | Darker, Lighter, Formal, Casual, Urgent, Intimate |
| Custom instruction | VoiceTextarea; save as preset |

**Context:** Full selected text as before-snippet + source range; Bible when enabled (short selections may lean on synopsis/key details more heavily); styleSample; tone tags.

**Output:** History cards with `beforeSnippet`, `sourceFrom`, `sourceTo`. Prefer **Replace** after preview; Insert = after range.

**Empty selection:** Block with “Select text to rewrite.”

---

### 3.3 Describe

**Entry:** Toolbar Describe · Selection (word or sentence+).

**Presets:** 5 Senses + Metaphor · Visual Only · Emotional / Inner State · Sensory + Action · Related Words / Synonyms.

**Settings:**

| Control | Values |
|---------|--------|
| Cards | **1–5** (real control) |
| Intensity | 0–1 |
| Senses | Sight, smell, taste, sound, touch, metaphor toggles |
| Tags | Make it poetic · Make it gritty |

**Source:** Frozen selection required. Show “On: …” snippet in panel.

**Output:** History cards; **Copy / Insert only** (Replace demoted for all Describe cards, including Related Words — description lists ≠ safe prose replace).

---

### 3.4 Expand

**Entry:** Selection menu (sentence+) · More Tools / Expand panel.

**Presets:** Flesh out pacing · Add dialogue · Slow the scene · Add sensory detail · Heighten tension · Extend into next beat.

**Settings:**

| Control | Values |
|---------|--------|
| Cards | **1–5** |
| Length / expand amount | 0–1 slider |
| Keep tone | Toggle |

**Behavior:** Lengthen and slow pacing without changing plot facts unless asked. Source range required for best Replace experience.

---

### 3.5 Brainstorm

**Entry:** Toolbar Brainstorm (primary). Category grid matching reference UI.

**Categories:** Dialogue, Characters, World Building, Plot Points, Names, Places, Objects, Descriptions, Article Ideas, Tweets, Something Else (wide).

**Settings:**

| Control | Values |
|---------|--------|
| Cards | **1–6** |
| Category | Required before generate |

**Output:** Idea-oriented History cards with `brainstormCategory` for routing.

**Card actions unique to Brainstorm:**

- **Add to Bible** — maps category → character / location / plot beat / key detail, etc.
- **Use in scene** — insert into editor
- Standard Copy

Context: Bible + optional selection + braindump/genre when available so ideas fit the story.

---

### 3.6 Prose modes (honest product stance)

Some writing suites treat Prose Modes as distinct model suites. DreamCatcher **v1**:

- Labels appear in Write / Draft settings.
- They inject `Prose mode: …` and may adjust temperature / max tokens via settings mapping.
- They **must not** silently claim a cloud model ran when the user is on local Ollama.

**Should-work evolution:**

1. Document in Settings that modes are “quality profiles” until mapped.
2. When AI mode is Cloud/Hybrid and a mapping exists (e.g. a literary profile → preferred local model, a commercial profile → a cloud key), route accordingly.
3. UI shows which backend will run (status badge / tool tooltip): e.g. `Local · llama3` or `Cloud · grok-…`.

---

## 4. How AI must use story memory

Every text tool goes through `runGeneration` → optional Bible format → `callAI`. The following context layers are **mandatory when available and enabled**.

### 4.1 Layer stack (priority)

```
1. System / tool instruction          (fixed per tool)
2. Writing style (styleSample)        (Bible overview)
3. Story Bible block                  (if master toggle + tool allow)
4. Key details                        (Bible + Write-session key details)
5. Tone / preset / guided instruction (tool settings)
6. Recent manuscript window           (tool-specific)
7. Frozen selection / source          (Rewrite, Describe, Expand, …)
8. Variant index                      (multi-card)
```

### 4.2 Writing style (`overview.styleSample`)

- Stored in Story Bible Overview; chiclet **Style sample**.
- Formatted as: `You are writing in the style of: …`
- **Match My Style** / Analyze Pass B may **propose** styleSample; writer applies in review — never silent overwrite of a non-empty field.
- When empty: do not invent a celebrity-author style; rely on recent prose voice.

### 4.3 Story Bible (characters / world / plot)

`formatBibleForPrompt` (Module 2) should include, when enabled and not chiclet-excluded:

| Slice | Prompt role |
|-------|-------------|
| styleSample | Voice contract |
| genre / subgenre | Genre guardrails |
| braindump | Premise |
| characters | Names, roles, species, personality, relationships; `alwaysInclude` characters stay in even if chiclet removed elsewhere |
| locations | Names (+ notes when compact enough) |
| magicRules / timeline | World rules |
| keyDetails | Tone, hard constraints, continuity notes |
| synopsis | Plot north star |
| beats / scenes (when relevant) | Draft, Analyze, long-form tools — not every micro-Describe |

**Master toggle:** Left sidebar / Write settings. When off, no Bible block and empty chiclets.

**Chiclets on cards:** Removable “Looked at” chips. Removal updates `removedChicletIds` for Keep & continue exclusions.

### 4.4 Recent manuscript

| Tool | Window | Source |
|------|--------|--------|
| Write | ~400–600 words (target **500**) | Text before cursor / end of doc |
| Chat | ~300 words | Active editor |
| Draft full chapter | Scenes list + Bible + extras | Draft store (not freeform recent only) |
| Continuity | Selection or chapter scope | Explicit |
| Plugins | Selection or recent 400 | Template vars `{{selection}}` `{{bible}}` |

Plain text stripped of HTML. Prefer continuity with the open chapter over random other chapters unless tool scope says “project.”

### 4.5 Tone settings

- **Write Tone Shift:** `TONE_TAGS` + custom tone string → explicit tone line in prompt.
- **Rewrite tone tags:** Darker / Lighter / Formal / Casual / Urgent / Intimate.
- **Describe tags:** poetic / gritty.
- **Expand keep tone:** Preserve existing voice while expanding.
- **Draft / scene POV & tense:** Passed into full-chapter generation per scene row.

Tone never overrides hard Bible facts (names, world rules) when Bible is on.

### 4.6 What AI must not do

- Invent characters that contradict `alwaysInclude` roster without labeling them as new suggestions (Brainstorm/Analyze are the suggestion paths).
- Drop styleSample when the chiclet is present.
- Auto-edit manuscript, Bible, Canvas, Draft, or World Map without review apply.
- Store or export API keys in project data.

---

## 5. Draft / Scenes flow

The Draft / Scenes pipeline DreamCatcher should deliver:

```
Outline chapter summary
    → Generate Scenes (AI propose → editable scene list)
        → Story Bible detection (highlight missing cast/places)
            → Quick Fix (optional propose fills)
                → Estimate (words / time / local-vs-cloud hint)
                    → Generate Full Chapter (History + new document)
```

### 5.1 Scenes tab

- List of ordered scenes: title, POV, tense, location, beat, optional notes / extra instructions.
- **Add Scene**, reorder ↑↓, soft-delete → Recycling Bin.
- **Quick Start from Bible:** seed from `plot.scenes` (else beats, else 3 placeholder beats).
- Empty state: “No scenes yet — add some or Quick Start from the Story Bible.”

### 5.2 Generate Scenes (required parity step)

- Input: selected outline chapter summary **or** Bible synopsis/beats **or** freeform “what this chapter covers.”
- Output: **proposal** scene rows in the Draft panel (not silent overwrite of existing scenes — merge UI: Replace all / Append / Review).
- Uses Bible + styleSample + genre.

### 5.3 Preflight before Generate Chapter

| Check | UI |
|-------|-----|
| ≥1 scene | Block generate with friendly error |
| AI ready | `canUseAi` / offline banner |
| Bible detection | Underline or chip list: characters/locations mentioned in scenes missing from Bible → “Add to Bible” or “Ignore” |
| Quick Fix | Optional one-click propose for empty POV/location from Bible |
| **Estimate** | Show approximate word count (e.g. scenes × ~800–1200), duration hint, and whether Local or Cloud will run |

### 5.4 Generate Full Chapter

1. Build prompt from ordered scenes + prose mode + extra instructions + Bible + style.
2. Stream into a History card labeled `Draft • Full Chapter`.
3. On success: create a **new** manuscript document (or “Start Chapter” linked doc — §7), fill body, open it.
4. Never overwrite an existing chapter without an explicit confirm dialog naming the document.

### 5.5 Settings tab (Draft)

- Prose mode (same catalog as Write).
- Extra instructions (VoiceTextarea).
- Optional default POV / tense for new scenes.

---

## 6. Import manuscript → story world population

### 6.1 Import paths

| Path | Result |
|------|--------|
| **Manuscript** (txt/md/docx/pdf/rtf) | New project; one document per detected chapter |
| **`.zip`** | Full project restore (docs, Bible, History sans huge blobs, Canvas, plugins) — **never API keys** |
| **Legacy .doc** | Clear error: convert to docx/md first |

### 6.2 After manuscript import (trust-preserving)

1. Open project + editor on first chapter.
2. Toast (non-blocking):

   > **Imported N chapters.** Populate Story Bible, style, and outline from the text?  
   > [Analyze Story] [Not now]

3. **Never auto-run AI.**
4. If writer starts Analyze:
   - Scope default: full project (chunked).
   - Pipeline: Pass A entities → Pass B style/overview → Pass C canvas/draft/map (depth setting).
   - **Review modal:** per-row toggles for characters, locations, beats, styleSample, synopsis, canvas cards, draft scenes, world map edges.
   - Apply only checked rows; skip non-empty fields unless “overwrite” explicitly enabled per row.

### 6.3 Empty Bible progressive path

If writer dismisses Analyze:

- Empty Bible states invite lightweight actions: “Add protagonist,” “Paste a braindump,” “Analyze later from More Tools.”
- Write still works from recent prose alone (AI reduces bookkeeping, doesn’t demand setup).

---

## 7. Outline ↔ chapter documents

### 7.1 Target model

Story structure should connect:

```
Bible.plot
  synopsis
  acts[]?          (optional later)
  chapters[]       ← outline chapter summaries
      id, title, summary, pov, tense
      documentId?  ← linked manuscript doc
      scenes[]?    ← optional bridge into Draft
  beats[]          ← legacy/simple beat list (still supported)
  scenes[]         ← Bible-level scene seeds (Quick Start)
```

### 7.2 Behaviors

| Action | Result |
|--------|--------|
| **Start Chapter** from outline row | Create doc titled from chapter; set `documentId`; open editor |
| **Open Chapter** | Focus linked document |
| **Generate Scenes** | From that chapter’s summary → Draft panel scenes for this chapter |
| **Generate Chapter** | Uses Draft scenes bound to this outline chapter when present |
| **Rename** | Outline title and document title stay in sync unless writer unlinks |
| **POV / Tense on outline** | Default into new Draft scenes and Draft generate prompt |

### 7.3 Minimal bookkeeping

- Writer should not maintain three disconnected lists forever.
- **Bridge actions:** “Send Bible scenes → Draft,” “Send outline chapter → Draft,” “Save Draft scenes → Bible.”
- Soft-delete everywhere; Recycling Bin restore.

### 7.4 v1 interim (if schema not fully expanded)

Until `chapters[]` ships:

- Treat document tree order as chapter order.
- Bible beats/scenes remain seeds only.
- Analyze may propose beats + draft scenes from manuscript headings.
- Document this interim in UI copy: “Outline chapters coming — your docs are the chapters for now.”

---

## 8. History card UX

### 8.1 Card anatomy

```
[Tool icon] Label · relative time
Looked at: [chiclet] [chiclet] ×
────────────────────────────────
(optional) Before: faded snippet
(optional) Purple diff vs before
────────────────────────────────
Streamed / final content (editable)
────────────────────────────────
[Insert] [Replace] [Copy] [Preview] …
[Keep & continue] [Add to Bible] …
```

### 8.2 Actions matrix

| Action | Text | Rewrite/Expand/Describe | Continuity | Image | Brainstorm | Draft chapter |
|--------|------|---------------------------|------------|-------|------------|---------------|
| Insert | ✓ cursor | ✓ after range | ✓ (rare) | into editor | Use in scene | open new doc already |
| Replace | ✓ selection | ✓ source range | **hidden** | — | — | confirm only |
| Copy | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| Preview | — | ✓ purple | — | lightbox | — | — |
| Keep & continue | Write cards | — | — | — | — | — |
| Add to Bible | — | — | — | — | ✓ | — |
| Track promises | — | — | ✓ | — | — | — |
| Refine | — | — | — | ✓ feedback | — | — |
| Edit version | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| Thumbs / pin / delete | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

### 8.3 Purple diff (Rewrite standard)

Changed spans should appear in purple. DreamCatcher should:

1. **On card:** Word- or span-level diff of `beforeSnippet` vs `content` — **insertions/changes in purple** (`var(--dc-diff-purple)` or accent purple), deletions struck or muted.
2. **On Preview in editor:** Never change the document. The original stays in the chapter (hidden) and the rewrite is drawn in its place as a purple, read-only widget (a ProseMirror decoration, `src/lib/rewritePreview.ts`), themed in every theme. A Preview spanning paragraphs reads as one line, exactly as Replace will join it. Nothing a Preview shows is ever saved, journaled or exported.
3. **On clear Preview:** Remove the decoration (`clearRewritePreview`). The original was never touched, so there is nothing to restore. The Preview also closes itself (and its card says so) when the chapter is left or reloaded, or when the hidden original is edited.
4. **On Replace/Insert:** Clear the Preview first, then commit; no purple remains after applying.

**Acceptance:** Writer can scan a Rewrite card and see *what changed* without reading both blocks line-by-line.

### 8.4 Streaming & loading

- Pending card shows typewriter / shimmer.
- Tokens append to content live.
- Cancel → status `cancelled`, partial text retained optional (label as partial).
- Error → message + “Check Settings → AI” when provider-related.

### 8.5 Right rail empty state

When no cards:

> **History is where AI drafts land.**  
> Try Write, or select a sentence and Rewrite — nothing enters your chapter until you Insert or Replace.

---

## 9. Offline vs cloud messaging

### 9.1 Modes

| Mode | Text AI ready when | Images |
|------|--------------------|--------|
| **Local** | Ollama connected | Visualize blocked with “needs cloud image provider” |
| **Cloud** | API key present for selected provider | Grok Imagine / OpenAI images per config |
| **Hybrid** | Ollama **or** cloud key | Same as cloud when key present |

Shared copy constant: `AI_OFFLINE_HINT` —

> Start Ollama or add a cloud API key (Cloud/Hybrid) in Settings → AI

### 9.2 Status badge (always truthful)

Examples:

- `100% Local · Ollama connected`
- `Local · Ollama offline`
- `Cloud · Grok ready`
- `Hybrid · Cloud ready` (key present, Ollama down — text tools still work)
- `Hybrid · Local ready`

### 9.3 Tool gating UX

- Disabled presets show **why** (amber banner inside panel, not only `opacity-40`).
- Selection AI actions toast + CTA when offline — **no silent return**.
- Visualize uses **image** gate, not `canUseAi` alone.
- Force-Grok / per-tool overrides: show in tooltip which backend will run.

### 9.4 Network loss mid-stream

- Fail card with retry; do not leave infinite pending.
- Hybrid may message: “Local fallback unavailable; check Ollama or key.”

### 9.5 Privacy framing (delight + trust)

Settings / About short line:

> Your manuscripts live on this machine. Cloud is optional and only used when you choose Cloud/Hybrid and run a tool.

---

## 10. Progressive disclosure & empty states

### 10.1 Philosophy

- **Zero setup to first prose:** New project → type or Write Auto.
- **Invite structure when useful:** Bible, Draft, Analyze appear as gentle next steps — not gates.
- **Hide power until needed:** Advanced prose modes, Force Grok, Analyze depth, World Map journeys live one click deeper.
- **Minimal bookkeeping:** Prefer infer + propose over forms. Analyze and Brainstorm “Add to Bible” beat manual CSV pain.

### 10.2 Surface empty states (copy targets)

| Surface | Empty state |
|---------|-------------|
| **Homepage** | Brand + New Project + Import; recent projects; Local model status widget |
| **Document tree** | “Untitled chapter” already exists — focus writing |
| **Editor blank** | Soft placeholder: “Start typing, or press Write to continue a thought.” Quick chips: Write · Guided · Open Bible |
| **Story Bible** | “Your story’s memory. Add a braindump or run Analyze on your manuscript.” |
| **Characters** | “No characters yet. Brainstorm → Characters, or Analyze Story.” |
| **History** | See §8.5 |
| **Chat** | “Ask about this project. Uses Bible + recent words when available.” |
| **Draft scenes** | Quick Start CTA |
| **Canvas** | Template picker (Hero’s Journey, etc.) + blank card |
| **World Map** | “Sync locations from Bible to pin them.” |
| **Plugins** | Curated grid; pin to toolbar |
| **Offline tools** | Amber + Settings link, never dead grey without reason |

### 10.3 First-run path (delight)

1. Install → Dependency Gate if needed (Continue without blocking writing forever).
2. Homepage → New Project.
3. Optional 30-second Bible braindump **or** skip.
4. Write Auto → History card → Insert.
5. Toast once: “Tip: highlight a sentence for Rewrite & Expand.”
6. Later: Import or Analyze when they have a manuscript.

### 10.4 Density rules

- Selection menu: only mode-appropriate actions (word vs sentence+).
- Rewrite panel: presets first; Customize expands.
- Settings: tabs (Appearance / AI / Voice / Data / Shortcuts / About) — don’t dump all controls on first paint.
- Confirm only for destructive deletes; soft-delete + Recycling Bin for recovery.

### 10.5 Toolbar & selection progressive disclosure

- **Default toolbar pins:** Write, Rewrite, Describe, Brainstorm (+ always-visible More Tools + AI badge). Other tools stay under More Tools; **pin icon** on each pin-able row toggles the top bar; **Reset toolbar to defaults** restores the calm strip.
- **Selection sentence menu:** short primary list; Visualize / Feedback / Analyze / Continuity under **More**. No tools removed — only relocated for calmer defaults.

---

## 11. Cross-cutting engineer checklist

Use this when shipping any AI feature:

- [ ] Goes through `runGeneration` or documented equivalent
- [ ] History card with clear label
- [ ] Bible + styleSample respected when enabled
- [ ] Recent manuscript / selection frozen correctly
- [ ] Card count control is real and in range (§3.0)
- [ ] Offline path: disabled + `AI_OFFLINE_HINT` or image-specific CTA
- [ ] Apply is explicit (Insert/Replace/review modal)
- [ ] Cancel works
- [ ] Empty / error states written
- [ ] No API keys in SQLite or exports
- [ ] Soft-delete where user data is removed
- [ ] Unit tests for pure prompt/merge helpers; manual pass against reference images

---

## 12. Acceptance scenarios

### A. Trust loop

1. Select a paragraph → Rewrite → Rephrase → 3 cards stream in History.  
2. Manuscript unchanged until Replace.  
3. Preview shows the rewrite in purple in place of the original (document unchanged); Clear removes it.  
4. Replace commits; undo via editor undo stack still works.

### B. Card counts

1. Set Write cards to 5 → Auto → five distinct History cards.  
2. Set Describe to 1 → one card.  
3. Set Brainstorm to 6 → six idea cards.  
4. Reload app → counts persist.

### C. Context fidelity

1. Set styleSample to a distinctive voice; enable Bible; add alwaysInclude character.  
2. Write Auto → card chiclets include Style + character.  
3. Remove character chiclet → Keep & continue → character excluded from next prompt.

### D. Import → world

1. Import multi-chapter markdown.  
2. Toast offers Analyze; declining leaves empty Bible.  
3. Analyze → review → apply only Characters + styleSample → World Map/Canvas unchanged.

### E. Draft pipeline

1. Quick Start scenes → Estimate visible → Generate Full Chapter.  
2. New document created with prose; History has full chapter card.  
3. Existing open chapter body untouched.

### F. Offline honesty

1. Stop Ollama; Local mode → Write disabled with amber hint.  
2. Switch Hybrid with valid cloud key → Write enables; badge says Hybrid · Cloud ready.

---

## 13. Gap map (spec vs known implementation)

Track closure in `docs/TRACKER.md` rather than diverging specs:

| Area | Spec target | Known gap |
|------|-------------|-----------|
| Card counts | Real 1–5 / 1–6 everywhere | Describe max 4; Brainstorm min 4; some UIs may not expose controls |
| Purple diff | Card + editor marks | Card diff + purple editor Preview shipped (PR #60); no post-apply “just applied” marks |
| Generate Scenes + estimate + Bible detection | Full Draft preflight | Generate Full Chapter only today |
| Outline ↔ documents | Linked chapters | Beats/scenes + doc tree loosely coupled |
| Import → Bible | Analyze CTA + review | No auto-fill; correct — ensure CTA always shown |
| Selection Brainstorm | Wired or removed | Floating path may be dead |
| Prose modes | Honest routing | Prompt labels only |

---

## 14. Summary

DreamCatcher wins when the writer feels:

1. **Safe** — proposals never ambush the manuscript.  
2. **Local** — works fully offline; cloud is a power-up, not a leash.  
3. **Understood** — style, Bible, and recent prose shape every line of AI output.  
4. **Light** — card counts, presets, and Analyze do the bookkeeping.  
5. **Delighted** — purple diffs, clear empty states, and one-click apply make AI feel like a craft tool, not a chatbot bolted on.

When in doubt: **propose in History, apply on purpose, prefer local, reduce cognitive load.**
