# Using `/goal` with DreamCatcher

## Purpose

Execute the build **phase-by-phase** with maximum efficiency and minimal re-planning. Do not implement the entire app in one goal.

## Before starting

1. Read [superpowers/specs/2026-07-12-dreamcatcher-design.md](superpowers/specs/2026-07-12-dreamcatcher-design.md)
2. Read [TRACKER.md](TRACKER.md) — note **Current focus**
3. Skim the matching section of [superpowers/plans/2026-07-12-dreamcatcher-implementation.md](superpowers/plans/2026-07-12-dreamcatcher-implementation.md)
4. For the phase, open linked architecture docs as needed

## Recommended `/goal` prompts

Copy-paste **one** phase at a time. After each phase finishes, update `docs/TRACKER.md` and stop for review before starting the next.

### Phase 0 — Scaffold

```text
/goal Implement DreamCatcher Phase 0 (Scaffold) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/* decisions. Create Tauri 2 + Vite + React 19 + TS, Tailwind + shadcn, placeholder logo/icons, README with Mint/Ollama prerequisites, and .gitignore (node_modules, target, .superpowers). Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 1. Do not start Phase 1.
```

### Phase 1 — App shell (Module 1)

```text
/goal Implement DreamCatcher Phase 1 (App shell) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/* decisions. Match the Phase 1 reference images for layout. Deliver native menu bar, homepage with DreamCatcher placeholder brand, local widgets, three-column editor + resizers + focus mode, top tool button shells, and Local/Ollama status badge. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 2. Do not start Phase 2.
```

### Phase 2 — Persistence & projects

```text
/goal Implement DreamCatcher Phase 2 (Persistence & projects) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/* decisions especially folder_structure.md and ARCHITECTURE.md. Deliver SQLite schema + migrations, project CRUD, document tree CRUD + reorder, autosave, and XDG data under ~/.local/share/DreamCatcher/. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 3. Do not start Phase 3.
```

### Phase 3 — Editor & selection

```text
/goal Implement DreamCatcher Phase 3 (Editor & selection) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/* decisions. Deliver Tiptap editor + format toolbar, placeholder and empty quick-action chips, floating selection menu (word vs sentence+ per Modules 5/8), Escape dismiss, and live word count. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 4. Do not start Phase 4.
```

### Phase 4 — Story Bible (Module 2)

```text
/goal Implement DreamCatcher Phase 4 (Story Bible) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/* decisions and Module 2 behavior. Deliver DB-backed Bible store, sidebar toggle + toolbar badge, full Bible modal tabs, formatBibleForPrompt + chiclets, Ctrl/Cmd+B, and Bible JSON export/import. Include Vitest for the prompt formatter. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 5. Do not start Phase 5.
```

### Phase 5 — AI router + Ollama + History

```text
/goal Implement DreamCatcher Phase 5 (AI router + Ollama + History) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/tech_decisions.md and cloud_grok_integration.md routing types (local path only for now). Deliver callAI + Ollama streaming + cancel, health check + offline banner, History cards with Insert/Replace/Copy into Tiptap, and provider-resolution unit tests. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 6. Do not start Phase 6.
```

### Phase 6 — Write tool (Module 3)

```text
/goal Implement DreamCatcher Phase 6 (Write tool) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow Module 3 and the Write Options reference image. Deliver Auto / Guided / Tone Shift, Write settings panel, multi-card History output with chiclets and Keep & continue, using Bible + last 400–600 words. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 7. Do not start Phase 7.
```

### Phase 7 — Rewrite tool (Module 4)

```text
/goal Implement DreamCatcher Phase 7 (Rewrite tool) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow Module 4. Deliver Rewrite presets + custom preset persistence, toolbar and floating selection Rewrite, before-snippet on cards, and Insert/Replace/Copy flows. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 8. Do not start Phase 8.
```

### Phase 8 — Describe, Expand, Brainstorm (Module 5)

```text
/goal Implement DreamCatcher Phase 8 (Describe, Expand, Brainstorm) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow Module 5 and BrainStorm/Describe reference images. Deliver shared QuickToolPanel presets, Brainstorm category grid with Add to Bible / Use in scene, and full SelectionMenu wiring. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 9. Do not start Phase 9.
```

### Phase 9 — Chat & Settings (Modules 7 & 9 partial)

