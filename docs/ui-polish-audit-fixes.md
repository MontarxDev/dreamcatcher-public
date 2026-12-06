# UI polish audit: findings and fixes

Branch `ui-polish-audit`. Source: the 35-item DreamCatcher UI audit (frontend-design, UI UX Pro Max,
web-design-guidelines, Impeccable, axe-core, Lighthouse, keyboard probes, eslint-plugin-jsx-a11y,
visual/layout crawls). Every VALID and VALID-MINOR item is fixed; QUESTIONABLE items were taken case by case.

## Fixed

| ID | What changed | Where |
|---|---|---|
| F01 | Chapter rows rebuilt: title wraps on whole words (2 lines), word count under it, hover actions overlay the row instead of eating the width; default left width 240 -> 280 (a stored 240 migrates) | `LeftSidebar.tsx`, `shellStore.ts` |
| F02 | Below ~1100px the sidebars become overlay drawers (Esc / outside click closes); unread dot on the History tab when something new lands | `ThreeColumn.tsx`, `shellStore.ts` |
| F03 | Story Bible header slimmed, Key Details moved into the Overview tab, tab bar sticky | `BibleModal.tsx` |
| F04 | Home header: wordmark left, utilities right; New/Import beside the "Projects" heading; auto-fill card grid; "Edited 3 min ago" on its own line | `Homepage.tsx`, `projectStore.ts` |
| F05 | Story Tools chips no longer shrink (`shrink-0`, horizontal scroll) | `StoryToolsPanel.tsx` |
| F06 | Accent used as text now `--dc-accent-text`; opacity-based muted text replaced by `--dc-ink-muted`; Button hover darkens via `color-mix`; butter-rose muted ink 0.72 -> 0.78 alpha | many; `themes.css`, `button.tsx` |
| F07 | Accessible names for Analyze scope/depth/surfaces, World Map journey, chat input, Quick Edit, Bible fields (`Field` labels via `aria-labelledby`), Canvas/Draft/World Map textareas | various |
| F08 | Popover max-height raised, plus a bottom fade that signals more content | `index.css` |
| F09 | "Skip to manuscript" link; chapter list is one roving tab stop (arrows / Home / End move between rows) | `EditorWorkspace.tsx`, `LeftSidebar.tsx`, `index.css` |
| F10 | `<main aria-label="Manuscript">`, labeled complementary regions, dialog `<header>`/`<footer>` -> `div[data-dialog-*]`, "Projects" h1 on home, editor sr-only h1, heading order | layout + dialogs |
| F11 | Canvas and Draft get real empty states with actions; full-screen tools share the framed-dialog look | `CanvasBoard.tsx`, `DraftPanel.tsx`, `WorldMapPanel.tsx` |
| F12 | Settings and first-run tutorial keep one size across tabs/slides | `SettingsModal.tsx`, `tutorial.css` |
| F13 | `useEscapeToClose`: Esc closes Promise tracker / Continuity Coach (also from the editor), yields to modals; both get `role="dialog" aria-modal="false"` | `useEscapeToClose.ts`, panels |
| F14 | Button sizes on the DESIGN.md scale (36 / 32 / 28); one 24px floor for hand-sized buttons | `button.tsx`, `index.css` |
| F15 | Checkbox/radio >= 24px hit area, tutorial dots get a larger invisible target | `index.css`, `tutorial.css` |
| F16 | Removed the duplicate Underline extension (StarterKit already has it); console is clean | `DocumentEditor.tsx` |
| F17 | History card previews, chat transcript, excerpts are focusable named scroll regions; Bible/Faction menus moved out of `<summary>` | sidebars, `CharactersTab.tsx`, `FactionsTab.tsx` |
| F18 | `transition-all` on progress bars -> `transition-[width,background-color]` (global reduced-motion rule already existed) | progress bars |
| F19 | Literata Variable + Source Sans 3 Variable bundled (OFL, Latin + Latin-ext, offline) ahead of the system stacks; DESIGN.md updated | `src/assets/fonts`, `themes.css` |
| F20 | Settings > Data flattened into headed sections; Ollama setup loses a nesting level | `SettingsModal.tsx`, `OllamaSetupPanel.tsx` |
| F21 | Project name editable only in the top bar; sidebar header becomes "Chapters" + totals; new-project copy updated | `EditorTopBar.tsx`, `LeftSidebar.tsx` |

## QUESTIONABLE items

