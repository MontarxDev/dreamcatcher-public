# Design-round QA harness (2026-09-30)

Playwright (Chrome) scripts used to gate the ten design PRs. All take the dev
server from `DC_BASE` (for example `DC_BASE=http://127.0.0.1:5302`) and need
`NODE_PATH=/usr/local/lib/node_modules` (global `playwright-core`). Output
locations default to the QA box paths and can be overridden with `DC_JSON` /
`DC_OUT`.

- `gate.sh <worktree> <port> <tag>`: the full per-PR gate (vitest, tsc, build,
  clip audit, theme audit, ctxmenu smokes, insert-before, factions,
  factions-everywhere, bg-sync, quiet-persist). `PART2=1` skips the first five.
- `dialog-clip-audit.mjs`: dialogs and menus across viewports x 13 themes
  (975 checks; must be 0 failing).
- `theme-audit-app-wide.mjs`: contrast / clipping / overlap audit, all themes.
- `ctxmenu/run-all.sh`, `ctxmenu/edge-menus-smoke.mjs`, `ctxmenu-clipboard-smoke.mjs`:
  the in-app editor context menu at window edges and its clipboard behaviour.
- `sidebar-drag-smoke.mjs`: chapter sidebar resize / drag / keyboard reorder.
- `bg-sync-smoke.mjs`, `quiet-persist-smoke.mjs`: dismiss the first-run tutorial
  (`completeTutorial()` + `setTutorialOpen(false)`) so they pass again.
- `*-shot.mjs`: before/after screenshot helpers.

Legacy scripts that still click the removed "Reorder chapters" button
(`smoke-livepass-r2.mjs`, `smoke-pr48-*`) are not part of the gate.
