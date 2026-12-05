# Feature Polish Marathon — Run Report

**Date:** 2026-07-26  
**Plan:** [`feature-polish-marathon.md`](feature-polish-marathon.md)  
**Repo:** `/home/davis/Documents/DreamCatcher`  
**Workflow:** `.grok/workflows/dreamcatcher-feature-polish-marathon.rhai`  
**Gate:** `npm test` → **478 passed** / 85 files (0 failed)

---

## Product locks (honored)

| Lock | Outcome |
|------|---------|
| Manuscript trust | Intent → Propose → History/Confirm → Apply — **no silent manuscript overwrite** |
| World Map AI | **Default auto-apply + session Undo kept** (intentional). Optional `history-only` added; auto-apply **not** removed |
| Analyze | Review-apply unchanged; import never auto-runs AI |
| History Replace | Allowlist only (rewrite-class); no Replace on Feedback/Brainstorm/Continuity |
| Secrets | Never SQLite / export / localStorage dumps |
| Commits | No git commit/push in this marathon |
| Live E2E | Skipped live Gemini + local Visualize image gen |

---

## Per-item results

### Wave AB — correctness

| ID | Status | Summary |
|----|--------|---------|
| `draft-chapter-picker` | **Pass** | Draft Generate Scenes chapter picker wired end-to-end: UI select → `chapterId` → `planGenerateScenesOutlineContext` → `generateScenesFromOutline` (chapter-titled History). Defaults first chapter (including single-chapter). Non-empty drafts still require Replace/Append/Cancel (no silent overwrite). Unit + DraftPanel tests cover `chapterId` path and confirm dialog. |
| `feedback-shrink-windowing` | **Pass** | Feedback and Shrink Ray correctly apply shared `windowSelection` (~1200w), soft-warn ≥6k, short `beforeSnippet` (400 chars from windowed text), and fixed maxTokens (700/500). Tests in `feedbackShrinkWindowing.test.ts` assert windowing parity with rewrite/plugin tools. |
| `sensory-quickedit-maxtokens` | **Pass** | Sensory Rewrite and Quick Edit use `rewriteClassMaxTokens(words×3, floors 250/200)` with `REWRITE_CLASS_MAX_TOKENS_CAP=1800` aligned to rewrite lengthMode `"same"`. Unit tests cover floor, scale, hard cap, and rewrite alignment. Both tools still route via `runGeneration`→History with Replace allowlisted; no silent manuscript overwrite. |

### Wave CD — product depth

| ID | Status | Summary |
|----|--------|---------|
| `worldmap-apply-mode` | **Pass** | World Map AI keeps default auto-apply + session Undo; optional persisted `aiApplyMode` `auto`\|`history-only` defers map mutate until Re-apply (forced auto). Gear UI + TRACKER notes present. Mode-branch tests cover default, labels, store, auto snapshot, and history-only non-mutate. No trust/secret/Replace/auto-apply regressions. |
| `write-settings-parity` | **Pass** | Write settings parity meets HOW §3.1/§4.4: Auto/Guided/Tone Shift UI, cards 1–5, length presets + custom 40–600, creativity 0–1, Key Details, Prose Mode, Use Story Bible, lookback target 500 (400–600 band), History-only apply. Pure helpers + 15 unit tests. No silent manuscript apply; Replace allowlist and World Map auto-apply intact. |
| `prose-mode-honesty` | **Pass** | Prose Modes are craft prompt profiles with honest UI (shared `proseModeHints` copy: craft suffix, honesty lead, Will run + optional local Ollama note). `describeProseModeBackend` routes only by AI mode/hybrid (no proseMode id). Labels Literary/Commercial/Clear & Direct/Experimental; legacy ids are persistence-only. WriteSettingsPanel + DraftPanel use shared copy. |

### Wave E — safe polish + docs

| ID | Status | Summary |
|----|--------|---------|
| `plugin-overlap-labels` | **Pass** | Acceptance met: 7 overlap builtins labeled `Like {tool} — …` with `overlapsTool`; none deleted; PluginsPanel soft groups on All, Like badges, search-by-tool. 14 focused tests. No trust/worldmap regressions. |
| `toolbar-tool-registry` | **Pass** | Shared `toolbarToolRegistry` (id/label/moreIntent/unpinnedHost) drives More Tools menu + unpinned panel hosts; ToolBar `UnpinnedToolHost` uses real panels and WriteButton `panelOnly` (no CSS hide-hack); pins preserved. Trust guards intact: Replace allowlist, Continuity no-Replace, World Map auto-apply default, no secrets in layout store. |
| `selection-action-id-domain` | **Pass** | `SelectionActionId` and `ALL_SELECTION_ACTION_IDS` live in `src/domain/shell/selectionActions.ts`; `toolbarLayout` imports from domain only (no component import); SelectionMenu re-exports the domain type; DocumentEditor imports the type from domain. Domain/shell has zero `@/components` imports. World Map auto-apply default intact. |
| `docs-progress-sync` | **Pass** | TRACKER, implementation-progress, and this report document marathon outcomes; World Map auto-apply marked intentional; Q1–Q12/Wave-2 stale broken claims struck; plan acceptance checked. |