```text
/goal Implement DreamCatcher Phase 9 (Chat & Settings) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow Modules 7 and 9 (Appearance/Shortcuts/About; local AI URL settings). Deliver project-aware Chat (Bible + last ~300 editor words) and Settings modal tabs with pastel + dark theme switching. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 10. Do not start Phase 10.
```

### Phase 10 — Draft, Canvas, Plugins (Modules 6 & 8)

```text
/goal Implement DreamCatcher Phase 10 (Draft, Canvas, Plugins) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow Modules 6 and 8. Deliver Draft/Scenes + Generate Full Chapter, Canvas board + outline generation, curated starter plugins (~8–15) + Create New + toolbar pin, and extra tools (Feedback, Shrink Ray, Quick Edit, Sensory Rewrite) outputting to History. Visualize may show Connect Grok CTA until Phase 11. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 11. Do not start Phase 11.
```

### Phase 11 — Cloud / Grok / Visualize (Module 10)

```text
/goal Implement DreamCatcher Phase 11 (Cloud / Grok / Visualize) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/cloud_grok_integration.md and Module 10. Deliver secure API key storage, provider settings + Test Connection, Grok chat + Hybrid routing, Visualize image generation with History image cards, and Force Grok per tool. Never store keys in SQLite or exports. If no Grok key is available, complete Local/Hybrid fallbacks and note skipped live image checks in TRACKER. Mark completed checkboxes in docs/TRACKER.md when done. Set Current focus to Phase 12. Do not start Phase 12.
```

### Phase 12 — Export, polish, packaging (Module 9)

```text
/goal Implement DreamCatcher Phase 12 (Export, polish, packaging) exactly per docs/TRACKER.md and docs/superpowers/plans/2026-07-12-dreamcatcher-implementation.md. Follow docs/architecture/linux_mint_specifics.md and testing_plan.md. Deliver .zip export/import (excluding API keys), toasts + loading polish, Ctrl+K command palette, .deb + AppImage builds, and Mint install smoke test. Run the release-gate checklist. Mark all TRACKER phase checkboxes complete and set Current focus to v0.1 done. Do not start new feature work beyond this phase.
```

### Post-v0.1 — Collapsible side panels

```text
/goal Implement DreamCatcher Post-v0.1 (Collapsible side panels) exactly per .cursor/plans/collapsible_side_panels.plan.md and docs/TRACKER.md Post-v0.1 section. Add independent left/right sidebar collapse in shellStore; update ThreeColumn for per-side hide, resizer suppression, and edge expand tabs; add collapse buttons in LeftSidebar and RightSidebar headers; wire through EditorWorkspace. Keep Focus mode as hide-both without mutating per-side collapse prefs. Verify collapse left only, right only, both, expand via edge tabs, and Focus mode. Run npm run build and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark Post-v0.1 checkboxes in docs/TRACKER.md when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Story Bible Characters UX

```text
/goal Implement DreamCatcher Post-v0.1 (Story Bible Characters UX) exactly per .cursor/plans/bible_characters_ux.plan.md and docs/TRACKER.md Post-v0.1 Story Bible Characters UX section. Migrate BibleCharacter to relationshipLinks + customCharacterRoles + optional portraitDataUrl; remove Voice Sample from UI and prompts. Characters tab: collapsed-by-default cards sorted/grouped by role; Other role allows adding a custom role to the project list; per-target relationship picker with note fields; nested collapsible portrait with Upload, Generate from Appearance, an editable generation prompt that does not write back to Appearance, and Delete portrait — all persisted in bible JSON. Update brainstorm add-character shape and formatBibleForPrompt. Add unit tests for parse migration, role sort, and prompt formatting. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Multi-character relationships

```text
/goal Implement DreamCatcher Post-v0.1 (Multi-character relationships) exactly per .cursor/plans/multi_character_relationships.plan.md and docs/TRACKER.md Post-v0.1 Multi-character relationships section. In CharactersTab Relationships: select a character to immediately add a relationship row (no separate Add click); keep the picker for the next character; show General only when legacy notes exist and allow delete; sort named links A–Z with General last; compact rows with clear empty/all-linked states. Add small unit helpers/tests for add/filter/sort of relationship links. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Collapsible reorder relationships

```text
/goal Implement DreamCatcher Post-v0.1 (Collapsible reorder relationships) exactly per .cursor/plans/collapsible_reorder_relationships.plan.md and docs/TRACKER.md Post-v0.1 Collapsible reorder relationships section. In CharactersTab Relationships: stop A–Z auto-sort so relationshipLinks array order is display order; collapse each relationship row by default showing only the other character’s name (expand for note + Remove); add drag-handle reorder plus ↑/↓ buttons; new links still append at the end; update relationshipLinks helpers/tests. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Non-human portrait accuracy

