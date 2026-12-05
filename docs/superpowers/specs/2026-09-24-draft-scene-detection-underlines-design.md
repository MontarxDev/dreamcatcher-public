# Draft Scene Detection underlines (Approach A)

Date: 2026-09-24  
Status: Locked (user approved Approach A)  
Audience: Implementer on `feat/draft-scene-detection-underlines`

## Problem

Scenes & Draft should underline Story Bible character/location names inside scene list fields so writers see Detection at a glance. DreamCatcher already underlines those names in the manuscript (`BibleHighlightExtension` / `dc-bible-hit`) and has word-boundary mention helpers (`mentionMatch`), but Draft scene inputs (title / POV / location / beat) show plain text only.

## Goals

1. Underline **known** Bible entity names (characters, aliases, locations) inside Draft scene list fields that exist: **title, POV, location, beat**.
2. Reuse manuscript Detection match rules via shared helpers (`collectBibleEntityNames` / range finder + `isNameMentioned`-style boundaries).
3. **Zero AI / credits** — pure local string match.
4. Tight word-boundary + length rules (≥2) to limit false positives on common substrings (same as manuscript).

## Non-goals (v1)

- Hide-from-AI (done #36)
- Outline summary from chapter (done #37)
- Acts
- Saliency engine
- “Missing from Bible” chips / Add-to-Bible (Approach B / D-PRE-1)
- Underlining tense select or Extra instructions
- Changing manuscript TipTap plugin behavior beyond optional shared name collection

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Approach | **A** — underline names already in Bible |
| Fields | `title`, `pov`, `location`, `beat` |
| Entities | Characters + aliases + locations (same set as manuscript) |
| Match | Case-insensitive; token boundary; name/alias length ≥ 2; longer names win; non-overlapping |
| Cap | Max 48 names in match set (same as manuscript) |
| Bible off | No underlines when Story Bible toggle is off (`enabled === false`) — mirror manuscript |
| Style | Reuse `.dc-bible-hit` underline look |
| Editable | Fields stay normal inputs; mirror overlay shows underlines |

## Technical sketch

### Domain (`src/domain/bible/bibleEntityMentions.ts`)

- `collectBibleEntityNames(bible): string[]` — characters, aliases, locations; trim; length ≥ 2; unique; longer-first; slice 48.
- `findBibleEntityRanges(text, names): { start; end; matched }[]` — walk longer-first; skip overlapping; boundaries via same token rules as `isNameMentioned`.
- Unit tests for multi-word, mid-word reject, overlap preference, empty/short.

### UI

- `BibleEntityUnderlineInput` — relative wrapper; aria-hidden mirror with `dc-bible-hit` spans + transparent text; transparent-bg input with transparent text color + visible caret so mirror text+underlines show through.
- `DraftPanel` swaps plain inputs for title/POV/location/beat; pass names from `useMemo(() => bibleEnabled ? collect…(bible) : [], …)`.

### Optional DRY

- `BibleHighlightExtension.collectNames` can call `collectBibleEntityNames` (behavior unchanged).

## Success criteria

- Typing a Bible character name in POV underlines that span; “Annabelle” does not underline “Anna”.
- Location field underlines a matching World location; Bible off → no underline.
- Focused vitest green; `tsc --noEmit` clean; PR squash-merged to `main`.
