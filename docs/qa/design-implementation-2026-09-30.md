# DreamCatcher design round: implementation results (2026-09-30)

Source findings: `gui-round-2026-09-30.md`. Baseline main `f3b6a7a`; final main `676f0f6` (before this docs PR).
All ten suggestions were implemented as one small PR each, in the ranked order, each squash-merged with `--match-head-commit` after a full green gate. Nothing was pushed to main directly. Rust was not touched (no cargo runs).

Screenshots: `/workspace/DreamCatcher-QA/design-shots/` (before/after from the Playwright harness), `/workspace/DreamCatcher-QA/design-shots/hands/` (real AppImage window). Paths below are relative to `design-shots/`.

## Per suggestion

| # | Change | PR | Merge SHA | Tests added/updated | Before / after |
|---|---|---|---|---|---|
| 1 | Merged header + contextual format bar (shown only when editing). Manuscript starts at y=97 instead of 149 at 1280x800. | #80 | 8712324 | FormatToolbar.test (7), EditorHeader.merged.test (4) | before01/after01-editor-{1280x800,1024x640} |
| 2 | Resizable + collapsible chapter sidebar, persisted width, word counts, drag reorder, keyboard reorder (with Undo toast) | #81 | b83c536 | chapterOrder.test, ThreeColumn.test, LeftSidebar.test (rewritten), sidebar-drag-smoke (16/16) | before02/after02-sidebar, after02-sidebar-wide, sidebar-01..03 |
| 3 | Design tokens: one compact-control size set, type scale, icon stroke; >=24px hit targets kept. `.dc-icon-btn-sm` inherits colour on purpose (forcing muted colour failed contrast). | #82 | 44b2f0a | designTokens.test (8), hitTargets.test updated | before03/after03-{sidebar,editor} |
| 4 | In-app editor context menu on FloatingLayer (Cut/Copy/Paste/Select all + AI actions, More submenu); native menu suppressed in the editor (fixes F8) | #83 | bd02ba2 | EditorContextMenu.test (16), editorClipboard.test (12), ctxmenu-clipboard-smoke (17/17), edge-menus-smoke rewritten | before04-native-menu-over-toolbar-appimage, ctx4-01-context-menu, ctx4-02-no-selection |
| 5 | Status bar declutter: AI pill + one chip, rest in a "..." popover (accent dot only when something is waiting) | #84 | 4191e86 | StatusBadge.test (+5, 1 updated) | before05/after05-statusbar, -statuspopover |
| 6 | Story Bible header: tabs + one overflow menu (toolbar 145px -> 124px; expected clip total 975) | #85 | 3c58b76 | BibleActionsMenu.test (9); entryPoints + pr40SmokeFixes tests updated | before06/after06-bible-*, after06-bible-menu-* |
| 7 | History card: one inline primary action + "More actions" menu (Insert before/after, Keep, Delete etc. stay reachable) | #86 | 71c1d9b | historyCardOverflow.test (15), historyCardTestUtils, 6 history tests updated, insert-before-smoke updated | before07-history, after07-history, after07-history-menu |
| 8 | Home cards: labelled Series chip (icon+text), full-ink controls for contrast, excerpt / "No text yet". Also fixes the leftover low-contrast Series label/trash icon. Found+fixed a loader bug (project marked "seen" before read finished). | #87 | 552de22 | projectExcerpt.test (6), Homepage.cards.test (7) | before08-home, after08-home |
| 9 | First-chapter empty state "Start writing, or import a manuscript" (+ "Import a manuscript..." button that says it opens as a new project) | #88 | 0190e84 | EmptyChapterHint.test (5) | before09-empty, after09-empty |
| 10 | One shared About/Help surface (`AboutPanel` + `aboutCopy.ts`) used by the command palette, header "?" and Settings > About | #89 | 11d1daf | AboutPanel.test (7) | before10/after10-about-{palette,settings} |
| - | QA harness (`qa/harness/`): gate.sh, tutorial-dismissal fix for bg-sync-smoke + quiet-persist-smoke, clip/theme audits, ctxmenu smokes, sidebar/clipboard smokes, README | #90 | 676f0f6 | - | - |

## Final gate numbers (last PR and main)
- vitest: 308 files / 2804 tests (baseline f3b6a7a: 293 / 2504).
- `npx tsc --noEmit` and `npm run build`: clean.
- dialog-clip-audit: 975 measured, 0 failing (3 viewports x 13 themes). Baseline 936.
- theme-audit-app-wide: 13/13 themes, low=0 clipped=0 overlaps=0, pageErrors 0.
- Context-menu edge smokes: 1240 checks, 0 failing.
- Feature smokes: bg-sync 21/21, quiet-persist 8/8, insert-before 23/23, factions 9/9, factions-everywhere 4/4.
- Gate logs: `/workspace/d10-logs/pr0N/`.