```text
/goal Implement DreamCatcher Post-v0.1 (Non-human portrait accuracy) exactly per .cursor/plans/fix_portrait_humanoid_bias_c0dfb202.plan.md and docs/TRACKER.md Post-v0.1 Non-human portrait accuracy section. Fix humanoid bias in Bible portraits: add isHumanSpecies; rewrite defaultPortraitGenPrompt and refine species extras so non-human species get natural creature anatomy (not bipedal anthro / humanoid bust) unless Appearance requests anthro; allow intentional hybrids in species names; neutralize buildImagePrompt portrait prefix (remove “Character portrait… detailed face”); keep OpenAI path via shared buildImagePrompt. Add unit tests. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Humanoid toggle and multi-portraits

```text
/goal Implement DreamCatcher Post-v0.1 (Humanoid toggle and multi-portraits) exactly per .cursor/plans/humanoid_toggle_multi-portraits_068e8d76.plan.md and docs/TRACKER.md Post-v0.1 Humanoid toggle and multi-portraits section. Add humanoidForm toggle and portraitImageIds gallery on BibleCharacter; keep visible gen prompt clean and inject short creature/humanoid Constraints only at API time via buildPortraitApiPrompt; wire ImageRefEditor toApiPrompt; CharactersTab gallery with Set as main / Unlink; migrate + tests. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Portrait lightbox actions UX

```text
/goal Implement DreamCatcher Post-v0.1 (Portrait lightbox actions UX) exactly per .cursor/plans/portrait_lightbox_actions_ux_85451da2.plan.md and docs/TRACKER.md Post-v0.1 Portrait lightbox actions UX section. Extend lightboxStore/ImageLightbox with optional action bar (Set as main, Unlink, Update/Refine with feedback, Remove); More portraits gallery uses large left Star / right Unlink icon buttons; clicking a portrait opens the lightbox with those actions and refine while viewing full size. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Universal image zoom

```text
/goal Implement DreamCatcher Post-v0.1 (Universal image zoom) exactly per .cursor/plans/universal_image_zoom_eca66530.plan.md and docs/TRACKER.md Post-v0.1 Universal image zoom section. Add zoom/pan to shared ImageLightbox for all images: +/−/reset buttons, wheel/trackpad zoom, drag-pan when zoomed, keyboard +/−/0/Esc, clamp 1×–5×; pure helpers + tests; preserve portrait action/refine panel. Run npm test, npm run build, and npm run tauri:build; copy fresh AppImage and deb to AppImage/. Mark TRACKER checkboxes when done. Set Current focus back to v0.1 done. Do not start other feature work.
```

### Post-v0.1 — Full Safety Net Phase A

```text
/goal Implement DreamCatcher Post-v0.1 Safety Net Phase A exactly per .cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md and docs/TRACKER.md. Add shared confirm-before-delete for every destructive remove. In CharactersTab, remove the bottom Remove button; add a compressed-row overflow menu with Protect (lock delete) and Delete. Do not build the Recycling Bin panel yet. Mark Phase A TRACKER boxes; set Current focus to Phase B. Do not start Phase B.
```

### Post-v0.1 — Full Safety Net Phase B

```text
/goal Implement DreamCatcher Post-v0.1 Safety Net Phase B exactly per .cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md and docs/TRACKER.md. Soft-delete bible characters/locations/beats/scenes into StoryBibleData.trash; add RecyclingBinPanel (Draft-style overlay) opened from homepage widget and Ctrl+K; restore and permanent purge. Mark Phase B TRACKER boxes; set Current focus to Phase C. Do not start Phase C.
```

### Post-v0.1 — Full Safety Net Phase C

```text
/goal Implement DreamCatcher Post-v0.1 Safety Net Phase C exactly per .cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md and docs/TRACKER.md. Add SQLite deleted_at for projects/documents; soft-delete/restore/purge APIs; wire homepage and left sidebar. Mark Phase C TRACKER boxes; set Current focus to Phase D. Do not start Phase D.
```

### Post-v0.1 — Full Safety Net Phase D

```text
/goal Implement DreamCatcher Post-v0.1 Safety Net Phase D exactly per .cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md and docs/TRACKER.md. Soft-delete Image Repository assets (deletedAt flag); purge from Recycling Bin permanently deletes files. Mark Phase D TRACKER boxes; set Current focus to Phase E. Do not start Phase E.
```

### Post-v0.1 — Full Safety Net Phase E

```text
/goal Implement DreamCatcher Post-v0.1 Safety Net Phase E exactly per .cursor/plans/recycling_bin_safety_net_70ec6c7c.plan.md and docs/TRACKER.md. Soft-delete canvas/draft items into the bin; Settings → Data link; GOAL/TRACKER prompts; npm test, npm run build, npm run tauri:build → AppImage/. Mark Phase E complete; set Current focus to v0.1 done.
```

### Post-v0.1 — World Map Phase 1

```text
/goal Implement DreamCatcher Post-v0.1 World Map Phase 1 exactly per .cursor/plans/world_map_builder_e43eed20.plan.md and docs/TRACKER.md. Add @xyflow/react WorldMapPanel overlay with per-project worldMapStore; pin Story Bible locations, drag positions, connection edges with kind/label; Sync from Bible; toolbar + Ctrl+K entry. Reserve journeys/background fields in the store for later phases. Do not build journey overlay, background map, or AI assist. Mark Phase 1 TRACKER boxes; set Current focus to Phase 2. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — World Map Phases 2–4

