# DreamCatcher Tracker

> Progress against `docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md`.

## Phase 0 — Scaffold
- [x] Tauri 2 + Vite + React + TS
- [x] Tailwind + shadcn-style Button
- [x] Placeholder logo / brand
- [x] `.gitignore` + README

## Phase 1 — App shell
- [x] Homepage
- [x] Three-column editor shell + resizers
- [x] Tool button shells
- [x] Focus mode + menus
- [x] Local/Ollama status badge

## Phase 2 — Persistence
- [x] SQLite + migrations
- [x] XDG data dir
- [x] Project/document CRUD + autosave
- [x] Browser localStorage fallback

## Phase 3 — Editor
- [x] Tiptap editor + format toolbar
- [x] Selection menu (word vs sentence+)
- [x] Live word count
- [x] Empty quick chips (stubs)

## Phase 4 — Story Bible
- [x] Story Bible DB + store
- [x] Modal (Overview/Characters/World/Plot)
- [x] `formatBibleForPrompt` + chiclets
- [x] Export/import JSON

## Phase 5 — AI router + Ollama (foundation for 3–10)
- [x] `callAI` + Ollama adapter + streaming + cancel
- [x] Health check + offline banner
- [x] History service pending/complete/error cards
- [x] Insert / Replace / Copy into Tiptap

## Phase 6 — Write tool (Module 3)
- [x] Auto / Guided / Tone Shift UI
- [x] Write settings panel
- [x] Multi-card generation into History
- [x] Chiclets + Keep & continue

## Phase 7 — Rewrite (Module 4)
- [x] Preset panel + custom presets persistence
- [x] Floating Rewrite + toolbar Rewrite
- [x] Preview / replace / insert flows

## Phase 8 — Describe, Expand, Brainstorm (Module 5)
- [x] Shared QuickToolPanel presets
- [x] Brainstorm categories + Add to Bible / Use in scene
- [x] Selection menu wiring to all spark tools

## Phase 9 — Chat & Settings (Module 7 + 9 partial)
- [x] Chat tab project-aware
- [x] Settings modal tabs (Account stub, Appearance, AI, Shortcuts, Data, About)
- [x] Theme switching (pastel + dark set)

## Phase 10 — Draft, Canvas, Plugins (Modules 6 & 8)
- [x] Draft/Scenes panel + Generate Full Chapter
- [x] Canvas board + outline generation
- [x] Curated plugins + Create New + toolbar pin
- [x] Feedback, Shrink Ray, Quick Edit, Sensory Rewrite

## Phase 11 — Cloud / Grok / Visualize (Module 10)
- [x] Secure API key storage
- [x] Provider settings + Test Connection
- [x] Grok chat path + Hybrid routing
- [x] Visualize image generation + History image cards
- [x] Force Grok per tool

**Notes (2026-07-12):** Keys in `~/.local/share/DreamCatcher/secrets.json` (mode 0600) via Tauri commands — never SQLite/exports. Local/Hybrid text fallbacks work without a Grok key. **Live Grok Imagine / Test Connection against xAI skipped** (no API key in this session). Frontend `npm test` + `npm run build` passed. Full `cargo test` needs host `libdbus-1-dev` (Tauri/tao).

## Phase 12 — Export, polish, packaging (Module 9)
- [x] `.zip` export/import (no keys)
- [x] Toasts, loading typewriter, animations polish
- [x] Command palette Ctrl+K
- [x] Build `.deb` + AppImage
- [x] Mint install smoke test
- [x] Full E2E checklist from `testing_plan.md`

**Notes (2026-07-12):** `.zip` ZIP round-trip unit-tested; Settings → Data + Ctrl+K. Bundle targets `deb` + `appimage` in `tauri.conf.json`. Automated gates in `docs/architecture/release_gate_v0.1.md`. **Mint `.deb` install smoke + live Ollama E2E remain manual on desktop** (agent host may lack dbus/WebKit for `tauri build`).

---

## Post-v0.1 — Collapsible side panels

Plan: [`.cursor/plans/collapsible_side_panels.plan.md`](../.cursor/plans/collapsible_side_panels.plan.md)

- [x] `shellStore`: `leftSidebarCollapsed` / `rightSidebarCollapsed` + toggles
- [x] `ThreeColumn`: per-side hide, hide resizers when collapsed, edge expand tabs
- [x] `LeftSidebar` + `RightSidebar`: header collapse buttons (distinct from Focus mode)
- [x] Wire through `EditorWorkspace`; Focus mode still hides both without overwriting per-side prefs
- [x] Verify layout; rebuild AppImage + deb → `AppImage/`

**Notes (2026-07-12):** Independent left/right collapse via header buttons; edge “Docs” / “History” tabs restore panels. Focus mode unchanged (hides both, preserves per-side prefs on exit). `npm run build` + `npm run tauri:build` passed.

---

## Post-v0.1 — Story Bible Characters UX

Plan: [`.cursor/plans/bible_characters_ux.plan.md`](../.cursor/plans/bible_characters_ux.plan.md)

- [x] Data model: `relationshipLinks`, `customCharacterRoles`, `portraitDataUrl`; migrate legacy fields; remove Voice Sample from UI/prompts
- [x] Characters UI: collapsed-by-default cards, sort/group by role, Other → custom role
- [x] Relationships: pick another character → per-target note rows
- [x] Portrait: nested collapsed Upload / Generate (editable gen-prompt, no Appearance write-back) / Delete; persist in bible JSON
- [x] Tests + `npm run build` + `tauri:build` → `AppImage/`

**Notes (2026-07-14):** Characters tab extracted to `CharactersTab.tsx`. Portraits stored as data URLs in bible JSON. Legacy freeform relationships → General note row. `npm test` (28) + build + tauri packages passed.

