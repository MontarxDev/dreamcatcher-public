# Alive Bible Sync Pack — Design

**Date:** 2026-09-24  
**Repo:** MontarxDev/DreamCatcher  
**Status:** Approved in chat (§1–§3); written for review  
**Branch:** `feat/alive-bible-sync-pack`

## Problem

Writers need selection AI tools that apply results correctly, stay in-world without eating the full manuscript, and keep Story Bible fresh as they write — without expensive whole-book re-Analyze every time. Audits found:

1. **Autosave gap:** 600ms debounce timer is cleared on chapter switch / Home without flush → recent edits can stay only in memory.
2. **Selection context gap:** Rewrite / Expand / Describe / Quick Edit / Sensory get highlight + slim Bible, but little “where we are” lookback — cast two paragraphs above can be invisible.
3. **Related Words apply gap:** Insert uses live caret after menu dismiss → synonyms can land wrong.
4. **Bible freshness gap:** Analyze is Start → review → Apply (manual). Chapter-scoped primitives exist; no dedicated live/idle sync path.

## Goals

- Flush manuscript (and dirty Bible persist) on chapter switch, Home/close, blur, and real Cmd/Ctrl+S.
- Selection tools get capped before-selection lookback + chapter chip + shared genre/world guard — **not** full manuscript or always-on Chapter Continuity.
- Related Words History Insert = **Insert after** stored selection range.
- Dedicated **`bibleSync`** service: heuristic name chips + chapter update (manual + quiet idle) with **auto-apply only safe Supporting creates**; updates need review.
- Cost-first: heuristic before AI; chapter-scoped; content-hash skip; no whole-book dump.

## Non-goals (this pack)

Parked for **immediate next pack after this ships** (user-requested — do not drop):

- Background whole-project Analyze / hash-skip engine
- Insert **before** selection
- Auto-overwrite Style / Match My Style refresh
- Full-manuscript RAG for every selection tool

## Decisions locked

| Decision | Choice |
|----------|--------|
| Pack | Autosave → selection context → Related Words insert-after → alive-Bible MVP |
| Architecture | **Approach B** — dedicated `bibleSync` service (Analyze stays heavy full-pass) |
| Chapter sync apply | Auto-apply **safe creates only** (new Supporting names/locations); updates → review |
| Chapter sync trigger | Manual button **plus** quiet idle after editing (debounced, chapter-scoped) |
| Quiet updates default | **On**, with Settings toggle “Quiet bible updates while writing” |

---

## §1 Scope & reliability

### In scope

1. Autosave flush on unmount / doc switch / Home / close / blur / Cmd+S  
2. Selection lookback (~250 words) + chapter title chip + genre guard for rewrite-class tools  
3. Related Words → Insert after stored range  
4. `bibleSync`: harvest chips, manual + idle chapter update, safe auto-create, review queue  

### Success criteria

- Edit → switch chapter within 600ms → previous body persisted  
- Selection AI sees nearby named cast/place without full story  
- Related Words insert behind highlight after menu closes  
- New Supporting names can land without full re-Analyze; existing cards never silently overwritten  

---

## §2 Autosave, selection context, Related Words

### Autosave

**Keep:** TipTap `onUpdate` → local dirty → 600ms debounce → `persistDocumentBody` → SQLite.

**Add flush** when:

- `DocumentEditor` unmount / `key={doc.id}` remount (chapter switch)  
- Navigate Home / `closeProject`  
- Window `blur` / `visibilitychange` → hidden  
- Cmd/Ctrl+S (wire real shortcut; settings already claim it)

Flush must also fire pending Story Bible save timer if dirty.

**UI honesty:** Do not set `saveStatus: "saved"` on `selectDocument` until prior doc flush completes (or nothing was dirty).

**Tests:** edit → switch within debounce window → body on disk for previous id.

### Selection context (shared helper)

**Tools:** Rewrite, Expand, Describe, Quick Edit, Sensory (and equivalents in current runners).

