# DreamCatcher Implementation Plan

> **For agentic workers:** Implement **one phase per `/goal` session**. Track progress in `docs/TRACKER.md`. Follow `docs/architecture/*` and the design spec. Steps use checkbox syntax for tracking.

**Goal:** Ship DreamCatcher — a Tauri 2 + React local AI writing app for Linux Mint, offline via Ollama, optional Grok cloud/images.

**Architecture:** Layered UI → domain → `callAI` router → SQLite/secrets (see `docs/architecture/ARCHITECTURE.md`).

**Tech Stack:** Tauri 2, React 19, TypeScript, Tailwind, shadcn/ui, Tiptap, Zustand, SQLite, Ollama, xAI Grok.

**Spec:** `docs/superpowers/specs/2026-07-12-dreamcatcher-design.md`  
**Tracker:** `docs/TRACKER.md`  
**Goal runner:** `docs/GOAL.md`

---

## File map (create across phases)

See `docs/architecture/folder_structure.md` for the full tree. Critical first files:

| Path | Responsibility |
|------|----------------|
| `src-tauri/` | Native shell, DB, secrets, dialogs |
| `src/App.tsx` | Route homepage vs editor |
| `src/ai/router.ts` | `callAI` |
| `src/domain/prompt/bible.ts` | Story Bible injection |
| `src/components/editor/Editor.tsx` | Tiptap |
| `src/components/selection/SelectionMenu.tsx` | Floating tools |
| `src/components/sidebar-right/HistoryCard.tsx` | Output cards |

---

## Phase 0 — Scaffold

**Files:**
- Create: Tauri+Vite+React app at repo root (alongside `docs/`, `references/`)
- Create: `README.md`, placeholder `src/assets/logo.svg`, `src-tauri/icons/*`
- Modify: `.gitignore`

- [ ] **Step 1:** Create Tauri 2 app with React-TS template in the project root without deleting `docs/` or `references/`.

```bash
# From /home/davis/Documents/DreamCatcher — use npm create tauri-app carefully;
# if interactive, prefer: scaffold in /tmp then merge, OR non-interactive flags.
npm create tauri-app@latest . -- --template react-ts --manager npm --yes
# If `.` not empty, scaffold to /tmp/dreamcatcher-app and move src, src-tauri, configs into repo.
```

- [ ] **Step 2:** Add Tailwind v4 or v3 + shadcn/ui baseline; confirm `npm run tauri dev` opens a blank native window on Linux.

- [ ] **Step 3:** Add placeholder logo SVG + set window title `DreamCatcher` in `tauri.conf.json`.

- [ ] **Step 4:** Write `README.md` with: Mint deps, Ollama install, `npm install`, `npm run tauri dev`, link to `docs/GOAL.md`.

- [ ] **Step 5:** Update `docs/TRACKER.md` Phase 0 checkboxes to `[x]`; set Current focus to Phase 1.

**Verify:** Native window titled DreamCatcher; no browser required.

---

## Phase 1 — App shell (Module 1)

**Files:**
- Create: `src/components/homepage/*`, `src/components/layout/ThreeColumn.tsx`, `src/components/shell/*`
- Create: `src/styles/themes.css`
- Modify: `src/App.tsx`, `src-tauri` menus

- [ ] **Step 1:** Implement homepage matching reference “Main Page when you first start the app.png”: pastel gradient, centered brand, + New, project cards area (can be empty state), local widgets (not marketing widgets).

- [ ] **Step 2:** Implement editor shell `grid`/`flex` three columns (~240 / 1fr / 320) with drag resizers; top tool bar buttons with chevrons (dropdowns can be empty panels).

- [ ] **Step 3:** Wire View → Focus Mode and F11 to hide both sidebars; status badge “Local Mode • Ollama” (connection real later).

- [ ] **Step 4:** Register native menus File/Edit/View/AI/Help (Quit, stub New Project).

- [ ] **Step 5:** Update TRACKER Phase 1; Current focus → Phase 2.

**Verify:** Manual — homepage → fake “open project” → editor layout; resize; focus mode; compare to Fresh Story.png.

---

## Phase 2 — Persistence & projects

**Files:**
- Create: `src-tauri/src/db/*`, `src-tauri/src/commands/db.rs`, `src/domain/projects/*`

- [ ] **Step 1:** SQLite schema: projects, documents, settings; migrations; XDG data path.

- [ ] **Step 2:** IPC: create/list/open/rename/delete project; document tree CRUD.

- [ ] **Step 3:** Hook homepage + New to real DB; opening a project loads editor with docs tree.

- [ ] **Step 4:** Autosave document body on debounce.

- [ ] **Step 5:** `cargo test` for migration + CRUD; update TRACKER.

**Verify:** Restart app — project and typed doc content persist.

---

## Phase 3 — Editor & selection

**Files:**
- Create: `src/components/editor/*`, `src/components/selection/SelectionMenu.tsx`

- [ ] **Step 1:** Tiptap with Bold/Italic/Underline/headings/align; placeholder “Type here…”.

- [ ] **Step 2:** Bottom chips: Generate Rough Draft / Generate 3 Openings / Chat About an Idea (wire later; chips visible).

- [ ] **Step 3:** Selection menu positioning above selection; word vs sentence+ option sets per Module 5/8; Escape/click-away dismiss.

- [ ] **Step 4:** Live word count in top bar.

- [ ] **Step 5:** Update TRACKER.

**Verify:** Highlight word vs paragraph shows different menu options.

---

## Phase 4 — Story Bible