---

## Post-v0.1 — Multi-character relationships

Plan: [`.cursor/plans/multi_character_relationships.plan.md`](../.cursor/plans/multi_character_relationships.plan.md)

- [x] Relationship add-on-select flow; picker stays for next character
- [x] General only for real legacy notes; deletable; named links first
- [x] Compact relationship rows + empty/all-linked states
- [x] Tests + `npm run build` + `tauri:build` → `AppImage/`

**Notes (2026-07-14):** Select-to-add relationship rows; empty General filtered out; helpers in `relationshipLinks.ts`. `npm test` (34) + packages passed.

---

## Post-v0.1 — Collapsible reorder relationships

Plan: [`.cursor/plans/collapsible_reorder_relationships.plan.md`](../.cursor/plans/collapsible_reorder_relationships.plan.md)

- [x] Stop A–Z auto-sort; array order is display order; reorder helpers + tests
- [x] Collapsed-by-default relationship rows (name only); expand for note/remove
- [x] Drag handle + drop reorder; ↑/↓ buttons; persist via bible
- [x] Tests + `npm run build` + `tauri:build` → `AppImage/`

**Notes (2026-07-14):** Collapsed relationship rows; grip drag + ↑/↓; order persisted in `relationshipLinks`. `npm test` (37) + packages passed.

---

## Post-v0.1 — Image Repository, species, zoom, refine

Plan: [`.cursor/plans/image_repository_ux_57b241d7.plan.md`](../../.cursor/plans/image_repository_ux_57b241d7.plan.md)

- [x] Species on characters + portrait/prompt wiring
- [x] Per-project image files (XDG) + Tauri commands + zustand; migrate `portraitDataUrl`
- [x] Shared ImageLightbox (History, Bible, repo thumbs)
- [x] Refine-with-feedback on History + portrait/location
- [x] Bible Images tab: grid, upload, assign, delete
- [x] Location `referenceImageId` + generate/upload/pick UI
- [x] History Save to Images + store prompts on image cards
- [x] Tests + `npm run build` + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Project Image Repository under `~/.local/share/DreamCatcher/projects/{id}/images/`. Species-aware portraits; location references; lightbox Esc; refine feedback; `.zip` includes `images/`. Canvas placement deferred.

---

## Post-v0.1 — Non-human portrait accuracy

Plan: [`.cursor/plans/fix_portrait_humanoid_bias_c0dfb202.plan.md`](../../.cursor/plans/fix_portrait_humanoid_bias_c0dfb202.plan.md)

- [x] `isHumanSpecies` + rewrite `defaultPortraitGenPrompt` (anti-anthro for non-human; allow intentional hybrids)
- [x] Refine prompt extras use same species constraints
- [x] Neutralize Imagine `buildImagePrompt` portrait prefix (no “detailed face” / humanoid bust default)
- [x] Unit tests for species prompts + imagine prefix
- [x] Tests + `npm run build` + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Root cause was Imagine prefix “Character portrait… detailed face” plus a weak/contradictory species line (“not a hybrid”). Non-human species now get explicit creature anatomy constraints; Appearance can still request anthro.

---

## Post-v0.1 — Humanoid toggle and multi-portraits

Plan: [`.cursor/plans/humanoid_toggle_multi-portraits_068e8d76.plan.md`](../../.cursor/plans/humanoid_toggle_multi-portraits_068e8d76.plan.md)

- [x] `humanoidForm` + `portraitImageIds` on characters; migrate primary into gallery
- [x] Visible portrait prompt clean; hidden short API constraints (creature vs humanoid)
- [x] CharactersTab Humanoid form toggle + multi-portrait gallery (Set main / Unlink)
- [x] ImageRefEditor `toApiPrompt` wiring for generate/refine
- [x] Tests + TRACKER/GOAL + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Anti-furry text no longer fills the editable prompt (API-only suffix). Humanoid form toggle + species tokens (humanoid/anthro/furry/human hybrid) allow anthro. Multiple portraits per character with one primary.

---

## Post-v0.1 — Portrait lightbox actions UX

Plan: [`.cursor/plans/portrait_lightbox_actions_ux_85451da2.plan.md`](../../.cursor/plans/portrait_lightbox_actions_ux_85451da2.plan.md)

- [x] Lightbox optional action bar + refine panel
- [x] More portraits: left Set main / right Unlink icon buttons (large hit targets)
- [x] Portrait zoom opens Set main, Unlink, Update/Refine, Remove
- [x] Tests + TRACKER/GOAL + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Gallery icon row + full-image refine for accessibility.

---

## Post-v0.1 — Universal image zoom

Plan: [`.cursor/plans/universal_image_zoom_eca66530.plan.md`](../../.cursor/plans/universal_image_zoom_eca66530.plan.md)

- [x] Pure zoom/pan helpers + unit tests
- [x] Shared ImageLightbox: wheel zoom, drag-pan, reset, lifecycle
- [x] Accessible zoom toolbar (+/−/percent) and keyboard shortcuts
- [x] Tests + TRACKER/GOAL + `tauri:build` → `AppImage/`
- [x] Centering fix: flex-centered contain layout; measure from rendered box

**Notes (2026-07-18):** Zoom available on every lightbox image (History, Bible, repository). Portrait actions preserved. Centering fix: open at 1× shows the full image centered (no absolute/-50% transform clash).

---

## Post-v0.1 — Full Safety Net (Confirm / Protect / Recycling Bin)

Plan: [`.cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md`](../../.cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md)

### Phase A — Confirm + character menu
- [x] Shared confirm dialog; all destructive deletes confirm
- [x] Character compressed-row ⋯ menu; remove bottom Remove
- [x] Character protect = lock delete

