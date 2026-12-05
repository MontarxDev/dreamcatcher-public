# Series Next-Book Brainstorm

Date: 2026-09-23  
Status: Awaiting user review of this written spec  
Audience: Implementer on box (feature branch)

## Problem

Authors building a multi-book series often have a repeating *pattern* across volumes (power-of-the-week, POV rotation, era, case type, etc.). DreamCatcher already stores ordered series members, per-book synopses, and a Series Codex, but there is no Series-scoped way to ask AI: “given these books, what could book N+1 be?” Writers leave the Series surface and reinvent premises by hand.

## Goals

1. From the **Series Codex / Series dialog**, offer a **Next book ideas** control that proposes additional volumes that continue the series’ actual pattern.
2. Show results as **History cards** (~5): working title, premise, how it fits the series, optional protagonist hook.
3. On each card, support **Create book**: new empty project, appended to the series, title + synopsis prefilled from the idea.
4. Stay **cheap**: small prompt, cheap/default Brainstorm model path, no full-manuscript context.
5. Soft-fail cleanly when AI is offline (same pattern as other tools).

## Non-goals (v1)

- Homepage / desk twin button (can mirror later).
- Multi-step “Series planner” wizard.
- Auto-writing chapters, outline, or Bible entries for the new book.
- Forcing an “ability per book” trope when the series isn’t that shape — infer the real pattern.
- Adding a category inside the writing Brainstorm panel.
- Requiring synopses for every book (use what’s available; degrade gracefully).

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Approach | **Series-only Brainstorm mode** on Series Codex (not writing-Brainstorm category, not full planner) |
| Placement | Series Codex / Series dialog, near ordered book list |
| Accept path | **History cards** + optional **Create book** on each card |
| Context | Series name, ordered titles, synopses (fallback: short project blurb), light Codex slice — not manuscripts |
| Card count | ~5 ideas per run |
| Create book | New empty project; append to `memberProjectIds`; set `bookSynopses[id]` from premise; do **not** auto-run smart import |
| Empty series | Button **disabled** with hint to add a book first |
| Single book | Still enabled; UI note that pattern detection is weaker |
| Offline | Soft-fail panel / toast like other AI tools; no crash |

## Example (success shape)

Given:

1. Character who walks through time  
2. Man who jumps locations  
3. One who sees all possibilities  

Ideas should continue the *sensory/ability-of-the-week* pattern, e.g. someone who hears all lies — not a random unrelated thriller.

If the series pattern is instead “same detective, new case,” ideas should be new cases — not new powers.

## UI

### Entry

- Label: **Next book ideas** (or equivalent short verb phrase).
- Location: Series Codex panel / Series dialog, adjacent to the ordered member list.
- Disabled when `memberProjectIds.length === 0`, with muted helper: “Add a book to this series first.”
- When length === 1, show optional muted note: “More books = clearer pattern.”

### Progress

- Reuse existing AI progress / History “Generating…” patterns; labeled stage e.g. “Brainstorming next books…”.

### Results

Each History card includes:

| Field | Required | Notes |
|-------|----------|-------|
| Working title | yes | Short, series-appropriate |
| Premise | yes | ~1 paragraph |
| How it fits | yes | Explicit pattern beat (why this is book N+1) |
| Protagonist / hook | optional | One line |

Card actions:

- Standard History keep / dismiss / insert behaviors as applicable to brainstorm-style cards.
- **Create book** primary secondary action: creates project + series membership + synopsis; toast success; Series list refreshes.

## Data / context assembly

Build a compact `SeriesNextBookContext`:

1. `seriesName`
2. Ordered members: `{ projectId, title, synopsis }`  
   - `synopsis` from `bookSynopses[projectId]` if non-empty  
   - else truncated project description / first-chapter blurb if already available in app APIs without loading full docs  
   - else title-only
3. Light Codex: up to N character name+one-line roles, locations names, `magicRules` / world one-liner, timeline snippet — hard-capped token budget (implementer: prefer existing `assemblePriorBookContinuity` / Codex formatters if they already truncate).

Do **not** send full chapter bodies in v1.

## AI prompt contract

- **System:** You propose the next volume in an existing fiction series. Infer the series’ recurring pattern from the listed books (powers, POVs, eras, cases, etc.). Do not invent a different franchise. Prefer variety within the pattern; avoid duplicating an existing book’s premise.
- **User payload:** Structured list of books + light Codex + ask for exactly 5 ideas in a strict machine-parseable shape (JSON array or existing Brainstorm card parser format — match whatever Brainstorm History already consumes).
- **Model:** Same cheap path as Brainstorm / Story Tools (heuristic-first culture: no premium model unless user settings already force it).
- **Output validation:** Parse failures → soft error + retry CTA; partial cards dropped rather than crashing.

## Create book behavior

On **Create book** for idea `I`:

1. Create new project with `name = I.title` (sanitize empty → “Untitled book”).
2. Append project id to series `memberProjectIds` (end of order).
3. Set `bookSynopses[projectId] = I.premise` (and optionally prepend `I.howItFits` as a second paragraph if synopsis field is plain text — keep one field unless UI already has separate notes).
4. Do not open smart-import or Analyze automatically.
5. Toast: `Created “{title}” in series “{seriesName}”.`
6. Leave user on Series surface with updated list (optional: focus new row).

Idempotency: each click creates a new project (no silent dedupe by title).

## Edge cases

| Case | Behavior |
|------|----------|
| 0 members | Disabled + hint |
| 1 member | Run allowed; weaker-pattern note |
| Missing synopses | Title-only rows; prompt still runs |
| AI offline / `canUseAi` false | Soft-fail; no white screen |
| Create book while offline | Still allowed (local project create); only brainstorm needs AI |
| Series renamed mid-flight | Use series id; refresh name on toast |
| Duplicate titles vs existing books | Allowed; prompt should prefer distinct titles but UI does not block |

## Extension points (implementer map)

| Area | Likely path | Role |
|------|-------------|------|
| Series Codex UI | `src/components/bible/SeriesCodexPanel.tsx` (and/or Series dialog siblings) | Button + disabled states |
| Series store | `src/stores/seriesStore.ts` / `src/domain/series/*` | Members, synopses, append member |
| Continuity assembly | `src/domain/series/assemblePriorBookContinuity.ts` | Reuse truncation ideas |
| Brainstorm / History | existing Brainstorm card + History pipeline | Card shape + actions |
| Project create | existing project store / API | Empty project |
| AI gate | `canUseAi` | Gate run |

Exact file names may differ slightly on `main` after merge; prefer Series Codex + series store over inventing a parallel series model.

## Testing / smoke

1. Unit: context assembler (order, synopsis fallback, empty members).
2. Unit: prompt builder includes books in order; caps Codex size.
3. Unit: Create book appends member + synopsis (store-level).
4. UI smoke: Series with 3 synopsed books → Next book ideas → 5 cards with fit line; Create book → new member appears with synopsis.
5. UI smoke: 0 books → disabled; offline → soft-fail; 1 book → still runs.

## Rollout

- Feature branch: `feature/series-next-book-brainstorm` (from current `main`).
- No merge to main until smoke loop (dev → AppImage spot) passes.
- Docs: this spec; optional one-liner in QA tracker when shipped.

## Open questions (none blocking v1)

- Homepage twin button: deferred.
- Whether Create book should also seed a blank Chapter 1 doc: follow existing “new project” defaults only.
