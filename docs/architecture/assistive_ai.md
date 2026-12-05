# Assistive AI (never take over)

## Principles

1. **Propose, don’t apply** — manuscript and Bible change only on explicit user action.
2. **Advice ≠ prose** — coach tools output questions/warnings/lists, not replacement chapter text.
3. **Empty-fill / append** for structured suggests; never overwrite filled fields by default.
4. **History-first** for chapter-scoped assists.
5. **Bible as context, not target** unless the user accepts a Suggest-into-field flow.
6. **Additive** — new assists never remove Write, Rewrite, Analyze, Feedback, etc.

## Continuity Coach (AC-1)

- `tool: "continuity"`, hybrid default **local**
- Input: selection or recent chapter window (~800–1200 words)
- Output: History markdown (Contradictions, Continuity flags, Open questions, Author asks)
- No Replace / Keep & continue; Copy + optional Insert as notes at cursor
- Does not mutate Bible, Canvas, Draft, or World Map