## Real AppImage hands-on pass
AppImage: `/workspace/builds/DreamCatcher_main_676f0f6.AppImage` (built from main 676f0f6, before this docs PR; docs only since).
Safety: real DB backed up to `/workspace/backups/dreamcatcher.db.pre-design-round-20260930-1337.bak`; no stale AppImage was running. The app was started once against the real data dir only to confirm launch; all editing was done against a copy (`XDG_DATA_HOME=/workspace/appdata-handson`). Real DB md5 unchanged afterwards (`6806b1a2...`).
Screenshots: `design-shots/hands/` (originals in `/workspace/screenshots/d10/hands/`).

Verified in the real WebKitGTK window:
- Home: new cards (Series chip, excerpt, "No text yet"). `hands/01-home.png`, `hands/app-launch.png`
- Merged header, contextual format bar, sidebar with word counts/grips, slim status bar.
- Right-click on a selection opens exactly ONE in-app menu and no native menu. `hands/03-rightclick-selection.png`
- Shift+F10 opens the same menu. `hands/07-shiftF10.png`
- Clipboard via real mouse clicks: Copy replaced a sentinel with the selection; Cut put the paragraph on the clipboard and removed it (286 -> 239 words, `hands/12-after-cut.png`). Native Ctrl+C works.
- Paste from the menu shows the honest toast "Paste isn't available from the menu here. Press Ctrl+V instead." (WebKitGTK blocks async clipboard read; designed fallback). Ctrl+V itself was not separately re-verified after this.
- Shift+F10 -> Down -> Enter ran Copy (verified via xclip).
- Menu opened near the bottom edge stays inside the window (`hands/18-edge-bottom.png`).
- Sidebar: pointer drag-resize (245 -> 345px), pointer drag-reorder, and both persisted across kill + relaunch (`hands/14-sidebar-wider.png`, `16-after-drag.png`, `17-relaunch.png`).
- Status "..." popover opens ("Ollama - local", System check, Refresh status) (`hands/28-status-popover.png`).
- About dialog from the command palette shows shared copy with Replay tutorial / Keyboard shortcuts / Run system check (`hands/30-about.png`).

Observed at the time, since FIXED (see "Follow-up 2026-09-30 (PM)" below): after a RIGHT-CLICK open, Down/Enter did not activate an item. Confirmed cause: a mouse-opened menu never took focus, so keys went to the ProseMirror editor.

NOT exercised in the real window in the first pass (most are now covered by the follow-up below; originally covered only by vitest + Playwright smokes):
- History card and its overflow menu (no AI cards available; only smollm:135m connected).
- Story Bible header/overflow menu; first-chapter empty state (needs a fresh project); keyboard sidebar resize; keyboard chapter reorder + Undo toast; header "?" entry; Settings > About in the real window.
- Context-menu left/right edge positions (only bottom tried; the Playwright edge smokes cover all edges).
- Not tested on other OSes or other themes in the real window (Linux only; themes via the harness audits).

## Other notes
- Draft PR #67 (old harness branch) is stale (862 changed files vs main) and is superseded by #90. It has since been closed (see follow-up).
- Legacy scripts `smoke-livepass-r2.mjs` and `smoke-pr48-*` clicked the removed "Reorder chapters" button; fixed in the follow-up.
- Another worker's AI style-matching change (src/domain/*, AI call sites) was not touched.

## Follow-up 2026-09-30 (PM)

