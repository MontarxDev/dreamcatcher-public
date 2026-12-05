# Analyze Story / Auto-fill Project Surfaces

## Intent

Chunk-process manuscript text (selection, chapter(s), or full project) and propose non-destructive updates to Story Bible (including writing style), Canvas, Draft, and World Map. User reviews per-row toggles before apply. Never auto-runs AI after import.

## Pipeline

1. **Collect** plain text from documents / selection (HTML stripped).
2. **Pass A** — sequential chunk extract → `EntityMemory` (known entities + prior digest only in prompts).
3. **Pass B** — style + overview synthesis from memory + short style excerpts.
4. **Pass C** (deep) — canvas/theme/journey packing (deterministic preferred; AI if sparse).
5. **Review** — multi-surface proposal rows; Apply selected → pure merges into stores.

## AI routing

- `callAI({ tool: "analyze", ... })` — hybrid-routable, default **local**.
- Do **not** prepend full `formatBibleForPrompt`; send compact entity brief only.
- One History card for progress + cancel via shared AbortController.

## Diagnostics

Each run appends structured metrics to `~/.local/share/DreamCatcher/logs/analyze-story.log` (also `console.info` under `[analyze]`):

- Session banner: project, depth, scope, word/chapter/chunk counts, hierarchical mode
- Pass A per chunk: duration, word count, JSON parse ok/fail (+ short snippet on fail), memory deltas
- Pass B / C: duration, parse status, applied counts
- End: total elapsed, proposal row counts by kind

No full prompts or raw model dumps (keeps the file small and shareable). The Analyze panel footer and success/error toasts show the log path.

## Review UI

Near-fullscreen two-pane review: left section list with counts, right expandable proposal rows (click to expand full summary).

## Non-goals (v1)

- Overwrite non-empty style/Bible fields; auto-run after import; portrait pixels; rewrite chapter bodies; fill chat/plugins.
