# Design: Plugins → code-only Story Tools

## Problem

User-created and project-zip-imported custom plugins can run arbitrary prompt templates against Story Bible context via cloud AI — a trust/exfil risk when sharing archives. A fake marketplace was never shipped; the remaining attack surface is **Create New** + **import merge**.

## Goal

Only the developer ships story-tool prompt catalogs in app source. End users can browse, favorite, pin, and run those tools — not author or import prompt templates.

## Approach (chosen)

**Code-only catalog + UI rename**, keep shared runner.

1. Catalog stays in source (`BUILTIN_*`); rename product language to **Story Tools**.
2. Remove custom create/delete UI, `addCustom`/`removeCustom`, `"My Plugins"` / `"Community"` categories.
3. Stop exporting/importing prompt definitions in project zip (drop `plugins.custom`; ignore on import; optionally keep favorites/pins for known builtin ids only).
4. `runStoryTool(id)` resolves **only** from the builtin catalog — never accepts an arbitrary `promptTemplate` from store/import.
5. Persist only `favorites` / `pinnedIds` (migrate away from `custom`; clear any persisted custom on load).

### Rejected alternatives

| Approach | Why not |
|----------|---------|
| Keep plugins + sandbox | Still lets strangers ship prompts in archives |
| Fold every builtin into Feedback/Rewrite presets | Loses unique tools (Talk to Character, Screenplay, Titles) |
| Full Rust AI proxy in same PR | Large; separate residual |

## Residuals in this change

- **Ollama tarball SHA256**: after download, verify against allowlisted GitHub `sha256sum.txt` for the resolved release asset (closes local TOCTOU before elevate). Not a forever-pin of one version (still tracks latest via official channel).

## Out of scope (still residual)

- OS keyring for secrets at rest
- Rust-side AI HTTP proxy (renderer never holds API keys)

## Trust locks preserved

- Story Tools remain Insert-only (not on Replace allowlist)
- Manuscript Propose → Confirm → Apply unchanged
- World Map AI auto-apply unchanged
- Secrets never in SQLite / exports