---

## Integration result

| Gate | Result |
|------|--------|
| All 10 items | **10 / 10 Pass** (0 fail, 0 skip) |
| `npm test` | **478 passed**, 85 files, 0 failed (~1.9s) |
| Trust regressions | None (Analyze review-apply, Replace allowlist, Continuity no-Replace, empty-bin bulk, progressive toolbar pins) |
| World Map default | Auto-apply + session Undo **unchanged** as intentional default |
| Secrets | No API keys in SQLite / export / localStorage dumps |
| AppImage / `.deb` | Skipped (`skip_appimage`) |
| Git | No commit/push |

```bash
cd /home/davis/Documents/DreamCatcher
npm test
```

---

## How to verify manually

1. **Draft chapter picker:** Plot outline with 2+ chapters → First Draft → Generate Scenes → pick chapter → generation uses that chapter (History title reflects chapter); with existing scenes, Confirm Replace/Append/Cancel still appears. Single-chapter outline defaults to first chapter.
2. **Feedback/Shrink window:** Select a very long passage → Feedback/Shrink → soft-warn if ≥~6k words; critique/summary still completes (bounded tokens 700/500); before-snippet is short (~400 chars from windowed text).
3. **Sensory/Quick Edit caps:** Long selection sensory rewrite / quick edit does not request unbounded maxTokens (cap 1800, floors 250/200); output still lands in History with Replace allowlisted.
4. **World Map modes:** Default Arrange & connect auto-moves pins + Undo available; switch AI gear to History only → generate leaves map unchanged until History **Re-apply**.
5. **Write settings:** Card count 1–5, length presets + custom 40–600, creativity 0–1, lookback ~400–600; generation → History only (no silent manuscript apply).
6. **Prose Mode:** Label is craft profile (Literary/Commercial/Clear & Direct/Experimental); “Will run” matches Local/Cloud/hybrid backend — not a fake model suite switch.
7. **Plugins:** Overlap builtins show “Like Feedback — …” style labels; soft groups + search-by-tool; all builtins still present (none deleted).
8. **Toolbar pins:** Pin/unpin from More Tools; unpinned tools open real panels (not CSS hide-hack); registry-driven labels consistent.
9. **Selection action domain:** No runtime UI change expected; confirm floating selection menu + toolbar pins still work after type move.

---

## Remaining debt (out of marathon / post-MVP)

- Series SQLite/export and richer series UI  
- Find & Replace regex / in-editor single-doc bar  
- Brainstorm Keepers cross-session persist  
- Outline AI writeback  
- Plugin marketplace  
- Local Visualize image gen  
- Cloud collab  
- Optional native cpal + whisper.cpp polish  
- Live Gemini / Visualize image E2E (manual with keys)  

---

## Explicitly never done (correct)

- Analyze review-apply redesign  
- Loosening History Replace allowlist  
- Plugin marketplace / local Visualize / cloud collab  
- Reverting World Map to History-only-only  
- Deleting builtin plugins  

---

## Stale claims struck (docs)

These were open or residual in older reports; **code + tests now close them** — do not re-list as active bugs:

| Claim source | Claim | Reality |
|--------------|--------|---------|
| deep-feature-review P0s | Hybrid dead Ollama / clear-keys stale / Scenes silent replace / Canvas Twist auto-add | **Q1–Q12 Wave 1** |
| deep-feature-review | Chapter Continuity missing; Series badge-only; F&R missing; Gemini stub | **Q6 / Q10 / Q11 / Q12** |
| implementation-progress Wave 2 residuals | Feedback/Shrink no window; Sensory/Quick Edit uncapped maxTokens | **Marathon AB** |
| TRACKER / progress deferred | Outline chapter picker for Generate Scenes | **Marathon `draft-chapter-picker`** |
| Misread of World Map Phase 5 | “Auto-apply is broken trust” | **Intentional product lock** + optional history-only |

---

## Acceptance (whole marathon)

- [x] Wave AB items done + green tests  
- [x] Wave CD items done + green tests  
- [x] Wave E polish done + green tests  
- [x] No trust regressions (Analyze, Replace allowlist, silent overwrite)  
- [x] Report file lists pass/fail per item  
- [x] World Map auto-apply documented as intentional  
- [x] Integration gate: **478 tests / 85 files** green  
