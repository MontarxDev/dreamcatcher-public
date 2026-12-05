# Story Bible manuscript hover blurbs

Date: 2026-09-24  
Status: Locked (user approved Approach 1)  
Audience: Implementer on `feat/bible-hover-blurbs`

## Problem

Manuscript text underlines Story Bible character and location names via TipTap decorations (`dc-bible-hit`). Hover always shows the hardcoded native tooltip **"Story Bible entity"**, which does not help the writer stay focused or accurate.

## Goals

1. On hover of an underlined Bible name, show a **short blurb** stitched from that item’s existing Story Bible fields.
2. Keep underline styling and match set unchanged (characters + aliases + locations).
3. **No AI** — pure local string stitch; zero cost / latency.
4. Cap tip text at **~160 characters** with ellipsis when truncated.

## Non-goals (v1)

- New Bible “hover note” field
- AI-generated one-liners
- Fancy React popovers (native `title` only)
- Underlining keyDetails / objects / beats / scenes
- Changing when names match or CSS underline look

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Approach | Stitch existing Bible fields into decoration `title` |
| Entities | Characters (incl. aliases → same blurb) and locations only |
| Cap | ~160 characters |
| Character parts (skip empties) | Role → species (if set and not human) → personality (first sentence / first ~80 chars) → one short relationship note |
| Location | `notes`; if empty → `Location in Story Bible` |
| Sparse character | `{Role} in Story Bible` or `Story Bible character` if role empty |
| Never | Keep showing literal `Story Bible entity` when a name matched |

## Technical sketch

- Add pure helpers (e.g. `bibleHoverBlurb.ts`): `blurbForCharacter`, `blurbForLocation`, `lookupBlurb(bible, matchedName)`.
- Change `collectNames` / `buildDecorations` so each decoration’s `title` is the lookup blurb for the matched text (case-insensitive name/alias map).
- Rebuild still debounced; bible refresh meta unchanged.
- Unit tests for the blurb builder (rich/sparse character, alias, location, length cap).
- Smoke: manuscript with Bible names → hover shows real text.

## Success criteria

- Hover on “David” shows role/personality-style text from Bible, not “Story Bible entity”.
- Alias underline shows the same character blurb.
- Empty location notes → fallback string.
- Tests pass; PR opened against `main`.
