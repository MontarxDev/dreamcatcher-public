# GUI + design retest — 2026-09-30 (main `9a91203`, v0.2.0; fixes merged through `9505e1e`)

Screenshots (not committed; docs/qa holds text only) live on the QA box at `/workspace/DreamCatcher-QA/gui-round-2026-09-30-shots/`.

Scope: full GUI/design retest at `9a91203` (v0.2.0): #65 context menus, #68 pdf.js worker, #39 first-run tutorial, #69 version, plus re-checks of Insert before/after, Factions, Preview decoration, Background Bible sync, Custom Base URL, Bible CSV import, Chat edits.

## Environments
- **Real AppImage** built from `9a91203` (`/workspace/builds/DreamCatcher_main_9a91203.AppImage`) and rebuilt from `43bc7d3` (`DreamCatcher_main_43bc7d3.AppImage`), launched on the box Xvfb desktop (1280x800; window about 1280x719) with an isolated profile (`XDG_DATA_HOME=/workspace/gr-xdg/...`). The real `~/.local/share/DreamCatcher` DB was backed up first (`/workspace/backups/dreamcatcher.db.pre-guiround-20260930-0539.bak`) and not written by these runs. A stale ad5b1f2 AppImage from Sep 27 was found running and was killed.
- Vite + headless Chrome/Playwright at 1024x640, 1280x720/800, 1920x1080 (800x560, 800x600, 1280x500 for menus/tutorial), all 13 themes.
- Fresh worktree `/workspace/DreamCatcher-guiround` with a real `npm ci` (no symlinks).

## Baseline at `9a91203`
| Gate | Result |
|---|---|
| vitest | 287 files / 2491 tests (1 load-flaky timeout on the first run; passes in isolation, see F2) |
| tsc --noEmit | clean |
| vite build | ok |
| cargo test | 144 (app) + 8 (`dreamcatcher-db`) pass; `cargo fmt --check` clean |