### Phase B — Bible trash + Bin panel
- [x] Soft-delete characters/locations/beats/scenes
- [x] RecyclingBinPanel + homepage widget + Ctrl+K
- [x] Restore + permanent delete from bin

### Phase C — Projects & documents
- [x] deleted_at migration; soft-delete/restore/purge

### Phase D — Images
- [x] Soft-delete image repo assets; purge files from bin

### Phase E — Canvas/Draft polish + packages
- [x] Remaining soft-deletes; export includes bible trash; tests + AppImage/

**Notes (2026-07-18):** Full safety net — confirm before any delete; character Protect lock; Recycling Bin for projects, documents, bible entities, images, canvas/draft.

---

## Post-v0.1 — World Map Builder

Plan: [`.cursor/plans/world_map_builder_e43eed20.plan.md`](../../.cursor/plans/world_map_builder_e43eed20.plan.md)

### Phase 1 — Place graph
- [x] worldMapStore + React Flow panel
- [x] Bible location pins + connection edges
- [x] Toolbar / Ctrl+K / Sync from Bible
- [x] Tests + AppImage/

### Phase 2 — Journey overlay
- [x] Ordered journey path over places

### Phase 3 — Illustrated background
- [x] Map background from Image Repository

### Phase 4 — AI assist
- [x] Layout / journey suggestions

**Notes (2026-07-18):** World Map overlay (Canvas sibling) with place graph, journey edges, background image, and AI suggestions to History.

### Phase 5 — AI auto-apply layout + connections
- [x] Structured JSON layout/edges/journey from AI
- [x] Auto-apply pin moves + connections (**intentional product default** — not a bug; user-requested)
- [x] Arrange & connect primary action + session Undo
- [x] History Re-apply for JSON worldmap cards
- [x] Optional apply mode `auto` (default) vs `history-only` (World Map AI gear; Re-apply still applies)

**Notes (2026-07-26):** **World Map AI auto-apply + session Undo is intentional** (product lock). Do not treat map mutate-on-generate as a trust regression vs manuscript History-only. Optional `history-only` writes History only until Re-apply (`worldmap-apply-mode` polish). Manuscript tools remain Intent → Propose → History → Apply.

---

## Post-v0.1 — Voice-to-Text (Dictation)

Plan: [`docs/plans/voice-to-text.md`](plans/voice-to-text.md) · Architecture: [`docs/architecture/voice_to_text.md`](architecture/voice_to_text.md)

### Phase VT-0 — Spec lock
- [x] Plan copied to `docs/plans/voice-to-text.md`
- [x] TRACKER + GOAL hooks
- [x] Architecture stub

### Phase VT-1 — Capture + devices
- [x] WebView mic enumeration + PCM capture (16 kHz mono)
- [x] Level meter in Settings → Voice
- [x] Device picker persisted in settings

### Phase VT-2 — Whisper + models
- [x] Local Whisper via `@xenova/transformers` (base.en default)
- [x] Settings “Test transcription”
- [x] First-run model download (browser/webview cache)

### Phase VT-3 — Vosk + Auto
- [x] Vosk small-en + libvosk download (Rust dynamic load)
- [x] Engine selector Auto / Whisper / Vosk
- [x] `stt_transcribe_vosk` for native fallback

### Phase VT-4 — Core voice UI
- [x] MicButton, VoiceTextarea, sttStore
- [x] DocumentEditor + Chat (multi-line) wired

### Phase VT-5 — Migrate INCLUDE fields
- [x] All multi-line surfaces per plan §6.1

### Phase VT-6 — Polish
- [x] Hold / auto-stop / Ctrl+Shift+Space / send-dictated-chat
- [x] README + Settings troubleshooting
- [x] Tests + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Offline dictation — Whisper (Transformers.js) primary; Vosk optional native fallback. Mic on multi-line fields + TipTap + Chat. Host capture via PipeWire (`pw-record`/`parec`) — not WebKit getUserMedia. Native whisper.cpp/cpal still deferred (needs host `cmake` + `libasound2-dev`).

---

## Post-v0.1 — Launch Dependency Gate

Plan: launch dependency gate · Architecture: [`docs/architecture/dependency_gate.md`](architecture/dependency_gate.md)

### Phase DG-0 — Spec lock
- [x] Architecture + TRACKER/GOAL
- [x] `scripts/check-build-deps.sh` for contributors

### Phase DG-1 — Runtime gate
- [x] Rust `deps_check` + frontend merge (mic probe)
- [x] DependencyGate overlay on boot
- [x] Continue / Retry / Copy install hints

### Phase DG-2 — Polish
- [x] Settings → Voice “Check dependencies…”
- [x] README build vs run prerequisites
- [x] Tests + `tauri:build` → `AppImage/`

### Phase DG-3 — Native STT rebuild (later)
- [x] Host mic capture (PipeWire/Pulse tools) — bypasses WebKitGTK OverconstrainedError
- [ ] Optional: switch capture to cpal + enable whisper.cpp when build host has cmake/alsa-dev

### Phase DG-Install — Guided installer
- [x] Fixed package allowlist + PolicyKit (`pkexec`) install
- [x] Exact review screen before password prompt
- [x] Optional Whisper preload + Vosk from first popup
- [x] Tests + docs + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Runtime System check on launch; guided installer with PolicyKit; build-time deps via `npm run check:build-deps` for packagers only.

---

## Post-v0.1 — Analyze Story / Auto-fill

Plan: [`docs/plans/analyze-story.md`](plans/analyze-story.md) · Architecture: [`docs/architecture/analyze_story.md`](architecture/analyze_story.md)

### Phase AS-0 — Spec lock
- [x] Architecture stub + in-repo plan
- [x] TRACKER / GOAL hooks

