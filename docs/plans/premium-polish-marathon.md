# Premium Polish Marathon

**Date:** 2026-07-27 · **Closed recovery:** 2026-07-28  
**Mode:** Unattended (detailed) · integration recovery `mode=integration`  
**Status:** **INTEGRATION PASS** · **19/19 items PASS** (verify journal) · prior scratch-quota fail recovered via `mode=integration` · `npm test` **719/719** (100 files) · regression locks OK · Manual Mint E2E **still open** · see [premium-polish-marathon-report.md](./premium-polish-marathon-report.md)  
**Scope root:** `/home/davis/Documents/DreamCatcher`

## Baseline (bootstrap)

| Check | Result |
| --- | --- |
| `package.json` name / version | `dreamcatcher` @ `0.1.0` |
| Test script | `vitest run` (`npm test`) |
| `npm test` | **504 passed** / 88 files (2026-07-27) |
| Git commit/push | **Do not** commit or push during this marathon |

## Hard rules

1. Work **only** under `/home/davis/Documents/DreamCatcher`.
2. Trust model: **Intent → Propose → History/Confirm → Apply**. Never silent manuscript/Bible overwrite.
3. **World Map auto-apply + Undo default is intentional** — do not remove.
4. Secrets never in SQLite / export / localStorage dumps.
5. **ONE item at a time.** Read code before edit. Prefer TDD for pure logic.
6. After code changes: run `npm test`; fix failures **you** introduce before finishing the item.
7. **Do not** git commit or push.
8. Keep diffs focused on **this** item. No drive-by refactors.
9. Never mark manual E2E (PolicyKit Ollama, Module 9 click) as passed without evidence.
10. If `npm test` fails after your change: fix or revert your change.

## Non-goals

Do **not** implement or expand these during this marathon:

- Plugin marketplace
- Local Visualize
- Cloud collab
- Silent Import → Bible
- In-app sudo password fields / password UI for elevated install

## Regression locks (fail verify if broken)

| Lock | Requirement |
| --- | --- |
| World Map apply | Still defaults to **auto-apply** (not forced history-only). Undo remains available. |
| History Replace | `historyReplace` allowlist **not** widened to Feedback / Continuity / canvas blindly. |
| Ollama model match | `isOllamaModelInstalled` does **not** use `startsWith(baseName)` sibling false positives; exact installed-tag match. |
| `canUseAi` honesty | Local mode is **false** when Ollama is offline and there is no cloud key. |
| Sudo UX | No new in-app password fields for sudo. |
| Tests | `npm test` suite green (unless item explicitly documents `skip_tests` with reason). |

### Do not regress (product behavior)

- Analyze review-apply flow
- History Replace allowlist discipline
- Continuity no-Replace (manuscript trust)
- `canUseAi` honesty
- Ollama exact installed-tag match
- Progressive toolbar pins

## Work queue (19 items)

Status at bootstrap: all **pending**. Process **one item at a time**.

### Ship / docs / honesty `[S]`

| ID | Item | Notes |
| --- | --- | --- |
| `[S]` | `ship-checklist-docs` | Ship checklist docs |
| `[S]` | `trust-residual-audit` | Trust residual audit + fix |
| `[S]` | `ready-state-honesty` | AI ready-state honesty |
| `[S]` | `ollama-e2e-checklist` | **done (docs)** — §5 in `premium-ship-checklist.md`; live PolicyKit E2E still unchecked / evidence-only |

### Quality / trust `[Q]`

| ID | Item | Notes |
| --- | --- | --- |
| `[Q]` | `write-coherence-stack` | Write coherence stack |
| `[Q]` | `spark-tools-context` | Spark tools context |
| `[Q]` | `story-tools-trust` | Story tools invent-on-empty |
| `[Q]` | `history-replace-allowlist` | History Replace allowlist |
| `[Q]` | `draft-scenes-trust` | Draft scenes trust |

### Visual / UX `[V]`

| ID | Item | Notes |
| --- | --- | --- |
| `[V]` | `theme-panels-tokens` | Theme panel tokens (grep proof for theme/token items) |
| `[V]` | `theme-status-chrome` | Theme status chrome |
| `[V]` | `empty-state-primitive` | EmptyState component |
| `[V]` | `empty-state-adopt` | EmptyState adoption |
| `[V]` | `loading-system-unify` | Loading UX unify |
| `[V]` | `first-run-offline-nudge` | First-run offline nudge |

### Depth / features `[D]`

| ID | Item | Notes |
| --- | --- | --- |
| `[D]` | `keepers-persist` | Keepers session persist |
| `[D]` | `find-replace-depth` | Find & Replace depth |
| `[D]` | `series-export-import` | Series export/import |
| `[D]` | `outline-ai-writeback` | Outline AI writeback |

## Item workflow (per queue entry)

1. **Pick one** pending item (top-to-bottom unless blocked).
2. **Read** relevant code/tests before editing.
3. **Implement** focused change only; pure logic → tests first when practical.
4. **Edge cases:** add/adjust tests; for theme/token items, document grep proof.
5. **Verify:** `npm test` green; re-check regression locks if the item touches trust/AI/World Map/History.
6. **Document honestly** remaining gaps (especially manual E2E).
7. Mark item done in this plan / companion workspace notes; do not claim manual E2E without evidence.

## Thoroughness bar

- Edge-case tests for logic changes
- Grep proof for theme/token items
- Document remaining gaps honestly
- Unattended mode still means careful, sequential, non-silent trust paths

## Bootstrap complete

- [x] Confirmed `package.json` + `npm test` baseline (**504** tests passed)
- [x] Wrote this plan (`docs/plans/premium-polish-marathon.md`)
- [x] Queue executed: **19/19** items PASS (see report)
- [x] Integration gate: **PASS** (`mode=integration`; prior scratch-quota fail recovered; `npm test` **719/719** / 100 files; regression locks OK; no product code fixes at gate)
- [ ] Manual Mint E2E (Module 9 click-through, PolicyKit Ollama Install→Write) — **open**, evidence-only

## Integration result (2026-07-28)

| Gate | Pass/Fail |
| --- | --- |
| Per-item verify | **PASS** 19/19 |
| `npm test` | **PASS** 719/719 (100 files) |
| Regression locks | **PASS** (World Map auto-apply; History Replace allowlist closed; Continuity no-Replace; Ollama exact tag; canUseAi local offline honesty; no in-app sudo password) |
| Workflow first integration write | **FAIL** (scratch quota >64) — recovered |
| Integration recovery (`mode=integration`) | **PASS** |
| Live Mint / PolicyKit Ollama E2E | **OPEN** (not claimed without evidence) |

Full write-up: [premium-polish-marathon-report.md](./premium-polish-marathon-report.md).
