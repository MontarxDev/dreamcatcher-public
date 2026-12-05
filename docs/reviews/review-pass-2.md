# Review pass 2

Reviewed `main` at `6d38f51` (PR #131, the ui-review-2 port). Local mode, no API keys, Ollama not running.

How: the Vite renderer at `http://127.0.0.1:1420` driven by Playwright and system Chrome. Screens, menus, dialogs, settings tabs, and empty states were opened. Flows covered a new project, chapter editing, Story Bible, find, import of `.md` / `.odt` / `.docx`, `.zip` export, the cleanup offer, themes, the first-run tutorial, and the Recycling Bin. Layout was measured at 1024×700, 1280×800, and 1920×1080 in blossom (light) and midnight-ink (dark). The desktop window is covered by the AppImage launch on this PR, not by this browser pass.

No Critical or High issues. One Medium cluster is fixed. Three Low items from the first pass are fixed on the same branch. Three Low items stay open.

## Fixed

### Medium — Offline AI tools look dead

**Where:** Write, Rewrite, Describe, Expand, Brainstorm, and More Tools, when Local mode has Ollama stopped.

**Repro:** Open a project. The status pill says “Ollama offline” (that part is honest). The Write / Rewrite / Describe actions are disabled, and a disabled button does not show its `title` tooltip. Brainstorm’s whole pill was disabled, so the category grid never opened. Expand and More Tools kept the reason in a `title` or an `sr-only` node. Describe left its styles clickable; a click then set an error instead of explaining up front.

**Fix:** Each of those panels shows the existing offline hint as visible text (`.dc-banner-warn`: “Install or start Ollama in Settings → AI.”). Brainstorm’s opener stays enabled so the grid and the hint are readable; the category buttons stay disabled. Describe styles are disabled the same way as Expand. Run actions stay disabled. Regression: `src/components/tools/offlineReason.visible.test.tsx`.

### Low — New project skipped the naming dialog

**Where:** Ctrl+N (desktop) and the command palette command “New project”.

**Repro:** Either action created “Untitled Project” and opened the editor. Home’s New button opened the dialog for a name, an optional first chapter, and an optional genre.

**Fix:** Both actions open that same dialog (`NewProjectHost`), on Home and in the editor. Nothing is created until Create. Regressions: `useMenuBridge.quit.test.tsx`, `CommandPalette.newProject.test.tsx`.

### Low — Empty History hid that local AI was off

**Where:** History rail with no cards, Ollama stopped.

**Repro:** The rail said “Run Write, Rewrite, Brainstorm…” while those tools could not run. The footer pill was the only place that said Ollama was offline.

**Fix:** The inbox sentence stays, and a second sentence says “Local AI is off.” when Ollama is stopped. When Ollama is running, that sentence is absent. There is still no second setup card. Regression: `historyEmptyOfflineNudge.test.ts`.

### Low — Long chapter titles had no tooltip

**Where:** The chapter title field above the manuscript.

**Repro:** A long title scrolls inside the field. The project name in the header exposes the full name with a `title` tooltip. The chapter field did not.

**Fix:** The chapter field’s `title` is the chapter name, the same way the project field’s `title` is the project name. Regression: `DocumentEditor.titleEnter.test.tsx`.

## Open (Low)

| Where | What | Recommendation |
| --- | --- | --- |
| More Tools at 1024×700 | Unpin and Reset sit below the fold. The menu scrolls (`scrollHeight` greater than the client box). | Leave it. The fade already marks that there is more. |
| Home header at 1024 | AI pill, Story Tools, Search, Shortcuts, Help, and Settings share one row with about 4px to spare. Nothing was clipped. | Leave it unless a later control is added to that row. |
| Cleanup spell list | “recieved” is in the clear-misspelling map. “wated” is not, so the offer does not promise to fix it. The offer still appeared after a messy `.md` import. | Leave the map alone unless a word meets the existing distance-1 rule. |

## Checked, not changed

- Recycling Bin empty state and a binned row offer Restore and **Empty bin** (with confirm). Body text and buttons had no “Delete forever”. Existing tests cover this. A custom rewrite preset’s confirm still says “Delete”; that is not the bin.
- AI pill text is “Ollama offline” on Home and in the editor. The Bible chip says “names checked locally · AI offline”. Neither says Online or Synced. A key on file is not involved in this Local pass.
- Tutorial auto-opens on an empty library. Next advances the slide. Start writing closes it.
- New project dialog sets the project name, optional first chapter, and genre. Typing in the editor works. Find (Ctrl+F) reported one match for “harbour”.
- Import of `.md`, `.odt`, and `.docx` each opened a project with two chapters and the expected prose. Export downloaded a `.zip`.
- Settings tabs (Appearance, AI & Models, Voice, Shortcuts, Data, About, Account) open. Account already says it is a local profile. Theme swatches, Sans/Serif, and Compact/Book/Loose stay inside the panel at 1024 and 1280. Approved themes, the serif editor font, tooltips, and shortcuts were not redesigned.
- Parsed `--dc-on-accent` / `--dc-accent` and `--dc-accent-text` / `--dc-surface` pairs from `themes.css` are all at least 4.5:1.
- Editor tools wrap to a second row below 1240px. At 1024 the right sidebar is the History tab, not a docked column. No overlapping header controls with a long project name.
- Story Bible, First Draft, Canvas, World Map, Story Tools, Promise tracker, command palette, Help, and About opened with no page errors.
- `prefers-reduced-motion: reduce` zeros animation in `src/index.css` and `tutorial.css`. The walker’s home-card check did not land on Home after reload, so motion was confirmed in CSS, not by watching the cards.
- No page errors and no console errors during the walk.