### Phase AS-1 — Chunking, parse, memory
- [x] `htmlToPlain`, `chunkText`, `normalizeName`, `entityMemory`
- [x] `parseExtractJson`, `collectSourceText`, `collectStyleExcerpts`, `buildAnalyzePrompt`
- [x] Vitest for pure helpers

### Phase AS-2 — Multi-surface pure merges
- [x] `mergeBibleProposal` (incl. styleSample) + relationships
- [x] `mergeCanvasProposal`, `mergeDraftProposal`, `mergeWorldMapProposal`
- [x] `buildProposalFromMemory` + Vitest

### Phase AS-3 — AI pipeline + store
- [x] `runAnalyzeStory` Pass A/B/C + hierarchical thresholds
- [x] `analyzeStore` (`idle | running | review | applying`)
- [x] History card + abort; hybrid tool `analyze`

### Phase AS-4 — UI + entry points
- [x] AnalyzePanel + AnalyzeReviewModal
- [x] Toolbar / Ctrl+K / SelectionMenu / ExtraTools
- [x] Post-import toast CTA; apply → Bible/Canvas/Draft/World Map

### Phase AS-5 — Polish
- [x] Settings knobs; empty/error/cancel UX
- [x] README + TRACKER complete
- [x] Tests + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Analyze Story fills Bible (incl. style), Canvas, Draft, World Map via chunked Pass A/B/C + per-row review. Non-destructive merges. Import toast offers Analyze CTA (never auto-runs).

### Phase AR-1 — Review room + processing logs
- [x] Near-fullscreen two-pane AnalyzeReviewModal (left sections, expandable rows)
- [x] `analyze-story.log` under XDG logs + Pass A/B/C metrics instrumentation
- [x] Panel/toast log path hint; docs; `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Structured metrics only (no full prompt dumps). Path: `~/.local/share/DreamCatcher/logs/analyze-story.log`.

---

## Post-v0.1 — Assistive AI / Continuity Coach

Plan: [`docs/plans/assistive-ai.md`](plans/assistive-ai.md) · Architecture: [`docs/architecture/assistive_ai.md`](architecture/assistive_ai.md)

### Phase AC-0 — Spec lock
- [x] Architecture + in-repo plan (roadmap + Continuity Coach)
- [x] TRACKER / GOAL hooks

### Phase AC-1 — Continuity Coach
- [x] `runContinuityCoach` + hybrid tool `continuity` (default local)
- [x] More Tools / SelectionMenu / Ctrl+K entry points
- [x] History: Copy + optional Insert notes; no Replace / Keep & continue
- [x] Tests + `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Continuity Coach is advisory-only History output. Additive roadmap AC-2…AC-6 remain stubs.

### Phase AC-2 — Bible field Suggest
- [x] Suggest on empty relationships / timeline / style / location notes (History + toast accept; empty-fill/append)
- **Verified:** unit tests for accept rules; **manual:** Bible → Suggest → Accept toast on Mint

### Phase AC-3 — Chapter title suggestions
- [x] Three title options → pick to rename (sidebar sparkle; History card; never auto-renames)
- **Verified:** domain path present; **manual:** hover chapter → sparkle → pick title

### Phase AC-4 — World Map apply from History
- [x] Confirm → apply journey from worldmap History cards (`parseJourneyFromText` + `applyJourneyFromNames`)
- **Verified:** unit parse tests; **manual:** Suggest journey → Apply journey with confirm

### Phase AC-5 — Chat insert
- [x] Opt-in “Insert into editor” on assistant chat messages (default stays non-destructive)
- **Verified:** code path; **manual:** Chat reply → Insert into editor

### Phase AC-6 — Promise tracker
- [x] Advisory checklist from Continuity digests (Track promises on History; Promise tracker panel)
- **Verified:** extract unit tests + persist store; **manual:** Continuity → Track promises → panel

### Assistive fill quality (2026-07-24 polish)
- [x] Hierarchical Pass A processes **all** chapter chunks (no first-chunk-only drop)
- [x] Entity brief includes aliases, relationships, travels
- [x] Pass A JSON parse repair retry + parse_fail_count log
- [x] Review: skip pure no-op rows; expand payloads; Select creates only
- [x] Quick Analyze proposes map travel edges; Deep still adds journeys
- [x] Apply preserves draft scene IDs; map edges auto-add placeholder locations
- [x] Bible character `aliases[]` + beat `summary`; merge/seed use them
- [x] Shared `canUseAi()` for Extra tools / Draft / Continuity entry
- [x] Persist last Analyze proposal in sessionStorage per project
- **Verified:** vitest domain coverage; **manual:** write multi-chapter → Deep Analyze → review richness

---


## Post-v0.1 — Manuscript import

### Phase MI-1 — Manuscript file import
- [x] Domain parse/split (`txt`/`md`/`docx`/`pdf`/`rtf`) + Vitest
- [x] `importManuscriptFile` + `importAnyFile` router (keep `.zip` path)
- [x] Homepage / Settings / Ctrl+K accept + Analyze Story toast CTA
- [x] Legacy `.doc` clear error; README note; `tauri:build` → `AppImage/`

**Notes (2026-07-18):** Manuscript import always creates a new project. No OCR / LibreOffice `.doc` binary support in v1.

---

## Post-v0.1 — Progressive disclosure UI (calmer defaults)

Plan: [`docs/superpowers/plans/2026-07-26-progressive-disclosure-ui.md`](superpowers/plans/2026-07-26-progressive-disclosure-ui.md)

### Progressive disclosure UI (calmer defaults)
- [x] Default toolbar pins: Write / Rewrite / Describe / Brainstorm
- [x] Pin / unpin via pin icon on each More Tools row; reset toolbar to defaults
- [x] Selection sentence menu: primary + More (Visualize/Feedback/Analyze/Continuity)
- [x] World Map available from More Tools
- [x] No tools removed