**Files:**
- Create: `src/domain/bible/*`, `src/domain/prompt/formatBibleForPrompt.ts`, `src/components/bible/*`, `src/stores/bibleStore.ts`

- [ ] **Step 1:** Vitest for `formatBibleForPrompt` (enabled/disabled, exclude ids).

- [ ] **Step 2:** DB table/JSON for bible; Zustand hydrate; sidebar Switch.

- [ ] **Step 3:** Modal tabs Overview / Characters / World / Plot + Key Details + master toggle.

- [ ] **Step 4:** Ctrl/Cmd+B; export/import Bible JSON.

- [ ] **Step 5:** Update TRACKER.

**Verify:** Toggle off excludes bible text from formatter unit tests + UI badge hidden.

---

## Phase 5 — AI router + Ollama + History

**Files:**
- Create: `src/ai/router.ts`, `src/ai/ollama.ts`, `src/ai/types.ts`, `src/domain/history/*`, `src/components/sidebar-right/*`

- [ ] **Step 1:** Vitest provider resolution (local/cloud/hybrid/force).

- [ ] **Step 2:** Ollama adapter streaming + AbortSignal cancel; health command.

- [ ] **Step 3:** History tab: pending/complete/error cards; Insert/Replace/Copy via Tiptap.

- [x] **Step 4:** Temporary “Test generate” button that calls `callAI` and shows a card (remove or hide after Phase 6).

- [ ] **Step 5:** Update TRACKER.

**Verify:** With Ollama + model, stream appears in History; cancel stops.

---

## Phase 6 — Write tool

**Files:**
- Create: `src/components/tools/write/*`, `src/stores/writeSettings.ts`

- [x] Implement Auto / Guided / Tone Shift + settings (cards, length, creativity, prose mode stub list).
- [x] Prompt includes Bible + last 400–600 words.
- [x] N cards in History with chiclets, Insert/Replace/Copy/Keep & continue.
- [x] Update TRACKER.

**Verify:** Module 3 manual checklist in `testing_plan.md`.

---

## Phase 7 — Rewrite tool

**Files:**
- Create: `src/components/tools/rewrite/*`

- [x] Presets per Module 4; custom preset persistence.
- [x] Toolbar + selection Rewrite; before snippet on cards.
- [x] Update TRACKER.

**Verify:** Replace updates editor selection.

---

## Phase 8 — Describe / Expand / Brainstorm

**Files:**
- Create: `src/components/tools/{describe,expand,brainstorm}/*`

- [x] Shared preset panel pattern; Brainstorm category grid from reference image.
- [x] Add to Bible / Use in scene actions.
- [x] Wire SelectionMenu entries.
- [x] Update TRACKER.

**Verify:** Module 5 checklist.

---

## Phase 9 — Chat & Settings

**Files:**
- Create: `src/components/settings/*`, chat panel under `sidebar-right`

- [x] Chat with Bible + last 300 words system context.
- [x] Settings tabs: Appearance themes, AI (local URL for now), Shortcuts, Data stubs, About.
- [x] Update TRACKER.

**Verify:** Theme switch updates CSS variables app-wide.

---

## Phase 10 — Draft, Canvas, Plugins, extra tools

**Files:**
- Create: `src/components/tools/draft/*`, `src/components/canvas/*`, `src/components/plugins/*`, `plugins-builtin/*.json`

- [x] Scenes list + Generate Full Chapter → new document + History.
- [x] React Flow canvas + “Generate outline from cards”.
- [x] Ship curated plugins (~8–15 JSON templates) + Create New + toolbar pin.
- [x] Feedback, Shrink Ray, Quick Edit, Sensory Rewrite → History.
- [x] Update TRACKER.

**Verify:** Module 6/8 checklists (Visualize may still CTA until Phase 11).

---

## Phase 11 — Cloud / Grok / Visualize

**Files:**
- Create: `src/ai/grok.ts`, `src/ai/imagine.ts`, `src/ai/openaiCompat.ts`, secrets commands
- Modify: settings AI tab; Visualize tool

- [x] Secure key storage; Test Connection.
- [x] Route cloud/hybrid per `cloud_grok_integration.md`.
- [x] Visualize options + image History card (insert/download/regenerate).
- [x] Force Grok toggle on tools.
- [x] Update TRACKER.

**Verify:** Module 10 checklist (skip live Grok if no key; leave note in TRACKER).

---

## Phase 12 — Export, polish, packaging

**Files:**
- Create: export/import commands; GitHub/CI optional
- Modify: polish animations/toasts; `tauri.conf.json` bundle targets

- [x] `.zip` round-trip excluding secrets.
- [x] Ctrl+K command palette; toasts; loading animation.
- [x] Bundle `.deb` + AppImage; Mint smoke test.
- [x] Run full `testing_plan.md` release gate.
- [x] Mark all TRACKER phases complete; Current focus → “v0.1 done”.

**Verify:** Install `.deb` on Mint; full writer flow offline; export/import.

---

## Spec coverage check

| Spec area | Phase |
|-----------|-------|
| Shell / nav | 1 |
| Projects / tree | 2 |
| Editor / selection | 3 |
| Story Bible | 4 |
| AI local | 5 |
| Write | 6 |
| Rewrite | 7 |
| Describe/Expand/Brainstorm | 8 |
| History/Chat/Settings | 5, 9 |
| Draft/Canvas/Plugins | 10 |
| Cloud/Grok/Visualize | 11 |
| Export/polish/package | 12 |

## Execution

Prefer: **one `/goal` per phase** using prompts in `docs/GOAL.md`.

After all phases: optional subagent code review on the branch.
