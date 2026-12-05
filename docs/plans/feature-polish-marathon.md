# Feature Polish Marathon — Unattended Workspace

**Created:** 2026-07-26  
**Source:** deep-research inventory + ideal/peer comparison (`deep-research-2`)  
**Goal:** Close remaining trust/wiring/token gaps and polish UX with **minimal human interaction**.

**Workflow:** `.grok/workflows/dreamcatcher-feature-polish-marathon.rhai`  
**Run (structured Args JSON required):**

```json
{
  "skip_await": true,
  "repo": "/home/davis/Documents/DreamCatcher",
  "max_fix_rounds": 2,
  "skip_appimage": true
}
```

Optional: `"start_wave": "AB" | "CD" | "E"`, `"only_items": ["draft-chapter-picker", ...]`.

---

## Product locks (do not re-litigate mid-run)

| Lock | Decision |
|------|----------|
| Trust model | Intent → Propose → History/Confirm → Apply for **manuscript** |
| World Map AI | **Keep auto-apply + session Undo** (user-requested). May add optional `history-first` mode; do **not** remove auto-apply |
| Analyze Story | Review-apply stays; import never auto-runs AI |
| History Replace | Keep allowlist (rewrite-class only); do not add Replace to Feedback/Brainstorm/Continuity |
| Secrets | Never in SQLite / export / localStorage dumps |
| Commits | **No git commit/push** unless user later asks |
| Live E2E | Skip live Gemini and local Visualize image gen |

---

## Wave order

### Wave AB — correctness first

| ID | Spec |
|----|------|
| `draft-chapter-picker` | Generate Scenes from Outline: UI chapter picker wired to existing `chapterId` in `runStoryTools` / draft runner. Default first chapter if only one. Empty outline still History + clear message. Never silent overwrite existing scenes without Confirm. Tests for picker → chapterId path. |
| `feedback-shrink-windowing` | Feedback + Shrink Ray: apply same selection windowing as rewrite/plugin-class tools so long selections do not blow context. Keep fixed maxTokens reasonable. Unit/tests or runner asserts window applied. |
| `sensory-quickedit-maxtokens` | Sensory Rewrite + Quick Edit: hard cap `maxTokens` (no unbounded `words * 3`). Align with rewrite-class bounds. Tests for clamp. |

### Wave CD — product depth

| ID | Spec |
|----|------|
| `worldmap-apply-mode` | Keep default auto-apply + Undo. Add optional setting or More/gear: `auto` (default) vs `history-only` (generate to History without map mutate until Re-apply). Document in TRACKER. Tests for mode branch. |
| `write-settings-parity` | Align Write UI + runners with HOW-IT-SHOULD-WORK: Auto/Guided/Tone Shift, card count 1–5, length, creativity, Key Details, Prose Mode, Use Story Bible, lookback ~400–600 words. Fill gaps only; no silent manuscript apply. Tests for any pure helpers. |
| `prose-mode-honesty` | Keep Prose Modes as craft prompt profiles unless model suites already exist. Ensure UI copy says craft guidance (not fake model-suite switching). If backend routing already exists, wire honestly. Tests for labels/routing truth. |

### Wave E — former “out of scope” turned into safe polish

These are **not** reopening protected features; they are UX/architecture polish:

| ID | Spec |
|----|------|
| `plugin-overlap-labels` | Builtin plugins that overlap first-class tools get clearer descriptions (e.g. “Like Feedback — alternate voice”). No deletion of plugins. Optional soft group in Plugins panel. |
| `toolbar-tool-registry` | Extract shared registry for pin-able tools (id, label, open/run) so ToolBar + More Tools do not triple-maintain switches. Preserve pin UX. Unpinned open without CSS hide-hack where feasible. |
| `selection-action-id-domain` | Move `SelectionActionId` (or shared type) out of components into domain so `toolbarLayout` does not import UI. |
| `docs-progress-sync` | Update TRACKER + implementation-progress with marathon outcomes; note World Map auto-apply is intentional; strike stale “broken” that Q1–Q12 fixed. |

### Explicitly never in this marathon

- Analyze review-apply redesign  
- Loosening History Replace allowlist  
- Plugin marketplace / local Visualize / cloud collab  
- Reverting World Map to History-only-only  

---

## Per-item quality bar (agents)

1. Read code before coding (`grep`/`read_file`).  
2. TDD for pure logic.  
3. `npm test` after each item; fix failures you introduce.  
4. Independent verify agent after implement (not self-verify only).  
5. Up to `max_fix_rounds` fix cycles if verify fails.  
6. Focused diffs; no drive-by refactors outside item.  
7. End of wave: full `npm test` (+ optional AppImage if `skip_appimage: false`).

---

## Workspace layout

| Artifact | Path |
|----------|------|
| This plan | `docs/plans/feature-polish-marathon.md` |
| Workflow | `.grok/workflows/dreamcatcher-feature-polish-marathon.rhai` |
| Run report | `docs/plans/feature-polish-marathon-report.md` (written by workflow) |
| Scratch | workflow scratch `impl_*.json`, `verify_*.json` |

**Repo default:** main checkout `/home/davis/Documents/DreamCatcher` (latest ship).  
**Avoid** writing into `.worktrees/residual-open` unless `args.repo` points there — that worktree has large uncommitted WIP.

---

## Acceptance (whole marathon)

- [x] Wave AB items done + green tests  
- [x] Wave CD items done + green tests  
- [x] Wave E polish done + green tests  
- [x] No trust regressions (Analyze, Replace allowlist, silent overwrite)  
- [x] Report file lists pass/fail per item  

**Closed:** 2026-07-26 — see [`feature-polish-marathon-report.md`](feature-polish-marathon-report.md). World Map auto-apply remains intentional default.

---

## Human interaction

**Default: zero.** `skip_await: true`.  
Only pause if Args missing or catastrophic infra failure.  
User may resume from `/workflows` if a run pauses.