```text
/goal Implement DreamCatcher Post-v0.1 World Map Phases 2–4 exactly per .cursor/plans/world_map_builder_e43eed20.plan.md and docs/TRACKER.md. Add journey overlay, Image Repository background map, and AI layout/journey suggestions to History. Mark TRACKER boxes; set Current focus to v0.1 done. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-0

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-0 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Copy/lock the plan under docs/plans/, add architecture stub docs/architecture/voice_to_text.md, add TRACKER checkboxes and GOAL templates for VT-0…VT-6. No runtime STT code. Mark VT-0 TRACKER boxes; set Current focus to VT-1. Do not start VT-1.
```

### Post-v0.1 — Voice-to-Text VT-1

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-1 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Rust cpal mic enumeration + start/stop PCM capture, level events, Settings → Voice device picker + meter. Mark VT-1 TRACKER boxes; set Current focus to VT-2. Do not start VT-2. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-2

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-2 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Integrate whisper.cpp, on-demand model download to XDG models/stt, stt_start/stop → final transcript, Settings Test transcription. Mark VT-2 TRACKER boxes; set Current focus to VT-3. Do not start VT-3. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-3

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-3 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Add Vosk small-en fallback, Auto engine routing, partials. Mark VT-3 TRACKER boxes; set Current focus to VT-4. Do not start VT-4. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-4

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-4 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Add MicButton/VoiceTextarea/sttStore; wire DocumentEditor TipTap mic and upgrade Chat to multi-line + mic (Ctrl+Enter send). Mark VT-4 TRACKER boxes; set Current focus to VT-5. Do not start VT-5. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-5

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-5 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Migrate all INCLUDE multi-line surfaces (§6.1) to VoiceTextarea; polish TipTap insert/replace. Mark VT-5 TRACKER boxes; set Current focus to VT-6. Do not start VT-6. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Voice-to-Text VT-6

