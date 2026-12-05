# Assistive AI Roadmap + Continuity Coach

> **Status:** AC-0…AC-6 implemented (2026-07-24 polish). Additive — does not remove existing tools.  
> Architecture: [`docs/architecture/assistive_ai.md`](../architecture/assistive_ai.md)

## Principles (never take over)

1. Propose, don’t apply — manuscript/Bible change only on explicit user action.
2. Advice ≠ prose — coach tools output questions/warnings/lists, not replacement chapters.
3. Empty-fill / append for future structured suggests; never overwrite filled fields by default.
4. History-first for chapter-scoped assists.
5. Bible as context, not target unless user accepts Suggest-into-field later.

## Roadmap

| Phase | Idea | Notes |
|-------|------|-------|
| **AC-1** | **Continuity Coach** | Flags contradictions / open threads vs Bible + passage → History |
| **AC-2** | **Bible field Suggest** | Empty relationships, timeline, style, location notes; History + toast accept |
| **AC-3** | **Chapter title suggestions** | 3 options → pick; never renames until click |
| **AC-4** | **World Map History → Apply journey** | Confirm before write |
| **AC-5** | **Chat → Insert into editor** | Opt-in; Chat stays non-destructive by default |
| **AC-6** | **Promise tracker** | Advisory checklist from coach digests (History → Track promises) |

## Continuity Coach (AC-1)

### Behavior

- Scope: selection preferred, else recent/active chapter (~800–1200 words).
- Sections: Contradictions, Continuity flags, Open questions, Author asks.
- Forbid rewriting the passage or inventing plot “fixes.”
- `runGeneration({ tool: "continuity", useBible: true })`.
- History: Copy; optional Insert as notes; **no** Replace / Keep & continue.

### Entry points

- More Tools → Continuity Coach
- SelectionMenu (sentence+) → Continuity
- Ctrl+K → Continuity Coach…

### Hybrid

- `"continuity"` in `HYBRID_ROUTABLE_TOOLS`; default **local**.
