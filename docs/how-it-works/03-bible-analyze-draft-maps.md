# Story Bible, Analyze, Draft, Canvas, World Map, Promises

Companion to root [`HOW-IT-WORKS.md`](../../HOW-IT-WORKS.md).

---

## Story Bible

### Entry

- Left sidebar toggle + modal (`BibleModal.tsx`)  
- Tabs: Overview · Characters · World · Plot · Images · Series  
- Key Details always visible above tabs when open  

### Enabled switch

**Use in ALL generations** → `bibleStore.enabled`. When off, `formatForPrompt` is empty and chiclets empty.

### Character injection rules

- Main cast roles (Protagonist, Antagonist, Love Interest, Mentor, Sidekick) inject when Bible on  
- Supporting/Other need `alwaysInclude` **or** name/alias mention in context  
- Chiclet exclude always wins  

### formatBibleForPrompt budgets

| Cap | Value |
|-----|-------|
| full maxWords | 1500 |
| slim maxWords | 900 |
| style | 400 words |
| braindump / synopsis / magicRules | 200 words each |
| timeline | 150 words |
| personality | 80 chars |
| appearance | 60 chars |
| max characters / locations | 40 / 30 |
| max beats / outline | 20 / 30 |

**Slim drops:** style, premise, synopsis, beats, outline.  
**Keeps:** cast, world, genre, key details.

### Suggest field

Targets: timeline (append), styleSample (empty-only), location notes, character relationships.  
History `bible-suggest` → Accept. System: fill fields only; no manuscript rewrite.

### Portraits

`tool: visualize`, kind portrait; species/humanoid constraints; multi-portrait gallery in image repo.

### CSV import

Non-destructive character/location rows from Settings → Data.

---

## Analyze Story

### Controls

- Scope: selection | document | documents | project  
- Depth: quick | deep  
- Surfaces: bible, style, canvas, draft, worldMap  

### Chunking

| Depth | Target | Overlap |
|-------|--------|---------|
| quick | 1800w | 120 |
| deep | 1000w | 80 |

Chapter-aligned. All chunks run (hierarchical flag logs only).

### Pass A / B / C systems

**A:** Extract structured JSON from **this chunk only**; resolve aliases; no invented ids.  
**B:** Synthesize overview + styleSample (diction, rhythm, POV, tense).  
**C:** Pack themes + journeys (deep + canvas when sparse).  

Chunk 0 / repair: full JSON schema sample. Later chunks: abbreviated roster.  
Repair: one retry if invalid JSON and non-empty.  
Entity brief: 1000w (600 after chunk index ≥5).

### Proposal apply

| Surface | Behavior |
|---------|----------|
| Bible | merge create/update/append; style fill-empty only |
| Canvas | match title+kind or new card |
| Draft | replace empty / upsert scenes; extras append |
| World Map | edges/journeys; may add location placeholders |
| Tones | toggle Write tone tags if not selected |

---

## First Draft / Scenes

### draftStore

`scenes[]` (title, pov, tense, location, beat), `extraInstructions`, `proseMode`.

### Generate Scenes

```
Propose 3–6 ordered scenes… from outline context
JSON: {"scenes":[{title,pov,tense,location,beat}]}
```

System: plan fiction scenes; JSON only. temp 0.55, maxTokens 900.  
Apply auto if empty; confirm if non-empty.

Outline preference: selected outline chapter → synopsis+beats fallback.

### Full chapter

System: novel drafting engine.  
User: prose mode + extras + Chapter Continuity + ordered scenes.  
temp 0.75, maxTokens 2800. History default; opt-in new document.

**Estimate:** `min(6000, scenes×700 + min(800, extraLen/4))`.

### Quick Start / Quick Fix

- Quick Start: bible plot.scenes → beats → Opening/Complication/Turn  
- Quick Fix: fill empty POV/location/tense from protagonist + first location  

---

## Canvas

| Action | AI? | Apply |
|--------|-----|--------|
| Free cards (character/beat/theme/note/image) | no | drag/edit |
| Double-click body | no | insert into editor |
| Generate Twist | yes | History → new beat card on board |
| Generate Outline | yes | History Confirm → Bible outlineChapters |

Outline system: plan fiction outlines; JSON chapters array 4–12. Never silent Bible write.

---

## World Map

### Model

`nodes`, `edges` (kind + **how**), `journeys`, viewport, optional background.  
Canvas 2400×1600.

### AI

System: JSON-only layout assistant; every edge kind+how.  
Commands: Layout, Journey, Arrange & connect.  
Journey: slim Bible, exclude location chiclets already on board.

### Apply modes

| Mode | Behavior |
|------|----------|
| **auto** (default) | Mutate map + History + Undo snapshot |
| **history-only** | History until Re-apply |

Edges with `kind=other` and empty `how` are dropped.

---

## Promise Tracker

1. Continuity Coach markdown  
2. **Track promises** on History card  
3. Extract Open questions + question-like bullets  
4. Checklist open/resolved — never mutates manuscript  

---

*See root HOW-IT-WORKS.md for tools, Chat, STT, shell, backend.*