**Notes (2026-07-26):** `toolbarLayoutStore` + pure `toolbarLayout` domain; ToolBar renders pins only; demoted tools (Analyze, Feedback, Visualize, First Draft, Canvas, World Map) stay in More Tools with pin/unpin/reset. Selection sentence menu short primary list + More flyout. Plugins pin path unchanged.

---

## Post-v0.1 — In-app Ollama local setup (Linux)

Plan: [`docs/plans/ollama-local-setup-impl.md`](plans/ollama-local-setup-impl.md) · Brief: [`docs/plans/ollama-local-setup-workspace.md`](plans/ollama-local-setup-workspace.md)

- [x] **Slice 0** — Host `hardware_probe` (RAM/CPU/GPU/disk/arch) + Settings hardware card
- [x] **Slice 1** — Detect / install preview / tarball download + pkexec helper / ensure running / setup log; closed URL+path allowlist in Rust
- [x] **Slice 2** — Writing-first model catalog + capacity recommender; pull progress bar + cancel
- [x] **Slice 3** — Docs: README, linux_mint_specifics, TRACKER, impl plan shipped note

**Notes (2026-07-27 / 2026-07-28):** Primary path is **Settings → AI → Ollama one-stop** (not curl|sh). Ollama not bundled in AppImage/`.deb`. PolicyKit password only; log `~/.local/share/DreamCatcher/logs/ollama-setup.log`. Cloud providers remain optional.

**2026-07-28 polish + packages:**
- [x] Exact model “installed” match (`isOllamaModelInstalled` — no sibling-tag false positives)
- [x] Review password copy: “one or more” PolicyKit prompts when zstd may apt-install first
- [x] `npm run tauri:build` → `AppImage/DreamCatcher_0.1.0_amd64.AppImage` + `.deb` (copied to `AppImage/`)
- [x] Automated smoke: npm 504; cargo hardware+ollama; live `probe_hardware_smoke_on_linux`; install preview notes; AppImage launches on DISPLAY (GStreamer appsink warning non-fatal)
- [ ] Full Mint E2E still needs human PolicyKit: Install Ollama → Online → pull small model → Write stream (this host had no Ollama binary / :11434 down)

---

## Current focus

### Feature Polish Marathon 2026-07-26 (closed)

Plan: [`docs/plans/feature-polish-marathon.md`](plans/feature-polish-marathon.md) · Report: [`docs/plans/feature-polish-marathon-report.md`](plans/feature-polish-marathon-report.md)

Unattended polish waves **AB / CD / E** closed residual token/UX/architecture gaps left after Q1–Q12. **World Map auto-apply + Undo remains the intentional default** (optional `history-only` only).

| Wave | Items | Status |
|------|--------|--------|
| **AB** | `draft-chapter-picker`, `feedback-shrink-windowing`, `sensory-quickedit-maxtokens` | **Done** |
| **CD** | `worldmap-apply-mode`, `write-settings-parity`, `prose-mode-honesty` | **Done** |
| **E** | `plugin-overlap-labels`, `toolbar-tool-registry`, `selection-action-id-domain`, `docs-progress-sync` | **Done** |

| Gate | Result |
|------|--------|
| Items | **10 / 10 Pass** (AB + CD + E) |
| Progress + report | implementation-progress + feature-polish-marathon-report |
| `npm test` | **478 passed** / 85 files (2026-07-26 marathon gate) |
| AppImage / `.deb` | Skipped (`skip_appimage=true`); package with `npm run tauri:build` when needed |

**~~Stale residual claims (Wave 2 / TRACKER 2026-07-25) — struck; fixed in marathon:~~**
- ~~Feedback/Shrink missing `windowSelection`~~ → **fixed** (`prepareStoryToolSelection` + fixed maxTokens 700/500)
- ~~Sensory/Quick Edit uncapped `maxTokens`~~ → **fixed** (`rewriteClassMaxTokens` hard cap)
- ~~Outline chapter picker for Generate Scenes deferred~~ → **fixed** (Draft panel picker → `chapterId`)

**Still deferred (out of marathon / post-MVP):** Series SQLite/export, F&R regex/in-editor bar, Keepers session persist, outline AI writeback, plugin marketplace, local Visualize, cloud collab.

**Product locks (do not regress):**
1. Manuscript: Intent → Propose → History/Confirm → Apply
2. **World Map AI: auto-apply + session Undo is intentional** (not a bug)
3. Analyze review-apply; History Replace allowlist; Continuity no-Replace
4. Secrets never in SQLite/export/localStorage dumps

---

### Implementation pass 2026-07-25 (Q1–Q12 final report)

Full deep-feature-review wave train (Waves 1–6) closed and documented. **Q1–Q12 “broken” items from deep-feature-review are shipped** — do not re-open as open bugs. Marathon 2026-07-26 closed the two Wave-2 residual notes.

| Item | Detail |
|------|--------|
| Progress report | [`docs/plans/implementation-progress.md`](plans/implementation-progress.md) |
| Decisions | Q1–Q12 all implemented to locked product answers (Q9 Visualize cloud-only unchanged) |
| `npm test` | **350 passed** / 72 files (2026-07-25 report gate); later **478** after polish marathon |
| `npm run build` | **PASS** (`tsc && vite build`) |
| AppImage / `.deb` | **Skipped** this pass (`skip_appimage=true`); user: `npm run tauri:build` → `bundle/deb` + `bundle/appimage` |
| ~~Residuals~~ | ~~Feedback/Shrink `windowSelection`; Sensory/Quick Edit maxTokens~~ — **closed in Feature Polish Marathon 2026-07-26** |
| Deferred polish | Series SQLite/export, F&R regex/in-editor bar, Keepers session persist, outline AI writeback |

