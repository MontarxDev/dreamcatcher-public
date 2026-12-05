# Hide-from-AI fields (v1)

Date: 2026-09-24  
Status: Locked (user approved exact design)  
Audience: Implementer on `feat/hide-from-ai-fields`

## Problem

Writers sometimes store spoiler or private notes on Story Bible characters and locations that should stay visible in the Bible UI but must not leak into AI prompt context. Today every non-empty personality / appearance / relationship note / location notes string is clipped into `formatBibleForPrompt` whenever the card injects.

## Goals

1. Per-field **hide from AI** on hideable fields only (field-level, not whole-card).
2. Cards remain injectable via existing **alwaysInclude / mention-gate** (name, role, aliases always injectable).
3. Hidden fields stay fully visible and editable in Bible UI.
4. Persist opt-in list `aiHiddenFields: string[]` on character and location. Missing/empty = all fields visible (old Bibles unchanged).
5. Formatter (`formatBibleForPrompt` / `formatBibleForPromptWithChiclets`) omits hidden field text.

## Non-goals (v1)

- Whole-card hide from AI
- Saliency engine
- Draft Detection
- Outline-from-chapter
- Hiding name / role / aliases / species (species stays injectable when present)
- Changing hover blurbs (UI tip, not AI prompt)

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Scope | Field-level hide only |
| Card inject | Unchanged (alwaysInclude / mention-gate) |
| Always injectable | Name, role, aliases |
| Character hideable | `personality`, `appearance`, each relationship note |
| Location hideable | `notes` |
| Persistence | `aiHiddenFields: string[]` on `BibleCharacter` / `BibleLocation` |
| Keys | `"personality"`, `"appearance"`, `"notes"`, `"rel:<relationshipId>"` |
| Relationship id | Character relationship’s `targetId` (empty string → key `"rel:"` for general notes) |
| Default | Missing or `[]` → all fields visible |
| UI | Eye / EyeOff toggle beside hideable fields; tooltip **“Hidden from AI”** when hidden; complementary title when visible |
| Migration | `migrateCharacter` / `migrateLocation` accept optional array; filter to strings; omit empty |

## Technical sketch

### Types (`src/domain/bible/types.ts`)

- Add optional `aiHiddenFields?: string[]` to `BibleCharacter` and `BibleLocation`.
- Extend `LegacyCharacter` / `LegacyLocation` with optional `aiHiddenFields`.
- In migrate: normalize to `string[]` of non-empty trimmed keys (or omit / `[]`).
- Helpers (same file or tiny sibling):
  - `isAiFieldHidden(fields: string[] | undefined, key: string): boolean`
  - `toggleAiHiddenField(fields: string[] | undefined, key: string): string[]`
  - `relationshipAiHiddenKey(targetId: string): string` → `` `rel:${targetId}` ``

### Formatter (`src/domain/prompt/formatBibleForPrompt.ts`)

When building character bits:

- Skip personality clip if `isAiFieldHidden(c.aiHiddenFields, "personality")`.
- Skip appearance clip if hidden `"appearance"`.
- For each relationship link, skip note if hidden `` `rel:${l.targetId}` ``.

When building location list:

- If notes hidden (`"notes"`), emit name only (same as empty notes path).

Chiclets / inclusion sets unchanged — card still appears when inject rules say so.

### UI

- `CharactersTab.tsx`: eye toggle on Personality, Appearance, and each relationship note row.
- `BibleModal.tsx` `WorldTab`: eye toggle on location Notes.
- Toggle patches `aiHiddenFields` via existing `onUpdate` / `patchLocation`.
- Visual: `Eye` when visible to AI; `EyeOff` + muted/amber when hidden; `title` / `aria-label` include “Hidden from AI” when off.

### Tests (TDD)

- Formatter: hidden personality/appearance/rel note/location notes omitted; name/role/aliases still present; missing `aiHiddenFields` unchanged.
- Parse/migrate: round-trip keys; legacy without field → undefined/empty; invalid entries dropped.
- Optional: pure toggle helper unit test.

## Success criteria

- Writer can hide personality for a main-cast character; AI prompt still gets `Name (Role)` (and aliases) but not the spoiler personality text.
- Location with hidden notes injects name only.
- Old projects load without migration errors; all fields still go to AI until toggled.
- Focused vitest green; `tsc` clean; PR squash-merged to `main`.
