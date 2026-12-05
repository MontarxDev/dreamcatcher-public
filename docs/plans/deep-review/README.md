# Deep feature review workspace

**Goal:** Exhaustive soundness review of DreamCatcher — implementation vs intent vs UX — then prioritize fixes together.

**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` (propose → review → apply; manuscript sacred; offline honest).

**How-it-works reference:** `HOW-IT-WORKS.md` + `docs/how-it-works/*`.

## Structure

| Path | Purpose |
|------|---------|
| `features/*.md` | Wave 1 — per-feature implementation audit |
| `design/*.md` | Wave 2 — “is this best for the user/intent?” discussion |
| `MASTER-REPORT.md` | Wave 3 — synthesized prioritized findings |
| `scratch/` | Agent working notes |

## Severity rubric

| Level | Meaning |
|-------|---------|
| **critical** | Data loss, silent manuscript corruption, security, broken trust model |
| **high** | Wrong apply behavior, major token waste, AI gating lies, broken primary path |
| **medium** | Incomplete feature, UX confusion, secondary path bugs |
| **low** | Polish, docs drift, minor inefficiency |
| **question** | Intent unclear — product decision needed |

## Status

- Wave 1–3 (review): **complete** — see [`MASTER-REPORT.md`](./MASTER-REPORT.md)
- Wave A (P0 trust): **implemented** 2026-08-02
- Wave B (honest context & thrift): **implemented** 2026-08-02
- Wave C (craft, binding, portability): **implemented** 2026-08-02

**Verify:** `tsc` clean · **789 tests passed**.

**Smoke checklist:** [`SMOKE-CHECKLIST.md`](./SMOKE-CHECKLIST.md)  
**Automated smoke (2026-08-02):** PASS — tsc · 789 tests · 334 wave-critical · `npm run build`  
**Next:** Human desktop smoke for A.m* / B.m* / C.m* / R.* rows (AppImage or `tauri:dev`).

### Wave C implementation status (2026-08-02)

| Item | Status |
|------|--------|
| C1 Feedback balanced window + craft system | **done** |
| C1 Shrink tail window + craft system | **done** |
| C1 Promise extract section-scoped only | **done** |
| C1 Analyze proposal no-ops / delta | **done** |
| C1 Map apply no silent Bible locations | **done** |
| C1 Pass C when deep && (canvas \|\| worldMap) | **done** |
| C2 Sticky outline chapter for Draft | **done** |
| C2 Full chapter continuity scoped + link doc when empty | **done** |
| C2 Preflight chips (Bible, scenes, words, continuity) | **done** |
| C3 Premise/timeline independent chiclets | **done** |
| C3 Visualize mention-gate / excludeFromAi / visible refine | **done** |
| C3 Plugin lookedAt chiclets | **done** |
| C3 Describe visual-only → sight only | **done** |
| C4 Multi-card Write continuity budget | **done** |
| C4 One-shot freeze Feedback/Shrink/Sensory/Continuity | **done** |
| C5 STT offline honesty labels | **done** |
| C5 Purge detaches series membership | **done** |
| C5 Import purges bootstrap Untitled | **done** |
| C5 Chat thread dropdown + near-cap warn | **done** |
| C6 Describe off Replace allowlist | **done** |
| C6 Write 3 Openings one-shot cardCount | **done** |
| C6 HOW docs alignment | **done** |
| C6 World Map per-project apply mode | **done** |
| C6 project zip draft + worldMap + series membership | **done** |

### Wave A / B

See prior tables in git history / MASTER-REPORT. All P0 and Wave B items marked done in session work.