### Fixes
- PR #92, squash `695880f2c56c5709c0c2dc5fd25d85800adf59c7`: editor context menu keyboard navigation after a right-click. Cause: only keyboard opens (`focusFirst`) moved focus into the menu; a mouse open left focus in the editor, so ArrowDown moved the caret. Now the menu container takes focus on mouse open. ArrowDown/ArrowUp/Home/End/Enter/Space work, "More" opens with Enter/Space/Right, Escape and Enter return focus to the editor, and typing or Ctrl/Meta shortcuts close the menu and hand focus back to the editor (so Ctrl+C / Ctrl+V still act on the manuscript). `shell/anchoredMenu.tsx` (the FloatingLayer/AnchoredMenu users: toolbar, status popover, history overflow, Bible overflow, etc.) also gets a host keydown listener so ArrowDown/Home/End/ArrowUp and Escape work from the toggle.
- PR #93, squash `82591d74a6baa9ef7cb79871e6fe3734bc754a44`: second bug found during the hands-on pass. Toolbar toggles use `onMouseDown preventDefault`, so a mouse click leaves focus on `<body>` and the #92 host listener never fired (More Tools + ArrowDown did nothing in the real window). A document-level keydown listener, active only while a menu is open, now handles unmodified arrows/Home/End when the target is `body`/`documentElement`; it does not steal keys from editable targets.
- Tests written first and failing before the fix: 5 new in `EditorContextMenu.test.tsx`, `anchoredMenu.keyboard.test.tsx` (new file, 2 tests added in #93), and ctxmenu-clipboard-smoke extended to 25/25 (`qa/harness/`).
- Gates on #92 and #93: vitest 309 files / 2815 tests, tsc, build, dialog-clip-audit 975 measured / 0 failing, theme audit, bg-sync 21/21, quiet-persist 8/8, insert-before 23/23, factions 9/9 + 4/4, ctxmenu edge smoke 1240/0, ctxmenu-clipboard-smoke 25/25.
- Draft PR #67 closed with a comment that #90 supersedes it.
- Legacy smokes `smoke-livepass-r2.mjs` and the 17 `smoke-pr48*.mjs` files no longer click "Reorder chapters" (they count the permanent `Reorder <title>` grips), go through the Bible overflow menu (`bible-actions-trigger` / `bible-action-update`), use an exact match for the Chapter 2 selector, and set `backgroundBibleScan: 'off'`. All 18 report ALL PASS (6 checks) against a dev server. They now live in `qa/harness/legacy/`.

### Real AppImage hands-on (follow-up)
AppImages: `/workspace/builds/DreamCatcher_main_695880f.AppImage` (has #92) and `/workspace/builds/DreamCatcher_main_82591d7.AppImage` (has #92 + #93; used for the More Tools re-check). Real DB backed up to `/workspace/backups/dreamcatcher.db.pre-followup-*.bak`; all work was on a copy (`XDG_DATA_HOME=/workspace/appdata-handson`); real DB md5 unchanged (`6806b1a2...`). Screenshots: `design-shots/hands2/` (kept on the QA box, not in the repo; originals `/workspace/screenshots/d10/hands2/`).

Verified in the real window:
- Right-click then Down then Enter runs an item (clipboard became the selection) `hands2/02-rc-open, 03-rc-down, 04-rc-enter`; End jumps to the last item `05-rc-end`; Escape returns focus to the editor `06-rc-escape`.
- Shift+F10 inside the editor opens the menu, Down navigates `70-shiftf10, 71-shiftf10-down`; Escape returns focus and typing goes to the editor `72`.
- Ctrl+V pastes clipboard text into the editor `08-ctrlv`.
- Keyboard sidebar resize: Left 350 to 295, End to 423, Home to 183 `32/33/34-kb-*`.
- Keyboard reorder: Down on a chapter grip moved it and showed the toast "Moved 'Chapter 2...' to position 2 of 2" with Undo; Undo restored the order `41-kb-reorder-toast, 43-after-undo`.
- History card: a real Write card was generated with the local smollm:135m model (no cloud cost). One primary Insert plus a "..." overflow (Copy, Keep & continue, thumbs up/down, Delete) `81-card-done, 85-card-overflow-down`. After a mouse open, Enter on the first item copied the card text.
- Story Bible overflow menu (Ctrl+B, then "..."): Update Bible from this chapter (disabled with hint when the chapter is hidden from AI), Export JSON, Import... `51, 53-bible-overflow-down`.
- First-chapter empty state in a fresh project: "Start writing, or import a manuscript" plus an Import button `91-empty-chapter`.
- Header "?" opens the shared About dialog `09-help`; Settings > About shows the same copy `11-settings-about`.
- Context menu near the left edge, bottom edge (flips upward) and top edge stayed inside the window `edge2-left, edge2-bottom, edge2-top`; a right-side position (about 200 px from the edge) also stayed inside `edge3-right`.
- On the 82591d7 build: More Tools opened with a mouse click, then Down, End and Escape were driven. Down and End moved/scrolled the open menu (End showed the tail of the list with the tray section) and Escape closed it `102-moretools-open ... 105-moretools-escape`. The screenshots do not show a visible focus ring on the highlighted item, so item activation with Enter on this toolbar menu was verified by the Playwright smoke (`toolbar-menu-mouse-open-arrowdown-enters-menu`), not in the real window on 82591d7.

Still NOT verified / caveats:
- A context menu placed truly flush against the right edge or a corner in the real window: my clicks there landed on the side panel or taskbar. Covered only by the Playwright edge smoke (1240 checks).
- "Ctrl+C while the menu is open" in the real window is inconclusive (the clipboard already held the same word as the selection). It passes in Playwright (`rightclick-ctrl-c-copies-selection`).
- Enter on a mouse-opened toolbar menu item in the real window on the 82591d7 build (see above).
- The items above were exercised on the 695880f build, not re-run on 82591d7 (the only diff is #93, which affects toolbar menus opened by mouse).
- Accidental edits in the throwaway copy: one Insert (undone) and one "Hide from AI" toggle on Chapter 2.
- Linux/WebKitGTK only.
