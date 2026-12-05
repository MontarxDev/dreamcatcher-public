# First-run tutorial (illustrated carousel)

Date: 2026-09-24  
Status: Locked (Approach A + visual comps approved)  
Audience: Implementer on `feat/first-run-tutorial`

## Problem

New writers open DreamCatcher and do not discover the selection tools (highlight text → floating menu with Rewrite, Expand, Describe, More…), Home → project flow, writing desk, Story Bible, or Continuity Coach. Today “Help” in the command palette only opens Shortcuts. There is no product tour and no replay path.

## Goals

1. Beautiful **first-run illustrated carousel** with CSS/theme-token mock animations (no Lottie/video dependency).
2. Auto-open **once** on first launch when the library has **zero projects** and the user has not completed/skipped.
3. **Skip allowed** — Skip and Finish both mark the tutorial done; replay remains available.
4. **Replay from Help only** (lightweight Help dialog with Replay + Shortcuts).
5. Hero beat teaches **highlight → selection tools** with an animated example rewrite (accurate to the real floating `SelectionMenu`, not a fake OS right-click menu).
6. Focused **6 slides**; easy Back / Next / dots navigation; does not break Dependency Gate, First-time Cleanup, or real editor/AI flows.
7. Visually match approved comps: cream paper, terracotta accents, calm serif titles, soft mock chrome using live CSS variables where possible.

## Non-goals (v1)

- Live spotlight tour on the real editor
- Embedded screen recordings / Lottie packs
- Live “try it” sandbox that creates projects or calls AI
- Comprehensive tour of every panel (Analyze deep dive, World Map, Canvas, plugins, voice coach)
- Auto-reopen for users who already have projects
- Settings row for Replay (Help only)
- Replacing Dependency Gate or First-time Cleanup

## Product decisions (locked)

| Decision | Choice |
|----------|--------|
| Approach | A — theme-token carousel + CSS mock animations |
| Auto-open | First app ready on Home when `!tutorialCompleted` **and** `projects.length === 0` |
| Existing libraries | No auto-open if any project exists |
| Skip | Allowed; marks completed; Help still replays |
| Replay | Help dialog → “Replay tutorial” only |
| Depth | Focused 6 slides; selection tools are the hero |
| Selection teaching | Highlight → floating selection menu (Comment, Rewrite, Expand, Describe, Quick Edit, Brainstorm, More…) |
| Right-click | Do **not** invent an OS context menu; copy may say “highlight text” / “select text” |
| Motion | CSS keyframes + existing `--dc-motion-*` / `dc-scale-in`; honor `prefers-reduced-motion` |
| Persistence | `tutorialCompleted` (+ optional `tutorialVersion: 1`) on `settingsStore` / `dreamcatcher.settings` |
| Gate order | After Dependency Gate is dismissed; never under First-time Cleanup |
| Visual | Match approved comps (cream / terracotta / calm); brand string **DreamCatcher** |

## Slide list (6)

1. **Welcome** — Product promise; soft empty-studio illustration; dots 1.
2. **Your library** — Mini Home mock; New project pulse; Import hinted.
3. **The writing desk** — Mini editor + pinned tools + History rail callout.
4. **Hero: highlight → tools** — Sentence highlights; `SelectionMenu`-like pill animates in; tool lights (Rewrite); example richer sentence appears.
5. **Story Bible & Continuity** — Bible card + Continuity Coach advisory peek.
6. **You’re ready** — Checklist; “Replay anytime from Help → Replay tutorial”; primary **Start writing** / Finish.

## UX chrome

- Modal overlay, dimmed Home behind, focus trap, Esc = Skip (marks done).
- Footer: **Skip** | progress dots (clickable) | **Back** / **Next**; last slide **Start writing** (Finish).
- Backdrop click = Skip (same as Esc).
- Replay opens at slide 1; does not clear `tutorialCompleted`.
- Reduced motion: static frames, no looping demos.

## Help surface

New lightweight **Help** dialog (About-like overlay):

- **Replay tutorial** (primary)
- **Keyboard shortcuts** → existing Settings `openTo("shortcuts")`
- One-line tip: highlight text in the editor for Rewrite, Expand, and more

Wire command palette **Help** to this dialog (keep a separate **Keyboard Shortcuts** row). Home/editor chrome: Help control that opens the same dialog (do not leave Help aliased only to Shortcuts).

## Auto-open gate

All must be true:

1. App hydrated (projects list loaded)
2. `tutorialCompleted === false`
3. `projects.length === 0`
4. Dependency Gate not blocking (after Continue / OK)
5. No exclusive overlay already open (Settings, About, Cleanup, etc.)

## Safety

- Tutorial is **pure mock UI** — no project create, no AI calls, no TipTap mutation.
- Wrap in ErrorBoundary so a slide bug cannot white-screen the app.
- Z-index below confirm dialogs; above normal Home chrome.
- Do not fight First-time Cleanup (import-only) or Dependency Gate.

## Technical sketch

### Persistence (`settingsStore`)

- Add `tutorialCompleted: boolean` (default `false`) and `tutorialVersion: number` (default `1`) to persisted `dreamcatcher.settings` partialize.
- Actions: `completeTutorial()`, `openTutorial()` / shell flag `tutorialOpen`.
- Skip and Finish call `completeTutorial()` then close.

### Components

- `FirstRunTutorialModal` — shell (overlay, dots, nav, reduced-motion).
- `tutorialSlides.tsx` — slide content + mock scenes.
- `HelpDialog` — Replay + Shortcuts + tip.
- CSS module or `index.css` keyframes for highlight sweep, menu pop (`dc-scale-in`), rewrite type-in.

### Integration

- Mount on Home (`Homepage` / `App`) when gate passes OR Help/palette requests open.
- Palette: Help → HelpDialog; add “Replay tutorial” command that opens tutorial directly.

### Tests

- Gate: zero projects + not completed → open; any project → no auto-open; completed → no auto-open.
- Skip/Finish set `tutorialCompleted`.
- Replay opens without clearing completed.
- Help opens Shortcuts via existing path.
- Reduced-motion path does not throw.
- Smoke: dead-controls / offline UI still pass; tutorial does not create projects.

### Visual QA

- Design Critic pass on modal + hero slide vs comps.
- UI Walker: open Help → Replay; complete and skip paths; Esc.
- Screenshots under `/workspace/screenshots/tutorial-*` for retest docs.

## Out of scope follow-ups (optional later)

- `tutorialVersion` bump to re-offer after major UX changes
- Per-slide deep links from Help
- Voice / dictation coach mark (separate `stt` flag)

## Success criteria

- New empty-library user sees the tour once, can skip, can replay from Help.
- Hero slide clearly shows selection tools with an example.
- No regressions to Gate, Cleanup, Home empty state, or selection menu in the real editor.
- Looks like the approved cream/terracotta comps while using live theme tokens.