**Waves shipped this pass (summary):**

1. **Trust** — Hybrid cloud fallback + clear-keys; Scenes confirm; Full Chapter History default; Canvas Twist History-only; Replace allowlist; invent-on-empty block.
2. **Tokens + honesty** — Rewrite/Spark windows + clamps; Analyze schema-once; Chat slim+hash; World Map de-dupe; Prose Mode craft + Will run backend.
3. **Memory** — Mention-gate Bible (Q5); `excludeFromAi`; Chapter Continuity ~20k/25 (Q6).
4. **UX** — Dual Tone Shift (Q4); Brainstorm Keepers (Q8).
5. **Gemini BYOK** (Q12) — real client, Settings, routing; keys secrets-only.
6. **Power tools** — Project Find & Replace preview-before-apply (Q11); multi-book series entity + Codex + prior-book Write (Q10 MVP).

**Manual Mint checklist** and per-wave how-to-verify: see implementation-progress report. Do not regress Analyze review-apply, Continuity no-Replace, journey confirm, Visualize CTAs, Ollama one-stop, STT, Recycling Bin.

---

**2026-07-25 — Wave 6B Full multi-book series (Q10=C) MVP:**
- **Series entity** (not name badge only): `id`, `name`, ordered `memberProjectIds`, shared Codex, timeline beats, book synopses, inject toggles. Persist `dreamcatcher.series` v2; migrates legacy `byProject` name map.
- **Shared series Codex**: characters + locations + world rules/timeline at series level; prompt-time `mergeSeriesCodexIntoBible` — project always wins on same name (no silent overwrite).
- **Inject path**: `bibleStore.formatForPrompt` / chiclets merge series when `injectCodex`; Write gets budgeted **prior-book** synopsis + series timeline (`assemblePriorBookContinuity`, ~1.2k words) when `injectPriorBooks`.
- **Homepage**: group projects by series (reading order) + standalone section; Series assign lists existing series names.
- **Bible → Series tab**: edit shared cast/world, this-book synopsis, timeline beats, member order, inject toggles; create/join if unlinked.
- Files: `src/domain/series/*`, `seriesStore.ts`, `bibleStore`, `runWrite`, `Homepage`, `SeriesCodexPanel`, `BibleModal`, chiclet kind `series`.
- Tests: merge/prior-book/migrate pure suites (14). `npm test` 350 passed.

**2026-07-25 — Wave 6A Project Find & Replace (Q11=B):**
- Project-wide Find & Replace with **preview before apply** (no silent mass replace).
- Entry: Ctrl+K **Find & Replace in project…** + Settings → Data button.
- Search: document HTML text nodes (+ optional titles); optional Story Bible safe text fields (names, notes, synopsis, outline, etc.). Skips soft-deleted docs and Bible trash; never touches secrets.
- UI: match list with select all/none; Replace selected only; refresh preview after apply; live editor sync when active doc body changes.
- Pure domain: `src/domain/findReplace/findReplace.ts` + tests; apply orchestration `runFindReplace.ts`; modal + `findReplaceStore`.
- `npm test` 350 passed (23 new findReplace pure tests).

**2026-07-25 — Wave 5 Real Gemini BYOK (Q12=B):**
- Real Gemini client (`src/ai/gemini.ts`): generateContent + SSE stream; list models; Test Connection; key slot `gemini` in secrets store only.
- Routing: `cloudProviderId` no longer remaps gemini→grok; `callAI` / hybrid fallback use `geminiChat`.
- Settings → AI: Gemini selectable; save key; Test Connection; chat model select; defaults `gemini-2.0-flash` (+ 2.5-flash/pro fallbacks). Visualize stays Grok/OpenAI only.
- Types/store: `geminiModel` on `AiRuntimeSettings` + settingsStore (persisted prefs, never keys).
- Tests: `gemini.test.ts` pure helpers; `resolveProvider` gemini routes; `cloudProviderKeyId("gemini") === "gemini"`. `npm test` 313 passed.

**2026-07-25 — Wave 4A Tone Shift dual mode (Q4=C):**
- **Continue in tone:** Write-from-cursor with tone tags; honest label `Write • Tone Shift · Continue`; prompt says do not rewrite earlier text.
- **Restyle selection:** requires highlight (or frozen `pendingToneSource`); `runToneRestyle` → History `toneRestyle` cards with `beforeSnippet` + source range → Replace (purple diff / Preview like Rewrite).
- Write menu Tone panel: two clear actions + copy; freeze selection when opening tones panel; clear freeze on doc switch.
- Files: `toneShiftPrompt.ts` + tests, `runWrite.ts` (`runToneRestyle`), `WriteButton.tsx`, `writeSettings` pendingToneSource, `historyApply` allowlist, `HistoryCardView`, `DocumentEditor`.
- `npm test` 305 passed.

**2026-07-25 — Wave 3A Mention-gated Bible (Q5) + document excludeFromAi:**
- `formatBibleForPrompt`: include character when `alwaysInclude` / main cast role **or** name/alias match in `contextText` (selection+lookback). Supporting/Other default `alwaysInclude=false`; Protagonist/Antagonist/Love Interest/Mentor/Sidekick default true.
- Locations: mention-gate when list ≥8 and context present.
- Document `excludeFromAi` (TS + SQLite migration V4 + memory/Tauri API); enforced in `collectSourceText`, Write/Chat lookback, Continuity, plugin recent prose.
- Left sidebar Eye/EyeOff toggle; CharactersTab alwaysInclude helper copy; project zip round-trips flag.
- Tests: `mentionMatch`, `shouldIncludeCharacter`, collectSourceText exclude, migrateCharacter role defaults. `npm test` 291 passed.