| ID | Decision |
|---|---|
| Q01 | Fixed. Chapter buttons are named by their visible title (no differing `aria-label`), word count is `aria-hidden`. |
| Q02 | Not adopted. The proposal wants Lora/Raleway from a CDN, which breaks offline use and DESIGN.md. F19 bundles faces locally instead. |
| Q03 | Improved. Added the `--dc-radius-sm/md/lg` scale (8/12/16px) next to the control-size tokens, documented it in DESIGN.md, and snapped the tutorial's ad-hoc 0.45-0.85rem radii to it. The colour and font-size counts are theme-driven and left alone. |
| Q04 | Not changed, because it cannot be done cheaply. Browsers and WebKitGTK give no API to teach the built-in spellchecker new words, so it needs a custom spellcheck layer. It also does not reproduce in the real Tauri app: names show only the purple Story Bible underline, no red squiggle. |
| Q05 | Fixed. Selection toolbar prefers above the selection. |
| Q06 | Fixed. "Install Ollama" is an outline button when Ollama is already online. (The probe reports "Binary: not found" for a user-local install; accurate for PATH, so the text is unchanged.) |

INVALID items (I01-I08) were left alone, as triaged.

## Found while verifying (not in the audit)

- **Esc closed the dialog under an image lightbox** (Story Bible > Images) instead of the lightbox. The lightbox now owns the keyboard until it closes.
- **Story Bible dialog** now has a fixed height (tabs no longer make it jump) and the "Needs review" strip no longer reserves ~200px for a single item.
- **Open "More Tools" pill failed AA** in mint-breeze, seafoam, peach-cream and apricot-dawn (4.1-4.35:1); their accent text is darker now.
- **Ollama thinking models returned empty text.** `gemma4:12b` spends its whole `num_predict` budget on hidden
  reasoning, so Write cards finished "Done" but empty. Both clients (`src/ai/ollama.ts`, `src-tauri/src/ai/ollama.rs`)
  now send `think: false`; the Rust client retries without it if Ollama answers 400 mentioning `think`.
- **Continuity Coach showed raw markdown** (`## Contradictions`). It now renders through `MarkdownText`.
- Esc did not close the floating windows while the editor had focus (the editor swallows Esc); fixed in `useEscapeToClose`.
- Entry bundle cut from 1.99 MB to 1.53 MB by lazy-loading the big dialogs (`lazyOverlay`).

## Verification

Final numbers (branch head at merge time):

- `tsc --noEmit`: clean. Vitest: 352 files, 3376 tests pass (on the test machines). Rust `cargo test`: 153 pass (on the test machine).
- Lint (eslint jsx-a11y strict + stylelint-config-standard, run on the test machines): eslint 47 findings vs 51 on main,
  none new in touched files (the intentional focusable scroll regions carry a justified disable); stylelint 62 vs 62 on main
  (all style-only rules triaged INVALID in I04).
- Playwright axe crawl, identical scripts on main vs this branch: editor flows at 1440x900, 1280x800, 900x700, all
  13 themes x 3 sizes (editor, Story Bible, More Tools, Settings), home, series, and the extra/dialog crawls.
  378 states: violating nodes **3785 -> 0** (region 1471, label-content-name-mismatch 1309, landmark-unique 490,
  landmark-one-main 179, duplicate-banner 160, color-contrast 72, target-size 45, scrollable-region-focusable 29,
  h1 10, nested-interactive 8, heading-order 6, select-name 6 are all 0). Tiny targets 1414 -> 862, unnamed controls 287 -> 133.
  Both runs have the same 18 crawl-script steps that time out on a selector (script limits, not app errors).
- Real Tauri release build on a test machine with local Ollama (stock `gemma4:12b` + `nomic-embed-text`, no cloud). It ran on a
  private Xephyr display (the physical session was screen-locked, which was not touched). Exercised: home, project
  open, typing and autosave, Write + Insert, Rewrite panel, selection toolbar, Chat, Brainstorm, Analyze + review and
  apply (Story Bible filled), Continuity Coach, Promise tracker, Feedback, Draft/Canvas/World Map/Recycling Bin,
  Story Bible (all tabs, character menu, Images upload via the native file picker, lightbox, Series codex incl. "Next
  book ideas"), series create/join from home, Settings (Appearance themes, AI & Models incl. Install Ollama review
  without confirming, Data: export .zip and import a .md through the native pickers), a dark and a light theme,
  and the 960x640 minimum window with the history drawer and Story Bible.
- Not exercised: the dictation review dialog (needs a live microphone; I started and cancelled a recording, which
  discards it) and the cloud paths (no cloud keys used; the import "cloud AI" prompt was declined).

### Known leftovers

- Importing a manuscript while in Local mode still offers the cloud "Fill the Story Bible" prompt if a cloud key
  exists in the OS keyring (it needs an explicit yes, so nothing is sent by default). Worth a product decision.
- Q04 (custom spellcheck dictionary) not done, see above.
- The Tauri window cannot go below 960px (`minWidth`); at 960 the right sidebar already uses the drawer.