After the fixes (PR #76 branch): vitest 293 files / 2504 tests pass, tsc/build clean; cargo 144 pass and fmt clean (last Rust change was #75).

## Harness results
| Harness | Result |
|---|---|
| dialog-clip-audit.mjs, 3 viewports × 13 themes, at `9a91203` | 936 measured / 0 failing, pageErrors 0 |
| dialog-clip-audit.mjs default set, re-run on the #73 branch | 624 measured / 0 failing, pageErrors 0 |
| ctxmenu edge smoke (`qa/harness`) | 356/356 |
| `ctxmenu/run-all.sh` (4 viewports) | 1032 checks / 0 failing at `9a91203`; re-run on the #72 and #73 branches: 1032 / 0 |
| insert-before-smoke | 23/23 |
| factions-smoke / factions-everywhere | 9/9, 4/4 |
| bg-sync-smoke, quiet-persist-smoke | 17/21 and 1/8 as-is; 21/21 and 8/8 once the tutorial modal is dismissed (H1) |
| theme-audit-app-wide (13 themes × 30 screens) | low-contrast 0, clipped 0, overlaps 0, pageErrors 0. Lowest ratio 3.25–3.48 = trash icon on Home cards in pastel themes (icon threshold 3:1 passes) |
| gui-round-lint (13 themes × 3 viewports × editor/home + Tab walk) | before: 9 controls under 24px, truncated chapter titles, one 11px text; after #73/#74/#76: 0 tiny, 0 small text, 0 unnamed buttons |

## Findings
| ID | Sev | Finding | Status |
|---|---|---|---|
| F1 | Medium | About showed "Version 0.1.0" (Settings → About) and "Version 0.1." (About dialog) on the 0.2.0 build; seen in the real AppImage | Fixed #70 |
| F2 | Low | `chunkChapter` stability test times out at 5s when the suite runs alongside cargo/vite | Fixed #71 |
| F3 | Medium | Right-click on any non-text UI (Home, header) in the WebKitGTK AppImage shows the browser menu (Back/Forward/Stop/Reload) | Fixed #72 (verified in the rebuilt AppImage: no menu on Home) |
| F4 | Low | Nine controls were 20–22px hit targets: Hide-from-AI eye, Open Story Bible, Story Bible switch, History All/Keepers, Status actions, Focus mode, Home "Series" | Fixed #73 |
| F5 | Medium | Sidebar chapter titles cut at about 110px: "Chapter 1 — The Burn Pile" read "Chapter 1 — T…" | Fixed #74 (two-line clamp) |
| F6 | Low | Native Help menu had no way to replay the tutorial (only the in-app ? dialog); AI menu showed a static disabled "Local Mode • Ollama" even when Ollama is offline or cloud is used | Fixed #75 (Help → Welcome Tutorial…; AI item relabelled "Local-first AI · live status in the status bar") |
| F7 | Low | Home import-formats helper was 11px | Fixed #76 |
| F8 | Low | Right-click on a word in the editor in the AppImage opens both our selection toolbar and the native WebKit menu (Cut/Copy/Paste/…). The native menu sits over the toolbar and covers "Quick Edit" | Not changed, on purpose. Native Cut/Copy/Paste/spellcheck are useful and #65's test deliberately leaves it; the stale doc-comment in SelectionMenuTriggers was corrected. Shift+F10 / Menu key open only our tools. Proper fix = in-app Cut/Copy/Paste in the selection toolbar (design list #4) |
| F9 | Low | Two About surfaces with different copy (command-palette About dialog vs Settings → About) | Version fixed in both; copy consolidation on the design list |
| F10 | Low | Home "Series" reads like a tag, not an action; trash and Series contrast 3.3–3.5:1 (passes the 3:1 icon threshold, not 4.5:1 for text) | Hit target fixed #73; label/contrast on the design list |
| F11 | Info | Bible chip text moves "background sync starting" → "✓ 0/1 chapter" after the first scan; honest, but "starting" can linger about a minute | No change |
| H1 | Info | Older harness scripts fail against the first-run tutorial (fresh localStorage → modal intercepts clicks) | Harness only. Call `completeTutorial()` + `setTutorialOpen(false)` after `__DC__` is ready (done in the `*-gr.mjs` copies); not yet folded into `qa/harness` |

No dead controls, no keyboard-focus traps, no unnamed buttons and no page errors found. The only element without a visible focus ring in the Tab walk is the ProseMirror editor (caret, expected).

## Not run / limits
- Context menus at the four window edges were not exercised in the real WebKitGTK window (xdotool cannot resize the 1280x719 window). Real-window checks: mid-window right-click, word/sentence selection, Help/About/Settings, tutorial first run and Help replay. Edge coverage comes from headless Chromium (1032 + 356 checks). Shift+F10 in the AppImage editor was not confirmed (only tried while Home was showing).
- Preview decoration, Insert before/after, Factions, CSV import and the Bible sync panel were verified in the Vite harness (Preview in all 13 themes), not in the AppImage. PDF-import timing and quit-during-pending-quiet-update relaunch were not re-run.
- The small-window tutorial was checked at 800x560 and 1024x640 in the harness only.
- Screenshots were inspected visually; there is no automated visual diffing.

## Design critique: ranked suggestions (not implemented)
1. Merge the three stacked toolbars (app header, AI pills, format bar): slimmer header plus a contextual format bar. Biggest step toward a calmer, less cluttered chrome.
2. Resizable, collapsible chapter sidebar with a remembered width (the two-line clamp is a stopgap); chapter word counts and drag-reorder instead of the Reorder toggle.
3. Unified compact-control tokens: one 28px control size (icon button, chip, switch), one UI type scale, one icon stroke width; retire ad-hoc `p-0.5/p-1` buttons.
4. In-app editor context menu (Cut/Copy/Paste/Select all + AI actions) so the native WebKit menu can be suppressed everywhere and never overlaps the selection toolbar.
5. Status bar declutter: AI pill, Bible chip, "Set up local AI", ellipsis and grip compete. Keep pill + one chip, move the rest to a popover.
6. Story Bible modal header: toggle, search, Export, Import, Update, Background sync and Review in one row. Group into tabs + one overflow.
7. History card action row (Insert, Replace, Copy, Preview, Edit, thumbs, Delete): one primary action plus an overflow menu.
8. Home cards: replace the "Series" text with a labelled chip/icon, raise trash and Series contrast to 4.5:1, add an excerpt or cover colour.
9. First-chapter empty state: "Untitled" / "Type here…" → "Start writing, or import a manuscript" with both actions.
10. One About/Help surface (About dialog, Settings → About and Help share copy and version).

## PRs (all squash-merged with `--match-head-commit`)
| PR | Title | Merge SHA |
|---|---|---|
| #70 | fix(about): show real app version | `2561d95` |
| #71 | test: de-flake chunkChapter stability | `f5f4f8d` |
| #72 | fix(ui): no browser Back/Forward/Reload right-click menu on plain UI | `edc4819` |
| #73 | fix(ui): ≥24px hit targets | `4ea78f4` |
| #74 | fix(ui): sidebar chapter titles wrap to two lines | `8bf7bc2` |
| #75 | feat(menu): Help → Welcome Tutorial…, honest AI-menu label | `43bc7d3` |
| #76 | fix(home): import-formats helper 12px | `9505e1e` |

## Screenshots (`gui-round-2026-09-30-shots/`)
- `app-01-firstrun.png`: first-run tutorial (real AppImage)
- `app-08-rightclick.png`: native menu over our selection toolbar (before/unchanged, F8)
- `app-12-settings-about.png`: "Version 0.1.0" (before) → `post-06-about-dialog.png`: "Version 0.2.0" (after)
- `app-17-bottom-rightclick.png`: browser Back/Forward/Reload menu (before) → `post-01-home-rightclick-no-native-menu.png` (after)
- `post-02-help-menu.png`, `post-03-help-tutorial-replay.png`: Help → Welcome Tutorial…
- `app-10-bible.png`, `app-05-editor-empty.png`, `themes/*` (13 themes: editor+history, chat, settings, bible), `tutorial/*` (1280x800, 1024x640, 800x560)
