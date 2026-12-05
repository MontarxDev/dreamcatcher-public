# DreamCatcher Master Polish Workspace

> Living plan for writing-suite quality, AI coherence, and UX polish.  
> Updated 2026-07-24 during full implement pass.

## A) Missing / broken / incomplete (priority)

| ID | Sev | Item | Target |
|----|-----|------|--------|
| P0-CTX | P0 | AI must honor style + full Bible + more manuscript context | Stronger `formatBibleForPrompt` + generation system prompts + longer recent prose |
| P0-CARDS | P0 | Card counts stuck/narrow (Describe 1–4, Brainstorm 4–6 only) | Real dropdowns 1–5 (or 1–6) everywhere |
| P0-BRAIN | P0 | Selection Brainstorm dead path | Wire SelectionMenu + DocumentEditor |
| P1-DIFF | P1 | No purple rewrite diff | History/preview highlight changes vs beforeSnippet |
| P1-DRAFT | P1 | Draft lacks Generate Scenes / estimate / Quick Fix | Preflight panel before Generate Full Chapter |
| P1-IMPORT | P1 | Import doesn’t fill Bible | Strong post-import Analyze CTA + one-click path |
| P1-OUTLINE | P1 | No outline chapters linked to docs | `plot.outlineChapters[]` + Plot tab UI + Draft seed |
| P2-PROSE | P2 | Prose modes are labels only | Craft-level prompt routing (honest UX) |
| P2-UX | P2 | Empty states / offline CTAs consistency | Shared patterns |

## B) How it should work (north star)

### Trust loop
User writes or selects → AI generates into **History** → user **Insert / Replace / Copy**. Never silent overwrite of manuscript (except intentional Draft→new chapter doc).

### AI coherence (non-negotiable)
Every prose tool must receive:
1. **Style sample** (Bible styleSample) when present  
2. **Story Bible** (characters + relationships, world, plot synopsis/beats, key details) when Bible is on  
3. **Enough manuscript** (Write: ~1.5–2k recent words; rewrite/describe: full selection)  
4. **Tool-specific instructions** (preset, tones, length, creativity)

### Card counts
Always a real `<select>` of **1–5** for Write/Rewrite/Describe/Expand; Brainstorm **1–6**. Defaults may stay 3; never hide options.

### Selection menu
- Word: Comment, Describe, Quick Edit, Related Words, **Brainstorm**  
- Sentence+: Comment, Rewrite, Expand, Describe, Visualize, Feedback, Analyze, Continuity, Quick Edit, **Brainstorm**

### Draft
Scenes list → **Generate Scenes** (from outline/Bible) → **Quick Fix** empty fields → **Estimate** → **Generate Full Chapter**.

### Import
New project + chapters → toast: **Analyze Story** to fill Bible/world (review before apply).

### Outline
Plot tab chapters with title, summary, optional document link, POV/tense → can seed Draft scenes.

## C) Slice status

| Slice | Status |
|-------|--------|
| Workspace docs | done |
| AI context quality | done (Bible format + continuity system + 1800w lookback + prose craft) |
| Card counts 1–5/6 | done (CardCountSelect; Describe 1–5; Brainstorm 1–6) |
| Selection Brainstorm | done |
| Rewrite purple diff | done (History wordDiff) |
| Draft preflight | done (Generate Scenes, Quick Fix, estimate) |
| Import Analyze path | done (stronger toast + deep Analyze open) |
| Outline chapters | done (plot.outlineChapters + Plot tab UI) |
| Prose mode craft hints | done (honest labels + proseModeHints) |
| Tests + AppImage/deb | in progress |

## D) Verification rule
After each slice: `npm test` green (and `tsc` when types change). After all: `tauri build` → AppImage + deb.