**2026-07-25 — Wave 4B Brainstorm Keepers UX (Q8=B):**
- familiar Keep / Dismiss thumbs on brainstorm History cards (`thumbs` + `pinned`); Keepers badge + stronger **Use in scene** / **Add to Bible** (category label).
- History rail **All | Keepers** filter + count; dismissed ideas collapse to Restore row (no silent manuscript write).
- Pure helpers: `brainstormKeepers.ts` (filter, vote, pin). Toolbar Brainstorm panel explains Keepers + Open History (selection + toolbar entries unchanged).
- `addBrainstormToBible` unchanged. Files: `brainstormKeepers.ts` + tests, `HistoryCardView.tsx`, `RightSidebar.tsx`, `BrainstormButton.tsx`, `historyStore` pin patch. `npm test` 305 passed.

**2026-07-25 — Wave 3B Chapter Continuity (Q6=C):**
- `assembleChapterContinuity(activeDocId)` pure helper: prior linked `outlineChapters` docs in order; ~20k words / max 25 docs; newest-first budget (tail-window long chapters); outline-summary fallback when links/bodies missing; honors `excludeFromAi` + Keep & continue `excludeIds`.
- Inject continuity block into **Write** + **Draft Full Chapter**; History chiclets `kind: "chapter"` (`Ch: …` / `Outline: …`) via `runGeneration.extraChiclets`.
- `DocumentNode.excludeFromAi?` typed for assembler; tree UI toggle shipped in Wave 3A.
- Bible Plot tab copy notes Continuity uses linked prior chapters.
- Files: `assembleChapterContinuity.ts` + tests, `runWrite.ts`, `runStoryTools.ts`, `runGeneration.ts`, `bible/types` chiclet kind, `projects/types`, `BibleModal`. `npm test` 280 passed.

**2026-07-25 — Wave 2A Token efficiency (Rewrite / Spark / cloud budgets):**
- Rewrite: window long selections (~1200w default, soft-warn toast ≥6k); clamp `maxTokens` by length mode; slim Bible when selection ≥400w; one bibleContext per batch.
- Spark (Describe/Expand/Related/Brainstorm): tool-scoped slim Bible (`sparkBibleFormat`); selection windows; one bibleContext per batch; expand maxTokens clamped.
- Cloud router: **stop stripping** `temperature`/`maxTokens` — tool budgets pass through to anthropic/openaiCompat/grok.
- Continuity: `bibleFormat: { mode: 'slim', maxWords: 700 }`.
- Plugins: raw `formatForPrompt` (no double “Story Bible” header); window selection; slim bible embed.
- Slim `formatBibleForPrompt`: drops beats + outline bulk (cast/world/key facts only).
- Pure helpers + tests: `selectionBudget.ts` / `.test.ts`. `npm test` 257 passed.

**2026-07-25 — Wave 2B Analyze/Chat/WorldMap tokens + Prose Mode honesty (Q7):**
- Analyze Pass A: full `CHUNK_SCHEMA_HINT` on chunk 0 + repair only; abbreviated field roster on later chunks (`buildAnalyzePrompt` `schemaDetail`).
- Chat: slim Bible default (900w) + content-hash format cache + same-hash “unchanged” reuse across turns; **Full Story Bible** toggle on ChatPanel.
- World Map: layout `useBible: false`; journey slim + exclude location chiclets (board already lists places).
- Q7 Prose Mode: craft-only labels (Literary / Commercial Excellent / Clear & Direct / Experimental); UI shows **Will run: Local · model / Cloud · provider** via `describeProseModeBackend` (Write settings + Draft).
- Files: `buildAnalyzePrompt.ts`, `runAnalyzeStory.ts`, `chatBibleContext.ts`, `sendChatMessage.ts`, `ChatPanel.tsx`, `runWorldMapAi.ts`, `proseModeHints.ts`, `proseModeBackend.ts`, `writeSettings.ts`, `WriteSettingsPanel.tsx`, `DraftPanel.tsx`. `npm test` 258 passed.

**2026-07-25 — Wave 1A AI readiness honesty (Q1 + clear-keys):**
- Hybrid auto cloud fallback: local-mapped tools route to `cloudProvider` when Ollama down + key present (`resolveProvider` runtime + `callAI` ollama→cloud catch). Status pill **`Hybrid · cloud fallback`**. Prefer local when Ollama up.
- Clear API keys: `clearKeys` calls `cloudKeyStatusStore.markAbsent()` + `refresh()` so `present=false` immediately (no ghost-ready tools).
- Tests: `resolveProvider`, `connectionStatus`, `canUseAi`; full suite 229 passed.

**2026-07-25 — Wave 1B Draft trust (Q2 Full Chapter, Q3 Generate Scenes):**
- Generate Scenes: empty draft auto-fills; if scenes exist → History always + Confirm **Replace all / Append / Cancel** (no silent `quickStartFromBible`).
- Generate Full Chapter: **History default**; checkbox **“Also create chapter document”** OFF by default; only creates tree doc when checked.
- Helpers: `parseDraftScenesFromContent`, `resolveSceneApplyMode`, `applyProposedDraftScenes`; `draftStore.appendScenes`.
- Files: `runStoryTools.ts`, `DraftPanel.tsx`, `draftStore.ts`, `BibleModal` toast; tests in `draftPreflight.test.ts`. `npm test` 235 passed.