```text
/goal Implement DreamCatcher Post-v0.1 Voice-to-Text Phase VT-6 exactly per docs/plans/voice-to-text.md and docs/TRACKER.md. Hold mode, auto-stop VAD, Ctrl+Shift+Space shortcut, send-dictated-chat setting, README Voice section, troubleshooting. Mark VT-6 complete; set Current focus to v0.1 done. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Dependency Gate DG-0

```text
/goal Implement DreamCatcher Post-v0.1 Dependency Gate Phase DG-0 exactly per docs/architecture/dependency_gate.md and docs/TRACKER.md. Add architecture stub, TRACKER/GOAL hooks, and scripts/check-build-deps.sh. No runtime gate UI yet. Mark DG-0; set Current focus to DG-1. Do not start DG-1.
```

### Post-v0.1 — Dependency Gate DG-1

```text
/goal Implement DreamCatcher Post-v0.1 Dependency Gate Phase DG-1 exactly per docs/architecture/dependency_gate.md and docs/TRACKER.md. Add Rust deps_check, frontend merge with mic probe, DependencyGate overlay (Retry / Continue / Copy apt hints). Mark DG-1; set Current focus to DG-2. Do not start DG-2. Run npm test, npm run build.
```

### Post-v0.1 — Dependency Gate DG-2

```text
/goal Implement DreamCatcher Post-v0.1 Dependency Gate Phase DG-2 exactly per docs/architecture/dependency_gate.md and docs/TRACKER.md. Settings → Voice re-check, README build vs run deps, npm run check:build-deps hook, tests + tauri:build → AppImage/. Mark DG-2 complete; set Current focus to v0.1 done.
```

### Post-v0.1 — Guided Dependency Installer

```text
/goal Implement DreamCatcher Post-v0.1 Guided Dependency Installer exactly per docs/architecture/dependency_gate.md and docs/TRACKER.md. Add closed package allowlist, deps_install_preview / deps_install_packages via pkexec+apt-get, exact review UI, optional Whisper/Vosk from first popup. Never accept frontend package names or handle passwords in-app. Mark DG-Install TRACKER boxes; set Current focus to v0.1 done. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Analyze Story AS-0

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-0 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Docs + TRACKER/GOAL hooks only. Mark AS-0; set Current focus to AS-1. Do not start AS-1.
```

### Post-v0.1 — Analyze Story AS-1

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-1 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Pure helpers: htmlToPlain, chunkText, normalizeName, entityMemory, parseExtractJson, collectSourceText, collectStyleExcerpts, buildAnalyzePrompt + Vitest. Mark AS-1; set Current focus to AS-2. Do not start AS-2.
```

### Post-v0.1 — Analyze Story AS-2

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-2 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Pure multi-surface merge helpers + buildProposalFromMemory + Vitest. Mark AS-2; set Current focus to AS-3. Do not start AS-3.
```

### Post-v0.1 — Analyze Story AS-3

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-3 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. runAnalyzeStory Pass A/B/C, analyzeStore, History/abort, hybrid tool analyze. Mark AS-3; set Current focus to AS-4. Do not start AS-4. Run npm test, npm run build.
```

### Post-v0.1 — Analyze Story AS-4

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-4 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. AnalyzePanel, AnalyzeReviewModal, toolbar/Ctrl+K/SelectionMenu/ExtraTools, import toast CTA, apply to stores. Mark AS-4; set Current focus to AS-5. Do not start AS-5. Run npm test, npm run build.
```

### Post-v0.1 — Analyze Story AS-5

```text
/goal Implement DreamCatcher Post-v0.1 Analyze Story Phase AS-5 exactly per docs/plans/analyze-story.md and docs/TRACKER.md. Settings knobs, polish, README, TRACKER complete. Mark AS-5; set Current focus to v0.1 done. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Assistive AI AC-0

```text
/goal Implement DreamCatcher Post-v0.1 Assistive AI Phase AC-0 exactly per docs/plans/assistive-ai.md and docs/TRACKER.md. Docs + TRACKER/GOAL hooks only. Mark AC-0; set Current focus to AC-1. Do not start AC-1.
```

### Post-v0.1 — Assistive AI AC-1

```text
/goal Implement DreamCatcher Post-v0.1 Assistive AI Phase AC-1 exactly per docs/plans/assistive-ai.md and docs/TRACKER.md. Continuity Coach: runContinuityCoach, hybrid continuity, More Tools / SelectionMenu / Ctrl+K, History copy-focused. Additive only. Mark AC-1; leave AC-2+ unchecked. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

### Post-v0.1 — Manuscript import MI-1

```text
/goal Implement DreamCatcher Post-v0.1 Manuscript import Phase MI-1 exactly per the manuscript_file_import plan and docs/TRACKER.md. Add manuscript import (txt/md/docx/pdf/rtf) via importAnyFile; keep .zip unchanged; clear .doc error; Homepage/Settings/Ctrl+K; Analyze toast CTA. Mark MI-1; set Current focus to v0.1 done. Run npm test, npm run build, npm run tauri:build → AppImage/.
```

## Rules for agent sessions

- **One phase per goal** (or one vertical slice explicitly named).
- **Do not** invent features outside the 10 reference modules + locked decisions.
- **Do not** store API keys in SQLite or export files.
- After a phase: update `TRACKER.md`, run the phase’s verification steps, then stop for review.
- Prefer TDD for domain/AI routing pure functions; manual test UI against reference images.

## Efficiency tips

- Keep Ollama installed for Phases 5+ verification.
- Parallelize only independent pure modules inside a phase (e.g. adapters) — not across phases that share unfinished shell.
- If blocked (e.g. no Grok key), complete Local path and leave cloud items unchecked with a note in TRACKER.