**Inject:**

1. Capped lookback (~200–300 words **before** selection `from`), labeled continuity-only  
2. `Chapter: {title}` when known  
3. Pass lookback+selection as `contextText` into bible formatter (mention-gate)  
4. Shared craft line: honor Genre/world rules; no anachronistic tech/weapons/factions; do not invent named cast/places unless asked  

**Do not:** attach full Chapter Continuity (≤20k) to every Rewrite by default.

**Brainstorm:** unchanged (may invent with clear `[NEW]` / equivalent).

**Looked-at:** chiclets when lookback or unlisted-name harvest used.

### Related Words

- Keep stored `sourceFrom` / `sourceTo`  
- History **Insert** → `insertAfterRange` (label “Insert after”), not caret `insertIntoEditor`  
- Replace stays hidden (advisory tool)

---

## §3 `bibleSync` service (Approach B)

### Module

`src/domain/bibleSync/` (adjust name if needed) owns:

- Heuristic proper-name harvest  
- Chapter update orchestration (manual + idle)  
- Safe auto-create policy  
- Small review queue for non-safe proposals  

**Analyze** remains the interactive full/project Pass A/B UI. Sync does not replace it; may reuse proposal types / apply helpers where clean.

### Heuristic harvest (no AI)

- Scan lookback+selection (selection tools) or active chapter body (chapter sync) for likely proper names **not** in Bible / Series Codex  
- Cap ~5–8  
- UI chips: “Add to Bible as Supporting” (locations when pattern is clear)  
- Prompt line for selection tools: `Names seen nearby (not in Bible): …` (unstructured; not full cast cards)

### Chapter update

**Manual:** “Update bible from this chapter” entry near Story Bible / Analyze.

**Idle:**

- Debounce ~30–60s after edits on active chapter  
- Only if content hash changed since last sync for that doc  
- Only while project open  
- Skip if AI offline / no key / toggle off  

**Scope:** current chapter document only; seed from existing Bible; cheap model / small prompt; cap huge chapters (window/tail).

### Apply policy

| Kind | Behavior |
|------|----------|
| New Supporting character (name ± one-line note) | **Auto-apply** |
| New location (name ± one-line note) | **Auto-apply** |
| Update existing card fields | **Review queue** |
| Role promotion / relationships / world rules / deletes | **Review queue** |
| Ambiguous merge | **Review queue** |

Toast/summary: “Added N · M need review.”

### Cost & safety

- Never send full manuscript  
- Honor `excludeFromAi` documents and `aiHiddenFields`  
- Sync prompt: extract over invent; stay inside Genre; no new factions/tech outside world rules  
- Settings: “Quiet bible updates while writing” (default **on**)

---

## Implementation order

1. Autosave flush + Cmd+S + tests  
2. Selection lookback helper + genre guard + Looked-at honesty  
3. Related Words insert-after  
4. `bibleSync` harvest chips  
5. Chapter update (manual) + safe auto-create + review queue  
6. Idle debounce + hash skip + settings toggle  
7. Smoke / vitest / PR  

## Testing plan

- Unit: flush-on-unmount; lookback cap; insertAfter for Related Words; harvest excludes known Bible names; auto-apply creates only; updates queued  
- Integration: chapter switch within 600ms persists; idle skips unchanged hash  
- Manual smoke: selection Rewrite with nearby cast; Related Words insert position; idle add Supporting; review for update  

## Follow-up pack (do not forget)

User asked explicitly to run this **next** after this pack ships:

1. Background whole-project Analyze / hash-skip engine  
2. Insert before selection  
3. Other parked non-goals above as prioritized  

---

## References

- `/workspace/DreamCatcher-QA/selection-apply-audit-2026-09-24.md`  
- `/workspace/DreamCatcher-QA/ai-context-audit-2026-09-24.md`  
- `/workspace/DreamCatcher-QA/autosave-analyze-audit-2026-09-24.md`  