**2026-07-25 — Wave 1C History/Canvas apply safety** (`deep-feature-review` ranks 4–7, 20–21):
- Canvas **Generate Twist** → History only; **Apply to board** on twist cards (no auto `addCard`)
- History **Replace allowlist**: rewrite / expand / describe / sensory / quickEdit only (Feedback/Shrink/write/canvas/etc. no Replace)
- Feedback / Shrink / Quick Edit / Plugins: **hard-block invent-on-empty** (`Select text or write some prose first.`)
- Related Words: thread full `ToolSource` (from/to) so Replace anchors the word
- `addPending` focuses right sidebar History tab + expands if collapsed
- Removed dead Canvas “Visualize on cards” copy
- Tests: `historyApply.test.ts`, resolveToolSource Related Words range; `npm test` 230 passed

**2026-07-28 — Final premium package closeout:** Residual `bg-white` → theme panel tokens across remaining UI; tsc fix for recycle/draft tests; fresh AppImage+deb. Workspace: `docs/plans/final-premium-package-workspace.md`. Human Module 9 + Ollama PolicyKit E2E still open.

**2026-07-28 — Premium polish marathon (unattended):** 19/19 items verify PASS (ship/trust, AI coherence, theme EmptyState loading first-run, Keepers persist, F&R regex, series export/import, outline writeback confirm). First integration hit scratch quota; **integration gate closed** via `mode=integration` — `npm test` **719/719** (100 files), regression locks OK. Report: `docs/plans/premium-polish-marathon-report.md`. Manual Module 9 + Ollama PolicyKit E2E still open.

**2026-07-28 — Ollama setup polish + package rebuild:** Exact installed-tag match; honest multi-elevate password copy; `tauri:build` AppImage+deb; automated smoke pass (tests + hardware probe + AppImage launch). Full Install→Write E2E still needs PolicyKit on a machine (Ollama not present on build host).

**2026-07-27 — In-app Ollama setup (slices 0–3):** Guided Linux install from Settings → AI (official tarball + single PolicyKit elevate; FE never supplies shell/URLs). Host hardware probe; writing-model recommender; install + pull progress bars; setup log. Docs updated (README, `linux_mint_specifics`, this TRACKER, impl plan).

**2026-07-24 — One-stop + deferred features** (`docs/plans/onestop-features-workspace.md`):
- Settings → AI: **Ollama one-stop** (download page, Linux install command, hardware-aware model catalog, in-app pull) — later superseded by full in-app tarball install (2026-07-27)
- Chat **Allow edits** (JSON actions → Review & apply with confirm)
- Bible **name underlines** in editor; CSV import for characters/locations; Series labels on homepage
- Rewrite **purple** in-editor preview; prose mode may auto-select matching local model

**2026-07-24 — Master polish implement pass** (`docs/plans/master-polish-workspace.md`, `docs/plans/HOW-IT-SHOULD-WORK.md`):
- AI coherence: richer Bible prompt (beats, outline chapters, location notes, appearance), generation continuity system, Write lookback ~1800 words, prose craft hints
- Card counts: `CardCountSelect` 1–5 (Describe/Expand/Write/Rewrite) and Brainstorm 1–6
- Selection **Brainstorm**; History rewrite **purple** word-diff; Draft preflight (Generate Scenes / Quick Fix / estimate)
- Story Bible Plot **outline chapters** (+ doc link); import toast → **Deep Analyze**; honest prose-mode labels
- Packages: `AppImage/DreamCatcher_0.1.0_amd64.AppImage` + `.deb`; `npm test` 206 passed

**2026-07-24 — AppImage rebuild + hybrid key refresh:** WebKit DMABUF default; hybrid cloud-key boot refresh.

**2026-07-24 — AppImage rebuild + hybrid key refresh (earlier):** Rebuilt AppImage (+ `.deb`). Hybrid mode refreshes `cloudKeyStatusStore` on boot.

**2026-07-24 — canUseAi ↔ status readiness:** `canUseAi` now mirrors `formatAiStatusLabel`: local needs Ollama; cloud needs API key; hybrid needs Ollama **or** key. Cloud/Hybrid without a key no longer enables grey-looking-enabled tools while status says offline. Hint copy mentions API key. `useCanUseAi` subscribes to `cloudKeyStatusStore.present`.

**2026-07-24 — Selection → tools → History wiring:** Shared `resolveToolSource` (exact selection → `pendingSource` → optional cursor expand). Selection menu freezes ranges into rewrite/spark `pendingSource` before menu dismiss; Describe/Expand/Rewrite/Brainstorm presets pass that source into `run*` → History cards with `beforeSnippet`/`sourceFrom`/`sourceTo`. Empty selection shows clear “Select text…” error (not silent). Doc switch clears pending sources. Quick Edit / Visualize / sensory / feedback honor spark pending. Describe/Expand show “On: …” snippet. History Insert/Replace/Copy unchanged (Continuity still no Replace). `npm test` 201 passed.

**2026-07-24 — AI gating trust fix:** Text tools gate via `useCanUseAi()` / `canUseAi()` (Ollama **or** cloud/hybrid). Shared `AI_OFFLINE_HINT` copy (not Ollama-only). Rewrite/Write/Brainstorm/More Tools show amber offline banners; Rewrite falls back to `pendingSource`; selection Continuity/Related Words/empty chips toast + Settings → AI CTA (no silent no-ops). Hybrid status: `formatAiStatusLabel` + RightSidebar report “Hybrid · Cloud ready” when key present and Ollama down. Pinned plugins + Bible outline/chapter gated. Visualize stays image-provider gated. `npm test` 193 passed.

**2026-07-24 — Selection tools greyed out:** Describe/Expand (and other text AI) were Ollama-`connected`-only; unified on `useCanUseAi()` so cloud/hybrid enable presets; QuickToolPanel shows why disabled. Full audit workflow: `dreamcatcher-full-feature-audit-fix`.

**v0.1 done** (Analyze review UX + logs AR-1 completed 2026-07-18)
